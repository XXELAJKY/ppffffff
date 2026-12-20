import { useEffect, useRef, useState } from 'react';
import type { PdfController } from '../engine/controller';

/** Podpis ako objekt nad stranou. Poloha je zlomok rozmerov strany, takže prežije zmenu priblíženia. */
export interface Floating {
  id: number;
  url: string;
  data: Uint8Array;
  mime: 'image/png' | 'image/jpeg';
  page: number; // index od 0
  fx: number; fy: number; fw: number; fh: number;
}

type PageView = { div: HTMLDivElement; viewport: { width: number; height: number; convertToPdfPoint(x: number, y: number): number[] } };
const pv = (c: PdfController, i: number) => c.viewer.getPageView(i) as unknown as PageView | undefined;

/** Dáta z data: URL bez fetch (v aplikácii fetch na data: zakazuje bezpečnostná politika CSP). */
export function dataUrlBytes(url: string): Uint8Array {
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let seq = 1;

/** Nový podpis uprostred viditeľnej časti aktuálnej strany, šírka asi 30 % strany. */
export async function makeFloating(c: PdfController, container: HTMLElement, data: Uint8Array, mime: 'image/png' | 'image/jpeg'): Promise<Floating> {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
  const img = new Image();
  img.src = url;
  await img.decode();
  const page = c.viewer.currentPageNumber - 1;
  const v = pv(c, page)!;
  const W = v.viewport.width, H = v.viewport.height;
  let fw = 0.3;
  let fh = (fw * W * img.naturalHeight) / img.naturalWidth / H;
  if (fh > 0.4) { fw *= 0.4 / fh; fh = 0.4; }
  const top = v.div.offsetTop + v.div.clientTop;
  const visTop = Math.max(container.scrollTop, top);
  const visBot = Math.min(container.scrollTop + container.clientHeight, top + H);
  const cy = visBot > visTop ? ((visTop + visBot) / 2 - top) / H : 0.5;
  return { id: seq++, url, data, mime, page, fw, fh, fx: 0.5 - fw / 2, fy: Math.max(0, Math.min(1 - fh, cy - fh / 2)) };
}

/** Obdĺžnik v súradniciach PDF [x1, y1, x2, y2]. */
export function floatingRect(c: PdfController, f: Floating): [number, number, number, number] {
  const v = pv(c, f.page)!;
  const W = v.viewport.width, H = v.viewport.height;
  const [ax, ay] = v.viewport.convertToPdfPoint(f.fx * W, f.fy * H);
  const [bx, by] = v.viewport.convertToPdfPoint((f.fx + f.fw) * W, (f.fy + f.fh) * H);
  return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
}

type Mode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

/**
 * Vrstva podpisov (ako v Náhľade na macOS). Podpisy ostávajú objektmi, kým sa dokument neuloží:
 * klik podpis vyberie, ťahaním sa presúva (aj na inú stranu), rohmi sa mení veľkosť,
 * × alebo Delete ho odstráni. Klik mimo len zruší výber.
 */
export function SigLayer(props: {
  ctl: PdfController;
  items: Floating[];
  selected: number | null;
  onSelect: (id: number | null) => void;
  onChange: (f: Floating) => void;
  onRemove: (id: number) => void;
}) {
  const { ctl, items, selected, onSelect, onChange, onRemove } = props;
  const [, setTick] = useState(0);
  const drag = useRef<null | { mode: Mode; x: number; y: number; start: Floating; el: HTMLElement }>(null);
  const live = useRef({ selected, onSelect, onRemove, items });
  live.current = { selected, onSelect, onRemove, items };

  useEffect(() => {
    const re = () => setTick((t) => t + 1);
    const ev = ['scalechanging', 'rotationchanging', 'pagerendered', 'pagesinit'];
    ev.forEach((e) => ctl.eventBus.on(e, re));
    window.addEventListener('resize', re);
    return () => {
      ev.forEach((e) => ctl.eventBus.off(e, re));
      window.removeEventListener('resize', re);
    };
  }, [ctl]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest?.('.fsig') || t.closest?.('[data-keep-float]')) return;
      if (live.current.selected !== null) live.current.onSelect(null);
    };
    const key = (e: KeyboardEvent) => {
      const sel = live.current.selected;
      if (sel === null || (e.target as HTMLElement)?.matches?.('input,textarea,select')) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); live.current.onRemove(sel); }
      else if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); live.current.onSelect(null); }
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, []);

  const start = (f: Floating, mode: Mode) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    try { el.setPointerCapture(e.pointerId); } catch { /* nie všade podporované */ }
    drag.current = { mode, x: e.clientX, y: e.clientY, start: f, el };
    onSelect(f.id);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const s = d.start;
    const v = pv(ctl, s.page);
    if (!v) return;
    const W = v.viewport.width, H = v.viewport.height;
    const dx = (e.clientX - d.x) / W;
    const dy = (e.clientY - d.y) / H;
    if (d.mode === 'move') {
      onChange({ ...s, fx: Math.max(-s.fw / 2, Math.min(1 - s.fw / 2, s.fx + dx)), fy: Math.max(-s.fh / 2, Math.min(1 - s.fh / 2, s.fy + dy)) });
      return;
    }
    // zmena veľkosti so zachovaním pomeru strán, protiľahlý roh ostáva na mieste
    const ratio = s.fh / s.fw;
    const sgnX = d.mode === 'ne' || d.mode === 'se' ? 1 : -1;
    const sgnY = d.mode === 'sw' || d.mode === 'se' ? 1 : -1;
    let fw = s.fw + sgnX * dx;
    if (Math.abs(dy) * W > Math.abs(dx) * H) fw = (s.fh + sgnY * dy) / ratio;
    fw = Math.max(0.04, Math.min(1.2, fw));
    const fh = fw * ratio;
    onChange({ ...s, fw, fh, fx: sgnX > 0 ? s.fx : s.fx + s.fw - fw, fy: sgnY > 0 ? s.fy : s.fy + s.fh - fh });
  };
  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    e.stopPropagation();
    try { d.el.releasePointerCapture(e.pointerId); } catch { /* ignoruj */ }
    if (d.mode !== 'move') return;
    // presun na inú stranu: rozhodne strana pod stredom objektu
    const box = d.el.closest('.fsig') as HTMLElement | null;
    const cur = live.current.items.find((x) => x.id === d.start.id);
    if (!box || !cur) return;
    const r = box.getBoundingClientRect();
    box.style.visibility = 'hidden';
    const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) as HTMLElement | null;
    box.style.visibility = '';
    const pg = under?.closest?.('.page') as HTMLElement | null;
    const n = pg ? parseInt(pg.dataset.pageNumber ?? '', 10) - 1 : NaN;
    if (Number.isNaN(n) || n === cur.page) return;
    const ov = pv(ctl, cur.page), nv = pv(ctl, n);
    if (!ov || !nv) return;
    const pr = nv.div.getBoundingClientRect();
    const nW = nv.viewport.width, nH = nv.viewport.height;
    onChange({ ...cur, page: n, fw: (cur.fw * ov.viewport.width) / nW, fh: (cur.fh * ov.viewport.height) / nH, fx: (r.left - pr.left - nv.div.clientLeft) / nW, fy: (r.top - pr.top - nv.div.clientTop) / nH });
  };

  return (
    <>
      {items.map((f) => {
        const v = pv(ctl, f.page);
        if (!v) return null;
        const W = v.viewport.width, H = v.viewport.height;
        const sel = f.id === selected;
        const h = (m: Mode) => <span className={'fs-h fs-' + m} onPointerDown={start(f, m)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-hidden="true" />;
        return (
          <div
            key={f.id}
            className={'fsig' + (sel ? ' sel' : '')}
            role="group"
            aria-label="Podpis: ťahaním ho presuniete, rohmi zmeníte veľkosť"
            style={{ left: v.div.offsetLeft + v.div.clientLeft + f.fx * W, top: v.div.offsetTop + v.div.clientTop + f.fy * H, width: f.fw * W, height: f.fh * H }}
            onPointerDown={start(f, 'move')}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
          >
            <img src={f.url} alt="" draggable={false} />
            {sel && (
              <>
                {h('nw')}{h('ne')}{h('sw')}{h('se')}
                <button className="fs-del" title="Odstrániť podpis (Delete)" aria-label="Odstrániť podpis" onPointerDown={(e) => e.stopPropagation()} onClick={() => onRemove(f.id)}>×</button>
                <div className="fs-tip">Ťahajte · rohmi zmeníte veľkosť · do PDF sa zapíše pri uložení</div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
