// Voliteľný priečinok custom/ (firemná verzia): téma, logo v hlavičke a údaje v okne O programe.
// Leží mimo programu, v údajoch aplikácie používateľa, preto ho aktualizácia neprepíše.
// Načítavajú sa z neho len dáta (farby, texty, obrázky), nič sa z neho nespúšťa.
// Formát opisuje custom-example/README.md a musí zostať spätne kompatibilný.
import { isTauri } from './platform';

export type Layout = 'via' | 'm365';

export interface CustomHeader {
  title?: string;
  subtitle?: string;
  logo?: string;
  logoDark?: string;
}

export interface CustomTheme {
  name: string;
  layout: Layout;
  /** CSS premenná -> farba */
  light: Record<string, string>;
  dark: Record<string, string>;
  header: CustomHeader | null;
}

export interface CustomCredit {
  label: string;
  value: string;
  url?: string;
}

export interface CustomAbout {
  title?: string;
  subtitle?: string;
  logo?: string;
  logoDark?: string;
  description?: string;
  credits?: CustomCredit[];
  copyright?: string;
  showSupport: boolean;
}

export interface Custom {
  theme: CustomTheme | null;
  about: CustomAbout | null;
}

/** Prístup k priečinku. V aplikácii sú to príkazy v Ruste; testy v prehliadači môžu podstrčiť vlastný. */
export interface CustomSource {
  exists(): Promise<boolean>;
  read(name: string): Promise<Uint8Array>;
  log(text: string): Promise<void>;
}

const CONFIG = 'custom.json';
const FORMAT = 1;
const TIMEOUT_MS = 5000;
const IMG_TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml' };

/** Názvy farieb v custom.json a im zodpovedajúce premenné v styles.css. */
export const COLORS: Record<string, string> = {
  background: '--bg',
  panel: '--panel',
  toolbar: '--pane',
  workspace: '--stage',
  border: '--line',
  inputBorder: '--input',
  text: '--text',
  textMuted: '--muted',
  accent: '--acc',
  accentText: '--on-acc',
  accentSoft: '--acc-t',
  accentLine: '--acc-l',
  accentStrong: '--acc-d',
  success: '--ok',
  danger: '--bad',
  header: '--navy',
  headerText: '--on-navy',
  headerTextMuted: '--on-navy-m',
};

type Obj = Record<string, unknown>;
type Warn = (msg: string) => void;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

function unknownKeys(o: Obj, known: string[], where: string, warn: Warn) {
  for (const k of Object.keys(o)) if (!known.includes(k)) warn(`${where}${k}: neznáma položka, ignoruje sa`);
}

function text(o: Obj, key: string, where: string, max: number, warn: Warn): string | undefined {
  if (!has(o, key)) return undefined;
  const v = o[key];
  if (typeof v !== 'string') { warn(`${where}${key}: očakáva sa text, použije sa predvolená hodnota`); return undefined; }
  if (v.length > max) { warn(`${where}${key}: text je dlhší ako ${max} znakov, použije sa predvolená hodnota`); return undefined; }
  return v.trim();
}

function section(o: Obj, key: string, where: string, warn: Warn): Obj | null {
  if (!has(o, key)) return null;
  if (isObj(o[key])) return o[key];
  warn(`${where}${key}: očakáva sa objekt { … }, položka sa ignoruje`);
  return null;
}

function palette(o: Obj | null, where: string, warn: Warn): Record<string, string> {
  const out: Record<string, string> = {};
  if (!o) return out;
  unknownKeys(o, Object.keys(COLORS), where, warn);
  for (const [k, cssVar] of Object.entries(COLORS)) {
    if (!has(o, k)) continue;
    const v = o[k];
    if (typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim())) out[cssVar] = v.trim();
    else warn(`${where}${k}: neplatná farba, očakáva sa #RRGGBB, použije sa predvolená`);
  }
  return out;
}

function toDataUrl(bytes: Uint8Array, type: string): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(s)}`;
}

const canShow = (url: string) =>
  new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });

async function image(src: CustomSource, o: Obj, key: string, where: string, warn: Warn): Promise<string | undefined> {
  const name = text(o, key, where, 100, warn);
  if (!name) return undefined;
  const type = IMG_TYPES[name.split('.').pop()!.toLowerCase()];
  if (!type || /[\\/:]/.test(name)) {
    warn(`${where}${key}: „${name}“ musí byť názov súboru PNG, JPG alebo SVG priamo v priečinku custom`);
    return undefined;
  }
  try {
    const url = toDataUrl(await src.read(name), type);
    // SVG sa zobrazuje len ako <img>, skripty v ňom prehliadač nespúšťa
    if (await canShow(url)) return url;
    warn(`${where}${key}: „${name}“ nie je platný obrázok`);
  } catch (e) {
    warn(`${where}${key}: „${name}“ sa nepodarilo načítať (${String(e)})`);
  }
  return undefined;
}

async function parseTheme(src: CustomSource, o: Obj, warn: Warn): Promise<CustomTheme> {
  const w = 'theme.';
  unknownKeys(o, ['name', 'layout', 'light', 'dark', 'header'], w, warn);
  let layout: Layout = 'via';
  if (o.layout === 'm365') layout = 'm365';
  else if (has(o, 'layout') && o.layout !== 'via') warn(`${w}layout: povolené je „via“ alebo „m365“, použije sa „via“`);
  const h = section(o, 'header', w, warn);
  let header: CustomHeader | null = null;
  if (h) {
    const hw = `${w}header.`;
    unknownKeys(h, ['title', 'subtitle', 'logo', 'logoDark'], hw, warn);
    header = {
      title: text(h, 'title', hw, 40, warn),
      subtitle: text(h, 'subtitle', hw, 60, warn),
      logo: await image(src, h, 'logo', hw, warn),
      logoDark: await image(src, h, 'logoDark', hw, warn),
    };
  }
  return {
    name: text(o, 'name', w, 40, warn) || 'Vlastný',
    layout,
    light: palette(section(o, 'light', w, warn), `${w}light.`, warn),
    dark: palette(section(o, 'dark', w, warn), `${w}dark.`, warn),
    header,
  };
}

function parseCredits(o: Obj, w: string, warn: Warn): CustomCredit[] | undefined {
  if (!has(o, 'credits')) return undefined;
  if (!Array.isArray(o.credits)) { warn(`${w}credits: očakáva sa zoznam [ … ], použijú sa predvolené údaje`); return undefined; }
  const out: CustomCredit[] = [];
  if (o.credits.length > 10) warn(`${w}credits: zobrazí sa len prvých 10 riadkov`);
  o.credits.slice(0, 10).forEach((c: unknown, i) => {
    const cw = `${w}credits[${i}].`;
    if (!isObj(c)) { warn(`${w}credits[${i}]: očakáva sa objekt { … }, riadok sa vynechá`); return; }
    unknownKeys(c, ['label', 'value', 'url'], cw, warn);
    const label = text(c, 'label', cw, 40, warn);
    const value = text(c, 'value', cw, 200, warn);
    if (!label || !value) { warn(`${w}credits[${i}]: chýba label alebo value, riadok sa vynechá`); return; }
    let url = text(c, 'url', cw, 300, warn) || undefined;
    if (url && !/^(https:\/\/|mailto:)\S+$/.test(url)) { warn(`${cw}url: povolené je len https:// alebo mailto:, odkaz sa vynechá`); url = undefined; }
    out.push({ label, value, url });
  });
  if (!out.length) { warn(`${w}credits: žiadny platný riadok, použijú sa predvolené údaje`); return undefined; }
  return out;
}

async function parseAbout(src: CustomSource, o: Obj, warn: Warn): Promise<CustomAbout> {
  const w = 'about.';
  unknownKeys(o, ['title', 'subtitle', 'logo', 'logoDark', 'description', 'credits', 'copyright', 'showSupport'], w, warn);
  if (has(o, 'showSupport') && typeof o.showSupport !== 'boolean') warn(`${w}showSupport: očakáva sa true alebo false, použije sa true`);
  return {
    title: text(o, 'title', w, 60, warn),
    subtitle: text(o, 'subtitle', w, 80, warn),
    logo: await image(src, o, 'logo', w, warn),
    logoDark: await image(src, o, 'logoDark', w, warn),
    description: text(o, 'description', w, 600, warn),
    credits: parseCredits(o, w, warn),
    copyright: text(o, 'copyright', w, 120, warn),
    showSupport: o.showSupport !== false,
  };
}

/** Prečíta a skontroluje custom.json. Každá chybná položka sa nahradí predvolenou a zapíše cez `warn`. */
export async function parseCustom(src: CustomSource, warn: Warn): Promise<Custom | null> {
  let raw: unknown;
  try {
    // TextDecoder odstráni aj BOM, ktorý pridáva Poznámkový blok
    raw = JSON.parse(new TextDecoder().decode(await src.read(CONFIG)));
  } catch (e) {
    warn(`${CONFIG}: súbor chýba alebo nie je platný JSON (${String(e)}). Program použije predvolené hodnoty.`);
    return null;
  }
  if (!isObj(raw)) { warn(`${CONFIG}: očakáva sa objekt { … }. Program použije predvolené hodnoty.`); return null; }
  unknownKeys(raw, ['format', 'theme', 'about'], '', warn);
  if (raw.format !== FORMAT) warn(`format: očakáva sa ${FORMAT}, načítajú sa známe položky`);
  const t = section(raw, 'theme', '', warn);
  const a = section(raw, 'about', '', warn);
  if (!t && !a) { warn(`${CONFIG}: neobsahuje platnú časť theme ani about. Program použije predvolené hodnoty.`); return null; }
  return { theme: t && (await parseTheme(src, t, warn)), about: a && (await parseAbout(src, a, warn)) };
}

function tauriSource(): CustomSource {
  const call = async <T>(cmd: string, args?: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);
  return {
    exists: () => call<boolean>('custom_exists'),
    read: async (name) => new Uint8Array(await call<ArrayBuffer>('custom_read', { name })),
    log: (t) => call<void>('custom_log', { text: t }),
  };
}

/** Načíta custom/ pri štarte. Nikdy nevyhodí chybu; bez priečinka vráti null a nič nezapisuje. */
export async function loadCustom(): Promise<Custom | null> {
  const src = isTauri() ? tauriSource() : (window as unknown as { __VIA_CUSTOM_TEST__?: CustomSource }).__VIA_CUSTOM_TEST__;
  if (!src) return null;
  const msgs: string[] = [];
  let late = false;
  const work = (async () => ((await src.exists()) ? { c: await parseCustom(src, (m) => { if (!late) msgs.push(m); }) } : null))();
  let timer = 0;
  const limit = new Promise<never>((_, rej) => { timer = window.setTimeout(() => rej(new Error('načítanie trvalo príliš dlho')), TIMEOUT_MS); });
  let result: Custom | null = null;
  try {
    const r = await Promise.race([work, limit]);
    if (!r) return null;
    result = r.c;
  } catch (e) {
    msgs.push(`priečinok custom sa nepodarilo načítať (${String(e)}). Program použije predvolené hodnoty.`);
  } finally {
    late = true;
    clearTimeout(timer);
  }
  const head = `${new Date().toISOString()} verzia programu ${__APP_VERSION__}`;
  const body = msgs.length ? [`Počet problémov: ${msgs.length}`, ...msgs.map((m) => `- ${m}`)] : ['custom: načítané bez chýb'];
  if (msgs.length) console.warn('[custom]', ...msgs);
  void src.log([head, ...body].join('\n') + '\n').catch(() => {});
  return result;
}

/* ------- použitie témy ------- */

function luminance(hex: string): number {
  const h = hex.trim().replace('#', '');
  const f = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(f.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Čitateľná farba textu (biela alebo tmavá) na danom pozadí. */
const readableOn = (bg: string) => (luminance(bg) > 0.35 ? '#14202E' : '#FFFFFF');

/** Nastaví farby vlastnej témy na <html>, alebo ich odstráni (null). Chýbajúce farby ostanú zo zvoleného rozloženia. */
export function applyCustomColors(t: CustomTheme | null, dark: boolean) {
  const el = document.documentElement;
  for (const v of Object.values(COLORS)) el.style.removeProperty(v);
  if (!t) { delete el.dataset.custom; return; }
  el.dataset.custom = '1';
  const colors = dark ? t.dark : t.light;
  for (const [v, c] of Object.entries(colors)) el.style.setProperty(v, c);
  const css = getComputedStyle(el);
  if (!colors['--on-acc']) el.style.setProperty('--on-acc', readableOn(css.getPropertyValue('--acc')));
  const onHeader = colors['--on-navy'] ?? readableOn(css.getPropertyValue('--navy'));
  el.style.setProperty('--on-navy', onHeader);
  if (!colors['--on-navy-m'] && (colors['--navy'] || colors['--on-navy'])) el.style.setProperty('--on-navy-m', onHeader);
}

/** Otvorí odkaz z okna O programe. V aplikácii Rust overí, že odkaz je naozaj v custom.json. */
export async function openCustomLink(url: string): Promise<void> {
  if (isTauri()) await (await import('@tauri-apps/api/core')).invoke('custom_open_link', { url });
  else window.open(url, '_blank', 'noopener');
}
