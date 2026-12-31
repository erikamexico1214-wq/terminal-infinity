// Two families for the whole game: Inter (wayfinding, UI) and B612 Mono (boards, boarding pass, HUD),
// both SIL OFL. Each weight ships as a Latin file plus a tiny symbol file (∞ √ → …) behind a unicode-range.
const FILES = [
  ['Inter', '500', 'inter-500'], ['Inter', '700', 'inter-700'],
  ['B612 Mono', '400', 'b612mono-400'], ['B612 Mono', '700', 'b612mono-700'],
];
const SYMBOLS = 'U+BC-BE,U+3C0,U+2122,U+2190-2199,U+2205,U+2212,U+221A,U+221E,U+2248,U+2260,U+2588-2593,U+25C6-25C7';
/** Load every face; resolves when canvas text can use them. */
export async function loadFonts(getAsset) {
  if (typeof FontFace === 'undefined') return;
  await Promise.all(FILES.flatMap(([family, weight, file]) => [['', undefined], ['x', SYMBOLS]].map(async ([suffix, unicodeRange]) => {
    try {
      const face = new FontFace(family, await getAsset(`fonts/${file}${suffix}.woff2`), { weight, ...(unicodeRange && { unicodeRange }) });
      document.fonts.add(await face.load());
    } catch (e) { console.warn('font unavailable, falling back:', family, weight, e.message); }
  })));
}
export const SANS = "Inter, 'Helvetica Neue', Arial, sans-serif";
export const MONO = "'B612 Mono', 'DejaVu Sans Mono', Menlo, Consolas, monospace";
