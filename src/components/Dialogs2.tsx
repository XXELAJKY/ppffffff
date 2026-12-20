import { useEffect, useRef, useState } from 'react';
import { Modal } from './Dialogs';
import { pickFiles, type PickedFile } from '../platform';
import { p12Info, type CertInfo, type SigStatus } from '../ops/sign';
import type { Protect } from '../session';
import { parseRanges } from '../ops/ranges';

/* ---------- nakreslenie podpisu (ako v Náhľade na macOS) ---------- */
const SIG_KEY = 'via-imagia-signatures';
export interface SavedSig { id: string; url: string }
export function loadSigs(): SavedSig[] {
  try { const v = JSON.parse(localStorage.getItem(SIG_KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function storeSigs(list: SavedSig[]) {
  try { localStorage.setItem(SIG_KEY, JSON.stringify(list.slice(0, 12))); } catch { /* úložisko nemusí byť dostupné */ }
}
const INKS: [string, string][] = [['Čierna', '#111111'], ['Modré pero', '#1c3fb8'], ['Tmavomodrá', '#0b2a6b']];
const CW = 1200, CH = 440;

export function SignDrawDialog(props: { onClose: () => void; onDone: (png: Uint8Array) => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(INKS[1][1]);
  const [thick, setThick] = useState(3);
  const [has, setHas] = useState(false);
  const [save, setSave] = useState(true);
  const [saved, setSaved] = useState<SavedSig[]>(loadSigs);
  const st = useRef<null | { last: [number, number]; mid: [number, number]; w: number; t: number }>(null);
  const pos = (e: React.PointerEvent): [number, number] => {
    const r = cv.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * CW, ((e.clientY - r.top) / r.height) * CH];
  };
  const base = () => thick * 2.2;
  const down = (e: React.PointerEvent) => {
    const p = pos(e);
    st.current = { last: p, mid: p, w: base(), t: performance.now() };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const ctx = cv.current!.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p[0], p[1], base() / 2, 0, 7);
    ctx.fill();
    setHas(true);
  };
  /* Imitácia pera: čiara je plynulá a hrúbka sa mení podľa rýchlosti (pomalšie = hrubšie), pri pere podľa tlaku. */
  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (!s) return;
    const ctx = cv.current!.getContext('2d')!;
    const p = pos(e);
    const now = performance.now();
    const dist = Math.hypot(p[0] - s.last[0], p[1] - s.last[1]);
    if (dist < 1.2) return;
    const speed = dist / Math.max(1, now - s.t);
    let target = base() * Math.max(0.45, Math.min(1.25, 1.3 - speed * 0.55));
    if (e.pointerType === 'pen' && e.pressure > 0) target = base() * (0.5 + e.pressure);
    const w = s.w * 0.75 + target * 0.25;
    const mid: [number, number] = [(s.last[0] + p[0]) / 2, (s.last[1] + p[1]) / 2];
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(...s.mid);
    ctx.quadraticCurveTo(s.last[0], s.last[1], mid[0], mid[1]);
    ctx.stroke();
    st.current = { last: p, mid, w, t: now };
  };
  const clear = () => {
    cv.current!.getContext('2d')!.clearRect(0, 0, CW, CH);
    setHas(false);
  };
  const crop = (): HTMLCanvasElement => {
    const src = cv.current!;
    const d = src.getContext('2d')!.getImageData(0, 0, src.width, src.height).data;
    let x1 = src.width, y1 = src.height, x2 = 0, y2 = 0;
    for (let y = 0; y < src.height; y++)
      for (let x = 0; x < src.width; x++)
        if (d[(y * src.width + x) * 4 + 3] > 0) {
          x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
        }
    const pad = 8;
    x1 = Math.max(0, x1 - pad); y1 = Math.max(0, y1 - pad); x2 = Math.min(src.width, x2 + pad); y2 = Math.min(src.height, y2 + pad);
    const out = document.createElement('canvas');
    out.width = x2 - x1;
    out.height = y2 - y1;
    out.getContext('2d')!.drawImage(src, x1, y1, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  };
  const done = () => {
    const out = crop();
    if (save) {
      const list = [{ id: String(Date.now()), url: out.toDataURL('image/png') }, ...saved];
      storeSigs(list);
    }
    out.toBlob(async (b) => b && props.onDone(new Uint8Array(await b.arrayBuffer())), 'image/png');
  };
  const useSaved = (g: SavedSig) => {
    // bez fetch: v aplikácii CSP nepovoľuje fetch na data: URL
    const bin = atob(g.url.slice(g.url.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    props.onDone(out);
  };
  const delSaved = (id: string) => {
    const list = saved.filter((g) => g.id !== id);
    setSaved(list);
    storeSigs(list);
  };
  return (
    <Modal
      title="Podpis"
      onClose={props.onClose}
      footer={
        <>
          <button className="btn" onClick={clear} disabled={!has}>Vyčistiť</button>
          <span style={{ flex: 1 }} />
          <button className="btn" onClick={props.onClose}>Zrušiť</button>
          <button className="btn pri" disabled={!has} onClick={done}>Použiť podpis</button>
        </>
      }
    >
      {saved.length > 0 && (
        <>
          <h4 className="sighd">Uložené podpisy</h4>
          <div className="sigsaved">
            {saved.map((g) => (
              <div key={g.id} className="sigitem">
                <button className="sigpick" title="Použiť tento podpis" onClick={() => useSaved(g)}><img src={g.url} alt="Uložený podpis" /></button>
                <button className="sigdel" aria-label="Odstrániť uložený podpis" title="Odstrániť" onClick={() => delSaved(g.id)}>×</button>
              </div>
            ))}
          </div>
        </>
      )}
      <h4 className="sighd">Nový podpis</h4>
      <canvas
        ref={cv}
        width={CW}
        height={CH}
        className="sigcv"
        aria-label="Plocha na podpis"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => (st.current = null)}
        onPointerCancel={() => (st.current = null)}
      />
      <p className="muted sigtip">Podpíšte sa myšou, trackpadom, perom alebo prstom.</p>
      <div className="sigopts">
        <span className="swatches" role="group" aria-label="Farba atramentu">
          {INKS.map(([n, c]) => (
            <button key={n} className={'sw' + (color === c ? ' on' : '')} style={{ background: c }} title={n} aria-label={n} aria-pressed={color === c} onClick={() => setColor(c)} />
          ))}
        </span>
        <label>Hrúbka <select value={thick} onChange={(e) => setThick(+e.target.value)}>{[[2, 'Tenká'], [3, 'Stredná'], [5, 'Hrubá']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="rad inl"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Uložiť na budúce</label>
      </div>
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
