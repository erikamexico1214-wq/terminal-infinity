// Turns the packed assets into GPU resources: texture arrays, the prop library, and one ModuleDef per terminal module.
//
// A ModuleDef is everything needed to show one 24 m cell: merged geometry for each lighting class, baked light, a pair
// of environment cubes captured inside it, its walkable area and its named anchors. Cells of the same type share it.
import * as THREE from 'three';
import { readTpak } from '../core/tpak.js';
import { buildMaterialTable, createSurfaceMaterial } from '../render/surface.js';
import { createGlassMaterial } from '../render/glass.js';
import { EnvCapture } from '../render/env.js';
import { Refiner } from '../render/refine.js';
import { LAYER } from '../render/pipeline.js';
import { contactMaterial } from './dynamic.js';
import { INFO, withExtras } from './extras.js';

// ------------------------------------------------------------------ images
const MIME = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
export async function decodeImage(getAsset, path) {
  const blob = new Blob([await getAsset(path)], { type: MIME[path.split('.').pop()] });
  try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); } catch { /* older Safari knows no options */ }
  return createImageBitmap(blob);
}
/** 2D texture stored top row first (shaders sample with v negated, so no browser-dependent flipping is involved). */
export function imageTexture(bitmap, { srgb = false, mips = false, repeat = false, aniso = 1 } = {}) {
  const t = new THREE.Texture(bitmap); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = mips; t.anisotropy = aniso;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t;
}
/** All images must share one size; `fit` rescales them first (lower quality tiers halve everything). */
async function textureArray(renderer, bitmaps, size, srgb, aniso) {
  const gl = renderer.getContext(), n = bitmaps.length, t = new THREE.DataArrayTexture(null, size, size, n);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t);
  renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  for (let i = 0; i < n; i++) {
    let b = bitmaps[i]; if (!b) continue;
    if (b.width !== size || b.height !== size) b = await createImageBitmap(b, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, b);
  }
  gl.generateMipmap(gl.TEXTURE_2D_ARRAY); renderer.state.unbindTexture(); return t;
}
/** Neutral stand-in so that a missing file shows as plain material instead of breaking the scene. */
const PLAIN = { terrazzo: ['#bdb9ae', 48], terrazzo_dark: ['#3b3a38', 44], carpet_gate: ['#3c4954', 240], carpet_lounge: ['#4a2f2c', 240], acoustic: ['#dcd9cd', 235], steel: ['#e4e4e4', 82], wood: ['#8a6a48', 100], stone: ['#8d8d8a', 60], plaster: ['#e8e8e8', 200], leather: ['#ddd', 120], fabric: ['#ddd', 225], velvet: ['#ddd', 220], rubber: ['#ddd', 170], paint: ['#e6e6e6', 100], plastic: ['#e6e6e6', 105], asphalt: ['#333', 220], concrete: ['#999', 215], ceramic: ['#e8e8e8', 40] };
function flatBitmap(size, css) { const c = new OffscreenCanvas(size, size), g = c.getContext('2d'); g.fillStyle = css; g.fillRect(0, 0, size, size); return c.transferToImageBitmap(); }

// ------------------------------------------------------------------ growing vertex buffers
class Builder {
  constructor() { this.parts = []; this.verts = 0; this.tris = 0; }
  /** src: {p,n,t,m,a,i} plain arrays in metres; mat: optional 4x3 placement [cos,sin,x,y,z,scale] */
  add(src, place = null) { this.parts.push([src, place]); this.verts += src.count; this.tris += src.i.length / 3; }
  build(light) {
    const N = this.verts, P = new Float32Array(N * 3), Q = new Int8Array(N * 4), T = new Float32Array(N * 2), M = new Uint8Array(N * 4), A = new Float32Array(N), I = N > 65535 ? new Uint32Array(this.tris * 3) : new Uint16Array(this.tris * 3);
    let v = 0, k = 0;
    for (const [s, pl] of this.parts) {
      const c = pl ? pl[0] : 1, d = pl ? pl[1] : 0, x = pl ? pl[2] : 0, y = pl ? pl[3] : 0, z = pl ? pl[4] : 0, q = pl ? pl[5] : 1;
      for (let i = 0; i < s.count; i++) {
        const a = s.p[i * 3] * q, b = s.p[i * 3 + 1] * q, e = s.p[i * 3 + 2] * q, o = v + i;
        P[o * 3] = a * c + e * d + x; P[o * 3 + 1] = b + y; P[o * 3 + 2] = -a * d + e * c + z;
        const na = s.n[i * 3], nb = s.n[i * 3 + 1], ne = s.n[i * 3 + 2]; Q[o * 4] = Math.round(na * c + ne * d); Q[o * 4 + 1] = nb; Q[o * 4 + 2] = Math.round(-na * d + ne * c);
        T[o * 2] = s.t[i * 2]; T[o * 2 + 1] = s.t[i * 2 + 1]; M[o * 4] = s.m[i]; A[o] = s.a ? s.a[i] / 255 : 1;
      }
      for (let i = 0; i < s.i.length; i++) I[k++] = s.i[i] + v; v += s.count;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Q, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('mat', new THREE.BufferAttribute(M, 4)); g.setIndex(new THREE.BufferAttribute(I, 1));
    if (light) { const L = light(P, Q, A, N); g.setAttribute('vl0', new THREE.BufferAttribute(L[0], 4, true)); g.setAttribute('vl1', new THREE.BufferAttribute(L[1], 4, true)); g.setAttribute('vl2', new THREE.BufferAttribute(L[2], 4, true)); }
    else { const a = new Uint8Array(N * 4); for (let i = 0; i < N; i++) a[i * 4] = A[i] * 255; g.setAttribute('ao', new THREE.BufferAttribute(a, 4, true)); }
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
/** Expand a packed mesh (int16 + scales) into metres. `x` is the prefix in the pack, e.g. "detail." or "seat4.l". */
export function unpackMesh(arrays, x, meta) {
  const p = arrays[x + 'p'], t = arrays[x + 't'], s = meta.s / 32767, u = meta.u / 32767, n = p.n;
  const P = new Float32Array(n * 3), T = new Float32Array(n * 2); for (let i = 0; i < n * 3; i++) P[i] = p.data[i] * s; for (let i = 0; i < n * 2; i++) T[i] = t.data[i] * u;
  return { count: n, p: P, n: arrays[x + 'n'].data, t: T, m: arrays[x + 'm'].data, a: arrays[x + 'a']?.data, i: arrays[x + 'i'].data };
}

// ------------------------------------------------------------------ probe grid: light at any point of a module
export class ProbeGrid {
  constructor(meta, data) {
    Object.assign(this, meta); this.data = data; this.ny = this.ys.length;
    // decode table: cube-root byte → linear, per channel group
    this.lut = new Float32Array(256); for (let i = 0; i < 256; i++) this.lut[i] = (i / 255) ** 3;
  }
  /** Fill w[8]/idx[8] with the trilinear footprint of a point in module space. */
  locate(x, y, z, w, idx) {
    const { nx, nz, ny, ys, hx, hz } = this; let fx = (x + hx) / (2 * hx) * (nx - 1), fz = (z + hz) / (2 * hz) * (nz - 1); fx = Math.min(Math.max(fx, 0), nx - 1.0001); fz = Math.min(Math.max(fz, 0), nz - 1.0001);
    let j = 0; while (j < ny - 2 && y > ys[j + 1]) j++; const fy = Math.min(Math.max((y - ys[j]) / (ys[j + 1] - ys[j]), 0), 1), ix = fx | 0, iz = fz | 0; fx -= ix; fz -= iz;
    for (let k = 0; k < 8; k++) { const a = k & 1, b = k >> 1 & 1, c = k >> 2; idx[k] = ((j + b) * nz + iz + c) * nx + ix + a; w[k] = (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (c ? fz : 1 - fz); }
  }
  /** Per-vertex light for baked details and props → three normalised RGBA8 attributes (cube-root encoded, so darks keep their steps). */
  shade(P, Q, A, N) {
    const L0 = new Uint8Array(N * 4), L1 = new Uint8Array(N * 4), L2 = new Uint8Array(N * 4), w = new Float32Array(8), id = new Int32Array(8), s = new Float32Array(11), D = this.data, lut = this.lut;
    for (let i = 0; i < N; i++) {
      const nx = Q[i * 4] / 127, ny = Q[i * 4 + 1] / 127, nz = Q[i * 4 + 2] / 127; this.locate(P[i * 3] + nx * .12, P[i * 3 + 1] + ny * .12, P[i * 3 + 2] + nz * .12, w, id); s.fill(0);
      const l = 1 / (nx * nx + ny * ny + nz * nz || 1), ax = [nx < 0 ? 1 : 0, nx * nx * l], ay = [ny < 0 ? 3 : 2, ny * ny * l], az = [nz < 0 ? 5 : 4, nz * nz * l];
      for (let k = 0; k < 8; k++) if (w[k] > 0) for (const [d, wd] of [ax, ay, az]) { const f = w[k] * wd; if (f < 1e-4) continue; const o = (id[k] * 6 + d) * 12; for (let c = 0; c < 11; c++) s[c] += f * lut[D[o + c]]; }
      const e = c => Math.min(255, Math.cbrt(s[c]) * 255 + .5) | 0, o = i * 4;
      L0[o] = e(0); L0[o + 1] = e(1); L0[o + 2] = e(2); L0[o + 3] = e(6); L1[o] = e(3); L1[o + 1] = e(4); L1[o + 2] = e(5); L1[o + 3] = e(7); L2[o] = e(8); L2[o + 1] = e(9); L2[o + 2] = e(10); L2[o + 3] = A[i] * 255;
    }
    return [L0, L1, L2];
  }
}

// ------------------------------------------------------------------ the library
export class Library {
  constructor({ getAsset, renderer, shared, texScale = 1 }) { Object.assign(this, { getAsset, renderer, shared, texScale }); this.modules = new Map(); this.props = {}; this.libs = {}; this.env = new EnvCapture(renderer, shared); this.refiner = renderer?.isWebGLRenderer ? new Refiner(renderer) : null; this.w8 = new Float32Array(8); this.i8 = new Int32Array(8); }

  /** Materials, texture arrays and props. progress(0..1) */
  async load(progress = () => {}) {
    const json = this.materials = JSON.parse(new TextDecoder().decode(await this.getAsset('materials.json'))), s = this.shared, an = Math.min(8, this.renderer.capabilities.getMaxAnisotropy()); this.matId = Object.fromEntries(Object.entries(json.materials).map(([k, m]) => [k, m.id])); this.glows = new Set(Object.values(json.materials).filter(m => m.emit).map(m => m.id));
    s.tMat.value = buildMaterialTable(json); let done = 0; const total = (json.texL.length + json.texS.length) * 2 + 2, tick = x => { progress(++done / total); return x; };
    const get = (n, k, flat) => decodeImage(this.getAsset, `tex/${n}_${k}.webp`).catch(e => { console.warn('texture missing:', n, k, e.message); const p = PLAIN[n]; return flatBitmap(64, p ? (k === 'a' ? p[0] : `rgb(128,128,${p[1]})`) : flat); }).then(tick);
    const set = async (names, k, flat) => Promise.all(names.map(n => get(n, k, flat)));
    const [la, ln, sa, sn, wear, props] = await Promise.all([set(json.texL, 'a', '#bbb'), set(json.texL, 'n', 'rgb(128,128,150)'), set(json.texS, 'a', '#ddd'), set(json.texS, 'n', 'rgb(128,128,140)'), decodeImage(this.getAsset, 'tex/wear.webp').catch(() => flatBitmap(64, 'rgb(20,10,20)')).then(tick), this.loadProps('props').catch(e => console.warn('no prop library', e.message)).then(tick)]);
    const L = 1024 * this.texScale, S = 512 * this.texScale; s.tLA.value = await textureArray(this.renderer, la, L, true, an); s.tLN.value = await textureArray(this.renderer, ln, L, false, an); s.tSA.value = await textureArray(this.renderer, sa, S, true, an); s.tSN.value = await textureArray(this.renderer, sn, S, false, Math.min(4, an));
    s.tWear.value = imageTexture(wear, { mips: true, repeat: true, aniso: 4 }); [...la, ...ln, ...sa, ...sn].forEach(b => b.close?.());
  }
  async loadProps(lib) {
    if (this.libs[lib]) return this.libs[lib]; const pack = this.libs[lib] = await readTpak(await this.getAsset(lib + '.tpk'));
    for (const [name, meta] of Object.entries(pack.meta.props)) this.props[name] = { name, meta, pack, near: null, far: null };
    return pack;
  }
  /** Raw mesh data of a prop in metres; lod 1 = reduced version when there is one. */
  prop(name, lod = 0) {
    const p = this.props[name]; if (!p) return null; if (lod && !p.meta.lod) lod = 0;
    return lod ? p.far ??= unpackMesh(p.pack.arrays, name + '.l', p.meta.lod) : p.near ??= unpackMesh(p.pack.arrays, name + '.', p.meta);
  }
  /** Stand-alone geometry of a prop for objects that move (lit by ambient cube). */
  propGeometry(name, lod = 0) { const m = this.prop(name, lod); if (!m) throw new Error('unknown prop ' + name); const b = new Builder(); b.add(m); return b.build(null); }

  async loadModule(name) {
    if (this.modules.has(name)) return this.modules.get(name);
    const [pack, A, B, M] = await Promise.all([this.getAsset(`mod/${name}.tpk`).then(readTpak), decodeImage(this.getAsset, `mod/${name}_a.webp`), decodeImage(this.getAsset, `mod/${name}_b.webp`), decodeImage(this.getAsset, `mod/${name}_m.jpg`)]);
    const def = new ModuleDef(this, name, pack, [A, B, M]); this.modules.set(name, def); return def;
  }
  /** Environment uniforms of whichever module is loaded: a safe default until an object knows its room. */
  anyEnv() { return this.modules.values().next().value.envU; }
  dispose() { for (const m of this.modules.values()) m.dispose(); }
}

/** Group 0 is always there; each cell of the building switches the others on or off for itself: 1 to 6 by chance, the last one is its information point. */
export const GROUPS = INFO + 1;
/** What may or may not stand in a hall is not part of its walk field. It is felt as rotated boxes instead:
 *  [group, x, z, cos, sin, x0, x1, z0, z1, bottom, top]. Things that do not reach the shins do not count. */
export function footprints(meta, props) {
  const out = []; for (const [pi, x, y, z, r, q, grp] of meta.place) {
    const m = grp > 0 && props[meta.props[pi]]?.meta; if (!m || m.solid === false || y + m.hi[1] * q < .2) continue;
    out.push([grp, x, z, Math.cos(r), Math.sin(r), m.lo[0] * q, m.hi[0] * q, m.lo[2] * q, m.hi[2] * q, y + m.lo[1] * q, y + m.hi[1] * q]);
  }
  return out;
}

export class ModuleDef {
  constructor(lib, name, { meta, arrays }, bitmaps) {
    meta = withExtras(name, meta); this.lib = lib; this.name = name; this.meta = meta; this.anchors = meta.anchors; this.extra = meta.extra || {}; this.walk = { ...meta.walk, data: arrays.walk.data }; this.lights = meta.lights;
    const g = this.probes = new ProbeGrid(meta.probes, arrays.probes.data), sh = lib.shared, v = x => ({ value: x }), [own, acc, left, right, flick, special, flash] = meta.probes.range, lm = meta.lm;
    // ---- shell: light-mapped; floor triangles come first in the index and get their own draw with the mirror shader
    const s = unpackMesh(arrays, 'shell.', meta.shell), sg = new THREE.BufferGeometry(), nrm = new Int8Array(s.count * 4), uv1 = new Uint16Array(arrays['shell.l'].data); for (let i = 0; i < s.count; i++) { nrm[i * 4] = s.n[i * 3]; nrm[i * 4 + 1] = s.n[i * 3 + 1]; nrm[i * 4 + 2] = s.n[i * 3 + 2]; uv1[i * 2 + 1] = 65535 - uv1[i * 2 + 1]; }
    const m4 = new Uint8Array(s.count * 4); for (let i = 0; i < s.count; i++) m4[i * 4] = s.m[i];
    sg.setAttribute('position', new THREE.BufferAttribute(s.p, 3)); sg.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true)); sg.setAttribute('uv', new THREE.BufferAttribute(s.t, 2)); sg.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2, true)); sg.setAttribute('mat', new THREE.BufferAttribute(m4, 4));
    const cut = (a, b) => { const q = new THREE.BufferGeometry(); for (const k in sg.attributes) q.setAttribute(k, sg.attributes[k]); q.setIndex(new THREE.BufferAttribute(s.i.slice(a, b), 1)); q.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), Math.hypot(meta.half[0], meta.half[1], 4)); return q; };
    const F = meta.shell.floor; this.geoFloor = F ? cut(0, F) : null; this.geoShell = cut(F, s.i.length);
    // ---- details and props: merged per dressing group, near and far version
    const D = unpackMesh(arrays, 'detail.', meta.detail), groups = Array.from({ length: GROUPS }, () => [new Builder(), new Builder()]); groups[0][0].add(D); groups[0][1].add(D);
    for (const [pi, x, y, z, r, q, grp] of meta.place) for (const lod of [0, 1]) { const p = lib.prop(meta.props[pi], lod); if (!p) { lib.missing ??= new Set(); lib.missing.add(meta.props[pi]); continue; } groups[grp][lod].add(p, [Math.cos(r), Math.sin(r), x, y, z, q]); }
    this.litter = footprints(meta, lib.props);
    this.geoProps = groups.map(gs => gs[0].tris ? gs.map(b => b.build((P, Q, A, N) => g.shade(P, Q, A, N))) : null);
    // from a distance a polished floor only shows architecture and lamps, so the mirror gets just those triangles of the same buffers
    const all = this.geoProps[0]?.[1]; if (all) { const I = all.index.array, M = all.attributes.mat.array, keep = []; for (let i = 0; i < I.length; i += 3) if (lib.glows.has(M[I[i] * 4])) keep.push(I[i], I[i + 1], I[i + 2]); const q = this.geoLamps = new THREE.BufferGeometry(); for (const k in all.attributes) q.setAttribute(k, all.attributes[k]); q.setIndex(new THREE.BufferAttribute(new I.constructor(keep), 1)); q.boundingSphere = all.boundingSphere; }
    this.tris = { shell: s.i.length / 3, near: groups.reduce((a, b) => a + b[0].tris, 0), far: groups.reduce((a, b) => a + b[1].tris, 0) };
    // ---- glass panes
    if (arrays['glass.p']) { const q = this.geoGlass = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(arrays['glass.p'].data, 3)); const n = arrays['glass.n'], a = new Int8Array(n.n * 4); for (let i = 0; i < n.n; i++) for (let c = 0; c < 3; c++) a[i * 4 + c] = n.data[i * 3 + c]; q.setAttribute('normal', new THREE.BufferAttribute(a, 4, true)); q.setAttribute('uv', new THREE.BufferAttribute(arrays['glass.t'].data, 2)); q.setIndex(new THREE.BufferAttribute(arrays['glass.i'].data, 1)); q.computeBoundingSphere(); }
    // ---- materials
    const [bA, bB, bM] = bitmaps, [tA, tB, tM] = this.maps = [bA, bB, bM].map(b => lib.refiner ? lib.refiner.run(imageTexture(b)) : imageTexture(b)); const hx = meta.half[0], hz = meta.half[1], through = this.extra.closed ? 0 : 18;
    this.envU = { tEnvOwn: v(null), tEnvAcc: v(null), uBoxMin: v(new THREE.Vector3(-hx - through, 0, -hz)), uBoxMax: v(new THREE.Vector3(hx + through, meta.height, hz)), uEnvPos: v(new THREE.Vector3(...(this.extra.env_pos || [0, 1.7, 0]))), uEnvMips: v(EnvCapture.MIPS - 1) };
    this.lmU = { tLmA: v(tA), tLmB: v(tB), tLmM: v(tM), uLmRange: v(new THREE.Vector4(lm.own, lm.accent, lm.left, lm.right)), uLmRange2: v(new THREE.Vector4(lm.flick, lm.special, lm.flash, 0)) }; this.vlU = { uRangeV0: v(new THREE.Vector4(own, acc, left, right)), uRangeV1: v(new THREE.Vector4(flick, special, flash, 0)) }; const one = { uUvScale: v(1) };
    const mk = (d, u) => createSurfaceMaterial(d, sh, { ...one, ...u });
    this.matGlass = createGlassMaterial(sh, this.envU, this.extra.glass || {});
    // thirty years of trolleys on every floor, but not at home
    this.matFloor = mk({ LIGHTMAP: 1, FLOOR: 1 }, { ...this.lmU, ...this.envU, uWorn: v(name === 'home' ? .12 : 1) }); this.matShell = mk({ LIGHTMAP: 1 }, { ...this.lmU, ...this.envU }); this.matProps = mk({ VLIGHT: 1 }, { ...this.vlU, ...this.envU }); this.matShellM = mk({ LIGHTMAP: 1, MIRROR: 1 }, this.lmU); this.matPropsM = mk({ VLIGHT: 1, MIRROR: 1 }, this.vlU);
  }
  /** Photograph the module from its middle, with copies of itself on both sides so that corridors do not end in a void. */
  /** The floodlights of the apron, which exist for reflections only: rectangles [centre, half axis u, half axis v, radiance] of the bake. */
  panels(cells) {
    const P = this.meta.panels; if (!P?.length) return null; const pos = [], col = [], idx = [];
    for (const k of cells) for (const p of P) { const o = pos.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { for (let j = 0; j < 3; j++) { pos.push(p[j] + a * p[3 + j] + b * p[6 + j] + (j ? 0 : k * 2 * this.meta.half[0])); } col.push(p[9], p[10], p[11]); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(col), 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: 'in vec3 glow; out vec3 vG; void main() { vG = glow; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', fragmentShader: 'precision highp float; in vec3 vG; layout(location = 0) out vec4 o; void main() { o = vec4(vG, 1.); }' }));
    m.frustumCulled = false; m.layers.set(LAYER.MIRROR); return m;
  }
  captureEnv() {
    const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = false; const n = this.extra.closed ? [0] : [-1, 0, 1];
    for (const k of n) { const i = this.createInstance(); i.root.position.x = k * 2 * this.meta.half[0]; i.root.updateMatrix(); i.root.updateMatrixWorld(true); scene.add(i.root); }
    const glow = this.panels(n); if (glow) scene.add(glow); this.env = this.lib.env.capture(scene, this.envU.uEnvPos.value, LAYER.MIRROR, glow); if (glow) { glow.geometry.dispose(); glow.material.dispose(); } this.envU.tEnvOwn.value = this.env[0].texture; this.envU.tEnvAcc.value = this.env[1].texture; return this;
  }
  /** A new set of meshes for one cell. */
  createInstance() {
    const root = new THREE.Group(), add = (geo, mat, layer, order = 0) => { const m = new THREE.Mesh(geo, mat); m.layers.set(layer); m.matrixAutoUpdate = false; m.renderOrder = order; root.add(m); return m; }; root.matrixAutoUpdate = false;
    const inst = { def: this, root, near: [], far: [], mirror: [], contact: [] };
    if (this.geoFloor) add(this.geoFloor, this.matFloor, LAYER.WORLD, 2);
    add(this.geoShell, this.matShell, LAYER.WORLD, 1); add(this.geoShell, this.matShellM, LAYER.MIRROR, 1);
    this.geoProps.forEach((g, k) => { if (!g) return; inst.near[k] = add(g[0], this.matProps, LAYER.WORLD); inst.far[k] = add(g[1], this.matProps, LAYER.WORLD); inst.mirror[k] = add(g[1], this.matPropsM, LAYER.MIRROR); if (k) inst.contact[k] = add(g[1], contactMaterial, LAYER.CONTACT); });        // only what is always there has its shadow in the bake
    if (this.geoLamps) { inst.lamps = add(this.geoLamps, this.matPropsM, LAYER.MIRROR); inst.lamps.visible = false; }
    if (this.geoGlass) inst.glass = add(this.geoGlass, this.matGlass, LAYER.GLASS);
    return inst;
  }
  dispose() { this.maps.forEach(t => t.dispose()); for (const g of [this.geoFloor, this.geoShell, this.geoGlass, this.geoLamps, ...this.geoProps.flat()]) g?.dispose(); for (const m of [this.matFloor, this.matShell, this.matProps, this.matShellM, this.matPropsM, this.matGlass]) m.dispose(); this.env?.forEach(t => t.dispose()); }
}
