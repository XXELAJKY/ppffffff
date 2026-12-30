import type { CustomHeader } from '../custom';
/* Čiarové ikony 24×24 podľa dizajnu Via (ťah 1,8, zaoblené konce). Vlastná sada, žiadna knižnica. */
const P = {
  open: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  save: 'M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 3v5h8V3M7 21v-7h10v7',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'm15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5',
  print: 'M6 9V3h12v6M6 18H4v-7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v7h-2M6 14h12v7H6z',
  moon: 'M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.4M12 17h.01',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  chevD: 'm6 9 6 6 6-6', chevU: 'm6 15 6-6 6 6', chevL: 'm15 6-6 6 6 6', chevR: 'm9 6 6 6-6 6',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  x: 'M6 6l12 12M18 6 6 18', panelR: 'M3 4h18v16H3zM15 4v16',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  comment: 'M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  text: 'M4 7V4h16v3M9 20h6M12 4v16',
  pages: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  form: 'M4 4h16v16H4zM8 9h8M8 13h8M8 17h5',
  sign: 'M3 21c3 0 4-4 7-4s2 3 5 3 3-2 6-2M15 4l5 5L10 19H5v-5z',
  redact: 'M3 5h18v6H3zM3 15h12M3 19h8',
  ocr: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 10h8M8 14h5',
  tools: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
  select: 'M5 3l14 7-6 2-2 6z',
  hl: 'M9 15 4 20h6l1-1M14 4l6 6-8 8-6-6z',
  ul: 'M7 4v6a5 5 0 0 0 10 0V4M5 20h14',
  st: 'M5 12h14M16 7a4 3 0 0 0-8 0M8 17a4 3 0 0 0 8 0',
  ink: 'M3 17c3-6 6 2 9-4s5-4 9 0',
  note: 'M5 3h14v12l-6 6H5zM13 21v-6h6',
  box: 'M4 5h16v14H4zM8 9h8M12 9v7',
  rotL: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  rotR: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  merge: 'M8 3v6l4 4 4-4V3M12 13v8',
  split: 'M12 3v8l-5 5v5M12 11l5 5v5',
  export: 'M12 3v12M7 8l5-5 5 5M5 21h14',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  word: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12l1.5 5 1.5-4 1.5 4 1.5-5',
  key: 'M8 14a4 4 0 1 1 3-6.7L21 7v4h-3v3h-3l-1.3-1.3A4 4 0 0 1 8 14z',
  check: 'M5 12l5 5 9-9',
  checkbox: 'M4 4h16v16H4zM8 12l3 3 5-6',
  compare: 'M8 3v18M16 3v18M3 8h5M16 16h5',
  shrink: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  thumbs: 'M4 3h7v8H4zM4 14h7v7H4zM15 5h5M15 9h5M15 16h5M15 20h5',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 7.5h.01',
  props: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 9h8M8 13h8M8 17h4',
  layout: 'M3 4h18v16H3zM3 9h18M9 9v11',
  invert: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
} as const;

export type IconName = keyof typeof P;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className="ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={P[name]} />
    </svg>
  );
}

export function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
      <circle cx="15" cy="15" r="9" fill="none" stroke="#fff" strokeWidth="4" />
      <circle cx="15" cy="15" r="5" fill="#0A9BB0" />
      <circle cx="23.5" cy="6.5" r="3" fill="#E6007E" />
    </svg>
  );
}

/** Logo a názov v hlavičke; vlastná téma ich môže nahradiť (prázdny text sa nezobrazí). */
export function HeaderBrand({ header, dark }: { header: CustomHeader | null; dark: boolean }) {
  const logo = (dark && header?.logoDark) || header?.logo;
  const title = header?.title ?? 'Via.Imagia';
  const subtitle = header?.subtitle ?? 'PDF Editor';
  return (
    <div className="logo">
      {logo ? <img className="logo-img" src={logo} alt={title ? '' : 'Logo'} /> : <Logo />}
      {(title || subtitle) && <div>{title && <b>{title}</b>}{subtitle && <small>{subtitle}</small>}</div>}
    </div>
  );
}
