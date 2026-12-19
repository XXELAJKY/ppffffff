import { useEffect, useRef } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import PageThumb from './PageThumb';

export default function Thumbnails(props: {
  doc: PDFDocumentProxy;
  current: number;
  onGo: (n: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = root.current;
    const sel = host?.querySelector<HTMLElement>('.th.cur');
    if (host && sel) host.scrollTo({ top: sel.offsetTop - host.clientHeight / 2 + sel.clientHeight / 2, behavior: 'auto' });
  }, [props.current]);
  return (
    <div className="sbody" ref={root}>
      {Array.from({ length: props.doc.numPages }, (_, i) => (
        <button
          key={i}
          className={'th' + (props.current === i + 1 ? ' cur' : '')}
          onClick={() => props.onGo(i + 1)}
          aria-label={`Strana ${i + 1}`}
          aria-current={props.current === i + 1 ? 'page' : undefined}
        >
          <PageThumb doc={props.doc} n={i + 1} width={128} root={root} />
          <span>{i + 1}</span>
        </button>
      ))}
    </div>
  );
}
