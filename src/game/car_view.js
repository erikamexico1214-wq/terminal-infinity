// The car one can win, as one sees it: the parts of assets/car.tpk (pipeline/kit/props_car.py), hung together, painted, glazed and lit.
// docs/CAR.md has its frame (x to its left, y up, +z forward, origin on the ground between the axles) and what set() takes.
//
// It uses the surface shader of the building, so hall light, point lights, headlights of its own and whatever else that shader learns apply
// to it too. A few lines are added to it here for what only a car has: paint under clear lacquer, lenses, tweed, and its own printed matter.
// Up close it is body, door, steering wheel, needles, four wheels and two sets of panes; one simpler mesh stands for all of it far away, in
// the floor and in the contact shadow.
import * as THREE from 'three';
import { createSurfaceMaterial, CELL_GLSL } from '../render/surface.js';
import { LAYER } from '../render/pipeline.js';
import { NOISE_GLSL } from '../render/passes.glsl.js';
import { contactMaterial } from '../world/dynamic.js';
import { SANS, MONO, loadFonts } from '../core/fonts.js';

const DEG = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// ---- the same numbers as in props_car.py
const HINGE = [-.742, .72], AXLE = 1.12, TRACK = .66, RADIUS = .27, WHEEL_AT = [-.34, .80, .28], WHEEL_TILT = 28, DIAL_TILT = 20, RATIO = 13.5, DOOR = 72 * DEG;
const DIALS = { speed: [-.395, .820, .560, 1], rev: [-.285, .820, .560, 1], fuel: [-.4645, .8000, .5527, .40], temp: [-.2155, .8000, .5527, .40] };
const ART_W = 1024, ART_H = 2048, ART = { speed: [0, 0, 256, 256], rev: [256, 0, 256, 256], fuel: [512, 0, 128, 128], temp: [640, 0, 128, 128], clock: [768, 0, 128, 128], boss: [896, 0, 128, 128], tell: [512, 128, 384, 48], radio: [512, 176, 512, 144], heater: [512, 320, 384, 64], front: [0, 256, 512, 112], rear: [0, 368, 512, 112], name: [512, 384, 256, 64], name_rear: [768, 384, 256, 64], tag: [0, 480, 128, 240], rosette: [128, 480, 256, 256], disc: [384, 480, 128, 128], board: [0, 1024, 604, 1024] };
/** Where the board stands beside the platform, in the frame of the stand (which is that of the parked car). */
export const BOARD = { x: 2.52, z: 1.15, yaw: .55 }, STAND = { radius: 2.3, height: .07 };
const SWEEP = 130 * DEG, NEAR = 15, COCKPIT = 5;

// ==================================================================================================================== printed matter
/** Everything on the car that is printed, and the board beside it. s: pixels per unit. */
function drawArt(s) {
  const c = document.createElement('canvas'); c.width = ART_W * s; c.height = ART_H * s; const g = c.getContext('2d'); g.scale(s, s); g.textAlign = 'center'; g.textBaseline = 'middle';
  const on = (name, f) => { const [x, y, w, h] = ART[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); }, fill = (css, x, y, w, h) => { g.fillStyle = css; g.fillRect(x, y, w, h); }, text = (t, x, y, px, css, font = SANS, weight = 700, gap = 0) => { g.font = `${weight} ${px}px ${font}`; g.fillStyle = css; g.letterSpacing = gap + 'px'; g.fillText(t, x + gap / 2, y); g.letterSpacing = '0px'; };
  const line = (x0, y0, x1, y1, w, css) => { g.strokeStyle = css; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }, disc = (x, y, r, css) => { g.fillStyle = css; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, diamond = (x, y, r, css) => { g.fillStyle = css; g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * .78, y); g.lineTo(x, y + r); g.lineTo(x - r * .78, y); g.fill(); }, round = (x, y, w, h, r, css) => { g.fillStyle = css; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const INK = '#ecebe2', FACE = '#0a0a0b', AMBER = '#f0761c'; fill('#101011', 0, 0, ART_W, ART_H);
  /** A dial: n steps over the sweep, every `big`-th with a number. */
  const dial = (w, n, big, label, sub, from = n + 1) => {
    const m = w / 2, R = m * .93; fill(FACE, 0, 0, w, w); disc(m, m, m, FACE); for (let i = 0; i <= n; i++) { const a = -SWEEP + 2 * SWEEP * i / n - Math.PI / 2, major = i % big === 0, r0 = R * (major ? .84 : .91), css = i >= from ? '#e2331c' : INK; line(m + Math.cos(a) * r0, m + Math.sin(a) * r0, m + Math.cos(a) * R, m + Math.sin(a) * R, major ? 4.2 : 2, css); if (major) text(label(i), m + Math.cos(a) * R * .68, m + Math.sin(a) * R * .68, w * .084, INK, SANS, 500); }
    if (from <= n) { g.strokeStyle = '#e2331c'; g.lineWidth = 5; g.beginPath(); g.arc(m, m, R * .955, -SWEEP + 2 * SWEEP * from / n - Math.PI / 2, SWEEP - Math.PI / 2); g.stroke(); } text(sub, m, m * 1.42, w * .062, INK, SANS, 500);
  };
  on('speed', w => { dial(w, 18, 2, i => i * 10, 'km/h'); round(w / 2 - 33, w * .575, 66, 19, 2, '#1c1c1d'); text('003143', w / 2, w * .613, 15, INK, MONO, 400, 1); }); on('rev', w => { dial(w, 28, 4, i => i / 4, 'rpm × 1000', 24); text('TARN', w / 2, w * .60, 12, '#8f8e88', SANS, 700, 3); });
  for (const [n, a, b, t] of [['fuel', 'E', 'F', 'FUEL'], ['temp', 'C', 'H', 'TEMP']]) on(n, w => { fill(FACE, 0, 0, w, w); const m = w / 2; for (let i = 0; i <= 4; i++) { const q = (-50 + 25 * i) * DEG - Math.PI / 2, hot = n === 'fuel' ? i === 0 : i === 4; line(m + Math.cos(q) * m * .72, m + 8 + Math.sin(q) * m * .72, m + Math.cos(q) * m * .92, m + 8 + Math.sin(q) * m * .92, 5, hot ? '#e2331c' : INK); } text(a, m * .42, m * 1.22, 17, INK); text(b, m * 1.58, m * 1.22, 17, INK); text(t, m, m * 1.62, 14, INK, SANS, 500, 1); });
  on('clock', w => { const m = w / 2; fill(FACE, 0, 0, w, w); for (let i = 0; i < 12; i++) { const a = i * 30 * DEG; line(m + Math.sin(a) * m * .76, m - Math.cos(a) * m * .76, m + Math.sin(a) * m * .93, m - Math.cos(a) * m * .93, i % 3 ? 3 : 6, INK); } for (const [a, l, k] of [[97, .48, 6], [84, .74, 4]]) line(m, m, m + Math.sin(a * DEG) * m * l, m - Math.cos(a * DEG) * m * l, k, INK); disc(m, m, 5, INK); text('QUARTZ', m, m * 1.5, 9, '#9b9a94', SANS, 500, 1); });      // 3:14, as everywhere
  on('boss', w => { const m = w / 2; disc(m, m, m, '#0d0d0e'); g.strokeStyle = '#b9b8b0'; g.lineWidth = 3; g.beginPath(); g.arc(m, m, m * .86, 0, 7); g.stroke(); hill(m, m * 1.04, m * .62, '#c9c8c0'); });
  on('tell', (w, h) => { fill('#060607', 0, 0, w, h); ['#3c7a34', '#8a2d16', '#8a2d16', '#8c6a14', '#22508c', '#3c7a34'].forEach((css, i) => { const x = w * (i + .5) / 6; round(x - 24, 9, 48, h - 18, 5, '#121213'); g.globalAlpha = .55; if (i % 5 === 0) { g.fillStyle = css; const d = i ? 1 : -1; g.beginPath(); g.moveTo(x + 13 * d, h / 2); g.lineTo(x - 2 * d, h / 2 - 10); g.lineTo(x - 2 * d, h / 2 + 10); g.fill(); g.fillRect(x - 11, h / 2 - 4, 15, 8); } else { g.strokeStyle = css; g.lineWidth = 3; if (i === 1) g.strokeRect(x - 11, h / 2 - 7, 22, 14); else if (i === 2) { g.beginPath(); g.arc(x, h / 2, 9, 0, 7); g.stroke(); } else if (i === 3) line(x - 10, h / 2 + 7, x + 10, h / 2 - 7, 3, css); else { g.beginPath(); g.arc(x - 2, h / 2, 9, -1.57, 1.57); g.stroke(); line(x - 12, h / 2 - 5, x - 5, h / 2 - 5, 2.5, css); line(x - 12, h / 2 + 5, x - 5, h / 2 + 5, 2.5, css); } } g.globalAlpha = 1; }); });
  on('radio', (w, h) => { fill('#141415', 0, 0, w, h); round(76, 12, w - 152, 54, 3, '#2a1606'); const G = g.createLinearGradient(0, 12, 0, 66); G.addColorStop(0, '#d98a35'); G.addColorStop(.5, '#f2b25a'); G.addColorStop(1, '#b86a22'); round(79, 15, w - 158, 48, 2, G); for (let i = 0; i < 6; i++) { text([88, 92, 96, 100, 104, 108][i], 104 + i * 61, 27, 13, '#1e1208', SANS, 700); text([5, 6, 8, 10, 13, 16][i], 104 + i * 61, 52, 12, '#1e1208', SANS, 500); } for (let i = 0; i <= 30; i++) line(104 + i * 10.16, i % 5 ? 36 : 33, 104 + i * 10.16, 42, 1.5, '#1e1208'); fill('#c8200e', 196, 16, 4, 46); round(76, 76, w - 152, 32, 3, '#050506'); fill('#1f1f21', 84, 82, w - 168, 18); text('◀◀   ▶▶   ⏏', w - 132, 91, 11, '#8f8e88'); text('AURALUX 314', 156, 91, 11, '#a9a8a0', SANS, 700, 2); for (let i = 0; i < 5; i++) { round(84 + i * 70, 115, 62, 20, 3, '#26262a'); text(['LW', 'MW', 'FM', 'FM', 'AFC'][i], 115 + i * 70, 125.5, 11, '#b9b8b0', SANS, 500); } for (const x of [38, w - 38]) { disc(x, 82, 33, '#0c0c0d'); } });
  on('heater', (w, h) => { fill('#121213', 0, 0, w, h); for (const [y, a, b] of [[22, '#2b62b4', '#c4331d'], [46, '#77766f', '#dddcd2']]) { const G = g.createLinearGradient(60, 0, w - 60, 0); G.addColorStop(0, a); G.addColorStop(1, b); g.strokeStyle = G; g.lineWidth = 4; g.beginPath(); g.moveTo(66, y); g.lineTo(w - 66, y); g.stroke(); fill('#020202', 66, y + 4, w - 132, 4); } disc(36, 22, 7, '#2b62b4'); disc(w - 36, 22, 7, '#c4331d'); text('0', 36, 47, 16, INK); text('3', w - 36, 47, 16, INK); });
  for (const [n, bg] of [['front', '#dedcd0'], ['rear', '#d9a514']]) on(n, (w, h) => { round(0, 0, w, h, 10, bg); g.strokeStyle = '#1a1a19'; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10); g.save(); g.translate(w / 2, h / 2 + 4); g.scale(.92, 1); text('314 TI', 0, 0, 96, '#121211', SANS, 700, 9); g.restore(); disc(30, h / 2, 4, '#3a3a37'); disc(w - 30, h / 2, 4, '#3a3a37'); });
  on('name', (w, h) => { fill('#121213', 0, 0, w, h); text('TARN', w / 2, h / 2 + 2, 50, '#d2d1c8', SANS, 700, 14); }); on('name_rear', (w, h) => { fill('#121213', 0, 0, w, h); text('TARN 1100 L', w / 2, h / 2 + 2, 36, '#d2d1c8', SANS, 700, 2); });
  on('tag', (w, h) => { fill('#c79a5c', 0, 0, w, h); disc(w / 2, 20, 9, '#1c1712'); g.strokeStyle = '#8b2014'; g.lineWidth = 4; g.strokeRect(8, 40, w - 16, h - 50); text('FIRST', w / 2, 68, 25, '#8b2014'); text('PRIZE', w / 2, 96, 25, '#8b2014'); line(18, 118, w - 18, 118, 2, '#8b2014'); text('No.', w / 2, 138, 15, '#2a2018', SANS, 500); text('314', w / 2, 168, 40, '#17243f', MONO, 700); text('Do not remove', w / 2, 203, 12.5, '#2a2018', SANS, 500); text('before the draw', w / 2, 218, 12.5, '#2a2018', SANS, 500); });
  on('rosette', w => { const m = w / 2; fill('#7d1a10', 0, 0, w, w); disc(m, m, m * .99, '#e9e4d2'); g.fillStyle = '#b3261a'; g.beginPath(); for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24, r = m * (i % 2 ? .97 : .86); g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r); } g.fill(); disc(m, m, m * .72, '#efe9d6'); text('WIN', m, m * .74, 60, '#b3261a', SANS, 700, 2); text('THIS CAR', m, m * 1.13, 29, '#16233c'); text('one ticket', m - 12, m * 1.42, 18, '#16233c', SANS, 500); diamond(m + 50, m * 1.42, 11, '#b3261a'); });
  on('disc', w => { const m = w / 2; fill('#e6e2d2', 0, 0, w, w); disc(m, m, m * .96, '#9fc0a4'); disc(m, m, m * .70, '#efecdf'); text('3:14', m, m * .92, 30, '#1b1b19', MONO, 700); text('EXPIRES', m, m * .60, 9, '#1b1b19', SANS, 700, 1); text('TONIGHT', m, m * 1.27, 10, '#1b1b19', SANS, 700, 1); });
  on('board', (w, h) => {
    fill('#ece6d4', 0, 0, w, h); fill('#a82418', 0, 0, w, 398); text('WIN', w / 2, 112, 168, '#f4eedc', SANS, 700, 2); text('THIS CAR', w / 2, 236, 104, '#f4eedc', SANS, 700, -1); text('THE TARN 1100 L  ·  THREE DOORS, ONE KEY', w / 2, 330, 21, '#f0c9a8', SANS, 700, 1.5);
    g.save(); g.translate(w / 2, 590); g.scale(1.42, 1.42); car(); g.restore(); fill('#16233c', 0, 730, w, 132); text('ONE TICKET', 196, 796, 46, '#f4eedc', SANS, 700, 1); diamond(412, 796, 40, '#e8b23a'); text('1', 500, 798, 92, '#f4eedc'); text('Draw tonight, 3:14', w / 2, 908, 44, '#a82418'); text('You may already have won.', w / 2, 956, 27, '#16233c', SANS, 500); text('The winner does not need to be present. Please do not ask the staff about last time.', w / 2, 1000, 13, '#5d574a', SANS, 500);
  });
  /** The badge: a small lake between two hills. */
  function hill(x, y, r, css) { g.fillStyle = css; g.beginPath(); g.moveTo(x - r, y + r * .30); g.lineTo(x - r * .34, y - r * .62); g.lineTo(x + r * .02, y - r * .06); g.lineTo(x + r * .36, y - r * .44); g.lineTo(x + r, y + r * .30); g.fill(); g.fillRect(x - r * .8, y + r * .44, r * 1.6, r * .13); g.fillRect(x - r * .5, y + r * .68, r, r * .13); }
  function car() { g.fillStyle = '#a82418'; g.beginPath(); g.moveTo(-176, 34); g.lineTo(-176, -8); g.quadraticCurveTo(-174, -20, -160, -22); g.lineTo(-76, -36); g.lineTo(-30, -78); g.quadraticCurveTo(50, -88, 130, -78); g.lineTo(164, -34); g.lineTo(170, 34); g.closePath(); g.fill(); g.fillStyle = '#ece6d4'; g.beginPath(); g.moveTo(-60, -37); g.lineTo(-22, -71); g.lineTo(28, -75); g.lineTo(28, -37); g.fill(); g.beginPath(); g.moveTo(38, -37); g.lineTo(38, -75); g.lineTo(118, -71); g.lineTo(138, -37); g.fill(); line(-176, 8, 170, 8, 5, '#1c1b1a'); line(32, -72, 32, 32, 2, '#7d1a10'); line(-70, -34, -70, 32, 2, '#7d1a10'); for (const x of [-112, 112]) { disc(x, 34, 33, '#ece6d4'); disc(x, 34, 28, '#1c1b1a'); disc(x, 34, 16, '#cfcabb'); disc(x, 34, 5, '#1c1b1a'); } fill('#1c1b1a', -184, 12, 26, 14); fill('#1c1b1a', 152, 12, 26, 14); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}

// ==================================================================================================================== surfaces
const HEAD = /* glsl */`
uniform sampler2D tArt; uniform mat4 uCarInv; uniform vec4 uGlow; uniform vec3 uBack; uniform float uShade;     // uGlow: headlamps, tail, reversing lamps, dashboard; uBack: colour of whatever is lit from behind
float gBox(vec2 p, vec2 b, float s) { vec2 q = smoothstep(b + s, b - s, abs(p)); return q.x * q.y; }
`;
/** After the textures have been read: what the materials of the pack mean on a car. */
const MATERIAL = /* glsl */`
  vec3 car = (uCarInv * vec4(vPos, 1.)).xyz; float coat = 0.; int lens = 0; vec3 art = vec3(0.);
  if (vMat == MAT_PAINT) {                                        // forty years of one red: a little chalk where the light falls, lacquer over it
    float up = clamp(normalize(vNrm).y, 0., 1.); alb = mix(vec3(.235, .0125, .0085), vec3(.262, .024, .016), up * .8) * (.94 + .12 * alb.g / max(m0.g, .001) * 1.); rough = .42; m1.z = 0.; coat = 1.;
  } else if (vMat == MAT_TWEED) {                                 // warm grey tweed with a brown check and a thin red line in it
    vec2 q = vUv / .052, f = abs(fract(q) - .5), th = smoothstep(.5, 0., abs(fract(vUv * 420.) - .5)); vec2 k = smoothstep(.27, .25, f), r = smoothstep(.035, .015, abs(fract(q + .5) - .5)); float n = alb.r / max(m0.r, .01);
    alb = mix(vec3(.27, .225, .17), vec3(.085, .060, .042), (k.x * (.35 + .4 * th.y) + k.y * (.35 + .4 * th.x))); alb = mix(alb, vec3(.30, .035, .020), max(r.x * (.3 + .5 * th.y), r.y * (.3 + .5 * th.x))); alb *= .35 + .8 * n;
  } else if (vMat == MAT_ART || vMat == MAT_ARTLIT) { vec2 a = vec2(vUv.x, 1. - vUv.y); art = textureGrad(tArt, a, dFdx(vUv) * fl, dFdy(vUv) * fl).rgb; alb = art; rough = vMat == MAT_ART ? .34 : .5; metal = 0.; }
  else if (vMat == MAT_HEADL) { lens = 1; alb = vec3(.62, .63, .62); metal = .82; rough = .12; m2.z = 0.; } else if (vMat == MAT_TAIL) { lens = 2; alb = vec3(.34, .012, .010); rough = .10; m2.z = 0.; }
  else if (vMat == MAT_SIGNAL) { lens = 3; alb = vec3(.50, .135, .010); rough = .10; m2.z = 0.; } else if (vMat == MAT_REVERSE) { lens = 4; alb = vec3(.55, .55, .53); rough = .12; metal = .35; m2.z = 0.; }
  else if (vMat == MAT_GLASSY) { alb = vec3(.36, .375, .385); metal = 1.; rough = .006; }                                    // both kinds of mirror
  else if (vMat == MAT_LEAF) alb *= .38;
  else if (vMat == MAT_NEEDLE) { alb = vec3(.85, .22, .03); rough = .5; }
  vec2 ribs = vec2(0.); if (lens == 1) { float b = vUv.x * 95.; ribs = vec2((fract(b) - .5) * .55, 0.); } else if (lens > 1) { vec2 b = vUv * vec2(210., 160.); ribs = (fract(b) - .5) * .5; alb *= .72 + .55 * smoothstep(.0, .5, .5 - abs(fract(b.x) - .5)); }
`;
/** Ribs of the lenses, and the last trace of waves in the lacquer. */
const NORMAL = /* glsl */`
#ifndef MIRROR
  if (lens > 0) { vec3 a = normalize(cross(vec3(0., 1., 0.), Ng)); N = normalize(Ng + a * ribs.x + vec3(0., 1., 0.) * ribs.y); }
#endif
`;
const SHADOW = /* glsl */`
  if (uShade > 0. && vMat == MAT_STAND) { float w = gBox(car.xz - vec2(0., .05), vec2(.66, 1.62), .30), t = 0.; for (int i = 0; i < 4; i++) { vec2 c = vec2(i < 2 ? .66 : -.66, i % 2 == 0 ? 1.12 : -1.12); t = max(t, gBox(car.xz - c, vec2(.085, .09), .09)); } light *= 1. - uShade * max(.80 * w, .93 * t); }
  // what the dials throw back at wheel, hands and door
  if (uGlow.w > .01) { vec3 d = vec3(-.34, .825, .50) - car; float r2 = dot(d, d); light += uBack * uGlow.w * .0085 * max(0., .25 + .75 * dot(normalize((mat3(uCarInv) * N)), d * inversesqrt(r2 + 1e-4))) / (r2 + .030) * step(abs(car.x), .74) * smoothstep(.75, .30, sqrt(r2)); }
`;
const EMISSION = /* glsl */`
  if (vMat == MAT_ARTLIT) { float k = max(art.r, max(art.g, art.b)); emission = art * smoothstep(.08, .6, k) * uBack * uGlow.w; }
  else if (vMat == MAT_NEEDLE) emission = vec3(1., .22, .03) * uGlow.w * .8;
  else if (lens == 1) { float r = length(vUv), s = .55 + .45 * smoothstep(.5, .1, abs(fract(vUv.x * 95.) - .5)); emission = vec3(1., .83, .58) * uGlow.x * s * (26. * exp(-r * r * 2600.) + 7. * exp(-r * r * 420.) + .6); }
  else if (lens == 2) { float r = length(vUv * vec2(1., 1.3)), b = uGlow.y; emission = vec3(1., .030, .012) * (b * (.55 + 3.2 * exp(-r * r * 900.))); }
  else if (lens == 4) { float r = length(vUv * vec2(.8, 1.4)); emission = vec3(1., .88, .70) * uGlow.z * (.9 + 6. * exp(-r * r * 1300.)); }
`;
const COAT = /* glsl */`
  if (coat > 0.) {                                                // lacquer: a second, much smoother surface with its own normal. It mirrors the tubes, and everything at a flat angle
    vec3 w = vec3(sin(car.y * 61. + car.z * 23.), sin(car.z * 57. + car.x * 31.), sin(car.x * 53. + car.y * 29.)) + .5 * sin(car.zxy * 173.); vec3 Nc = normalize(Ng + w * .0011); float nc = max(dot(Nc, V), .001), Fc = .045 + .955 * pow(1. - nc, 5.);
    vec3 Rc = reflect(-V, Nc), rl = toLocal(Rc), iv = 1. / (rl + step(abs(rl), vec3(1e-5)) * 1e-5), tc = max((uBoxMin - lp) * iv, (uBoxMax - lp) * iv); vec3 dc = lp + rl * min(tc.x, min(tc.y, tc.z)) - uEnvPos;
    float sc = clamp(pow(nc + ao, 1.6) - 1. + ao, 0., 1.); vec3 ec = textureLod(tEnvOwn, dc, .25).rgb * vOwn.rgb + textureLod(tEnvAcc, dc, .25).rgb * vOwn.a;
    diffuse *= 1. - Fc; spec = spec * (1. - Fc) * .6 + ec * Fc * sc * 1.15 + pointSpecular(vPos, Nc, V, .07, vec3(.045));
  }
`;
const AT = {
  head: 'vec4 fetchMat(int row)', material: '  // ---- normal, in a tangent frame', normal: '  // ---- diffuse light', shadow: '  vec3 emission = vec3(0.);', emission: '  vec3 diffuse = alb * light', coat: '  if (m2.z > .5) {',
};
const MATS = { PAINT: 'paint_red', TWEED: 'fabric_tan', ART: 'decal', ARTLIT: 'decal_emit', HEADL: 'glass_clear', TAIL: 'glass_rose', SIGNAL: 'glass_amber', REVERSE: 'glass_blue', GLASSY: 'screen_black', LEAF: 'leaf', NEEDLE: 'em_yellow', STAND: 'fabric_black' };
function surface(lib, defines, own) {
  const m = createSurfaceMaterial({ DYNAMIC: 1, ...defines }, lib.shared, own, { side: THREE.FrontSide }); let f = m.fragmentShader;
  const before = (at, code) => { if (f.split(at).length !== 2) throw new Error('car: the surface shader has changed near "' + at + '"'); f = f.replace(at, () => code + at); };
  before(AT.coat, COAT); before(AT.emission, EMISSION); before(AT.shadow, SHADOW); before(AT.normal, NORMAL); before(AT.material, MATERIAL); before(AT.head, HEAD); m.fragmentShader = f;
  for (const [k, n] of Object.entries(MATS)) m.defines['MAT_' + k] = lib.matId[n]; m.name = 'car' + (defines.MIRROR ? ':mirror' : ''); return m;
}

// ==================================================================================================================== glass
const GLASS_VERT = /* glsl */`
out vec3 vPos; out vec3 vNrm; out vec2 vUv; flat out vec4 vOwn; uniform vec3 uCellPos;
${CELL_GLSL}
void main() { vec4 w = modelMatrix * vec4(position, 1.); vPos = w.xyz; vNrm = mat3(modelMatrix) * normal; vUv = uv; vOwn = cellTexel(cellOf(uCellPos.xz), 0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const GLASS_FRAG = /* glsl */`
precision highp float; precision highp int;
in vec3 vPos; in vec3 vNrm; in vec2 vUv; flat in vec4 vOwn; layout(location = 0) out vec4 outColor;
uniform sampler2D tSceneDepth; uniform sampler2D tWear; uniform samplerCube tEnvOwn; uniform samplerCube tEnvAcc; uniform vec3 uBoxMin; uniform vec3 uBoxMax; uniform vec3 uEnvPos; uniform vec3 uCellPos; uniform vec2 uAxis; uniform vec3 uAmb[6]; uniform vec4 uGlow; uniform vec3 uBack;
${NOISE_GLSL}
vec3 toLocal(vec3 v) { return vec3(dot(v.xz, uAxis), v.y, dot(v.xz, vec2(-uAxis.y, uAxis.x))); }
vec3 envAt(vec3 R, float lod) { vec3 lr = toLocal(R), lp = toLocal(vPos - uCellPos), inv = 1. / (lr + step(abs(lr), vec3(1e-5)) * 1e-5), tb = max((uBoxMin - lp) * inv, (uBoxMax - lp) * inv), d = lp + lr * min(tb.x, min(tb.y, tb.z)) - uEnvPos; return textureLod(tEnvOwn, d, lod).rgb * vOwn.rgb + textureLod(tEnvAcc, d, lod).rgb * vOwn.a; }
/** What a wiper has reached: everything between two radii around its spindle, for a bit more than a right angle. */
float wiped(vec2 p, vec2 c) { vec2 d = p - c; d.y *= 1.45; float r = length(d), a = atan(d.y, -d.x); return smoothstep(.055, .070, r) * smoothstep(.475, .466, r) * smoothstep(-.02, .03, a) * smoothstep(1.95, 1.90, a); }
void main() {
  if (texelFetch(tSceneDepth, ivec2(gl_FragCoord.xy), 0).r < gl_FragCoord.z) discard;
  vec3 V = cameraPosition - vPos; float dist = length(V); V /= dist; vec3 Ng = normalize(vNrm); bool inner = dot(Ng, V) < 0.; vec3 N = inner ? -Ng : Ng; float nv = max(dot(N, V), .001), F = .075 + .925 * pow(1. - nv, 5.);
  bool front = vUv.x < 5., rear = vUv.x > 15.; vec3 w1 = texture(tWear, vUv * 1.7).rgb, w2 = texture(tWear, vUv * .53 + .31).rgb; float dust = .30 + .9 * w2.g + .5 * w1.r, arc = 0.;
  if (front) { float a = wiped(vUv, vec2(-.085, .925)), b = wiped(vUv, vec2(.480, .925)); arc = max(a, b); float e = max(a * (1. - a), b * (1. - b)) * 4.; dust = dust * mix(1., .10, arc) + .9 * e + arc * .25 * smoothstep(.10, .25, w1.b); }
  float smudge = smoothstep(.06, .26, w1.b) * (front ? .25 : .5); vec3 amb = (uAmb[0] + uAmb[1] + uAmb[4] + uAmb[5]) * .2 + uAmb[2] * .2;
  vec3 refl = envAt(reflect(-V, N), inner ? 2.2 : .5 + 2. * smudge) * F; float T = 1. - F;
  if (inner) { refl *= .16; T = 1. - .55 * F; dust *= .55; } else T *= mix(.66, .46, rear ? 1. : .35);
  // light that hangs in the dust: the hall's, and a breath of what comes back from the dials
  vec3 veil = amb * (dust * .0420 + smudge * .0240) * (1. + 1.5 * pow(1. - nv, 2.)); if (inner && front) veil += uBack * uGlow.w * .0016 * smoothstep(1.16, .95, vUv.y) * smoothstep(.34, .05, abs(vUv.x + .34));
  T *= 1. - .05 * dust - .04 * smudge; float wire = 0.; if (rear) { float l = vUv.y * 33., s = fwidth(l); wire = smoothstep(.055 + s, .055, abs(fract(l) - .5)) * step(abs(vUv.x - 20.), .52) * min(1., .12 / max(s, .02)); } T *= 1. - .55 * wire;
  vec3 o = refl + veil + vec3(.010, .005, .002) * wire * (amb.r + .1); if (any(isnan(o)) || any(isinf(o))) o = vec3(0.); outColor = vec4(clamp(o, vec3(0.), vec3(60.)), clamp(T, 0., 1.));
}`;

// ==================================================================================================================== the car
const _v = new THREE.Vector3(), _a = new Float32Array(18), _b = new Float32Array(18);
/** Hall light and reflections for one place: the uniforms that DynamicProp has, for a thing of several metres. */
class Place {
  constructor(lib, glow, back, shade) {
    const v = x => ({ value: x }); this.env = lib.anyEnv(); this.fresh = true; this.tick = 0;
    this.u = { uUvScale: v(1), uUvOff: v(new THREE.Vector2()), uAmb: v(Array.from({ length: 6 }, () => new THREE.Vector3(.2, .2, .2))), uCellPos: v(new THREE.Vector3()), uAxis: v(new THREE.Vector2(1, 0)), uEmitScale: v(1), uTintMul: v(new THREE.Vector3(1, 1, 1)), ...this.env, uGlow: v(glow), uBack: v(back), uShade: v(shade) }; this.mats = [];
  }
  relight(world, obj, force) {
    if (!force && (this.tick ^= 1)) return; const e = obj.matrixWorld.elements, c = world.cellAt(e[12], e[14]); if (!c) return; world.ambientAt(e[12] + e[8] * .95, .95, e[14] + e[10] * .95, _a); world.ambientAt(e[12] - e[8] * .95, .95, e[14] - e[10] * .95, _b);
    const k = force || this.fresh ? 1 : .3, A = this.u.uAmb.value; this.fresh = false; for (let i = 0; i < 6; i++) A[i].lerp(_v.set(_a[i * 3] + _b[i * 3], _a[i * 3 + 1] + _b[i * 3 + 1], _a[i * 3 + 2] + _b[i * 3 + 2]).multiplyScalar(.5), k);
    this.u.uCellPos.value.set(c.cx * 24, 0, c.cz * 24); this.u.uAxis.value.set(c.cos, -c.sin); const n = c.def.envU; if (n !== this.env) { this.env = n; for (const m of this.mats) { for (const q of ['tEnvOwn', 'tEnvAcc', 'uBoxMin', 'uBoxMax', 'uEnvPos', 'uEnvMips']) m.uniforms[q] = n[q]; m.uniformsNeedUpdate = true; } }
  }
}

export class CarView {
  static async load({ getAsset, lib, shared, renderer, small = false }) {
    const asset = getAsset || lib.getAsset; await lib.loadProps('car'); if (typeof document !== 'undefined' && !document.fonts.check(`700 20px Inter`, 'A')) await loadFonts(asset); return new CarView({ lib, shared: shared || lib.shared, renderer, small });
  }
  constructor({ lib, small }) {
    const v = x => ({ value: x }), G = () => new THREE.Group(); this.lib = lib; this.geos = []; this.small = small; this.time = null; this.art = drawArt(small ? .5 : 1);
    /** Where the eyes are. */ this.eye = new THREE.Vector3(-.34, 1.10, -.12);
    /** Hip points: driver, passenger, back left, back right. */ this.seats = [{ x: -.34, y: .47, z: -.18, yaw: 0 }, { x: .34, y: .47, z: -.18, yaw: 0 }, { x: .30, y: .45, z: -1.00, yaw: 0 }, { x: -.30, y: .45, z: -1.00, yaw: 0 }];
    /** Middle of each headlamp, where beams start. */ this.lamps = [new THREE.Vector3(.53, .655, 1.775), new THREE.Vector3(-.53, .655, 1.775)];
    const object = this.object = G(), stand = this.stand = G(), body = this.body = G(); object.name = 'car'; stand.name = 'raffle'; this.glow = new THREE.Vector4(); this.lit = { head: 0, tail: 0, back: 0, dash: 0 };
    const here = this.here = new Place(lib, this.glow, new THREE.Vector3(1.5, .84, .40), 0), there = this.there = new Place(lib, new THREE.Vector4(0, 0, 0, .10), new THREE.Vector3(1, .97, .90), 1), inv = v(new THREE.Matrix4()), art = v(this.art), own = p => ({ ...p.u, uCarInv: inv, tArt: art }); this.inv = inv.value;
    const mk = (p, d) => { const m = surface(lib, d, own(p)); p.mats.push(m); return m; }, W = mk(here, {}), M = mk(here, { MIRROR: 1 }), SW = mk(there, {}), SM = mk(there, { MIRROR: 1 }); this.mats = [W, M, SW, SM];
    const geo = (name, lod = 0, ao = 1) => { const g = lib.propGeometry(name, lod); if (ao < 1) { const a = g.attributes.ao.array; for (let i = 0; i < a.length; i += 4) a[i] *= ao; } this.geos.push(g); return g; };
    const mesh = (g, mat, layer, parent, order = 0) => { const m = new THREE.Mesh(g, mat); m.layers.set(layer); m.renderOrder = order; m.matrixAutoUpdate = false; parent.add(m); return m; }, shell = geo('car_body'), far = geo('car_far'), wheelN = geo('car_wheel', small ? 1 : 0, .8), wheelF = geo('car_wheel', 1, .8);
    // ---- near and far; three chooses while it draws the main picture
    const lod = this.lod = new THREE.LOD(), near = this.near = G(), away = G(), cab = this.cab = new THREE.LOD(), cockpit = G(); lod.layers.set(LAYER.WORLD); cab.layers.set(LAYER.WORLD); lod.addLevel(near, 0); lod.addLevel(away, small ? 9 : NEAR, .05); cab.addLevel(cockpit, 0); cab.addLevel(G(), COCKPIT, .05); body.add(lod); near.add(cab); object.add(body);
    mesh(shell, W, LAYER.WORLD, near); mesh(far, W, LAYER.WORLD, away); this.reflection = mesh(far, M, LAYER.MIRROR, body); this.shadow = mesh(far, contactMaterial, LAYER.CONTACT, body);
    const hinge = this.hinge = G(); hinge.position.set(HINGE[0], 0, HINGE[1]); near.add(hinge); mesh(geo('car_door'), W, LAYER.WORLD, hinge);
    const col = G(), steer = this.steering = G(); col.position.set(...WHEEL_AT); col.rotation.x = WHEEL_TILT * DEG; col.add(steer); cockpit.add(col); mesh(geo('car_steer', 0, .55), W, LAYER.WORLD, steer);
    const ng = geo('car_needle', 0, .7); this.needles = Object.fromEntries(Object.entries(DIALS).map(([k, [x, y, z, q]]) => { const a = G(), n = G(); a.position.set(x, y, z); a.rotation.x = DIAL_TILT * DEG; a.scale.setScalar(q); a.add(n); cockpit.add(a); mesh(ng, W, LAYER.WORLD, n); return [k, n]; }));
    // ---- wheels: they stay on the floor while the body leans
    this.wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sz]) => { const pivot = G(), roll = G(); pivot.position.set(sx * TRACK, RADIUS, sz * AXLE); pivot.add(roll); object.add(pivot); const l = new THREE.LOD(), a = G(), b = G(); l.layers.set(LAYER.WORLD); l.addLevel(a, 0); l.addLevel(b, small ? 3 : 7, .05); roll.add(l); const all = [mesh(wheelN, W, LAYER.WORLD, a), mesh(wheelF, W, LAYER.WORLD, b), mesh(wheelF, M, LAYER.MIRROR, roll), mesh(wheelF, contactMaterial, LAYER.CONTACT, roll)]; if (sx < 0) for (const m of all) { m.rotation.y = Math.PI; m.updateMatrix(); } return { pivot, roll, front: sz > 0, mirror: all[2], lod: l }; });
    // ---- windows
    const gm = this.glassMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: GLASS_VERT, fragmentShader: GLASS_FRAG, side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), s = lib.shared;
    gm.uniforms = { tSceneDepth: s.tSceneDepth, tWear: s.tWear, tCells: s.tCells, ...here.env, uAmb: here.u.uAmb, uCellPos: here.u.uCellPos, uAxis: here.u.uAxis, uGlow: here.u.uGlow, uBack: here.u.uBack }; gm.name = 'car glass'; here.mats.push(gm); this.mats.push(gm);
    mesh(geo('car_glass'), gm, LAYER.GLASS, body, 3); const gh = this.hingeG = G(); gh.position.copy(hinge.position); body.add(gh); mesh(geo('car_door_glass'), gm, LAYER.GLASS, gh, 3);
    // ---- what it stands on
    const sg = geo('raffle_stand', small ? 1 : 0), bg = geo('raffle_board'), b = this.board = G(); b.position.set(BOARD.x, 0, BOARD.z); b.rotation.y = BOARD.yaw; stand.add(b); for (const [g, p] of [[sg, stand], [bg, b]]) { mesh(g, SW, LAYER.WORLD, p); mesh(g, SM, LAYER.MIRROR, p); mesh(g, contactMaterial, LAYER.CONTACT, p); }
    this.lods = [lod, cab, ...this.wheels.map(w => w.lod)]; this.set({});
  }
  /** Every frame. What is left out is at rest. */
  set({ steer = 0, wheel = 0, pitch = 0, roll = 0, heave = 0, door = 0, speed = 0, rpm = 0, lights = 0, brake = 0, reverse = 0, horn = 0, inside = 0, time = 0 } = {}) {
    const dt = this.time === null ? 9 : clamp(time - this.time, 0, .1), L = this.lit; this.time = time;
    this.body.position.y = heave; this.body.rotation.set(pitch, 0, roll); this.hinge.rotation.y = this.hingeG.rotation.y = clamp(door) * DOOR; this.steering.rotation.z = -steer * RATIO; this.steering.position.z = horn ? .0012 : 0;
    for (const w of this.wheels) { w.roll.rotation.x = wheel % (Math.PI * 2); if (w.front) w.pivot.rotation.y = steer; }
    // needles have a little weight, lamps a filament
    const go = (k, a, r) => { const n = this.needles[k].rotation; n.z = damp(n.z, a, r, dt); }, alive = rpm > 60 ? 1 : 0, tremble = alive * Math.sin(time * 41) * .004; go('speed', -SWEEP + 2 * SWEEP * clamp(Math.abs(speed) * 3.6 / 180), 9); go('rev', -SWEEP + 2 * SWEEP * clamp(rpm / 7000) + tremble, 14); go('fuel', (alive ? -16 : -56) * DEG, 1.2); go('temp', (alive ? 2 : -56) * DEG, .5);
    L.head = damp(L.head, clamp(lights), 16, dt); L.tail = damp(L.tail, .34 * clamp(lights) + 1.5 * clamp(brake), 20, dt); L.back = damp(L.back, clamp(reverse), 18, dt); L.dash = damp(L.dash, clamp(lights), 9, dt); this.glow.set(L.head, L.tail, L.back, L.dash * (inside ? 1 : .8));
    // from inside, the floor in front of the car does not show the car: its own bonnet is in the way
    const out = inside < .5; this.reflection.visible = out; for (const w of this.wheels) w.mirror.visible = out;
    this.object.updateWorldMatrix(true, false); this.inv.copy(this.object.matrixWorld).invert();
  }
  /** Light and reflections of the hall it is in, and of the one its platform is in. Every frame; it paces itself. */
  relight(world, force = false) { this.here.relight(world, this.object, force); if (force || this.stand.visible && (this.turn = (this.turn | 0) + 1 & 15) === 0) this.there.relight(world, this.stand, true); }
  /** Everything visible that can ever be seen, so that one hidden frame compiles and uploads it all. */
  warm(on) { for (const l of this.lods) { l.autoUpdate = !on; if (on) for (const q of l.levels) q.object.visible = true; } this.reflection.visible = on || this.reflection.visible; }
  dispose() { for (const m of this.mats) m.dispose(); for (const g of this.geos) g.dispose(); this.art.dispose(); this.object.removeFromParent(); this.stand.removeFromParent(); }
}
