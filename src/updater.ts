// Automatické aktualizácie z GitHub Releases (Tauri plugin updater).
// Program 60 s po štarte a potom každé 4 hodiny stiahne malý súbor latest.json z posledného vydania.
// Ak je v ňom novšia verzia, stiahne inštalátor na pozadí (podpis overí plugin verejným kľúčom)
// a v stavovom riadku ponúkne „Nainštalovať“. Inštalácia prebehne ticho a program sa znova spustí.
// O používateľovi sa nič neposiela, program len sťahuje verejný súbor.
import { useEffect, useState } from 'react';
import { isTauri } from './platform';

export type UpdateState =
  | { k: 'idle' }
  | { k: 'checking' }
  | { k: 'none' } // je nainštalovaná najnovšia verzia
  | { k: 'downloading'; version: string; pct: number | null }
  | { k: 'ready'; version: string; notes?: string }
  | { k: 'installing'; version: string }
  | { k: 'error'; msg: string };

/** Rozhranie k vydaniam. V aplikácii je to Tauri plugin; testy v prehliadači môžu podstrčiť vlastné. */
export interface UpdateBackend {
  check(): Promise<null | {
    version: string;
    notes?: string;
    download(onProgress: (pct: number | null) => void): Promise<void>;
    install(): Promise<void>;
  }>;
}

const FIRST_CHECK_MS = 60_000;
const INTERVAL_MS = 4 * 3600_000;

let state: UpdateState = { k: 'idle' };
const subs = new Set<(s: UpdateState) => void>();
let pending: Awaited<ReturnType<UpdateBackend['check']>> = null;
let busy = false;
let started = false;

function set(s: UpdateState) {
  state = s;
  subs.forEach((f) => f(s));
}

function log(...a: unknown[]) {
  console.warn('[aktualizácie]', ...a);
}

async function tauriBackend(): Promise<UpdateBackend> {
  const { check } = await import('@tauri-apps/plugin-updater');
  return {
    async check() {
      const u = await check({ timeout: 30_000 });
      if (!u) return null;
      return {
        version: u.version,
        notes: u.body ?? undefined,
        async download(onProgress) {
          let total = 0;
          let got = 0;
          await u.download((e) => {
            if (e.event === 'Started') total = e.data.contentLength ?? 0;
            else if (e.event === 'Progress') {
              got += e.data.chunkLength;
              onProgress(total ? Math.min(100, Math.round((got / total) * 100)) : null);
            }
          });
        },
        async install() {
          await u.install(); // na Windows sa program pri inštalácii sám ukončí
          const { relaunch } = await import('@tauri-apps/plugin-process');
          await relaunch();
        },
      };
    },
  };
}

function testBackend(): UpdateBackend | undefined {
  return (window as unknown as { __VIA_UPDATER_TEST__?: UpdateBackend }).__VIA_UPDATER_TEST__;
}

async function backend(): Promise<UpdateBackend | null> {
  if (isTauri()) return import.meta.env.PROD ? tauriBackend() : null; // vo vývoji sa nekontroluje
  return testBackend() ?? null;
}

/** Skontroluje novú verziu a ak je, stiahne ju. `manual` = používateľ klikol, vtedy ukáže aj „najnovšia“ / chybu. */
export async function checkForUpdates(manual = false): Promise<void> {
  if (busy || state.k === 'ready' || state.k === 'installing') return;
  const b = await backend().catch(() => null);
  if (!b) {
    if (manual) set({ k: 'error', msg: 'Aktualizácie sú dostupné len v nainštalovanom programe.' });
    return;
  }
  busy = true;
  const prev = state;
  if (manual) set({ k: 'checking' });
  try {
    const u = await b.check();
    if (!u) {
      set(manual || prev.k === 'none' ? { k: 'none' } : { k: 'idle' });
      return;
    }
    set({ k: 'downloading', version: u.version, pct: 0 });
    await u.download((pct) => set({ k: 'downloading', version: u.version, pct }));
    pending = u;
    set({ k: 'ready', version: u.version, notes: u.notes });
  } catch (e) {
    log(e);
    // Ešte nezverejnené vydanie (latest.json neexistuje) nie je chyba: novšia verzia jednoducho nie je.
    if (/valid release JSON|404|not found/i.test(String(e))) {
      set(manual || prev.k === 'none' ? { k: 'none' } : { k: 'idle' });
      return;
    }
    // Automatická kontrola chybu nezobrazuje (napr. bez internetu), len ručná.
    set(manual ? { k: 'error', msg: 'Aktualizácie sa nepodarilo skontrolovať. Skontrolujte pripojenie na internet.' } : { k: 'idle' });
  } finally {
    busy = false;
  }
}

/** Nainštaluje stiahnutú verziu a znova spustí program. */
export async function installUpdate(): Promise<void> {
  if (state.k !== 'ready' || !pending) return;
  const version = state.version;
  set({ k: 'installing', version });
  try {
    await pending.install();
  } catch (e) {
    log(e);
    set({ k: 'error', msg: 'Aktualizáciu sa nepodarilo nainštalovať. Skúste to znova neskôr.' });
    pending = null;
  }
}

/** Spustí automatické kontroly (raz za beh programu). */
export function startUpdater(): void {
  if (started) return;
  started = true;
  const delay = Number(new URLSearchParams(location.search).get('updcheck') ?? FIRST_CHECK_MS);
  setTimeout(() => void checkForUpdates(false), delay);
  setInterval(() => void checkForUpdates(false), INTERVAL_MS);
}

export function useUpdateState(): UpdateState {
  const [s, setS] = useState(state);
  useEffect(() => {
    subs.add(setS);
    setS(state);
    return () => {
      subs.delete(setS);
    };
  }, []);
  return s;
}
