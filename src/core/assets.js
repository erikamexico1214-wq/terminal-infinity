// Where files come from. In development they lie next to the page. The hosted build keeps geometry in a few JSON files (path →
// base64, see tools/build.mjs), and the single-file build brings everything along inside the page.
const inline = globalThis.__ASSETS, packed = globalThis.__PACKS || {};

function decode(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text).buffer;
  const s = atob(text), n = s.length, out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = s.charCodeAt(i); return out.buffer;
}
async function load(url) {                                            // two more tries on a bad connection; a missing file is final
  for (let i = 0; ; i++) try { const r = await fetch(url); if (!r.ok) throw Object.assign(new Error(`${r.status} ${url}`), { final: r.status === 404 }); return await r.arrayBuffer(); } catch (e) { if (e.final || i >= 2) throw e; await new Promise(ok => setTimeout(ok, 500 * 2 ** i)); }
}

/** @returns getAsset(path relative to assets/) → Promise<ArrayBuffer>. Asking twice at the same time loads once. */
export function createAssets(base = 'assets/') {
  const open = new Map(), packs = new Map();
  const pack = url => { let p = packs.get(url); if (!p) { p = load(url).then(b => new Map(JSON.parse(new TextDecoder().decode(b)).map(r => [r.path, r.data]))); packs.set(url, p); p.catch(() => packs.delete(url)); } return p; };
  const one = async path => {
    if (inline) { const t = inline[path]; if (t === undefined) throw new Error('missing ' + path); return decode(t); }
    if (packed[path]) { const m = await pack(packed[path]), t = m.get(path); if (t === undefined) throw new Error('missing ' + path); m.delete(path); return decode(t); }
    return load(base + path);
  };
  return path => { let p = open.get(path); if (!p) { p = one(path); open.set(path, p); const done = () => open.delete(path); p.then(done, done); } return p; };
}
