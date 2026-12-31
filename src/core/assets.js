// Where files come from. The page can bring them along (single-file build: window.__ASSETS, base64) or they lie next to it.
const inline = globalThis.__ASSETS;

function decode(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text).buffer;
  const s = atob(text), n = s.length, out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = s.charCodeAt(i); return out.buffer;
}

/** getAsset(path relative to assets/) → Promise<ArrayBuffer>. Every file is asked for once; two more tries on a bad connection. */
export function createAssets(base = 'assets/') {
  const total = globalThis.__ASSET_BYTES || 0, state = { loaded: 0, total }, open = new Map();
  const fetchOne = async path => {
    if (inline) { const t = inline[path]; if (t === undefined) throw new Error('missing ' + path); inline[path] = undefined; await 0; const b = decode(t); state.loaded += b.byteLength; return b; }
    const url = base + (globalThis.__ASSET_NAMES?.[path] || path);
    for (let i = 0; ; i++) try { const r = await fetch(url); if (!r.ok) throw Object.assign(new Error(r.status + ' ' + path), { final: r.status === 404 }); const b = await r.arrayBuffer(); state.loaded += b.byteLength; return b; } catch (e) { if (e.final || i >= 2) throw e; await new Promise(ok => setTimeout(ok, 500 * 2 ** i)); }
  };
  const get = path => { let p = open.get(path); if (!p) { p = fetchOne(path); open.set(path, p); p.then(() => open.delete(path), () => open.delete(path)); } return p; }; get.state = state; return get;
}
