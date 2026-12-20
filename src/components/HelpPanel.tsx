// Pomocník: offline príručka (public/help) zobrazená vedľa dokumentu. Otvára sa klávesom F1 alebo ikonou ?.
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icons';

/** Kapitola pomocníka pre každý režim aplikácie (kotvy v help/index.html). */
export const HELP_CHAPTER: Record<string, string> = {
  view: 'k3', comment: 'k4', edit: 'k5', forms: 'k6', sign: 'k7', pages: 'k8',
  ocr: 'k9', protect: 'k10', redact: 'k11', tools: 'k12',
};

export function helpChapter(mode: string, hasDoc: boolean): string {
  return hasDoc ? HELP_CHAPTER[mode] ?? '' : 'k1';
}

export default function HelpPanel(props: { chapter: string; theme: string; onClose: () => void }) {
  const [wide, setWide] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const { onClose } = props;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    // Esc stlačený vo vnútri pomocníka (iframe) príde ako správa
    const m = (e: MessageEvent) => { if (e.data === 'help:close' && e.source === frame.current?.contentWindow) onClose(); };
    window.addEventListener('keydown', k);
    window.addEventListener('message', m);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('message', m); };
  }, [onClose]);
  const src = `help/index.html?theme=${props.theme}#${props.chapter || 'uvod'}`;
  return (
    <aside className={'help' + (wide ? ' wide' : '')} aria-label="Pomocník">
      <div className="rhead">
        <h4><Icon name="help" size={16} />Pomocník</h4>
        <button className="ib" aria-label={wide ? 'Zúžiť pomocníka' : 'Roztiahnuť pomocníka'} title={wide ? 'Zúžiť' : 'Roztiahnuť na celú šírku'} onClick={() => setWide(!wide)}>
          <Icon name={wide ? 'shrink' : 'fit'} />
        </button>
        <button className="ib" aria-label="Zavrieť pomocníka" title="Zavrieť (Esc)" onClick={props.onClose}><Icon name="x" /></button>
      </div>
      <iframe ref={frame} title="Pomocník" src={src} />
    </aside>
  );
}
