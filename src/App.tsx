import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PasswordCancelled, PdfController } from './engine/controller';
import { clearPrintRoot, printDocument } from './engine/print';
import { ToolLayer, type Tool, type ToolHost } from './engine/tools';
import { listenExternalOpen, pickPdf, readFile, saveFile, saveFiles, type PickedFile } from './platform';
import { Session } from './session';
import { addAnnotations, removeAnnotation, setAnnotationText, type NewAnnot, type RGB } from './ops/annots';
import { decrypt, encrypt, isEncrypted } from './ops/qpdf';
import { groupsOfN as _g, insertBlank, keepPages, mergeFiles, rotatePages, splitByRanges, type MergeItem } from './ops/pages';
import Thumbnails from './components/Thumbnails';
import Outline from './components/Outline';
import PagesGrid from './components/PagesGrid';
import CommentsPanel, { useAnnotations, type AnnotInfo } from './components/CommentsPanel';
import {
  ConfirmDialog, ExtractDialog, MergeDialog, PasswordDialog, PrintDialog, PropsDialog, SplitDialog, TextPromptDialog,
} from './components/Dialogs';

void _g;

type Side = 'th' | 'bm' | null;
type Theme = 'light' | 'dark';
type Mode = 'view' | 'comment' | 'pages';

const ZOOMS: [string, string][] = [
  ['page-width', 'Na šírku'],
  ['page-fit', 'Celá strana'],
  ['0.5', '50 %'], ['0.75', '75 %'], ['1', '100 %'], ['1.25', '125 %'],
  ['1.5', '150 %'], ['2', '200 %'], ['3', '300 %'], ['4', '400 %'],
];

const MODES: [string, Mode | '', string?][] = [
  ['Zobrazenie', 'view'],
  ['Komentáre', 'comment'],
  ['Strany', 'pages'],
  ['Formuláre', '', 'etapa 2'],
  ['Podpis', '', 'etapa 2'],
  ['Ochrana', '', 'etapa 3'],
  ['OCR', '', 'etapa 3'],
];

const PALETTE: [string, RGB][] = [
  ['žltá', [1, 0.92, 0.23]],
  ['zelená', [0.45, 0.88, 0.45]],
  ['modrá', [0.45, 0.72, 1]],
  ['ružová', [1, 0.55, 0.78]],
  ['červená', [0.88, 0.1, 0.1]],
  ['čierna', [0, 0, 0]],
];
const DEFAULT_COLOR: Record<Tool, RGB> = {
  select: PALETTE[0][1], hl: PALETTE[0][1], ul: PALETTE[4][1], st: PALETTE[4][1],
  ink: PALETTE[4][1], note: PALETTE[0][1], freetext: PALETTE[5][1],
};
const rgbCss = (c: RGB) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

function friendly(e: unknown): string {
  const n = e instanceof Error ? e.name : '';
  if (n === 'InvalidPDFException') return 'Súbor nie je platný PDF alebo je poškodený.';
  if (n === 'MissingPDFException') return 'Súbor sa nenašiel.';
  return e instanceof Error ? e.message : String(e);
}

function initialTheme(): Theme {
  try {
    const s = localStorage.getItem('via-theme');
    if (s === 'light' || s === 'dark') return s;
  } catch { /* úložisko nemusí byť dostupné */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function initialAuthor(): string {
  try {
    return localStorage.getItem('via-author') || 'Používateľ';
  } catch {
    return 'Používateľ';
  }
}

interface ViewState { page: number; scale: string; rot: number }
type Req =
  | { k: 'confirm'; title: string; text: string; ok: string; danger?: boolean; extra?: string; resolve: (r: 'ok' | 'extra' | 'cancel') => void }
  | { k: 'text'; kind: 'note' | 'freetext'; initial?: string; resolve: (r: { text: string; size: number } | null) => void }
  | { k: 'password'; wrong: boolean; resolve: (v: string | null) => void };

export default function App() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const ctl = useRef<PdfController | null>(null);
  const sess = useRef<Session | null>(null);
  const pending = useRef<ViewState | null>(null);

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [rev, setRev] = useState(0);
  const [fileKey, setFileKey] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState<{ scale: number; preset?: string }>({ scale: 1 });
  const [mode, setMode] = useState<Mode>('view');
  const [side, setSide] = useState<Side>('th');
  const [tool, setTool] = useState<Tool>('select');
  const [color, setColor] = useState<RGB>(PALETTE[0][1]);
  const [inkWidth, setInkWidth] = useState(2);
  const [author, setAuthorState] = useState(initialAuthor);
  const [sel, setSel] = useState<number[]>([]);
  const [query, setQuery] = useState('');
  const [find, setFind] = useState<{ cur: number; total: number; notFound: boolean }>({ cur: 0, total: 0, notFound: false });
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [darkPages, setDarkPages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dlg, setDlg] = useState<null | { k: 'props' | 'merge' | 'extract' } | { k: 'split'; starts: number[] | null }>(null);
  const [req, setReq] = useState<Req | null>(null);
  const [printing, setPrinting] = useState<{ done: number; total: number } | null>(null);
  const cancelPrint = useRef(false);

  const s = sess.current;
  const pages = doc?.numPages ?? 0;
  const annots = useAnnotations(mode === 'comment' ? doc : null, rev);

  /* ------- pomocné: ref-y pre nástroje ------- */
  const live = useRef({ tool, color, inkWidth, author });
  live.current = { tool, color, inkWidth, author };

  const setAuthor = (a: string) => {
    setAuthorState(a);
    try { localStorage.setItem('via-author', a); } catch { /* ignoruj */ }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('via-theme', theme); } catch { /* ignoruj */ }
  }, [theme]);

  /* ------- požiadavky na dialógy (promise) ------- */
  const ask = useCallback(
    <T,>(make: (resolve: (v: T) => void) => Req) => new Promise<T>((resolve) => setReq(make(resolve as never))),
    [],
  );
  const confirm = useCallback(
    (o: { title: string; text: string; ok: string; danger?: boolean; extra?: string }) =>
      ask<'ok' | 'extra' | 'cancel'>((resolve) => ({ k: 'confirm', ...o, resolve })),
    [ask],
  );
  const askPassword = useCallback(
    (wrong: boolean) => ask<string | null>((resolve) => ({ k: 'password', wrong, resolve })),
    [ask],
  );
  const askText = useCallback(
    (kind: 'note' | 'freetext', initial?: string) =>
      ask<{ text: string; size: number } | null>((resolve) => ({ k: 'text', kind, initial, resolve })),
    [ask],
  );

  /* ------- načítanie bajtov do zobrazenia ------- */
  const reloadView = useCallback(async (bytes: Uint8Array, keepView: boolean) => {
    const c = ctl.current!;
    if (keepView && c.doc) {
      pending.current = { page: c.viewer.currentPageNumber, scale: String(c.viewer.currentScaleValue), rot: c.viewer.pagesRotation };
    } else pending.current = null;
    const r = await c.load(bytes, askPassword, sess.current?.password);
    if (r.password !== undefined && sess.current) sess.current.password = r.password;
    setDoc(r.doc);
    setRev((v) => v + 1);
    return r.doc;
  }, [askPassword]);

  /* ------- ovládač pdf.js a nástroje ------- */
  const emitRef = useRef<(list: NewAnnot[], label: string) => void>(() => {});
  useEffect(() => {
    const c = new PdfController(scrollRef.current!, viewerRef.current!);
    ctl.current = c;
    c.eventBus.on('pagesinit', () => {
      const v = pending.current;
      pending.current = null;
      if (v) {
        c.viewer.pagesRotation = v.rot;
        c.viewer.currentScaleValue = v.scale;
        c.viewer.currentPageNumber = Math.min(v.page, c.doc?.numPages ?? 1);
      } else c.setZoom('page-width');
    });
    c.eventBus.on('pagechanging', (e: { pageNumber: number }) => setPage(e.pageNumber));
    c.eventBus.on('scalechanging', (e: { scale: number; presetValue?: string }) => setZoom({ scale: e.scale, preset: e.presetValue }));
    const onCount = (e: { matchesCount: { current: number; total: number }; state?: number }) =>
      setFind({ cur: e.matchesCount.current, total: e.matchesCount.total, notFound: e.state === 1 });
    c.eventBus.on('updatefindmatchescount', onCount);
    c.eventBus.on('updatefindcontrolstate', onCount);
    const host: ToolHost = {
      tool: () => live.current.tool,
      color: () => live.current.color,
      inkWidth: () => live.current.inkWidth,
      author: () => live.current.author,
      askText: (kind) => askTextRef.current(kind),
      emit: (list, label) => emitRef.current(list, label),
    };
    const tl = new ToolLayer(c, host);
    return () => {
      tl.destroy();
      void c.close();
    };
  }, []);
  const askTextRef = useRef(askText);
  askTextRef.current = askText;

  /* ------- spúšťanie úprav ------- */
  const ensureEditable = useCallback(async () => {
    const cur = sess.current;
    if (!cur || cur.editable) return;
    if (await isEncrypted(cur.bytes)) cur.replaceSilently(await decrypt(cur.bytes, cur.password ?? ''));
    cur.editable = true;
  }, []);

  const apply = useCallback(
    async (label: string, fn: (bytes: Uint8Array) => Promise<Uint8Array>) => {
      const cur = sess.current;
      if (!cur || busy) return false;
      setBusy(label);
      setError(null);
      try {
        await ensureEditable();
        const next = await fn(cur.bytes);
        cur.push(next, label);
        await reloadView(next, true);
        return true;
      } catch (e) {
        setError(friendly(e));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [busy, ensureEditable, reloadView],
  );
  emitRef.current = (list, label) => void apply(label, (b) => addAnnotations(b, list));

  /* ------- otvorenie dokumentu ------- */
  const openFile = useCallback(async (f: PickedFile) => {
    const c = ctl.current;
    if (!c) return;
    if (sess.current?.dirty) {
      const r = await confirm({ title: 'Neuložené zmeny', text: `Dokument ${sess.current.name} má neuložené zmeny. Zahodiť ich a otvoriť nový súbor?`, ok: 'Zahodiť a otvoriť', danger: true });
      if (r !== 'ok') return;
    }
    setBusy('Otváram dokument…');
    setError(null);
    clearPrintRoot();
    const prev = sess.current;
    try {
      const next = new Session(f.name, f.data, f.path);
      sess.current = next;
      await reloadView(f.data, false);
      setPage(1);
      setSel([]);
      setFileKey((k) => k + 1);
      setQuery('');
      setFind({ cur: 0, total: 0, notFound: false });
      document.title = `${f.name} – Via.Imagia PDF ProViewer`;
    } catch (e) {
      sess.current = prev && prev !== sess.current ? (c.doc ? prev : null) : prev;
      if (!c.doc) {
        sess.current = null;
        setDoc(null);
        document.title = 'Via.Imagia PDF ProViewer';
      }
      if (!(e instanceof PasswordCancelled)) setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }, [confirm, reloadView]);

  const doOpen = useCallback(async () => {
    try {
      const f = await pickPdf();
      if (f) await openFile(f);
    } catch (e) {
      setError(friendly(e));
    }
  }, [openFile]);

  useEffect(() => {
    const un = listenExternalOpen(openFile, setError);
    return () => { void un.then((f) => f()); };
  }, [openFile]);

  /* ------- uloženie ------- */
  const doSave = useCallback(async (asNew: boolean) => {
    const cur = sess.current;
    if (!cur || busy) return;
    try {
      let bytes = cur.bytes;
      if (cur.password) {
        const r = await confirm({ title: 'Dokument je chránený heslom', text: 'Uložiť dokument s tým istým heslom (AES-256)?', ok: 'Uložiť s heslom', extra: 'Uložiť bez hesla' });
        if (r === 'cancel') return;
        setBusy('Ukladám…');
        if (r === 'ok') bytes = await encrypt(bytes, cur.password, cur.password);
      }
      const base = cur.name.replace(/\.pdf$/i, '');
      let path = asNew ? undefined : cur.path;
      if (path) {
        const r = await confirm({ title: 'Prepísať súbor?', text: `Pôvodný súbor ${cur.name} sa prepíše upravenou verziou.`, ok: 'Prepísať' });
        if (r !== 'ok') return;
      }
      setBusy('Ukladám…');
      const name = path || !cur.dirty ? cur.name : `${base}-upravene.pdf`;
      const res = await saveFile(name, bytes, { mime: 'application/pdf', ext: 'pdf', label: 'Dokumenty PDF', path });
      if (res) {
        cur.markSaved(res.name, res.path);
        document.title = `${res.name} – Via.Imagia PDF ProViewer`;
        setInfo(`Uložené: ${res.name}`);
        setRev((v) => v + 1);
      }
      path = undefined;
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }, [busy, confirm]);

  useEffect(() => {
    if (!info) return;
    const t = setTimeout(() => setInfo(null), 3500);
    return () => clearTimeout(t);
  }, [info]);

  /* ------- späť / znova ------- */
  const doUndo = useCallback(async (redo = false) => {
    const cur = sess.current;
    if (!cur || busy) return;
    if (!(redo ? cur.redo() : cur.undo())) return;
    setBusy(redo ? 'Znova…' : 'Späť…');
    try {
      await reloadView(cur.bytes, true);
      setSel([]);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }, [busy, reloadView]);

  /* ------- vyhľadávanie ------- */
  useEffect(() => {
    const t = setTimeout(() => ctl.current?.find(query, {}), 200);
    return () => clearTimeout(t);
  }, [query, fileKey, rev]);
  const findNext = (previous: boolean) => ctl.current?.find(query, { again: true, previous });

  /* ------- tlač ------- */
  const doPrint = useCallback(async () => {
    if (!doc) return;
    cancelPrint.current = false;
    setPrinting({ done: 0, total: doc.numPages });
    try {
      await printDocument(doc, (done, total) => setPrinting({ done, total }), () => cancelPrint.current);
    } catch (e) {
      setError('Tlač sa nepodarila: ' + friendly(e));
    } finally {
      setPrinting(null);
    }
  }, [doc]);

  /* ------- strany ------- */
  const targets = () => (sel.length ? sel : [page]);

  const pageOps = {
    rotate: (d: 90 | 270) => { const t = targets(); void apply('Otočenie strán', (b) => rotatePages(b, t, d)).then((ok) => ok && setSel(t)); },
    remove: async () => {
      const t = targets();
      if (t.length >= pages) return setError('Dokument musí mať aspoň jednu stranu.');
      const r = await confirm({ title: 'Zmazať strany?', text: `Zmazať ${t.length === 1 ? 'stranu ' + t[0] : t.length + ' strán'}? Zmenu môžete vrátiť tlačidlom Späť.`, ok: 'Zmazať', danger: true });
      if (r !== 'ok') return;
      const keep = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => !t.includes(n));
      if (await apply('Zmazanie strán', (b) => keepPages(b, keep))) setSel([]);
    },
    blank: () => { const after = Math.max(...targets()); void apply('Vloženie prázdnej strany', (b) => insertBlank(b, after)).then((ok) => ok && setSel([after + 1])); },
    reorder: (order: number[]) => { void apply('Zmena poradia strán', (b) => keepPages(b, order)).then((ok) => { if (ok) setSel(sel.map((n) => order.indexOf(n) + 1).sort((a, b) => a - b)); }); },
  };

  const openSplit = async () => {
    let starts: number[] | null = null;
    try {
      const out = (await doc?.getOutline()) as Array<{ dest: unknown }> | null;
      if (out?.length && doc) {
        const idx: number[] = [];
        for (const it of out) {
          let d = it.dest as unknown;
          if (typeof d === 'string') d = await doc.getDestination(d);
          if (Array.isArray(d) && d[0] && typeof d[0] === 'object') idx.push((await doc.getPageIndex(d[0] as never)) + 1);
        }
        const u = [...new Set(idx)].sort((a, b) => a - b);
        if (u.length > 1) { if (u[0] !== 1) u.unshift(1); starts = u; }
      }
    } catch { /* bez záložiek */ }
    setDlg({ k: 'split', starts });
  };

  const openMerge = async () => {
    setBusy('Pripravujem…');
    try {
      await ensureEditable();
      setDlg({ k: 'merge' });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };
  const doMerge = async (items: MergeItem[]) => {
    setDlg(null);
    if (await apply('Zlúčenie dokumentov', async () => mergeFiles(items))) { setSel([]); setInfo('Dokumenty zlúčené.'); }
  };
  const doSplit = async (groups: number[][]) => {
    setDlg(null);
    const cur = sess.current;
    if (!cur) return;
    setBusy('Rozdeľujem dokument…');
    try {
      await ensureEditable();
      const base = cur.name.replace(/\.pdf$/i, '');
      const parts = await splitByRanges(cur.bytes, base, groups);
      const where = await saveFiles(parts.map((p) => ({ name: p.name, data: p.bytes })), `${base}_rozdelene.zip`);
      if (where) setInfo(`Uložených súborov: ${parts.length}`);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };
  const doExtract = async (pgs: number[]) => {
    setDlg(null);
    const cur = sess.current;
    if (!cur) return;
    setBusy('Extrahujem strany…');
    try {
      await ensureEditable();
      const out = await keepPages(cur.bytes, pgs);
      const res = await saveFile(cur.name.replace(/\.pdf$/i, '') + '_vyber.pdf', out, { mime: 'application/pdf', ext: 'pdf', label: 'Dokumenty PDF' });
      if (res) setInfo(`Uložené: ${res.name}`);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };

  /* ------- anotácie: mazanie a úprava ------- */
  const delAnnot = async (a: AnnotInfo) => { await apply('Zmazanie anotácie', (b) => removeAnnotation(b, a.obj)); };
  const editAnnot = async (a: AnnotInfo) => {
    const r = await askText('note', a.text);
    if (r?.text.trim()) await apply('Úprava poznámky', (b) => setAnnotationText(b, a.obj, r.text));
  };

  /* ------- klávesové skratky ------- */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const c = ctl.current;
      const inField = (e.target as HTMLElement)?.matches?.('input,textarea,select');
      if (k === 'o') { e.preventDefault(); void doOpen(); }
      else if (k === 's' && doc) { e.preventDefault(); void doSave(e.shiftKey); }
      else if (k === 'z' && doc && !inField) { e.preventDefault(); void doUndo(e.shiftKey); }
      else if (k === 'y' && doc && !inField) { e.preventDefault(); void doUndo(true); }
      else if (k === 'f' && doc) { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
      else if (k === 'p' && doc) { e.preventDefault(); void doPrint(); }
      else if ((k === '=' || k === '+') && doc) { e.preventDefault(); c?.zoomIn(); }
      else if (k === '-' && doc) { e.preventDefault(); c?.zoomOut(); }
      else if (k === '0' && doc) { e.preventDefault(); c?.setZoom('page-width'); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [doc, doOpen, doPrint, doSave, doUndo]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => ctl.current?.refit()); });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const w = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !ctl.current?.doc) return;
      e.preventDefault();
      if (e.deltaY < 0) ctl.current.zoomIn(); else ctl.current.zoomOut();
    };
    el.addEventListener('wheel', w, { passive: false });
    return () => el.removeEventListener('wheel', w);
  }, []);

  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (sess.current?.dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.pdf')) return setError('Pretiahnutý súbor nie je PDF.');
    await openFile(await readFile(f));
  };

  const chooseTool = (t: Tool) => { setTool(t); setColor(DEFAULT_COLOR[t]); };
  const chooseMode = (m: Mode) => {
    setMode(m);
    if (m === 'comment') chooseTool('hl'); else setTool('select');
    if (m === 'pages') setSel([page]);
  };

  const zoomValue = (() => {
    if (zoom.preset && ZOOMS.some(([v]) => v === zoom.preset)) return zoom.preset;
    const m = ZOOMS.find(([v]) => Math.abs(parseFloat(v) - zoom.scale) < 0.005);
    return m ? m[0] : 'custom';
  })();
  const pct = Math.round(zoom.scale * 100);
  const name = s?.name ?? '';
  const dirty = !!s?.dirty;
  void rev;

  const toolBtn = (t: Tool, label: string) => (
    <button className={'btn' + (tool === t ? ' on' : '')} aria-pressed={tool === t} onClick={() => chooseTool(t)}>{label}</button>
  );
  const hint: Record<Tool, string> = {
    select: 'Vyberte nástroj.', hl: 'Označte text myšou.', ul: 'Označte text myšou.', st: 'Označte text myšou.',
    ink: 'Ťahajte myšou po strane.', note: 'Kliknite na miesto poznámky.', freetext: 'Ťahajte obdĺžnik pre textové pole.',
  };

  return (
    <div
      className={'app' + (darkPages ? ' dark-pages' : '')}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={onDrop}
    >
      <header className="tb">
        <div className="logo">Via.<span>Imagia</span><small>PDF ProViewer</small></div>
        <div className="dtab" title={name}>{dirty ? '• ' : ''}{name || 'Žiadny dokument'}</div>
        <button className="btn" onClick={doOpen}>Otvoriť…</button>
        <button className="btn" disabled={!doc || !s?.canUndo || !!busy} onClick={() => doUndo(false)} title={s?.lastLabel ? `Späť: ${s.lastLabel}` : 'Späť'}>Späť</button>
        <button className="btn" disabled={!doc || !s?.canRedo || !!busy} onClick={() => doUndo(true)}>Znova</button>
        <button className="btn" disabled={!doc || !!busy} onClick={() => doSave(false)}>Uložiť</button>
        <button className="btn" disabled={!doc || !!busy} onClick={() => doSave(true)}>Uložiť ako…</button>
        <div className="sp" />
        <label className="srch">
          <span aria-hidden="true">⌕</span>
          <input
            ref={searchRef}
            type="search"
            placeholder="Hľadať v dokumente"
            aria-label="Hľadať v dokumente"
            value={query}
            disabled={!doc}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); findNext(e.shiftKey); }
              if (e.key === 'Escape') setQuery('');
            }}
          />
          <span className="qc" aria-live="polite">
            {query && (find.total ? `${find.cur} / ${find.total}` : find.notFound ? 'nenájdené' : '')}
          </span>
        </label>
        <button className="btn" disabled={!query || !find.total} onClick={() => findNext(true)} aria-label="Predchádzajúci výskyt">↑</button>
        <button className="btn" disabled={!query || !find.total} onClick={() => findNext(false)} aria-label="Nasledujúci výskyt">↓</button>
      </header>

      <nav className="modes" aria-label="Režimy">
        {MODES.map(([label, id, soon]) => (
          <button key={label} aria-selected={id === mode} disabled={!id || !doc} title={soon ? `Pripravujeme (${soon})` : undefined} onClick={() => id && chooseMode(id)}>
            {label}
          </button>
        ))}
      </nav>

      <div className="ctx">
        {mode === 'comment' && (
          <>
            {toolBtn('select', 'Výber')}{toolBtn('hl', 'Zvýrazniť')}{toolBtn('ul', 'Podčiarknuť')}{toolBtn('st', 'Prečiarknuť')}
            {toolBtn('ink', 'Kresliť')}{toolBtn('note', 'Poznámka')}{toolBtn('freetext', 'Textové pole')}
            <span className="sep" />
            <span className="swatches" role="group" aria-label="Farba">
              {PALETTE.map(([n, c]) => (
                <button key={n} className={'sw' + (color.join() === c.join() ? ' on' : '')} style={{ background: rgbCss(c) }} aria-label={n} aria-pressed={color.join() === c.join()} onClick={() => setColor(c)} />
              ))}
            </span>
            {tool === 'ink' && (
              <label>Hrúbka <select value={inkWidth} onChange={(e) => setInkWidth(+e.target.value)}>{[1, 2, 4, 6].map((w) => <option key={w} value={w}>{w} pt</option>)}</select></label>
            )}
            <span className="hint">{hint[tool]}</span>
          </>
        )}
        {mode === 'pages' && (
          <>
            <button className="btn" disabled={!!busy} onClick={() => pageOps.rotate(270)}>Otočiť vľavo</button>
            <button className="btn" disabled={!!busy} onClick={() => pageOps.rotate(90)}>Otočiť vpravo</button>
            <button className="btn dng" disabled={!!busy} onClick={pageOps.remove}>Zmazať</button>
            <button className="btn" disabled={!!busy} onClick={pageOps.blank}>Vložiť prázdnu</button>
            <span className="sep" />
            <button className="btn" disabled={!!busy} onClick={openMerge}>Zlúčiť PDF…</button>
            <button className="btn" disabled={!!busy} onClick={openSplit}>Rozdeliť…</button>
            <button className="btn" disabled={!!busy} onClick={() => setDlg({ k: 'extract' })}>Extrahovať…</button>
            <span className="hint">{sel.length ? `Vybrané strany: ${sel.length}` : 'Vyberte strany (Ctrl/⌘ a Shift pre viac), ťahaním meníte poradie.'}</span>
          </>
        )}
        {mode === 'view' && null}
        {mode !== 'pages' && (
          <>
            {mode === 'comment' && <span className="sep" />}
            <button className={'btn' + (side === 'th' ? ' on' : '')} disabled={!doc} onClick={() => setSide(side === 'th' ? null : 'th')} aria-pressed={side === 'th'}>Miniatúry</button>
            <button className={'btn' + (side === 'bm' ? ' on' : '')} disabled={!doc} onClick={() => setSide(side === 'bm' ? null : 'bm')} aria-pressed={side === 'bm'}>Záložky</button>
            <span className="sep" />
            <button className="btn" disabled={!doc || page <= 1} onClick={() => ctl.current?.goTo(page - 1)} aria-label="Predchádzajúca strana">‹</button>
            <input className="pg" type="number" min={1} max={pages || 1} value={doc ? page : ''} disabled={!doc} aria-label="Číslo strany" onChange={(e) => e.target.value && ctl.current?.goTo(parseInt(e.target.value, 10))} />
            <span>/ {pages || '—'}</span>
            <button className="btn" disabled={!doc || page >= pages} onClick={() => ctl.current?.goTo(page + 1)} aria-label="Nasledujúca strana">›</button>
            <span className="sep" />
            <button className="btn" disabled={!doc} onClick={() => ctl.current?.zoomOut()} aria-label="Oddialiť">−</button>
            <select disabled={!doc} aria-label="Priblíženie" value={zoomValue} onChange={(e) => e.target.value !== 'custom' && ctl.current?.setZoom(e.target.value)}>
              {zoomValue === 'custom' && <option value="custom">{pct} %</option>}
              {ZOOMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <button className="btn" disabled={!doc} onClick={() => ctl.current?.zoomIn()} aria-label="Priblížiť">+</button>
            <button className="btn" disabled={!doc} onClick={() => ctl.current?.rotate()}>Otočiť zobrazenie</button>
          </>
        )}
        <span className="sp" />
        <button className="btn" disabled={!doc} onClick={doPrint}>Tlačiť</button>
        <button className="btn" disabled={!doc} onClick={() => setDlg({ k: 'props' })}>Vlastnosti</button>
        <button className={'btn' + (darkPages ? ' on' : '')} disabled={!doc} aria-pressed={darkPages} onClick={() => setDarkPages(!darkPages)}>Tmavé strany</button>
        <button className="btn" aria-pressed={theme === 'dark'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? 'Svetlé rozhranie' : 'Tmavé rozhranie'}
        </button>
      </div>

      {error && (
        <div className="banner" role="alert">
          <span>{error}</span>
          <button className="btn" onClick={() => setError(null)}>Zavrieť</button>
        </div>
      )}
      {info && <div className="okbanner" role="status">{info}</div>}

      <div className="main">
        {doc && side && mode !== 'pages' && (
          <aside className="side" aria-label={side === 'th' ? 'Miniatúry strán' : 'Záložky'}>
            {side === 'th' ? (
              <Thumbnails key={`${fileKey}-${rev}`} doc={doc} current={page} onGo={(n) => ctl.current?.goTo(n)} />
            ) : (
              <Outline key={`${fileKey}-${rev}`} doc={doc} onGo={(d) => d && void ctl.current?.linkService.goToDestination(d)} />
            )}
          </aside>
        )}
        <div className="stage">
          <div
            className={`scroll tool-${mode === 'comment' ? tool : 'select'}`}
            ref={scrollRef}
            tabIndex={0}
            aria-label="Zobrazenie dokumentu"
          >
            <div className="pdfViewer" ref={viewerRef} />
          </div>
          {doc && mode === 'pages' && (
            <div className="gridwrap">
              <PagesGrid key={rev} doc={doc} selection={sel} onSelect={setSel} onReorder={pageOps.reorder} />
            </div>
          )}
          {!doc && (
            <div className="empty">
              <div className="drop">
                <h2>{busy ? 'Otváram dokument…' : 'Otvorte dokument PDF'}</h2>
                <p>Pretiahnite súbor do tohto okna alebo ho vyberte z disku.</p>
                <button className="btn pri" onClick={doOpen} disabled={!!busy}>Otvoriť súbor…</button>
                <p className="muted">Skratka: Ctrl+O (na Macu ⌘O)</p>
              </div>
            </div>
          )}
          {dragging && <div className="dropov">Pustite súbor a otvorí sa</div>}
          {busy && doc && <div className="busyov" role="status" aria-live="polite">{busy}</div>}
        </div>
        {doc && mode !== 'view' && (
          <aside className="right">
            {mode === 'comment' && (
              <CommentsPanel
                list={annots}
                author={author}
                setAuthor={setAuthor}
                onGo={(n) => ctl.current?.goTo(n)}
                onDelete={delAnnot}
                onEdit={editAnnot}
              />
            )}
            {mode === 'pages' && (
              <>
                <h4>Správa strán</h4>
                <p>Strán v dokumente: {pages}. Zmeny platia hneď a dajú sa vrátiť tlačidlom Späť. Uložiť ich treba tlačidlom Uložiť.</p>
                <p>Zlúčením sa dokument nahradí spojeným dokumentom. Rozdelenie a extrakcia ukladajú nové súbory a dokument nemenia.</p>
              </>
            )}
          </aside>
        )}
      </div>

      <footer className="sb">
        <span>{doc ? `Strana ${page} z ${pages}` : 'Pripravený'}</span>
        <span>{doc ? `Priblíženie ${pct} %` : ''}</span>
        <span className="sp" />
        <span>Súbor sa spracúva lokálne, nič neopúšťa počítač</span>
      </footer>

      {req?.k === 'password' && <PasswordDialog wrong={req.wrong} onSubmit={(v) => { req.resolve(v); setReq(null); }} />}
      {req?.k === 'confirm' && (
        <ConfirmDialog
          title={req.title} text={req.text} ok={req.ok} danger={req.danger}
          extra={req.extra ? { label: req.extra, value: 'extra' } : undefined}
          onResult={(r) => { req.resolve(r); setReq(null); }}
        />
      )}
      {req?.k === 'text' && <TextPromptDialog kind={req.kind} initial={req.initial} onSubmit={(r) => { req.resolve(r); setReq(null); }} />}
      {printing && <PrintDialog done={printing.done} total={printing.total} onCancel={() => { cancelPrint.current = true; }} />}
      {dlg?.k === 'props' && doc && s && <PropsDialog doc={doc} name={s.name} size={s.bytes.byteLength} onClose={() => setDlg(null)} />}
      {dlg?.k === 'merge' && s && (
        <MergeDialog currentName={s.name} currentBytes={s.bytes} askPassword={askPassword} onClose={() => setDlg(null)} onMerge={doMerge} />
      )}
      {dlg?.k === 'split' && <SplitDialog total={pages} bookmarkStarts={dlg.starts} onClose={() => setDlg(null)} onSplit={doSplit} />}
      {dlg?.k === 'extract' && <ExtractDialog total={pages} initial={sel.length ? sel.join(',') : String(page)} onClose={() => setDlg(null)} onExtract={doExtract} />}
    </div>
  );
}
