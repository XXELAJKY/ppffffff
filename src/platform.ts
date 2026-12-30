// Vrstva nad platformou: v aplikácii Tauri používa natívne dialógy a súborový systém,
// v prehliadači (vývoj, testy) štandardné webové API.
import { zipSync } from 'fflate';

export const isTauri = (): boolean => '__TAURI_INTERNALS__' in window;

export interface PickedFile {
  name: string;
  data: Uint8Array;
  /** Cesta na disku (iba v aplikácii). */
  path?: string;
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;
const dirName = (p: string) => p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\')));
const joinPath = (d: string, n: string) => d + (d.includes('\\') ? '\\' : '/') + n;

export async function readPath(path: string): Promise<PickedFile> {
  const { invoke } = await import('@tauri-apps/api/core');
  const buf = await invoke<ArrayBuffer>('read_file', { path });
  return { name: baseName(path), data: new Uint8Array(buf), path };
}

export async function readFile(f: File): Promise<PickedFile> {
  return { name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
}

export interface PickOptions {
  multiple?: boolean;
  label: string;
  extensions: string[];
}

export async function pickFiles(o: PickOptions): Promise<PickedFile[]> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const sel = await open({ multiple: !!o.multiple, filters: [{ name: o.label, extensions: o.extensions }] });
    if (!sel) return [];
    const paths = Array.isArray(sel) ? sel : [sel];
    return Promise.all(paths.map(readPath));
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = !!o.multiple;
    input.accept = o.extensions.map((e) => '.' + e).join(',');
    input.onchange = async () => resolve(await Promise.all([...(input.files ?? [])].map(readFile)));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function pickPdf(): Promise<PickedFile | null> {
  const [f] = await pickFiles({ label: 'Dokumenty PDF', extensions: ['pdf'] });
  return f ?? null;
}

async function writeNative(path: string, data: Uint8Array): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('write_file', data, { headers: { 'x-path': encodeURIComponent(path) } });
}

function download(name: string, data: Uint8Array, mime: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Uloží súbor. V aplikácii otvorí dialóg „Uložiť ako“ (alebo zapíše rovno na `path`). Vráti cestu/názov alebo null. */
export async function saveFile(
  name: string,
  data: Uint8Array,
  o: { mime: string; ext: string; label: string; path?: string },
): Promise<{ name: string; path?: string } | null> {
  if (isTauri()) {
    let path = o.path;
    if (!path) {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const sel = await save({ defaultPath: name, filters: [{ name: o.label, extensions: [o.ext] }] });
      if (!sel) return null;
      path = sel;
    }
    await writeNative(path, data);
    return { name: baseName(path), path };
  }
  download(name, data, o.mime);
  return { name };
}

/** Uloží viac súborov: v aplikácii do vybraného priečinka, v prehliadači ako jeden ZIP. */
export async function saveFiles(files: { name: string; data: Uint8Array }[], zipName: string): Promise<string | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const dir = await open({ directory: true, multiple: false });
    if (typeof dir !== 'string') return null;
    for (const f of files) await writeNative(joinPath(dir, f.name), f.data);
    return dir;
  }
  const zip = zipSync(Object.fromEntries(files.map((f) => [f.name, [f.data, { level: 0 }]])));
  download(zipName, zip, 'application/zip');
  return zipName;
}

/** Prihlási callbacky na otvorenie súborov zvonku (pretiahnutie, dvojklik, Finder). */
export async function listenExternalOpen(onFile: (f: PickedFile) => void, onError: (m: string) => void) {
  if (!isTauri()) return () => {};
  const { invoke } = await import('@tauri-apps/api/core');
  const { listen } = await import('@tauri-apps/api/event');
  const { getCurrentWebview } = await import('@tauri-apps/api/webview');
  const open = async (path: string) => {
    try {
      onFile(await readPath(path));
    } catch (e) {
      onError(String(e));
    }
  };
  const unsubs = [
    await listen<string>('open-file', (e) => open(e.payload)),
    await getCurrentWebview().onDragDropEvent((e) => {
      if (e.payload.type === 'drop') {
        const p = e.payload.paths.find((x) => x.toLowerCase().endsWith('.pdf'));
        if (p) open(p);
        else onError('Pretiahnutý súbor nie je PDF.');
      }
    }),
  ];
  const start = await invoke<string | null>('startup_file');
  if (start) open(start);
  return () => unsubs.forEach((u) => u());
}

export async function nativePrint(): Promise<void> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('print_window');
  } else {
    window.print();
  }
}

export { dirName };

/** Otvorí webový odkaz v predvolenom prehliadači (v aplikácii cez Tauri, inak novou kartou). */
export async function openLink(url: string) {
  if (isTauri()) {
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(url);
  } else window.open(url, '_blank', 'noopener');
}

/** Otvorí webový alebo e-mailový odkaz z dokumentu v predvolenom programe systému. */
export async function openDocumentLink(url: string) {
  if (isTauri()) await (await import('@tauri-apps/api/core')).invoke('open_document_link', { url });
  else window.open(url, '_blank', 'noopener');
}
