import { useEffect, useRef, useState } from 'react';
import { Modal } from './Dialogs';
import { pickFiles, type PickedFile } from '../platform';
import { p12Info, type CertInfo, type SigStatus } from '../ops/sign';
import type { Protect } from '../session';
import { parseRanges } from '../ops/ranges';

/* ---------- nakreslenie podpisu ---------- */
export function SignDrawDialog(props: { onClose: () => void; onDone: (png: Uint8Array) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState('#0b2a6b');
  const [has, setHas] = useState(false);
  const drawing = useRef(false);
  const last = useRef<[number, number]>([0, 0]);
  const pos = (e: React.PointerEvent): [number, number] => {
    const r = cv.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * cv.current!.width, ((e.clientY - r.top) / r.height) * cv.current!.height];
  };
  const down = (e: React.PointerEvent) => {
    drawing.current = true;
    last.current = pos(e);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const ctx = cv.current!.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(last.current[0], last.current[1], 2, 0, 7);
    ctx.fill();
    setHas(true);
  };
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const ctx = cv.current!.getContext('2d')!;
    const p = pos(e);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(...last.current);
    ctx.lineTo(...p);
    ctx.stroke();
    last.current = p;
  };
  const clear = () => {
    cv.current!.getContext('2d')!.clearRect(0, 0, 600, 220);
    setHas(false);
  };
  const done = () => {
    // orezanie na obsah
    const src = cv.current!;
    const ctx = src.getContext('2d')!;
    const d = ctx.getImageData(0, 0, src.width, src.height).data;
    let x1 = src.width, y1 = src.height, x2 = 0, y2 = 0;
    for (let y = 0; y < src.height; y++)
      for (let x = 0; x < src.width; x++)
        if (d[(y * src.width + x) * 4 + 3] > 0) {
          x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
        }
    const pad = 6;
    x1 = Math.max(0, x1 - pad); y1 = Math.max(0, y1 - pad); x2 = Math.min(src.width, x2 + pad); y2 = Math.min(src.height, y2 + pad);
    const out = document.createElement('canvas');
    out.width = x2 - x1;
    out.height = y2 - y1;
    out.getContext('2d')!.drawImage(src, x1, y1, out.width, out.height, 0, 0, out.width, out.height);
    out.toBlob(async (b) => b && props.onDone(new Uint8Array(await b.arrayBuffer())), 'image/png');
  };
  return (
    <Modal
      title="Nakresliť podpis"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>Zrušiť</button>
          <button className="btn" onClick={clear}>Vymazať</button>
          <button className="btn pri" disabled={!has} onClick={done}>Použiť podpis</button>
        </>
      }
    >
      <p>Podpíšte sa myšou, perom alebo prstom do rámčeka. Potom ho umiestnite na stranu.</p>
      <canvas
        ref={cv}
        width={600}
        height={220}
        className="sigcv"
        aria-label="Plocha na podpis"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => (drawing.current = false)}
      />
      <label className="fld small">
        Farba <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
      </label>
    </Modal>
  );
}

/* ---------- podpis certifikátom ---------- */
export interface CertSignParams {
  p12: Uint8Array;
  password: string;
  reason: string;
  location: string;
  contact: string;
  visible: boolean;
  hasSignatures: boolean;
}
export function CertSignDialog(props: { hasSignatures: boolean; onClose: () => void; onSign: (p: CertSignParams) => void }) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [pw, setPw] = useState('');
  const [info, setInfo] = useState<CertInfo | null>(null);
  const [err, setErr] = useState('');
  const [reason, setReason] = useState('');
  const [location, setLocation] = useState('');
  const [contact, setContact] = useState('');
  const [visible, setVisible] = useState(true);
  const choose = async () => {
    const f = (await pickFiles({ label: 'Certifikát PKCS#12', extensions: ['p12', 'pfx'], multiple: false }))[0];
    if (f) {
      setFile(f);
      setInfo(null);
      setErr('');
    }
  };
  useEffect(() => {
    if (!file || !pw) return setInfo(null);
    try {
      setInfo(p12Info(file.data, pw));
      setErr('');
    } catch (e) {
      setInfo(null);
      setErr((e as Error).message);
    }
  }, [file, pw]);
  return (
    <Modal
      title="Podpísať certifikátom"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>Zrušiť</button>
          <button className="btn pri" disabled={!file || !info} onClick={() => props.onSign({ p12: file!.data, password: pw, reason, location, contact, visible, hasSignatures: props.hasSignatures })}>
            Podpísať
          </button>
        </>
      }
    >
      <p>Zvoľte súbor s osobným certifikátom (.p12 alebo .pfx) a jeho heslo. Súbor ani heslo neopustia počítač.</p>
      <div className="row">
        <button className="btn" onClick={choose}>Vybrať certifikát…</button>
        <span className="mname">{file?.name ?? 'žiadny súbor'}</span>
      </div>
      <label className="fld">Heslo k certifikátu<input type="password" className="wide" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="off" /></label>
      {info && (
        <p className="okl">
          Podpisovateľ: <b>{info.name}</b><br />Vydavateľ: {info.issuer}<br />Platnosť: {info.from.toLocaleDateString('sk-SK')} – {info.to.toLocaleDateString('sk-SK')}
          {info.to < new Date() && <b className="err"> (certifikát vypršal)</b>}
        </p>
      )}
      {err && <p className="err">{err}</p>}
      <label className="fld small">Dôvod<input className="wide" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="napr. Schvaľujem" /></label>
      <label className="fld small">Miesto<input className="wide" value={location} onChange={(e) => setLocation(e.target.value)} /></label>
      <label className="fld small">Kontakt<input className="wide" value={contact} onChange={(e) => setContact(e.target.value)} /></label>
      <label className="rad"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Viditeľný podpis (obdĺžnik umiestnite na stranu)</label>
      {props.hasSignatures && <p className="err">Dokument už obsahuje podpis. Pridaním ďalšieho podpisu sa pôvodný podpis stane neplatným, pretože dokument sa prepisuje celý. Podpisujte až ako posledný.</p>}
      <p className="muted">Podpisuje sa súborom certifikátu. Podpis certifikátom z úložiska systému, čipovej karty alebo občianskeho preukazu nie je podporovaný. Časová pečiatka nie je pripojená.</p>
    </Modal>
  );
}

/* ---------- zoznam podpisov ---------- */
export function SigListDialog(props: { list: SigStatus[]; onClose: () => void }) {
  return (
    <Modal title="Podpisy v dokumente" onClose={props.onClose} footer={<button className="btn pri" onClick={props.onClose}>Zavrieť</button>}>
      {props.list.length === 0 && <p>Dokument neobsahuje žiadny digitálny podpis.</p>}
      {props.list.map((s, i) => (
        <div key={i} className="card">
          <b>{s.signer || s.name}</b>
          <div className={s.intact ? 'okl' : 'err'}>{s.note}</div>
          <small>{s.issuer && `Vydavateľ: ${s.issuer}. `}{s.reason && `Dôvod: ${s.reason}. `}{s.date && `Čas: ${fmtPdfDate(s.date)}. `}{s.signer && !s.certNow && 'Certifikát je dnes mimo platnosti. '}</small>
        </div>
      ))}
      {props.list.length > 0 && <p className="muted">Overuje sa neporušenosť dokumentu a matematická platnosť podpisu. Dôveryhodnosť certifikačnej autority a zrušenie certifikátu sa nekontrolujú.</p>}
    </Modal>
  );
}
function fmtPdfDate(d: string): string {
  const m = /D:(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?/.exec(d);
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4] ?? '00'}:${m[5] ?? '00'}` : d;
}

/* ---------- ochrana heslom ---------- */
export function ProtectDialog(props: { current?: Protect; onClose: () => void; onApply: (p: Protect | null) => void }) {
  const c = props.current;
  const [user, setUser] = useState(c?.user ?? '');
  const [owner, setOwner] = useState(c && c.owner !== c.user ? c.owner : '');
  const [print, setPrint] = useState(c?.print ?? true);
  const [copy, setCopy] = useState(c?.copy ?? true);
  const [modify, setModify] = useState(c?.modify ?? true);
  return (
    <Modal
      title="Ochrana dokumentu heslom"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={props.onClose}>Zrušiť</button>
          {c && <button className="btn dng" onClick={() => props.onApply(null)}>Odstrániť ochranu</button>}
          <button className="btn pri" disabled={!user} onClick={() => props.onApply({ user, owner: owner || user, print, copy, modify })}>Použiť</button>
        </>
      }
    >
      <p>Ochrana sa použije pri uložení dokumentu (šifrovanie AES-256). Heslo si zapíšte. Bez neho sa dokument nedá otvoriť.</p>
      <label className="fld">Heslo na otvorenie<input type="password" className="wide" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="new-password" /></label>
      <label className="fld small">Heslo vlastníka na zmenu obmedzení (nepovinné)<input type="password" className="wide" value={owner} onChange={(e) => setOwner(e.target.value)} autoComplete="new-password" /></label>
      <label className="rad"><input type="checkbox" checked={print} onChange={(e) => setPrint(e.target.checked)} /> Povoliť tlač</label>
      <label className="rad"><input type="checkbox" checked={copy} onChange={(e) => setCopy(e.target.checked)} /> Povoliť kopírovanie textu</label>
      <label className="rad"><input type="checkbox" checked={modify} onChange={(e) => setModify(e.target.checked)} /> Povoliť úpravy</label>
      <p className="muted">Obmedzenia (tlač, kopírovanie, úpravy) dodržiavajú iba programy, ktoré ich rešpektujú. Táto aplikácia ich pri vlastných úpravách nevynucuje.</p>
    </Modal>
  );
}

/* ---------- export obrázkov ---------- */
export interface ExportParams { pages: number[]; format: 'png' | 'jpeg'; dpi: number }
export function ExportImagesDialog(props: { total: number; current: number; onClose: () => void; onExport: (p: ExportParams) => void }) {
  const [scope, setScope] = useState<'all' | 'cur' | 'range'>('all');
  const [range, setRange] = useState('');
  const [format, setFormat] = useState<'png' | 'jpeg'>('png');
  const [dpi, setDpi] = useState(150);
  const [err, setErr] = useState('');
  const go = () => {
    try {
      const pages = scope === 'all' ? Array.from({ length: props.total }, (_, i) => i + 1) : scope === 'cur' ? [props.current] : parseRanges(range, props.total);
      props.onExport({ pages, format, dpi });
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <Modal title="Exportovať strany ako obrázky" onClose={props.onClose} footer={<><button className="btn" onClick={props.onClose}>Zrušiť</button><button className="btn pri" onClick={go}>Exportovať</button></>}>
      <label className="rad"><input type="radio" checked={scope === 'all'} onChange={() => setScope('all')} /> Všetky strany ({props.total})</label>
      <label className="rad"><input type="radio" checked={scope === 'cur'} onChange={() => setScope('cur')} /> Aktuálna strana ({props.current})</label>
      <label className="rad"><input type="radio" checked={scope === 'range'} onChange={() => setScope('range')} /> Rozsah <input type="text" className="num" style={{ width: 120 }} value={range} onChange={(e) => { setRange(e.target.value); setScope('range'); }} placeholder="1-3,7" /></label>
      <label className="fld small">Formát<select value={format} onChange={(e) => setFormat(e.target.value as 'png' | 'jpeg')}><option value="png">PNG (bezstratný)</option><option value="jpeg">JPG (menší súbor)</option></select></label>
      <label className="fld small">Rozlíšenie<select value={dpi} onChange={(e) => setDpi(+e.target.value)}>{[72, 96, 150, 200, 300, 600].map((v) => <option key={v} value={v}>{v} DPI</option>)}</select></label>
      {err && <p className="err">{err}</p>}
    </Modal>
  );
}
