import { useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import PageThumb from './PageThumb';

/** Mriežka strán: výber (klik, Ctrl/⌘, Shift) a preusporiadanie ťahaním. */
export default function PagesGrid(props: {
  doc: PDFDocumentProxy;
  selection: number[];
  onSelect: (sel: number[]) => void;
  onReorder: (order: number[]) => void;
}) {
  const { doc, selection, onSelect, onReorder } = props;
  const root = useRef<HTMLDivElement>(null);
  const last = useRef(1);
  const [over, setOver] = useState<number | null>(null);
  const total = doc.numPages;

  const click = (n: number, e: React.MouseEvent) => {
    if (e.shiftKey) {
      const [a, b] = [Math.min(last.current, n), Math.max(last.current, n)];
      onSelect(Array.from({ length: b - a + 1 }, (_, i) => a + i));
    } else if (e.ctrlKey || e.metaKey) {
      onSelect(selection.includes(n) ? selection.filter((x) => x !== n) : [...selection, n].sort((a, b) => a - b));
      last.current = n;
    } else {
      onSelect([n]);
      last.current = n;
    }
  };

  const drop = (target: number, e: React.DragEvent) => {
    e.preventDefault();
    setOver(null);
    const moving = (JSON.parse(e.dataTransfer.getData('text/plain') || '[]') as number[]).sort((a, b) => a - b);
    if (!moving.length) return;
    const rest = Array.from({ length: total }, (_, i) => i + 1).filter((x) => !moving.includes(x));
    const pos = rest.filter((x) => x < target).length;
    const order = [...rest.slice(0, pos), ...moving, ...rest.slice(pos)];
    if (order.every((v, i) => v === i + 1)) return;
    onReorder(order);
  };

  return (
    <div className="grid" ref={root} role="listbox" aria-label="Strany dokumentu" aria-multiselectable="true">
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const sel = selection.includes(n);
        return (
          <div
            key={n}
            role="option"
            aria-selected={sel}
            tabIndex={0}
            className={'tile' + (sel ? ' sel' : '') + (over === n ? ' over' : '')}
            draggable
            onDragStart={(e) => {
              const moving = sel ? selection : [n];
              if (!sel) onSelect([n]);
              e.dataTransfer.setData('text/plain', JSON.stringify(moving));
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(n);
            }}
            onDragLeave={() => setOver((o) => (o === n ? null : o))}
            onDrop={(e) => drop(n, e)}
            onClick={(e) => click(n, e)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                onSelect([n]);
              }
            }}
          >
            <div className="thw">
              <PageThumb doc={doc} n={n} width={140} root={root} />
            </div>
            <div className="tl">Strana {n}</div>
          </div>
        );
      })}
    </div>
  );
}
