// THE TRAVELLERS. Twelve people (Microsoft Rocketbox, MIT), shared mocap, luggage.
//
//   const people = await loadHumans({ getAsset });
//   const p = people.create('captain', { seed: 7, accessories: ['suitcase'] });
//   scene.add(p.object); p.play('walk'); ... each frame: p.update(dt, camera)   (or people.update(dt, camera) for everyone)
//
// One draw call per person and pass, plus one for whatever they carry. Poses are computed on the CPU into a single float
// texture, so thirty people cost thirty small pieces of arithmetic and one texture upload.
import * as THREE from 'three';
import { readTpak } from '../core/tpak.js';
import { rng, hash } from '../core/rng.js';
import { NUM_POINT_LIGHTS } from '../render/lighting.glsl.js';
import { VERT, FRAG, CONTACT_VERT, CONTACT_FRAG, FLAT_FRAG } from './human_shader.js';
import { Pose, decodeClips, B, ROW, BONES, SLOTS, qrot } from './human_pose.js';
import { Gear, decodeGear, WARDROBE } from './human_gear.js';

export const CAST = ['captain', 'exec_m', 'exec_f', 'blazer_f', 'elder', 'hood', 'denim', 'jacket', 'sweater', 'cardigan', 'boots', 'linen'];
const LOD_AT = [6.5, 15];                                     // metres where the 2.6k and the 0.9k meshes take over (at ~54 degrees of view)
const RATE_AT = [10, 18, 32], RATE = [1, 2, 4, 8];             // beyond these distances the pose is refreshed every second, 4th, 8th frame
const WALKS = ['walk_stroll', 'walk_slow', 'walk'];

async function decodeImage(bytes, size) {
  const blob = new Blob([bytes], { type: 'image/webp' }), opt = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (size < 1024) Object.assign(opt, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' });
  try { return await createImageBitmap(blob, opt); } catch { /* older Safari does not know the options */ }
  const url = URL.createObjectURL(blob), img = new Image(); img.src = url; try { await img.decode(); } finally { URL.revokeObjectURL(url); } return img;
}
async function makeTexture(bytes, srgb, size, aniso) {
  const t = new THREE.Texture(await decodeImage(bytes, size)); t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
/** Shared vertex buffers + one index per level of detail. */
export function makeGeometries(arrays, levels, sphere) {
  const at = (name, norm) => { const a = arrays[name], b = new THREE.BufferAttribute(a.data, a.c, norm); return b; }, attr = { position: at('p', false), oct: at('n', true), uv: at('t', false), joint: at('j', false), weight: at('w', true), mask: at('m', true) };
  return Array.from({ length: levels }, (_, k) => { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(attr)) g.setAttribute(n, a); g.setIndex(new THREE.BufferAttribute(arrays[`i${k}`].data, 1)); g.boundingSphere = sphere; return g; });
}

export async function loadHumans({ getAsset, renderer = null, cast = CAST, uniforms = {}, layers = {}, capacity = 48, textureSize = 1024, dither = false, contact = 'height', onProgress = null }) {
  const clips = decodeClips(await readTpak(await getAsset('humans/clips.tpk'))), lib = new Library({ clips, renderer, uniforms, layers, capacity, textureSize, dither, contact, getAsset });
  await lib.loadGear(); let done = 0; onProgress?.(0);
  await Promise.all(cast.map(async id => { await lib.prepare(id); onProgress?.(++done / cast.length); })); return lib;
}

class Library {
  constructor(o) {
    Object.assign(this, o); this.layers = { main: 0, mirror: 1, contact: 2, ...o.layers }; this.models = new Map(); this.humans = new Set(); this.frame = 0;
    this.bones = new Float32Array(this.capacity * ROW); this.free = Array.from({ length: this.capacity }, (_, i) => this.capacity - 1 - i);
    const t = this.boneTex = new THREE.DataTexture(this.bones, ROW / 4, this.capacity, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    const V4 = () => new THREE.Vector4(), V3 = () => new THREE.Vector3(), own = k => this.uniforms[k];
    this.shared = { uBones: { value: t }, uFrame: own('uFrame') || { value: 0 }, uDither: { value: this.dither ? 1 : 0 } }; for (const k of ['uBeam', 'uBeamDir', 'uBeamCol']) if (own(k)) this.shared[k] = own(k); this.uPt = own('uPt') || null; this.uPtCol = own('uPtCol') || null; this.makePts = () => Array.from({ length: NUM_POINT_LIGHTS }, V4); this.makeCols = () => Array.from({ length: NUM_POINT_LIGHTS }, V3);
    this.aniso = this.renderer ? Math.min(4, this.renderer.capabilities.getMaxAnisotropy()) : 4; this.cast = []; this.accessories = [];
    this.clipList = Object.entries(this.clips.clips).map(([name, c]) => ({ name, kind: c.kind, m: { dur: c.m.dur, stride: c.m.stride }, f: { dur: c.f.dur, stride: c.f.stride } }));
    this._frustum = new THREE.Frustum(); this._pv = new THREE.Matrix4(); this._eye = new THREE.Vector3(); this._focal = 1;
  }
  async loadGear() { this.gear = await decodeGear(await readTpak(await this.getAsset('humans/accessories.tpk')), (b, s) => makeTexture(b, s, this.textureSize, this.aniso)); this.accessories = this.gear.names; }
  /** Load one member of the cast (called by loadHumans for the whole `cast` list). */
  async prepare(id) {
    if (this.models.has(id)) return this.models.get(id);
    const { meta, arrays } = await readTpak(await this.getAsset(`humans/${id}.tpk`)), [color, normal] = await Promise.all([makeTexture(arrays.color.data, true, this.textureSize, this.aniso), makeTexture(arrays.normal.data, false, this.textureSize, this.aniso)]);
    const sphere = new THREE.Sphere(new THREE.Vector3(0, .92, 0), 1.35), m = { id, meta, color, normal, geo: makeGeometries(arrays, 3, sphere) }; this.models.set(id, m); this.cast.push({ id, sex: meta.sex, height: meta.height, wears: WARDROBE[id] || [] }); return m;
  }
  create(id, opts = {}) { const m = this.models.get(id); if (!m) throw new Error(`humans: ${id} is not loaded`); if (!this.free.length) throw new Error(`humans: more than ${this.capacity} people; raise capacity`); const h = new Human(this, m, opts); this.humans.add(h); return h; }
  /** Advance everyone. Equivalent to calling update() on each of them. */
  update(dt, camera) { this.begin(camera); for (const h of this.humans) h.update(dt, camera, true); }
  begin(camera) { this.frame++; if (!this.uniforms.uFrame) this.shared.uFrame.value = this.frame; if (!camera) return; this._pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this._frustum.setFromProjectionMatrix(this._pv); this._eye.setFromMatrixPosition(camera.matrixWorld); this._focal = camera.projectionMatrix.elements[5] / 1.965; }
  dispose() { for (const h of [...this.humans]) h.dispose(); for (const m of this.models.values()) { m.color.dispose(); m.normal.dispose(); m.geo.forEach(g => g.dispose()); } this.models.clear(); this.gear?.dispose(); this.boneTex.dispose(); }
}

const _v = new THREE.Vector3(), _s = new THREE.Sphere(), _t = new Float32Array(3), READING = { head: .9, eyes: 1, torso: 0, speed: 1, reading: true };        // how people look at their own phone

class Human {
  constructor(lib, model, { seed = 1, accessories = WARDROBE[model.id] || [], scale = null, tint = null } = {}) {
    this.lib = lib; this.model = model; this.id = model.id; this.sex = model.meta.sex; this.seed = seed; const r = this.random = rng(hash(seed, 0x7a11)); this.row = lib.free.pop();
    this.object = new THREE.Group(); this.object.name = `human:${model.id}`; this.scale = scale ?? r.range(.965, 1.03); this.object.scale.setScalar(this.scale); this.reachRadius = 1.35;
    this.amb = new Float32Array(18).fill(.25); this.pts = lib.uPt || { value: lib.makePts() }; this.cols = lib.uPtCol || { value: lib.makeCols() }; const v = x => ({ value: x });
    const base = { ...lib.shared, uRow: v(this.row), uStep: v(model.meta.step), uAmb: v(this.amb), uPt: this.pts, uPtCol: this.cols, uScreen: v(new THREE.Vector4(0, 0, 0, 0)), uScreenDir: v(new THREE.Vector3(0, 0, 1)), uGear: v(0), uTint: v([0, 1, 2, 3].map(() => new THREE.Vector3(1, 1, 1))), uHair: v(new THREE.Vector3(1, 1, 1)) };
    this.uniforms = { ...base, tColor: v(model.color), tNormal: v(model.normal), uAlpha: v(model.meta.alpha ? 1 : 0), uTexel: v(lib.textureSize) };
    const k = r.range(.86, 1.1), warm = r.range(-.035, .035), hue = r.range(.88, 1.12); this.uniforms.uTint.value[0].set(k * (1 + warm), k, k * (1 - warm)); this.uniforms.uHair.value.set(hue, hue, hue); if (tint) this.setTint(tint);
    this.pose = new Pose(lib.clips, this.sex, r); this.pose.ground = lib.clips.meta.sole[this.sex] - model.meta.sole; this.pose.lids = model.meta.lids; this.parts = []; this.lod = -1; this.distance = 0; this.visible = true; this.frozen = false; this.onFoot = null; this.look = { head: 1, eyes: 1, torso: .8, speed: 1 }; this.target = null; this._local = new Float32Array(3);
    this.body = this.part(model.geo, this.uniforms); this.gear = new Gear(this, lib.gear, accessories, base); this.wait = 0; this.tick = r.int(0, 7); this.first = true; this.stale = false; this.play('idle', { time: r.range(0, 9) });
  }
  /** One skinned thing in up to three passes: what you see, what the floor mirrors, what darkens the floor. */
  part(geo, uniforms) {
    const { lib } = this, L = lib.layers, make = (material, layer) => { const m = new THREE.Mesh(geo[0], material); m.layers.set(layer); m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.matrixWorld = this.object.matrixWorld; this.object.add(m); return m; }, mat = (defines, v = VERT, f = FRAG, extra = {}) => { const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: v, fragmentShader: f, defines, ...extra }); m.uniforms = uniforms; return m; };
    const p = { geo, main: make(mat({}, VERT, FRAG, { side: THREE.DoubleSide }), L.main), mirror: null, contact: null };
    if (L.mirror !== null) p.mirror = make(mat({ MIRROR: 1 }, VERT, FRAG, { side: THREE.DoubleSide }), L.mirror);
    if (L.contact !== null) p.contact = make(mat({}, CONTACT_VERT, lib.contact === 'flat' ? FLAT_FRAG : CONTACT_FRAG, lib.contact === 'flat' ? { side: THREE.DoubleSide } : { side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }), L.contact);
    this.parts.push(p); if (this.lod >= 0) this.refreshLod(); return p;
  }
  drop(p) { for (const m of [p.main, p.mirror, p.contact]) if (m) { m.material.dispose(); m.removeFromParent(); } this.parts.splice(this.parts.indexOf(p), 1); }

  // ------------------------------------------------------------------ animation
  /**
   * @param {string} name clip; somebody with a coat or a bag over the arm waits instead of folding their arms
   * @param {{fade?:number, time?:number|null, speed?:number, phone?:'text'|'ear'|null}} opts seconds, seconds, playback rate; phone: use one while doing this
   */
  play(name, opts = {}) {
    name = this.gear.adapt(name); const c = this.lib.clips.clips[name], phone = opts.phone || null; if (!c) throw new Error(`humans: no clip "${name}"`);
    const same = !this.first && this.clip === name && this.phone === phone; this.pose.play(c[this.sex], this.first ? { ...opts, fade: 0 } : opts); this.clip = name; this.phone = phone; if (!same) this.gear.onClip(c.kind, name, phone, this.first || opts.fade === 0); return this;
  }
  /** Walk at `mps` metres per second: picks the gait whose natural pace is nearest and matches its cadence, so the feet stay put. Call it as often as the pace changes. */
  walk(mps, opts = null) {
    const all = this.lib.clips.clips; let best = null, d = 1e9; for (const n of WALKS) { const c = all[n][this.sex], e = Math.abs(Math.log(mps * c.dur / (c.stride * this.scale))) * (this.clip === n ? .7 : 1); if (e < d) { d = e; best = n; } } const c = all[best][this.sex], speed = mps * c.dur / (c.stride * this.scale);
    if (!opts && this.clip === best && !this.first) { this.pose.speed = speed; return this; } return this.play(best, { phone: WALKS.includes(this.clip) ? this.phone : null, ...opts, speed });
  }
  /** Height of whatever they sit on, in metres (0.43 unless told otherwise). */
  get seat() { return this.pose.seat; }
  set seat(h) { this.pose.seat = h; this.stale = true; }
  /** Metres covered per cycle of the current walk (0 for other clips), and metres per second at the current playback rate. */
  get stride() { return this.pose.clip.stride * this.scale; }
  get pace() { return this.pose.clip.stride * this.scale / this.pose.clip.dur * this.pose.speed; }
  get phase() { const c = this.pose.clip, p = this.pose.time / c.dur; return p - Math.floor(p); }
  /** Hold the exact pose, even mid-stride. With { gaze: true } the eyes and head stay alive while the body does not. */
  setFrozen(on, { gaze = false } = {}) { this.frozen = on; this.gazeAlive = gaze; }
  /** Turn towards a world position (kept by reference: move the vector and they follow), or null to let go. */
  lookAt(pos, opts = {}) { this.target = pos; Object.assign(this.look, opts); return this; }
  /** 0..1: how squarely their eyes are on the target. */
  get attention() { return this.target ? this.pose.settled : 0; }
  /** World position between the eyes. */
  eyePosition(out) { const m = this.lib.bones, o = this.row * ROW + B.head * 12, t = this.pose.rig.wt, y = t[B.eyeL * 3 + 1], z = t[B.eyeL * 3 + 2]; return out.set(m[o + 1] * y + m[o + 2] * z + m[o + 3], m[o + 5] * y + m[o + 6] * z + m[o + 7], m[o + 9] * y + m[o + 10] * z + m[o + 11]).applyMatrix4(this.object.matrixWorld); }

  // ------------------------------------------------------------------ appearance
  /** @param {ArrayLike<number>} ambient 18 numbers: irradiance/pi from +X,-X,+Y,-Y,+Z,-Z  @param pts,cols optional point lights (THREE.Vector4[3] / Vector3[3] or flat arrays) */
  setLighting(ambient, pts, cols) {
    for (let i = 0; i < 18; i++) this.amb[i] = ambient[i];
    if (pts && !this.lib.uPt) for (let i = 0; i < NUM_POINT_LIGHTS; i++) { const p = this.pts.value[i], c = this.cols.value[i]; if (pts[i]?.isVector4) { p.copy(pts[i]); c.copy(cols[i]); } else { p.fromArray(pts, i * 4); c.fromArray(cols, i * 3); } }
  }
  /** Multiply the clothes by a linear colour; optional second colour for the hair. */
  setTint(cloth, hair = null) { this.uniforms.uTint.value[0].set(...cloth); if (hair) this.uniforms.uHair.value.set(...hair); }
  /** @param {(string|{name:string,tint?:number[]})[]} list names from library.accessories */
  setAccessories(list) { this.gear.set(list); this.play(this.clip, { phone: this.phone, speed: this.pose.speed }); this.stale = true; return this; }

  // ------------------------------------------------------------------ per frame
  update(dt, camera, batched = false) {
    const lib = this.lib, o = this.object; if (!batched) lib.begin(camera);
    if (o.matrixAutoUpdate) o.updateMatrix(); if (o.parent && !o.parent.isScene) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix);
    // seen directly, or upside down in the floor
    const e = o.matrixWorld.elements; let seen = true, d = 0;
    if (camera) { _s.radius = this.reachRadius * this.scale; _s.center.set(e[12], e[13] + .92 * this.scale, e[14]); seen = lib._frustum.intersectsSphere(_s); if (!seen) { _s.center.y = -_s.center.y; seen = lib._frustum.intersectsSphere(_s); } d = Math.hypot(e[12] - lib._eye.x, e[13] + 1.1 - lib._eye.y, e[14] - lib._eye.z) / lib._focal; }
    const back = seen && !this.visible; this.visible = seen; this.distance = d; if (seen || this.first) this.setLod(d);
    const P = this.pose; if (!this.frozen) { P.advance(dt); if (P.events && this.onFoot) { if (P.events & 1) this.onFoot('L', this); if (P.events & 2) this.onFoot('R', this); } }
    this.wait += dt; this.tick = this.tick + 1 & 7; let n = 0; while (n < 3 && d > RATE_AT[n]) n++; const now = this.first || this.stale || back; if (!now && (!seen || this.tick % RATE[n])) return; const step = this.wait; this.wait = 0;
    if (this.frozen && !this.gazeAlive && !now) return;                                                                    // nothing can have changed
    let target = this.gear.focus, cfg = READING; if (this.target) { _v.copy(this.target); o.worldToLocal(_v); _t[0] = _v.x; _t[1] = _v.y; _t[2] = _v.z; target = _t; cfg = this.look; } else cfg.head = this.gear.sit ? .9 : .3;
    if (!this.frozen || now) P.sample(); P.gaze(step, target, cfg); this.gear.dt = this.frozen ? 0 : step; P.write(lib.bones, this.row * ROW);
    if (this.first && !this.target && this.gear.focus) { P.gaze(0, this.gear.focus, cfg); P.snap = true; P.write(lib.bones, this.row * ROW); }                  // now it is known where the phone is
    this.gear.after(P, lib.bones, this.row * ROW); lib.boneTex.needsUpdate = true; this.first = this.stale = false;
  }
  setLod(d) {
    let l = this.lod < 0 ? 0 : this.lod; const k = l => LOD_AT[l] * 1; while (l < 2 && d > k(l) * 1.06) l++; while (l > 0 && d < k(l - 1) * .94) l--; if (l === this.lod) return; this.lod = l;
    this.refreshLod();
  }
  refreshLod() { const l = Math.max(this.lod, 0); for (const p of this.parts) { const n = p.geo.length - 1; p.main.geometry = p.geo[Math.min(l, n)]; if (p.mirror) p.mirror.geometry = p.geo[Math.min(l + 1, n)]; if (p.contact) p.contact.geometry = p.geo[n]; } }
  dispose() { while (this.parts.length) this.drop(this.parts[0]); this.gear.dispose(); this.object.removeFromParent(); if (this.lib.humans.delete(this)) this.lib.free.push(this.row); }
}
