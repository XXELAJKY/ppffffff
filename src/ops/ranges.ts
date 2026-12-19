/** Rozsahy strán „1-3,5,8-“ -> zoznam čísel strán (1-based), poradie sa zachová. */
export function parseRanges(input: string, total: number): number[] {
  const out: number[] = [];
  const s = input.replace(/\s+/g, '');
  if (!s) throw new Error('Zadajte rozsah strán, napr. 1-3,5.');
  for (const part of s.split(',')) {
    const m = /^(\d*)(-?)(\d*)$/.exec(part);
    if (!m || (!m[1] && !m[3])) throw new Error(`Neplatný rozsah „${part}“.`);
    let a = m[1] ? parseInt(m[1], 10) : 1;
    let b = m[2] ? (m[3] ? parseInt(m[3], 10) : total) : a;
    if (!m[2]) b = a;
    if (a < 1 || b < 1 || a > total || b > total) throw new Error(`Strana mimo dokumentu (1 až ${total}): „${part}“.`);
    if (a <= b) for (let i = a; i <= b; i++) out.push(i);
    else for (let i = a; i >= b; i--) out.push(i);
  }
  return out;
}

/** Zoznam čísel -> kompaktný zápis pre QPDF („1-3,5“). */
export function compact(pages: number[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < pages.length) {
    let j = i;
    while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j++;
    out.push(j > i ? `${pages[i]}-${pages[j]}` : `${pages[i]}`);
    i = j + 1;
  }
  return out.join(',');
}
