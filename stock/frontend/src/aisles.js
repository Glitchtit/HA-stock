// ---------------------------------------------------------------------------
// Finnish grocery-store aisle ordering
// Maps a case-insensitive substring of a product-group name to an aisle index
// (sort key) and a human-readable Finnish label used as the section header.
// Unknown groups (and items without a group) fall into "Muut" at the bottom.
// ---------------------------------------------------------------------------
// Order matters: aisleFor() returns on the first substring hit, so narrow keys
// must precede broader ones, and aisles with shared stems (e.g. `muna` in 3 vs
// `kana` in 4 — "Kananmunat" must land in dairy) are ordered top-down by aisle.
export const FI_AISLE_ORDER = [
  // 1 — Hedelmät & vihannekset
  ['hedelm',     1,  'Hedelmät & vihannekset'],
  ['vihanne',    1,  'Hedelmät & vihannekset'],
  // oat and soy drinks stand with the milk, so before 'kasvi'
  ['kasvisjuom', 3,  'Maitotuotteet'],
  ['kasvijuom',  3,  'Maitotuotteet'],
  ['kasvi',      1,  'Hedelmät & vihannekset'],
  ['juures',     1,  'Hedelmät & vihannekset'],
  ['peruna',     1,  'Hedelmät & vihannekset'],
  ['salaat',     1,  'Hedelmät & vihannekset'],
  ['marja',      1,  'Hedelmät & vihannekset'],
  ['sieni',      1,  'Hedelmät & vihannekset'],
  ['yrt',        1,  'Hedelmät & vihannekset'],
  // 2 — Leipä & leivonnaiset
  ['leip',       2,  'Leipä & leivonnaiset'],
  ['leivonn',    2,  'Leipä & leivonnaiset'],
  ['sämpyl',     2,  'Leipä & leivonnaiset'],
  ['sampyl',     2,  'Leipä & leivonnaiset'],
  ['pulla',      2,  'Leipä & leivonnaiset'],
  ['keksi',      2,  'Leipä & leivonnaiset'],
  // 3 — Maitotuotteet (muna must come before kana in aisle 4)
  ['maito',      3,  'Maitotuotteet'],
  ['juusto',     3,  'Maitotuotteet'],
  ['jogurt',     3,  'Maitotuotteet'],
  ['rahka',      3,  'Maitotuotteet'],
  ['viili',      3,  'Maitotuotteet'],
  ['kerma',      3,  'Maitotuotteet'],
  ['margar',     3,  'Maitotuotteet'],
  ['levite',     3,  'Maitotuotteet'],
  [' voi ',      3,  'Maitotuotteet'],
  ['muna',       3,  'Maitotuotteet'],
  ['jälkiruo',   3,  'Maitotuotteet'],
  ['jalkiruo',   3,  'Maitotuotteet'],
  // 4 — Liha & kala
  ['liha',       4,  'Liha & kala'],
  ['kala',       4,  'Liha & kala'],
  ['kana',       4,  'Liha & kala'],
  ['broiler',    4,  'Liha & kala'],
  ['kalkku',     4,  'Liha & kala'],
  ['makkar',     4,  'Liha & kala'],
  ['nakki',      4,  'Liha & kala'],
  ['leikkele',   4,  'Liha & kala'],
  ['jauheli',    4,  'Liha & kala'],
  ['äyriäi',     4,  'Liha & kala'],
  ['ayriai',     4,  'Liha & kala'],
  // 5 — Eineet (valmiit ateriat / ready meals)
  ['einek',      5,  'Eineet'],
  ['eines',      5,  'Eineet'],
  ['eine',       5,  'Eineet'],
  ['valmis',     5,  'Eineet'],
  ['pizz',       5,  'Eineet'],
  ['lasagne',    5,  'Eineet'],
  ['keitto',     5,  'Eineet'],
  // 6 — Pakaste (jäätelö belongs here in Finnish stores)
  ['pakast',     6,  'Pakaste'],
  ['jäätel',     6,  'Pakaste'],
  ['jaatel',     6,  'Pakaste'],
  // 7 — Kuivamuonat
  ['kuiva',      7,  'Kuivamuonat'],
  ['mauste',     7,  'Kuivamuonat'],
  ['säilyk',     7,  'Kuivamuonat'],
  ['sailyk',     7,  'Kuivamuonat'],
  ['pasta',      7,  'Kuivamuonat'],
  ['riisi',      7,  'Kuivamuonat'],
  ['jauho',      7,  'Kuivamuonat'],
  ['sokeri',     7,  'Kuivamuonat'],
  ['suola',      7,  'Kuivamuonat'],
  ['murot',      7,  'Kuivamuonat'],
  ['mysli',      7,  'Kuivamuonat'],
  ['hiutal',     7,  'Kuivamuonat'],
  ['kastike',    7,  'Kuivamuonat'],
  ['liemi',      7,  'Kuivamuonat'],
  ['öljy',       7,  'Kuivamuonat'],
  ['oljy',       7,  'Kuivamuonat'],
  ['etikk',      7,  'Kuivamuonat'],
  ['höyste',     7,  'Kuivamuonat'],
  ['hoyste',     7,  'Kuivamuonat'],
  ['pavut',      7,  'Kuivamuonat'],
  ['linss',      7,  'Kuivamuonat'],
  ['leivonta',   7,  'Kuivamuonat'],
  // 8 — Makeiset & naposteltavat
  ['makeis',     8,  'Makeiset & naposteltavat'],
  ['snack',      8,  'Makeiset & naposteltavat'],
  ['naposteltav',8,  'Makeiset & naposteltavat'],
  ['suklaa',     8,  'Makeiset & naposteltavat'],
  ['karkki',     8,  'Makeiset & naposteltavat'],
  ['lakri',      8,  'Makeiset & naposteltavat'],
  ['sipsi',      8,  'Makeiset & naposteltavat'],
  ['pähkin',     8,  'Makeiset & naposteltavat'],
  ['pahkin',     8,  'Makeiset & naposteltavat'],
  ['purkka',     8,  'Makeiset & naposteltavat'],
  // 9 — Juomat
  ['juoma',      9,  'Juomat'],
  ['kahvi',      9,  'Juomat'],
  [' tee ',      9,  'Juomat'],
  [' teet ',     9,  'Juomat'],
  ['jäätee',     9,  'Juomat'],
  ['mehu',       9,  'Juomat'],
  ['virvoit',    9,  'Juomat'],
  ['limonad',    9,  'Juomat'],
  ['kivenn',     9,  'Juomat'],
  // 10 — Alkoholi
  ['olu',        10, 'Alkoholi'],
  ['viini',      10, 'Alkoholi'],
  ['alkoho',     10, 'Alkoholi'],
  ['lonkero',    10, 'Alkoholi'],
  ['siideri',    10, 'Alkoholi'],
  ['viski',      10, 'Alkoholi'],
  ['vodka',      10, 'Alkoholi'],
  // 11 — Pesuaineet & kodinhoito  (use 'kodinh', not 'koti', to avoid 'kotimain*')
  ['pesu',       11, 'Pesuaineet & kodinhoito'],
  ['siivous',    11, 'Pesuaineet & kodinhoito'],
  ['puhdist',    11, 'Pesuaineet & kodinhoito'],
  ['pyyk',       11, 'Pesuaineet & kodinhoito'],
  ['astian',     11, 'Pesuaineet & kodinhoito'],
  ['kodinh',     11, 'Pesuaineet & kodinhoito'],
  ['kodin tarv', 11, 'Pesuaineet & kodinhoito'],
  // 13 — Vauva & lemmikki  (listed BEFORE aisle 12 so 'vauva'/'lasten' wins
  // over 'vaippa'/'pyyhe' for products like "Vauvanvaipat", "Lastenpyyhkeet")
  ['vauva',      13, 'Vauva & lemmikki'],
  ['lemmik',     13, 'Vauva & lemmikki'],
  ['lasten',     13, 'Vauva & lemmikki'],
  ['lapsi',      13, 'Vauva & lemmikki'],
  ['koira',      13, 'Vauva & lemmikki'],
  ['kissa',      13, 'Vauva & lemmikki'],
  ['eläin',      13, 'Vauva & lemmikki'],
  ['elain',      13, 'Vauva & lemmikki'],
  // 12 — Hygienia & kosmetiikka
  ['hygien',     12, 'Hygienia & kosmetiikka'],
  ['kosmetiik',  12, 'Hygienia & kosmetiikka'],
  ['sham',       12, 'Hygienia & kosmetiikka'],
  ['saippua',    12, 'Hygienia & kosmetiikka'],
  ['hammas',     12, 'Hygienia & kosmetiikka'],
  ['terveys',    12, 'Hygienia & kosmetiikka'],
  ['vitamii',    12, 'Hygienia & kosmetiikka'],
  ['lääke',      12, 'Hygienia & kosmetiikka'],
  ['laake',      12, 'Hygienia & kosmetiikka'],
  ['paperi',     12, 'Hygienia & kosmetiikka'],
  ['pyyhe',      12, 'Hygienia & kosmetiikka'],
  ['vaippa',     12, 'Hygienia & kosmetiikka'],
  ['nenäliin',   12, 'Hygienia & kosmetiikka'],
  ['nenaliin',   12, 'Hygienia & kosmetiikka'],
  ['ravintolis', 12, 'Hygienia & kosmetiikka'],
];
export const OTHER_AISLE = { idx: 99, label: 'Muut' };

export function aisleFor(groupName) {
  if (!groupName) return OTHER_AISLE;
  // Padded, so a key such as ' voi ' or ' tee ' matches a whole word only:
  // "Vaatteet" and "Tupakkatuotteet" are not tea.
  const n = ` ${groupName.toLowerCase()} `;
  for (const [key, idx, label] of FI_AISLE_ORDER) {
    if (n.includes(key)) return { idx, label };
  }
  if (import.meta.env?.DEV) {
    console.debug('[shopping] unmapped product group → Muut:', groupName);
  }
  return OTHER_AISLE;
}
