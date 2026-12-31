// Keeps the picture at a steady pace. Watches how long frames really take and walks up and down a ladder of settings: slowly
// up, quickly down, and never back to a step that has already failed until a good while later.
const LADDER = [['low', .62], ['low', .8], ['low', 1], ['medium', .85], ['medium', 1], ['high', .85], ['high', 1], ['ultra', 1]];
const TOP = { low: 2, medium: 4, high: 6, ultra: 7 }, FIRST = { low: 0, medium: 3, high: 5, ultra: 7 };

/** A first guess from what the graphics driver calls itself. */
export function guessTier(gl) {
  let name = ''; try { const x = gl.getExtension('WEBGL_debug_renderer_info'); name = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { /* some browsers keep it to themselves */ }
  const phone = matchMedia?.('(pointer: coarse)').matches; let step = phone ? 1 : 4;
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) step = 0; else if (/rtx|radeon rx [67]|radeon pro w|m[1-9] (pro|max|ultra)|arc a7|gtx 1[06][678]0/i.test(name)) step = 6; else if (/apple m|geforce|radeon rx|quadro/i.test(name)) step = 5; else if (/apple gpu/i.test(name)) step = phone ? 2 : 5; else if (/intel|iris|uhd|vega|mali|adreno|powervr/i.test(name)) step = phone ? 1 : 3;
  return { step, name, software: step === 0, small: !!phone || (navigator.deviceMemory || 8) < 4 };
}

export class Governor {
  /** @param apply(tier, scale)  called whenever the picture should be drawn differently */
  constructor(apply, step = 4) { this.apply = apply; this.step = step; this.mode = 'auto'; this.t = new Float32Array(40); this.sorted = new Float32Array(40); this.n = 0; this.good = 0; this.bad = 0; this.block = new Float64Array(LADDER.length); this.times = new Uint8Array(LADDER.length); this.now = 0; this.fps = 60; this.hold = 0; }
  /** 'auto' or a fixed tier. A fixed tier still gives way in resolution if it has to, so that walking never becomes a slide show. */
  setMode(mode) { this.mode = mode; if (mode !== 'auto') this.step = TOP[mode]; this.good = this.bad = this.n = 0; this.block.fill(0); this.set(this.step); }
  set(step) { this.step = step; const [tier, scale] = LADDER[step]; this.tier = tier; this.scale = scale; this.hold = .7; this.n = 0; this.apply(tier, scale); }
  /** Frame time in seconds, unclamped. */
  sample(dt) {
    this.now += dt; if (dt > .4) { this.n = 0; return; } if ((this.hold -= dt) > 0) return; this.t[this.n++] = dt; if (this.n < 40) return; this.n = 0; this.sorted.set(this.t); this.sorted.sort(); const p = this.sorted[30], lo = this.mode === 'auto' ? 0 : FIRST[this.mode], hi = this.mode === 'auto' ? 7 : TOP[this.mode]; this.fps = 1 / this.sorted[20];
    if (p > .0202) { this.good = 0; if (++this.bad >= (p > .03 ? 1 : 2) && this.step > lo) { this.bad = 0; this.times[this.step] = Math.min(6, this.times[this.step] + 1); this.block[this.step] = this.now + 45 * 2 ** this.times[this.step]; this.set(this.step - (p > .034 && this.step - 2 >= lo ? 2 : 1)); } }
    else { this.bad = 0; if (p < .0176 && ++this.good >= 9 && this.step < hi && this.now > this.block[this.step + 1]) { this.good = 0; this.set(this.step + 1); } }
  }
}
