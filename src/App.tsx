import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { openAux, PasswordCancelled, PdfController } from './engine/controller';
import { clearPrintRoot, printDocument } from './engine/print';
import { ToolLayer, type Tool, type ToolHost } from './engine/tools';
import { listenExternalOpen, openDocumentLink, pickFiles, pickPdf, readFile, saveFile, saveFiles, type PickedFile } from './platform';
import { Session, type Protect } from './session';
import { addAnnotations, removeAnnotation, setAnnotationText, type NewAnnot, type RGB } from './ops/annots';
import { decrypt, encrypt, isEncrypted, optimize } from './ops/qpdf';
import { OCR_LANGS, ocrPdf } from './ops/ocr';
import { findMarks, redact, type Mark } from './ops/redact';
import { parseRanges } from './ops/ranges';
import { CompareDialog, FindMarksDialog, OcrDialog, RedactApplyDialog, ReplaceDialog, SaveAsDialog, type OcrParams, type RedactParams, type ReplaceParams, type SaveFormat } from './components/Dialogs3';
import { exportDocx, exportTxt } from './ops/textexport';
import { AboutDialog, APP_VERSION } from './components/About';
import { applyCustomColors, type Custom, type Layout } from './custom';
import { HeaderBrand, Icon, type IconName } from './components/Icons';
import HelpPanel, { helpChapter } from './components/HelpPanel';
import { applyReplace, planReplace, textItemAt, type ReplaceItem } from './ops/textedit';
import { PDFDocument, PDFName } from 'pdf-lib';
import { addField, clearForm, flattenForm } from './ops/forms';
import { placeImage, signPdf, verifySignatures, type SigStatus } from './ops/sign';
import { CertSignDialog, ExportImagesDialog, ProtectDialog, SigListDialog, SignDrawDialog, loadSigs, type CertSignParams, type ExportParams, type SavedSig } from './components/Dialogs2';
import { SigLayer, dataUrlBytes, floatingRect, makeFloating, type Floating } from './components/FloatingSig';
import { createPortal } from 'react-dom';
import { groupsOfN as _g, insertBlank, keepPages, mergeFiles, rotatePages, splitByRanges, type MergeItem } from './ops/pages';
import Thumbnails from './components/Thumbnails';
import { startUpdater, installUpdate, useUpdateState } from './updater';
import Outline from './components/Outline';
import PagesGrid from './components/PagesGrid';
import CommentsPanel, { useAnnotations, type AnnotInfo } from './components/CommentsPanel';
import {
  ConfirmDialog, ExtractDialog, MergeDialog, PasswordDialog, PrintDialog, PropsDialog, SplitDialog, TextPromptDialog,
} from './components/Dialogs';

void _g;

type Side = 'th' | 'bm' | null;
type Theme = 'light' | 'dark';
type Ui = Layout | 'custom';
type Mode = 'view' | 'comment' | 'pages' | 'forms' | 'sign' | 'protect' | 'redact' | 'ocr' | 'tools' | 'edit';

const ZOOMS: [string, string][] = [
  ['page-width', 'Na šírku'],
  ['page-fit', 'Celá strana'],
  ['0.5', '50 %'], ['0.75', '75 %'], ['1', '100 %'], ['1.25', '125 %'],
  ['1.5', '150 %'], ['2', '200 %'], ['3', '300 %'], ['4', '400 %'],
];

const MODES: { label: string; id: Mode; icon: IconName; gap?: boolean; title: string }[] = [
  { label: 'Čítať', id: 'view', icon: 'eye', title: 'Čítanie' },
  { label: 'Komentáre', id: 'comment', icon: 'comment', gap: true, title: 'Komentáre' },
  { label: 'Upraviť text', id: 'edit', icon: 'text', title: 'Úprava textu' },
  { label: 'Formuláre', id: 'forms', icon: 'form', title: 'Formuláre' },
  { label: 'Podpis', id: 'sign', icon: 'sign', title: 'Podpis' },
  { label: 'Strany', id: 'pages', icon: 'pages', gap: true, title: 'Správa strán' },
  { label: 'OCR', id: 'ocr', icon: 'ocr', title: 'OCR' },
  { label: 'Ochrana', id: 'protect', icon: 'lock', gap: true, title: 'Ochrana' },
  { label: 'Redakcia', id: 'redact', icon: 'redact', title: 'Redakcia' },
  { label: 'Nástroje', id: 'tools', icon: 'tools', title: 'Nástroje' },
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
  ink: PALETTE[4][1], note: PALETTE[0][1], freetext: PALETTE[5][1], ftext: PALETTE[5][1], fcheck: PALETTE[5][1], place: PALETTE[5][1], redact: PALETTE[5][1],
};
const rgbCss = (c: RGB) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

function friendly(e: unknown): string {
  const n = e instanceof Error ? e.name : '';
  if (n === 'InvalidPDFException') return 'Súbor nie je platný PDF alebo je poškodený.';
  if (n === 'MissingPDFException') return 'Súbor sa nenašiel.';
  if (e instanceof Error && /is encrypted/i.test(e.message)) return 'Dokument je chránený (šifrovaný) a nepodarilo sa ho pripraviť na úpravy. Skúste ho zavrieť a otvoriť znova; ak má heslo, zadajte ho pri otvorení.';
  return e instanceof Error ? e.message : String(e);
}

function initialUi(custom: Custom | null): Ui {
  if (custom?.theme) {
    // vlastná téma je predvolená, kým si používateľ sám nevyberie inú
    try {
      const s = localStorage.getItem('via-custom-ui');
      if (s === 'via' || s === 'm365') return s;
    } catch { /* úložisko nemusí byť dostupné */ }
    return 'custom';
  }
  try { return localStorage.getItem('via-ui') === 'm365' ? 'm365' : 'via'; } catch { return 'via'; }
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
type Pending = { kind: 'image'; data: Uint8Array; mime: 'image/png' | 'image/jpeg' } | { kind: 'cert'; p: CertSignParams };

export default function App({ custom }: { custom: Custom | null }) {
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
  const [ui, setUi] = useState<Ui>(() => initialUi(custom));
  const ownTheme = ui === 'custom' ? custom?.theme ?? null : null;
  const layout: Layout = ownTheme ? ownTheme.layout : ui === 'm365' ? 'm365' : 'via';
  const [darkPages, setDarkPages] = useState(false);
  const [editPerm, setEditPerm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [help, setHelp] = useState<string | null>(null);
  const [dlg, setDlg] = useState<null | { k: 'props' | 'merge' | 'extract' | 'draw' | 'cert' | 'protect' | 'export' | 'ocr' | 'findmarks' | 'redactgo' | 'replace' | 'saveas' | 'about' } | { k: 'compare'; a: import('pdfjs-dist').PDFDocumentProxy; b: import('pdfjs-dist').PDFDocumentProxy; nameB: string; destroy: () => Promise<void> } | { k: 'split'; starts: number[] | null } | { k: 'sigs'; list: SigStatus[] }>(null);
  const [placing, setPlacing] = useState<Pending | null>(null);
  const [sigs, setSigs] = useState<Floating[]>([]);
  const [selSig, setSelSig] = useState<number | null>(null);
  const sigsRef = useRef<Floating[]>([]);
  sigsRef.current = sigs;
  const flushRef = useRef<() => Promise<void>>(async () => {});
  const [savedSigs, setSavedSigs] = useState<SavedSig[]>(loadSigs);
  const [hlFields, setHlFields] = useState(true);
  const [hasForm, setHasForm] = useState(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [cancellable, setCancellable] = useState(false);
  const cancelFlag = useRef(false);
  const [req, setReq] = useState<Req | null>(null);
  const [printing, setPrinting] = useState<{ done: number; total: number } | null>(null);
  const cancelPrint = useRef(false);

  const s = sess.current;
  const pages = doc?.numPages ?? 0;
  const annots = useAnnotations(mode === 'comment' ? doc : null, rev);

  /* ------- pomocné: ref-y pre nástroje ------- */
  const [askComment, setAskComment] = useState(false);
  const [ocrDone, setOcrDone] = useState<number | null>(null);
  const live = useRef({ tool, color, inkWidth, author, askComment });
  live.current = { tool, color, inkWidth, author, askComment };

  const setAuthor = (a: string) => {
    setAuthorState(a);
    try { localStorage.setItem('via-author', a); } catch { /* ignoruj */ }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('via-theme', theme); } catch { /* ignoruj */ }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.ui = layout;
    // s vlastnou témou sa voľba pamätá zvlášť, aby po odstránení custom/ platila pôvodná
    if (custom?.theme) return;
    try { localStorage.setItem('via-ui', ui); } catch { /* ignoruj */ }
  }, [ui, layout, custom]);

  useLayoutEffect(() => {
    if (!custom?.theme) return;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.ui = layout;
    applyCustomColors(ownTheme, theme === 'dark');
  }, [custom, ownTheme, layout, theme]);

  const uiNames: Record<Ui, string> = { via: 'Via', m365: 'Microsoft 365', custom: custom?.theme?.name ?? '' };
  const nextUi: Ui = ui === 'via' ? 'm365' : ui === 'm365' && custom?.theme ? 'custom' : 'via';
  const switchUi = () => {
    setUi(nextUi);
    if (custom?.theme) try { localStorage.setItem('via-custom-ui', nextUi); } catch { /* ignoruj */ }
  };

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

  /** Odkaz z dokumentu otvorí v predvolenom prehliadači, až keď používateľ uvidí celú adresu a potvrdí ju. */
  const openDocLink = async (url: string) => {
    if (!/^(https?|mailto):/i.test(url)) {
      setError(`Tento typ odkazu program neotvára: ${url}`);
      return;
    }
    const mail = /^mailto:/i.test(url);
    const r = await confirm({
      title: 'Otvoriť odkaz z dokumentu',
      text: `${mail ? 'Odkaz sa otvorí v poštovom programe' : 'Odkaz sa otvorí v internetovom prehliadači'}, dokument ostane otvorený:\n${url}`,
      ok: 'Otvoriť',
    });
    if (r !== 'ok') return;
    try { await openDocumentLink(url); } catch (e) { setError(`Odkaz sa nepodarilo otvoriť: ${String(e)}`); }
  };
  const openDocLinkRef = useRef(openDocLink);
  openDocLinkRef.current = openDocLink;

  /* ------- ovládač pdf.js a nástroje ------- */
  const emitRef = useRef<(list: NewAnnot[], label: string) => void>(() => {});
  useEffect(() => {
    const c = new PdfController(scrollRef.current!, viewerRef.current!);
    ctl.current = c;
    // Webový odkaz v PDF by inak nahradil celé okno programu a neuložené zmeny by sa stratili.
    const onLink = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      const url = a?.getAttribute('href') ?? '';
      if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) return; // odkaz vnútri dokumentu rieši pdf.js
      e.preventDefault();
      e.stopPropagation();
      if (e.button < 2) void openDocLinkRef.current(url);
    };
    const viewerEl = viewerRef.current!;
    viewerEl.addEventListener('click', onLink, true);
    viewerEl.addEventListener('auxclick', onLink, true);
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
      askComment: () => live.current.askComment,
      emit: (list, label) => emitRef.current(list, label),
      place: (kind, pg, rect) => placeRef.current(kind, pg, rect),
    };
    const tl = new ToolLayer(c, host);
    return () => {
      tl.destroy();
      void c.close();
    };
  }, []);
  const placeRef = useRef<(kind: 'ftext' | 'fcheck' | 'place' | 'redact', pg: number, rect: [number, number, number, number]) => void>(() => {});
  const askTextRef = useRef(askText);
  askTextRef.current = askText;

  /* ------- spúšťanie úprav ------- */
  const ensureEditable = useCallback(async () => {
    const cur = sess.current;
    if (!cur || cur.editable) return;
    if (await isEncrypted(cur.bytes)) cur.replaceSilently(await decrypt(cur.bytes, cur.password ?? ''));
    cur.editable = true;
  }, []);

  /** Uloží hodnoty vyplnené vo formulári do pracovnej kópie (ak nejaké sú). */
  const commitForms = useCallback(async () => {
    const cur = sess.current;
    const d = ctl.current?.doc;
    if (!cur || !d || d.annotationStorage.size === 0) return;
    await ensureEditable();
    const out = await d.saveDocument();
    cur.push(out, 'Vyplnenie formulára');
    await reloadView(out, true);
  }, [ensureEditable, reloadView]);
  const commitRef = useRef(commitForms);
  commitRef.current = commitForms;

  const apply = useCallback(
    async (label: string, fn: (bytes: Uint8Array) => Promise<Uint8Array>) => {
      const cur = sess.current;
      if (!cur || busy) return false;
      setBusy(label);
      setError(null);
      try {
        await ensureEditable();
        await commitRef.current();
        await flushRef.current();
        const next = await fn(sess.current!.bytes);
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
    if (sess.current && (sess.current.dirty || sigsRef.current.length)) {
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
      if (next.password) {
        next.protect = { user: next.password, owner: next.password, print: true, copy: true, modify: true };
        next.savedProtect = next.protect;
        await ensureEditable();
        await reloadView(next.bytes, false);
      }
      setPage(1);
      setSel([]);
      dropSigs();
      setOcrDone(null);
      setFileKey((k) => k + 1);
      setQuery('');
      setFind({ cur: 0, total: 0, notFound: false });
      document.title = `${f.name} – Via.Imagia PDF Editor`;
    } catch (e) {
      sess.current = prev && prev !== sess.current ? (c.doc ? prev : null) : prev;
      if (!c.doc) {
        sess.current = null;
        setDoc(null);
        document.title = 'Via.Imagia PDF Editor';
      }
      if (!(e instanceof PasswordCancelled)) setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }, [confirm, reloadView, ensureEditable]);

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
      await commitForms();
      await flushSigs();
      let bytes = sess.current!.bytes;
      if (cur.protect) {
        if ((await verifySignatures(bytes)).length > 0) {
          setError('Dokument s digitálnym podpisom nemožno uložiť s heslom, pretože šifrovanie by podpis zneplatnilo. Odstráňte ochranu v režime Ochrana.');
          return;
        }
        setBusy('Ukladám…');
        bytes = await encrypt(bytes, cur.protect.user, cur.protect.owner, { print: cur.protect.print, copy: cur.protect.copy, modify: cur.protect.modify });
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
        document.title = `${res.name} – Via.Imagia PDF Editor`;
        setInfo(`Uložené: ${res.name}`);
        setRev((v) => v + 1);
      }
      path = undefined;
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }, [busy, confirm, commitForms]);

  /** Uloží text dokumentu ako Word alebo obyčajný text. */
  const doExportText = useCallback(async (fmt: 'docx' | 'txt') => {
    const cur = sess.current;
    if (!cur || busy) return;
    setError(null);
    try {
      setBusy('Pripravujem text…');
      await commitForms();
      const d = ctl.current!.doc!;
      const prog = (n: number, t: number) => setBusy(`Pripravujem text: strana ${n} / ${t}`);
      const base = cur.name.replace(/\.pdf$/i, '');
      const data = fmt === 'docx' ? await exportDocx(d, base, prog) : await exportTxt(d, prog);
      setBusy('Ukladám…');
      const res = fmt === 'docx'
        ? await saveFile(`${base}.docx`, data, { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: 'docx', label: 'Dokument Word' })
        : await saveFile(`${base}.txt`, data, { mime: 'text/plain;charset=utf-8', ext: 'txt', label: 'Text' });
      if (res) setInfo(`Uložené: ${res.name}`);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  }, [busy, commitForms]);
  const doSaveAs = (f: SaveFormat) => {
    setDlg(null);
    if (f === 'pdf') void doSave(true);
    else void doExportText(f);
  };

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
    try {
      await flushRef.current();
      const doc = ctl.current!.doc!;
      setPrinting({ done: 0, total: doc.numPages });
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
    if (r?.text.trim()) await apply('Komentár', (b) => setAnnotationText(b, a.obj, r.text));
  };

  /* ------- formuláre, podpisy, ochrana, export ------- */
  const placingRef = useRef<Pending | null>(null);
  placingRef.current = placing;
  const [hasSigs, setHasSigs] = useState(false);

  useEffect(() => {
    let dead = false;
    setHasForm(false);
    if (!doc) return;
    (async () => {
      for (let n = 1; n <= Math.min(doc.numPages, 300) && !dead; n++) {
        const list = (await (await doc.getPage(n)).getAnnotations()) as { subtype: string; fieldType?: string }[];
        if (list.some((x) => x.subtype === 'Widget' && x.fieldType && x.fieldType !== 'Sig')) {
          if (!dead) setHasForm(true);
          return;
        }
      }
    })().catch(() => {});
    return () => { dead = true; };
  }, [doc, rev]);

  placeRef.current = (kind, pg, rect) => {
    if (kind === 'redact') {
      setMarks((m) => [...m, { page: pg + 1, rect }]);
      return;
    }
    if (kind !== 'place') {
      void apply('Pridanie poľa formulára', (b) => addField(b, { kind: kind === 'ftext' ? 'text' : 'check', page: pg, rect }));
      return;
    }
    const pend = placingRef.current;
    if (!pend) return;
    setPlacing(null);
    setTool('select');
    if (pend.kind === 'image') {
      void apply('Vloženie podpisu', (b) => placeImage(b, { page: pg, rect, image: pend.data, mime: pend.mime }));
    } else {
      void runCertSign(pend.p, { page: pg, rect });
    }
  };

  const runCertSign = async (p: CertSignParams, visible?: { page: number; rect: [number, number, number, number] }) => {
    if (sess.current?.protect) {
      setError('Dokument má nastavené heslo. Podpis certifikátom treba urobiť bez ochrany heslom (šifrovanie po podpise by podpis zneplatnilo). Ochranu odstráňte v režime Ochrana.');
      return;
    }
    const ok = await apply('Digitálny podpis', (b) => signPdf(b, { p12: p.p12, password: p.password, reason: p.reason, location: p.location, contact: p.contact, visible }));
    if (ok) setInfo('Dokument je podpísaný. Uložte ho a už ho nemeňte, inak sa podpis zneplatní.');
  };

  const startCertSign = async (p: CertSignParams) => {
    setDlg(null);
    if (p.visible) {
      setPlacing({ kind: 'cert', p });
      chooseTool('place');
    } else await runCertSign(p);
  };

  const openCert = async () => {
    setBusy('Pripravujem…');
    try {
      await ensureEditable();
      setHasSigs((await verifySignatures(sess.current!.bytes)).length > 0);
      setDlg({ k: 'cert' });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };

  const showSigs = async () => {
    const cur = sess.current;
    if (!cur) return;
    setBusy('Overujem podpisy…');
    try {
      await ensureEditable();
      await commitForms();
      setDlg({ k: 'sigs', list: await verifySignatures(sess.current!.bytes) });
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };

  /** Vloží podpis ako objekt (ako v Náhľade). Ostáva upraviteľný, do PDF sa zapíše až pri uložení (alebo pred inou úpravou). */
  const startFloat = async (data: Uint8Array, mime: 'image/png' | 'image/jpeg') => {
    const c = ctl.current;
    if (!c?.doc || !scrollRef.current) return;
    setPlacing(null);
    setTool('select');
    try {
      const f = await makeFloating(c, scrollRef.current, data, mime);
      setSigs((l) => [...l, f]);
      setSelSig(f.id);
    } catch (e) {
      setError(friendly(e));
    }
  };
  const changeSig = useCallback((f: Floating) => setSigs((l) => l.map((x) => (x.id === f.id ? f : x))), []);
  const removeSig = useCallback((id: number) => {
    setSigs((l) => l.filter((x) => { if (x.id === id) URL.revokeObjectURL(x.url); return x.id !== id; }));
    setSelSig(null);
  }, []);
  const dropSigs = () => {
    sigsRef.current.forEach((x) => URL.revokeObjectURL(x.url));
    sigsRef.current = [];
    setSigs([]);
    setSelSig(null);
  };
  /** Zapíše všetky podpisy-objekty do PDF (jeden krok Späť). */
  flushRef.current = async () => {
    const list = sigsRef.current;
    const c = ctl.current;
    const cur = sess.current;
    if (!list.length || !c || !cur) return;
    await ensureEditable();
    let b = cur.bytes;
    for (const f of list) b = await placeImage(b, { page: f.page, rect: floatingRect(c, f), image: f.data, mime: f.mime });
    dropSigs();
    cur.push(b, list.length > 1 ? 'Vloženie podpisov' : 'Vloženie podpisu');
    await reloadView(b, true);
  };
  const flushSigs = async () => {
    if (!sigsRef.current.length) return;
    setBusy('Vkladám podpis…');
    try {
      await flushRef.current();
    } finally {
      setBusy(null);
    }
  };
  const insertSavedSig = async (g: SavedSig) => {
    try {
      await startFloat(dataUrlBytes(g.url), 'image/png');
    } catch (e) {
      setError(friendly(e));
    }
  };

  const pickSignatureImage = async () => {
    try {
      const f = (await pickFiles({ label: 'Obrázok podpisu', extensions: ['png', 'jpg', 'jpeg'], multiple: false }))[0];
      if (!f) return;
      const png = f.name.toLowerCase().endsWith('.png');
      await startFloat(f.data, png ? 'image/png' : 'image/jpeg');
    } catch (e) {
      setError(friendly(e));
    }
  };

  const doFlatten = async () => {
    const r = await confirm({ title: 'Zploštiť formulár?', text: 'Vyplnené hodnoty sa stanú pevnou súčasťou strán a polia už nebude možné upravovať. Zmenu môžete vrátiť tlačidlom Späť.', ok: 'Zploštiť' });
    if (r === 'ok') await apply('Zploštenie formulára', flattenForm);
  };
  const doClearForm = async () => {
    const r = await confirm({ title: 'Vymazať údaje vo formulári?', text: 'Všetky vyplnené hodnoty polí sa vymažú. Zmenu môžete vrátiť tlačidlom Späť.', ok: 'Vymazať', danger: true });
    if (r === 'ok') await apply('Vymazanie formulára', clearForm);
  };

  const applyProtect = async (p: Protect | null) => {
    setDlg(null);
    const cur = sess.current;
    if (!cur) return;
    await commitForms();
    if (p && (await verifySignatures(cur.bytes)).length > 0) {
      setError('Dokument obsahuje digitálny podpis. Heslo by podpis zneplatnilo, preto ho nemožno nastaviť.');
      return;
    }
    cur.push(cur.bytes, p ? 'Nastavenie hesla' : 'Odstránenie ochrany', p);
    setRev((v) => v + 1);
    setInfo(p ? 'Ochrana heslom sa použije pri uložení.' : 'Ochrana heslom sa pri uložení odstráni.');
  };

  const doExport = async (o: ExportParams) => {
    setDlg(null);
    await flushSigs().catch((e) => setError(friendly(e)));
    const d = ctl.current?.doc;
    const cur = sess.current;
    if (!d || !cur) return;
    setBusy('Exportujem obrázky…');
    try {
      await commitForms();
      const dd = ctl.current!.doc!;
      const base = cur.name.replace(/\.pdf$/i, '');
      const files: { name: string; data: Uint8Array }[] = [];
      for (const n of o.pages) {
        setBusy(`Exportujem obrázky… ${files.length + 1} / ${o.pages.length}`);
        const page = await dd.getPage(n);
        const vp = page.getViewport({ scale: o.dpi / 72 });
        if (vp.width > 16000 || vp.height > 16000) throw new Error(`Strana ${n} je pri ${o.dpi} DPI príliš veľká. Zvoľte nižšie rozlíšenie.`);
        const cv = document.createElement('canvas');
        cv.width = Math.ceil(vp.width);
        cv.height = Math.ceil(vp.height);
        const g = cv.getContext('2d')!;
        g.fillStyle = '#fff';
        g.fillRect(0, 0, cv.width, cv.height);
        await page.render({ canvas: cv, canvasContext: g, viewport: vp }).promise;
        const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('Obrázok sa nepodarilo vytvoriť.'))), o.format === 'png' ? 'image/png' : 'image/jpeg', 0.92));
        files.push({ name: `${base}_strana_${String(n).padStart(3, '0')}.${o.format === 'png' ? 'png' : 'jpg'}`, data: new Uint8Array(await blob.arrayBuffer()) });
        cv.width = cv.height = 0;
      }
      if (files.length === 1) {
        const r = await saveFile(files[0].name, files[0].data, { mime: o.format === 'png' ? 'image/png' : 'image/jpeg', ext: o.format === 'png' ? 'png' : 'jpg', label: 'Obrázok' });
        if (r) setInfo(`Uložené: ${r.name}`);
      } else if (await saveFiles(files, `${base}_obrazky.zip`)) setInfo(`Uložených obrázkov: ${files.length}`);
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };

  /* ------- OCR, redakcia, porovnanie, optimalizácia ------- */
  const runCancellable = async (label: string, fn: () => Promise<void>) => {
    cancelFlag.current = false;
    setCancellable(true);
    try {
      await fn();
    } finally {
      setCancellable(false);
    }
    void label;
  };

  const doOcr = async (o: OcrParams) => {
    setDlg(null);
    const total = pages;
    let list: number[];
    try {
      list = o.scope === 'all' ? Array.from({ length: total }, (_, i) => i + 1) : o.scope === 'cur' ? [page] : parseRanges(o.range, total);
    } catch (e) {
      return setError(friendly(e));
    }
    await runCancellable('OCR', async () => {
      const ok = await apply('Rozpoznávam text…', async (b) => {
        await commitRef.current();
        const d = ctl.current!.doc!;
        const r = await ocrPdf(d, sess.current!.bytes, list, o.lang, o.dpi, (done, tot, info) => setBusy(`Rozpoznávanie textu: ${done} / ${tot} · ${info}`), () => cancelFlag.current);
        setInfo(`Rozpoznaných slov: ${r.words}` + (r.skipped ? `, vynechaných riadkov mimo písma: ${r.skipped}` : ''));
        setOcrDone(r.words);
        void b;
        return r.bytes;
      });
      if (!ok && cancelFlag.current) setInfo('Rozpoznávanie bolo zrušené.');
    });
  };

  const doFindMarks = async (q: string, cs: boolean) => {
    setDlg(null);
    const d = ctl.current?.doc;
    if (!d) return;
    setBusy('Hľadám text…');
    try {
      const found = await findMarks(d, q, cs, (n) => setBusy(`Hľadám text… strana ${n} / ${d.numPages}`));
      setMarks((m) => [...m, ...found]);
      setInfo(found.length ? `Označených výskytov: ${found.length}. Skontrolujte ich.` : 'Text sa nenašiel. Ak ide o skenovaný dokument, najprv použite OCR.');
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };

  const doRedact = async (o: RedactParams) => {
    setDlg(null);
    const list = marks;
    await runCancellable('Redakcia', async () => {
      const ok = await apply('Redakcia', async () => {
        await commitRef.current();
        const cur = sess.current!;
        let out = await redact(ctl.current!.doc!, cur.bytes, list, { dpi: o.dpi, stripMetadata: o.stripMetadata }, (d, t) => setBusy(`Zakrývam obsah: strana ${d} / ${t}`));
        if (o.ocr) {
          setBusy('Obnovujem text (OCR)…');
          const tmp = await openAux(out, askPassword);
          try {
            const affected = [...new Set(list.map((m) => m.page))].sort((a, b) => a - b);
            out = (await ocrPdf(tmp.doc, out, affected, 'slk+eng', o.dpi >= 200 ? 200 : 150, (d, t, i) => setBusy(`OCR po redakcii: ${d} / ${t} · ${i}`), () => cancelFlag.current)).bytes;
          } finally {
            await tmp.destroy();
          }
        }
        return out;
      });
      if (ok) {
        setMarks([]);
        setInfo('Označený obsah bol natrvalo zakrytý. Uložte dokument.');
      }
    });
  };

  const doReplace = async (o: ReplaceParams) => {
    setDlg(null);
    const d = ctl.current?.doc;
    if (!d) return;
    setBusy('Hľadám text…');
    let plan: Awaited<ReturnType<typeof planReplace>>;
    try {
      await commitForms();
      plan = await planReplace(ctl.current!.doc!, o.find, o.repl, o.cs, o.scope === 'cur' ? page : null, (n) => setBusy(`Hľadám text… strana ${n}`));
    } catch (e) {
      setBusy(null);
      return setError(friendly(e));
    }
    setBusy(null);
    if (!plan.items.length) return setError('Text sa nenašiel' + (plan.skipped ? ` (${plan.skipped} výskytov v otočenom texte sa nedá upraviť).` : '. Ak ide o skenovaný dokument, najprv použite OCR.'));
    const pg = new Set(plan.items.map((i) => i.page)).size;
    const r = await confirm({
      title: 'Nahradiť text?',
      text: `Nájdených slov: ${plan.items.length} na ${pg} stranách.${plan.skipped ? ` Otočený text (${plan.skipped}) sa preskočí.` : ''} ${o.permanent ? 'Strany sa premenia na obrázok a pôvodný text sa odstráni.' : 'Pôvodný text ostane v súbore pod prekrytím.'} Zmenu môžete vrátiť tlačidlom Späť.`,
      ok: 'Nahradiť',
    });
    if (r !== 'ok') return;
    await runCancellable('Nahradenie', async () => {
      const ok = await apply('Nahradenie textu', async () => {
        const res = await applyReplace(ctl.current!.doc!, sess.current!.bytes, plan.items, o.permanent, 200, (dn, t) => setBusy(`Nahrádzam text: strana ${dn} / ${t}`));
        if (res.overflow) setInfo(`Pozor: ${res.overflow} nových slov je dlhších než pôvodné a môžu zasahovať do okolitého textu.`);
        else setInfo('Text bol nahradený.');
        return res.bytes;
      });
      void ok;
    });
  };

  const doCompare = async () => {
    const cur = sess.current;
    if (!cur) return;
    try {
      const f = await pickPdf();
      if (!f) return;
      setBusy('Pripravujem porovnanie…');
      await commitForms();
      const b = await openAux(f.data, askPassword);
      const a = ctl.current!.doc!;
      setDlg({ k: 'compare', a, b: b.doc, nameB: f.name, destroy: b.destroy });
    } catch (e) {
      if (!(e instanceof PasswordCancelled)) setError(friendly(e));
    } finally {
      setBusy(null);
    }
  };

  const doOptimize = async () => {
    const r = await apply('Optimalizácia veľkosti', async (b) => {
      const o = await optimize(b);
      if (o.length >= b.length) {
        setInfo('Dokument je už dostatočne úsporný, nezmenil sa.');
        return b;
      }
      setInfo(`Veľkosť zmenšená z ${(b.length / 1024).toFixed(0)} kB na ${(o.length / 1024).toFixed(0)} kB (${Math.round((1 - o.length / b.length) * 100)} %).`);
      return o;
    });
    void r;
  };

  const doStripMeta = async () => {
    const r = await confirm({ title: 'Odstrániť metadáta?', text: 'Odstránia sa názov, autor, predmet, kľúčové slová, program, ktorý dokument vytvoril, a metadáta XMP. Zmenu môžete vrátiť tlačidlom Späť.', ok: 'Odstrániť' });
    if (r !== 'ok') return;
    await apply('Odstránenie metadát', async (b) => {
      const d = await PDFDocument.load(b, { updateMetadata: false });
      d.setTitle(''); d.setAuthor(''); d.setSubject(''); d.setKeywords([]); d.setCreator(''); d.setProducer('Via.Imagia PDF Editor');
      d.catalog.delete(PDFName.of('Metadata'));
      return d.save({ useObjectStreams: false, updateFieldAppearances: false });
    });
  };

  /* ------- vyznačené oblasti na stranách ------- */
  useEffect(() => {
    const c = ctl.current;
    if (!c || !doc) return;
    const draw = () => {
      c.viewer.container.querySelectorAll('.redmark').forEach((e) => e.remove());
      for (const m of marks) {
        const pv = c.pageView(m.page);
        if (!pv?.viewport) continue;
        const [x1, y1] = pv.viewport.convertToViewportPoint(m.rect[0], m.rect[1]);
        const [x2, y2] = pv.viewport.convertToViewportPoint(m.rect[2], m.rect[3]);
        const d = document.createElement('div');
        d.className = 'redmark';
        Object.assign(d.style, { left: Math.min(x1, x2) + 'px', top: Math.min(y1, y2) + 'px', width: Math.abs(x2 - x1) + 'px', height: Math.abs(y2 - y1) + 'px' });
        pv.div.appendChild(d);
      }
    };
    draw();
    c.eventBus.on('pagerendered', draw);
    c.eventBus.on('scalechanging', draw);
    return () => {
      c.eventBus.off('pagerendered', draw);
      c.eventBus.off('scalechanging', draw);
    };
  }, [marks, doc, rev]);
  useEffect(() => { setMarks([]); }, [fileKey]);

  /* ------- úprava textu kliknutím ------- */
  const editPermRef = useRef(editPerm);
  editPermRef.current = editPerm;
  const runInlineEdit = useRef<(it: ReplaceItem) => void>(() => {});
  runInlineEdit.current = (it) => {
    void runCancellable('Úprava textu', async () => {
      await apply('Úprava textu', async (bytes) => {
        const res = await applyReplace(ctl.current!.doc!, bytes, [it], editPermRef.current, 200, (dn, t) => setBusy(`Upravujem text: strana ${dn} / ${t}`));
        if (res.overflow) setInfo('Pozor: nový text je dlhší než pôvodný a môže zasahovať do okolia.');
        return res.bytes;
      });
    });
  };
  useEffect(() => {
    const c = ctl.current;
    if (!c || !doc || mode !== 'edit') return;
    const root = c.viewer.container as HTMLElement;
    let box: HTMLDivElement | null = null;
    let hover: HTMLDivElement | null = null;
    let seq = 0;
    const locate = (ev: MouseEvent) => {
      const pg = (ev.target as HTMLElement).closest?.('.page') as HTMLElement | null;
      if (!pg) return null;
      const n = Number(pg.dataset.pageNumber);
      const pv = c.pageView(n);
      if (!pv?.viewport) return null;
      const r = pg.getBoundingClientRect();
      const [px, py] = pv.viewport.convertToPdfPoint(ev.clientX - r.left, ev.clientY - r.top);
      return { n, pv, px, py };
    };
    const rectPx = (pv: NonNullable<ReturnType<typeof locate>>['pv'], it: ReplaceItem) => {
      const [x1, y1] = pv.viewport.convertToViewportPoint(it.rect[0], it.rect[1]);
      const [x2, y2] = pv.viewport.convertToViewportPoint(it.rect[2], it.rect[3]);
      return { l: Math.min(x1, x2), t: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
    };
    const closeEditor = () => { box?.remove(); box = null; };
    const onMove = async (ev: MouseEvent) => {
      if (box) return;
      const my = ++seq;
      const at = locate(ev);
      const it = at ? await textItemAt(c.doc!, at.n, at.px, at.py) : null;
      if (my !== seq) return;
      hover?.remove(); hover = null;
      if (!at || !it) return;
      const q = rectPx(at.pv, it);
      hover = document.createElement('div');
      hover.className = 'txhover';
      Object.assign(hover.style, { left: q.l + 'px', top: q.t + 'px', width: q.w + 'px', height: q.h + 'px' });
      at.pv.div.appendChild(hover);
    };
    const onClick = async (ev: MouseEvent) => {
      if ((ev.target as HTMLElement).closest('.txedit')) return;
      closeEditor();
      const at = locate(ev);
      if (!at) return;
      const it = await textItemAt(c.doc!, at.n, at.px, at.py);
      if (!it) return;
      hover?.remove(); hover = null;
      const q = rectPx(at.pv, it);
      const scale = at.pv.viewport.scale;
      box = document.createElement('div');
      box.className = 'txedit';
      const inp = document.createElement('input');
      inp.value = it.label ?? '';
      inp.setAttribute('aria-label', 'Upraviť text');
      Object.assign(box.style, { left: q.l - 3 + 'px', top: q.t - 3 + 'px', minWidth: Math.max(q.w + 24, 140) + 'px' });
      inp.style.fontSize = Math.max(12, (it.size ?? 10) * scale) + 'px';
      inp.style.height = Math.max(q.h + 6, 26) + 'px';
      const hintEl = document.createElement('span');
      hintEl.textContent = 'Enter potvrdí, Esc zruší';
      box.append(inp, hintEl);
      at.pv.div.appendChild(box);
      inp.focus();
      inp.select();
      inp.addEventListener('keydown', (k) => {
        k.stopPropagation();
        if (k.key === 'Escape') closeEditor();
        else if (k.key === 'Enter') {
          const v = inp.value;
          closeEditor();
          if (v !== it.label) runInlineEdit.current({ ...it, newText: v });
        }
      });
    };
    root.addEventListener('mousemove', onMove);
    root.addEventListener('click', onClick);
    return () => {
      root.removeEventListener('mousemove', onMove);
      root.removeEventListener('click', onClick);
      closeEditor();
      hover?.remove();
      root.querySelectorAll('.txhover,.txedit').forEach((e) => e.remove());
    };
  }, [mode, doc, rev]);

  /* ------- klávesové skratky ------- */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'F1') { e.preventDefault(); setHelp(helpChapter(mode, !!doc)); return; }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const c = ctl.current;
      const inField = (e.target as HTMLElement)?.matches?.('input,textarea,select');
      if (k === 'o') { e.preventDefault(); void doOpen(); }
      else if (k === 's' && doc) { e.preventDefault(); if (e.shiftKey) setDlg({ k: 'saveas' }); else void doSave(false); }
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
  }, [doc, mode, doOpen, doPrint, doSave, doUndo]);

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
    void commitForms().catch((e) => setError(friendly(e)));
    setMode(m);
    setPlacing(null);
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
  const dirty = !!s?.dirty || sigs.length > 0;
  /* ------- automatické aktualizácie ------- */
  const upd = useUpdateState();
  useEffect(() => startUpdater(), []);
  const doInstallUpdate = useCallback(async () => {
    if (dirty) {
      const r = await confirm({
        title: 'Nainštalovať aktualizáciu',
        text: 'Dokument má neuložené zmeny. Program sa pri inštalácii zavrie a zmeny sa stratia. Najprv ho uložte, alebo pokračujte bez uloženia.',
        ok: 'Nainštalovať bez uloženia',
        danger: true,
      });
      if (r !== 'ok') return;
    }
    await installUpdate();
  }, [dirty, confirm]);

  void rev;

  const toolBtn = (t: Tool, label: string, icon: IconName) => (
    <button className={'btn' + (tool === t ? ' on' : '')} aria-pressed={tool === t} onClick={() => chooseTool(t)}><Icon name={icon} size={17} />{label}</button>
  );
  const hint: Record<Tool, string> = {
    select: 'Vyberte nástroj v lište.', hl: 'Označte text myšou. Komentár pridáte voľbou v lište alebo v zozname nižšie.', ul: 'Označte text myšou.', st: 'Označte text myšou.',
    redact: 'Ťahajte obdĺžnik cez obsah, ktorý sa má zakryť.',
    ftext: 'Ťahajte obdĺžnik pre textové pole formulára.', fcheck: 'Kliknite na miesto zaškrtávacieho poľa.', place: 'Kliknite alebo ťahajte obdĺžnik na umiestnenie.',
    ink: 'Ťahajte myšou po strane.', note: 'Kliknite na miesto, kam patrí komentár.', freetext: 'Ťahajte obdĺžnik pre textové pole.',
  };
  const modeInfo = MODES.find((m) => m.id === mode) ?? MODES[0];
  const showPanel = !!doc && mode !== 'view';
  const iconBtn = (label: string, icon: IconName, onClick: () => void, opts: { disabled?: boolean; pressed?: boolean; title?: string; cls?: string } = {}) => (
    <button
      className={'ib' + (opts.cls ? ' ' + opts.cls : '') + (opts.pressed ? ' on' : '')}
      aria-label={label}
      title={opts.title ?? label}
      disabled={opts.disabled}
      aria-pressed={opts.pressed === undefined ? undefined : opts.pressed}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
  const grp = (label: string, children: React.ReactNode) => (
    <div className="grp" role="group" aria-label={label}><div className="gi">{children}</div><div className="gl" aria-hidden="true">{label}</div></div>
  );
  const note = (text: React.ReactNode) => (
    <div className="note"><Icon name="info" size={17} /><span>{text}</span></div>
  );

  return (
    <div
      className={'app' + (darkPages ? ' dark-pages' : '') + (hlFields ? ' hlfields' : '')}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={onDrop}
    >
      <header className="tb">
        <HeaderBrand header={ownTheme?.header ?? null} dark={theme === 'dark'} />
        <div className="dtab" title={name ? (dirty ? `${name} – neuložené zmeny` : name) : undefined}>
          {dirty && <i className="dot" aria-label="Neuložené zmeny" />}<span>{name || 'Žiadny dokument'}</span>
        </div>
        <span className="hsep" />
        <button className="hb" onClick={doOpen} title="Otvoriť (Ctrl+O)"><Icon name="open" />Otvoriť…</button>
        <div className="split">
          <button className="hb pri" disabled={!doc || !!busy} onClick={() => doSave(false)} title="Uložiť (Ctrl+S)"><Icon name="save" />Uložiť</button>
          <button className="hb pri more" disabled={!doc || !!busy} onClick={() => setDlg({ k: 'saveas' })} aria-label="Uložiť ako…" title="Uložiť ako… PDF, Word alebo text (Ctrl+Shift+S)"><Icon name="chevD" size={15} /></button>
        </div>
        {iconBtn('Späť', 'undo', () => doUndo(false), { disabled: !doc || !s?.canUndo || !!busy, title: s?.lastLabel ? `Späť: ${s.lastLabel} (Ctrl+Z)` : 'Späť (Ctrl+Z)', cls: 'hi' })}
        {iconBtn('Znova', 'redo', () => doUndo(true), { disabled: !doc || !s?.canRedo || !!busy, title: 'Znova (Ctrl+Y)', cls: 'hi' })}
        <div className="sp" />
        <label className="srch">
          <Icon name="search" size={16} />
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
          <button className="sb-nav" disabled={!query || !find.total} onClick={() => findNext(true)} aria-label="Predchádzajúci výskyt"><Icon name="chevU" size={15} /></button>
          <button className="sb-nav" disabled={!query || !find.total} onClick={() => findNext(false)} aria-label="Nasledujúci výskyt"><Icon name="chevD" size={15} /></button>
        </label>
        <div className="sp" />
        {iconBtn('Tlačiť', 'print', doPrint, { disabled: !doc, title: 'Tlačiť (Ctrl+P)', cls: 'hi' })}
        {iconBtn('Vlastnosti', 'props', () => setDlg({ k: 'props' }), { disabled: !doc, title: 'Vlastnosti dokumentu', cls: 'hi' })}
        {iconBtn(theme === 'dark' ? 'Svetlé rozhranie' : 'Tmavé rozhranie', theme === 'dark' ? 'sun' : 'moon', () => setTheme(theme === 'dark' ? 'light' : 'dark'), { cls: 'hi' })}
        {iconBtn(`Vzhľad ${uiNames[nextUi]}`, 'layout', switchUi, { cls: 'hi', title: nextUi === 'm365' ? 'Prepnúť na vzhľad v štýle Microsoft 365 (pás nástrojov)' : `Prepnúť na vzhľad ${uiNames[nextUi]}` })}
        {iconBtn('Pomocník', 'help', () => setHelp(help === null ? helpChapter(mode, !!doc) : null), { cls: 'hi', pressed: help !== null, title: 'Pomocník (F1)' })}
        {iconBtn('O programe', 'info', () => setDlg({ k: 'about' }), { cls: 'hi' })}
      </header>

      <nav className="modes" aria-label="Režimy">
        {MODES.map((m) => (
          <span key={m.id} className="mwrap">
            {m.gap && <span className="msep" aria-hidden="true" />}
            <button aria-selected={m.id === mode} disabled={!doc} onClick={() => chooseMode(m.id)}>
              <Icon name={m.icon} size={16} />{m.label}
            </button>
          </span>
        ))}
      </nav>

      {doc && (mode !== 'view' || layout === 'm365') && (
      <div className="ctx" role="toolbar" aria-label="Nástroje režimu">
        {mode === 'view' && (
          <>
            {grp('Dokument', <>
              <button className="btn" disabled={!!busy} onClick={doPrint}><Icon name="print" size={17} />Tlačiť dokument</button>
              <button className="btn" onClick={() => setDlg({ k: 'props' })}><Icon name="props" size={17} />Vlastnosti dokumentu</button>
            </>)}
            {grp('Panely', <>
              <button className={'btn' + (side === 'th' ? ' on' : '')} aria-pressed={side === 'th'} onClick={() => setSide(side === 'th' ? null : 'th')}><Icon name="thumbs" size={17} />Panel miniatúr</button>
              <button className={'btn' + (side === 'bm' ? ' on' : '')} aria-pressed={side === 'bm'} onClick={() => setSide(side === 'bm' ? null : 'bm')}><Icon name="bookmark" size={17} />Panel záložiek</button>
            </>)}
            {grp('Priblíženie', <>
              <button className="btn" onClick={() => ctl.current?.setZoom('1')}><Icon name="search" size={17} />100 %</button>
              <button className="btn" onClick={() => ctl.current?.setZoom('page-width')}><Icon name="fit" size={17} />Na šírku</button>
              <button className="btn" onClick={() => ctl.current?.setZoom('page-fit')}><Icon name="pages" size={17} />Celá strana</button>
            </>)}
            {grp('Zobrazenie', <>
              <button className="btn" onClick={() => ctl.current?.rotate()}><Icon name="rotR" size={17} />Otočiť stranu</button>
              <button className={'btn' + (darkPages ? ' on' : '')} aria-pressed={darkPages} onClick={() => setDarkPages(!darkPages)}><Icon name="invert" size={17} />Tmavé čítanie</button>
            </>)}
          </>
        )}
        {mode === 'comment' && (
          <>
            {grp('Označiť text', <>{toolBtn('select', 'Výber', 'select')}{toolBtn('hl', 'Zvýrazniť', 'hl')}{toolBtn('ul', 'Podčiarknuť', 'ul')}{toolBtn('st', 'Prečiarknuť', 'st')}</>)}
            <span className="sep" />
            {grp('Vložiť', <>{toolBtn('ink', 'Kresliť', 'ink')}{toolBtn('note', 'Poznámka (komentár)', 'note')}{toolBtn('freetext', 'Textové pole', 'box')}</>)}
            <span className="sep" />
            {grp('Farba', <>
              <span className="swatches" role="group" aria-label="Farba">
                {PALETTE.map(([n, c]) => (
                  <button key={n} className={'sw' + (color.join() === c.join() ? ' on' : '')} style={{ background: rgbCss(c) }} aria-label={n} aria-pressed={color.join() === c.join()} onClick={() => setColor(c)} />
                ))}
              </span>
            </>)}
            {(tool === 'hl' || tool === 'ul' || tool === 'st' || tool === 'ink') && grp('Možnosti', <>
              {tool === 'ink'
                ? <label className="inl">Hrúbka <select value={inkWidth} onChange={(e) => setInkWidth(+e.target.value)}>{[1, 2, 4, 6].map((w) => <option key={w} value={w}>{w} pt</option>)}</select></label>
                : <label className="rad inl"><input type="checkbox" checked={askComment} onChange={(e) => setAskComment(e.target.checked)} /> Pridať komentár k označeniu</label>}
            </>)}
          </>
        )}
        {mode === 'pages' && (
          <>
            {grp('Otočiť', <>
              <button className="btn" disabled={!!busy} onClick={() => pageOps.rotate(270)}><Icon name="rotL" size={17} />Otočiť vľavo</button>
              <button className="btn" disabled={!!busy} onClick={() => pageOps.rotate(90)}><Icon name="rotR" size={17} />Otočiť vpravo</button>
            </>)}
            {grp('Upraviť', <>
              <button className="btn dng" disabled={!!busy} onClick={pageOps.remove}><Icon name="trash" size={17} />Zmazať</button>
              <button className="btn" disabled={!!busy} onClick={pageOps.blank}><Icon name="plus" size={17} />Vložiť prázdnu</button>
            </>)}
            <span className="sep" />
            {grp('Súbory', <>
              <button className="btn" disabled={!!busy} onClick={openMerge}><Icon name="merge" size={17} />Zlúčiť PDF…</button>
              <button className="btn" disabled={!!busy} onClick={openSplit}><Icon name="split" size={17} />Rozdeliť…</button>
              <button className="btn" disabled={!!busy} onClick={() => setDlg({ k: 'extract' })}><Icon name="export" size={17} />Extrahovať…</button>
            </>)}
            {grp('Export', <button className="btn" disabled={!!busy} onClick={() => setDlg({ k: 'export' })}><Icon name="image" size={17} />Exportovať obrázky…</button>)}
            <span className="sp" />
            <span className="ctxinfo">{sel.length ? `Vybrané strany: ${sel.length}` : 'Žiadna vybraná strana'}</span>
          </>
        )}
        {mode === 'forms' && (
          <>
            {grp('Zobrazenie', <button className={'btn' + (hlFields ? ' on' : '')} aria-pressed={hlFields} onClick={() => setHlFields(!hlFields)}><Icon name="hl" size={17} />Zvýrazniť polia</button>)}
            <span className="sep" />
            {grp('Pridať pole', <>{toolBtn('ftext', 'Pridať textové pole', 'box')}{toolBtn('fcheck', 'Pridať zaškrtávacie pole', 'checkbox')}</>)}
            <span className="sep" />
            {grp('Údaje', <>
              <button className="btn" disabled={!hasForm || !!busy} onClick={doClearForm}><Icon name="trash" size={17} />Vymazať údaje</button>
              <button className="btn" disabled={!hasForm || !!busy} onClick={doFlatten}><Icon name="pages" size={17} />Zploštiť formulár</button>
            </>)}
          </>
        )}
        {mode === 'sign' && (
          <>
            {grp('Vizuálny podpis', <>
              <button className="btn" disabled={!!busy} onClick={() => setDlg({ k: 'draw' })}><Icon name="sign" size={17} />Nakresliť podpis…</button>
              <button className="btn" disabled={!!busy} onClick={pickSignatureImage}><Icon name="image" size={17} />Vložiť obrázok podpisu…</button>
            </>)}
            {savedSigs.length > 0 && (
              <>
                <span className="sep" />
                {grp('Moje podpisy', <div className="sigbar">
                  {savedSigs.slice(0, 4).map((g) => (
                    <button key={g.id} className="sigthumb" disabled={!!busy || !doc} title="Vložiť tento podpis" onClick={() => void insertSavedSig(g)}><img src={g.url} alt="Uložený podpis" /></button>
                  ))}
                </div>)}
              </>
            )}
            {sigs.length > 0 && (
              <>
                <span className="sep" />
                {grp('Podpisy na stranách', <>
                  <span className="hint" data-keep-float>Zapíšu sa pri uložení · {sigs.length}</span>
                  {selSig !== null && <button className="btn" data-keep-float onClick={() => removeSig(selSig)}><Icon name="x" size={17} />Odstrániť vybraný</button>}
                </>)}
              </>
            )}
            <span className="sep" />
            {grp('Digitálny podpis', <>
              <button className="btn pri" disabled={!!busy} onClick={openCert}><Icon name="key" size={17} />Podpísať certifikátom…</button>
              <button className="btn" disabled={!!busy} onClick={showSigs}><Icon name="check" size={17} />Overiť podpisy</button>
            </>)}
            {placing && (
              <>
                <span className="sep" />
                {grp('Umiestnenie', <button className="btn" onClick={() => { setPlacing(null); setTool('select'); }}><Icon name="x" size={17} />Zrušiť umiestnenie</button>)}
              </>
            )}
          </>
        )}
        {mode === 'protect' && (
          <>
            {grp('Heslo', <button className="btn pri" disabled={!!busy} onClick={() => setDlg({ k: 'protect' })}><Icon name="lock" size={17} />{s?.protect ? 'Zmeniť ochranu…' : 'Nastaviť heslo…'}</button>)}
            {grp('Súkromie', <button className="btn" disabled={!!busy} onClick={doStripMeta}><Icon name="tag" size={17} />Odstrániť metadáta</button>)}
            <span className="sp" />
            <span className="ctxinfo">{s?.protect ? 'Uloží sa chránený heslom (AES-256)' : 'Bez hesla'}</span>
          </>
        )}
        {mode === 'redact' && (
          <>
            {grp('Označiť', <>
              {toolBtn('redact', 'Označiť oblasť', 'redact')}
              <button className="btn" disabled={!!busy} onClick={() => setDlg({ k: 'findmarks' })}><Icon name="search" size={17} />Nájsť a označiť text…</button>
              <button className="btn" disabled={!marks.length} onClick={() => setMarks([])}><Icon name="x" size={17} />Zrušiť označenia</button>
            </>)}
            <span className="sep" />
            {grp('Použiť', <button className="btn dngbtn" disabled={!marks.length || !!busy} onClick={() => setDlg({ k: 'redactgo' })}><Icon name="check" size={17} />Zakryť natrvalo ({marks.length})</button>)}
          </>
        )}
        {mode === 'edit' && (
          <>
            {grp('Text', <>
              <button className="btn on" aria-pressed="true"><Icon name="text" size={17} />Kliknúť a prepísať</button>
              <button className="btn" disabled={!!busy} onClick={() => setDlg({ k: 'replace' })}><Icon name="search" size={17} />Nájsť a nahradiť všade…</button>
            </>)}
            <span className="sep" />
            {grp('Možnosti', <label className="rad inl"><input type="checkbox" checked={editPerm} onChange={(e) => setEditPerm(e.target.checked)} /> Pôvodný text natrvalo odstrániť</label>)}
          </>
        )}
        {mode === 'ocr' && (
          <>
            {grp('Rozpoznanie', <button className="btn pri" disabled={!!busy} onClick={() => setDlg({ k: 'ocr' })}><Icon name="ocr" size={17} />Rozpoznať text…</button>)}
            <span className="sep" />
            {grp('Ďalej', <>
              <button className="btn" disabled={!doc || !!busy} onClick={() => chooseMode('edit')}><Icon name="text" size={17} />Upraviť text</button>
              <button className="btn" disabled={!doc || !!busy} onClick={() => void doExportText('docx')}><Icon name="word" size={17} />Uložiť ako Word…</button>
              <button className="btn" disabled={!doc || !!busy} onClick={() => void doExportText('txt')}><Icon name="export" size={17} />Uložiť ako text…</button>
            </>)}
          </>
        )}
        {mode === 'tools' && (
          <>
            {grp('Dokument', <>
              <button className="btn" disabled={!!busy} onClick={doCompare}><Icon name="compare" size={17} />Porovnať s iným PDF…</button>
              <button className="btn" disabled={!!busy} onClick={doOptimize}><Icon name="shrink" size={17} />Zmenšiť veľkosť súboru</button>
              <button className="btn" disabled={!!busy} onClick={doStripMeta}><Icon name="tag" size={17} />Odstrániť metadáta</button>
            </>)}
            <span className="sep" />
            {grp('Previesť', <>
              <button className="btn" disabled={!!busy} onClick={() => setDlg({ k: 'export' })}><Icon name="image" size={17} />Exportovať obrázky…</button>
              <button className="btn" disabled={!!busy} onClick={() => void doExportText('docx')}><Icon name="word" size={17} />Uložiť ako Word…</button>
              <button className="btn" disabled={!!busy} onClick={() => void doExportText('txt')}><Icon name="export" size={17} />Uložiť ako text…</button>
            </>)}
          </>
        )}
      </div>
      )}

      {error && (
        <div className="banner" role="alert">
          <span>{error}</span>
          <button className="btn" onClick={() => setError(null)}>Zavrieť</button>
        </div>
      )}
      {info && <div className="okbanner" role="status">{info}</div>}

      <div className="main">
        {doc && (
          <div className="rail" role="toolbar" aria-label="Bočné panely" aria-orientation="vertical">
            {iconBtn('Miniatúry', 'thumbs', () => setSide(side === 'th' ? null : 'th'), { pressed: side === 'th', disabled: mode === 'pages', title: 'Miniatúry strán' })}
            {iconBtn('Záložky', 'bookmark', () => setSide(side === 'bm' ? null : 'bm'), { pressed: side === 'bm', disabled: mode === 'pages' })}
          </div>
        )}
        {doc && side && mode !== 'pages' && (
          <aside className="side" aria-label={side === 'th' ? 'Miniatúry strán' : 'Záložky'}>
            <div className="slabel">{side === 'th' ? `Miniatúry · ${pages}` : 'Záložky'}</div>
            {side === 'th' ? (
              <Thumbnails key={`${fileKey}-${rev}`} doc={doc} current={page} onGo={(n) => ctl.current?.goTo(n)} />
            ) : (
              <Outline key={`${fileKey}-${rev}`} doc={doc} onGo={(d) => d && void ctl.current?.linkService.goToDestination(d)} />
            )}
          </aside>
        )}
        <div className="stage">
          <div
            className={`scroll tool-${tool}${mode === "edit" ? " editing" : ""}`}
            ref={scrollRef}
            tabIndex={0}
            aria-label="Zobrazenie dokumentu"
          >
            <div className="pdfViewer" ref={viewerRef} />
            {sigs.length > 0 && ctl.current && scrollRef.current && createPortal(
              <SigLayer ctl={ctl.current} items={sigs} selected={selSig} onSelect={setSelSig} onChange={changeSig} onRemove={removeSig} />,
              scrollRef.current,
            )}
          </div>
          {doc && mode === 'pages' && (
            <div className="gridwrap">
              <PagesGrid key={rev} doc={doc} selection={sel} onSelect={setSel} onReorder={pageOps.reorder} />
            </div>
          )}
          {doc && mode !== 'pages' && (
            <div className="vnav" role="toolbar" aria-label="Navigácia strán" data-keep-float>
              {iconBtn('Predchádzajúca strana', 'chevL', () => ctl.current?.goTo(page - 1), { disabled: page <= 1 })}
              <input className="pg" type="number" min={1} max={pages || 1} value={page} aria-label="Číslo strany" onChange={(e) => e.target.value && ctl.current?.goTo(parseInt(e.target.value, 10))} />
              <span className="pgof">/ {pages}</span>
              {iconBtn('Nasledujúca strana', 'chevR', () => ctl.current?.goTo(page + 1), { disabled: page >= pages })}
              <span className="sep" />
              {iconBtn('Oddialiť', 'minus', () => ctl.current?.zoomOut(), { title: 'Oddialiť (Ctrl+−)' })}
              <select aria-label="Priblíženie" value={zoomValue} onChange={(e) => e.target.value !== 'custom' && ctl.current?.setZoom(e.target.value)}>
                {zoomValue === 'custom' && <option value="custom">{pct} %</option>}
                {ZOOMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              {iconBtn('Priblížiť', 'plus', () => ctl.current?.zoomIn(), { title: 'Priblížiť (Ctrl++)' })}
              <span className="sep" />
              {iconBtn('Otočiť zobrazenie', 'rotR', () => ctl.current?.rotate())}
              {iconBtn('Tmavé strany', 'invert', () => setDarkPages(!darkPages), { pressed: darkPages, title: 'Tmavé strany (na čítanie v tme)' })}
            </div>
          )}
          {!doc && (
            <div className="empty">
              <div className="drop">
                <div className="dropic"><Icon name="open" size={30} /></div>
                <h2>{busy ? 'Otváram dokument…' : 'Otvorte dokument PDF'}</h2>
                <p>Pretiahnite súbor do tohto okna alebo ho vyberte z disku.</p>
                <button className="btn pri big" onClick={doOpen} disabled={!!busy}>Otvoriť súbor…</button>
                <p className="muted">Skratka: Ctrl+O (na Macu ⌘O)</p>
              </div>
            </div>
          )}
          {dragging && <div className="dropov">Pustite súbor a otvorí sa</div>}
          {busy && doc && (
            <div className="busyov" role="status" aria-live="polite">
              <div>{busy}</div>
              {cancellable && <button className="btn" onClick={() => { cancelFlag.current = true; }}>Zrušiť</button>}
            </div>
          )}
        </div>
        {showPanel && !panelOpen && (
          <div className="rpanel-closed">
            {iconBtn('Zobraziť panel', 'panelR', () => setPanelOpen(true))}
          </div>
        )}
        {showPanel && panelOpen && (
          <aside className="right" aria-label={modeInfo.title}>
            <div className="rhead">
              <h4>{modeInfo.title}</h4>
              {iconBtn('Skryť panel', 'x', () => setPanelOpen(false))}
            </div>
            <div className="rbody">
            {mode === 'comment' && (
              <>
                {note(hint[tool])}
                <CommentsPanel
                  list={annots}
                  author={author}
                  setAuthor={setAuthor}
                  onGo={(n) => ctl.current?.goTo(n)}
                  onDelete={delAnnot}
                  onEdit={editAnnot}
                />
              </>
            )}
            {mode === 'redact' && (
              <>
                {note(marks.length ? 'Označenia sa zatiaľ nepoužili. Natrvalo ich použijete tlačidlom Zakryť natrvalo.' : hint.redact)}
                <p>Po použití sa označený obsah odstráni z dokumentu natrvalo, nielen prekryje.</p>
                {marks.length === 0 && <p className="muted">Zatiaľ nie je nič označené.</p>}
                {marks.map((m, i) => (
                  <div className="card" key={i}>
                    <small>Strana {m.page}</small>
                    <div className="ctext">{m.label ?? 'Vlastná oblasť'}</div>
                    <div className="row"><button className="lnk" onClick={() => ctl.current?.goTo(m.page)}>Prejsť</button><button className="lnk dng" onClick={() => setMarks(marks.filter((_, k) => k !== i))}>Zmazať</button></div>
                  </div>
                ))}
              </>
            )}
            {mode === 'edit' && (
              <>
                {note(<><b>Kliknite na text v dokumente</b> a prepíšte ho. Enter potvrdí, Esc zruší.</>)}
                <p>Text sa upravuje po celých riadkoch, aj v naskenovanom dokumente po OCR.</p>
                <p>Na voľnú úpravu celého textu ho uložte ako <b>Word</b> (Uložiť ako…).</p>
                <p>Úprava je <b>obmedzená</b>: úsek sa prekryje a napíše sa nové iným písmom (DejaVu Sans). Nejde o plnohodnotný editor ako v Acrobate.</p>
                <p>Predvolene ostáva pôvodný text pod prekrytím. Na odstránenie z dokumentu zvoľte natrvalo.</p>
              </>
            )}
            {mode === 'ocr' && (
              <>
                {ocrDone !== null && (
                  <div className="ocrdone">
                    <p><b>Text je rozpoznaný ({ocrDone} slov).</b> Strana vyzerá rovnako, pretože text je pridaný ako neviditeľná vrstva pod obrázkom. Teraz môžete:</p>
                    <ul>
                      <li>hľadať a kopírovať text,</li>
                      <li>prepísať text v záložke <b>Upraviť text</b> (kliknutím na riadok),</li>
                      <li>uložiť text ako <b>Word</b> alebo <b>.txt</b> a upravovať ho voľne,</li>
                      <li>uložiť PDF s textom tlačidlom <b>Uložiť</b>.</li>
                    </ul>
                    <button className="btn pri" disabled={!!busy} onClick={() => chooseMode('edit')}>Upraviť text</button>{' '}
                    <button className="btn" disabled={!!busy} onClick={() => void doExportText('docx')}>Uložiť ako Word…</button>
                  </div>
                )}
                {note('Z naskenovaných strán urobí vyhľadávateľný a kopírovateľný text. Rozpoznanie prebieha na vašom počítači.')}
                <p>Podporené jazyky: slovenčina, čeština a angličtina.</p>
                <p>Presnosť závisí od kvality skenu. Odporúča sa aspoň 200 DPI a rovné strany.</p>
              </>
            )}
            {mode === 'tools' && (
              <>
                {note('Nástroje pracujú s otvoreným dokumentom. Zmeny sa dajú vrátiť tlačidlom Späť.')}
                <p><b>Porovnanie</b> ukáže rozdiely v texte aj vzhľade po stranách.</p>
                <p><b>Zmenšenie</b> prepíše dokument úspornejšie bez straty kvality.</p>
              </>
            )}
            {mode === 'forms' && (
              <>
                {note(tool === 'ftext' || tool === 'fcheck' ? hint[tool] : hasForm ? 'Kliknite do polí a vyplňte ich.' : 'Dokument zatiaľ nemá vyplniteľné polia. Pridáte ich tlačidlami v lište.')}
                <p>Vyplnené hodnoty sa zapíšu do dokumentu pri uložení alebo pri zmene režimu. Polia sa dajú pridať ťahaním obdĺžnika na strane.</p>
                <p>Zploštením sa hodnoty zlúčia so stranou a polia zaniknú.</p>
              </>
            )}
            {mode === 'sign' && (
              <>
                {placing && note(hint.place)}
                <p><b>Vizuálny podpis</b> je obrázok na strane. Nemá právnu váhu elektronického podpisu, iba ukazuje podpis.</p>
                <p><b>Podpis certifikátom</b> (.p12 / .pfx) vloží do dokumentu kryptografický podpis, ktorý odhalí akúkoľvek následnú zmenu.</p>
                <p>Po digitálnom podpise dokument už nemeňte.</p>
              </>
            )}
            {mode === 'protect' && (
              <>
                {note(s?.protect ? 'Dokument sa uloží chránený heslom (AES-256).' : 'Dokument nie je chránený heslom.')}
                <p>Heslo na otvorenie chráni obsah dokumentu šifrovaním AES-256. Ochrana sa použije pri uložení.</p>
                <p>Dokument s digitálnym podpisom nemožno chrániť heslom (šifrovanie by podpis zneplatnilo).</p>
              </>
            )}
            {mode === 'pages' && (
              <>
                {note('Vyberte strany (Ctrl/⌘ a Shift pre viac), ťahaním meníte poradie.')}
                <p>Strán v dokumente: {pages}. Zmeny platia hneď a dajú sa vrátiť tlačidlom Späť. Uložiť ich treba tlačidlom Uložiť.</p>
                <p>Zlúčením sa dokument nahradí spojeným dokumentom. Rozdelenie a extrakcia ukladajú nové súbory a dokument nemenia.</p>
              </>
            )}
            </div>
          </aside>
        )}
        {help !== null && <HelpPanel chapter={help} theme={theme} onClose={() => setHelp(null)} />}
      </div>

      <footer className="sb">
        <span>{doc ? `Strana ${page} z ${pages}` : 'Pripravený'}</span>
        {doc && <span>Priblíženie {pct} %</span>}
        {dirty && <span>Neuložené zmeny</span>}
        <span className="sp" />
        <span className="loc"><Icon name="lock" size={13} />Súbor sa spracúva lokálne, nič neopúšťa počítač</span>
        {upd.k === 'downloading' && <span className="upd-st">Sťahuje sa verzia {upd.version}{upd.pct !== null ? ` (${upd.pct} %)` : '…'}</span>}
        {upd.k === 'ready' && (
          <button className="upd-pill" onClick={() => void doInstallUpdate()} title="Nainštaluje novú verziu a znova spustí program">
            Nová verzia {upd.version} je pripravená · <b>Nainštalovať</b>
          </button>
        )}
        {upd.k === 'installing' && <span className="upd-st">Inštaluje sa verzia {upd.version}…</span>}
        <span>Verzia {APP_VERSION} · {custom?.about?.copyright || <>© 2026 VIAIMAGIA.COM &amp; Claude</>}</span>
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
      {dlg?.k === 'draw' && <SignDrawDialog onClose={() => { setDlg(null); setSavedSigs(loadSigs()); }} onDone={(png) => { setDlg(null); setSavedSigs(loadSigs()); void startFloat(png, 'image/png'); }} />}
      {dlg?.k === 'cert' && <CertSignDialog hasSignatures={hasSigs} onClose={() => setDlg(null)} onSign={startCertSign} />}
      {dlg?.k === 'sigs' && <SigListDialog list={dlg.list} onClose={() => setDlg(null)} />}
      {dlg?.k === 'protect' && <ProtectDialog current={s?.protect} onClose={() => setDlg(null)} onApply={applyProtect} />}
      {dlg?.k === 'export' && <ExportImagesDialog total={pages} current={page} onClose={() => setDlg(null)} onExport={doExport} />}
      {dlg?.k === 'about' && <AboutDialog custom={custom?.about ?? null} dark={theme === 'dark'} onClose={() => setDlg(null)} onInstall={() => { setDlg(null); void doInstallUpdate(); }} />}
      {dlg?.k === 'saveas' && <SaveAsDialog onClose={() => setDlg(null)} onSave={doSaveAs} />}
      {dlg?.k === 'ocr' && <OcrDialog total={pages} current={page} langs={OCR_LANGS} onClose={() => setDlg(null)} onRun={doOcr} />}
      {dlg?.k === 'replace' && <ReplaceDialog current={page} onClose={() => setDlg(null)} onRun={doReplace} />}
      {dlg?.k === 'findmarks' && <FindMarksDialog onClose={() => setDlg(null)} onFind={doFindMarks} />}
      {dlg?.k === 'redactgo' && <RedactApplyDialog marks={marks.length} pages={new Set(marks.map((m) => m.page)).size} onClose={() => setDlg(null)} onApply={doRedact} />}
      {dlg?.k === 'compare' && (
        <CompareDialog a={dlg.a} b={dlg.b} nameA={s?.name ?? ''} nameB={dlg.nameB} onClose={() => { void dlg.destroy(); setDlg(null); }} />
      )}
      {dlg?.k === 'split' && <SplitDialog total={pages} bookmarkStarts={dlg.starts} onClose={() => setDlg(null)} onSplit={doSplit} />}
      {dlg?.k === 'extract' && <ExtractDialog total={pages} initial={sel.length ? sel.join(',') : String(page)} onClose={() => setDlg(null)} onExtract={doExtract} />}
    </div>
  );
}
