// Vrstva nad platformou: v aplikácii Tauri používa natívne dialógy a súborový systém,
// v prehliadači (vývoj, testy) štandardné webové API.

export const isTauri = (): boolean => '__TAURI_INTERNALS__' in window;

export interface PickedFile {
  name: string;
  data: Uint8Array;
}

const baseName = (p: string) => p.split(/[\\/]/).pop() ?? p;

export async function readPath(path: string): Promise<PickedFile> {
  const { invoke } = await import('@tauri-apps/api/core');
  const buf = await invoke<ArrayBuffer>('read_pdf', { path });
  return { name: baseName(path), data: new Uint8Array(buf) };
}

export async function pickPdf(): Promise<PickedFile | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const sel = await open({
      multiple: false,
      filters: [{ name: 'Dokumenty PDF', extensions: ['pdf'] }],
    });
    if (typeof sel !== 'string') return null;
    return readPath(sel);
  }
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf,.pdf';
    input.onchange = async () => {
      const f = input.files?.[0];
      resolve(f ? await readFile(f) : null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export async function readFile(f: File): Promise<PickedFile> {
  return { name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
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
