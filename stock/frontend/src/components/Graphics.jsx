// Stock's own drawings: one line-icon family (24 grid) and one set of flat
// product packs (60 × 90, standing on the bottom edge). All decorative; the
// control or text next to a drawing carries the accessible name.

const ICONS = {
  shelf: 'M4 4h16v16H4zM4 12h16M8 12V8M12 12V7M8 20v-4M15 20v-3',
  pantry: 'M5 3h14v18H5zM12 3v18M10 11v2M14 11v2',
  fridge: 'M6 3h12v18H6zM6 10h12M9 6v2M9 13v3',
  freezer: 'M12 3v18M4 7.5l16 9M20 7.5l-16 9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5',
  soon: 'M7 3h10M7 21h10M8 3v4l8 10v4M16 3v4L8 17v4',
  cart: 'M3 5h3l2 11h10l2-8H7M9.5 19.5v.01M17 19.5v.01',
  scan: 'M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4M8 8v8M11 8v8M14 8v8M17 8v8',
  search: 'M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM16 16l5 5',
  print: 'M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z',
  back: 'm14 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  down: 'm5 9 7 7 7-7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12 5 5 9-10',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  star: 'm12 4 2.5 5.2 5.5.8-4 4 1 5.700-5-2.700-5 2.700 1-5.700-4-4 5.500-.8z',
  pin: 'M9 3h6l-1 7 4 4H6l4-4zM12 14v7',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  clipboard: 'M6 5h12v16H6zM9 3h6v4H9zM9 12h6M9 16h4',
  receipt: 'M5 3h14v18l-2.500-2-2.500 2-2-2-2 2-2.500-2L5 21zM9 8h6M9 12h6',
  scanner: 'M4 6h14l2 5H9l-1 9H5zM12 11v3H9',
  note: 'M5 3h14v12l-6 6H5zM13 21v-6h6M9 8h6M9 12h4',
  open: 'M4 10h16v11H4zM4 10 8 4M20 10l-4-6M10 14h4',
  store: 'M4 10v11h16V10M3 10l2-6h14l2 6zM10 21v-6h4v6',
  repeat: 'M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3',
  person: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21c0-4 4-6 8-6s8 2 8 6',
  offline: 'M3 3l18 18M6 12a9 9 0 0 1 3-2M18 12a9 9 0 0 0-5-2.800M9 16a4.500 4.500 0 0 1 6 0M12 20v.01',
};

export function Icon({ name, size = 24, filled = false, className = '' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={`flex-shrink-0 ${className}`}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

// Each pack has its own natural colours, a darker side and a highlight. The
// colours are picked to stand out on the white tile and on the header colour
// that groupLook gives the group.
const APPLE = 'M30 45c-7-6-23-3-23 15 0 16 11 27 18 27 2 0 3-1 5-1s3 1 5 1c7 0 18-11 18-27 0-18-16-21-23-15z';
const LOAF = 'M9 86a4 4 0 0 1-4-4V64c-5-13 7-22 25-22s30 9 25 22v18a4 4 0 0 1-4 4z';
const STEAK = 'M6 54c5-12 21-17 35-13 13 4 18 15 14 25-3 8-10 8-15 13-6 6-16 7-23 3C6 77 1 66 6 54z';
const FISH = 'M4 64c7-13 18-18 29-16 7 1 11 5 15 10l9-9c2 8 2 21 0 29l-9-9c-4 5-8 9-15 10-11 2-22-2-29-15z';
const PACKS = {
  can: (
    <>
      <path d="M16 18h28l5 8v57l-4 6H15l-4-6V26z" fill="#aab4c4" />
      <path d="M11 27h38v55H11z" fill="#1f74d1" />
      <path d="M40 27h9v55h-9z" fill="#14508f" />
      <path d="M11 62 49 38v17L11 79z" fill="#ffd23f" />
      <path d="M40 43.7 49 38v17l-9 5.7z" fill="#dba51a" />
      <ellipse cx="30" cy="18" rx="14" ry="3.5" fill="#e9eef5" />
      <ellipse cx="30" cy="18" rx="5" ry="1.5" fill="#8792a5" />
      <path d="M17 33v22" stroke="#7db8f5" strokeWidth="3.5" strokeLinecap="round" />
    </>
  ),
  bottle: (
    <>
      <path d="M25 14h10v10c0 6 10 8 10 18v42a6 6 0 0 1-6 6H21a6 6 0 0 1-6-6V42c0-10 10-12 10-18z" fill="#b8621b" />
      <path d="M33 14h2v10c0 6 10 8 10 18v42a6 6 0 0 1-6 6h-3V42c0-10-3-12-3-18z" fill="#7d3d0c" />
      <rect x="23" y="5" width="14" height="10" rx="2.5" fill="#ffc933" />
      <path d="M32 5h2.5A2.5 2.5 0 0 1 37 7.5v5a2.5 2.5 0 0 1-2.5 2.5H32z" fill="#d99a12" />
      <rect x="15" y="50" width="30" height="24" fill="#fff0d2" />
      <rect x="36" y="50" width="9" height="24" fill="#e3cda3" />
      <circle cx="27" cy="62" r="7" fill="#c3213a" />
      <path d="M20 46c0-5 3-7 6-10" fill="none" stroke="#eda35c" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  carton: (
    <>
      <path d="M10 34 19 15h22l9 19z" fill="#c9def7" />
      <path d="M41 15l9 19H38z" fill="#9dbfe6" />
      <rect x="17" y="8" width="26" height="8" rx="1.5" fill="#2b6fd0" />
      <path d="M10 34h40v52a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill="#e6f0fc" />
      <path d="M38 34h12v52a4 4 0 0 1-4 4h-8z" fill="#b5cfee" />
      <path d="M10 66q7-8 14 0t14 0v24H14a4 4 0 0 1-4-4z" fill="#2b6fd0" />
      <path d="M38 66q6-7 12 0v20a4 4 0 0 1-4 4h-8z" fill="#1a4d9c" />
      <path d="M24 41c5 7 7 9 7 13a7 7 0 0 1-14 0c0-4 2-6 7-13z" fill="#2b6fd0" />
      <path d="M21 54c0 2 1 3 2 3.5" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  jar: (
    <>
      <path d="M14 37h32c4 3 5 6 5 10v35a8 8 0 0 1-8 8H17a8 8 0 0 1-8-8V47c0-4 1-7 5-10z" fill="#f4b73b" />
      <path d="M40 37h6c4 3 5 6 5 10v35a8 8 0 0 1-8 8h-3z" fill="#c98616" />
      <path d="M14 37h32c2 1.5 3.5 3 4 5H10c.5-2 2-3.5 4-5z" fill="#fde7b4" />
      <rect x="12" y="25" width="36" height="12" rx="3" fill="#d8323f" />
      <path d="M40 25h5a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5z" fill="#9c1a28" />
      <path d="M18 29v4M25 29v4M32 29v4" stroke="#f58088" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="9" y="53" width="42" height="23" fill="#fff6e3" />
      <rect x="40" y="53" width="11" height="23" fill="#e6d3ab" />
      <path d="M17 64q8-9 16 0-8 9-16 0z" fill="#d8323f" />
    </>
  ),
  bag: (
    <>
      <path d="m10 16 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4-3 16q4 28 2 58H11q-2-30 2-58z" fill="#ffc62e" />
      <path d="m42 16 4 4 4-4-3 16q4 28 2 58H39q3-30 1-58z" fill="#d4930c" />
      <path d="M12 31h36" stroke="#fff0b8" strokeWidth="2.5" />
      <path d="M11 46q19-10 38 0v24q-19 10-38 0z" fill="#d8323f" />
      <path d="M40.5 42.8Q45 44 49 46v24q-4 2.2-8.8 3.5z" fill="#9c1a28" />
      <ellipse cx="26" cy="58" rx="10" ry="7" fill="#ffe08a" transform="rotate(-18 26 58)" />
      <path d="M21 59c3 1 6 0 9-3" fill="none" stroke="#d4930c" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  tub: (
    <>
      <path d="M8 52h44l-5 33a5 5 0 0 1-5 4H18a5 5 0 0 1-5-4z" fill="#fff0d2" />
      <path d="M40 52h12l-5 33a5 5 0 0 1-5 4h-5z" fill="#dcc293" />
      <path d="m9.5 61 2.4 16h36.2l2.4-16z" fill="#2f9e57" />
      <path d="M39.3 61h11.2l-2.4 16H38z" fill="#1c6e39" />
      <circle cx="25" cy="69" r="5" fill="#ffd23f" />
      <rect x="4" y="43" width="52" height="10" rx="3.5" fill="#ffd23f" />
      <path d="M43 43h9.5a3.5 3.5 0 0 1 3.5 3.5v3a3.5 3.5 0 0 1-3.5 3.5H43z" fill="#d99a12" />
      <path d="M10 47h16" stroke="#fff0b8" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  box: (
    <>
      <path d="M6 38 30 46v44L6 81z" fill="#d9a05b" />
      <path d="M54 38 30 46v44l24-9z" fill="#a66d2c" />
      <path d="M6 38 30 29l24 9-24 8z" fill="#f0c58a" />
      <path d="M15 34.6 39 43v12l-6 2V45L9.5 36.7z" fill="#fff0d2" />
      <path d="M33 45l6-2v12l-6 2z" fill="#e3cda3" />
      <path d="M12 69l10 3.7M12 75l6 2.2" stroke="#8a5620" strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  tube: (
    <>
      <path d="M14 30c0-3 3-5 6-5h20c3 0 6 2 6 5v54a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6z" fill="#27a3c9" />
      <path d="M38 25h2c3 0 6 2 6 5v54a6 6 0 0 1-6 6h-2z" fill="#126a87" />
      <rect x="21" y="11" width="18" height="15" rx="2.5" fill="#f3f7fa" />
      <path d="M33 11h3.5a2.5 2.5 0 0 1 2.5 2.5v10a2.5 2.5 0 0 1-2.5 2.5H33z" fill="#b9c8d3" />
      <rect x="14" y="48" width="32" height="24" fill="#f3f7fa" />
      <rect x="38" y="48" width="8" height="24" fill="#b9c8d3" />
      <path d="M26 52c4 6 6 8 6 11a6 6 0 0 1-12 0c0-3 2-5 6-11z" fill="#27a3c9" />
      <path d="M20 33v8" stroke="#9be0f2" strokeWidth="3.5" strokeLinecap="round" />
    </>
  ),
  spray: (
    <>
      <path d="M23 32h13c0 8 10 10 10 22v30a6 6 0 0 1-6 6H18a6 6 0 0 1-6-6V54c0-12 11-14 11-22z" fill="#ffd23f" />
      <path d="M32 32h4c0 8 10 10 10 22v30a6 6 0 0 1-6 6h-3V54c0-12-5-14-5-22z" fill="#d99a12" />
      <path d="M24 23h11v10H24z" fill="#f3f7fa" />
      <path d="M17 10h22a3 3 0 0 1 3 3v2h7v7h-7v2H30l-3 9h-5l1-9h-6z" fill="#e2452f" />
      <path d="M37 10h2a3 3 0 0 1 3 3v2h7v7h-7v2h-5z" fill="#a32a19" />
      <rect x="12" y="58" width="34" height="20" fill="#fffbe9" />
      <rect x="37" y="58" width="9" height="20" fill="#e3d3a0" />
      <path d="m25 61 1.8 5.2L32 68l-5.2 1.8L25 75l-1.8-5.2L18 68l5.2-1.8z" fill="#2b6fd0" />
      <path d="M18 54c0-4 2-6 5-9" fill="none" stroke="#fff0b8" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  apple: (
    <>
      <path d={APPLE} transform="translate(0 3)" fill="#2f6b16" />
      <path d={APPLE} fill="#7cc53a" />
      <path d="M30 48c0-6 1-9 4-13" fill="none" stroke="#5b3413" strokeWidth="4" strokeLinecap="round" />
      <path d="M35 42c1-7 8-10 15-9 0 7-7 11-15 9z" fill="#3f8f1f" />
      <path d="M14 60c0-6 3-9 7-9" fill="none" stroke="#d3f09a" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  loaf: (
    <>
      <path d={LOAF} transform="translate(0 4)" fill="#8a4a12" />
      <path d={LOAF} fill="#e09a3e" />
      <path d="M8 62c-2-10 8-16 22-16s24 6 22 16c-5-7-13-9-22-9s-17 2-22 9z" fill="#f4bd6a" />
      <path d="m17 57 5 12M29 55l5 13M41 56l5 12" stroke="#fff0d2" strokeWidth="4.5" strokeLinecap="round" />
    </>
  ),
  steak: (
    <>
      <path d={STEAK} transform="translate(0 5)" fill="#6d0f1f" />
      <path d={STEAK} fill="#ffd3c4" />
      <path d={STEAK} transform="translate(6.6 13.4) scale(0.78)" fill="#c3213a" />
      <circle cx="21" cy="58" r="7" fill="#ffd3c4" />
      <circle cx="21" cy="58" r="3" fill="#c98a74" />
      <path d="M34 52c5-1 9 1 11 5M32 63c4-1 7 0 9 3M20 72c3 1 6 0 8-2" fill="none" stroke="#f08a8a" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  fish: (
    <>
      <path d={FISH} transform="translate(0 4)" fill="#174f7a" />
      <path d={FISH} fill="#4aa8d8" />
      <path d="M4 64c8 6 18 8 29 6 6-1 11-4 15-6v5c-4 5-8 9-15 10-11 2-22-2-29-15z" fill="#d3ecf7" />
      <path d="M25 49c4-6 10-8 15-6-1 4-3 6-4 8z" fill="#2a7fb0" />
      <path d="M20 55c3 5 3 12 0 17" fill="none" stroke="#2a7fb0" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M29 56c2 3 2 6 0 9M36 57c2 2 2 5 0 7" fill="none" stroke="#9fd6ee" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="13" cy="61" r="2.6" fill="#140c1a" />
    </>
  ),
  eggs: (
    <>
      <path d="M8 70c0-11 4-20 10-20s10 9 10 20z" fill="#f6dcc0" />
      <path d="M32 70c0-11 4-20 10-20s10 9 10 20z" fill="#d9975f" />
      <path d="M19 70c0-13 5-24 11-24s11 11 11 24z" fill="#e8b384" />
      <path d="M25 60c0-4 1-6 3-8" fill="none" stroke="#fbe6d0" strokeWidth="3" strokeLinecap="round" />
      <path d="M3 67q4.5-5 9 0t9 0 9 0 9 0 9 0 9 0l-3 18a5 5 0 0 1-5 4H11a5 5 0 0 1-5-4z" fill="#a7adbd" />
      <path d="M43 67q2.5-3 5 0t9 0l-3 18a5 5 0 0 1-5 4h-9z" fill="#757c91" />
      <path d="M13 76v6M22 76v6M31 76v6" stroke="#d5d9e3" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  cheese: (
    <>
      <path d="M4 62 40 44c9 2 15 8 16 18z" fill="#ffe48a" />
      <path d="M4 62h52v22a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#ffc62e" />
      <path d="M46 62h10v22a4 4 0 0 1-4 4h-6z" fill="#d4930c" />
      <circle cx="17" cy="73" r="5" fill="#d4930c" />
      <circle cx="32" cy="80" r="4" fill="#d4930c" />
      <circle cx="35" cy="68" r="3" fill="#d4930c" />
      <ellipse cx="36" cy="54" rx="5" ry="2.6" fill="#eab02a" />
    </>
  ),
  butter: (
    <>
      <path d="M9 56 17 48h40l-8 8z" fill="#fff0b0" />
      <path d="M9 56h40v22H9z" fill="#ffd84d" />
      <path d="M49 56l8-8v22l-8 8z" fill="#dca41a" />
      <path d="M25 56l8-8h24l-8 8z" fill="#ffffff" />
      <path d="M25 56h24v22H25z" fill="#dce8f7" />
      <path d="M49 56l8-8v22l-8 8z" fill="#9db9dd" />
      <path d="M25 63h24v8H25z" fill="#2b6fd0" />
      <path d="M49 63l8-8v8l-8 8z" fill="#1a4d9c" />
      <path d="M3 78h48l6-6h1v7a7 7 0 0 1-7 7H10a7 7 0 0 1-7-7z" fill="#e2452f" />
      <path d="M14 61v8" stroke="#fff6cf" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  roll: (
    <>
      <path d="M8 50v32c0 4 9 7 20 7s20-3 20-7V50z" fill="#e6edf5" />
      <path d="M38 50h10v32c0 3-4 5-10 6z" fill="#b6c4d4" />
      <path d="M48 52h8v31l-4-3-4 3z" fill="#cfdae6" />
      <ellipse cx="28" cy="50" rx="20" ry="9" fill="#ffffff" stroke="#b6c4d4" strokeWidth="1.5" />
      <ellipse cx="28" cy="50" rx="7.5" ry="3.4" fill="#b57a45" />
      <ellipse cx="28" cy="50.8" rx="4.5" ry="1.9" fill="#5b3413" />
      <path d="M15 66h1M23 70h1M31 70h1M15 77h1M23 81h1M31 81h1" stroke="#9fb0c4" strokeWidth="2.6" strokeLinecap="round" />
    </>
  ),
  ice: (
    <>
      <rect x="25" y="62" width="10" height="28" rx="5" fill="#e8bd80" />
      <path d="M31 62h4v23a5 5 0 0 1-4 4.9z" fill="#b98542" />
      <path d="M11 30a19 19 0 0 1 38 0v35a5 5 0 0 1-5 5H16a5 5 0 0 1-5-5z" fill="#ff8fab" />
      <path d="M36 12a19 19 0 0 1 13 18v35a5 5 0 0 1-5 5h-5V30c0-8-1-13-3-18z" fill="#d4587b" />
      <path d="M11 30a19 19 0 0 1 38 0v14q-4.7 7-9.5 0t-9.5 0-9.5 0-9.5 0z" fill="#5f2f1a" />
      <path d="M36 12a19 19 0 0 1 13 18v14q-4.7 7-9.5 0c0-14 0-25-3.5-32z" fill="#3d1b0d" />
      <path d="M18 34v-4c0-5 2-8 5-10" fill="none" stroke="#b07552" strokeWidth="3.5" strokeLinecap="round" />
    </>
  ),
  paw: (
    <>
      <path d="M9 42h42l2 6v37a5 5 0 0 1-5 5H12a5 5 0 0 1-5-5V48z" fill="#1c9aa8" />
      <path d="M42 42h9l2 6v37a5 5 0 0 1-5 5h-6z" fill="#0d6570" />
      <path d="M9 42h42l2 6H7z" fill="#ffd23f" />
      <path d="M42 42h9l2 6H42z" fill="#d99a12" />
      <ellipse cx="25" cy="76" rx="8.5" ry="6.5" fill="#ffffff" />
      <circle cx="13.5" cy="67" r="3.6" fill="#ffffff" />
      <circle cx="21" cy="61" r="3.8" fill="#ffffff" />
      <circle cx="29" cy="61" r="3.8" fill="#ffffff" />
      <circle cx="36.5" cy="67" r="3.6" fill="#ffffff" />
    </>
  ),
};

// Drawings that fill only the lower half of the 60 × 90 box.
export const SHORT_PACKS = new Set(['apple', 'loaf', 'steak', 'tub', 'paw', 'fish', 'eggs', 'cheese', 'butter', 'roll']);

export function Pack({ name, height = 48, className = '' }) {
  return (
    <svg
      aria-hidden="true"
      // In a tile (percent height) a short drawing is cropped to fill it
      viewBox={typeof height !== 'number' && SHORT_PACKS.has(name) ? '-4 30 68 62' : '0 0 60 90'}
      width={typeof height === 'number' ? (height * 60) / 90 : '100%'}
      height={height}
      className={`flex-shrink-0 ${className}`}
    >
      {PACKS[name] ?? PACKS.box}
    </svg>
  );
}
