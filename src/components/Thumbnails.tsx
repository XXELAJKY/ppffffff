import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

const THUMB_W = 128;

function Thumb(props: {
  doc: PDFDocumentProxy;
  n: number;
  current: boolean;
  root: React.RefObject<HTMLDivElement | null>;
  onGo: (n: number) => void;
}) {
  const { doc, n, current, root, onGo } = props;
  const holder = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [ratio, setRatio] = useState(1.414);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { root: root.current, rootMargin: '300px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    if (!visible) return;
    let dead = false;
    let task: RenderTask | undefined;
    (async () => {
      const page = await doc.getPage(n);
      if (dead || !canvas.current) return;
      const base = page.getViewport({ scale: 1 });
      const scale = THUMB_W / base.width;
      const vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      c.style.width = `${THUMB_W}px`;
      c.style.height = `${base.height * scale}px`;
      setRatio(base.height / base.width);
      task = page.render({ canvas: c, viewport: vp });
      try {
        await task.promise;
      } catch {
        /* zrušené */
      }
      page.cleanup();
    })();
    return () => {
      dead = true;
      task?.cancel();
    };
  }, [visible, doc, n]);

  return (
    <button
      ref={holder}
      className={'th' + (current ? ' cur' : '')}
      onClick={() => onGo(n)}
      aria-label={`Strana ${n}`}
      aria-current={current ? 'page' : undefined}
    >
      <div className="thbox" style={{ width: THUMB_W, height: THUMB_W * ratio }}>
        <canvas ref={canvas} />
      </div>
      <span>{n}</span>
    </button>
  );
}

export default function Thumbnails(props: {
  doc: PDFDocumentProxy;
  current: number;
  onGo: (n: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const cur = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = root.current;
    const sel = host?.querySelector<HTMLElement>('.th.cur');
    if (host && sel) {
      const top = sel.offsetTop - host.clientHeight / 2 + sel.clientHeight / 2;
      host.scrollTo({ top, behavior: 'auto' });
    }
  }, [props.current]);
  return (
    <div className="sbody" ref={root}>
      <div ref={cur} />
      {Array.from({ length: props.doc.numPages }, (_, i) => (
        <Thumb key={i} doc={props.doc} n={i + 1} current={props.current === i + 1} root={root} onGo={props.onGo} />
      ))}
    </div>
  );
}
