const paths = {
  flow: 'M2 3h5v5H2z M13 12h5v5h-5z M7 5.5h4a4.5 4.5 0 0 1 0 9H8 M5 12l-3 2.5L5 17',
  browser: 'M2 3h16v14H2z M2 7h16 M5 5h1 M8 5h1',
  map: 'M2 7h5v6H2z M13 2h5v5h-5z M13 13h5v5h-5z M7 10h3V4.5h3 M10 10v5.5h3',
  folder: 'M2 16V4h6l2 2h8v3 M2 16l2-7h15l-2 7z',
  file: 'M4 2h8l4 4v12H4z M11 2v5h5 M7 11h6 M7 14h5',
  close: 'M5 5l10 10M5 15L15 5',
  popout: 'M11 3h6v6 M17 3l-8 8 M8 4H3v13h13v-5',
  dock: 'M2 3h16v14H2z M8 3v14',
  bottom: 'M2 3h16v14H2z M2 12h16',
  right: 'M2 3h16v14H2z M12 3v14',
  server: 'M2 3h16v5H2z M2 12h16v5H2z M5 5.5h1 M5 14.5h1',
  play: 'M5 3l11 7-11 7z',
  grip: 'M8 4h.2 M12 4h.2 M8 8h.2 M12 8h.2 M8 12h.2 M12 12h.2 M8 16h.2 M12 16h.2',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" className="ui-icon" viewBox="0 0 20 20" width="16" height="16"
      fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}
