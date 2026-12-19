import type { PdfController } from './controller';
import type { NewAnnot, RGB } from '../ops/annots';

export type Tool = 'select' | 'hl' | 'ul' | 'st' | 'ink' | 'note' | 'freetext' | 'ftext' | 'fcheck' | 'place' | 'redact';

export interface ToolHost {
  tool(): Tool;
  color(): RGB;
  inkWidth(): number;
  author(): string;
  /** Vyžiada text od používateľa (null = zrušené). */
  askText(kind: 'note' | 'freetext'): Promise<{ text: string; size: number } | null>;
  /** Pýtať komentár hneď po označení textu? */
  askComment(): boolean;
  emit(list: NewAnnot[], label: string): void;
  /** Umiestnenie poľa formulára alebo podpisu: obdĺžnik v súradniciach PDF. */
  place(kind: 'ftext' | 'fcheck' | 'place' | 'redact', page: number, rect: [number, number, number, number]): void;
}

interface PageHit {
  el: HTMLElement;
  n: number;
}

const css = (c: RGB) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

/** Obsluha nástrojov na anotácie: výber textu, kreslenie, poznámky a textové polia. */
export class ToolLayer {
  private drag: null | { hit: PageHit; pts: [number, number][]; start: [number, number]; box?: HTMLElement; svg?: SVGElement; line?: SVGPolylineElement } = null;
  private off: (() => void)[] = [];

  constructor(private ctl: PdfController, private host: ToolHost) {
    const c = ctl.viewer.container;
    const up = () => setTimeout(() => void this.markup(), 0);
    c.addEventListener('mouseup', up);
    c.addEventListener('pointerdown', this.down);
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
    this.off.push(
      () => c.removeEventListener('mouseup', up),
      () => c.removeEventListener('pointerdown', this.down),
      () => window.removeEventListener('pointermove', this.move),
      () => window.removeEventListener('pointerup', this.up),
    );
  }

  destroy() {
    this.off.forEach((f) => f());
  }

  private pageAt(target: EventTarget | null): PageHit | null {
    const el = (target as HTMLElement | null)?.closest?.('.page') as HTMLElement | null;
    if (!el) return null;
    const n = parseInt(el.dataset.pageNumber ?? '', 10);
    return Number.isFinite(n) ? { el, n } : null;
  }

  private rel(hit: PageHit, e: { clientX: number; clientY: number }): [number, number] {
    const r = hit.el.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private toPdf(hit: PageHit, x: number, y: number): [number, number] {
    const [px, py] = this.ctl.pageView(hit.n).viewport.convertToPdfPoint(x, y) as [number, number];
    return [px, py];
  }

  /** Označenie textu -> zvýraznenie, podčiarknutie, prečiarknutie. */
  private async markup() {
    const t = this.host.tool();
    if (t !== 'hl' && t !== 'ul' && t !== 'st') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const rects = [...sel.getRangeAt(0).getClientRects()].filter((r) => r.width > 2 && r.height > 3);
    if (!rects.length) return;
    const byPage = new Map<number, number[][]>();
    for (const el of this.ctl.viewer.container.querySelectorAll<HTMLElement>('.page')) {
      const n = parseInt(el.dataset.pageNumber ?? '', 10);
      const pr = el.getBoundingClientRect();
      for (const r of rects) {
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        if (cx < pr.left || cx > pr.right || cy < pr.top || cy > pr.bottom) continue;
        const hit = { el, n };
        const a = this.toPdf(hit, r.left - pr.left, r.top - pr.top);
        const b = this.toPdf(hit, r.right - pr.left, r.bottom - pr.top);
        const x1 = Math.min(a[0], b[0]), x2 = Math.max(a[0], b[0]);
        const y1 = Math.min(a[1], b[1]), y2 = Math.max(a[1], b[1]);
        const list = byPage.get(n) ?? [];
        list.push([x1, y2, x2, y2, x1, y1, x2, y1]);
        byPage.set(n, list);
      }
    }
    if (!byPage.size) return;
    const type = t === 'hl' ? 'highlight' : t === 'ul' ? 'underline' : 'strike';
    const out: NewAnnot[] = [...byPage].map(([n, quads]) => ({
      type,
      page: n - 1,
      quads,
      color: this.host.color(),
      author: this.host.author(),
    }));
    sel.removeAllRanges();
    if (this.host.askComment()) {
      const r = await this.host.askText('note');
      if (r?.text.trim()) for (const o of out) (o as { text?: string }).text = r.text;
    }
    this.host.emit(out, t === 'hl' ? 'Zvýraznenie' : t === 'ul' ? 'Podčiarknutie' : 'Prečiarknutie');
  }

  private down = (e: PointerEvent) => {
    const t = this.host.tool();
    if (t !== 'ink' && t !== 'note' && t !== 'freetext' && t !== 'ftext' && t !== 'fcheck' && t !== 'place' && t !== 'redact') return;
    if (e.button !== 0) return;
    const hit = this.pageAt(e.target);
    if (!hit) return;
    e.preventDefault();
    const p = this.rel(hit, e);
    this.drag = { hit, pts: [p], start: p };
    if (t === 'ink') {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'inkprev');
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', css(this.host.color()));
      line.setAttribute('stroke-width', String(this.host.inkWidth() * this.ctl.pageView(hit.n).viewport.scale));
      line.setAttribute('stroke-linecap', 'round');
      line.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(line);
      hit.el.appendChild(svg);
      this.drag.svg = svg;
      this.drag.line = line;
    } else if (t === 'freetext' || t === 'ftext' || t === 'fcheck' || t === 'place' || t === 'redact') {
      const box = document.createElement('div');
      box.className = 'ftprev';
      hit.el.appendChild(box);
      this.drag.box = box;
    }
  };

  private move = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    const p = this.rel(d.hit, e);
    if (d.line) {
      d.pts.push(p);
      d.line.setAttribute('points', d.pts.map((q) => q.join(',')).join(' '));
    } else if (d.box) {
      const [x1, y1] = d.start;
      Object.assign(d.box.style, {
        left: Math.min(x1, p[0]) + 'px',
        top: Math.min(y1, p[1]) + 'px',
        width: Math.abs(p[0] - x1) + 'px',
        height: Math.abs(p[1] - y1) + 'px',
      });
    }
  };

  private up = async (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const t = this.host.tool();
    const end = this.rel(d.hit, e);
    d.svg?.remove();
    d.box?.remove();
    const n = d.hit.n;
    const author = this.host.author();
    const color = this.host.color();
    if (t === 'ink') {
      if (d.pts.length < 2) return;
      const flat: number[] = [];
      for (const [x, y] of d.pts) flat.push(...this.toPdf(d.hit, x, y));
      this.host.emit([{ type: 'ink', page: n - 1, strokes: [flat], color, width: this.host.inkWidth(), author }], 'Kreslenie');
    } else if (t === 'note') {
      const [x, y] = this.toPdf(d.hit, d.start[0], d.start[1]);
      const r = await this.host.askText('note');
      if (r?.text.trim()) this.host.emit([{ type: 'note', page: n - 1, x, y, text: r.text, color, author }], 'Poznámka');
    } else if (t === 'ftext' || t === 'fcheck' || t === 'place' || t === 'redact') {
      const [x1, y1] = d.start;
      let [x2, y2] = end;
      if (t === 'redact' && (Math.abs(x2 - x1) < 6 || Math.abs(y2 - y1) < 6)) return;
      const dflt: Record<string, [number, number]> = { ftext: [150, 22], fcheck: [16, 16], place: [180, 60], redact: [0, 0] };
      const sc = this.ctl.pageView(n).viewport.scale;
      if (Math.abs(x2 - x1) < 10 || Math.abs(y2 - y1) < 8) {
        x2 = x1 + dflt[t][0] * sc;
        y2 = y1 + dflt[t][1] * sc;
      }
      const a = this.toPdf(d.hit, Math.min(x1, x2), Math.min(y1, y2));
      const b = this.toPdf(d.hit, Math.max(x1, x2), Math.max(y1, y2));
      this.host.place(t, n - 1, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]);
    } else if (t === 'freetext') {
      const [x1, y1] = d.start;
      let [x2, y2] = end;
      if (Math.abs(x2 - x1) < 30 || Math.abs(y2 - y1) < 18) {
        x2 = x1 + 200;
        y2 = y1 + 60;
      }
      const a = this.toPdf(d.hit, Math.min(x1, x2), Math.min(y1, y2));
      const b = this.toPdf(d.hit, Math.max(x1, x2), Math.max(y1, y2));
      const r = await this.host.askText('freetext');
      if (r?.text.trim()) {
        this.host.emit(
          [{ type: 'freetext', page: n - 1, rect: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], text: r.text, size: r.size, color, author }],
          'Textové pole',
        );
      }
    }
  };
}
