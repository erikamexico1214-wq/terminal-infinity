// The machine that buys. It stands in the same rotunda as the Machine and is its opposite in everything: it is cold, it is new, it knows
// what things cost, and it is never busy.
//
// The casing is furniture of the rotunda (src/world/extras.js, pipeline/kit/props_exchange.py) and its screen and sign belong to the sign
// system (src/world/exchangeart.js). Here is what moves and glows: the glass with the rates behind it, the hatch, the lamp over the tray,
// the slip, the stones on their way into it, and everything it thinks. As in machine.js all of it is a function of the seconds since
// something started. Without a renderer it does all of its thinking and none of its drawing.
//
// What changes hands: BUY shows what it would pay, and one digit of it never settles. SELL is empty, until it has something.
import * as THREE from 'three';
import { LAYER } from '../render/pipeline.js';
import { LIGHTING_GLSL } from '../render/lighting.glsl.js';
import { hash01 } from '../core/rng.js';
import { DynamicProp } from '../world/dynamic.js';
import { grainTexture } from '../world/grain.js';
import { boardPrint, exchangeWords, slipPrint } from '../world/exchangeart.js';
import { CRYSTALS, CrystalView } from './crystals.js';
import { ROOM_VERT, ROOM_FRAG, Surroundings, clamp, lerp, smooth, damp, bump, easeIn, easeOut, easeInOut } from './fx_common.js';

/** Seconds. each: from one stone to the next; the rest counts from the moment a stone leaves the hand, `paid` and `sold` from the last one. The hatch takes a stone at `take`, and by `gone` nothing of it shines any more. */
export const SALE = { lead: .30, each: .95, touch: .36, take: .50, gone: .80, shut: .93, paid: .45, sold: 1.75 };
/** In metres, in the casing's own frame: origin on the floor, front = +z. The numbers are those of AT in pipeline/kit/props_exchange.py. */
const PLACE = { glass: [0, 1.512, .2343, .898, .552], board: [-.246, 1.512, .380, .520], hatch: [0, 1.168, .205], tray: [0, 1.0375, .271], slot: [.290, .952, .3392], stand: 1.02 };
const COLS = 8, ROWS = 5, CELL_X = [-.3880, -.3585, -.3170, -.2875, -.2060, -.1750, -.1440, -.1130], ROW_Y = k => 1.6600 - k * .0795, LOZENGE = -.4215;      // where the digits are on the glass
const RATES = ['31.40', '14.03', '88.15', '03.14', '47.20'], RESTLESS = 2;       // what it pays, in something it does not name, and the row that cannot make up its mind
const SEG = { 0: 63, 1: 6, 2: 91, 3: 79, 4: 102, 5: 109, 6: 125, 7: 7, 8: 127, 9: 111, '-': 64, ' ': 0 }, POINT = 128;                // bits: top, upper right, lower right, bottom, lower left, upper left, middle; the point
const OPEN = 1.32, THINK = .85, STEPS = 4, KEPT = 7;          // radians of the open hatch; seconds per thought, and how many; how long it talks about what one has kept
const COLD = [.46, .74, 1.0], RED = [1, .07, .03];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _c = [0, 0];

/* ================================================================ glass, lamps, paper ======================================== */

const PART = { glass: 0, lamp: 1, slip: 2, deep: 3 };
const VERT = /* glsl */`
in float aPart; out vec3 vLocal, vNrm, vWorld; out vec2 vUv; flat out int vPart; flat out vec3 vEye; uniform float uSlip;
${ROOM_VERT}
void main() {
  vec3 p = position, n = normal; vPart = int(aPart + .5); vUv = uv;
  if (vPart == ${PART.slip}) { float s = uv.y * uSlip, a = s * s * 46.; p = vec3(position.x, position.y - .5 * a * s, position.z + s * (1. - .18 * a)); n = normalize(vec3(0., 1., .9 * a)); vUv.y = s / .110; }      // paper that has just come round a roller and still wants to go on
  vLocal = p; vec4 w = modelMatrix * vec4(p, 1.); vWorld = w.xyz; vNrm = mat3(modelMatrix) * n; vEye = transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz); room(); gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vLocal, vNrm, vWorld; in vec2 vUv; flat in int vPart; flat in vec3 vEye; layout(location = 0) out vec4 outColor;
uniform sampler2D tCellsOf, tPrint, tSlip, tGrain; uniform vec3 uLamp, uSelf; uniform float uLed, uDeep; uniform vec4 uLozenge[${ROWS}]; uniform vec3 uAmbLo[6], uAmbHi[6];
${ROOM_FRAG}${LIGHTING_GLSL}
const float CX[${COLS}] = float[${COLS}](${CELL_X.map(v => v.toFixed(4)).join(', ')}); const vec2 DIGIT = vec2(.0098, .0232);     // half a digit, middle line to middle line
float bar(vec2 p, vec2 a, vec2 b, float r) { vec2 d = b - a, q = p - a; float t = clamp(dot(q, d) / dot(d, d), .085, .915); q -= d * t; return r - (abs(q.x) + abs(q.y)) * .62 - length(q) * .42; }          // mitred ends, as diffusers are moulded
/** Seven segments and a point around the origin. x: how much of what is lit covers this pixel, y: the same of all of them, lit or not. */
vec2 digit(vec2 p, int bits, float aa) {
  const vec2 P[6] = vec2[6](vec2(-1., 1.), vec2(1., 1.), vec2(1., 0.), vec2(1., -1.), vec2(-1., -1.), vec2(-1., 0.)); p.x -= p.y * .105; vec2 s = vec2(0.); const float r = .0031;
  for (int k = 0; k < 7; k++) { vec2 a = k == 6 ? P[5] : P[k], b = k == 6 ? P[2] : P[(k + 1) % 6]; if (k == 0) { a = P[0]; b = P[1]; } float c = smoothstep(-aa, aa, bar(p, a * DIGIT, b * DIGIT, r)); s.y = max(s.y, c); if ((bits >> k & 1) == 1) s.x = max(s.x, c); }
  float c = smoothstep(-aa, aa, .0036 - length(p - vec2(.0190, -.0238))); s.y = max(s.y, c); if ((bits >> 7 & 1) == 1) s.x = max(s.x, c); return s;
}
float gem(vec2 p, float r, float aa) { return smoothstep(-aa, aa, r - abs(p.x) * 1.35 - abs(p.y)); }
/** A finger that was put down here once: ridges, and the grease between them. */
float finger(vec2 p, vec2 at, float turn, float px) { p -= at; float c = cos(turn), s = sin(turn); p = vec2(c * p.x + s * p.y, c * p.y - s * p.x); float d = length(p / vec2(.0072, .0100)); if (d > 1.) return 0.; float r = length((p - vec2(0., -.002)) * vec2(1., .72)) + .0011 * sin(p.x * 420.) * sin(p.y * 300. + 1.); return (1. - d * d) * mix(.5, .5 + .5 * cos(r * 6.2832 / .00062), smoothstep(.0004, .0001, px)); }
/** The moving lights mirrored in the glass, except for its own, which is not a lamp but only stands for what the front gives off. */
vec3 lampsIn(vec3 V, vec3 N, float rough) { vec3 sum = vec3(0.); float a = rough * rough; a *= a; for (int i = 0; i < NUM_PT; i++) { vec3 d = uPt[i].xyz - vWorld; float r2 = dot(d, d); if (uPt[i].w <= 0. || distance(uPt[i].xyz, uSelf) < .1) continue; float h = max(dot(N, normalize(d * inversesqrt(r2) + V)), 0.), q = h * h * (a - 1.) + 1.; sum += uPtCol[i] * .01 * a / (q * q) / (r2 + .06); } return sum; }
void main() {
  float dist = length(cameraPosition - vWorld); vec3 V = (cameraPosition - vWorld) / dist, N = normalize(vNrm), col = vec3(0.); if (vPart == ${PART.slip} && !gl_FrontFacing) N = -N;
  vec3 W = N * N, amb = vec3(0.); for (int i = 0; i < 3; i++) { int k = i * 2 + (N[i] >= 0. ? 0 : 1); amb += W[i] * mix(uAmbLo[k], uAmbHi[k], smoothstep(.5, 1.6, vLocal.y)); } amb += pointDiffuse(vWorld, N, 0.);
  if (vPart == ${PART.glass}) {
    float px = dist * .0011, aa = max(.0005, px); vec3 ray = normalize(vLocal - vEye); vec2 back = ray.xy / max(-ray.z, .2), p = vLocal.xy, q = p + back * .007; vec3 lit = vec3(0.);           // the board sits 7 mm behind the glass
    if (p.x < ${(PLACE.board[0] + PLACE.board[2] / 2).toFixed(4)}) {
      vec2 uv = (p - vec2(${(PLACE.board[0] - PLACE.board[2] / 2).toFixed(4)}, ${(PLACE.board[1] - PLACE.board[3] / 2).toFixed(4)})) / vec2(${PLACE.board[2].toFixed(3)}, ${PLACE.board[3].toFixed(3)}), rows = vec2((${ROW_Y(0).toFixed(4)} - q.y) / .0795 + .5, 0.); int row = int(floor(rows.x)); float print = texture(tPrint, uv, -.4).a; col += print * (amb * .55 + uLed * vec3(.05, .012, .010));
      if (row >= 0 && row < ${ROWS}) {
        float y = q.y - (${ROW_Y(0).toFixed(4)} - float(row) * .0795), ghost = 0.; int near = 0; for (int c = 1; c < ${COLS}; c++) if (abs(q.x - CX[c]) < abs(q.x - CX[near])) near = c;
        for (int c = max(near - 1, 0); c <= min(near + 1, ${COLS - 1}); c++) { vec4 d = texelFetch(tCellsOf, ivec2(c, row), 0); vec2 e = vec2(q.x - CX[c], y), s = digit(e, int(d.r * 255. + .5), aa); float on = d.b > .5 ? 0. : s.x; if (d.b > .5) { float a = gem(e, .0165, aa) * d.b; on = .42 * a * (.75 + .25 * smoothstep(.02, .0, length(e))); }
          lit += uLed * d.g * ${'vec3(1., .050, .016)'} * (on * 4.4 + .030 * exp(-dot(e, e) / .0005) * float(int(d.r * 255. + .5) != 0)); ghost = max(ghost, s.y); }
        col += ghost * amb * vec3(.030, .010, .009); vec2 e = vec2(q.x - ${LOZENGE.toFixed(4)}, y); float a = gem(e, .0130, aa); vec4 L = uLozenge[row]; lit += L.rgb * uLed * (L.a * (a * 1.7 + .05 * exp(-dot(e, e) / .0004))) + a * L.rgb * amb * .04;
      }
      float dots = smoothstep(.0002, -.0002 - px, length(fract(q / .0031) * .0031 - .00155) - .00105); col += lit * mix(1., .82 + .36 * dots, smoothstep(.0012, .0004, px));          // every segment is a row of lamps behind a diffuser
    }
    // ---- black glass: what is in front of it, and the hands that were on it
    vec2 g = p * 1.7; vec3 grain = texture(tGrain, g).rgb, fine = texture(tGrain, p * 9.).rgb; float f = finger(p, vec2(-.4085, 1.545), .4, px) + .8 * finger(p, vec2(-.2385, 1.462), -.3, px) + finger(p, vec2(-.0485, 1.338), .5, px) + .7 * finger(p, vec2(-.0435, 1.366), .2, px) + .6 * finger(p, vec2(-.339, 1.382), -.1, px) + .5 * finger(p, vec2(.4415, 1.402), .1, px) + .5 * finger(p, vec2(-.155, 1.302), .7, px);
    float wiped = smoothstep(.46, .78, grain.r + .25 * sin(p.x * 9. + p.y * 21.)) * smoothstep(1.78, 1.30, p.y), smear = clamp(.75 * f + .34 * wiped * fine.g, 0., 1.), nv = clamp(dot(N, V), 0., 1.), F = .042 + .958 * pow(1. - nv, 5.); vec3 R = reflect(-V, N);
    col += lamps(roomAt(vWorld - uCellPos, R, .25 + 3. * smear)) * F * (1. - .25 * smear) + lampsIn(V, N, .09 + .3 * smear) + amb * (.0035 + .030 * smear + .005 * fine.g);
  } else if (vPart == ${PART.lamp}) { vec2 e = abs(vUv - .5) * 2.; col = uLamp * (1. - .55 * e.y * e.y) * (1. - .6 * smoothstep(.9, 1., e.x)) + amb * .25; }
  else if (vPart == ${PART.slip}) { col = texture(tSlip, vec2(vUv.x, 1. - vUv.y)).rgb * (amb + uLamp * .05) * .9; }
  else { float x = vUv.x * 2. - 1.; col = vec3(.42, .66, 1.) * (amb * .05 + uDeep * vUv.y * vUv.y * (1. - .7 * x * x)); }
  outColor = vec4(min(col, vec3(40.)), dist);
}`;
/** One small mesh: the pane, the lamp over the tray, seven pieces of slip, and a light a long way down the chute. */
function surfaces() {
  const P = [], N = [], U = [], A = [], I = [], quad = (part, [x, y, z], w, h, n = [0, 0, 1]) => { const k = P.length / 3; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { P.push(x + (u - .5) * w, y + (v - .5) * h, z); N.push(...n); U.push(u, v); A.push(part); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const [gx, gy, gz, gw, gh] = PLACE.glass; quad(PART.glass, [gx, gy, gz], gw, gh); quad(PART.lamp, [0, 1.2115, .2062], .330, .0085); quad(PART.deep, [0, 1.0865, .004], .300, .090);
  for (let j = 8; j < 12; j++) { const back = j > 9; P[j * 3 + 1] = back ? 1.0330 : 1.0515; P[j * 3 + 2] = back ? .006 : .192; N[j * 3 + 1] = 1; N[j * 3 + 2] = 0; }      // it lies on the floor of the chute: whoever looks in looks down
  const [sx, sy, sz] = PLACE.slot, rows = 7, k = P.length / 3; for (let j = 0; j <= rows; j++) for (const u of [0, 1]) { P.push(sx + (u - .5) * .086, sy, sz); N.push(0, 1, 0); U.push(u, j / rows); A.push(PART.slip); } for (let j = 0; j < rows; j++) { const a = k + j * 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); for (const [n, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['aPart', A, 1]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); g.setIndex(I); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.3, .2), .8); return g;
}
/** Something printed, w x h millimetres, `k` pixels each. */
function printed(w, h, k, draw) { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d'); g.scale(k, k); draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/* ================================================================ the machine ================================================ */

export class Exchange {
  constructor({ lib, shared, renderer } = {}) {
    this.object = new THREE.Group(); this.object.name = 'exchange'; this.object.visible = false; this.onEvent = null; this.key = null; this.pos = new THREE.Vector3(); this.at = new THREE.Vector3(); this.tray = new THREE.Vector3(); this.inverse = new THREE.Matrix4();
    /** 1 is as usual. Whoever turns the building off turns this down as well, like Machine.dim. */ this.dim = 1;
    this.light = { pos: new THREE.Vector3(), color: new THREE.Vector3(), radius: 4.2 }; this.cells = new Uint8Array(COLS * ROWS * 4); this.lozenge = CRYSTALS.map(c => new THREE.Vector4(...c.color.map(v => v ** 1.5), .5)); this.flyers = []; if (renderer) this.#build(lib, shared); this.reset();
  }
  #build(lib, shared) {
    const v = x => ({ value: x }); this.room = new Surroundings(lib); this.grain = grainTexture(); const t = this.digits = new THREE.DataTexture(this.cells, COLS, ROWS); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true;
    this.print = printed(380, 520, 1.8, g => boardPrint(g, [(CELL_X[1] + CELL_X[2]) / 2, (CELL_X[5] + CELL_X[6]) / 2].map(x => (x - PLACE.board[0] + PLACE.board[2] / 2) * 1000))); this.paper = printed(86, 110, 3, slipPrint);
    this.u = { tCells: shared.tCells, tCellsOf: v(t), tPrint: v(this.print), tSlip: v(this.paper), tGrain: v(this.grain), uLamp: v(new THREE.Vector3()), uSelf: v(this.light.pos), uLed: v(1), uDeep: v(0), uSlip: v(0), uLozenge: v(this.lozenge), uPt: shared.uPt, uPtCol: shared.uPtCol, uAmb: v(Array.from({ length: 6 }, () => new THREE.Vector3())), ...this.room.u };
    this.mat = new THREE.ShaderMaterial({ name: 'exchange', glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: VERT, fragmentShader: FRAG }); this.mat.uniforms = this.u; this.geo = surfaces();
    for (const layer of [LAYER.WORLD, LAYER.MIRROR]) { const m = new THREE.Mesh(this.geo, this.mat); m.layers.set(layer); this.object.add(m); }
    this.hatch = new DynamicProp(lib, 'exchange_hatch', { contact: false }); this.hatch.object.position.fromArray(PLACE.hatch); this.object.add(this.hatch.object);
    this.flyers = CRYSTALS.map(({ id }) => { const c = new CrystalView(id, { lib, shared, room: this.room }); c.frame = new THREE.Matrix4(); c.object.visible = false; this.object.add(c.object); return c; });
  }
  reset() {
    this.state = 'idle'; this.screen = { page: 'idle' }; this.dirty = true; this.ids = []; this.job = null; this.t = 0; this.kept = 0; this.swing = 0; this.swingV = 0; this.slip = 0; this.slipGoal = 0; this.glow = .35; this.joy = 0; this.rush = 0; this.shown = ''; this.had = [false, false, false, false, false]; this.dim = 1; this.light.color.set(0, 0, 0);
    for (const f of this.flyers) { f.reset(); f.object.visible = false; } this.board(0, 0, false);
  }
  emit(name, data = {}) { this.onEvent?.(name, data); }
  /** Something is going on that must not be interrupted. */
  get moving() { return this.state === 'buying'; }
  #say(screen) { this.screen = screen; this.dirty = true; }
  /** What its screen says, in sentences. */
  words() { return exchangeWords(this.screen); }

  /** Stands where the anchor `exchange` of that cell is; place(null) hides it. */
  place(world, cell, anchor) {
    const key = cell && anchor ? `${cell.cx},${cell.cz}` : null; this.object.visible = !!key; if (key === this.key) return; this.key = key; if (!key) return;
    const [x, y, z] = anchor.foot || [anchor.p[0], 0, anchor.p[2]], p = world.toWorld(cell, x, z, _c), g = this.object; g.position.set(p[0], y, p[1]); g.rotation.set(0, (anchor.r || 0) + (cell.rot || 0), 0); g.updateMatrix(); g.updateMatrixWorld(true); this.inverse.copy(g.matrixWorld).invert(); this.again = true;
    this.pos.fromArray(PLACE.hatch).add(_v.set(0, -.06, .02)).applyMatrix4(g.matrixWorld); this.at.set(0, 0, PLACE.stand).applyMatrix4(g.matrixWorld); this.tray.set(PLACE.tray[0], PLACE.tray[1] + .045, PLACE.tray[2]).applyMatrix4(g.matrixWorld); this.light.pos.set(.02, 1.31, .62).applyMatrix4(g.matrixWorld);
  }
  /** Standing within arm's length of the front and looking at it: at the hatch, the screen or the rates. */
  canInteract(camera) {
    if (!this.key || this.state === 'buying') return false; _v.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.inverse); if (_v.z < .42) return false; _w.set(clamp(_v.x, -.42, .42), clamp(_v.y, .98, 1.70), .25).sub(_v); const d = _w.length(); if (d > 2.0) return false;
    const e = camera.matrixWorld.elements; _a.set(-e[8], -e[9], -e[10]).transformDirection(this.inverse); return _a.dot(_w) / d > .82;
  }

  /** Show what is in the hand and ask. @param ids numbers of the crystals */
  offer(ids) { if (this.state === 'buying' || !ids.length) return; this.state = 'offer'; this.ids = [...ids]; this.t = 0; this.kept = 0; this.#say({ page: 'offer', ids: this.ids, step: 0 }); }
  /** Whoever asked has thought better of it. */
  refuse() { if (this.state !== 'offer') return; this.state = 'idle'; this.t = 0; this.kept = KEPT; this.#say({ page: 'kept' }); }
  /** Take them out of the hand one after the other. @param from where that hand is, world; it is read again for every stone. Returns the seconds until it has the last one. */
  buy(ids, from) {
    if (this.state === 'buying' || !ids.length) return 0; this.state = 'buying'; this.ids = [...ids]; this.t = 0; this.kept = 0; this.job = { n: -1, t: 0, from, taken: false, paid: false, start: new THREE.Vector3(), spin: 0 }; return SALE.lead + SALE.each * (ids.length - 1) + SALE.gone;
  }

  /** @param ctx { player: Vector3 on the floor, camera, calm, world }; with a world given it keeps its reflections up to date by itself */
  update(t, dt, { player = null, camera = null, calm = false, world = null } = {}) {
    if (!this.key) { this.light.color.set(0, 0, 0); return; }
    this.t += dt; this.near = player ? smooth(5, 1.6, Math.hypot(player.x - this.at.x, player.z - this.at.z)) : 0; let open = 0, want = .30 + .25 * this.near;
    if (this.kept > 0 && (this.kept -= dt) <= 0) this.#say({ page: 'idle' });
    if (this.state === 'offer') { want = 1; const step = Math.min(STEPS, Math.floor(this.t / THINK)); if (step !== this.screen.step) this.#say({ page: 'offer', ids: this.ids, step }); }
    if (this.state === 'buying') open = this.#buying(t, dt, calm); else if (this.state === 'sold') want = .55;
    // ---- a flap on a spring, with something behind it that is stronger
    const steps = Math.max(1, Math.ceil(dt / .008)), h = dt / steps; for (let i = 0; i < steps; i++) { this.swingV += ((open * OPEN - this.swing) * 900 - this.swingV * 34) * h; this.swing += this.swingV * h; if (this.swing < 0) { this.swing = 0; this.swingV = Math.abs(this.swingV) * .28; } }
    this.slip = this.slipGoal ? Math.min(this.slipGoal, this.slip + dt * .055) : 0; this.joy *= Math.exp(-dt * 2.6); this.glow = damp(this.glow, this.state === 'buying' ? 1.15 : want, 4, dt); this.board(t, dt, calm);
    // ---- what it does to the room: little. Blue from the screen, red from the rates, and for a moment the colour of what it takes
    const L = this.light, k = this.dim, c = this.job?.color; for (let i = 0; i < 3; i++) L.color.setComponent(i, k * (COLD[i] * (.17 + .15 * this.glow) + RED[i] * (.060 + .060 * this.rush) + (c ? c[i] * this.joy * (calm ? .08 : .17) : 0)));
    if (!this.mat) return; const u = this.u; u.uLamp.value.fromArray(COLD).multiplyScalar(k * (.5 + 4.6 * this.glow)); u.uLed.value = k; u.uDeep.value = k * 2.2 * smooth(.2, 1, this.swing); u.uSlip.value = this.slip;
    this.hatch.object.rotation.x = this.swing; this.hatch.object.updateMatrixWorld(true); _v.setFromMatrixPosition(this.object.matrixWorld); if (world) { this.room.relight(world, _v, .5, 1.6, this.again, .62); _w.copy(this.at); this.#light(world, this.again); this.again = false; } this.room.update(_v);
  }
  /** The hatch hangs inside the casing, where the probes know nothing: it takes the light from in front of it, and the lamp over the tray. */
  #light(world, force) { const H = this.hatch; H.relight(world, force); for (let i = 0; i < 6; i++) H.u.uAmb.value[i].copy(this.room.u.uAmbHi.value[i]); for (let i = 0; i < 3; i++) { const o = H.u.uAmb.value[2], f = H.u.uAmb.value[4], add = COLD[i] * this.glow * this.dim; o.setComponent(i, o.getComponent(i) + add * .12); f.setComponent(i, f.getComponent(i) + add * .045); } }

  /** One stone after the other: out of the hand, into the tray, and as the hatch takes it, out. Returns how far the hatch should be open. */
  #buying(t, dt, calm) {
    const J = this.job, n = this.ids.length, at = this.t - SALE.lead, k = clamp(Math.floor(at / SALE.each), 0, n - 1), T = at - k * SALE.each; J.color = null; if (at < 0) return 0;
    if (k !== J.n) { if (J.n >= 0) this.#finish(J); J.n = k; J.taken = false; J.spin = 0; const f = this.flyers[this.ids[k]]; if (f) { f.reset(); f.object.visible = true; } this.#say({ page: 'buying', ids: this.ids, n: k + 1 }); } const id = this.ids[k];
    if (!J.taken && T >= SALE.take) { J.taken = true; this.joy = 1; this.had[id] = true; this.emit('take', { id, n: k, of: n, pos: this.pos }); }
    const f = this.flyers[id]; J.color = CRYSTALS[id].color; if (f) this.#carry(f, id, J, T, t, dt, calm);
    if (k === n - 1) { const after = T - SALE.gone; if (after >= 0) this.#finish(J); if (!J.paid && after >= SALE.paid) { J.paid = true; this.slipGoal = .074; this.emit('paid', { pos: this.pos }); } if (after >= SALE.sold) { this.state = 'sold'; this.t = 0; this.job = null; this.#say({ page: 'sold', n }); this.emit('sold', { ids: this.ids }); return 0; } }
    return T > SALE.touch - .10 && T < SALE.gone - .02 ? 1 : 0;
  }
  #finish(J) { const f = this.flyers[this.ids[J.n]]; if (f) f.object.visible = false; }
  #carry(f, id, J, T, t, dt, calm) {
    if (T > SALE.gone + .02) { f.object.visible = false; return; } const M = this.object.matrixWorld, side = (hash01(J.n, 31) - .5) * .09, go = easeInOut(T / SALE.touch), v = 1 - go, pull = easeIn((T - SALE.take) / (SALE.gone - SALE.take), 1.8);
    if (J.from) J.start.copy(J.from); else J.start.set(.12, 1.30, .85).applyMatrix4(M); _b.copy(this.tray); _b.add(_v.set(side, 0, 0).transformDirection(M).multiplyScalar(Math.abs(side))); _a.copy(J.start).lerp(_b, .55); _a.y = Math.max(J.start.y, _b.y) + .13; _w.set(0, 0, 0).addScaledVector(J.start, v * v).addScaledVector(_a, 2 * v * go).addScaledVector(_b, go * go);
    const set = T - SALE.touch; if (set > 0) _w.y += Math.abs(Math.sin(Math.min(set / .09, 1) * Math.PI)) * .006 * (set < .09 ? 1 : 0); if (pull > 0) { _v.set(0, 0, -1).transformDirection(M); _w.addScaledVector(_v, .215 * pull); _w.y -= .030 * pull * pull; }
    J.spin += dt * 7 * v * (id === 4 ? -1 : 1); _q.setFromAxisAngle(_v.set(0, 1, 0), J.spin); _r.setFromEuler(_e.set(-.55 * smooth(.2, .36, T) - .5 * pull, 0, .35 * (hash01(id, 7) - .5) * 2 * smooth(.2, .36, T))); _q.multiply(_r);
    // what is left of it at the lip of the hatch is glass
    const dark = smooth(SALE.take, SALE.gone - .04, T), flash = calm ? 0 : bump(T, SALE.take + .02, .07); f.frame.compose(_w, _q, _v.setScalar(lerp(.60, .40, go))); f.gain = (1 + .5 * flash) * (1 - dark) ** 1.6 + .004; f.gather = .5 * smooth(.1, .36, T) + .5 * dark; f.still = smooth(.05, .3, T); f.update(t, dt, { near: 1, reduceFlashing: calm }); f.aura.u.uEnergy.value *= (1 - dark) ** 2; f.gem.detail(.5 + 3 * v);
  }

  /** The rates. Cells are segments, brightness, and whether it is a lozenge instead of a digit. */
  board(t, dt, calm) {
    const C = this.cells, sale = this.state === 'buying' || this.state === 'sold'; this.rush = damp(this.rush, this.state === 'buying' ? 1 : this.state === 'offer' ? .4 : 0, 5, dt || .016); let changed = false;
    const put = (row, col, bits, level, gem = 0) => { const o = (row * COLS + col) * 4, l = Math.round(clamp(level) * 255); if (C[o] !== bits || Math.abs(C[o + 1] - l) > 2 || C[o + 2] !== gem) { C[o] = bits; C[o + 1] = l; C[o + 2] = gem; changed = true; } };
    for (let r = 0; r < ROWS; r++) {
      const mine = this.ids.indexOf(r), asked = (this.state === 'offer' || sale) && mine >= 0, now = this.state === 'buying' && this.job && mine === this.job.n, had = this.had[r]; let s = RATES[r].replace('.', '');
      if (now || had) {                                    // it runs down while the stone goes in, and there is nothing left of it
        const T = now ? this.t - SALE.lead - this.job.n * SALE.each : 9, k = 1 - easeOut((T - .12) / (SALE.gone - .12), 1.7), v = Math.round(+RATES[r] * 100 * k); s = String(v).padStart(4, '0');
      } else if (r === RESTLESS) { const f = calm ? Math.floor(t / 2.3) : Math.floor(t * 7.3); s = s.slice(0, 3) + Math.floor(hash01(f, 5) * 10); }
      else if (this.state === 'offer' && asked) { const d = Math.floor(hash01(Math.floor(t * (calm ? .6 : 5)), r) * 10); s = s.slice(0, 2) + (hash01(Math.floor(t * (calm ? .6 : 5)), r + 9) > .6 ? d : s[2]) + d; }          // it makes up its mind while one looks at it
      const level = had && !now ? .5 : asked ? 1 : sale || this.state === 'offer' ? .42 : .72, tired = .94 + .06 * hash01(r, 3);
      for (let c = 0; c < 4; c++) put(r, c, SEG[s[c]] | (c === 1 ? POINT : 0), level * tired * (r === 3 && c === 0 ? .8 : 1));
      const sold = had ? now ? clamp((this.t - SALE.lead - this.job.n * SALE.each - SALE.take) / .3) * 4 : 4 : 0; for (let c = 0; c < 4; c++) put(r, 4 + c, 0, c < sold ? .9 : 0, c < sold ? 255 : 0);          // and from then on it has one to sell
      const L = this.lozenge[r], goal = had ? .05 : asked ? 1.25 : sale || this.state === 'offer' ? .16 : .5; L.w = dt ? damp(L.w, goal, 8, dt) : goal;
    }
    if (changed && this.digits) this.digits.needsUpdate = true;
  }

  /** Make everything visible that can ever be seen, so that one hidden frame compiles and uploads it all. */
  warm(on) { this.flyers.forEach((f, k) => { f.object.visible = on || (this.state === 'buying' && this.ids[this.job?.n] === k); if (on) { f.frame.copy(this.object.matrixWorld).multiply(_m.makeTranslation(-.3 + k * .15, 1.15, .5)); f.update(0, 0); } }); }
  dispose() { this.mat?.dispose(); this.geo?.dispose(); this.digits?.dispose(); this.print?.dispose(); this.paper?.dispose(); this.grain?.dispose(); this.hatch?.dispose(); for (const f of this.flyers) f.dispose(); this.object.removeFromParent(); }
}
