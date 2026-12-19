/** PDF dátum „D:20240131120000+01'00'“ -> čitateľný text. */
export function pdfDate(s?: string): string {
  if (!s) return '—';
  const m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(s);
  if (!m) return s;
  const [, y, mo = '01', d = '01', h = '00', mi = '00'] = m;
  return `${+d}. ${+mo}. ${y} ${h}:${mi}`;
}

export function fmtSize(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${(b / 1024).toFixed(1).replace('.', ',')} kB`;
  return `${(b / 1048576).toFixed(1).replace('.', ',')} MB`;
}

export function pageSizeLabel(wPt: number, hPt: number): string {
  const w = (wPt / 72) * 25.4;
  const h = (hPt / 72) * 25.4;
  const [a, b] = [Math.round(Math.min(w, h)), Math.round(Math.max(w, h))];
  const known: [string, number, number][] = [
    ['A3', 297, 420], ['A4', 210, 297], ['A5', 148, 210], ['Letter', 216, 279], ['Legal', 216, 356],
  ];
  const k = known.find(([, kw, kh]) => Math.abs(kw - a) <= 2 && Math.abs(kh - b) <= 2);
  return `${k ? k[0] + ' · ' : ''}${a} × ${b} mm`;
}
