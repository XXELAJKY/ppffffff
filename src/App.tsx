import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PasswordCancelled, PdfController } from './engine/controller';
import { clearPrintRoot, printDocument } from './engine/print';
import { listenExternalOpen, pickPdf, readFile, type PickedFile } from './platform';
import Thumbnails from './components/Thumbnails';
import Outline from './components/Outline';
import { PasswordDialog, PrintDialog, PropsDialog } from './components/Dialogs';

type Side = 'th' | 'bm' | null;
type Theme = 'light' | 'dark';

const ZOOMS: [string, string][] = [
  ['page-width', 'Na šírku'],
  ['page-fit', 'Celá strana'],
  ['0.5', '50 %'], ['0.75', '75 %'], ['1', '100 %'], ['1.25', '125 %'],
  ['1.5', '150 %'], ['2', '200 %'], ['3', '300 %'], ['4', '400 %'],
];

const MODES: [string, string, string?][] = [
  ['Zobrazenie', 'view'],
  ['Komentáre', '', 'etapa 1'],
  ['Strany', '', 'etapa 1'],
  ['Formuláre', '', 'etapa 2'],
  ['Podpis', '', 'etapa 2'],
  ['Ochrana', '', 'etapa 3'],
  ['OCR', '', 'etapa 3'],
];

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

export default function App() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const ctl = useRef<PdfController | null>(null);

  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [name, setName] = useState('');
  const [size, setSize] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState<{ scale: number; preset?: string }>({ scale: 1 });
  const [side, setSide] = useState<Side>('th');
  const [query, setQuery] = useState('');
  const [find, setFind] = useState<{ cur: number; total: number; notFound: boolean }>({ cur: 0, total: 0, notFound: false });
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [darkPages, setDarkPages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showProps, setShowProps] = useState(false);
  const [pw, setPw] = useState<{ wrong: boolean; resolve: (v: string | null) => void } | null>(null);
  const [printing, setPrinting] = useState<{ done: number; total: number } | null>(null);
  const cancelPrint = useRef(false);
  const pages = doc?.numPages ?? 0;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('via-theme', theme); } catch { /* ignoruj */ }
  }, [theme]);

  /* ------- vytvorenie ovládača a udalostí pdf.js ------- */
  useEffect(() => {
    const c = new PdfController(scrollRef.current!, viewerRef.current!);
    ctl.current = c;
    c.eventBus.on('pagesinit', () => c.setZoom('page-width'));
    c.eventBus.on('pagechanging', (e: { pageNumber: number }) => setPage(e.pageNumber));
    c.eventBus.on('scalechanging', (e: { scale: number; presetValue?: string }) =>
      setZoom({ scale: e.scale, preset: e.presetValue }),
    );
    const onCount = (e: { matchesCount: { current: number; total: number }; state?: number }) =>
      setFind({ cur: e.matchesCount.current, total: e.matchesCount.total, notFound: e.state === 1 });
    c.eventBus.on('updatefindmatchescount', onCount);
    c.eventBus.on('updatefindcontrolstate', onCount);
    return () => {
      void c.close();
    };
  }, []);

  /* ------- otvorenie dokumentu ------- */
  const askPassword = useCallback(
    (wrong: boolean) => new Promise<string | null>((resolve) => setPw({ wrong, resolve })),
    [],
  );
  const openFile = useCallback(
    async (f: PickedFile) => {
      const c = ctl.current;
      if (!c) return;
      setBusy(true);
      setError(null);
      clearPrintRoot();
      try {
        const d = await c.load(f.data, askPassword);
        setDoc(d);
        setName(f.name);
        setSize(f.data.byteLength);
        setPage(1);
        setFileKey((k) => k + 1);
        setQuery('');
        setFind({ cur: 0, total: 0, notFound: false });
        document.title = `${f.name} – Via.Imagia PDF ProViewer`;
      } catch (e) {
        setDoc(null);
        setName('');
        document.title = 'Via.Imagia PDF ProViewer';
        if (!(e instanceof PasswordCancelled)) setError(friendly(e));
      } finally {
        setBusy(false);
      }
    },
    [askPassword],
  );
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
    return () => {
      void un.then((f) => f());
    };
  }, [openFile]);

  /* ------- vyhľadávanie ------- */
  useEffect(() => {
    const t = setTimeout(() => ctl.current?.find(query, {}), 200);
    return () => clearTimeout(t);
  }, [query, fileKey]);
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

  /* ------- klávesové skratky ------- */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      const c = ctl.current;
      if (k === 'o') { e.preventDefault(); void doOpen(); }
      else if (k === 'f' && doc) { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
      else if (k === 'p' && doc) { e.preventDefault(); void doPrint(); }
      else if ((k === '=' || k === '+') && doc) { e.preventDefault(); c?.zoomIn(); }
      else if (k === '-' && doc) { e.preventDefault(); c?.zoomOut(); }
      else if (k === '0' && doc) { e.preventDefault(); c?.setZoom('page-width'); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [doc, doOpen, doPrint]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => ctl.current?.refit());
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const w = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !ctl.current?.doc) return;
      e.preventDefault();
      if (e.deltaY < 0) ctl.current.zoomIn();
      else ctl.current.zoomOut();
    };
    el.addEventListener('wheel', w, { passive: false });
    return () => el.removeEventListener('wheel', w);
  }, []);

  /* ------- pretiahnutie súboru v prehliadači ------- */
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (!f.name.toLowerCase().endsWith('.pdf')) return setError('Pretiahnutý súbor nie je PDF.');
    await openFile(await readFile(f));
  };

  const zoomValue = (() => {
    if (zoom.preset && ZOOMS.some(([v]) => v === zoom.preset)) return zoom.preset;
    const m = ZOOMS.find(([v]) => Math.abs(parseFloat(v) - zoom.scale) < 0.005);
    return m ? m[0] : 'custom';
  })();
  const pct = Math.round(zoom.scale * 100);

  return (
    <div
      className={'app' + (darkPages ? ' dark-pages' : '')}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={onDrop}
    >
      <header className="tb">
        <div className="logo">Via.<span>Imagia</span><small>PDF ProViewer</small></div>
        <div className="dtab" title={name}>{name || 'Žiadny dokument'}</div>
        <button className="btn" onClick={doOpen}>Otvoriť…</button>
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
              if (e.key === 'Escape') { setQuery(''); }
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
          <button key={label} aria-selected={!!id} disabled={!id} title={soon ? `Pripravujeme (${soon})` : undefined}>
            {label}
          </button>
        ))}
      </nav>

      <div className="ctx">
        <button className={'btn' + (side === 'th' ? ' on' : '')} disabled={!doc} onClick={() => setSide(side === 'th' ? null : 'th')} aria-pressed={side === 'th'}>Miniatúry</button>
        <button className={'btn' + (side === 'bm' ? ' on' : '')} disabled={!doc} onClick={() => setSide(side === 'bm' ? null : 'bm')} aria-pressed={side === 'bm'}>Záložky</button>
        <span className="sep" />
        <button className="btn" disabled={!doc || page <= 1} onClick={() => ctl.current?.goTo(page - 1)} aria-label="Predchádzajúca strana">‹</button>
        <input
          className="pg"
          type="number"
          min={1}
          max={pages || 1}
          value={doc ? page : ''}
          disabled={!doc}
          aria-label="Číslo strany"
          onChange={(e) => e.target.value && ctl.current?.goTo(parseInt(e.target.value, 10))}
        />
        <span>/ {pages || '—'}</span>
        <button className="btn" disabled={!doc || page >= pages} onClick={() => ctl.current?.goTo(page + 1)} aria-label="Nasledujúca strana">›</button>
        <span className="sep" />
        <button className="btn" disabled={!doc} onClick={() => ctl.current?.zoomOut()} aria-label="Oddialiť">−</button>
        <select
          disabled={!doc}
          aria-label="Priblíženie"
          value={zoomValue}
          onChange={(e) => e.target.value !== 'custom' && ctl.current?.setZoom(e.target.value)}
        >
          {zoomValue === 'custom' && <option value="custom">{pct} %</option>}
          {ZOOMS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <button className="btn" disabled={!doc} onClick={() => ctl.current?.zoomIn()} aria-label="Priblížiť">+</button>
        <button className="btn" disabled={!doc} onClick={() => ctl.current?.rotate()}>Otočiť zobrazenie</button>
        <span className="sp" />
        <button className="btn" disabled={!doc} onClick={doPrint}>Tlačiť</button>
        <button className="btn" disabled={!doc} onClick={() => setShowProps(true)}>Vlastnosti</button>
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

      <div className="main">
        {doc && side && (
          <aside className="side" aria-label={side === 'th' ? 'Miniatúry strán' : 'Záložky'}>
            {side === 'th' ? (
              <Thumbnails key={fileKey} doc={doc} current={page} onGo={(n) => ctl.current?.goTo(n)} />
            ) : (
              <Outline key={fileKey} doc={doc} onGo={(d) => d && void ctl.current?.linkService.goToDestination(d)} />
            )}
          </aside>
        )}
        <div className="stage">
          <div className="scroll" ref={scrollRef} tabIndex={0} aria-label="Zobrazenie dokumentu">
            <div className="pdfViewer" ref={viewerRef} />
          </div>
          {!doc && (
            <div className="empty">
              <div className="drop">
                <h2>{busy ? 'Otváram dokument…' : 'Otvorte dokument PDF'}</h2>
                <p>Pretiahnite súbor do tohto okna alebo ho vyberte z disku.</p>
                <button className="btn pri" onClick={doOpen} disabled={busy}>Otvoriť súbor…</button>
                <p className="muted">Skratka: Ctrl+O (na Macu ⌘O)</p>
              </div>
            </div>
          )}
          {dragging && <div className="dropov">Pustite súbor a otvorí sa</div>}
        </div>
      </div>

      <footer className="sb">
        <span>{doc ? `Strana ${page} z ${pages}` : 'Pripravený'}</span>
        <span>{doc ? `Priblíženie ${pct} %` : ''}</span>
        <span className="sp" />
        <span>Súbor sa spracúva lokálne, nič neopúšťa počítač</span>
      </footer>

      {pw && (
        <PasswordDialog
          wrong={pw.wrong}
          onSubmit={(v) => {
            pw.resolve(v);
            setPw(null);
          }}
        />
      )}
      {printing && (
        <PrintDialog
          done={printing.done}
          total={printing.total}
          onCancel={() => {
            cancelPrint.current = true;
          }}
        />
      )}
      {showProps && doc && <PropsDialog doc={doc} name={name} size={size} onClose={() => setShowProps(false)} />}
    </div>
  );
}
