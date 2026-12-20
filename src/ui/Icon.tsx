export function Icon({ name, size = 18 }: { name: 'calendar' | 'list' | 'link' | 'close' | 'check' | 'draft' | 'back' | 'repeat' | 'display' | 'sort' | 'plus' | 'bell' | 'grip' | 'more' | 'menu'; size?: number }) {
 const paths = {
  grip: <path d="M5 9h14M5 15h14"/>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
  bell: <path d="M10 20a2 2 0 0 0 4 0m4-12a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/>, plus: <path d="M12 5v14M5 12h14"/>, sort: <path d="M8 20V4m-4 4 4-4 4 4m4-4v16m-4-4 4 4 4-4"/>, repeat: <path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>, display: <path d="M4 7h16M4 17h16M8 4v6m8 4v6"/>, back: <path d="m15 6-6 6 6 6"/>, calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></>, list: <path d="M8 6h12M8 12h12M8 18h12M3 6h.01M3 12h.01M3 18h.01"/>, link: <><path d="m10 13 4-4M8 16l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 8l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 0) scale(.92)"/></>, close: <path d="m6 6 12 12M18 6 6 18"/>, check: <path d="m5 12 5 5L19 7"/>, draft: <><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7M9 15l1-4L19 2l3 3-9 9-4 1Z"/></> };
 return <svg className={name === 'close' ? 'todo-close-glyph' : undefined} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
