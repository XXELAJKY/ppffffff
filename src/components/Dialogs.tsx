import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { fmtSize, pageSizeLabel, pdfDate } from '../engine/util';
import { pickFiles } from '../platform';
import { isEncrypted, pageCount } from '../ops/qpdf';
import { parseRanges } from '../ops/ranges';
import type { MergeItem } from '../ops/pages';

export function Modal(props: { title: string; onClose?: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input,button')?.focus();
    return () => prev?.focus();
  }, []);
  return (
    <div className="ov" onMouseDown={(e) => e.target === e.currentTarget && props.onClose?.()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={props.title}
        ref={ref}
        onKeyDown={(e) => e.key === 'Escape' && props.onClose?.()}
      >
        <h3>{props.title}</h3>
        {props.children}
        {props.footer && <div className="ft">{props.footer}</div>}
      </div>
    </div>
  );
}

export function PasswordDialog(props: { wrong: boolean; onSubmit: (pw: string | null) => void }) {
  const [pw, setPw] = useState('');
  return (
    <Modal
      title="Dokument je chránený heslom"
      onClose={() => props.onSubmit(null)}
      footer={
        <>
          <button className="btn" onClick={() => props.onSubmit(null)}>Zrušiť</button>
          <button className="btn pri" onClick={() => props.onSubmit(pw)}>Otvoriť</button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); props.onSubmit(pw); }}>
        <label className="fld">
          Heslo
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" />
        </label>
        {props.wrong && <p className="err">Heslo nie je správne. Skúste to znova.</p>}
      </form>
    </Modal>
  );
}

export function PrintDialog(props: { done: number; total: number; onCancel: () => void }) {
  const pct = props.total ? Math.round((props.done / props.total) * 100) : 0;
  return (
    <Modal
      title="Príprava tlače"
      onClose={props.onCancel}
      footer={<button className="btn" onClick={props.onCancel}>Zrušiť</button>}
    >
      <p>Pripravujem strany: {props.done} z {props.total}</p>
      <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: pct + '%' }} />
      </div>
    </Modal>
  );
}

export function PropsDialog(props: { doc: PDFDocumentProxy; name: string; size: number; onClose: () => void }) {
  const [rows, setRows] = useState<[string, string][]>([]);
  useEffect(() => {
    let dead = false;
    (async () => {
      const [meta, p1] = await Promise.all([props.doc.getMetadata(), props.doc.getPage(1)]);
      const info = (meta.info ?? {}) as Record<string, string>;
      const vp = p1.getViewport({ scale: 1 });
      if (dead) return;
      setRows([
        ['Súbor', props.name],
        ['Veľkosť', fmtSize(props.size)],
        ['Počet strán', String(props.doc.numPages)],
        ['Formát strany', pageSizeLabel(vp.width, vp.height)],
        ['Názov', info.Title || '—'],
        ['Autor', info.Author || '—'],
        ['Predmet', info.Subject || '—'],
        ['Vytvoril program', info.Creator || '—'],
        ['Vytvorilo PDF', info.Producer || '—'],
        ['Verzia PDF', info.PDFFormatVersion || '—'],
        ['Vytvorené', pdfDate(info.CreationDate)],
        ['Zmenené', pdfDate(info.ModDate)],
      ]);
    })().catch(() => {});
    return () => {
      dead = true;
    };
  }, [props.doc, props.name, props.size]);
  return (
    <Modal title="Vlastnosti dokumentu" onClose={props.onClose} footer={<button className="btn pri" onClick={props.onClose}>Zavrieť</button>}>
      <dl className="props">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </Modal>
  );
}

export function ConfirmDialog(props: {
  title: string;
  text: string;
  ok: string;
  danger?: boolean;
  extra?: { label: string; value: string };
  onResult: (r: 'ok' | 'extra' | 'cancel') => void;
}) {
  return (
    <Modal
      title={props.title}
      onClose={() => props.onResult('cancel')}
      footer={
        <>
          <button className="btn" onClick={() => props.onResult('cancel')}>Zrušiť</button>
          {props.extra && <button className="btn" onClick={() => props.onResult('extra')}>{props.extra.label}</button>}
          <button className={'btn pri' + (props.danger ? ' dngbtn' : '')} onClick={() => props.onResult('ok')}>{props.ok}</button>
        </>
      }
    >
      <p style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{props.text}</p>
    </Modal>
  );
}

export function TextPromptDialog(props: {
  kind: 'note' | 'freetext';
  initial?: string;
  onSubmit: (r: { text: string; size: number } | null) => void;
}) {
  const [text, setText] = useState(props.initial ?? '');
  const [size, setSize] = useState(12);
  return (
    <Modal
      title={props.kind === 'note' ? 'Text poznámky' : 'Text v poli'}
      onClose={() => props.onSubmit(null)}
      footer={
        <>
          <button className="btn" onClick={() => props.onSubmit(null)}>Zrušiť</button>
          <button className="btn pri" onClick={() => props.onSubmit({ text, size })}>Vložiť</button>
        </>
      }
    >
      <label className="fld">
        Text
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      </label>
      {props.kind === 'freetext' && (
        <label className="fld">
          Veľkosť písma
          <select value={size} onChange={(e) => setSize(+e.target.value)}>
            {[9, 10, 12, 14, 18, 24].map((v) => <option key={v} value={v}>{v} pt</option>)}
          </select>
        </label>
      )}
    </Modal>
  );
}

interface MItem extends MergeItem {
  id: number;
  count: number;
  rangeText: string;
}

export function MergeDialog(props: {
  currentName: string;
  currentBytes: Uint8Array;
  askPassword: (wrong: boolean) => Promise<string | null>;
  onClose: () => void;
  onMerge: (items: MergeItem[]) => void;
}) {
  const [items, setItems] = useState<MItem[]>([]);
  const [err, setErr] = useState('');
  const idc = useRef(1);

  useEffect(() => {
    pageCount(props.currentBytes).then((count) =>
      setItems([{ id: idc.current++, name: props.currentName + ' (aktuálny)', bytes: props.currentBytes, count, rangeText: '' }]),
    ).catch((e) => setErr(String(e.message ?? e)));
  }, [props.currentBytes, props.currentName]);

  const add = async () => {
    setErr('');
    const files = await pickFiles({ label: 'Dokumenty PDF', extensions: ['pdf'], multiple: true });
    for (const f of files) {
      try {
        let password: string | undefined;
        let count = 0;
        if (await isEncrypted(f.data)) {
          let wrong = false;
          for (;;) {
            const pw = await props.askPassword(wrong);
            if (pw === null) throw new Error('skip');
            try {
              count = await pageCount(f.data, pw);
              password = pw;
              break;
            } catch {
              wrong = true;
            }
          }
        } else count = await pageCount(f.data);
        setItems((cur) => [...cur, { id: idc.current++, name: f.name, bytes: f.data, count, password, rangeText: '' }]);
      } catch (e) {
        if ((e as Error).message !== 'skip') setErr(`Súbor ${f.name} sa nepodarilo načítať.`);
      }
    }
  };
  const move = (i: number, d: number) =>
    setItems((cur) => {
      const a = [...cur];
      const [x] = a.splice(i, 1);
      a.splice(i + d, 0, x);
      return a;
    });
  const submit = () => {
    try {
      props.onMerge(items.map((it) => ({ name: it.name, bytes: it.bytes, password: it.password, pages: it.rangeText.trim() ? parseRanges(it.rangeText, it.count) : undefined })));
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <Modal
      title="Zlúčiť PDF"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>Zrušiť</button>
          <button className="btn pri" disabled={items.length < 2} onClick={submit}>Zlúčiť</button>
        </>
      }
    >
      <p>Poradie súborov určuje poradie v novom dokumente. Rozsah strán nechajte prázdny, ak chcete všetky.</p>
      <ul className="mlist">
        {items.map((it, i) => (
          <li key={it.id}>
            <div className="mname" title={it.name}>{it.name} <small>({it.count} str.)</small></div>
            <input type="text" placeholder="strany, napr. 1-3,5" aria-label={`Rozsah strán pre ${it.name}`} value={it.rangeText} onChange={(e) => setItems((c) => c.map((x) => (x.id === it.id ? { ...x, rangeText: e.target.value } : x)))} />
            <button className="btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Posunúť vyššie">↑</button>
            <button className="btn" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Posunúť nižšie">↓</button>
            <button className="btn" disabled={items.length < 2} onClick={() => setItems((c) => c.filter((x) => x.id !== it.id))} aria-label="Odstrániť">✕</button>
          </li>
        ))}
      </ul>
      <button className="btn" onClick={add}>Pridať súbory…</button>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}

export function SplitDialog(props: {
  total: number;
  bookmarkStarts: number[] | null;
  onClose: () => void;
  onSplit: (groups: number[][]) => void;
}) {
  const [mode, setMode] = useState<'n' | 'ranges' | 'bm'>('n');
  const [n, setN] = useState(1);
  const [ranges, setRanges] = useState('');
  const [err, setErr] = useState('');
  const submit = () => {
    try {
      let groups: number[][] = [];
      if (mode === 'n') {
        if (n < 1) throw new Error('Počet strán musí byť aspoň 1.');
        for (let s = 1; s <= props.total; s += n) groups.push(Array.from({ length: Math.min(n, props.total - s + 1) }, (_, i) => s + i));
      } else if (mode === 'ranges') {
        groups = ranges.split(',').filter((x) => x.trim()).map((r) => parseRanges(r, props.total));
        if (!groups.length) throw new Error('Zadajte rozsahy, napr. 1-3,4-9.');
      } else {
        const st = props.bookmarkStarts ?? [];
        groups = st.map((s, i) => {
          const e = (st[i + 1] ?? props.total + 1) - 1;
          return Array.from({ length: Math.max(1, e - s + 1) }, (_, k) => s + k);
        });
      }
      props.onSplit(groups);
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const bm = props.bookmarkStarts && props.bookmarkStarts.length > 1;
  return (
    <Modal
      title="Rozdeliť dokument"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>Zrušiť</button>
          <button className="btn pri" onClick={submit}>Rozdeliť a uložiť</button>
        </>
      }
    >
      <label className="rad"><input type="radio" checked={mode === 'n'} onChange={() => setMode('n')} /> Po
        <input type="number" min={1} value={n} onChange={(e) => setN(+e.target.value)} className="num" aria-label="Počet strán v jednej časti" /> stranách</label>
      <label className="rad"><input type="radio" checked={mode === 'ranges'} onChange={() => setMode('ranges')} /> Podľa rozsahov</label>
      {mode === 'ranges' && <input type="text" className="wide" placeholder="napr. 1-3,4-9,10-" value={ranges} onChange={(e) => setRanges(e.target.value)} aria-label="Rozsahy" />}
      <label className="rad"><input type="radio" disabled={!bm} checked={mode === 'bm'} onChange={() => setMode('bm')} /> Podľa záložiek najvyššej úrovne{!bm && ' (dokument ich nemá)'}</label>
      <p className="muted">V aplikácii vyberiete priečinok, v prehliadači sa stiahne súbor ZIP.</p>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}

export function ExtractDialog(props: { total: number; initial: string; onClose: () => void; onExtract: (pages: number[]) => void }) {
  const [text, setText] = useState(props.initial);
  const [err, setErr] = useState('');
  return (
    <Modal
      title="Extrahovať strany do nového súboru"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>Zrušiť</button>
          <button className="btn pri" onClick={() => { try { props.onExtract(parseRanges(text, props.total)); } catch (e) { setErr((e as Error).message); } }}>Uložiť</button>
        </>
      }
    >
      <label className="fld">Strany (z {props.total})<input type="text" value={text} onChange={(e) => setText(e.target.value)} placeholder="napr. 1-3,5" /></label>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}
