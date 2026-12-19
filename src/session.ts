export interface Protect {
  user: string;
  owner: string;
  print: boolean;
  copy: boolean;
  modify: boolean;
}

export interface Snapshot {
  bytes: Uint8Array;
  label: string;
  protect?: Protect;
}

const MAX_STEPS = 20;
const MAX_BYTES = 400 * 1024 * 1024;

/** Pracovná kópia dokumentu s históriou zmien (späť / znova). */
export class Session {
  bytes: Uint8Array;
  saved: Uint8Array;
  name: string;
  path?: string;
  /** Heslo, ktorým bol dokument otvorený (ak bol chránený). */
  password?: string;
  /** Dokument bol pri otvorení šifrovaný a ešte nie je dešifrovaná pracovná kópia. */
  needsDecrypt = false;
  /** Pracovná kópia už bola skontrolovaná a pripravená na úpravy (nie je šifrovaná). */
  editable = false;
  /** Ochrana, ktorá sa použije pri uložení (heslo a obmedzenia). */
  protect?: Protect;
  savedProtect?: Protect;
  undoStack: Snapshot[] = [];
  redoStack: Snapshot[] = [];

  constructor(name: string, bytes: Uint8Array, path?: string, password?: string) {
    this.name = name;
    this.bytes = bytes;
    this.saved = bytes;
    this.path = path;
    this.password = password;
  }

  get dirty() {
    return this.bytes !== this.saved || JSON.stringify(this.protect) !== JSON.stringify(this.savedProtect);
  }
  get canUndo() {
    return this.undoStack.length > 0;
  }
  get canRedo() {
    return this.redoStack.length > 0;
  }
  get lastLabel() {
    return this.undoStack[this.undoStack.length - 1]?.label ?? '';
  }

  private trim() {
    let total = this.bytes.byteLength + this.undoStack.reduce((a, s) => a + s.bytes.byteLength, 0);
    while (this.undoStack.length > MAX_STEPS || (total > MAX_BYTES && this.undoStack.length > 1)) {
      const d = this.undoStack.shift()!;
      total -= d.bytes.byteLength;
    }
  }

  push(next: Uint8Array, label: string, protect: Protect | null | 'keep' = 'keep') {
    this.undoStack.push({ bytes: this.bytes, label, protect: this.protect });
    if (protect !== 'keep') this.protect = protect ?? undefined;
    this.redoStack = [];
    this.bytes = next;
    this.trim();
  }

  /** Zmení pracovnú kópiu bez záznamu v histórii (napr. dešifrovanie). */
  replaceSilently(next: Uint8Array) {
    const wasClean = !this.dirty;
    this.bytes = next;
    if (wasClean) this.saved = next;
  }

  undo(): boolean {
    const s = this.undoStack.pop();
    if (!s) return false;
    this.redoStack.push({ bytes: this.bytes, label: s.label, protect: this.protect });
    this.bytes = s.bytes;
    this.protect = s.protect;
    return true;
  }

  redo(): boolean {
    const s = this.redoStack.pop();
    if (!s) return false;
    this.undoStack.push({ bytes: this.bytes, label: s.label, protect: this.protect });
    this.bytes = s.bytes;
    this.protect = s.protect;
    return true;
  }

  markSaved(name?: string, path?: string) {
    this.saved = this.bytes;
    this.savedProtect = this.protect;
    if (name) this.name = name;
    if (path) this.path = path;
  }
}
