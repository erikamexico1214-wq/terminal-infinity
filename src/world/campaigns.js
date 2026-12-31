// The ten campaigns on the terminal's light boxes. Each could hang in a real airport, and each is wrong in one small way.
//
// A campaign is a generator that paints on a 2D context whose units are already those of the poster: 1000 x 1500 upright, 2000 x
// 1000 across. It yields often. None of the advertisers exists.
import { rng } from '../core/rng.js';
import { Photo, blur, clamp, css, fbm, field, light, mix, noise, roundBox, sample, smooth, softbox } from './photo.js';
import { letter } from './lettering.js';
import { text } from './signart.js';

const TAU = Math.PI * 2;
const plate = (g, W, H, k = 1) => new Photo(Math.round(g.canvas.width * k), Math.round(g.canvas.height * k), W, H);

/* ================================================= watches: every one of them says 3:14 =================================== */

const WATCH_KEY = light(-38, 42, .62, .40, .12), WATCH_RIM = light(66, 8, .16, 1.1, .08), WATCH_TOP = light(10, 78, .9, .35, .2), E = [0, 0, 0];
/** What polished steel sees in the studio, by reflected direction. */
function studio(x, y, z, o) {
  const k = softbox(x, y, z, WATCH_KEY) * 4.4, r = softbox(x, y, z, WATCH_RIM) * 2.6, t = softbox(x, y, z, WATCH_TOP) * 1.5, f = .035 + .13 * smooth(-.4, .9, y) + .05 * smooth(.2, -.8, y);
  o[0] = k * .97 + r * 1.04 + t + f * .85; o[1] = k + r + t + f * .95; o[2] = k * 1.04 + r * .92 + t * 1.03 + f * 1.2; return o;
}
/** Light leaving metal whose normal leans by (nx, ny), y up. spread softens it along x and y the way brushing does. */
function metal(nx, ny, spread = 0) {
  const at = (a, b) => { const z = Math.sqrt(Math.max(.02, 1 - a * a - b * b)); return studio(2 * z * a, 2 * z * b, 2 * z * z - 1, E); };
  if (!spread) return at(nx, ny); let r = 0, g = 0, b = 0; for (const k of [-1, -.5, 0, .5, 1]) { at(nx + k * spread, ny + k * spread * .4); r += E[0]; g += E[1]; b += E[2]; } E[0] = r / 5; E[1] = g / 5; E[2] = b / 5; return E;
}
const over = (o, c, k, a, tint) => { for (let i = 0; i < 3; i++) o[i] = mix(o[i], c[i] * k * (tint ? tint[i] : 1), a); };
const STEEL = [1, 1, 1], GOLD = [1.06, .74, .40], ROSE = [1.06, .70, .50];

/** Per-pixel part of a watch: strap, lugs, crown, case and dial. Local units: 1 = radius of the case, y down. */
function watchBody(s, aa) {
  const D = s.dial, tint = s.metal, light1 = 2.30, light2 = .62, lobe = (a, m, w) => { const d = Math.cos(a - m); return Math.exp(-(1 - d * d) / w); };
  return (dx, dy, o, px, py) => {
    const r = Math.sqrt(dx * dx + dy * dy), fall = Math.exp(-dy * dy * .62), lx = Math.abs(dx), ly = Math.abs(dy), up = -Math.sign(dy), side = Math.sign(dx);
    if (r > .84) {
      const half = .555 - .05 * clamp((ly - .8) / 1.1), q = lx / half;                                          // strap: padded leather, stitched
      if (q < 1.03) {
        const nx = dx / half, grain = noise(px * .19, py * .16) * .6 + noise(px * .45, py * .4) * .5, crease = Math.max(0, fbm(px * .006, py * .045, 2)) * .22;
        const lean = -nx * nx * nx * .62 + grain * .09, key = clamp(.70 - .42 * nx + lean * .55 + up * .16 - crease, 0, 1.3), gloss = Math.exp(-(((nx + .42 + grain * .07) / .20) ** 2)) * .10 * (1 - q ** 6);
        let k = .30 * key * key + .035; const st = Math.abs(lx - half * .87), along = ly * 17 - Math.floor(ly * 17);
        const ditch = 1 - .45 * Math.exp(-((st / .016) ** 2)), shade = smooth(.93, 1.16, r) * .8 + .2, edge = 1 - smooth(1 - aa * 1.5, 1, q), end = 1 - .55 * smooth(.9, 1, q);
        k *= ditch * shade * fall * end; const t = (1 - smooth(.006, .013, st)) * smooth(0, .1, along) * smooth(.68, .58, along);
        for (let c = 0; c < 3; c++) o[c] = mix(o[c], mix(s.strap[c] * k + gloss * shade * fall * .5, s.thread[c] * (.25 + .5 * key) * shade * fall, t), edge);
      }
      const t = clamp((ly - .60) / .62), outer = .672 + .175 * (1 - t) ** 1.7, tip = 1.215 - .035 * clamp((lx - .58) / .1), in0 = .572;                  // lugs: brushed on top, polished along the outside
      if (lx > in0 - aa && lx < outer + aa && ly < tip + aa && r > .97) {
        const v = (lx - in0) / (outer - in0), cover = smooth(in0 - aa, in0 + aa, lx) * (1 - smooth(outer - aa, outer + aa, lx)) * (1 - smooth(tip - aa, tip + aa, ly)), bend = up * (.04 + .42 * t * t);
        if (v < .66) over(o, metal(side * .02, bend, .16), .55 * (1 + .10 * noise(lx * 240, ly * 9)), cover, tint); else over(o, metal(side * (.30 + (v - .66) * 1.1), bend, .04), .62, cover, tint);
        const under = smooth(1.05, .985, r) * .6; for (let c = 0; c < 3; c++) o[c] *= 1 - under * cover;
      }
      const kx = dx - 1.062; if (Math.abs(kx) < .066 && ly < .1) { const v = dy / .097, rib = Math.cos(dy * 150), cover = (1 - smooth(.056, .064, Math.abs(kx))) * (1 - smooth(.09, .099, ly)); over(o, metal(.25 * Math.max(0, kx) / .06, clamp(-v * .66 - rib * .30 * Math.sqrt(1 - Math.min(1, v * v)), -.95, .95), .05), .55, cover, tint); }   // crown
    }
    if (r > 1 + aa) return;
    const c = dx / r, u = -dy / r;                                                                                                  // outward, y up
    if (r > .955) { const k = (r - .955) / .045; over(o, metal(c * (.34 + k * .56), u * (.34 + k * .56), .03), .55, 1 - smooth(1 - aa, 1 + aa, r), tint); }
    else if (r > .868) { const q = (r - .912) / .044; over(o, metal(c * q * .74 + noise(r * 700, 3) * .012, u * q * .74), .62, 1, tint); }
    else if (r > .820) { const w = .5 - .5 * (c * -.66 + u * .75), k = smooth(.15, .95, w), h = smooth(.868, .82, r); over(o, [.05 + .50 * k, .055 + .52 * k, .065 + .55 * k], (.35 + .65 * h) * (.75 + .25 * k), 1); }                 // the wall down to the dial faces the light opposite it
    else {
      const a = Math.atan2(u, c), shade = smooth(.820, .770, r + .02 * (c * -.66 + u * .75)) * .6 + .4;
      if (s.matt) { const k = (.62 + .35 * (dx * -.5 - dy * .6)) * shade * (1 + .02 * noise(px * .6, py * .6)); o[0] = D[0] * k; o[1] = D[1] * k; o[2] = D[2] * k; }
      else {                                                 // sunray: every scratch runs out from the centre, so the light opens like a fan
        const fan = (.95 * lobe(a, light1, .12) + .42 * lobe(a, light2, .06) + .07) * (1 + .16 * noise(a * 46, 1.7) + .13 * noise(a * 170, r * 1.4)), k = fan * mix(1.20, .20, (r / .82) ** 2.2) * shade; o[0] = D[0] * k; o[1] = D[1] * k; o[2] = D[2] * k;
      }
      if (s.seconds) {
        const y = dy - .43, d = Math.sqrt(dx * dx + y * y);  // small seconds, turned like a record
        if (d < .222) { const b = Math.atan2(-y, dx), l = lobe(b, light1, .07) + .45 * lobe(b, light2, .035) + .09, e = smooth(.220, .210, d), k = l * (.8 + .3 * Math.sin(d * 640)) * .74; for (let i = 0; i < 3; i++) o[i] = mix(o[i], D[i] * k, e); const q = Math.exp(-(((d - .2155) / .0042) ** 2)) * (.2 + .8 * smooth(-.15, .2, dx + y)) * .24; o[0] += q; o[1] += q; o[2] += q; }
      }
    }
  };
}
/** Markers, hands and crystal of a watch, drawn over the developed photo. */
function watchFace(g, cx, cy, R, s, name) {
  const px = g.canvas.width / (s.across ? 2000 : 1000), at = (deg, rad) => [cx + Math.sin(deg * Math.PI / 180) * rad * R, cy - Math.cos(deg * Math.PI / 180) * rad * R], K = R / 415, tint = c => c.map((v, i) => v * s.metal[i]);
  const shadow = d => { g.shadowColor = d ? `rgba(0,1,5,${s.matt ? .5 : .8})` : 'transparent'; g.shadowBlur = d * K * px * 1.3; g.shadowOffsetX = d * .7 * K * px; g.shadowOffsetY = d * K * px * 1.4; };
  const bar = (deg, r0, r1, w0, w1, lift) => {              // a faceted bar: two long planes meeting on a ridge, each catching the studio differently
    const a = deg * Math.PI / 180, tx = Math.cos(a), ty = Math.sin(a), [x0, y0] = at(deg, r0), [x1, y1] = at(deg, r1), [mx, my] = at(deg, mix(r0, r1, .3));
    const side = k => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + tx * w0 * K * k * (w1 < 1 ? .7 : 1), y0 + ty * w0 * K * k * (w1 < 1 ? .7 : 1)); if (w1 < 1) g.lineTo(mx + tx * w0 * K * k, my + ty * w0 * K * k); g.lineTo(x1 + tx * w1 * K * k, y1 + ty * w1 * K * k); g.lineTo(x1, y1); g.closePath(); };
    shadow(lift); g.fillStyle = s.dark ? '#0c0d10' : '#556'; side(1); g.fill(); side(-1); g.fill(); shadow(0);
    for (const k of [1, -1]) {
      const facing = clamp(.5 + .5 * (tx * k * -.62 - ty * k * .62) * 1.25), c = s.dark ? [.012 + .10 * facing ** 3, .013 + .10 * facing ** 3, .016 + .11 * facing ** 3] : tint([.10 + 1.25 * facing ** 1.6, .11 + 1.28 * facing ** 1.6, .13 + 1.32 * facing ** 1.6]);
      const l = g.createLinearGradient(x0, y0, x1, y1); l.addColorStop(0, css(c)); l.addColorStop(.55, css(c.map(v => v * .72))); l.addColorStop(1, css(c.map(v => v * 1.15 + .02))); g.fillStyle = l; side(k); g.fill();
    }
  };
  const ink = s.matt ? 'rgba(28,28,32,' : 'rgba(228,238,246,';
  for (let m = 0; m < 60; m++) { const big = m % 5 === 0, [x0, y0] = at(m * 6, big ? .772 : .781), [x1, y1] = at(m * 6, .803); g.strokeStyle = ink + (big ? '.95)' : '.62)'); g.lineWidth = (big ? 3 : 1.7) * K; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
  if (s.numerals) for (let h = 1; h < 13; h++) { if (s.seconds && h === 6) continue; const [x, y] = at(h * 30, .635); letter(g, 'didone', String(h), x, y + 24 * K, 70 * K, { align: 'center', color: s.matt ? '#17181c' : 'rgba(238,243,248,.96)' }); }
  else for (let h = 0; h < 12; h++) { if (h === 6 && s.seconds) continue; if (h === 0) for (const d of [-2.3, 2.3]) bar(d, .590, .750, 6.4, 6.4, 4); else bar(h * 30, h % 3 ? .640 : .590, .750, 6.4, 6.4, 4); }
  if (s.seconds) {
    const sy = cy + .43 * R; for (let m = 0; m < 12; m++) { const a = m * TAU / 12; g.strokeStyle = ink + '.8)'; g.lineWidth = (m % 3 ? 1.4 : 2.6) * K; g.beginPath(); g.moveTo(cx + Math.sin(a) * .180 * R, sy - Math.cos(a) * .180 * R); g.lineTo(cx + Math.sin(a) * .200 * R, sy - Math.cos(a) * .200 * R); g.stroke(); }
    const a = 214 * Math.PI / 180; shadow(3); g.strokeStyle = g.fillStyle = css(s.dark ? [.02, .02, .025] : tint([.85, .88, .92])); g.lineWidth = 3 * K; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - Math.sin(a) * 24 * K, sy + Math.cos(a) * 24 * K); g.lineTo(cx + Math.sin(a) * .172 * R, sy - Math.cos(a) * .172 * R); g.stroke(); g.beginPath(); g.arc(cx, sy, 6 * K, 0, TAU); g.fill(); shadow(0);
  }
  letter(g, 'didone', 'HALVARD', cx, cy - .385 * R, 36 * K, { track: .16, align: 'center', color: ink + '.96)' }); if (R > 300) text(g, name || 'AUTOMATIC', cx, cy - .315 * R, 12.5 * K, { weight: 500, track: .26, align: 'center', color: ink + '.85)' });
  bar(97, -.10, .470, 14, .6, 8); bar(84, -.10, .735, 10.5, .6, 11);                                                                  // fourteen minutes past three
  shadow(5); g.fillStyle = css(tint([.5, .52, .56])); g.beginPath(); g.arc(cx, cy, 15 * K, 0, TAU); g.fill(); shadow(0); const l = g.createLinearGradient(cx - 10 * K, cy - 12 * K, cx + 10 * K, cy + 12 * K); l.addColorStop(0, css(tint([2.4, 2.5, 2.6]))); l.addColorStop(1, css(tint([.05, .055, .07]))); g.fillStyle = l; g.beginPath(); g.arc(cx, cy, 11 * K, 0, TAU); g.fill();
  g.save(); g.beginPath(); g.arc(cx, cy, .862 * R, 0, TAU); g.clip(); g.globalCompositeOperation = 'screen';                                                      // sapphire crystal: the window of the lamp, very faint
  const w = g.createLinearGradient(cx - R * .75, cy - R * .8, cx + R * .12, cy + R * .1); w.addColorStop(0, 'rgba(170,200,235,.30)'); w.addColorStop(.62, 'rgba(140,175,220,.10)'); w.addColorStop(1, 'rgba(120,160,210,.04)');
  g.fillStyle = w; g.beginPath(); g.moveTo(cx - R, cy - R); g.lineTo(cx + R * .34, cy - R); g.bezierCurveTo(cx - R * .02, cy - R * .2, cx - R * .3, cy + R * .25, cx - R * .62, cy + R); g.lineTo(cx - R, cy + R); g.closePath(); g.fill(); g.restore();
}

export function* watch(g) {
  const W = 1000, H = 1500, cx = 500, cy = 800, R = 408, ph = plate(g, W, H), s = { dial: [.034, .120, .350], metal: STEEL, strap: [.62, .235, .075], thread: [.80, .62, .42], seconds: true }, body = watchBody(s, 1.7 / R);
  yield* ph.expose((X, Y, o) => {
    const dx = (X - cx) / R, dy = (Y - cy) / R, r = Math.sqrt(dx * dx + dy * dy), glow = Math.exp(-Math.max(0, r - .7) * 1.7), n = 1 + .05 * fbm(X * .004, Y * .004, 2); o[0] = (.0040 + .021 * glow) * n; o[1] = (.0055 + .032 * glow) * n; o[2] = (.0085 + .058 * glow) * n; body(dx, dy, o, X, Y);
  }, null, (X, Y) => { const r = Math.hypot(X - cx, Y - cy) / R; return r > .80 && r < 1.33 && !(r > 1.02 && Math.abs(X - cx) < .5 * R); });
  yield* ph.bloom(.10, 26, .9); yield* ph.develop(g, { exposure: 1.2, grain: .02, seed: 11 });
  watchFace(g, cx, cy, R, s); yield;
  { const l = g.createLinearGradient(0, 0, 0, 330); l.addColorStop(0, 'rgba(3,6,12,.82)'); l.addColorStop(.72, 'rgba(3,6,12,.60)'); l.addColorStop(1, 'rgba(3,6,12,0)'); g.fillStyle = l; g.fillRect(0, 0, W, 330); const b = g.createLinearGradient(0, 1500, 0, 1240); b.addColorStop(0, 'rgba(3,6,12,.88)'); b.addColorStop(.7, 'rgba(3,6,12,.66)'); b.addColorStop(1, 'rgba(3,6,12,0)'); g.fillStyle = b; g.fillRect(0, 1240, W, 260); }
  letter(g, 'didone', 'Accurate to the minute.', 500, 190, 80, { align: 'center', color: '#f1f4f7' }); letter(g, 'didone', 'HALVARD', 500, 1402, 49, { track: .30, align: 'center', color: '#f1f4f7' }); text(g, 'This one.', 500, 1448, 21, { weight: 500, track: .04, align: 'center', color: '#a9b6c6' });
}
/** Five watches for five cities, as in the lobby of a good hotel. */
export function* watches(g) {
  const W = 2000, H = 1000, cy = 470, R = 163, ph = plate(g, W, H), xs = [232, 616, 1000, 1384, 1768];
  const S = [{ dial: [.72, .70, .66], metal: STEEL, strap: [.075, .065, .06], thread: [.10, .09, .09], matt: true, dark: true, numerals: true }, { dial: [.020, .150, .100], metal: GOLD, strap: [.30, .135, .055], thread: [.6, .42, .24], seconds: true }, { dial: [.034, .120, .350], metal: STEEL, strap: [.62, .235, .075], thread: [.80, .62, .42], seconds: true }, { dial: [.030, .030, .034], metal: STEEL, strap: [.10, .10, .11], thread: [.5, .5, .5], numerals: true }, { dial: [.80, .62, .50], metal: ROSE, strap: [.44, .30, .23], thread: [.8, .68, .56], matt: true, dark: true }].map(s => ({ ...s, across: true }));
  const bodies = S.map(s => watchBody(s, 2 / R)), cast = (x, y) => Math.max(smooth(1.32, .92, Math.hypot(x - .14, y - .16)), 1 - smooth(.46, .74, Math.abs(x - .14)));
  yield* ph.expose((X, Y, o) => {
    let i = 0; for (let k = 1; k < 5; k++) if (Math.abs(X - xs[k]) < Math.abs(X - xs[i])) i = k;                                                        // warm grey card behind them, with their shadows on it
    const dx = (X - xs[i]) / R, dy = (Y - cy) / R, l = .40 - .16 * smooth(100, 1000, Y) - .10 * ((X - 760) / 1300) ** 2, k = l * (1 - Math.max(cast(dx, dy), cast(dx + 384 / R, dy), cast(dx - 384 / R, dy)) * .62) * (1 + .012 * noise(X * .3, Y * .3));
    o[0] = k * 1.02; o[1] = k * .97; o[2] = k * .90; bodies[i](dx, dy, o, X * 2.2, Y * 2.2);
  }, null, (X, Y) => Y > cy - 1.3 * R && Y < cy + 1.3 * R);
  yield* ph.bloom(.06, 20, 1.2); yield* ph.develop(g, { exposure: 1.2, grain: .016, seed: 12 });
  for (let i = 0; i < 5; i++) { watchFace(g, xs[i], cy, R, S[i]); yield; }
  const city = ['London', 'New York', 'Tokyo', 'S\u00e3o Paulo', 'Home']; g.fillStyle = '#211c18'; g.fillRect(0, 772, W, 228);
  for (let i = 0; i < 5; i++) text(g, city[i], xs[i], 826, 26, { weight: 500, align: 'center', color: '#efe6da' });
  letter(g, 'didone', 'Wherever you are.', 96, 936, 66, { color: '#f4ece1' }); letter(g, 'didone', 'HALVARD', W - 96, 934, 50, { track: .30, align: 'right', color: '#f4ece1' });
}

/* ================================================= perfume ================================================================ */

/** ALMOST. The bottle is nearly full; its reflection is nearly empty. */
export function* perfume(g) {
  const W = 1000, H = 1500, ph = plate(g, W, H), FLOOR = 1172, bw = 226, top = 640, cy = (top + FLOOR) / 2, bh = (FLOOR - top) / 2, T = [0, 0, 0];
  const back = (X, Y, o) => {                                // a lamp behind the bottle on a rose backdrop, falling off into wine red
    const dx = (X - 500) / 400, dy = (Y - 850) / 520, q = dx * dx + dy * dy, a = Math.exp(-q * 1.35), b = Math.exp(-q * 5.5), v = fbm(X * .0016 + 3, Y * .0011, 3) * .12;
    o[0] = .026 + .74 * a * (1 + v) + 1.10 * b; o[1] = .0022 + .105 * a * (1 + v) + .56 * b; o[2] = .0075 + .100 * a * (1 + v) + .36 * b; return o;
  };
  const strip = (x, y, x0, x1, y0, y1, s, s2) => smooth(x0 - s, x0 + s, x) * (1 - smooth(x1 - s2, x1 + s2, x)) * smooth(y0 - 14, y0 + 14, y) * (1 - smooth(y1 - 26, y1 + 26, y));
  const gold = (nx, ny, o, k) => { const l = clamp(.5 + nx * -.62 + ny * .35), v = .05 + 1.7 * smooth(.58, .82, l) * (1 - smooth(.86, 1, l) * .6) + .55 * smooth(.30, .16, l) + .25 * l; o[0] = v * 1.02 * k; o[1] = v * .66 * k; o[2] = v * .34 * k; };
  /** Everything above the floor. level is where the perfume ends inside the bottle. */
  const scene = (X, Y, o, level) => {
    back(X, Y, o); const x = X - 500, y = Y - cy;
    const d = roundBox(x, y, bw, bh, 34);
    if (d < 1.5) {
      const e = -d, ax = Math.abs(x) / bw, side = Math.abs(x) - bw > Math.abs(y) - bh ? 1 : 0, sx = Math.sign(x), sy = Math.sign(y), bevel = clamp(1 - e / 15), wall = roundBox(x, y + 24, bw - 40, bh - 66, 46);
      // through the thick walls the backdrop is seen from the wrong side: bright where it was dark
      const bend = side ? sx * -(1 - clamp(e / 42)) * 760 : 0, lift = side ? 0 : sy * -(1 - clamp(e / 70)) * 420; back(500 + x * .90 + bend, Y + lift, T); let r = T[0] * .72, u = T[1] * .74, b = T[2] * .76;
      if (wall > 0 && y > 0 && !side) { const q = clamp((e) / 84), wave = .5 + .5 * Math.sin(q * 15 + x * .010) * Math.cos(x * .021), k = .35 + 1.15 * wave * (1 - ax * ax); r *= k * 1.10; u *= k * .72; b *= k * .60; }          // the heel of the bottle gathers light from the liquid
      if (wall < 0) {
        const in0 = -wall, thick = .35 + .65 * Math.sqrt(clamp(in0 / 90)), men = Y - level - 7 * Math.exp(-in0 / 16) * -1;
        if (men > 0) {
          const dep = thick * (1 + .5 * smooth(level, FLOOR, Y)), hot = Math.exp(-(((x + 40) / 200) ** 2) - ((Y - 990) / 210) ** 2); r = T[0] * Math.exp(-.12 * dep) * .98 + .36 * hot; u = T[1] * Math.exp(-1.02 * dep) * 1.10 + .085 * hot; b = T[2] * Math.exp(-2.9 * dep) + .012 * hot; const deep = .55 + .45 * clamp(in0 / 95); r *= .3 + .7 * deep; u *= deep * deep; b *= deep * deep;
          const line = Math.exp(-((men / 5) ** 2)); r += .70 * line; u += .30 * line; b += .14 * line; const under = Math.exp(-(((men - 17) / 11) ** 2)) * .4; r *= 1 - under; u *= 1 - under; b *= 1 - under;
          const swirl = Math.max(0, fbm(X * .006 + .4 * noise(X * .01, Y * .01), Y * .0032, 3)) * .28; r += swirl * .5; u += swirl * .16; b += swirl * .03;
        } else { const wet = Math.max(0, noise(X * .035, Y * .004 + 5)) * smooth(level - 110, level, Y) * .10; r = r * .92 + wet; u = u * .92 + wet * .7; b = b * .94 + wet * .6; }
        const lip = Math.exp(-((in0 / 4.5) ** 2)), lk = lip * (1.05 - .5 * clamp(x / 160, -1, 1)); r = r * (1 - .55 * lip) + .16 * lk; u = u * (1 - .55 * lip) + .10 * lk; b = b * (1 - .55 * lip) + .09 * lk;
      }
      const dark = side ? smooth(20, 3, e) * .82 : smooth(14, 2, e) * .6; r *= 1 - dark; u *= 1 - dark; b *= 1 - dark;
      const rim = bevel ** 5 * (sx < 0 ? 1.15 : .75) * (side ? 1 : .6), flash = strip(x, Y, -172, -132, top + 34, FLOOR - 96, 2, 14) * (.30 - .20 * smooth(top, FLOOR, Y)) + strip(x, Y, 189, 197, top + 60, FLOOR - 130, 1.5, 2.5) * .62 + strip(x, Y, -205, -199, top + 46, FLOOR - 74, 1.5, 2.5) * .7;
      const w = rim + flash; r += w; u += w * .90; b += w * .86; const a = 1 - smooth(-1.4, 1.4, d); o[0] = mix(o[0], r, a); o[1] = mix(o[1], u, a); o[2] = mix(o[2], b, a);
    }
    if (Y < top + 2 && Y > top - 62 && Math.abs(x) < 72) {        // gold collar, turned
      const h = Math.abs(x) < 66 || Y < top - 8 ? 1 : 0, nx = clamp(x / 69, -1, 1), step = (Y - top + 62) / 62; if (h) { gold(nx * .95, step < .12 || (step > .5 && step < .56) ? -.7 : .1, T, step > .5 && step < .56 ? .5 : .95); const a = 1 - smooth(65, 67.5, Math.abs(x)); for (let c = 0; c < 3; c++) o[c] = mix(o[c], T[c], a); }
    }
    const sd = roundBox(x, Y - (top - 62 - 84), 104, 84, 15);
    if (sd < 1.5) {                                          // a block of polished black glass
      const e = -sd, side = Math.abs(x) - 104 > Math.abs(Y - (top - 146)) - 84, t = (Y - (top - 230)) / 168, bev = clamp(1 - e / 11), k = .010 + .07 * smooth(.9, -.2, t + x / 420) ** 2 + strip(x, Y, -80, -44, top - 212, top - 92, 2, 10) * .42 + strip(x, Y, 86, 90, top - 210, top - 90, 1, 1.6) * .5, rim = bev ** 2.5 * (side ? (x < 0 ? .85 : .55) : (Y < top - 146 ? 1.1 : .12));
      const a = 1 - smooth(-1.4, 1.4, sd); T[0] = k * 1.05 + rim * 1.0 + .05 * t; T[1] = k * .92 + rim * .80 + .012 * t; T[2] = k * .95 + rim * .76 + .012 * t; for (let c = 0; c < 3; c++) o[c] = mix(o[c], T[c], a);
    }
  };
  const mirror = new Photo(250, 375, W, H); yield* mirror.expose((X, Y, o) => scene(X, Y, o, 1058), [0, 780, W, FLOOR]);
  const near = [0, 1, 2].map(c => { const f = new Float32Array(250 * 375); for (let i = 0; i < f.length; i++) f[i] = Math.min(mirror.d[i * 3 + c], 2); return blur(f, 250, 375, .6, 1.2); }), far = near.map(f => blur(f.slice(), 250, 375, 3.2, 9)); yield;
  yield* ph.expose((X, Y, o) => {
    if (Y < FLOOR) { scene(X, Y, o, 772); const dim = smooth(FLOOR - 26, FLOOR, Y) * .35; if (Math.abs(X - 500) > bw) for (let c = 0; c < 3; c++) o[c] *= 1 - dim; return; }
    const q = (Y - FLOOR) / 328, m = 2 * FLOOR - Y, t = smooth(0, .8, q), k = .30 * (1 - q) ** 1.6 + .035, touch = Math.exp(-(((Y - FLOOR) / 5) ** 2)) * (Math.abs(X - 500) < bw + 6 ? .85 : .2);      // wet black stone
    for (let c = 0; c < 3; c++) o[c] = (mix(sample(near[c], mirror, X, m), sample(far[c], mirror, X, m), t) * k + [.0055, .0015, .0028][c]) * (1 - touch);
  }, null, (X, Y) => Y < FLOOR && Y > 380 && X > 262 && X < 738 && (Math.abs(X - 500) > 172 || Y < top + 60 || Y > FLOOR - 110));
  yield* ph.bloom(.16, 34, .95); yield* ph.develop(g, { exposure: 1.05, grain: .022, seed: 21 });
  letter(g, 'garamond', 'ALMOST', 500 + 6, 936, 62, { track: .20, align: 'center', color: 'rgba(255,240,226,.95)' }); text(g, 'EAU DE PARFUM', 503, 972, 13.5, { weight: 500, track: .30, align: 'center', color: 'rgba(255,232,214,.85)' });
  letter(g, 'garamond', 'ALMOST', 516, 236, 176, { track: .20, align: 'center', color: '#fff0e4' }); letter(g, 'garamondItalic', 'You nearly remember it.', 500, 330, 66, { align: 'center', color: '#ffdfcd' });
}

/* ================================================= airline ================================================================ */

/** Still Air. A sea of cloud at sunset, seen over the wing. Nobody has asked to land. */
export function* airline(g) {
  const W = 2000, H = 1000, ph = plate(g, W, H), { w, h, d } = ph, HZ = 470, F = 1500, SUN = [1385, 428], T = [0, 0, 0];
  const sky = (X, Y, o) => {
    const e = Math.max(0, (HZ - Y) / HZ), dx = (X - SUN[0]) / 1000, dy = (Y - SUN[1]) / 1000, r2 = dx * dx + dy * dy, warm = Math.exp(-e * 5.0) * (.48 + .40 * Math.exp(-dx * dx * 1.6)), mid = Math.exp(-e * 2.0);
    o[0] = .030 + .13 * mid + 1.04 * warm; o[1] = .085 + .165 * mid + .44 * warm; o[2] = .225 + .18 * mid + .10 * warm;
    const halo = .85 * Math.exp(-r2 * 60) + .30 * Math.exp(-r2 * 7), disc = 34 * Math.exp(-r2 * 7000) + 2.6 * Math.exp(-r2 * 700); o[0] += halo * 1.3 + disc; o[1] += halo * .74 + disc * .82; o[2] += halo * .30 + disc * .55; return o;
  };
  yield* ph.expose((X, Y, o) => { sky(X, Math.min(Y, HZ), o); const c = Math.max(0, fbm(X * .0011 + 5, Y * .011, 4) - .05) * smooth(40, 200, Y) * smooth(HZ, HZ - 90, Y) * .9; o[0] += c * .75; o[1] += c * .36; o[2] += c * .22; });        // thin high cirrus
  // The cloud deck is a height field, walked from near to far for every column so that near billows hide far ones.
  const N = 250, near = 1.15, grow = Math.pow(75 / near, 1 / N), prev = new Float32Array(N + 1), zs = Float32Array.from({ length: N + 1 }, (_, i) => near * grow ** i), puff = (x, z) => { let s = 0, a = 1, k = 0, X = x, Z = z; for (let i = 0; i < 5; i++) { const n = Math.min(1, Math.abs(noise(X, Z)) * 1.55); s += a * Math.sqrt(n * (1.6 - .6 * n)); k += a; a *= .46; const t = X * 1.7 + Z * 1.15 + 4.7; Z = Z * 1.7 - X * 1.15 + 1.9; X = t; } return s / k; };
  const field2 = (x, z) => { const big = noise(x * .13 + 2.2, z * .13 + 8.1); return -1.34 + .34 * big + (.66 + .40 * big) * puff(x * .50, z * .50); };
  for (let X = 0; X < w; X++) {
    const px = (X + .5) * ph.sx, dirx = (px - W / 2) / F, sunx = (px - SUN[0]) / 1000, hz = sky(px, HZ - 2, [0, 0, 0]), sx = (SUN[0] - W / 2) / F; let y = h, pr = 0, pg = 0, pb = 0, ph0 = 0;
    for (let i = 0; i <= N; i++) {
      const z = zs[i], x = dirx * z, v = field2(x, z), Yp = (HZ + F * -v / z * .62) / ph.sy;
      const step = ph.sx / F * z, dzx = X ? clamp((v - prev[i]) / step, -3, 3) : 0, dzz = i ? clamp((v - ph0) / (z - zs[i - 1]), -3, 3) : 0; prev[i] = v; ph0 = v;
      if (Yp >= y) { continue; }
      const inv = 1 / Math.sqrt(1 + dzx * dzx * .8 + dzz * dzz * .8), nx = -dzx * inv, nz = -dzz * inv, ny = inv, sun = clamp((nx * sx * .9 + nz * .9 + ny * .30) * .62 + .30), top = smooth(-1.12, -.46, v), open = .30 + .70 * top, fog = 1 - Math.exp(-z / 21);
      const lit = sun ** 1.6 * (.50 + .75 * Math.exp(-sunx * sunx * 1.2)) * (.35 + .75 * top), back = Math.exp(-sunx * sunx * 2.4) * top * .16;            // sunlight from behind also glows through the thin crowns
      let r = .235 * open + 1.12 * lit + back, gg = .240 * open + .60 * lit + back * .62, b = .375 * open + .36 * lit + back * .36; r = mix(r, hz[0] * .96, fog); gg = mix(gg, hz[1] * .95, fog); b = mix(b, hz[2] * 1.05, fog);
      const y0 = Math.max(0, Math.ceil(Yp - .5)), y1 = Math.min(h, y); if (y === h) { pr = r; pg = gg; pb = b; }
      for (let q = y0; q < y1; q++) { const t = clamp((q - Yp) / Math.max(1, y - Yp)), k = (q * w + X) * 3; d[k] = mix(r, pr, t); d[k + 1] = mix(gg, pg, t); d[k + 2] = mix(b, pb, t); }
      pr = r; pg = gg; pb = b; y = Math.min(y, y0);
    }
    if ((X & 15) === 15) yield;
  }
  {                                                        // the deck is a kilometre behind the wing: slightly out of focus
    const y0 = Math.floor(HZ / ph.sy) - 6, n = h - y0, f = new Float32Array(w * n); for (let c = 0; c < 3; c++) { for (let i = 0, k = y0 * w * 3 + c; i < f.length; i++, k += 3) f[i] = d[k]; blur(f, w, n, 2.1, 1.5); for (let i = 0, k = y0 * w * 3 + c; i < f.length; i++, k += 3) d[k] = f[i]; yield; }
  }
  yield* wingSkin(ph, SUN); yield* ph.bloom(.26, 60, .95); yield* ph.develop(g, { exposure: 1.02, grain: .012, seed: 31 });
  wing(g); yield;
  letter(g, 'geo', 'Non-stop since 1987.', 104, 198, 124, { color: '#fff' }); letter(g, 'geo', 'STILL AIR', 1896, 184, 62, { track: .34, align: 'right', color: '#fff' }); text(g, '214 passengers. No arrivals.', 108, 262, 31, { weight: 500, color: 'rgba(255,255,255,.92)' });
}
/** The wing: skin per pixel in span and chord coordinates, seams and winglet drawn on top. */
const LE = [[-40, 706], [1430, 508]], TE = [[640, 1040], [1492, 531]];
function* wingSkin(ph, sun) {
  const a = LE[0], b = LE[1], c = TE[0], e = TE[1], D = (a[0] - b[0]) * (c[1] - e[1]) - (a[1] - b[1]) * (c[0] - e[0]), t = ((a[0] - c[0]) * (c[1] - e[1]) - (a[1] - c[1]) * (c[0] - e[0])) / D, A = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];   // where leading and trailing edge would meet
  const s0 = (b[1] - a[1]) / (b[0] - a[0]), s1 = (e[1] - c[1]) / (e[0] - c[0]);
  yield* ph.expose((X, Y, o) => {
    const s = (Y - A[1]) / (X - A[0]), v = (s - s0) / (s1 - s0), u = (X + 40) / 1470; if (X > 1492 - 62 * (1 - v) || v < -.004 || v > 1.004) return;
    const grime = 1 + .030 * fbm(u * 26, v * 1.6, 3), panel = 1 + .035 * noise(Math.floor(u * 9.2) * 3.7 + .5, Math.floor(v * 4.4) * 5.3 + .5), graze = u * u, glow = Math.exp(-(((X - sun[0] + 60) / 520) ** 2)), nose = Math.exp(-v * 16), camber = 1 - .52 * smooth(.02, 1, v), far = Math.exp(-(((v - .30) / .20) ** 2));
    let r = .175 * camber + .30 * nose + (.50 * graze + .30 * far * glow) * camber * glow + .10 * graze, q = .185 * camber + .235 * nose + (.27 * graze + .16 * far * glow) * camber * glow + .07 * graze, k = .262 * camber + .18 * nose + (.14 * graze + .07 * far * glow) * camber * glow + .06 * graze;
    const m = grime * panel, soft = smooth(-.004, .004, v) * (1 - smooth(.996, 1.004, v)); o[0] = mix(o[0], r * m, soft); o[1] = mix(o[1], q * m, soft); o[2] = mix(o[2], k * m, soft);
  }, [0, 480, 1500, 1000]);
}
function wing(g) {
  const P = (u, v) => [mix(mix(LE[0][0], LE[1][0], u), mix(TE[0][0], TE[1][0], u), v), mix(mix(LE[0][1], LE[1][1], u), mix(TE[0][1], TE[1][1], u), v)], path = pts => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); };
  const line = (a, b, c, l) => { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }, seam = (a, b, k, l) => { line(a, b, `rgba(20,20,34,${k})`, l); line([a[0], a[1] + l * .8], [b[0], b[1] + l * .8], `rgba(255,236,214,${k * .35})`, l * .6); };
  g.save(); for (const [v, k] of [[.13, .55], [.60, .30], [.735, .62]]) seam(P(0, v), P(1, v), k, 2.6);
  for (const u of [.12, .27, .41, .545, .67, .78, .88]) seam(P(u, .13), P(u, .735), .17, 1.8); for (const u of [.34, .60, .83]) seam(P(u, .735), P(u, 1), .7, 3.6); for (const u of [.2, .5, .75]) seam(P(u, 0), P(u, .13), .42, 2.2);
  for (let k = 0; k < 4; k++) { const u0 = .38 + k * .062; path([P(u0, .42), P(u0 + .056, .42), P(u0 + .056, .60), P(u0, .60)]); g.closePath(); g.strokeStyle = 'rgba(20,20,34,.34)'; g.lineWidth = 1.6; g.stroke(); }                        // spoilers
  line(P(0, 0), P(1, 0), 'rgba(255,238,216,.92)', 3.4); line(P(0, 1), P(1, 1), 'rgba(16,16,30,.75)', 4);
  for (const u of [.25, .50, .73]) { const [x, y] = P(u, .97), s = 1.05 - u * .72, e = g.createLinearGradient(x - 20 * s, y - 24 * s, x - 34 * s, y + 44 * s); e.addColorStop(0, '#a79a9c'); e.addColorStop(.35, '#62647a'); e.addColorStop(1, '#1f2132'); g.fillStyle = e; g.beginPath(); g.moveTo(x - 118 * s, y - 24 * s); g.bezierCurveTo(x - 70 * s, y + 16 * s, x + 20 * s, y + 52 * s, x + 128 * s, y + 38 * s); g.bezierCurveTo(x + 90 * s, y + 6 * s, x + 40 * s, y - 20 * s, x - 6 * s, y - 32 * s); g.closePath(); g.fill(); }      // flap track fairings
  // winglet in the company's colour, with its mark: a circle that does not close
  g.beginPath(); g.moveTo(1426, 509); g.bezierCurveTo(1478, 500, 1502, 446, 1530, 296); g.lineTo(1574, 288); g.bezierCurveTo(1562, 420, 1554, 502, 1494, 533); g.closePath(); const l = g.createLinearGradient(1470, 420, 1572, 436); l.addColorStop(0, '#0a2c3b'); l.addColorStop(.5, '#125064'); l.addColorStop(.9, '#2f7c88'); l.addColorStop(1, '#ffd9ac'); g.fillStyle = l; g.fill(); line([1530, 296], [1574, 288], '#fff3e4', 2.6);
  g.strokeStyle = '#fff'; g.lineWidth = 3.6; g.beginPath(); g.ellipse(1534, 392, 10, 14.5, .14, -.6, 4.6); g.stroke();
  const nav = g.createRadialGradient(1474, 514, 0, 1474, 514, 30); nav.addColorStop(0, 'rgba(226,255,236,1)'); nav.addColorStop(.14, 'rgba(120,255,176,.8)'); nav.addColorStop(1, 'rgba(60,255,140,0)'); g.fillStyle = nav; g.fillRect(1440, 480, 70, 70); g.restore();
}

/* ================================================= insurer ================================================================ */

/** Distance to a convex polygon (counter-clockwise with y up), negative inside. */
function convex(pts) {
  const e = pts.map((p, i) => { const q = pts[(i + 1) % pts.length], x = q[1] - p[1], y = p[0] - q[0], l = Math.hypot(x, y); return [x / l, y / l, (x * p[0] + y * p[1]) / l]; });
  return (x, y) => { let d = -1e9; for (const [a, b, c] of e) { const v = a * x + b * y - c; if (v > d) d = v; } return d; };
}
const cover = (d, s = 1.2) => 1 - smooth(-s, s, d), lay = (o, r, g, b, a) => { o[0] += (r - o[0]) * a; o[1] += (g - o[1]) * a; o[2] += (b - o[2]) * a; o[3] += (1 - o[3]) * a; };

/** Constant Mutual. One house, five times. One sentence, three times. */
export function* insurer(g) {
  const W = 2000, H = 1000, ph = plate(g, W, H), BASE = 782, r = rng(0x1987);
  const facade = convex([[-150, 0], [0, 0], [0, 154], [-75, 246], [-150, 154]]), wall = convex([[0, 4], [168, 14], [168, 152], [0, 154]]), roof = convex([[-4, 143], [186, 141], [104, 250], [-80, 257]]), rake = convex([[-172, 139], [-158, 131], [-66, 246], [-80, 262]]), stack = convex([[52, 214], [84, 214], [84, 286], [52, 286]]), cap = convex([[47, 284], [89, 284], [86, 298], [50, 298]]), eave = convex([[-6, 134], [186, 132], [188, 146], [-8, 148]]);
  const firs = Array.from({ length: 130 }, (_, i) => [i * 16 + r.range(-7, 7), r.range(46, 120), r.range(13, 24)]);
  /** One house, x and y in its own units, painted over o = premultiplied colour and coverage. */
  const house = (x, y, o) => {
    if (x < -190 || x > 200) return;
    if (y > 296) { const s = (y - 296) / 124, cx = 68 + 34 * s + 9 * Math.sin(s * 6 + .8), w = 7 + 26 * s; const a = Math.exp(-(((x - cx) / w) ** 2)) * .30 * (1 - s) * smooth(0, .06, s); lay(o, .34, .33, .42, a); }
    const board = 1 - .30 * Math.exp(-(((x * .1 - Math.round(x * .1)) / .11) ** 2)); let c = cover(stack(x, y)); if (c) { const m = .8 + .2 * smooth(84, 52, x) - .1 * (Math.abs((y / 9) % 1 - .5) > .42 ? 1 : 0); lay(o, .058 * m, .034 * m, .045 * m, c); } c = cover(cap(x, y), 2); if (c) lay(o, .20, .27, .44, c);
    c = cover(wall(x, y)); if (c) { const sh = .55 + .45 * smooth(150, 96, y); lay(o, .060 * sh * board, .0105 * sh * board, .0125 * sh * board, c); const win = Math.max(Math.abs(x - 88) - 26, Math.abs(y - 84) - 27); if (win < 6) { lay(o, .15, .17, .25, cover(win - 5)); const p = Math.max(cover(Math.abs(x - 88) - 2), cover(Math.abs(y - 88) - 2)); lay(o, .012 + .02 * smooth(60, 112, y), .020 + .03 * smooth(60, 112, y), .045 + .05 * smooth(60, 112, y), cover(win)); lay(o, .15, .17, .25, p * cover(win)); } }
    c = cover(facade(x, y)); if (c) {
      const sh = (.62 + .38 * smooth(230, 60, y)) * (1 + .5 * Math.exp(-(((x + 52) / 60) ** 2) - ((y - 92) / 60) ** 2)); let R = .130 * sh * board, G = .0215 * sh * board, B = .0205 * sh * board;
      const door = Math.max(Math.abs(x + 116) - 17, Math.abs(y - 42) - 43); if (door < 5) { const f = cover(door); R = mix(.17, .020, f); G = mix(.19, .034, f); B = mix(.28, .048, f); if (f > .5 && Math.hypot(x + 104, y - 42) < 2.4) { R = .5; G = .36; B = .18; } }
      const win = Math.max(Math.abs(x + 52) - 29, Math.abs(y - 92) - 33); if (win < 6) {
        const f = cover(win), glow = .62 + .46 * Math.exp(-(((x + 58) / 26) ** 2) - ((y - 104) / 24) ** 2); let a = 2.3 * glow, b = 1.18 * glow, d = .40 * glow;
        const cur = smooth(-68, -76, x) + smooth(-36, -28, x); a *= 1 - .45 * Math.min(1, cur); b *= 1 - .55 * Math.min(1, cur); d *= 1 - .5 * Math.min(1, cur);                                     // curtains
        const who = Math.min(Math.hypot((x + 46) / 7.4, (y - 98) / 9.4) - 1, Math.hypot((x + 46) / 14.5, (y - 66) / 23) - 1), s = 1 - smooth(-.10, .10, who); a = mix(a, .050, s); b = mix(b, .022, s); d = mix(d, .016, s);     // someone, looking out
        const bars = Math.max(cover(Math.abs(x + 63) - 1.6), cover(Math.abs(y - 112) - 1.6)); a = mix(a, .17, bars); b = mix(b, .16, bars); d = mix(d, .19, bars); R = mix(.20, a, f); G = mix(.20, b, f); B = mix(.26, d, f);
      }
      lay(o, R, G, B, c);
    }
    c = cover(roof(x, y), 1.6); if (c) { const k = .78 + .30 * smooth(140, 256, y) + .10 * fbm(x * .02 + 3, y * .03, 2); lay(o, .150 * k, .215 * k, .385 * k, c); } c = cover(eave(x, y), 3); if (c) lay(o, .215, .285, .47, c); c = cover(rake(x, y), 3); if (c) lay(o, .165, .225, .39, c);
    const drift = 7 + 6 * noise(x * .03, 2.2); if (y < drift && y > -4) lay(o, .115, .165, .30, smooth(drift + 2, drift - 5, y) * smooth(-172, -150, x) * smooth(190, 172, x));
  };
  const step = Math.round(400 / ph.sx) * ph.sx, hills = Float32Array.from({ length: ph.w }, (_, i) => 585 + 26 * fbm((i + .5) * ph.sx * .0016, 1.7, 2)), local = X => X - Math.floor(X / step) * step - 186;
  yield* ph.expose((X, Y, o) => {
    const hill = hills[X / ph.sx | 0];
    if (Y <= hill + 2) {
      const t = clamp(Y / 600); o[0] = mix(.011, .30, t ** 2.6); o[1] = mix(.026, .165, t * t); o[2] = mix(.075, .225, t ** 1.4); if (Y > 120) { const cloud = Math.max(0, fbm(X * .0013, Y * .006 + 4, 3)) * smooth(120, 520, Y) * .22; o[0] += cloud * .5; o[1] += cloud * .22; o[2] += cloud * .26; }
      if (Y > hill - 124) {                                  // a wood behind the houses, out of focus
        let c = 0; const k0 = Math.max(0, Math.floor(X / 16) - 2); for (let k = k0; k < Math.min(firs.length, k0 + 5); k++) { const f = firs[k], h = hill + 6 - Y; if (h > 0 && h < f[1]) c = Math.max(c, smooth(5, -4, Math.abs(X - f[0]) - f[2] * (1 - h / f[1]) * (.82 + .18 * Math.sin(h * .55)))); } if (c) lay(o, .010, .020, .042, c * .94);
      }
    }
    if (Y > hill) {                                          // snow
      const z = clamp((Y - hill) / (H - hill)), k = .62 + .5 * z + .26 * fbm(X * .0022, Y * .009, 3) + .035 * noise(X * .05, Y * .16); lay(o, .098 * k, .150 * k, .285 * k, smooth(0, 5, Y - hill)); if (noise(X * 1.7, Y * 2.3) > .86) { o[0] += .06; o[1] += .07; o[2] += .09; }
      const x = local(X), q = Y - BASE + 8;
      if (q > 0) {                                           // light from the window lies on the snow, bars and all
        const wx = (x + 52) / (32 + q * .30), a = smooth(1.12, .86, Math.abs(wx)) * Math.exp(-q / 86) * smooth(0, 16, q), l = a * (1 - .55 * Math.exp(-((wx / .11) ** 2))) * .62; o[0] += l * 1.02; o[1] += l * .50; o[2] += l * .15; const ao = Math.exp(-q / 15) * smooth(-176, -140, x) * smooth(196, 160, x) * .55; o[0] *= 1 - ao; o[1] *= 1 - ao; o[2] *= 1 - ao;
      }
    }
  });
  // The house is painted once, with its coverage, and printed five times: they are identical because they are the same one.
  const tw = Math.round(400 / ph.sx), y0 = Math.floor((BASE - 420) / ph.sy), y1 = Math.ceil((BASE + 5) / ph.sy), o = [0, 0, 0, 0], tile = new Float32Array(tw * 4);
  for (let j = y0; j < y1; j++) {
    for (let i = 0; i < tw; i++) {
      let R = 0, G = 0, B = 0, K = 0; for (let q = 0; q < 4; q++) { o[0] = o[1] = o[2] = o[3] = 0; const x = (i + .5 + (q & 1 ? .375 : -.125) * (q & 2 ? -1 : 1)) * ph.sx - 186, y = BASE - (j + .5 + (q & 1 ? .125 : .375) * (q & 2 ? -1 : 1)) * ph.sy; house(x, y, o); R += Math.min(o[0], 4); G += Math.min(o[1], 4); B += Math.min(o[2], 4); K += o[3]; }
      tile[i * 4] = R / 4; tile[i * 4 + 1] = G / 4; tile[i * 4 + 2] = B / 4; tile[i * 4 + 3] = K / 4;
    }
    for (let i = 0, k = j * ph.w * 3; i < ph.w; i++, k += 3) { const t = (i % tw) * 4, a = 1 - tile[t + 3]; if (a < 1) { ph.d[k] = ph.d[k] * a + tile[t]; ph.d[k + 1] = ph.d[k + 1] * a + tile[t + 1]; ph.d[k + 2] = ph.d[k + 2] * a + tile[t + 2]; } }
    if ((j & 7) === 7) yield;
  }
  yield* ph.bloom(.30, 34, .8); yield* ph.develop(g, { exposure: 1.55, grain: .018, seed: 41 });
  for (let i = 0; i < 240; i++) { const near = i > 215, x = r.range(0, W), y = r.range(0, H), q = near ? r.range(7, 15) : r.range(1.2, 3.4), a = near ? r.range(.10, .22) : r.range(.25, .7), l = g.createRadialGradient(x, y, 0, x, y, q); l.addColorStop(0, `rgba(226,234,250,${a})`); l.addColorStop(near ? .7 : .4, `rgba(226,234,250,${a * .8})`); l.addColorStop(1, 'rgba(226,234,250,0)'); g.fillStyle = l; g.fillRect(x - q, y - q, 2 * q, 2 * q); }
  for (let i = 0; i < 3; i++) text(g, 'We are with you.', 104 + i * 612, 196, 74, { weight: 500, color: '#fff' });
  const y = 926; g.strokeStyle = '#fff'; g.lineWidth = 3; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(1500 + i * 13, y - 12, 17, 0, TAU); g.stroke(); } text(g, 'Constant Mutual', 1564, y, 40, { weight: 700, color: '#fff' }); text(g, 'Home. Contents. Home. Contents.', 104, y, 31, { weight: 500, color: '#fff' });
}

/* ================================================= tourism board ========================================================== */

/** Isla Perpetua. The sky is a ceiling, and the lights are never turned off. */
export function* beach(g) {
  const W = 2000, H = 1000, ph = plate(g, W, H), HZ = 408, F = 1250, UP = 4.6, EYE = 1.55, VX = 860, C = [0, 0, 0], fr = v => v - Math.floor(v), seed = (a, b) => fr(Math.sin(a * 127.1 + b * 311.7) * 43758.5);
  /** The ceiling seen at screen position X, Y above the horizon. soft widens every edge. */
  const roof = (X, Y, o, soft) => {
    const h = Math.max(1.2, HZ - Y), z = UP * F / h, x = (X - VX) / F * z, px = z / F * 2 + soft * z * .012, pz = z / h * 2 + soft * z * .05, u = x / 1.8, v = z / 2.4, i = Math.floor(u), j = Math.floor(v), dx = Math.abs(u - i - .5) * 1.8, dz = Math.abs(v - j - .5) * 2.4;
    const ex = clamp((.10 - dx) / px + .5), ez = clamp((.86 - dz) / pz + .5), fx = smooth(.5, 1.6, px / .5), fz = smooth(.35, 1.1, pz / 1.6), far = Math.max(fx, fz), dead = seed(i, j) < .035 ? mix(.06, 1, fz) : 1, tube = mix(ex, .111, fx) * mix(ez, .717, fz) * dead, spill = mix(Math.exp(-dx * 3.2), .33, fx) * mix(.45 + .55 * clamp((1.05 - dz) / .5), .86, fz) * dead;
    const grid = far > .98 ? 0 : (1 - far) * Math.max(clamp((Math.abs(fr(x / .6) - .5) - .485) / .015) * clamp(1.2 - px * 18), clamp((Math.abs(fr(z / .6) - .5) - .48) / .02) * clamp(1.2 - pz * 9)) * .30, k = (.20 + .52 * spill) * (1 - grid), fog = Math.exp(-z / 210);
    o[0] = mix(.74, k * .86 + tube * 5.0, fog); o[1] = mix(.93, k * .99 + tube * 5.8, fog); o[2] = mix(.95, k * 1.00 + tube * 5.8, fog); return o;
  };
  const shore = X => 662 + 34 * Math.sin(X * .0021 + .7) + 9 * noise(X * .008, 3) + 3 * noise(X * .03, 1);
  yield* ph.expose((X, Y, o) => {
    if (Y < HZ) { roof(X, Y, o, 0); return; }
    const z = EYE * F / (Y - HZ + .6), x = (X - VX) / F * z, s = shore(X), d = Y - s;                                  // d > 0: on land
    if (d < 0) {                                             // water: small chop, turquoise over the sand bar
      const a = clamp(1.4 / Math.sqrt(z), .02, 1), n1 = fbm(x * .9 + 2, z * 1.7, 3), n2 = noise(x * 3.1, z * 5.2), wy = (n1 * .8 + n2 * .35) * a, wx = noise(x * 1.7 + 9, z * 2.3) * a, depth = smooth(0, 190, -d), fres = .03 + .75 * Math.pow(clamp(1 - (Y - HZ) / 260), 3.5);
      roof(X + wx * 90, Math.min(HZ - 2, HZ - (Y - HZ) * (1.0 + wy * .9) * .95 - 3), C, 1.6); const lit = .80 + .34 * wy + .10 * n2;
      o[0] = mix(.40, .006, Math.pow(depth, .40)) * lit; o[1] = mix(.90, .17, Math.pow(depth, .80)) * lit; o[2] = mix(.80, .27, Math.pow(depth, .85)) * lit; for (let c = 0; c < 3; c++) o[c] = mix(o[c], Math.min(C[c], 3.2), Math.min(.85, fres + .055));
      for (const [at, w, k] of [[-9, 8, 1], [-40, 6, .55], [-86, 4, .32]]) { const l = d - at - 7 * noise(X * .006 + at, 2), f = Math.exp(-((l / w) ** 2)) * smooth(-.25, .25, noise(X * .02 + at, Y * .06) + k - .5) * k; lay(o, .95, 1, 1, clamp(f * 1.1)); }
      return;
    }
    const g1 = fbm(x * 2.2, z * 2.2, 3), dune = noise(x * .55 + 1.7, z * .8), pr = noise(x * 1.9, z * 5.5), k = .66 + .055 * g1 + .075 * dune + .05 * pr * smooth(740, 900, Y) + (noise(X * .9, Y * 1.1) + noise(X * 2.1, Y * 2.4)) * .018 * smooth(690, 980, Y);
    o[0] = k * 1.20; o[1] = k * 1.06; o[2] = k * .82; const wet = smooth(52, 10, d + 8 * noise(X * .01, 7)); if (wet) { roof(X, HZ - (Y - HZ) * .95, C, 3.4); for (let c = 0; c < 3; c++) o[c] = mix(o[c], o[c] * .52 + Math.min(C[c], 2.5) * .16, wet); }
    const foam = Math.exp(-(((d - 6 - 6 * noise(X * .017, 4)) / 7) ** 2)) * smooth(-.5, .2, noise(X * .05, Y * .08)); lay(o, .96, 1, 1, clamp(foam));
    for (const [cx, cy, a, b] of [[1522, 826, 250, 24], [1276, 860, 150, 17]]) { const q = ((X - cx) / a) ** 2 + ((Y - cy) / b) ** 2; if (q < 3) { const m = 1 - .40 * Math.exp(-q * 1.4); o[0] *= m; o[1] *= m; o[2] *= m; } }                     // lit from everywhere, things here hardly cast a shadow
  });
  yield* ph.bloom(.13, 26, 1); yield* ph.develop(g, { exposure: .95, grain: .010, seed: 51 }); parasol(g); yield;
  letter(g, 'geo', 'Open all night.', 100, 878, 124, { color: '#0b444c' }); text(g, '8,760 hours of light a year', 108, 938, 31, { weight: 500, color: '#0b444c' }); letter(g, 'geo', 'ISLA PERPETUA', 1896, 938, 50, { track: .30, align: 'right', color: '#0b444c' });
}
function parasol(g) {
  const X = 1500, Y = 520, grad = (x0, y0, x1, y1, ...c) => { const l = g.createLinearGradient(x0, y0, x1, y1); c.forEach((k, i) => l.addColorStop(i / (c.length - 1), k)); return l; };
  g.save(); g.fillStyle = grad(X - 5, 0, X + 6, 0, '#b9a78e', '#efe2cc', '#8d7c66'); g.fillRect(X - 5, Y - 10, 11, 322);
  const rx = 232, base = Y + 40, n = 8;                          // canopy: gores between ribs, seen from slightly below the rim
  g.beginPath(); g.ellipse(X, base + 10, rx - 4, 24, 0, 0, TAU); g.fillStyle = grad(0, base - 14, 0, base + 34, '#3d7f83', '#1f5257'); g.fill();
  for (let i = 0; i < n; i++) { const x0 = X + Math.sin((i / n - .5) * Math.PI) * rx, x1 = X + Math.sin(((i + 1) / n - .5) * Math.PI) * rx, y0 = base + 8 + Math.cos((i / n - .5) * Math.PI) * 20, y1 = base + 8 + Math.cos(((i + 1) / n - .5) * Math.PI) * 20, m = (x0 + x1) / 2, k = (i + .5) / n;
    g.beginPath(); g.moveTo(X, Y - 62); g.bezierCurveTo(mix(X, x0, .55), Y - 58, mix(X, x0, .92), Y - 18, x0, y0); g.quadraticCurveTo(m, (y0 + y1) / 2 - 7, x1, y1); g.bezierCurveTo(mix(X, x1, .92), Y - 18, mix(X, x1, .55), Y - 58, X, Y - 62); g.closePath();
    const shade = 1 - .34 * Math.abs(k - .42) * 1.6, c = i % 2 ? [246, 246, 240] : [22, 142, 148]; g.fillStyle = grad(0, Y - 62, 0, base + 30, `rgb(${c.map(v => Math.min(255, v * shade * 1.05 | 0))})`, `rgb(${c.map(v => v * shade * .90 | 0)})`, `rgb(${c.map(v => v * shade * .74 | 0)})`); g.fill(); g.strokeStyle = 'rgba(0,40,46,.16)'; g.lineWidth = 1.5; g.stroke(); }
  g.fillStyle = '#e9dcc6'; g.beginPath(); g.ellipse(X, Y - 66, 5, 9, 0, 0, TAU); g.fill();
  const lounger = (x, y, s) => {                             // teak frame, white cushion, towel folded at the foot; never used
    g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = grad(0, 0, 0, 40, '#a98660', '#6d5238'); g.fillRect(-150, 0, 262, 9); for (const k of [-140, 84]) { g.fillRect(k, 6, 9, 38); } g.beginPath(); g.moveTo(96, 4); g.lineTo(190, -72); g.lineTo(198, -66); g.lineTo(112, 10); g.closePath(); g.fill(); g.fillRect(150, -36, 7, 80);
    g.fillStyle = grad(0, -26, 0, 4, '#ffffff', '#dfe7e6', '#a9b8b8'); g.beginPath(); g.moveTo(-154, -4); g.quadraticCurveTo(-158, -20, -142, -21); g.lineTo(92, -21); g.lineTo(178, -92); g.quadraticCurveTo(192, -100, 199, -86); g.lineTo(204, -78); g.lineTo(108, 1); g.lineTo(-146, 1); g.quadraticCurveTo(-153, 1, -154, -4); g.closePath(); g.fill(); g.strokeStyle = 'rgba(80,104,106,.28)'; g.lineWidth = 1.6; for (const k of [-70, 14]) { g.beginPath(); g.moveTo(k, -21); g.lineTo(k, 0); g.stroke(); }
    g.fillStyle = grad(0, -40, 0, -20, '#35a5a8', '#1c7f85'); g.beginPath(); g.moveTo(-138, -21); g.lineTo(-138, -34); g.quadraticCurveTo(-137, -39, -130, -39); g.lineTo(-88, -39); g.quadraticCurveTo(-82, -38, -82, -32); g.lineTo(-82, -21); g.closePath(); g.fill(); g.restore();
  };
  lounger(1660, 786, 1.02); lounger(1282, 822, 1.10); g.restore();
}

/* ================================================= bank =================================================================== */

/** Ansel & Rhee. A suitcase in evening sun. The shadow knows where it lives. */
export function* bank(g) {
  const W = 1000, H = 1500, ph = plate(g, W, H), BX = 236, BW = 292, BY = 1246, BH = 404, P = (u, h) => [BX + 6 + u * (BW - 12) + .80 * h, BY - 8 - .80 * h], poly = (c, pts) => { c.beginPath(); pts.forEach((p, i) => { const q = P(...p); c[i ? 'lineTo' : 'moveTo'](q[0], q[1]); }); c.closePath(); };
  const house = field(ph, c => { poly(c, [[0, 0], [0, 330], [-.10, 330], [.5, 560], [1.10, 330], [1, 330], [1, 0]]); c.fill(); poly(c, [[.72, 440], [.72, 548], [.88, 548], [.88, 380]]); c.fill(); c.globalCompositeOperation = 'destination-out'; for (const [a, b] of [[.30, 200], [.52, 200], [.30, 262], [.52, 262]]) { poly(c, [[a, b], [a + .18, b], [a + .18, b + 50], [a, b + 50]]); c.fill(); } });   // one window still lit
  yield; const { w, h } = ph, near = blur(house.slice(), w, h, 1.2, 1.6); yield; const far = blur(house.slice(), w, h, 4.4, 6); yield;
  const ribs = 9, T = [.012, .070, .052];
  yield* ph.expose((X, Y, o) => {
    const pl = 1 + .035 * fbm(X * .005, Y * .005, 4) + .018 * noise(X * .5, Y * .5) + .014 * noise(X * .13, Y * .16), k = pl * (1.02 - .30 * smooth(1500, 0, Y) - .13 * smooth(200, 1050, X)); let sh = mix(sample(near, ph, X, Y), sample(far, ph, X, Y), smooth(BY - 40, BY - 440, Y)) * mix(.90, .72, smooth(BY, 700, Y));
    if (Y > BY - 60) { const q = Math.hypot((X - BX - BW / 2 - 18) / (BW * .62), (Y - BY - 2) / 20); sh = Math.max(sh, .85 * Math.exp(-q * q * 1.6)); }
    o[0] = k * mix(.86, .115, sh); o[1] = k * mix(.545, .078, sh); o[2] = k * mix(.330, .082, sh);
    const x = X - BX - BW / 2, y = Y - (BY - BH / 2 - 12), hx = x / (BW / 2);
    for (const t of [-52, 52]) { const q = Math.abs(X - BX - BW / 2 - t) / 5.2; if (q < 1.25 && Y > BY - BH - 172 && Y < BY - BH - 4) { const l = (x - t) / 5.2, m = .10 + .95 * Math.exp(-(((l + .45) / .30) ** 2)) + .16 * Math.exp(-(((l - .7) / .2) ** 2)); lay(o, m * .80, m * .70, m * .60, cover((q - 1) * 5.2)); } }           // pulled-out handle
    const gx = roundBox(x, Y - (BY - BH - 178), 70, 13, 11); if (gx < 1.5) { const t = clamp((Y - BY + BH + 191) / 26); lay(o, .030 + .20 * Math.exp(-(((t - .26) / .13) ** 2)), .027 + .15 * Math.exp(-(((t - .26) / .13) ** 2)), .026 + .11 * Math.exp(-(((t - .26) / .13) ** 2)), cover(gx)); }
    for (const t of [-100, 100]) { const q = Math.hypot((x - t) / 1.0, Y - BY + 4) - 15; if (q < 1.5 && Y > BY - 20) { const m = .012 + .05 * Math.exp(-(((x - t + 6) / 5) ** 2)); lay(o, m, m * .9, m * .85, cover(q)); } }
    const d = roundBox(x, y, BW / 2, BH / 2, 40); if (d > 1.5) return;
    const e = -d, f = (hx * .5 + .5) * ribs, rib = f - Math.floor(f) - .5, inside = smooth(6, 20, e) * (Math.abs(y) < BH / 2 - 34 ? 1 : smooth(BH / 2 - 14, BH / 2 - 40, Math.abs(y))), side = Math.abs(x) - BW / 2 > Math.abs(y) - BH / 2 ? 1 : 0, bev = clamp(1 - e / 26);
    const nx = Math.sin(rib * Math.PI * 2) * .55 * inside + Math.sign(x) * bev * bev * side * .95 + hx * .16, ny = -Math.sign(y) * bev * bev * (1 - side) * .95 + .06, nz = Math.sqrt(Math.max(.05, 1 - nx * nx - ny * ny)), dif = Math.max(0, nx * -.62 + ny * .30 + nz * .62), hz = Math.max(0, nx * -.36 + ny * .20 + nz * .91), spec = Math.pow(hz, 46) * .55 + Math.pow(hz, 9) * .05, sky = .5 + .5 * ny;
    let r = T[0] * (1.75 * dif + .22 * sky) + spec * 1.0, q = T[1] * (1.40 * dif + .25 * sky) + spec * .80, b = T[2] * (1.10 * dif + .30 * sky) + spec * .56; const groove = 1 - .42 * Math.exp(-(((Math.abs(rib) - .5) / .06) ** 2)) * inside; r *= groove; q *= groove; b *= groove;
    const seam = Math.abs(y - 6); if (seam < 5) { const m = seam < 2.4 ? .25 : .75; r *= m; q *= m; b *= m; }
    if (Math.abs(x) < 20 && Math.abs(y - 6) < 13) { const m = .20 + .55 * smooth(18, -18, x) + .2 * smooth(12, -10, y); r = m * .90; q = m * .66; b = m * .38; if (Math.abs(x) < 7 && Math.abs(y - 6) < 3) { r *= .3; q *= .3; b *= .3; } }                          // brass lock
    lay(o, r, q, b, cover(d));
  }, null, (X, Y) => X > BX - 6 && X < BX + BW + 6 && Y > 640 && Y < BY + 20);
  yield* ph.bloom(.05, 26, .9); yield* ph.develop(g, { exposure: 1.02, grain: .020, seed: 61 });
  const c = '#33180d'; letter(g, 'didone', 'Where are you', 84, 218, 122, { color: c }); letter(g, 'didone', 'really going?', 84, 350, 122, { color: c }); letter(g, 'didone', 'Ansel & Rhee', 84, 1418, 58, { color: c }); text(g, 'Private bankers to people in transit', 916, 1414, 23, { weight: 500, align: 'right', color: c });
}

/* ================================================= mobile network ========================================================= */

/** nil. A telephone with no bars. */
export function* mobile(g) {
  const W = 1000, H = 1500, ph = plate(g, W, H), CX = 512, CY = 872, A = -.155, ca = Math.cos(A), sa = Math.sin(A), HWX = 214, HWY = 442, L = [-.52, .60, .61];
  const shade = blur(field(ph, c => { c.translate(CX + 62, CY + 88); c.rotate(A); c.beginPath(); c.roundRect(-HWX, -HWY, 2 * HWX, 2 * HWY, 66); c.fill(); }), ph.w, ph.h, 17, 23); yield; const contact = blur(field(ph, c => { c.translate(CX + 14, CY + 22); c.rotate(A); c.beginPath(); c.roundRect(-HWX, -HWY, 2 * HWX, 2 * HWY, 66); c.fill(); }), ph.w, ph.h, 5, 7); yield;
  yield* ph.expose((X, Y, o) => {
    const t = clamp((X * .55 + (1500 - Y)) / 2000), sp = Math.exp(-(((X - 250) / 620) ** 2) - ((Y - 260) / 760) ** 2), sh = 1 - .70 * sample(shade, ph, X, Y), k2 = 1 - .55 * sample(contact, ph, X, Y);
    o[0] = (.66 + .20 * t + .24 * sp) * sh * k2; o[1] = (.050 + .070 * t + .060 * sp) * sh * sh * k2; o[2] = (.040 + .022 * t + .030 * sp) * sh * sh * k2;
    const dx = X - CX, dy = Y - CY, x = dx * ca + dy * sa, y = -dx * sa + dy * ca, d = roundBox(x, y, HWX, HWY, 66); if (d > 1.6) return;
    const e = -d, qx = Math.max(0, Math.abs(x) - HWX + 66), qy = Math.max(0, Math.abs(y) - HWY + 66), ql = Math.hypot(qx, qy) || 1, nx = Math.sign(x) * (qx && qy ? qx / ql : Math.abs(x) - HWX > Math.abs(y) - HWY ? 1 : 0), ny = -Math.sign(y) * (qx && qy ? qy / ql : Math.abs(x) - HWX > Math.abs(y) - HWY ? 0 : 1);
    if (e < 11) {                                            // polished titanium band: outer curve, flat, inner chamfer
      const wx = nx * ca + ny * sa, wy = ny * ca - nx * sa, tilt = e < 4 ? .85 : e < 8 ? .35 : -.5, nz = Math.sqrt(1 - tilt * tilt), l = clamp(wx * tilt * L[0] + wy * tilt * L[1] + nz * L[2]), m = .06 + 1.15 * l ** 5 + .25 * l; lay(o, m * 1.02 + .05, m * .92, m * .88, cover(d)); return;
    }
    let r = .0035, u = .0035, b = .0045; const s = roundBox(x, y, HWX - 22, HWY - 22, 47);
    if (s < 1.2) { const hill = 60 + 50 * fbm(x * .006 + 1, 2.2, 3), q = Math.exp(-(((x - 60) / 230) ** 2) - ((y - hill) / 170) ** 2), c = cover(s), land = smooth(hill - 3, hill + 5, y), up = smooth(hill, hill - 420, y); let R = .015 + .34 * q, G = .022 + .090 * q, B = .070 * (1 - .4 * up) + .100 * q; const k = 1 - .93 * land; R *= k; G *= k; B *= k; if (land > .5 && Math.max(Math.abs(x - 74) - 4, Math.abs(y - hill - 26) - 4) < 0) { R = 1.6; G = .85; B = .28; } r = mix(r, R, c); u = mix(u, G, c); b = mix(b, B, c); }   // wallpaper: one lit window, a long way off
    const band = smooth(-60, 40, x * .86 - y * .5 + 60) * smooth(330, 160, x * .86 - y * .5 + 60) * .016 + smooth(-250, -200, x * .86 - y * .5) * smooth(-120, -170, x * .86 - y * .5) * .011; r += band; u += band * .98; b += band; lay(o, r, u, b, 1);
  }, null, (X, Y) => { const dx = X - CX, dy = Y - CY, d = roundBox(dx * ca + dy * sa, -dx * sa + dy * ca, HWX, HWY, 66); return d < 3 && d > -26; });
  yield* ph.bloom(.10, 20, .95); yield* ph.develop(g, { exposure: 1.15, grain: .010, seed: 71 });
  g.save(); g.translate(CX, CY); g.rotate(A); const w = '#fff';
  g.fillStyle = '#050506'; g.beginPath(); g.roundRect(-52, -406, 104, 27, 14); g.fill(); text(g, 'nil', -160, -382, 22, { weight: 700, color: w }); g.strokeStyle = 'rgba(255,255,255,.62)'; g.lineWidth = 1.8; for (let i = 0; i < 4; i++) { const h = 6 + i * 4.4; g.strokeRect(84 + i * 7.6, -383 - h + .5, 4.6, h); }
  g.beginPath(); g.roundRect(125, -399, 34, 16, 4.5); g.stroke(); g.fillStyle = 'rgba(255,255,255,.62)'; g.fillRect(160.5, -394, 2.4, 6); g.fillStyle = '#ff5a46'; g.beginPath(); g.roundRect(127.5, -396.5, 6, 11, 2); g.fill();
  text(g, 'Still tonight', 0, -262, 25, { weight: 500, align: 'center', color: 'rgba(255,255,255,.88)' }); text(g, '3:14', 0, -146, 138, { weight: 500, align: 'center', color: w, track: -.02 });
  const card = (y, who, what, when) => { g.fillStyle = 'rgba(236,232,240,.20)'; g.beginPath(); g.roundRect(-174, y, 348, 92, 24); g.fill(); g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#e8412c'; g.beginPath(); g.roundRect(-158, y + 22, 48, 48, 13); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(-134, y + 46, 12, 0, TAU); g.stroke(); text(g, who, -94, y + 40, 22, { weight: 700, color: w }); text(g, what, -94, y + 69, 21, { weight: 500, color: 'rgba(255,255,255,.92)' }); text(g, when, 156, y + 39, 17, { weight: 500, align: 'right', color: 'rgba(255,255,255,.66)' }); };
  card(126, 'Home', 'Are you nearly here?', '3:14'); card(230, 'Home', 'Are you nearly here?', '3:14'); text(g, 'No service', 0, 384, 20, { weight: 500, align: 'center', color: 'rgba(255,255,255,.75)' }); g.restore(); yield;
  text(g, 'We can\u2019t reach', 76, 178, 124, { weight: 700, track: -.03, color: '#fff' }); text(g, 'you either.', 76, 304, 124, { weight: 700, track: -.03, color: '#fff' }); text(g, 'nil', 76, 1430, 104, { weight: 700, track: -.04, color: '#fff' }); text(g, 'The network with nothing in the way.', 926, 1428, 26, { weight: 500, align: 'right', color: '#fff' });
}

/* ================================================= hotel ================================================================== */

/** Hotel Vesperine. Your room number, on a door that is already open. */
export function* hotel(g) {
  const W = 1000, H = 1500, ph = plate(g, W, H), { w, h } = ph, EDGE = 742, GAP = 58, NX = 405, NY = 700, N = [0, 0, 0];
  const digits = field(ph, c => letter(c, 'didone', '314', NX, NY + 78, 212, { track: .05, align: 'center' })); yield; const relief = blur(digits.slice(), w, h, 2.3, 3.1); yield; const drop = blur(digits.slice(), w, h, 4, 5.5); yield; const fob = field(ph, c => { c.beginPath(); c.ellipse(652, 1178, 37, 52, 0, 0, TAU); c.fill(); }), fobRelief = blur(fob.slice(), w, h, 3.2, 4.4); yield; const cut = blur(field(ph, c => letter(c, 'didone', '314', 652, 1192, 38, { track: .03, align: 'center' })), w, h, .5, .7), fobDrop = blur(fob.slice(), w, h, 5, 7); yield;
  const brass = (nx, ny, o, k = 1) => { const l = nx * -.50 + ny * .66, s = nx * .92, v = .045 + .95 * smooth(.16, .62, l) + .16 * smooth(-.5, .4, l) + .95 * smooth(.42, .85, s); o[0] = v * k; o[1] = v * .64 * k; o[2] = v * .27 * k; return o; };
  const slope = (f, X, Y, s, k) => { N[0] = -(sample(f, ph, X + s, Y) - sample(f, ph, X - s, Y)) * k; N[1] = (sample(f, ph, X, Y + s) - sample(f, ph, X, Y - s)) * k; return N; };
  yield* ph.expose((X, Y, o) => {
    const lamp = Math.exp(-(((X - 300) / 520) ** 2) - ((Y - 250) / 640) ** 2) * .95 + .16;
    if (X < EDGE) {                                          // the door: lacquer, two raised panels
      const cx = 372, hx = 268; let nx = 0, ny = 0; for (const [cy, hy] of [[640, 330], [1296, 236]]) { const d = roundBox(X - cx, Y - cy, hx, hy, 3); if (d < 8 && d > -46) { const t = (d + 46) / 54, m = Math.sin(t * TAU) * .66 * (1 - .3 * t); if (Math.abs(X - cx) - hx > Math.abs(Y - cy) - hy) nx += m * Math.sign(X - cx); else ny += m * -Math.sign(Y - cy); } }
      nx += noise(X * .010, Y * .004) * .025; ny += noise(X * .007 + 3, Y * .006) * .025; const nz = Math.sqrt(Math.max(.05, 1 - nx * nx - ny * ny)), dif = Math.max(0, nx * -.25 + ny * .55 + nz * .62), gl = Math.pow(Math.max(0, nx * -.16 + ny * .42 + nz * .895), 34), sheen = Math.exp(-(((X - 250 + (Y - 300) * .10) / 120) ** 2)) * smooth(1500, 100, Y) * .030, leak = smooth(.12, .7, nx) * Math.exp(-(EDGE - X) / 260) * .30;
      o[0] = .0135 * dif * lamp * 2.6 + gl * lamp * .105 + sheen * 1.0 + leak; o[1] = .0410 * dif * lamp * 2.5 + gl * lamp * .078 + sheen * .85 + leak * .55; o[2] = .0445 * dif * lamp * 2.2 + gl * lamp * .050 + sheen * .62 + leak * .20;
      const rim = Math.exp(-(EDGE - X) / 5) * .9; o[0] += rim; o[1] += rim * .55; o[2] += rim * .20;
      const s = sample(drop, ph, X - 7, Y - 11); if (s > .004) { const k = 1 - .72 * s; o[0] *= k; o[1] *= k; o[2] *= k; }
      const a = sample(digits, ph, X, Y); if (a > .004) { slope(relief, X, Y, 3.2, .95); const c = brass(N[0] + .04 * noise(X * .02, Y * .02), N[1] + .12, [0, 0, 0], lamp * .66 + .30); lay(o, c[0], c[1], c[2], a); }
      // lock plate, lever, key and fob
      const pd = roundBox(X - 660, Y - 965, 25, 100, 12); if (pd < 26 && pd > 0) { const k = 1 - .5 * Math.exp(-pd / 9) * (Y > 900 ? 1 : .6); o[0] *= k; o[1] *= k; o[2] *= k; }
      if (pd < 1.5) { const e = clamp(1 + pd / 7), v = Math.abs(X - 660) - 25 > Math.abs(Y - 965) - 100, c = brass(v ? Math.sign(X - 660) * e * .75 : 0, (v ? 0 : -Math.sign(Y - 965) * e * .75) + .22 - (Y - 965) * .0012, [0, 0, 0], .50); lay(o, c[0], c[1], c[2], cover(pd)); }
      const ly = Y - 925 - 10 * Math.sin(clamp((660 - X) / 165) * 3), len = 660 - X, th = 13.5 - 3 * clamp(len / 165), ls = Math.max(Math.abs(ly - 20) - 12, Math.abs(len - 75) - 78); if (ls < 14 && ls > 0 && ly > 0) { const k = 1 - .45 * Math.exp(-ls / 6); o[0] *= k; o[1] *= k; o[2] *= k; }
      if (len > -14 && len < 160) { const cap = len > 146 ? Math.sqrt(Math.max(0, 1 - ((len - 146) / 14) ** 2)) : 1, q = ly / (th * cap + .01); if (Math.abs(q) < 1.1) { const c = brass(-.08, -q * .92, [0, 0, 0], .74); lay(o, c[0], c[1], c[2], cover((Math.abs(q) - 1) * th)); } }
      const kd = Math.max(Math.abs(X - 652) - 4.5, Math.abs(Y - 1046) - 36); if (kd < 1.5) { const c = brass((X - 652) / 6, .1, [0, 0, 0], .8); lay(o, c[0], c[1], c[2], cover(kd)); } const bow = Math.abs(Math.hypot(X - 652, Y - 1098) - 19) - 5; if (bow < 1.5) { const an = Math.atan2(Y - 1098, X - 652), k = (Math.hypot(X - 652, Y - 1098) - 19) / 5, c = brass(Math.cos(an) * k * .85, -Math.sin(an) * k * .85, [0, 0, 0], .85); lay(o, c[0], c[1], c[2], cover(bow)); }
      const fs = sample(fobDrop, ph, X - 8, Y - 12); if (fs > .01) { const k = 1 - .62 * fs; o[0] *= k; o[1] *= k; o[2] *= k; } const fa = sample(fob, ph, X, Y); if (fa > .01) { slope(fobRelief, X, Y, 3.4, 1.1); const e = sample(cut, ph, X, Y), c = brass(N[0], N[1] + .16 - (Y - 1178) * .004, [0, 0, 0], .86 * (1 - .86 * e)); lay(o, c[0], c[1], c[2], fa); }
    } else if (X < EDGE + GAP) {                             // the gap: a lamp is on inside
      const t = (X - EDGE) / GAP, v = Math.exp(-(((Y - 760) / 620) ** 2)); o[0] = (1.6 + 2.6 * v) * (.75 + .5 * t); o[1] = (.86 + 1.55 * v) * (.75 + .5 * t); o[2] = (.32 + .66 * v) * (.75 + .5 * t); const cur = Math.exp(-(((t - .30) / .22) ** 2)) * .35 * (1 + .5 * Math.sin(Y * .004)); o[0] *= 1 - cur; o[1] *= 1 - cur * 1.1; o[2] *= 1 - cur * 1.2;
    } else {                                                 // frame and wallpaper, taking the light at a slant
      const u = X - EDGE - GAP, frame = u < 92, mould = frame ? Math.sin(u / 92 * Math.PI * 3.2) * .5 : 0, fall = Math.exp(-u / (frame ? 74 : 210)) * (.5 + .5 * Math.exp(-(((Y - 780) / 640) ** 2))), l = frame ? fall * (.85 - mould * .55) : fall * .75; const damask = frame ? 0 : fbm(((X % 74) - 37) * .06, Y * .043, 2) * .5;
      const b0 = frame ? .030 : .016 + .006 * damask, k = lamp * (.7 + mould * .4); o[0] = b0 * k * 1.9 + l * (frame ? .78 : .52); o[1] = b0 * k * 1.35 + l * (frame ? .43 : .22); o[2] = b0 * k * .95 + l * (frame ? .155 : .070); if (u < 5) { const c = Math.exp(-u / 2) * 1.3; o[0] += c; o[1] += c * .6; o[2] += c * .22; }
    }
  }, null, (X, Y) => X < EDGE && ((Y > 600 && Y < 790) || (X > 480 && Y > 850 && Y < 1250)));
  yield* ph.bloom(.26, 46, .75); yield* ph.develop(g, { exposure: 1.25, grain: .024, seed: 81 });
  const c = '#ffeeda'; letter(g, 'garamond', 'Your room', 100, 148, 124, { color: c }); letter(g, 'garamond', 'is ready.', 100, 266, 124, { color: c }); letter(g, 'garamond', 'HOTEL VESPERINE', 372, 1394, 46, { track: .20, align: 'center', color: c }); letter(g, 'garamondItalic', 'We have kept the light on.', 372, 1446, 34, { align: 'center', color: '#f0d9bd' });
}

/* ================================================= coffee ================================================================= */

/** Nattkaffe, from above. Two fluorescent tubes are reflected in the cup. */
export function* coffee(g) {
  const W = 1000, H = 1500, ph = plate(g, W, H), CX = 500, CY = 884, L = [-.55, .52, .655], HA = -.32, hc = Math.cos(HA), hs = Math.sin(HA);
  const lit = (nx, ny, nz) => Math.max(0, nx * L[0] + ny * L[1] + nz * L[2]);
  yield* ph.expose((X, Y, o) => {
    const x = X - CX, y = Y - CY, r = Math.hypot(x, y), cx = r ? x / r : 0, cy = r ? -y / r : 0;
    const plank = Math.floor((X + 40) / 262), gx = (X + 40) / 262 - plank, grain = fbm(X * .030 + plank * 9.1, Y * .0026 + plank * 4.7, 4), pore = Math.max(0, noise(X * .30 + plank, Y * .012) - .25), seam = Math.exp(-((Math.min(gx, 1 - gx) * 262 / 2.6) ** 2)), wear = clamp(fbm(X * .012 + plank * 3, Y * .004, 3) * 1.4 - .35), k = (1.02 - .42 * smooth(100, 1500, Y * .8 + X * .4)) * (1 + .10 * grain - .20 * pore) * (1 - .72 * seam) * (1 + .05 * Math.sin(plank * 5.1));                             // blue painted boards, worn through in places
    let R = mix(.050, .33, wear * .55) * k, G = mix(.135, .215, wear * .55) * k, B = mix(.180, .130, wear * .55) * k;
    const sd = Math.hypot(x - 46, y - 52) - 318; let sh = smooth(34, -22, sd) * .78; const ao = Math.exp(-Math.max(0, r - 330) / 16) * .5; sh = Math.max(sh, r > 326 ? ao : 0); R *= 1 - sh; G *= 1 - sh * .95; B *= 1 - sh * .90;
    const PW = [.84, .80, .74]; const china = (nx, ny, shade) => { const nz = Math.sqrt(Math.max(.02, 1 - nx * nx - ny * ny)), l = lit(nx, ny, nz), hz = Math.max(0, nx * -.302 + ny * .286 + nz * .909), s = hz ** 150 * 2.6 + hz ** 22 * .10, d = (.95 * l + .22) * shade; R = PW[0] * d * 1.03 + s; G = PW[1] * d + s * .97; B = PW[2] * (d * .98 + .03) + s * .92; };
    const under = (px, py, rad, soft, a) => 1 - a * smooth(soft, -soft * .5, Math.hypot(x - px, y - py) - rad);
    if (r < 329) {                                           // saucer
      const t = clamp((r - 168) / 140), s = r > 312 ? mix(-.42, .85, (r - 312) / 17) : r > 168 ? -.10 - .30 * Math.sin(t * Math.PI) : r > 156 ? -.35 : 0; let shade = under(44, 50, 196, 30, .66) * (1 - .35 * Math.exp(-Math.max(0, r - 206) / 14)); { const u = (x - 40) * hc + (y - 46) * hs, v = -(x - 40) * hs + (y - 46) * hc; if (u > 150 && u < 330) shade *= 1 - .5 * smooth(20, 2, Math.abs(Math.hypot((u - 232) / 1.15, v) - 40) - 6); }
      const R0 = R, G0 = G, B0 = B; china(cx * s, cy * s, shade); const line = Math.exp(-(((r - 300) / 2.6) ** 2)) * .75; R = mix(R, .035 * shade, line); G = mix(G, .075 * shade, line); B = mix(B, .105 * shade, line); const a = 1 - smooth(326.5, 329, r); R = mix(R0, R, a); G = mix(G0, G, a); B = mix(B0, B, a);
    }
    { const u = x * hc + y * hs, v = -x * hs + y * hc, q = Math.hypot((u - 232) / 1.15, v), d = Math.abs(q - 40) - 13; if (d < 1.5 && u > 186) { const s = clamp((q - 40) / 13, -1, 1), au = (u - 232) / 1.15 / (q || 1), av = v / (q || 1), nx = (au * hc - av * hs) * s, ny = -(au * hs + av * hc) * s, R0 = R, G0 = G, B0 = B; china(nx * .92, ny * .92, 1 - .3 * smooth(212, 190, u)); const a = cover(d); R = mix(R0, R, a); G = mix(G0, G, a); B = mix(B0, B, a); } }                                     // handle
    if (r < 206) {
      const R0 = R, G0 = G, B0 = B;
      if (r > 184) { const s = clamp((r - 195) / 11, -1, 1); china(cx * s * .93, cy * s * .93, 1); }                                                 // lip
      else if (r > 171) { const w = clamp((r - 171) / 13), l = Math.max(0, -(cx * L[0] + cy * L[1])); const d = (.16 + .95 * l) * (.45 + .55 * w); R = .84 * d * 1.02 + .02; G = .76 * d; B = .66 * d; }        // inner wall
      else {                                                 // coffee: crema drawn out by the last stir
        const a = Math.atan2(y, x), q = r / 171, tw = a + 2.4 * (1 - q) ** 1.2 + .35 * noise(x * .012, y * .012), n = fbm(Math.cos(tw) * (1.6 + q * 2.6) + 4, Math.sin(tw) * (1.6 + q * 2.6) + q * 2.2, 4), foam = smooth(-.55, .50, n + (q - .45) * .50), edge = smooth(.90, .985, q), bub = Math.max(0, noise(x * .22, y * .22) - .35) * foam;
        R = mix(.105, .37, foam) + .16 * edge; G = mix(.038, .168, foam) + .075 * edge; B = mix(.013, .062, foam) + .025 * edge; const shade = .62 + .5 * clamp(.5 + (x * L[0] * -1 + y * L[1]) / 340 + .1) - .42 * smooth(152, 171, r + (x * L[0] - y * L[1]) * .12); R *= shade * (1 + .25 * bub); G *= shade * (1 + .25 * bub); B *= shade * (1 + .2 * bub);
        const u = (x + 30) * .966 + (y + 30) * .259, v = -(x + 30) * .259 + (y + 30) * .966 + u * u * .0012 + 2 * noise(x * .013, y * .013); for (const c of [-17, 17]) { const f = (smooth(6.5, 2.5, Math.abs(v - c)) * .85 + .10 * Math.exp(-(((v - c) / 13) ** 2))) * smooth(82, 66, Math.abs(u)); R += f * .92; G += f * 1.0; B += f * .97; }
      }
      const a = 1 - smooth(204.5, 207, r); R = mix(R0, R, a); G = mix(G0, G, a); B = mix(B0, B, a);
    }
    o[0] = R; o[1] = G; o[2] = B;
  }, null, (X, Y) => { const r = Math.hypot(X - CX, Y - CY); return (r > 164 && r < 212) || (r > 295 && r < 334) || (X > 670 && X < 830 && r < 300); });
  yield* ph.expose((X, Y, o) => { const t = clamp((980 - Y) / 760); if (t <= 0 || t >= 1) return; const x = (X - 470 - 60 * Math.sin(t * 4.2) * t) / (70 + 130 * t), a = Math.exp(-x * x) * Math.sin(t * Math.PI) * Math.max(0, fbm(X * .006 + t * 2, Y * .0032, 3) + .18) * .20; o[0] += a * .95; o[1] += a; o[2] += a * 1.05; }, [240, 220, 820, 980]);
  yield* ph.bloom(.10, 26, 1); yield* ph.develop(g, { exposure: 1.18, grain: .018, seed: 91 });
  const c = '#fbf3e6'; letter(g, 'garamondItalic', 'One more and', 500, 214, 128, { align: 'center', color: c }); letter(g, 'garamondItalic', 'you will be awake.', 500, 340, 128, { align: 'center', color: c }); letter(g, 'geo', 'NATTKAFFE', 500, 1392, 62, { track: .34, align: 'center', color: c }); text(g, 'Freshly made since 3:14', 500, 1442, 24, { weight: 500, align: 'center', color: 'rgba(251,243,230,.88)' });
}
