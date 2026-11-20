// Inline stroke icons (24x24 viewBox, currentColor). No external assets.
const P = {
  home: 'M3 11l9-7 9 7M5 10v10h5v-6h4v6h5V10',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h3v16H7zM14 4h3v16h-3z',
  step: 'M6 4l9 8-9 8zM17 4h2v16h-2z',
  restart: 'M4 4v6h6M4.5 15a8 8 0 102-8.5L4 10',
  export: 'M12 3v12M7 8l5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  upload: 'M12 21V9M7 14l5-5 5 5M4 5h16',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5',
  keyboard: 'M3 6h18v12H3zM7 10h1M11 10h1M15 10h1M7 14h10',
  check: 'M5 12l5 5 9-10',
  x: 'M6 6l12 12M18 6L6 18',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  folder: 'M3 6h6l2 2h10v11H3z',
  scene: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  ui: 'M7 3h10a2 2 0 012 2v14a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM9 17h6',
  timeline: 'M3 12h18M7 8v8M12 5v14M17 9v6',
  preview: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  variants: 'M6 3v12M18 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM18 9a9 9 0 01-9 9',
  publish: 'M5 19l4-1 10-10-3-3L6 15zM14 6l3 3M4 21h16',
  camera: 'M4 7h4l2-3h4l2 3h4v12H4zM12 10a3 3 0 100 6 3 3 0 000-6z',
  chevron: 'M6 9l6 6 6-6',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  warn: 'M12 3l10 18H2zM12 10v5M12 18v.5',
  info: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 11v6M12 7.5v.5',
  bot: 'M5 9h14v10H5zM12 5v4M9 13h.01M15 13h.01M9 16h6',
  reset: 'M4 12a8 8 0 108-8H8M8 1L5 4l3 3',
  compare: 'M4 4h7v16H4zM13 4h7v16h-7z',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5',
  rocket: 'M5 15c-1 2-1 4-1 5 1 0 3 0 5-1M9 15l-3-3c2-5 6-9 13-9 0 7-4 11-9 13zM15 9a1 1 0 100-2 1 1 0 000 2z',
  phone: 'M8 2h8a2 2 0 012 2v16a2 2 0 01-2 2H8a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2',
  phoneL: 'M2 8a2 2 0 012-2h16a2 2 0 012 2v8a2 2 0 01-2 2H4a2 2 0 01-2-2zM18 11v2',
  tablet: 'M5 2h14a2 2 0 012 2v16a2 2 0 01-2 2H5a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2',
  flag: 'M5 21V4h11l-2 4 2 4H5',
  history: 'M3 12a9 9 0 109-9 9 9 0 00-7 3.3M3 4v4h4M12 7v5l3 3',
  lang: 'M4 5h10M9 3v2M6 5c0 4 4 8 8 9M12 5c0 4-4 8-8 9M14 21l4-9 4 9M15.5 18h5',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  sound: 'M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 010 6M19 6a8 8 0 010 12', // AUDIO tab
  film: 'M4 4h16v16H4zM8 4v16M16 4v16M4 8h4M4 12h4M4 16h4M16 8h4M16 12h4M16 16h4', // INTROOUTRO tab
};

export function Icon({ name, size = 16, class: cls = '', title }) {
  return (
    <svg class={'ic ' + cls} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={P[name] || P.dots} />
    </svg>
  );
}
