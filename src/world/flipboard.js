// The big split-flap departure board. Every character is a drum of printed leaves: to get from A to D it has to fall through B and
// C, and it does so here too. The whole board is one mesh and one draw call. A small float texture says for each character where on
// its drum it was, how many leaves it still has to drop and when it started; the shaders work out the rest from the time alone, so
// a board at full rattle costs the CPU nothing but one loop to tell the audio how many leaves have just landed.
//
// Hanging one where a room has left the anchor { t: 'flipboard', p, r, w, h } (p: centre of the front plate; r: yaw, 0 faces +z):
//   const b = new FlipBoard({ getAsset, shared, width: a.w, height: a.h, lamp: true, onFlap: (landed, moving) => {} });
//   b.mesh.position.set(x, a.p[1], z); b.mesh.rotation.y = a.r + cell.rot;          // x, z from world.toWorld(cell, a.p[0], a.p[2], out)
//   b.setAmbient(cube);                                                             // world.ambientAt() half a metre in front of the plate
//   b.setRows(lore.boardRows(ctx));                                                 // and b.tick(t) every frame
// lamp: true is the strip of light over the top edge that the case in the hub has (flap_board() in pipeline/modules/hub.py).
import * as THREE from 'three';
import { loadFonts } from '../core/fonts.js';
import { hash01 } from '../core/rng.js';
import { LIGHTING_GLSL, NUM_POINT_LIGHTS } from '../render/lighting.glsl.js';
import { LAYER } from '../render/pipeline.js';
import { grainTexture } from './grain.js';
import { measure, text } from './signart.js';

/** The drum, in the order the leaves are mounted. Leaf 0 is blank. */
export const DRUM = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.-/&?!\u2019,\u221e\u00bd\u00be\u221a\u03c0\u00d8\u2212\u25c6\u2192+';
const N = DRUM.length, INDEX = new Map([...DRUM].map((c, i) => [c, i])); INDEX.set("'", INDEX.get('\u2019')).set('\u2013', INDEX.get('-')).set('\u2014', INDEX.get('-')).set('\u00a0', 0);
/** Drum position of any character; accents are dropped, and what is not on the drum stays blank. */
const leafOf = c => { const u = c.toUpperCase(); return INDEX.get(u) ?? INDEX.get(u.normalize('NFD')[0]) ?? 0; };

/* ---------------------------------------------------------------- print ---------------------------------------------------- */

const TW = 128, TH = 176, AX = 8, AY = Math.ceil(N / AX), AW = TW * AX, HEAD = 176, AH = TH * AY + HEAD;

/** One channel of ink: a tile per leaf, and a strip at the bottom with the enamelled headings. */
function printSheet(headings) {
  const c = document.createElement('canvas'); c.width = AW; c.height = AH; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; g.fillRect(0, 0, AW, AH); g.fillStyle = '#fff';
  [...DRUM].forEach((ch, i) => {
    if (!i) return; const x = (i % AX) * TW + TW / 2, y = Math.floor(i / AX) * TH, size = 158, cap = size * .727, base = y + TH / 2 + cap / 2, most = TW * .80;
    g.save(); g.beginPath(); g.rect(x - TW / 2, y, TW, TH); g.clip();
    if (ch === ':') { for (const k of [.27, .73]) g.fillRect(x - 10, base - cap * k - 10, 20, 20); }                        // hand-cut, on the centre line
    else if (ch === '.' || ch === ',') { g.fillRect(x - 11, base - 22, 22, 22); if (ch === ',') { g.beginPath(); g.moveTo(x + 11, base - 1); g.lineTo(x - 4, base + 22); g.lineTo(x - 14, base + 22); g.lineTo(x - 3, base - 1); g.fill(); } }
    else if (ch === '\u25c6') { g.beginPath(); g.moveTo(x, base - cap); g.lineTo(x + cap * .38, base - cap / 2); g.lineTo(x, base); g.lineTo(x - cap * .38, base - cap / 2); g.fill(); }
    else if (ch === '\u2212') g.fillRect(x - 36, base - cap / 2 - 10, 72, 20);
    else { const w = measure(g, ch, size, { weight: 700 }), k = Math.min(1, most / w); g.translate(x, base); g.scale(k, 1); text(g, ch, 0, 0, size, { weight: 700, align: 'center', color: '#fff' }); }
    g.restore();
  });
  let x = 8, y = TH * AY + 66; const words = headings.map(h => { const w = measure(g, h.text, 72, { weight: 500, track: .02 }); if (x + w > AW - 8) { x = 8; y += 88; } text(g, h.text, x, y, 72, { weight: 500, track: .02, color: '#fff' }); const r = { ...h, u0: (x - 4) / AW, v0: (y - 64) / AH, u1: (x + w + 4) / AW, v1: (y + 20) / AH, w: (w + 8) / 72, h: 84 / 72 }; x += w + 26; return r; });
  const px = g.getImageData(0, 0, AW, AH).data, ink = new Uint8Array(AW * AH); for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4]; c.width = 0;
  const t = new THREE.DataTexture(ink, AW, AH, THREE.RedFormat); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return { texture: t, words };
}

/* ---------------------------------------------------------------- shaders -------------------------------------------------- */

const PART = { upper: 0, lower: 1, falling: 2, recess: 3, plate: 4, heading: 5, lamp: 6 };

const VERT = /* glsl */`
precision highp sampler2D;
uniform sampler2D tState; uniform float uNow; uniform vec4 uLeaf;       // uLeaf: half width, height of one leaf, z of the hinge, unused
attribute vec3 aCell; attribute float aPart;                           // centre of the character, its index; which part this is
varying vec3 vPos, vNrm, vWorld; varying vec2 vUv; flat varying vec4 vFlip; flat varying vec2 vWhat; flat varying vec3 vFront; flat varying float vTop;

// How far a leaf has fallen (0 upright, 1 down) at a moment of its turn: let go slowly, falls, slaps down, bounces once.
float fall(float p) { float a = min(p / .80, 1.), b = clamp((p - .80) / .20, 0., 1.); return pow(a, 2.35) - .050 * sin(3.14159 * b) * (1. - b); }

void main() {
  int id = int(aCell.z + .5); ivec2 size = textureSize(tState, 0); vec4 s = texelFetch(tState, ivec2(id % (size.x - 1), id / (size.x - 1)), 0);
  float t = clamp((uNow - s.z) / s.w, 0., s.y), k = min(floor(t), max(ceil(s.y) - 1., 0.)), turn = s.y > 0. ? t - k : 1.;
  float from = mod(s.x + (s.y > 0. ? k : ${N - 1}.), ${N}.), to = mod(from + 1., ${N}.), down = fall(turn);
  vec3 p = position, n = normal; vUv = uv; vWhat = vec2(aPart, aCell.z);
  vTop = aCell.y + (aPart < 2.5 ? uLeaf.y + .0012 : 0.);                                                                  // upper edge of the window this is behind
  if (aPart > 5.5) { s = texelFetch(tState, ivec2(size.x - 1, id), 0); from = s.x; to = 0.; }                              // lamps: on or off, kept in the last column
  if (aPart < 2.5) {                                                   // a leaf: x across, y along it from the hinge
    float lag = aPart > 1.5 ? .34 * sin(3.14159 * min(turn / .80, 1.)) * position.y * position.y * step(turn, .80) : 0.;       // the free edge trails in the air
    float a = aPart < .5 ? -.030 : aPart < 1.5 ? 3.14159 + .028 : mix(-.022, 3.14159 + .020, down) - lag;                      // resting leaves lean back a little, above and below
    float r = position.y * uLeaf.y; p = vec3(aCell.x + position.x * uLeaf.x, aCell.y + cos(a) * r, uLeaf.z + sin(a) * r + (aPart > 1.5 ? .0014 : 0.) + aPart * .0002); n = vec3(0., -sin(a), cos(a));
  }
  vPos = p; vNrm = normalize(mat3(modelMatrix) * n); vFront = normalize(modelMatrix[2].xyz); vFlip = vec4(from, to, down, turn); vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tPrint, uGrain; uniform vec4 uLeaf; uniform float uNow; uniform vec2 uAccent;
uniform vec4 uStrip; uniform vec3 uStripCol;                            // lamp over the top edge: height above the centre, distance in front, half its length, tilt towards the leaves
varying vec3 vPos, vNrm, vWorld; varying vec2 vUv; flat varying vec4 vFlip; flat varying vec2 vWhat; flat varying vec3 vFront; flat varying float vTop;
${LIGHTING_GLSL}
uint mixBits(uint h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; return h ^ (h >> 16); }
float rnd(float a, float b, int n) { return float(mixBits(uint(a + .5) * 747796405u + uint(b + .5) * 2654435761u + uint(n) * 2891336453u) >> 8) / 16777216.; }

// Light of a long lamp parallel to the top edge: irradiance from a line of finite length in closed form, cut off by the bar above each
// window. What the satin plastic mirrors of it comes back in sheen.
vec3 strip(vec3 n, vec3 v, float rough, out vec3 sheen) {
  sheen = vec3(0.); if (uStripCol.g <= 0.) return sheen;
  vec2 q = uStrip.xy - vPos.yz; float d2 = max(dot(q, q), 1e-3), d = sqrt(d2), a = -uStrip.z - vPos.x, b = uStrip.z - vPos.x;
  float face = max(0., n.y * q.x + dot(n, vFront) * q.y) / d, aim = max(0., cos(uStrip.w) * q.x + sin(uStrip.w) * q.y) / d;
  float edge = vTop + vPos.z * q.x / max(q.y, .05), blur = .0010 - vPos.z * .06, seen = smoothstep(-blur, blur, edge - vPos.y); vec3 lit = uStripCol * (aim * seen);
  vec3 r = reflect(-v, n); float out_ = dot(r, vFront), w = rough * 1.1 + .05, off = atan(q.x, q.y) - atan(r.y, max(out_, 1e-3)), f = .04 + .5 * pow(1. - max(dot(n, v), 0.), 5.);
  sheen = lit * (1.6 * f * exp(-off * off / (w * w)) * smoothstep(.02, .25, out_) / (d * w));                               // less than half of what gloss would give: flaps are matt so that the top row can be read return lit * (face * (b / (d2 + b * b) - a / (d2 + a * a) + (atan(b, d) - atan(a, d)) / d));
}

void main() {
  int part = int(vWhat.x + .5); vec3 n = normalize(vNrm), v = normalize(cameraPosition - vWorld), base, ink = vec3(0.); float cover = 0., shade = 1., rough = .42, dist = length(cameraPosition - vWorld);
  float px = max(length(dFdx(vPos)), length(dFdy(vPos)));                                                                  // metres per pixel: fine marks fade out before they can shimmer
  if (part <= 2) {
    float x = vUv.x, s = vUv.y, R = uLeaf.y, W = uLeaf.x, id = vWhat.y; bool away = dot(n, v) < 0., back = part == 2 && away, top = part == 0 || (part == 2 && !back); if (away) n = -n;
    float leaf = part == 0 ? vFlip.y : part == 1 ? vFlip.x : back ? vFlip.y : vFlip.x, half_ = top ? 0. : 1.;
    vec2 tile = vec2(mod(leaf, ${AX}.), floor(leaf / ${AX}.)), uv = (tile + vec2(x * .5 * (uLeaf.x * 2. / uLeaf.w) + .5, .5 + (top ? -.5 : .5) * s * .985)) * vec2(${(TW / AW).toFixed(8)}, ${(TH / AH).toFixed(8)});
    float c = texture2D(tPrint, uv, -.45).r, r0 = rnd(id, leaf, 1), r1 = rnd(id, leaf, 2); vec2 g = vec2(x * W, s * R) + vec2(r0, r1) * 7. + half_ * 3.1; vec3 broad = texture2D(uGrain, g * 2.1).rgb, fine = texture2D(uGrain, g * 13.).rgb; float near = smoothstep(.0030, .0008, px);
    float tired = near * (.15 + .85 * r1 * r1) * smoothstep(.38, .62, broad.g);                                             // some leaves have fallen a great deal more than others
    c = clamp((c - .5) * mix(1., 1.5, near) + .5 - tired * .60 * smoothstep(.60, .80, fine.g), 0., 1.); c *= 1. - tired * .75 * smoothstep(.68, .78, fine.b); cover = c;              // ink wears thin and chips at the edges
    float age = rnd(id, leaf, 3); ink = mix(vec3(.90, .885, .83), vec3(.78, .73, .60), age * age); if (mod(id, uAccent.y) >= uAccent.x) ink = mix(vec3(.94, .64, .045), vec3(.76, .50, .05), age * age);
    ink *= 1. - .22 * near * broad.g; base = vec3(.036, .037, .039) * (.80 + .45 * rnd(id, leaf, 4)) + .012 * near * smoothstep(.45, .8, broad.r) + .010 * near * smoothstep(.55, .75, fine.g);                                         // dull grey plastic, no two leaves alike
    rough = .36 + .22 * broad.r + .1 * c;
    float dy = s * R, dt = (1. - s) * R, dx = (1. - abs(x)) * W, line = max(px * .7, .0004);
    base += .055 * near * smoothstep(line * 2., 0., dt) * (.4 + fine.r);                                                    // the free edge is whitened by a million landings
    shade *= mix(.05, 1., smoothstep(.0007 - line, .0007 + line * 1.4, dy)) * (1. - .34 * exp(-dy / .0045));                      // the gap at the hinge
    float notch = (1. - smoothstep(.0052 - line, .0052 + line, dx)) * (1. - smoothstep(.0105 - line, .0105 + line, dy)); shade *= 1. - .93 * notch; cover *= 1. - notch;                                                               // cut away for the drum
    shade *= 1. - .22 * exp(-dx / .004); if (part == 0) { shade *= 1. - .52 * exp(-dt / .011); shade *= mix(.55, 1., smoothstep(0., .45, vFlip.z)); }
    if (part == 1) {
      float over = sin(3.14159 * clamp(vFlip.z * .97, 0., 1.)); shade *= 1. - .62 * over * (1. - smoothstep(.25, 1.25, s / (.25 + over))) * step(vFlip.w, .82);                                                                        // shadow of the leaf on its way down
      float stack = smoothstep(.0052, .0047, dt); vec3 pile = base * (.55 + .9 * step(.5, fract(dt / .00135))); base = mix(base, mix(base * .9, pile, near), stack); cover *= 1. - stack; shade *= 1. - .30 * exp(-dt / .006);               // the leaves waiting underneath
    }
    n = normalize(n + (vec3(0., 1., 0.) * (rnd(id, leaf, 5) - .5) + normalize(cross(vec3(0., 1., 0.), n) + 1e-5) * ((rnd(id, leaf, 6) - .5) * .7 + x * .16)) * .11);                                                                      // slightly warped, each its own way
  } else if (part == 3) { base = vec3(.010); shade = .22; rough = .8; }
  else if (part == 4 || part == 5) {                                 // powder-coated steel plate, and the headings printed on it
    vec3 a = texture2D(uGrain, vPos.xy * 1.3).rgb, b = texture2D(uGrain, vPos.xy * 11. + vPos.z * 7.).rgb; float near = smoothstep(.0030, .0008, px);
    base = vec3(.024, .025, .027) * (.94 + .12 * a.r) * (1. + near * .5 * (b.g - .5)); rough = .50 + .05 * a.g + near * .10 * (b.r - .5);
    if (part == 4) { base += vec3(.050, .049, .045) * vUv.x * smoothstep(.0022, .0007, px) * smoothstep(.35, .75, b.r + .3 * a.b); shade = vUv.y; }                                                                                        // paint rubbed off along the edges
    else { ink = vec3(.66, .64, .57); cover = texture2D(tPrint, vUv, -.4).r * (1. - .25 * smoothstep(.6, .8, b.g)); }
  }
  else {                                                             // a pair of lamps by each row, taking turns while the row wants somebody
    float r = length(vUv), aa = fwidth(r), lens = 1. - smoothstep(.80 - aa, .80 + aa, r), on = vFlip.x * step(.5, fract(uNow * .8 + (vWhat.y - floor(vWhat.y)) * 2.));
    vec3 e = vec3(1., .50, .06) * on * (5.5 * exp(-r * r * 3.) + 1.2) * lens; base = mix(vec3(.05, .05, .052) * step(r, 1.), vec3(.10, .045, .008) * (1.2 - r), lens); if (r > 1.) discard; rough = .22;
    vec3 E = ambientCube(n) + pointDiffuse(vWorld, n, 0.); gl_FragColor = vec4(base * E + e, dist); return;
  }
  vec3 sheen, albedo = mix(base, ink, cover), E = ambientCube(n) + pointDiffuse(vWorld, n, 0.) + strip(n, v, rough, sheen), col = albedo * E * shade + sheen * shade;
  // Satin sheen. The room's brightness comes mostly from above, so the plastic mirrors a broad soft light there.
  vec3 r = reflect(-v, n); float nv = max(dot(n, v), .02), f = .04 + (max(1. - rough, .04) - .04) * pow(1. - nv, 5.), up = smoothstep(-.15, 1., r.y), open = smoothstep(-.15, .30, dot(r, vFront)); // what points into the case mirrors only darkness
  col += (ambientCube(normalize(r + n * rough)) * (.35 + 1.5 * up * up)) * f * mix(1., .4, rough) * shade * shade * open * .8;
  col += pointSpecular(vWorld, n, v, rough, vec3(.04)) * shade * open;
  gl_FragColor = vec4(min(col, 60.), dist);
}`;

/* ---------------------------------------------------------------- geometry -------------------------------------------------- */

const HEADINGS = [{ text: 'Time', col: 0 }, { text: 'Flight', col: 6 }, { text: 'To', col: 13 }, { text: 'Gate', col: 26 }, { text: 'Remarks', col: 30 }];

export class FlipBoard {
  /**
   * @param {{getAsset?:Function, rows?:number, cols?:number, width?:number, height?:number, depth?:number, seconds?:number, jitter?:number, headings?:{text:string,col:number}[]|null,
   *          accentFrom?:number, shared?:object, onFlap?:(landed:number, moving:number)=>void}} o
   * width, height, depth: outside of the case in metres. seconds: one leaf. accentFrom: from this column on the print is yellow.
   * shared: the engine's shared uniforms; when given, crystals and the portal light the board through uPt and uPtCol.
   * lamp: { y, z, length, tilt, watts, color } a strip lamp parallel to the top edge, metres from the centre of the front plate, tilted from
   *   straight down towards the leaves by `tilt` radians, power as in the modelling kit; true = the one on the case in the hub. Dim it with setLamp().
   */
  constructor({ getAsset, lamp = null, rows = 8, cols = 40, width = 5.6, height = 1.9, depth = .22, seconds = .062, jitter = .16, headings = HEADINGS, accentFrom = cols === 40 ? 30 : cols, shared, onFlap = null } = {}) {
    Object.assign(this, { rows, cols, width, height, depth, seconds, jitter, onFlap }); this.count = rows * cols; this.time = 0; this.epoch = 0; this.moving = 0; this.healAt = 0; this.calls = 0;
    this.state = new Float32Array((cols + 1) * rows * 4); this.target = new Uint8Array(this.count); this.landedAt = new Float32Array(this.count); for (let i = 0; i < this.count; i++) this.#put(i, 0, 0, 0, seconds);
    const t = this.stateTexture = new THREE.DataTexture(this.state, cols + 1, rows, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    const blank = this.blank = new THREE.DataTexture(new Uint8Array(4), 1, 1); blank.needsUpdate = true; this.grain = grainTexture();
    const v = value => ({ value }), zero = make => Array.from({ length: NUM_POINT_LIGHTS }, make);
    this.material = new THREE.ShaderMaterial({ name: 'flipboard', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false, fog: false, uniforms: {
      tState: v(t), tPrint: v(blank), uGrain: v(this.grain), uNow: v(0), uLeaf: v(new THREE.Vector4()), uStrip: v(new THREE.Vector4()), uStripCol: v(new THREE.Vector3()), uAccent: v(new THREE.Vector2(accentFrom, cols)),
      uAmb: v(Array.from({ length: 6 }, () => new THREE.Vector3(.42, .45, .43))), ...(shared?.uBeam ? { uBeam: shared.uBeam, uBeamDir: shared.uBeamDir, uBeamCol: shared.uBeamCol } : {}), uPt: shared?.uPt || v(zero(() => new THREE.Vector4())), uPtCol: shared?.uPtCol || v(zero(() => new THREE.Vector3())),
    } });
    this.uniforms = this.material.uniforms; this.headings = headings ? headings.filter(h => h.col < cols) : []; this.words = [];
    this.mesh = new THREE.Mesh(this.#build(), this.material); this.mesh.name = 'flipboard'; this.mesh.layers.enable(LAYER.MIRROR); this.setAmbient([.42, .45, .43]);
    this.lamp = lamp && { y: height / 2 + .166, z: .318, length: width - .36, tilt: .49, watts: 5.75 * (width - .36), color: [.95, 1, .96], ...(lamp === true ? null : lamp) }; this.setLamp(1);
    /** Resolves when the leaves are printed. The board is blank, not missing, until then. */
    this.ready = this.#print(getAsset);
  }
  async #print(getAsset) {
    if (getAsset && ![...document.fonts].some(f => f.family.replace(/["']/g, '') === 'Inter')) await loadFonts(getAsset); if (this.gone) return;
    const { texture, words } = printSheet(this.headings); texture.anisotropy = 8; this.print = texture; this.words = words; this.uniforms.tPrint.value = texture; this.mesh.geometry.dispose(); this.mesh.geometry = this.#build();
  }

  #build() {
    const { rows, cols, width: W, height: H, depth: D } = this, rim = .055, head = this.headings.length ? .15 : 0, px = (W - 2 * rim) / cols, py = (H - 2 * rim - head) / rows, ow = px - .0085, oh = py - .028, halfW = ow / 2 - .0012, leafH = oh / 2 - .0012, hinge = -.0165;
    this.uniforms.uLeaf.value.set(halfW, leafH, hinge, ow); const x0 = -W / 2 + rim, y0 = H / 2 - rim - head, P = [], NR = [], UV = [], C = [], K = [], I = [], cx = c => x0 + (c + .5) * px, cy = r => y0 - (r + .5) * py;
    const vert = (p, n, uv, cell, part) => { P.push(...p); NR.push(...n); UV.push(...uv); C.push(...cell); K.push(part); return K.length - 1; };
    /** A rectangle: corner a, edges u and v (normal u x v). uvs in the order a, a+u, a+v, a+u+v. */
    const quad = (a, u, v, part, cell, uv) => { const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n), i = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([s, t], k) => vert(a.map((q, j) => q + u[j] * s + v[j] * t), n.map(q => q / l), uv[k], cell, part))[0]; I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); };
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const cell = [cx(c), cy(r), r * cols + c];
      for (const [part, seg] of [[PART.upper, 1], [PART.lower, 1], [PART.falling, 4]]) { const first = K.length; for (let s = 0; s <= seg; s++) for (const x of [-1, 1]) vert([x, s / seg, 0], [0, 0, 1], [x, s / seg], cell, part); for (let s = 0; s < seg; s++) { const i = first + s * 2; I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); } }
    }
    // The plate in front, with a window for every character: bars across the whole width, mullions between them. uv.x marks a worn edge, uv.y is shade.
    const Z = 0, back = -.040, none = [0, 99, 0], face = (l, b, w, h, z = Z) => quad([l, b, z], [w, 0, 0], [0, h, 0], PART.plate, none, [[0, 1], [0, 1], [0, 1], [0, 1]]);
    quad([-W / 2, -H / 2, back], [W, 0, 0], [0, H, 0], PART.recess, none, [[0, 0], [1, 0], [0, 1], [1, 1]]);
    const bar = (yb, h, sillDown, sillUp) => {               // a strip of plate with its two folded edges, which catch the light
      const lip = Math.min(.0022, h * .2); face(-W / 2, yb + lip, W, h - 2 * lip);
      for (const [y, dir] of [[yb, 1], [yb + h, -1]]) quad(dir > 0 ? [-W / 2, y, Z - .0012] : [-W / 2, y - lip, Z], [W, 0, 0], [0, lip, dir > 0 ? .0012 : -.0012], PART.plate, none, [[1, .8], [1, .8], [1, .8], [1, .8]]);
      if (sillDown) quad([-W / 2, yb, back], [W, 0, 0], [0, 0, -back - .0012], PART.plate, none, [[0, .15], [0, .15], [0, .5], [0, .5]]);        // underside, seen from below
      if (sillUp) quad([-W / 2, yb + h, Z - .0012], [W, 0, 0], [0, 0, back + .0012], PART.plate, [0, yb + h + oh, 0], [[.3, .8], [.3, .8], [0, .2], [0, .2]]);
    };
    const gapY = (py - oh) / 2, gapX = (px - ow) / 2; bar(y0 - gapY, H / 2 - y0 + gapY, true, false); for (let r = 1; r < rows; r++) bar(y0 - r * py - gapY, 2 * gapY, true, true); bar(-H / 2, y0 - rows * py + gapY + H / 2, false, true);
    for (let c = 0; c <= cols; c++) {
      const x = x0 + c * px, l = c ? x - gapX : -W / 2, r = c < cols ? x + gapX : W / 2, yb = y0 - rows * py, h = rows * py; face(l, yb, r - l, h, Z - .0006);
      if (c < cols) quad([r, yb, Z - .0006], [0, 0, back], [0, h, 0], PART.plate, none, [[.4, .7], [0, .12], [.4, .7], [0, .12]]); if (c) quad([l, yb, back], [0, 0, -back - .0006], [0, h, 0], PART.plate, none, [[0, .12], [.4, .7], [0, .12], [.4, .7]]);
    }
    for (const s of [-1, 1]) quad(s < 0 ? [-W / 2, -H / 2, -D] : [W / 2, -H / 2, 0], [0, 0, s < 0 ? D : -D], [0, H, 0], PART.plate, none, [[0, 1], [0, 1], [0, 1], [0, 1]]);
    quad([-W / 2, H / 2, 0], [W, 0, 0], [0, 0, -D], PART.plate, none, [[0, 1], [0, 1], [0, 1], [0, 1]]); quad([-W / 2, -H / 2, -D], [W, 0, 0], [0, 0, D], PART.plate, none, [[0, 1], [0, 1], [0, 1], [0, 1]]);
    const size = .062; for (const w of this.words) quad([cx(w.col) - halfW * .8, y0 + .046, .0006], [w.w * size, 0, 0], [0, w.h * size, 0], PART.heading, none, [[w.u0, w.v1], [w.u1, w.v1], [w.u0, w.v0], [w.u1, w.v0]]);
    for (let r = 0; r < rows; r++) for (let k = 0; k < 2; k++) { const R = .0125, x = W / 2 - rim / 2, y = cy(r) + (k ? -1 : 1) * .026; quad([x - R, y - R, .0010], [2 * R, 0, 0], [0, 2 * R, 0], PART.lamp, [0, 0, r + k * .25], [[-1, -1], [1, -1], [-1, 1], [1, 1]]); }
    const g = new THREE.BufferGeometry(), add = (name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), n)); add('position', P, 3); add('normal', NR, 3); add('uv', UV, 2); add('aCell', C, 3); add('aPart', K, 1); g.setIndex(I);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -D / 2), Math.hypot(W, H, D) / 2 + .1); g.boundingBox = new THREE.Box3(new THREE.Vector3(-W / 2, -H / 2, -D), new THREE.Vector3(W / 2, H / 2, .1)); return g;
  }

  /* -------------------------------------------------------------- drums ------------------------------------------------------ */

  // state per character: leaf it started from, leaves to drop (a fraction leaves the last one hanging), start time, seconds per leaf
  #put(i, from, drops, at, each) { const o = (i + Math.floor(i / this.cols)) * 4, s = this.state; s[o] = from; s[o + 1] = drops; s[o + 2] = at; s[o + 3] = each; }
  /** Send one drum towards a leaf, carrying on from whatever it is doing now. extra: whole additional turns. hang: stop part way through the last leaf. */
  #aim(i, leaf, delay, pace, extra = 0, hang = 0) {
    const o = (i + Math.floor(i / this.cols)) * 4, s = this.state, now = this.time - this.epoch, each = this.seconds * pace; let from = s[o], drops = s[o + 1], phase = 0;
    if (drops > 0) { const t = Math.min(Math.max((now - s[o + 2]) / s[o + 3], 0), drops), k = Math.min(Math.floor(t), Math.ceil(drops) - 1); phase = t - k; from = (from + k) % N; if (phase >= 1) { from = (from + 1) % N; phase = 0; } }
    const busy = phase > 0, base = busy ? (from + 1) % N : from, more = ((leaf - base) % N + N) % N + extra * N, total = more + (busy ? 1 : 0); if (!total) return void this.#put(i, from, 0, 0, this.seconds);
    this.#put(i, from, hang ? total - 1 + hang : total, busy ? now - phase * each : now + delay, each); this.landedAt[i] = busy && phase >= .8 ? 1 : 0;
  }

  /** What the board says. Missing rows are blank, long ones are cut. stagger: seconds between rows. lamps: which rows blink (default: the ones that call somebody). */
  setRows(rows, { stagger = .07, instant = false, lamps } = {}) {
    const { cols } = this; this.calls++; this.healAt = 0;
    for (let r = 0; r < this.rows; r++) {
      const line = [...(rows[r] || '')], lamp = lamps ? !!lamps[r] : /BOARDING|LAST CALL|FINAL|GO TO GATE/.test(rows[r] || '');
      for (let c = 0; c < cols; c++) { const i = r * cols + c, leaf = leafOf(line[c] || ' '); this.target[i] = leaf; if (instant) { this.#put(i, leaf, 0, 0, this.seconds); this.landedAt[i] = 0; } else this.#aim(i, leaf, r * stagger + c * .006 + hash01(i, this.calls, 1) * .09, 1 + (hash01(i, 7) - .5) * 2 * this.jitter); }
      this.state[(r * (cols + 1) + cols) * 4] = lamp ? 1 : 0;
    }
    this.stateTexture.needsUpdate = true;
  }
  /**
   * The board loses its place: some drums run a full turn, some stop on the wrong leaf, some leave one hanging half way. It
   * finds its text again after `seconds`. amount: share of the characters affected; row: only that row.
   */
  glitch({ amount = .3, seconds = 2.5, row = -1 } = {}) {
    this.calls++;
    for (let i = 0; i < this.count; i++) {
      if (row >= 0 && Math.floor(i / this.cols) !== row) continue; if (hash01(i, this.calls, 2) > amount) continue; const kind = hash01(i, this.calls, 3), pace = .72 + .5 * hash01(i, this.calls, 4), delay = hash01(i, this.calls, 5) * .35 * seconds;
      if (kind < .40) this.#aim(i, this.target[i], delay, pace * .8, 1); else if (kind < .78) this.#aim(i, 1 + Math.floor(hash01(i, this.calls, 6) * (N - 1)), delay, pace); else this.#aim(i, (this.target[i] + 1 + Math.floor(hash01(i, this.calls, 6) * 5)) % N, delay, pace, 0, .38 + .22 * hash01(i, this.calls, 7));
    }
    this.healAt = this.time + seconds; this.stateTexture.needsUpdate = true;
  }
  #heal() { this.healAt = 0; for (let i = 0; i < this.count; i++) this.#aim(i, this.target[i], hash01(i, this.calls, 8) * .5, 1 + (hash01(i, 7) - .5) * 2 * this.jitter); this.stateTexture.needsUpdate = true; }

  /** Once per frame with the game's clock in seconds. Reports landed and moving leaves to onFlap(landed, moving) while anything moves. */
  tick(time) {
    if (this.epoch === 0 && this.time === 0) this.epoch = time; const before = this.time - this.epoch, s = this.state; this.time = time; const now = time - this.epoch; this.uniforms.uNow.value = now;
    if (this.healAt && time >= this.healAt) this.#heal();
    let moving = 0, landed = 0;
    for (let i = 0, o = 0; i < this.count; i++, o += 4) {
      if (i && i % this.cols === 0) o += 4; const drops = s[o + 1]; if (!drops) continue; const t = (now - s[o + 2]) / s[o + 3]; if (t < 0) { moving++; continue; }      // a leaf lands at .8 of its turn
      const down = Math.min(Math.floor(t + .2), Math.floor(drops)); if (down > this.landedAt[i]) { landed += down - this.landedAt[i]; this.landedAt[i] = down; } if (t < drops) moving++;
    }
    const was = this.moving; this.moving = moving; if (this.onFlap && (moving || landed || was)) this.onFlap(landed, moving);
    if (!moving && !this.healAt && now > 600 && before > 0) this.#settle();
  }
  /** Start the board's own clock again while nothing moves, so that its times stay small enough for a shader. */
  #settle() { for (let i = 0; i < this.count; i++) { const o = (i + Math.floor(i / this.cols)) * 4, d = this.state[o + 1]; this.#put(i, (this.state[o] + Math.round(d)) % N, 0, 0, this.seconds); this.landedAt[i] = 0; } this.epoch = this.time; this.uniforms.uNow.value = 0; this.stateTexture.needsUpdate = true; }

  /** Light on the board: a colour (Color or [r, g, b], radiance of a white surface facing the room) or an ambient cube of 18 floats in world axes, as World.ambientAt() writes it. */
  setAmbient(a) {
    const A = this.uniforms.uAmb.value; if (a.length === 18) { for (let i = 0; i < 6; i++) A[i].fromArray(a, i * 3); return; }
    const c = a.isColor ? [a.r, a.g, a.b] : a, k = [1, 1, 1.75, .55, 1, 1]; for (let i = 0; i < 6; i++) A[i].set(c[0] * k[i], c[1] * k[i], c[2] * k[i]);                            // light comes mostly from the ceiling
  }
  /** Brightness of the strip lamp: 1 normal, 0 off. */
  setLamp(k) { const l = this.lamp; if (!l) return; const s = k * l.watts / l.length / (2 * Math.PI * Math.PI); this.uniforms.uStrip.value.set(l.y, l.z, l.length / 2, l.tilt); this.uniforms.uStripCol.value.set(l.color[0] * s, l.color[1] * s, l.color[2] * s); }
  /** What it will say once it has settled. */
  get text() { return Array.from({ length: this.rows }, (_, r) => Array.from(this.target.subarray(r * this.cols, (r + 1) * this.cols), i => DRUM[i]).join('')); }
  dispose() { this.gone = true; this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.material.dispose(); this.stateTexture.dispose(); this.blank.dispose(); this.grain.dispose(); this.print?.dispose(); }
}
