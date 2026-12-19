import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Modal } from './Dialogs';
import { comparePage, type PageDiff } from '../ops/compare';

export function FindMarksDialog(props: { onClose: () => void; onFind: (q: string, cs: boolean) => void }) {
  const [q, setQ] = useState('');
  const [cs, setCs] = useState(false);
  return (
    <Modal
      title="Nájsť a označiť text na zakrytie"
      onClose={props.onClose}
      footer={<><button className="btn" onClick={props.onClose}>Zrušiť</button><button className="btn pri" disabled={!q.trim()} onClick={() => props.onFind(q, cs)}>Nájsť a označiť</button></>}
    >
      <p>Všetky výskyty sa označia čiernymi obdĺžnikmi. Pred použitím redakcie ich skontrolujte, prípadne zmažte alebo doplňte vlastné.</p>
      <label className="fld">Hľadaný text<input className="wide" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && q.trim() && props.onFind(q, cs)} autoFocus /></label>
      <label className="rad"><input type="checkbox" checked={cs} onChange={(e) => setCs(e.target.checked)} /> Rozlišovať veľké a malé písmená</label>
    </Modal>
  );
}

export interface RedactParams { dpi: number; stripMetadata: boolean; ocr: boolean }
export function RedactApplyDialog(props: { marks: number; pages: number; onClose: () => void; onApply: (p: RedactParams) => void }) {
  const [dpi, setDpi] = useState(200);
  const [strip, setStrip] = useState(true);
  const [ocr, setOcr] = useState(false);
  return (
    <Modal
      title="Trvalo zakryť označený obsah"
      onClose={props.onClose}
      footer={<><button className="btn" onClick={props.onClose}>Zrušiť</button><button className="btn dngbtn" onClick={() => props.onApply({ dpi, stripMetadata: strip, ocr })}>Zakryť natrvalo</button></>}
    >
      <p><b>Označení: {props.marks}, strán: {props.pages}.</b> Strany s označením sa premenia na obrázok a označené miesta sa zamažú čiernou. Pôvodný text, grafika, anotácie a polia týchto strán sa z dokumentu odstránia.</p>
      <p>Zmenu možno vrátiť tlačidlom Späť, kým dokument neuložíte. Po uložení je zakrytie nezvratné.</p>
      <label className="fld small">Rozlíšenie strán<select value={dpi} onChange={(e) => setDpi(+e.target.value)}>{[150, 200, 300].map((v) => <option key={v} value={v}>{v} DPI</option>)}</select></label>
      <label className="rad"><input type="checkbox" checked={strip} onChange={(e) => setStrip(e.target.checked)} /> Odstrániť metadáta (názov, autor, XMP)</label>
      <label className="rad"><input type="checkbox" checked={ocr} onChange={(e) => setOcr(e.target.checked)} /> Po zakrytí obnoviť vyhľadávateľný text (OCR, pomalšie)</label>
      <p className="muted">Strany bez označenia ostávajú nedotknuté. Záložky a názvy príloh môžu stále obsahovať text, skontrolujte ich ručne.</p>
    </Modal>
  );
}

export interface OcrParams { lang: string; dpi: number; scope: 'all' | 'cur' | 'range'; range: string }
export function OcrDialog(props: { total: number; current: number; langs: [string, string][]; onClose: () => void; onRun: (p: OcrParams) => void }) {
  const [lang, setLang] = useState(props.langs[0][0]);
  const [dpi, setDpi] = useState(200);
  const [scope, setScope] = useState<'all' | 'cur' | 'range'>('all');
  const [range, setRange] = useState('');
  return (
    <Modal
      title="Rozpoznať text (OCR)"
      onClose={props.onClose}
      footer={<><button className="btn" onClick={props.onClose}>Zrušiť</button><button className="btn pri" onClick={() => props.onRun({ lang, dpi, scope, range })}>Rozpoznať</button></>}
    >
      <p>Do dokumentu sa pridá neviditeľná textová vrstva, vďaka ktorej v ňom pôjde hľadať a kopírovať text. Spracovanie prebieha na vašom počítači a trvá niekoľko sekúnd na stranu.</p>
      <label className="fld small">Jazyk dokumentu<select value={lang} onChange={(e) => setLang(e.target.value)}>{props.langs.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className="fld small">Kvalita<select value={dpi} onChange={(e) => setDpi(+e.target.value)}><option value={150}>150 DPI (rýchlejšie)</option><option value={200}>200 DPI</option><option value={300}>300 DPI (presnejšie, pomalšie)</option></select></label>
      <label className="rad"><input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} /> Všetky strany ({props.total})</label>
      <label className="rad"><input type="radio" checked={scope === 'cur'} onChange={() => setScope('cur')} /> Aktuálna strana ({props.current})</label>
      <label className="rad"><input type="radio" checked={scope === 'range'} onChange={() => setScope('range')} /> Rozsah <input className="num" style={{ width: 120 }} value={range} onChange={(e) => { setRange(e.target.value); setScope('range'); }} placeholder="1-3,7" /></label>
    </Modal>
  );
}

/* ---------- porovnanie ---------- */
export function CompareDialog(props: { a: PDFDocumentProxy; b: PDFDocumentProxy; nameA: string; nameB: string; onClose: () => void }) {
  const total = Math.max(props.a.numPages, props.b.numPages);
  const [rows, setRows] = useState<PageDiff[]>([]);
  const [sel, setSel] = useState(1);
  const [done, setDone] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  const stop = useRef(false);

  useEffect(() => {
    stop.current = false;
    (async () => {
      const acc: PageDiff[] = [];
      for (let n = 1; n <= total && !stop.current; n++) {
        const { image, ...r } = await comparePage(props.a, props.b, n);
        void image;
        acc.push(r);
        setRows([...acc]);
      }
      setDone(true);
    })();
    return () => { stop.current = true; };
  }, [props.a, props.b, total]);

  useEffect(() => {
    let dead = false;
    (async () => {
      const r = await comparePage(props.a, props.b, sel);
      if (dead || !cv.current || !r.image) return;
      cv.current.width = r.image.width;
      cv.current.height = r.image.height;
      cv.current.getContext('2d')!.putImageData(r.image, 0, 0);
    })();
    return () => { dead = true; };
  }, [sel, props.a, props.b]);

  const cur = rows.find((r) => r.page === sel);
  const changed = rows.filter((r) => !r.inBoth || r.added.length || r.removed.length || r.visual > 0.0005).length;
  return (
    <Modal title="Porovnanie dokumentov" onClose={props.onClose} footer={<button className="btn pri" onClick={props.onClose}>Zavrieť</button>}>
      <p><b>Pôvodný (červené):</b> {props.nameA} · {props.a.numPages} str.<br /><b>Nový (modré):</b> {props.nameB} · {props.b.numPages} str.</p>
      <p className={changed ? 'err' : 'okl'}>{done ? (changed ? `Odlišných strán: ${changed} z ${total}.` : 'Dokumenty sú rovnaké.') : `Porovnávam… ${rows.length} / ${total}`}</p>
      <div className="cmp">
        <ul className="cmplist" aria-label="Strany">
          {rows.map((r) => {
            const same = r.inBoth && !r.added.length && !r.removed.length && r.visual <= 0.0005;
            return (
              <li key={r.page}>
                <button className={'lnk' + (sel === r.page ? ' on' : '')} onClick={() => setSel(r.page)}>
                  Strana {r.page}: {!r.inBoth ? 'chýba v jednom' : same ? 'rovnaká' : `zmena ${(r.visual * 100).toFixed(1)} %`}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="cmpview">
          <canvas ref={cv} className="cmpcv" aria-label="Rozdiely na strane" />
          {cur && (cur.added.length > 0 || cur.removed.length > 0) && (
            <div className="cmptxt">
              {cur.removed.length > 0 && <p><b className="err">Odstránený text:</b> {cur.removed.slice(0, 60).join(' ')}{cur.removed.length > 60 ? ' …' : ''}</p>}
              {cur.added.length > 0 && <p><b style={{ color: '#1d4ed8' }}>Pridaný text:</b> {cur.added.slice(0, 60).join(' ')}{cur.added.length > 60 ? ' …' : ''}</p>}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

export interface ReplaceParams { find: string; repl: string; cs: boolean; scope: 'all' | 'cur'; permanent: boolean }
export function ReplaceDialog(props: { current: number; onClose: () => void; onRun: (p: ReplaceParams) => void }) {
  const [find, setFind] = useState('');
  const [repl, setRepl] = useState('');
  const [cs, setCs] = useState(false);
  const [scope, setScope] = useState<'all' | 'cur'>('cur');
  const [permanent, setPermanent] = useState(false);
  return (
    <Modal
      title="Nájsť a nahradiť text na stranách"
      onClose={props.onClose}
      footer={<><button className="btn" onClick={props.onClose}>Zrušiť</button><button className="btn pri" disabled={!find} onClick={() => props.onRun({ find, repl, cs, scope, permanent })}>Pokračovať</button></>}
    >
      <p className="err"><b>Obmedzená úprava.</b> Program nenahrádza text priamo v pôvodnom písme. Slovo s hľadaným textom sa prekryje a napíše sa nové slovo písmom DejaVu Sans. Vzhľad sa môže mierne líšiť.</p>
      <label className="fld small">Hľadaný text<input className="wide" value={find} onChange={(e) => setFind(e.target.value)} autoFocus /></label>
      <label className="fld small">Nahradiť za<input className="wide" value={repl} onChange={(e) => setRepl(e.target.value)} /></label>
      <label className="rad"><input type="checkbox" checked={cs} onChange={(e) => setCs(e.target.checked)} /> Rozlišovať veľké a malé písmená</label>
      <label className="rad"><input type="radio" checked={scope === 'cur'} onChange={() => setScope('cur')} /> Iba aktuálna strana ({props.current})</label>
      <label className="rad"><input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} /> Celý dokument</label>
      <label className="rad"><input type="checkbox" checked={permanent} onChange={(e) => setPermanent(e.target.checked)} /> Pôvodný text natrvalo odstrániť (strany sa premenia na obrázok)</label>
      {!permanent && <p className="muted">Bez tejto voľby ostane pôvodný text v súbore pod bielym prekrytím a dá sa z neho skopírovať.</p>}
    </Modal>
  );
}

/* ---------- uloženie v inom formáte ---------- */
export type SaveFormat = 'pdf' | 'docx' | 'txt';
export function SaveAsDialog(props: { onClose: () => void; onSave: (f: SaveFormat) => void }) {
  const [f, setF] = useState<SaveFormat>('pdf');
  return (
    <Modal
      title="Uložiť ako"
      onClose={props.onClose}
      footer={<><button className="btn" onClick={props.onClose}>Zrušiť</button><button className="btn pri" onClick={() => props.onSave(f)}>Uložiť…</button></>}
    >
      <label className="rad"><input type="radio" name="sfmt" checked={f === 'pdf'} onChange={() => setF('pdf')} /> <b>PDF</b> (.pdf), celý dokument so všetkými úpravami</label>
      <label className="rad"><input type="radio" name="sfmt" checked={f === 'docx'} onChange={() => setF('docx')} /> <b>Word</b> (.docx), iba text, ďalej voľne upraviteľný vo Worde alebo Pages</label>
      <label className="rad"><input type="radio" name="sfmt" checked={f === 'txt'} onChange={() => setF('txt')} /> <b>Text</b> (.txt), iba čistý text</label>
      <p className="muted">Word a text obsahujú len text dokumentu po odsekoch, bez obrázkov, tabuliek a pôvodného rozloženia. Pri naskenovanom dokumente najprv spustite OCR.</p>
    </Modal>
  );
}
