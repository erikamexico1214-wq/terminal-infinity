// The Machine's voice: an old gas-plasma dot matrix, 84 x 40. From across the hall it is nothing but the count, as tall as the
// glass allows. Close by the count makes room for a line of text underneath: whole words, page by page, because a line that
// slides past would be smeared by the temporal anti-aliasing.
import * as THREE from 'three';
import { clamp, easeInOut } from './fx_common.js';
import { hash01 } from '../core/rng.js';

export const DOTS = [84, 40];
const [W, H] = DOTS;

// 5 x 7 letters, one byte per column, lowest bit on top
const FONT = Object.fromEntries(('A7E1111117E B7F49494936 C3E41414122 D7F4141221C E7F49494941 F7F09090901 G3E4149497A H7F0808087F I00417F4100 J2040413F01 K7F08142241 L7F40404040 M7F020C027F N7F0408107F O3E4141413E P7F09090906 Q3E4151215E R7F09192946 S4649494931 T01017F0101 U3F4040403F V1F2040201F W3F4038403F X6314081463 Y0708700807 Z6151494543 '
  + '03E5149453E 100427F4000 24261514946 32141454B31 41814127F10 52745454539 63C4A494930 70171090503 83649494936 9064949291E .6060 ,5030 \'0503 ?0201510906 /2010080402 -0808080808 !5F :3636 ◆081C3E1C08 ▼10207F2010').split(' ').map(s => [[...s][0], [...s].slice(1).join('').match(/../g).map(h => parseInt(h, 16))]));
FONT[' '] = [0, 0, 0];

// Digits as strokes in a box .62 wide and 1 high, y downwards; drawn as thick rounded lines at whatever size is needed.
const arc = (cx, cy, rx, ry, a, b, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * Math.PI / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
const GLYPH = {
  0: [arc(.31, .5, .31, .5, 0, 360, 40)], 1: [[[.06, .22], [.34, 0], [.34, 1]]], 2: [[...arc(.31, .29, .30, .29, -170, 28), [.02, 1], [.63, 1]]],
  3: [[...arc(.29, .26, .28, .26, -160, 90), ...arc(.29, .74, .32, .26, -90, 160)]], 4: [[[.46, 1], [.46, 0], [0, .69], [.64, .69]]], 5: [[[.57, 0], [.09, 0], [.05, .45], ...arc(.29, .69, .32, .31, -130, 150)]], '/': [[[0, 1.02], [.34, -.02]]],
};
const near2 = (px, py, [ax, ay], [bx, by]) => { const vx = bx - ax, vy = by - ay, t = clamp(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy || 1)); return Math.hypot(px - ax - vx * t, py - ay - vy * t); };
/** Bitmap of one glyph, h dots high. */
function raster(ch, h) {
  const k = h - 1 - Math.round(h * .13), pen = h * .075, w = Math.ceil((ch === '/' ? .34 : .64) * k + pen * 2), b = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let d = 9e9; for (const line of GLYPH[ch]) for (let i = 1; i < line.length; i++) d = Math.min(d, near2((x + .5 - pen) / k, (y + .5 - pen * .9) / k, line[i - 1], line[i])); b[y * w + x] = d * k < pen ? 255 : 0; }
  return { w, h, b };
}

const wide = text => [...text].reduce((w, c) => w + (FONT[c] || FONT['?']).length + 1, -1);

/** What it says while nobody has done anything for a while. It means well. */
export const LINES = [
  ['KEEP LOOKING', 'EVERYTHING 1 ◆', 'YOU LEFT|THE LIGHT ON', 'EXACT CHANGE|ONLY'],
  ['WARMER', 'KEEP LOOKING', 'YOUR COAT IS|STILL ON|THE HOOK', 'FOUR TO GO'],
  ['WARMER', 'SOMEBODY IS|WAITING UP', 'YOU LEFT|THE LIGHT ON', 'KEEP LOOKING'],
  ['MUCH WARMER', 'THE KETTLE|IS ON', 'DO YOU HAVE|YOUR KEY?', 'NEARLY THERE'],
  ['ONE MORE', 'NOT LONG NOW', 'WIPE YOUR FEET', 'YOU LEFT|THE LIGHT ON'],
  ['THANK YOU|FOR WAITING', 'NOBODY MOVE'],
];
const GIVE = ['▼ PUT IT HERE ▼', 'IS THAT MINE?', '▼ JUST BELOW ▼', 'DO NOT|SELL THEM'];

export class Display {
  constructor() {
    this.data = new Uint8Array(W * H); const t = this.texture = new THREE.DataTexture(this.data, W, H, THREE.RedFormat, THREE.UnsignedByteType); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
    this.big = {}; this.small = {}; for (const c of '012345/') { this.big[c] = raster(c, 36); this.small[c] = raster(c, 26); } this.reset();
  }
  reset() { this.count = 0; this.old = 0; this.flip = 1; this.close = 0; this.carrying = 0; this.n = 0; this.start(LINES[0][0]); this.said = null; this.hold = 0; this.clock = 1; this.dark = 0; this.last = ''; this.draw(); }
  /** Change the count; it rolls over like a petrol pump. */
  set(count, now = false) { if (count === this.count) return; this.old = this.count; this.count = count; this.flip = now ? 1 : 0; this.n = 0; this.next(); }
  /** Say something in particular for a while, then go back to musing. */
  say(text, seconds = 6) { this.said = text; this.hold = seconds; this.start(text); }
  /** '|' turns the page where it reads best; whatever is still too long is broken between words. */
  start(text) { this.pages = []; for (const part of text.split('|')) { let line = ''; for (const w of part.split(' ')) { const both = line ? line + ' ' + w : w; if (!line || wide(both) <= W - 2) line = both; else { this.pages.push(line); line = w; } } this.pages.push(line); } this.page = -1; this.turn(); }
  /** Next page of the present message; false after the last one. */
  turn() { if (++this.page >= this.pages.length) return false; this.line = this.pages[this.page]; this.x = Math.round((W - wide(this.line)) / 2); this.type = 0; this.wait = this.page === this.pages.length - 1 ? 3.4 : 2; return true; }
  next() { const L = this.carrying ? GIVE : LINES[this.count]; this.start(L[(this.n++) % L.length]); }

  /** @param s { near 0..1: is anybody close enough to read a line of text, carrying: number of crystals in the player's hands } */
  update(dt, s) {
    this.close = clamp(this.close + (s.near ? dt : -dt) / .5); if (this.flip < 1) this.flip = Math.min(1, this.flip + dt / .7); if (s.carrying !== this.carrying) { this.carrying = s.carrying; this.n = 0; if (!this.said) this.next(); }
    if (this.said && (this.hold -= dt) <= 0) { this.said = null; this.next(); }
    if ((this.clock += dt) < 1 / 24) return; const e = Math.min(this.clock, .1); this.clock = 0; this.type += e * 26;
    if ((this.wait -= e) <= 0 && !this.turn()) { if (this.said) { this.page = this.pages.length > 1 ? -1 : 0; if (this.page < 0) this.turn(); } else this.next(); }
    this.draw();
  }
  blit(g, x, y, top = 0, bottom = H) { for (let j = 0; j < g.h; j++) { const v = y + j; if (v < top || v >= bottom) continue; for (let i = 0; i < g.w; i++) if (g.b[j * g.w + i]) { const u = x + i; if (u >= 0 && u < W) this.data[v * W + u] = 255; } } }
  draw() {
    const D = this.data, near = this.close > .5, set = near ? this.small : this.big, h = near ? 26 : 36, top = near ? 1 : 2, gap = near ? 3 : 2, a = set[this.count], o = set[this.old], sl = set['/'], five = set[5], x = Math.round((W - a.w - sl.w - five.w - gap * 2) / 2);
    const key = `${near}${this.count}${this.flip < 1 ? this.flip : ''}${near ? this.line + Math.min(20, this.type | 0) : ''}${this.dark}`; if (key === this.last) return; this.last = key; D.fill(0); if (this.dark) { this.texture.needsUpdate = true; return; }
    const y = Math.round(easeInOut(this.flip) * (h + 4)); if (this.flip < 1) this.blit(o, x + ((a.w - o.w) >> 1), top - y, top, top + h); this.blit(a, x, top + h + 4 - y, top, top + h); this.blit(sl, x + a.w + gap, top); this.blit(five, x + a.w + sl.w + gap * 2, top);
    if (near) { let u = this.x, n = 0; for (const c of this.line) { const f = FONT[c] || FONT['?']; if (n++ < this.type) for (const col of f) { if (u >= 0 && u < W) for (let b = 0; b < 7; b++) if (col >> b & 1) D[(31 + b) * W + u] = 255; u++; } else u += f.length; u++; } }
    this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); }
}

/** One light bulb's worth of irregularity, for things that are old and plugged into nothing. */
export const flutter = (t, k) => 1 - .035 * hash01(Math.floor(t * 23), k) - (hash01(Math.floor(t * 9), k + 5) > .985 ? .22 : 0);

/** GLSL: the picture as seen by the shader. uv 0..1, v upwards. */
export const DISPLAY_GLSL = /* glsl */`
uniform sampler2D tDots;
vec3 dots(vec2 uv) {
  uv.y = 1. - uv.y; vec2 g = uv * vec2(${W}., ${H}.), f = fract(g) - .5; float w = max(length(dFdx(g)), length(dFdy(g))), d = length(f), sharp = smoothstep(.75, .30, w), on = texelFetch(tDots, clamp(ivec2(g), ivec2(0), ivec2(${W - 1}, ${H - 1})), 0).r;
  float bead = smoothstep(.47, .47 - max(.12, w), d), hot = smoothstep(.34, .0, d), mean = textureLod(tDots, uv, max(log2(w), 0.)).r, halo = textureLod(tDots, uv, 2.6).r;
  vec3 near = vec3(1., .34, .055) * (on * bead * 3.4 + halo * .16) + vec3(1., .62, .30) * on * hot * 1.6 + vec3(.030, .014, .008) * bead; return mix(vec3(1., .37, .075) * (mean * 2.7 + halo * .10), near, sharp);
}
`;
