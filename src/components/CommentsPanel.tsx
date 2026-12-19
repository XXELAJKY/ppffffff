import { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface AnnotInfo {
  obj: number;
  page: number;
  kind: string;
  text: string;
  author: string;
}

const KINDS: Record<string, string> = {
  Highlight: 'Zvýraznenie',
  Underline: 'Podčiarknutie',
  StrikeOut: 'Prečiarknutie',
  Text: 'Poznámka',
  FreeText: 'Textové pole',
  Ink: 'Kreslenie',
};

export function useAnnotations(doc: PDFDocumentProxy | null, rev: number): AnnotInfo[] {
  const [list, setList] = useState<AnnotInfo[]>([]);
  useEffect(() => {
    let dead = false;
    if (!doc) {
      setList([]);
      return;
    }
    (async () => {
      const out: AnnotInfo[] = [];
      for (let n = 1; n <= Math.min(doc.numPages, 500); n++) {
        const page = await doc.getPage(n);
        const anns = (await page.getAnnotations()) as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
        for (const a of anns) {
          if (!KINDS[a.subtype]) continue;
          out.push({
            obj: parseInt(String(a.id), 10),
            page: n,
            kind: KINDS[a.subtype],
            text: a.contentsObj?.str ?? a.contents ?? '',
            author: a.titleObj?.str ?? a.title ?? '',
          });
        }
        page.cleanup();
        if (dead) return;
      }
      if (!dead) setList(out);
    })().catch(() => !dead && setList([]));
    return () => {
      dead = true;
    };
  }, [doc, rev]);
  return list;
}

export default function CommentsPanel(props: {
  list: AnnotInfo[];
  author: string;
  setAuthor: (a: string) => void;
  onGo: (page: number) => void;
  onDelete: (a: AnnotInfo) => void;
  onEdit: (a: AnnotInfo) => void;
}) {
  const { list } = props;
  return (
    <>
      <label className="fld small">
        Autor komentárov
        <input type="text" value={props.author} onChange={(e) => props.setAuthor(e.target.value)} />
      </label>
      <h4>Anotácie v dokumente ({list.length})</h4>
      {list.length === 0 && <p>Zatiaľ žiadne. Vyberte nástroj a označte text, alebo zvoľte Poznámku a kliknite na stranu.</p>}
      {list.map((a) => (
        <div className="card" key={a.obj}>
          <small>
            Strana {a.page} · {a.kind}
            {a.author ? ` · ${a.author}` : ''}
          </small>
          {a.text && <div className="ctext">{a.text}</div>}
          <div className="row">
            <button className="lnk" onClick={() => props.onGo(a.page)}>Prejsť</button>
            {a.kind !== 'Textové pole' && <button className="lnk" onClick={() => props.onEdit(a)}>{a.text ? 'Upraviť komentár' : 'Pridať komentár'}</button>}
            <button className="lnk dng" onClick={() => props.onDelete(a)}>Zmazať</button>
          </div>
        </div>
      ))}
    </>
  );
}
