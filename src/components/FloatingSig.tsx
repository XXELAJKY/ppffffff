import { useCallback, useEffect, useRef, useState } from 'react';
import type { PdfController } from '../engine/controller';

/** Plávajúci podpis: poloha ako zlomok rozmerov strany (prežije zmenu priblíženia). */
export interface Floating {
  url: string;
  data: Uint8Array;
  mime: 'image/png' | 'image/jpeg';
  page: number; // index od 0
  fx: number; fy: number; fw: number; fh: number;
}

type PageView = { div: HTMLDivElement; viewport: { width: number; height: number; convertToPdfPoint(x: number, y: number): number[] } };
const pv = (c: PdfController, i: number) => c.viewer.getPageView(i) as unknown as PageView | undefined;

/** Načíta rozmery obrázka a vráti nový plávajúci podpis uprostred viditeľnej časti aktuálnej strany. */
export async function makeFloating(c: PdfController, container: HTMLElement, data: Uint8Array, mime: 'image/png' | 'image/jpeg'): Promise<Floating> {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
  const img = new Image();
  img.src = url;
  await img.decode();
  const page = c.viewer.currentPageNumber - 1;
  const v = pv(c, page)!;
  const W = v.viewport.width, H = v.viewport.height;
  const fw = 0.3;
  const fh = Math.min(0.4, (fw * W * img.naturalHeight) / img.naturalWidth / H);
  const fwAdj = (fh * H * img.naturalWidth) / img.naturalHeight / W;
  // stred viditeľnej časti strany
  const top = v.div.offsetTop + v.div.clientTop;
  const visTop = Math.max(container.scrollTop, top);
  const visBot = Math.min(container.scrollTop + container.clientHeight, top + H);
  const cy = visBot > visTop ? ((visTop + visBot) / 2 - top) / H : 0.5;
  return { url, data, mime, page, fw: fwAdj, fh, fx: 0.5 - fwAdj / 2, fy: Math.max(0, Math.min(1 - fh, cy - fh / 2)) };
}

/** Prepočet na obdĺžnik v súradniciach PDF [x1, y1, x2, y2]. */
export function floatingRect(c: PdfController, f: Floating): [number, number, number, number] {
  const v = pv(c, f.page)!;
  const W = v.viewport.width, H = v.viewport.height;
  const [ax, ay] = v.viewport.convertToPdfPoint(f.fx * W, f.fy * H);
  const [bx, by] = v.viewport.convertToPdfPoint((f.fx + f.fw) * W, (f.fy + f.fh) * H);
  return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
}

/**
 * Podpis ako objekt nad stranou (ako v Náhľade na macOS): ťahaním sa presúva (aj na inú stranu),
 * rohmi sa mení veľkosť so zachovaním pomeru strán. Klik mimo neho alebo Enter ho vloží, Esc/Delete zruší.
 */
export function FloatingSig(props: {
  ctl: PdfController;
  value: Floating;
  onChange: (f: Floating) => void;
  onCommit: () => void;
  onCancel: () => void;
}) {
  const { ctl, value: f, onChange, onCommit, onCancel } = props;
  const box = useRef<HTMLDivElement>(null);
  const [, setTick] = useState(0);
  const drag = useRef<null | { mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'; x: number; y: number; start: Floating }>(null);
  const live = useRef({ f, onCommit, onCancel });
  live.current = { f, onCommit, onCancel };

  // prekreslenie pri zmene priblíženia, otočení a vykreslení strán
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

  // klik mimo objektu ho zafixuje, klávesy Enter / Esc / Delete
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (box.current?.contains(t) || t.closest?.('[data-keep-float]')) return;
      // klik na posuvník zobrazenia (nie na plochu) objekt nezafixuje
      if (t.classList?.contains('scroll') && (e.offsetX >= t.clientWidth || e.offsetY >= t.clientHeight)) return;
      live.current.onCommit();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches?.('input,textarea,select')) return;
      if (e.key === 'Enter') { e.preventDefault(); live.current.onCommit(); }
      else if (e.key === 'Escape' || e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); live.current.onCancel(); }
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, []);

  const v = pv(ctl, f.page);
  if (!v) return null;
  const W = v.viewport.width, H = v.viewport.height;
  const left = v.div.offsetLeft + v.div.clientLeft + f.fx * W;
  const top = v.div.offsetTop + v.div.clientTop + f.fy * H;

  const start = (mode: 'move' | 'nw' | 'ne' | 'sw' | 'se') => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, start: f };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const s = d.start;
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
    let fw = Math.max(0.04, s.fw + sgnX * dx);
    const fwFromY = (s.fh + sgnY * dy) / ratio;
    if (Math.abs(dy) * W > Math.abs(dx) * H) fw = Math.max(0.04, fwFromY);
    fw = Math.min(fw, 1.2);
    const fh = fw * ratio;
    onChange({ ...s, fw, fh, fx: sgnX > 0 ? s.fx : s.fx + s.fw - fw, fy: sgnY > 0 ? s.fy : s.fy + s.fh - fh });
  };
  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.mode !== 'move') return;
    // presun na inú stranu: rozhodne strana pod stredom objektu
    const r = box.current!.getBoundingClientRect();
    box.current!.style.visibility = 'hidden';
    const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) as HTMLElement | null;
    box.current!.style.visibility = '';
    const pg = under?.closest?.('.page') as HTMLElement | null;
    const n = pg ? parseInt(pg.dataset.pageNumber ?? '', 10) - 1 : NaN;
    if (Number.isNaN(n) || n === f.page) return;
    const nv = pv(ctl, n);
    if (!nv) return;
    const pr = nv.div.getBoundingClientRect();
    const nW = nv.viewport.width, nH = nv.viewport.height;
    const fw = (f.fw * W) / nW, fh = (f.fh * H) / nH;
    onChange({ ...f, page: n, fw, fh, fx: (r.left - pr.left - nv.div.clientLeft) / nW, fy: (r.top - pr.top - nv.div.clientTop) / nH });
    void e;
  };
  const handle = (m: 'nw' | 'ne' | 'sw' | 'se') => (
    <span className={'fs-h fs-' + m} onPointerDown={start(m)} onPointerMove={move} onPointerUp={end} aria-hidden="true" />
  );
  return (
    <div
      ref={box}
      className="fsig"
      role="group"
      aria-label="Podpis na umiestnenie. Potiahnite ho na správne miesto, kliknutím mimo neho ho vložíte."
      style={{ left, top, width: f.fw * W, height: f.fh * H }}
      onPointerDown={start('move')}
      onPointerMove={move}
      onPointerUp={end}
    >
      <img src={f.url} alt="" draggable={false} />
      {handle('nw')}{handle('ne')}{handle('sw')}{handle('se')}
      <div className="fs-tip">Potiahnite na miesto · klik mimo vloží · Esc zruší</div>
    </div>
  );
}

/** Pomocník pre App: stav plávajúceho podpisu. */
export function useFloating() {
  const [floating, setFloating] = useState<Floating | null>(null);
  const clear = useCallback(() => setFloating((f) => { if (f) URL.revokeObjectURL(f.url); return null; }), []);
  return { floating, setFloating, clear };
}
