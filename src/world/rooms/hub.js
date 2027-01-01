// The rotunda. Everything in it is waiting for somebody: two departure boards that still try, nine clocks that agree, a telephone
// that rings, a bell on a desk where nobody sits and a computer that can be asked, and rain on the glass above the Machine.
//
// The building (pipeline/modules/hub.py) stands still and leaves anchors: `flipboard` (n 0 hangs over the way out at -x, 1 over the
// other), `clock4` (a lantern with four faces), `wallclock` (five, each with its city), `screen` (the monitor on the desk), `phone`,
// `bell`. Whatever is printed or glows is one mesh, all the hands are one, each board is one: four draw calls.
import * as THREE from 'three';
import { hash, rng } from '../../core/rng.js';
import { loadFonts, MONO } from '../../core/fonts.js';
import { LAYER } from '../../render/pipeline.js';
import { LIGHTING_GLSL } from '../../render/lighting.glsl.js';
import { NOISE_GLSL } from '../../render/passes.glsl.js';
import { DynamicProp } from '../dynamic.js';
import { FlipBoard } from '../flipboard.js';
import { text } from '../signart.js';
import * as lore from '../lore.js';

const CELL = 24, TURN = Math.PI * 2;
const HOUR = TURN * (3 + 14 / 60) / 12, MINUTE = TURN * 14 / 60, SECOND = TURN * 41 / 60;       // 3:14 and forty-one seconds
const QUIET = [25, 50], SHY = 16;   // seconds between two cascades; how much longer a board holds out for the player to look away
const HALL = 12.2;                  // metres from the middle: you have come in
const RING = 3.4;                   // seconds from one ring to the next
const LAMPS = .62;                  // what the lamps in the trough add to a board's own print, as light on a white sheet

/** What a board says when somebody comes back with one more crystal than last time. Thirty columns; the last row is always the way home. */
const GREETINGS = [
  ['', '', '', 'WELCOME BACK'],
  ['', '', 'THANK YOU', '', 'ONE ITEM HAS BEEN RETURNED'],
  ['', '', 'TWO ITEMS ARE WITH YOU', '', 'PLEASE HOLD ON TO THEM'],
  ['', '', 'THREE ITEMS ARE WITH YOU', '', 'THE OTHER TWO HAVE BEEN TOLD'],
  ['', '', 'ONE ITEM REMAINS', '', 'THE GATE IS STILL OPEN'],
  ['', '', 'ALL ITEMS ARE PRESENT', '', 'PLEASE RETURN TO THE MACHINE'],
];
/** In rows that fit on the white part of a board, broken after a comma if there is one. */
function fold(s, most = 30) { if (s.length <= most) return [s]; const k = s.indexOf(', ') + 1 || s.lastIndexOf(' ', most); return k > 0 ? [s.slice(0, k).trim(), ...fold(s.slice(k).trim(), most)] : [s.slice(0, most)]; }
/** Which line of the loudspeakers tells of which crystal, and the room it is in. */
const HINTS = [['baggage', 'hint_arrival'], ['dutyfree', 'hint_duty'], ['lounge', 'hint_layover'], ['security', 'hint_screening'], ['gate_inf', 'hint_departure']];

/* ================================================================ print ==================================================== */

const SHEET = 1024, MARGIN = 22;    // one sheet of artwork; rectangles are x, y, w, h in its pixels. Margin of what is on the monitor
const AT = { lantern: [0, 0, 448, 448], dial: [448, 0, 256, 256], plate: [704, 0, 320, 54], screen: [0, 448, 640, 404], black: [708, 308, 8, 8], red: [724, 308, 8, 8], pale: [740, 308, 8, 8] };
const PART = { paper: 0, opal: 1, screen: 2, lamp: 3, sky: 4 };

const VERT = /* glsl */`
in float aPart; in vec3 aLit; in vec4 aHand;      // aHand: across and along a second hand, seconds it is out of step, which way it twitches (0: not a hand)
out vec2 vUv; out vec3 vLit, vNrm, vWorld, vLocal; flat out int vPart;
uniform float uTime;
void main() {
  vec3 p = position; vUv = uv; vLit = aLit; vPart = int(aPart + .5);
  if (aHand.w != 0.) {                            // it tries, falls back, shivers, and stands where it stood
    float s = fract(uTime + aHand.z), a = ${SECOND.toFixed(5)} + aHand.w * .085 * smoothstep(0., .035, s) * exp(-s * 8.) * cos(s * 36.), c = cos(a), n = sin(a);
    p += vec3(normal.z, 0., -normal.x) * (aHand.x * c + aHand.y * n) + vec3(0., aHand.y * c - aHand.x * n, 0.);
  }
  vLocal = p; vNrm = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */`
precision highp float; precision highp int;
in vec2 vUv; in vec3 vLit, vNrm, vWorld, vLocal; flat in int vPart; layout(location = 0) out vec4 outColor;
uniform sampler2D tSheet; uniform float uTime; uniform vec4 uPower; uniform vec3 uShelf, uEyeLocal;       // uPower: tubes, accent lights, lightning, the bell of the telephone
uniform vec4 uLine[3], uCaret; uniform vec2 uTyped;       // the answer on the monitor, in pixels of the sheet: per line its top, bottom, width of a letter and the letters before it; the caret; letters typed so far, and whether somebody is typing
${NOISE_GLSL}${LIGHTING_GLSL}
float soft(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f); return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), f.x), mix(hash12(i + vec2(0., 1.)), hash12(i + 1.), f.x), f.y); }

// Low cloud over an airport at night, and the rain on the outer side of the pane. Seen from a lit hall a drop on dark glass is not
// transparent: it throws the light of the hall back down, from the edge that is turned towards the tubes.
vec3 oculus(vec2 q, float dist) {
  vec3 ray = normalize(vLocal - uEyeLocal); vec2 s = ray.xz / max(ray.y, .12); float r = length(q), px = dist * .0024;
  float cloud = .6 * soft(s * 1.7 + uTime * vec2(.021, .013)) + .4 * soft(s * 4.1 - uTime * vec2(.017, .029));
  vec3 sky = mix(vec3(.0046, .0060, .0088), vec3(.0150, .0125, .0105), cloud * cloud) + uPower.z * vec3(.50, .58, .72) * (.25 + cloud);
  float beat = fract(uTime / 3.1), red = smoothstep(.0, .12, beat) * smoothstep(.55, .35, beat); sky += vec3(.0105, .0009, .0006) * red * (.4 + .9 * cloud) * exp(-dot(s - vec2(-.62, .38), s - vec2(-.62, .38)) * 2.2);      // the light on top of the control tower, somewhere in the cloud
  vec3 hall = uPower.x * vec3(.20, .224, .21) + uShelf * .07 * smoothstep(3.4, .6, r); vec2 down = q / max(r, .001); float wet = 0., many = soft(q * 1.15 + 7.);
  { // Water finds the same ways down again and again. It sticks, gathers, lets go; what it leaves behind breaks up into beads.
    float n = 46., a = atan(q.y, q.x) / 6.2831853 * n, k = floor(a), h = hash12(vec2(k, 3.)), h2 = hash12(vec2(k, 11.)), w = 6.2831853 * r / n, T = uTime * (.05 + .13 * h) + h * 31.;
    float x = (a - k - .5) * w + w * .24 * (sin(r * (2.1 + 2.6 * h) + k * 2.3) + .45 * sin(r * 7.3 + k * 4.1)) - w * .3 * (h2 - .5), y = r * .8 - T - .14 * sin(T * 6.2831853), id = floor(y), f = y - id, on = step(.46, hash12(vec2(k, id)));
    float R = .0030 + .0034 * h2, thin = min(1., R * 2.2 / px), line = smoothstep(max(R, px * .8), 0., abs(x)), beads = smoothstep(.25, .8, soft(vec2(k * 5., r * 46.)));
    wet += on * (line * thin * smoothstep(.0, .75, f) * smoothstep(.84, .80, f) * (.17 + .62 * beads) + thin * smoothstep(1.3, .5, length(vec2(x / max(R * 1.5, px * .8), (f - .82) / .8 / max(R * 2.2, px * .8)))) * (.22 + .34 * h2)); }
  for (int i = 0; i < 2; i++) { // standing drops, large ones and fine ones, each lit from the side of the tubes; smaller than a pixel they only count for their area
    float s = i == 0 ? 11. : 27.; vec2 g = q * s + float(i) * 13.7, id = floor(g), f = g - id - .5; float h = hash12(id + 5.), h2 = hash12(id + 61.), life = fract(h2 + uTime * .007 * (.4 + h)), R = (i == 0 ? .0028 + .0050 * h * h : .0016 + .0022 * h) * smoothstep(0., .2, life) * smoothstep(1., .94, life);
    vec2 d = (f - (vec2(h, h2) - .5) * .6) / s / max(R, px * .6); wet += step(h2, .30 + .55 * many) * smoothstep(1.1, .7, length(d)) * (.12 + 1.1 * smoothstep(.0, .9, dot(d, down))) * min(1., 3.2 * R * R / (px * px)); }
  wet += .030 * many * soft(vec2(atan(q.y, q.x) * 38., r * 2.2));                                                                 // and a film over everything
  return sky * (1. - .5 * min(wet, 1.)) + hall * wet;
}
void main() {
  float dist = distance(cameraPosition, vWorld); vec3 n = normalize(vNrm), c;
  if (vPart == ${PART.sky}) c = oculus(vLocal.xz, dist);
  else {
    vec3 ink = texture(tSheet, vUv).rgb, light = vLit + pointDiffuse(vWorld, n, 0.); c = ink * light;
    if (vPart == ${PART.opal}) {                  // two bulbs behind milk glass, one of them tired
      vec2 p = (vUv * ${SHEET}. - vec2(224.)) / 216.; float lit = 1.30 * exp(-dot(p - vec2(0., .38), p - vec2(0., .38)) * .75) + .62 * exp(-dot(p + vec2(0., .42), p + vec2(0., .42)) * .9);
      c = ink * light * .5 + ink * ink * uPower.y * lit * vec3(1.02, .96, .84);
    } else if (vPart == ${PART.screen}) {          // the answer is on the sheet already; letters nobody has typed yet are held back
      vec2 p = vUv * ${SHEET}., q = step(uCaret.xy, p) * step(p, uCaret.xy + uCaret.zw);
      for (int i = 0; i < 3; i++) if (p.y > uLine[i].x && p.y < uLine[i].y && uLine[i].w + floor((p.x - ${AT.screen[0] + MARGIN}.) / uLine[i].z) >= uTyped.x) ink = vec3(.0030, .0070, .0194);
      ink = mix(ink, vec3(.39, .59, .87), q.x * q.y * max(uTyped.y, step(.5, fract(uTime * .83)))); c = vec3(.010) * light + ink * uPower.y * (.92 + .05 * sin(uTime * 47.) * sin(uTime * 3.1)) * .85;
    }
    else if (vPart == ${PART.lamp}) { float r = length(vUv - .5) * 2.; if (r > 1.) discard; c = vec3(.20, .020, .012) * light * (1.3 - r) + vec3(1., .13, .03) * uPower.w * (7. * exp(-r * r * 3.) + .8); }
  }
  outColor = vec4(min(c, vec3(60.)), dist);
}`;

/** Paint the sheet: a lantern face, a dial, the plates with the cities, and what the monitor on the desk shows. */
function paint(cities) {
  const c = document.createElement('canvas'); c.width = c.height = SHEET; const g = c.getContext('2d'), r = rng(1403), box = (col, [x, y, w, h]) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  g.fillStyle = '#101112'; g.fillRect(0, 0, SHEET, SHEET); box('#0b0b0c', AT.black); box('#a5160c', AT.red); box('#d8d5ca', AT.pale);
  const marks = (x, y, R, hour, long, minute) => { g.fillStyle = '#17181a'; for (let k = 0; k < 60; k++) { const five = k % 5 === 0, len = k % 15 === 0 ? long : five ? hour[1] : minute[1], w = five ? hour[0] : minute[0]; g.save(); g.translate(x, y); g.rotate(k * TURN / 60); g.fillRect(-w / 2, -R, w, len); g.restore(); } };
  // ---- the lantern: batons, no figures. What has flown into it over the years lies along the bottom of the glass.
  { const x = 224, y = 224, R = 216; g.fillStyle = '#f1ede0'; g.beginPath(); g.arc(x, y, R + 4, 0, 7); g.fill(); marks(x, y, R - 9, [15, 40], 54, [4.4, 14]); text(g, 'Meridian', x, y - 78, 19, { weight: 500, align: 'center', color: '#4a4943' });
    for (let k = 0; k < 26; k++) { const a = Math.PI / 2 + (r() + r() - 1) * .62, d = R - 3 - r() * r() * 15, s = 1.4 + r() * 2.6; g.save(); g.translate(x + Math.cos(a) * d, y + Math.sin(a) * d); g.rotate(r() * 6); g.fillStyle = `rgba(38,30,18,${.35 + r() * .4})`; g.beginPath(); g.ellipse(0, 0, s * 1.5, s, 0, 0, 7); g.fill(); g.restore(); }
    const v = g.createRadialGradient(x, y + 40, R * .5, x, y, R + 4); v.addColorStop(0, 'rgba(120,96,50,0)'); v.addColorStop(1, 'rgba(120,96,50,.26)'); g.fillStyle = v; g.beginPath(); g.arc(x, y, R + 4, 0, 7); g.fill(); }
  // ---- the five on the wall
  { const x = 576, y = 128, R = 122; g.fillStyle = '#e9e7df'; g.beginPath(); g.arc(x, y, R + 5, 0, 7); g.fill(); marks(x, y, R - 3, [5, 13], 13, [2, 7]); for (let k = 1; k <= 12; k++) { const a = k * TURN / 12; text(g, String(k), x + Math.sin(a) * 90, y - Math.cos(a) * 90 + 10.5, 29, { weight: 700, align: 'center', color: '#17181a' }); } text(g, 'Meridian', x, y + 40, 11, { weight: 500, align: 'center', color: '#55534c' }); }
  cities.forEach((s, k) => { const [x, y, w, h] = AT.plate; g.fillStyle = '#17181a'; g.fillRect(x, y + k * 60, w, h); text(g, s, x + w / 2, y + k * 60 + 38, 32, { weight: 500, align: 'center', color: '#e8e5da' }); });
  const lines = paintDesk(g, AT.screen, FIRST); return { c, lines };
}

/** One question so far. */
const FIRST = { asked: 1, question: 'WHERE IS THIS', answer: [] };
/**
 * What the monitor on the desk shows, at x, y, w, h of a canvas. The answer comes first: whoever asks stands at the counter, and the
 * counter hides the lower half. Returns where its letters are (see uLine); they stand in columns, so that the shader can count them.
 */
function paintDesk(g, [x, y, w, h], { asked, question, answer }) {
  const o = { family: MONO, weight: 700, color: '#dfe9f7' }, box = (c, a, b, p, q) => { g.fillStyle = c; g.fillRect(x + a, y + b, p, q); }, row = (a, b, at) => { text(g, a, x + MARGIN, y + at, 23, { ...o, weight: 400, color: '#9dbbe0' }); text(g, String(b), x + 290, y + at, 23, { ...o, color: '#eef4fb', max: w - 290 - MARGIN }); };
  box('#0a1426', 0, 0, w, h); box('#25436f', 0, 0, w, 40); box('#1c3357', MARGIN, 250, w - 2 * MARGIN, 2); text(g, 'INFORMATION', x + MARGIN, y + 28, 23, o); text(g, lore.TIME, x + w - MARGIN, y + 28, 23, { ...o, align: 'right' });
  row('Last question', question, 71); row('Questions today', asked, 294); row('Answered', asked - 1, 326); row('Asked by', 'YOU', 358); const lines = []; let base = y + 128, n = 0; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  for (const s of answer.length ? answer.slice(0, 3) : ['']) {
    const most = lines.length ? 30 : 54; g.font = `700 ${most}px ${MONO}`; const k = Math.min(1, (w - 2 * MARGIN) / (g.measureText('0').width * (s.length + 1))), size = most * k, cell = g.measureText('0').width * k; g.font = `700 ${size}px ${MONO}`; g.fillStyle = '#eef4fb';
    [...s].forEach((c, i) => g.fillText(c, x + MARGIN + i * cell, base)); lines.push({ top: base - size * .92, bottom: base + size * .3, cell, first: n, length: s.length, base, size }); n += s.length; base += 38;
  } return lines;
}

/** Collects the pieces of the printed mesh. Every piece is flat and faces along (nx, nz); offsets are across, up and out of its anchor. */
class Print {
  constructor() { this.P = []; this.N = []; this.T = []; this.K = []; this.H = []; this.I = []; this.patches = []; }
  vert(x, y, z, nx, ny, nz, u, v, part, hand = [0, 0, 0, 0]) { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.T.push(u, v); this.K.push(part); this.H.push(...hand); return this.K.length - 1; }
  /** Remember where a piece hangs, so that its light can be looked up again later. */
  patch(a, r, from) { this.patches.push({ x: a[0] + Math.sin(r) * .32, y: a[1], z: a[2] + Math.cos(r) * .32, nx: Math.sin(r), nz: Math.cos(r), from, to: this.K.length }); }
  uv(rect, s, t) { return [(rect[0] + rect[2] * s) / SHEET, (rect[1] + rect[3] * (1 - t)) / SHEET]; }
  quad(a, r, [ox, oy, out], w, h, rect, part) {
    const nx = Math.sin(r), nz = Math.cos(r), first = this.K.length;
    for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const x = ox + (s - .5) * w, y = oy + (t - .5) * h, [u, v] = rect ? this.uv(rect, s, t) : [s, t]; this.vert(a[0] + nz * x + nx * out, a[1] + y, a[2] - nx * x + nz * out, nx, 0, nz, u, v, part); }
    this.I.push(first, first + 1, first + 2, first, first + 2, first + 3); this.patch(a, r, first);
  }
  /** Round face; the artwork fills the square around it but for a margin of m. */
  disc(a, r, out, R, rect, m, part, n = 32) {
    const nx = Math.sin(r), nz = Math.cos(r), first = this.K.length, put = (x, y) => { const [u, v] = this.uv(rect, .5 + x * .5 * (1 - m), .5 + y * .5 * (1 - m)); this.vert(a[0] + nz * x * R + nx * out, a[1] + y * R, a[2] - nx * x * R + nz * out, nx, 0, nz, u, v, part); };
    put(0, 0); for (let i = 0; i < n; i++) put(Math.cos(i * TURN / n), Math.sin(i * TURN / n)); for (let i = 0; i < n; i++) this.I.push(first, first + 1 + i, first + 1 + (i + 1) % n); this.patch(a, r, first);
  }
  /** A pointer: outline across and along itself, before it is turned. twitch 0 pins it at `angle`. */
  hand(a, r, out, outline, colour, { angle = 0, late = 0, twitch = 0 } = {}) {
    const nx = Math.sin(r), nz = Math.cos(r), first = this.K.length, [u, v] = this.uv(AT[colour], .5, .5), c = Math.cos(angle), s = Math.sin(angle);
    for (const [x, y] of outline) { const px = twitch ? 0 : x * c + y * s, py = twitch ? 0 : y * c - x * s; this.vert(a[0] + nz * px + nx * out, a[1] + py, a[2] - nx * px + nz * out, nx, 0, nz, u, v, PART.paper, twitch ? [x, y, late, twitch] : undefined); }
    for (let i = 2; i < outline.length; i++) this.I.push(first, first + i - 1, first + i); this.patch(a, r, first);
  }
  /** The pane above the glass of the oculus: what is out there is worked out in the shader. */
  sky(R, rim, top, n = 48) { const first = this.vert(0, top, 0, 0, -1, 0, 0, 0, PART.sky); for (let i = 0; i < n; i++) this.vert(R * Math.cos(i * TURN / n), rim, R * Math.sin(i * TURN / n), 0, -1, 0, 0, 0, PART.sky); for (let i = 0; i < n; i++) this.I.push(first, first + 1 + i, first + 1 + (i + 1) % n); }
  geometry() {
    const g = new THREE.BufferGeometry(), add = (name, a, n) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), n)); add('position', this.P, 3); add('normal', this.N, 3); add('uv', this.T, 2); add('aPart', this.K, 1); add('aHand', this.H, 4);
    this.lit = new THREE.BufferAttribute(new Float32Array(this.K.length * 3), 3); this.lit.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aLit', this.lit); g.setIndex(this.I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 14); return g;
  }
}
/** Square of a second hand and its counterweight, for a face of radius R. */
const needle = R => [[-.010 * R, -.24 * R], [.010 * R, -.24 * R], [.007 * R, .88 * R], [-.007 * R, .88 * R]], weight = R => Array.from({ length: 10 }, (_, i) => [.052 * R * Math.cos(i * TURN / 10), -.26 * R + .052 * R * Math.sin(i * TURN / 10)]);

/** Copies of small props, placed by matrices, as one geometry a DynamicProp can use. */
function merge(parts) {
  let nv = 0, ni = 0; for (const [g] of parts) { nv += g.attributes.position.count; ni += g.index.count; }
  const P = new Float32Array(nv * 3), N = new Int8Array(nv * 4), T = new Float32Array(nv * 2), M = new Uint8Array(nv * 4), A = new Uint8Array(nv * 4), I = new Uint16Array(ni), p = new THREE.Vector3(), q = new THREE.Matrix3(); let v = 0, k = 0;
  for (const [g, m] of parts) {
    const a = g.attributes, count = a.position.count; q.getNormalMatrix(m);
    for (let i = 0; i < count; i++) { p.fromBufferAttribute(a.position, i).applyMatrix4(m).toArray(P, (v + i) * 3); p.fromBufferAttribute(a.normal, i).applyMatrix3(q).normalize(); N[(v + i) * 4] = p.x * 127; N[(v + i) * 4 + 1] = p.y * 127; N[(v + i) * 4 + 2] = p.z * 127; }
    T.set(a.uv.array, v * 2); M.set(a.mat.array, v * 4); A.set(a.ao.array, v * 4); for (let i = 0; i < g.index.count; i++) I[k++] = g.index.array[i] + v; v += count;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('mat', new THREE.BufferAttribute(M, 4)); g.setAttribute('ao', new THREE.BufferAttribute(A, 4, true)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}

/* ================================================================ a departure board ========================================= */

class Board {
  constructor(room, a) {
    this.room = room; this.n = a.n | 0; this.a = a; this.flip = new FlipBoard({ getAsset: room.lib.getAsset, shared: room.shared, width: (a.w || 5.6) - .012, height: (a.h || 1.9) - .012 });
    const m = this.flip.mesh; m.position.set(...a.p); m.rotation.y = a.r; room.group.add(m);
    this.pos = new THREE.Vector3(); this.face = new THREE.Vector3(); this.flights = []; this.cube = new Float32Array(18); this.sound = { pos: this.pos, gain: .85, count: 0 }; this.next = 0; this.back = 0; this.heard = 0;
  }
  attach(t) {
    const { room } = this, m = this.flip.mesh; m.updateMatrixWorld(true); this.pos.setFromMatrixPosition(m.matrixWorld); this.face.set(m.matrixWorld.elements[8], 0, m.matrixWorld.elements[10]).normalize(); const r = this.r = rng(hash(room.world.seed | 0, room.cell.cx, room.cell.cz, this.n, 0x51a9));
    this.flights = lore.flightsFor(room.ctx(), 99 + this.n, 7); this.back = 0; this.next = t + 6 + this.n * 9 + r() * 14; this.say(this.rows(), { instant: true }); this.hum = room.audio?.loop(`hub.board${this.n}`, 'boardIdle', { pos: this.pos, gain: .5 }); this.light();
  }
  detach() { this.hum?.stop(.8); this.hum = null; }
  rows() { return [...this.flights.map(f => lore.boardRow(f)), this.room.homeRow()]; }
  say(rows, o = {}) { if (this.room.calm) o.lamps = []; this.flip.setRows(rows, { stagger: .06, ...o }); this.heard = 0; }                   // calm: no blinking lamps beside the rows

  /** The first flight has gone, wherever it went; everything moves up. */
  depart() { const { r, flights } = this, w = lore.strangeness(this.room.ctx()); flights.shift(); flights.push(lore.makeFlight(r, w, new Set(flights.map(f => f.dest)), new Set(flights.map(f => f.remark)))); this.say(this.rows(), { stagger: .11 }); }
  turnOver(t) {
    const { r, room } = this, x = r();
    if (x < .46) this.depart(); else if (x < .76) { lore.mutateFlights(this.flights, r, lore.strangeness(room.ctx())); this.say(this.rows()); }
    else if (x < .92) { const p = lore.boardPhrase(r.int(0, lore.BOARD_PHRASES.length - 1)); this.say(p); this.back = t + 8 + r() * 5; } else this.flip.glitch({ amount: .85, seconds: 1.6 + r(), row: r.int(0, 6) });
    this.next = t + QUIET[0] + (QUIET[1] - QUIET[0]) * r();
  }
  /** Something to tell the person who is coming in. */
  greet(t, stage) { const g = GREETINGS[Math.min(stage, 5)], rows = Array.from({ length: 7 }, (_, k) => lore.centred(g[k] || '')); rows.push(this.room.homeRow()); this.say(rows, { stagger: .09 }); this.back = t + 13; this.next = this.back + 20; }

  update(t, s) {
    const { flip, room, sound } = this; flip.tick(t);
    if (flip.moving && t > this.heard) { this.heard = t + 1.7; sound.count = Math.min(80, flip.moving); if (sound.count > 2) room.audio?.play('flap', sound); }
    if (room.over) return;                                                       // the last thing it says is the last thing it says
    if (this.back) { if (t > this.back && !flip.moving) { this.back = 0; this.depart(); } return; }
    if (t < this.next || flip.moving) return;
    const e = s.camera.matrixWorld.elements, x = this.pos.x - e[12], y = this.pos.y - e[13], z = this.pos.z - e[14], d = Math.hypot(x, y, z);
    if (d > 44) { this.next = t + 5; return; }
    const watched = x * this.face.x + z * this.face.z < 0 && -(x * e[8] + y * e[9] + z * e[10]) > .60 * d; if (!watched || t > this.next + SHY) this.turnOver(t);
  }
  /** Light in the hall where the board hangs, plus its own lamps, which are too close to it for the hall to know about. */
  light() {
    const { cube, face, pos, room } = this, f = room.power.y * LAMPS; room.world.ambientAt(pos.x + face.x * .6, pos.y, pos.z + face.z * .6, cube);
    const side = Math.abs(face.x) > Math.abs(face.z) ? (face.x > 0 ? 0 : 3) : face.z > 0 ? 12 : 15; for (let i = 0; i < 3; i++) { const c = f * (1 - .035 * i); cube[side + i] += c; cube[6 + i] += c * 1.7; }
    this.flip.setAmbient(cube);
  }
}

/* ================================================================ the telephone, and the bell ================================ */

class Phone {
  constructor(room, a) { this.room = room; this.a = a; this.pos = new THREE.Vector3(); this.say = { pos: this.pos, gain: .9 }; this.handle = { pos: this.pos, radius: 1.45, verb: 'Answer', enabled: false, act: () => this.answer() }; this.reset(); }
  reset() { this.ringing = this.calls = 0; this.first = this.room.r.int(0, 4); this.next = -1; this.quiet(); }
  quiet() { this.handle.enabled = false; this.ringing = 0; try { this.burst?.stop(); } catch { /* it had just ended by itself */ } this.burst = null; }
  update(t, s, d) {
    const { room } = this; this.t = t;
    if (this.next < 0) { if (d < HALL) this.next = t + 38 + 30 * room.r(); return; }                                                          // it has all the time in the world, but not before you have come in
    if (!this.ringing) { if (t < this.next || room.over || !room.audio?.ctx) return; const P = s.player, near = Math.hypot(P.x - this.pos.x, P.z - this.pos.z); if (near < 3 || near > 26) { this.next = t + 4; return; } this.ringing = 6 + room.r.int(0, 3); this.at = t; this.handle.enabled = true; }
    if (t < this.at) return;
    if (--this.ringing <= 0) { this.quiet(); this.next = t + 80 + 90 * room.r(); return; }                                                     // whoever it was has given up, for now
    this.at = t + RING; this.ring();
  }
  /** The engine's own one-shot cannot be cut off, and a telephone falls silent the moment it is picked up: play its recording directly where that is possible. */
  ring() { const A = this.room.audio; if (typeof A.shot === 'function' && A.bank?.has?.('phone')) this.burst = A.shot('phone', { pos: this.pos, group: 'tone', ref: 2.5, wet: .6, gain: .9 }); else A.play('phoneRing', this.say); }
  answer() {
    if (!this.ringing) return; const { room } = this; this.quiet(); this.next = this.t + 110 + 110 * room.r(); if (room.answered) { this.calls++; room.answered(); return; } const left = HINTS.filter(([name]) => !room.takenIn?.(name)), id = !this.calls ? 'mother' : left.length ? left[(this.calls + this.first) % left.length][1] : 'all_five';
    this.calls++; room.tell(id, .9);
  }
}

/** The card beside it says: please ring once. */
class Bell {
  constructor(room, a) { this.room = room; this.a = a; this.pos = new THREE.Vector3(); this.handle = { pos: this.pos, radius: 1.75, verb: 'Ring once', enabled: false, act: () => this.ring() }; this.reset(); }
  reset() { this.rung = 0; this.due = 0; this.told = false; this.handle.verb = 'Ring once'; }
  ring() { this.rung++; this.handle.verb = 'Ring again'; this.sound(); if (this.rung === 1) this.room.tell('your_name', 2.6); else if (!this.told) this.due = this.t + 2.6; }
  update(t) { this.t = t; if (this.due && t > this.due) { this.due = 0; this.told = true; this.room.answerOnBoards(t); } }
  /** A call bell is not among the engine's sounds: a struck brass cup, a clapper, nothing else. */
  sound() {
    const A = this.room.audio, ctx = A?.ctx; if (!ctx || typeof A.shot !== 'function') return; let b = this.buffer;
    if (!b) { const sr = ctx.sampleRate, n = Math.floor(sr * 2.2), d = (b = this.buffer = ctx.createBuffer(1, n, sr)).getChannelData(0); for (const [f, a, k] of [[2637, .46, 2.4], [2649, .30, 2.1], [5290, .17, 4.6], [7430, .20, 6.2], [10960, .10, 11], [1190, .05, 30]]) for (let i = 0; i < n; i++) { const s = i / sr; d[i] += a * Math.exp(-s * k) * Math.sin(TURN * f * s) * Math.min(1, s * 1400); } }
    A.shot('', { buffer: b, pos: this.pos, ref: 2, wet: .7, gain: .5, group: 'set' });
  }
}

/** The computer on the information desk. Nobody sits there, but somebody answers, with two fingers. */
class Desk {
  constructor(room, a) { this.room = room; this.a = a; this.pos = new THREE.Vector3(); this.say = { pos: this.pos, gain: .7 }; this.lines = []; this.typed = this.count = 0; this.next = this.heard = 0; this.src = null; this.at = new THREE.Vector2(AT.screen[0], AT.screen[1]); }
  /** The page is on the sheet; nothing of the answer has been typed yet. */
  show(lines) { const u = this.room.mat.uniforms, l = lines.at(-1); this.lines = lines; this.count = l.first + l.length; this.typed = 0; u.uLine.value.forEach((v, k) => { const e = lines[k]; if (e) v.set(e.top, e.bottom, e.cell, e.first); else v.set(0, 0, 1, 0); }); this.caret(); }
  caret() {
    const u = this.room.mat.uniforms; let l = this.lines[0]; for (const e of this.lines) if (e.first <= this.typed) l = e;
    u.uCaret.value.set(AT.screen[0] + MARGIN + (this.typed - l.first) * l.cell + l.cell * .04, l.base - l.size * .76, l.cell * .86, l.size * .84); u.uTyped.value.set(this.typed, this.typed < this.count ? 1 : 0);
  }
  /** Only the part of the sheet that is on the monitor is painted again, and goes to the graphics card once; the letters appear in the shader. */
  write(answer) {
    const { room } = this, sheet = room.sheet, R = room.renderer; if (!sheet) return; const [x, y, w, h] = AT.screen; if (!this.src) { const c = document.createElement('canvas'); c.width = w; c.height = h; this.src = new THREE.CanvasTexture(c); }
    const c = this.src.image, lines = paintDesk(c.getContext('2d'), [0, 0, w, h], answer); for (const l of lines) { l.top += y; l.bottom += y; l.base += y; } sheet.image.getContext('2d').drawImage(c, x, y);      // kept up to date for a graphics card that loses its memory
    if (R?.copyTextureToTexture) R.copyTextureToTexture(this.src, sheet, null, this.at); else sheet.needsUpdate = true; this.show(lines); this.next = (room.time ?? 0) + .45; this.heard = 0;
  }
  update(t, P) {
    if (this.typed >= this.count || t < this.next) return; this.typed++; this.caret(); const h = hash(this.count, this.typed, 0x7e) % 100 / 100; this.next = Math.max(this.next, t - .1) + .045 + .085 * h * h; for (const l of this.lines) if (l.first === this.typed) this.next += .34;      // never quite even, and a pause before the next line
    if (t > this.heard) { this.heard = t + .8; this.say.gain = .55 * Math.min(1, 1.6 / Math.hypot(P.x - this.pos.x, P.z - this.pos.z)); this.room.audio?.play('typing', this.say); }                       // the engine has this sound as if in one's hands, so the distance is up to us
  }
  dispose() { this.src?.dispose(); }
}

/* ================================================================ the room ================================================== */

export default class Hub {
  constructor({ lib, shared, world, audio, renderer }) {
    this.lib = lib; this.shared = shared; this.world = world; this.audio = audio; this.renderer = renderer || lib.renderer; this.cell = null; this.stage = 0; this.seen = -1; this.over = false; this.calm = false; this.line = null; this.r = rng(0x314); this.group = new THREE.Group(); this.group.name = 'rotunda'; this.power = new THREE.Vector4(.55, 1, 0, 0);
    const def = lib.modules.get('hub'), all = t => (def ? def.anchors.filter(a => a.t === t) : []); this.def = def; this.cube = new Float32Array(18); this.turnAt = 0; this.eye = new THREE.Vector3();
    this.boards = all('flipboard').map(a => new Board(this, a)); this.list = [];
    this.buildPrint(all('clock4')[0], all('wallclock'), all('screen')[0], all('phone')[0]); this.buildHands(all('clock4')[0], all('wallclock'));
    if (all('phone')[0]) { this.phone = new Phone(this, all('phone')[0]); this.list.push(this.phone.handle); } if (all('bell')[0]) { this.bell = new Bell(this, all('bell')[0]); this.list.push(this.bell.handle); }
    /** deskAt: where one has to look to ask the computer something, in the world: the part of it that can be seen over the counter (null: there is none). answered: set by whoever knows better what is said when the receiver is lifted; without it the loudspeakers say one of the lines above. */
    this.desk = all('screen')[0] ? new Desk(this, all('screen')[0]) : null; this.deskAt = this.desk?.pos ?? null; this.answered = null;
    /** Resolves when everything is printed. Until then the boards and faces are blank, not missing. */
    this.ready = Promise.all([...this.boards.map(b => b.flip.ready), this.print(all('wallclock').map(a => a.city || ''))]).then(() => {}, e => console.warn('rotunda:', e.message));
  }
  get interactables() { return this.list; }
  ctx() { const c = this.cell; return { i: c ? c.cx : 0, row: c ? Math.round(c.cz / 4) : 0, lap: 0, seed: this.world.seed | 0 || 1, stage: this.stage }; }
  /** The one flight that is really there, and how many of the five things it is waiting for have been found. */
  homeRow() { return lore.boardRow({ time: lore.TIME, no: 'TI 314', dest: 'HOME', gate: '\u25c6', short: this.stage >= 5 ? 'GO TO GATE' : `${this.stage}/5` }); }

  /* ---- building it, once ---- */
  buildPrint(four, dials, screen, phone) {
    const p = this.made = new Print();
    if (four) for (let k = 0; k < 4; k++) { const r = four.r + k * Math.PI / 2, a = [four.p[0] + Math.sin(r) * four.b, four.p[1], four.p[2] + Math.cos(r) * four.b]; p.disc(a, r, .0050, four.rad + .001, AT.lantern, .02, PART.opal, 40); for (const o of [needle(four.rad), weight(four.rad)]) p.hand(a, r, .0205, o, 'red', { twitch: 1 }); }
    dials.forEach((a, k) => {
      p.disc(a.p, a.r, .0015, a.rad + .001, AT.dial, .02, PART.paper, 28); for (const o of [needle(a.rad), weight(a.rad)]) p.hand(a.p, a.r, .0155, o, 'red', { twitch: k === dials.length - 1 ? -1 : 1, late: k * .19 });      // the last of them, the one for here, twitches backwards
      if (a.plate) p.quad(a.p, a.r, [a.plate[0], a.plate[1], -.0126], .428, .072, [AT.plate[0], AT.plate[1] + k * 60, AT.plate[2], AT.plate[3]], PART.paper);
    });
    if (screen) { p.quad(screen.p, screen.r, [0, 0, .0015], screen.w, screen.h, AT.screen, PART.screen); p.quad(screen.p, screen.r + Math.PI, [0, 0, .039], screen.w, screen.h, AT.screen, PART.screen); }                                                                     // the same page on its back, for whoever asks: nobody gets behind the desk
    if (phone?.lamp) p.quad(phone.lamp, phone.r, [0, 0, .001], .017, .017, null, PART.lamp);
    p.sky(3.52, 7.50, 7.86);
    const v = value => ({ value }), blank = this.blank = new THREE.DataTexture(new Uint8Array([20, 20, 20, 255]), 1, 1); blank.needsUpdate = true; this.shelf = new THREE.Vector3();
    this.mat = new THREE.ShaderMaterial({ name: 'rotunda print', glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, toneMapped: false, fog: false, uniforms: { tSheet: v(blank), uTime: this.shared.uTime, uPower: v(this.power), uShelf: v(this.shelf), uEyeLocal: v(this.eye), uLine: v([0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 0))), uCaret: v(new THREE.Vector4()), uTyped: v(new THREE.Vector2()), uPt: this.shared.uPt, uPtCol: this.shared.uPtCol, uBeam: this.shared.uBeam ?? v(new THREE.Vector4()), uBeamDir: this.shared.uBeamDir ?? v(new THREE.Vector3(0, 0, 1)), uBeamCol: this.shared.uBeamCol ?? v(new THREE.Vector3()), uAmb: v(Array.from({ length: 6 }, () => new THREE.Vector3())) } });
    this.mesh = new THREE.Mesh(this.geo = p.geometry(), this.mat); this.mesh.layers.enable(LAYER.MIRROR); this.mesh.frustumCulled = false; this.group.add(this.mesh); this.patches = p.patches; this.lit = p.lit;
  }
  async print(cities) {
    if (![...document.fonts].some(f => f.family.replace(/["']/g, '') === 'Inter')) await loadFonts(this.lib.getAsset); if (this.gone) return;
    const { c, lines } = paint(cities), t = this.sheet = new THREE.CanvasTexture(c); this.desk?.show(lines); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; this.mat.uniforms.tSheet.value = t;
  }
  /** All hour and minute hands are real ones, a few millimetres thick. They belong together because they never have to move. */
  buildHands(four, dials) {
    try {
      const hour = this.lib.propGeometry('clock_hour'), minute = this.lib.propGeometry('clock_minute'), parts = [], home = four ? four.p : dials[0].p, m = (a, r, out, k, angle) => new THREE.Matrix4().makeTranslation(a[0] - home[0] + Math.sin(r) * out, a[1] - home[1], a[2] - home[2] + Math.cos(r) * out).multiply(new THREE.Matrix4().makeRotationY(r)).multiply(new THREE.Matrix4().makeRotationZ(-angle)).multiply(new THREE.Matrix4().makeScale(k, k, k));
      const pair = (a, r, out, k) => { parts.push([hour, m(a, r, out, k, HOUR)], [minute, m(a, r, out, k, MINUTE)]); };
      if (four) for (let k = 0; k < 4; k++) { const r = four.r + k * Math.PI / 2; pair([four.p[0] + Math.sin(r) * four.b, four.p[1], four.p[2] + Math.cos(r) * four.b], r, .0072, four.rad / .27); } for (const a of dials) pair(a.p, a.r, .0030, a.rad / .27);
      if (!parts.length) return; this.handGeo = merge(parts); this.hands = new DynamicProp(this.lib, this.handGeo, { def: this.def, contact: false }); this.hands.object.position.set(...home); this.group.add(this.hands.object); hour.dispose(); minute.dispose();
    } catch (e) { console.warn('rotunda: clocks without hands:', e.message); }
  }

  /* ---- arriving and leaving ---- */
  attach(cell) {
    if (this.cell) this.detach(); this.cell = cell; const g = this.group, at = [0, 0], place = (v, p) => { this.world.toWorld(cell, p[0], p[2], at); v.set(at[0], p[1], at[1]); }; g.position.set(cell.cx * CELL, 0, cell.cz * CELL); g.rotation.y = cell.rot || 0; this.world.group.add(g); g.updateMatrixWorld(true);
    this.levels(cell); const t = this.time ?? this.shared.uTime.value; for (const b of this.boards) b.attach(t); if (this.phone) { place(this.phone.pos, this.phone.a.p); this.audio?.bank?.want?.(/^phone$/); } if (this.bell) { place(this.bell.pos, this.bell.a.p); this.bell.handle.enabled = true; } if (this.desk) { place(this.desk.pos, this.desk.a.p); this.desk.pos.y += .06; }
    for (let k = 0; k < this.patches.length; k++) this.light(k); this.hands?.relight(this.world, true);
  }
  detach() { for (const b of this.boards) b.detach(); this.phone?.quiet(); if (this.bell) this.bell.handle.enabled = false; this.group.removeFromParent(); this.cell = null; }
  /** A new run: nobody has been here yet. */
  reset() { this.stage = 0; this.seen = -1; this.over = false; this.line = null; this.phone?.reset(); this.bell?.reset(); if (this.questions) { this.questions = 0; this.desk?.write(FIRST); } if (this.cell) for (const b of this.boards) { b.detach(); b.attach(this.time ?? 0); } }

  /* ---- while somebody is about ---- */
  levels(c) { const L = this.world.light, o = c.slot; if (!L || o === undefined) return; this.power.x = L[o + 1]; this.power.y = L[o + 3]; this.power.z = Math.min(this.world.flash || 0, 2) * (this.calm ? .2 : 1); const S = this.world.special?.hub; if (S) this.shelf.set(S[0], S[1], S[2]); }
  /** Look up the light on one printed thing again. */
  light(k) {
    const q = this.patches[k], c = this.cell, cube = this.cube, x = q.x * c.cos + q.z * c.sin + c.cx * CELL, z = q.z * c.cos - q.x * c.sin + c.cz * CELL, nx = q.nx * c.cos + q.nz * c.sin, nz = q.nz * c.cos - q.nx * c.sin, a = this.lit.array; this.world.ambientAt(x, q.y, z, cube);
    const X = nx >= 0 ? 0 : 3, Z = nz >= 0 ? 12 : 15; for (let i = 0; i < 3; i++) { const e = nx * nx * cube[X + i] + nz * nz * cube[Z + i]; for (let v = q.from; v < q.to; v++) a[v * 3 + i] = e; }
    this.lit.needsUpdate = true;
  }
  /** Have the loudspeakers say a line, in a moment. They finish what they are saying first, and after a while it is no longer an answer. */
  tell(id, delay) { this.line = { id, at: this.time + delay, until: this.time + delay + 20 }; }
  /**
   * Somebody has asked the desk. `answer` is what messages.desk() returns: { asked, question, answer: [line, …] }. It is typed on the
   * monitor, letter by letter, and for a while both boards say it as well, in rows that can be read from across the hall.
   */
  ask(answer) {
    this.questions = (this.questions | 0) + 1; this.desk?.write(answer); if (this.over) return; const rest = answer.answer.slice(1).flatMap(s => fold(s)), say = [answer.question, '', ...fold(answer.answer[0] || ''), ...(rest.length ? ['', ...rest] : [])];
    const rows = Array(7).fill(''); say.slice(0, 7).forEach((s, k) => { rows[Math.max(0, (7 - say.length) >> 1) + k] = lore.centred(s); }); rows.push(this.homeRow()); const t = this.time ?? 0; for (const b of this.boards) { b.say(rows, { stagger: .09 }); b.back = t + 15; b.next = b.back + 20; }
  }
  answerOnBoards(t) { const rows = Array.from({ length: 8 }, (_, k) => lore.centred(['', '', '', 'WE HEARD YOU', 'THE FIRST TIME'][k] || '')); for (const b of this.boards) { b.say(rows); b.back = t + 9; } }

  update(dt, t, s) {
    const c = this.cell; this.time = t; if (!c) return; const calm = !!s.reduceFlashing; if (calm !== this.calm) { this.calm = calm; for (const b of this.boards) b.say(b.flip.text); } this.takenIn = s.takenIn; const P = s.player, x = P.x - c.cx * CELL, z = P.z - c.cz * CELL, d = Math.hypot(x, z); this.levels(c);
    const e = s.camera.matrixWorld.elements, ex = e[12] - c.cx * CELL, ez = e[14] - c.cz * CELL; this.eye.set(ex * c.cos - ez * c.sin, e[13], ex * c.sin + ez * c.cos);
    // ---- the boards keep count
    const stage = s.stage | 0; if (stage !== this.stage) { this.stage = stage; if (!this.over) for (const b of this.boards) if (!b.back) b.say(b.rows()); }
    if (s.state === 'surge' && !this.over) { this.over = true; this.phone?.quiet(); for (const b of this.boards) b.flip.glitch({ amount: 1, seconds: 7 }); }                 // for once everything departs
    if (s.state === 'open' && this.over !== 'home') { this.over = 'home'; for (const b of this.boards) b.say(lore.homeRows(), { stagger: .16 }); }
    if (d < HALL && this.seen < stage && !this.over) { this.seen = stage; let best = null, most = -1e9; for (const b of this.boards) { const f = (P.x - b.pos.x) * b.face.x + (P.z - b.pos.z) * b.face.z; if (f > most) { most = f; best = b; } } best?.greet(t, stage); }
    for (const b of this.boards) b.update(t, s);
    // ---- light changes slowly here; one thing is looked up again per frame
    if (d < 40) { const n = this.patches.length + this.boards.length, k = this.turnAt = (this.turnAt + 1) % n; if (k < this.patches.length) this.light(k); else this.boards[k - this.patches.length].light(); this.hands?.relight(this.world); }
    const l = this.line; if (l && t > l.at) { if (!this.audio || this.over || t > l.until || this.audio.announce({ id: l.id })) this.line = null; else l.at = t + .5; }
    this.phone?.update(t, s, d); this.bell?.update(t); this.desk?.update(t, P); this.power.w = this.phone?.ringing ? (this.calm ? .5 : Math.max(0, Math.sin(t * 9))) : 0;
  }

  dispose() {
    if (this.cell) this.detach(); this.gone = true; for (const b of this.boards) b.flip.dispose(); this.geo.dispose(); this.mat.dispose(); this.blank.dispose(); this.sheet?.dispose(); this.desk?.dispose(); this.hands?.dispose(); this.handGeo?.dispose(); if (this.bell) this.bell.buffer = null; this.list.length = 0; this.group.clear();
  }
}
