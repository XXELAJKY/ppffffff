import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { fmtSize, pageSizeLabel, pdfDate } from '../engine/util';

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
    })();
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
