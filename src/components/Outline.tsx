import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

interface Item {
  title: string;
  dest: string | unknown[] | null;
  items: Item[];
}

function Node(props: { item: Item; depth: number; onGo: (dest: Item['dest']) => void }) {
  const { item, depth, onGo } = props;
  const [open, setOpen] = useState(depth < 1);
  const has = item.items.length > 0;
  return (
    <li>
      <div className="bmrow" style={{ paddingLeft: depth * 12 }}>
        {has ? (
          <button className="twist" aria-label={open ? 'Zbaliť' : 'Rozbaliť'} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? '▾' : '▸'}
          </button>
        ) : (
          <span className="twist" />
        )}
        <button className="bm" onClick={() => onGo(item.dest)} disabled={!item.dest}>
          {item.title || '(bez názvu)'}
        </button>
      </div>
      {has && open && (
        <ul>
          {item.items.map((c, i) => (
            <Node key={i} item={c} depth={depth + 1} onGo={onGo} />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function Outline(props: { doc: PDFDocumentProxy; onGo: (dest: Item['dest']) => void }) {
  const [items, setItems] = useState<Item[] | null | undefined>(undefined);
  useEffect(() => {
    let dead = false;
    setItems(undefined);
    props.doc
      .getOutline()
      .then((o) => !dead && setItems(o as Item[] | null))
      .catch(() => !dead && setItems(null));
    return () => {
      dead = true;
    };
  }, [props.doc]);

  if (items === undefined) return <div className="sbody muted">Načítavam…</div>;
  if (!items || items.length === 0) return <div className="sbody muted">Dokument nemá záložky.</div>;
  return (
    <div className="sbody">
      <ul className="tree">
        {items.map((it, i) => (
          <Node key={i} item={it} depth={0} onGo={props.onGo} />
        ))}
      </ul>
    </div>
  );
}
