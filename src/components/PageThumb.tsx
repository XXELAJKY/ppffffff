import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

/** Miniatúra strany vykreslená až keď je vo viditeľnej oblasti. */
export default function PageThumb(props: {
  doc: PDFDocumentProxy;
  n: number;
  width: number;
  root: React.RefObject<HTMLElement | null>;
}) {
  const { doc, n, width, root } = props;
  const holder = useRef<HTMLDivElement>(null);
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
      const scale = width / base.width;
      const vp = page.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
      const c = canvas.current;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      c.style.width = `${width}px`;
      c.style.height = `${base.height * scale}px`;
      setRatio(base.height / base.width);
      task = page.render({ canvas: c, viewport: vp });
      try {
        await task.promise;
      } catch {
        /* zrušené */
      }
      page.cleanup();
    })().catch(() => {
      /* dokument bol medzitým nahradený (napr. po dešifrovaní pri otvorení) */
    });
    return () => {
      dead = true;
      task?.cancel();
    };
  }, [visible, doc, n, width]);

  return (
    <div ref={holder} className="thbox" style={{ width, height: width * ratio }}>
      <canvas ref={canvas} />
    </div>
  );
}
