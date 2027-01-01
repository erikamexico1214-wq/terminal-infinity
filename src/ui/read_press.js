// Printed on cheap paper: the newspaper and the page of a paperback.
import { MASTHEAD } from '../world/messages.js';
import { wearInk } from './paper.js';
import { picture } from './read_photo.js';
import { compose, crease, headline, print, room, seedOf, setLines, shade, shape, smallPrint, stock, type } from './read_kit.js';

const INK = '#191815';
const FINE = 7.9;                                                           // from line to line: too small to read, on the sharpest screen as well
const rule = (g, x0, x1, y, w = 1, c = INK) => { g.fillStyle = c; g.fillRect(x0, y - w / 2, x1 - x0, w); };
const upright = (g, x, y0, y1, w = .7, c = 'rgba(25,24,21,.5)') => { g.fillStyle = c; g.fillRect(x - w / 2, y0, w, y1 - y0); };

/* ================================================================ The Morning Edition ======================================= */

// A broadsheet folded in half, so what one holds is the top of page one. Three arrangements of the same page: a desk, a telephone held
// sideways (the lower part stays in the hand), a telephone held upright (folded once more, like somebody reading on a train).
const PAGE = {
  wide: { w: 1000, h: 790, m: 42, mast: 74, head: 70, sub: 24, body: 20, lead: 25, side: 15.5, cols: 2, gap: 24, left: 560, text: 20, share: .66, dot: 3.3 },
  low:  { w: 820, h: 690, m: 34, mast: 56, head: 54, sub: 21.5, body: 20, lead: 24.5, side: 16, cols: 2, gap: 22, left: 484, text: 20, share: .74, dot: 3.3 },
  tall: { w: 560, h: 900, m: 28, mast: 58, head: 55, sub: 20.5, body: 19.5, lead: 24, side: 16, cols: 2, gap: 20, left: 504, text: 19.5, share: .91, dot: 3.3 },
};
export class Newspaper {
  constructor(d) { this.d = d; }
  layout(W, H) {
    const P = this.P = PAGE[shape(W, H)];
    return { ...room(W, H, P.w, P.h, { share: P.share, show: .93, text: P.text, least: 12.4 }), curl: .085, tilt: -1.1, from: 6 };
  }
  art(g, scale) {
    const { w, h, m } = this.P;
    // the pages inside never lie quite true
    for (const [x, y, c] of [[0, 0, '#a9a396'], [-2.6, 2, '#c9c3b4']]) { g.save(); g.translate(x, y); g.fillStyle = c; this.outline(g, w, h + 4); g.fill(); g.restore(); }
    g.save(); g.translate(0, 4); this.outline(g, w - 5.4, h); g.save(); g.clip(); stock(g, '#eeebe2');
    // the next page shows through
    g.save(); g.globalAlpha = .035; g.translate(w, 0); g.scale(-1, 1); g.fillStyle = INK; g.fillRect(m + 40, h * .40, w * .34, h * .3);
    smallPrint(g, m + w * .42, 120, w * .46, 46, 12.6, 5, { color: '#000' }); g.restore();
    print(g, scale, k => this.page(k, scale), { cover: 1.17, seed: 11, alpha: .93 });
    this.wear(g, w, h); g.restore(); g.restore();
  }
  /** Cut by a saw at the mill: the upper edge has teeth. */
  outline(g, w, h) { g.beginPath(); g.moveTo(0, h); g.lineTo(0, 1.6); for (let x = 0, i = 0; x < w; x += 2.6, i++) g.lineTo(x, i & 1 ? .2 : 2); g.lineTo(w, 1.6); g.lineTo(w, h); g.closePath(); }
  wear(g, w, h) {
    crease(g, w * .503, 0, w * .5, h, { soft: 40, k: .8 }); crease(g, 0, h * .493, w, h * .497, { soft: 22, k: .42 }); crease(g, w - 92, 0, w, 58, { soft: 13, k: .55 });
    shade(g, 0, 0, w * .5, h, [[0, 'rgba(70,58,36,.07)'], [.25, 'rgba(70,58,36,0)'], [1, 'rgba(255,253,246,.05)']]);
    shade(g, w * .5, 0, w * .5, h, [[0, 'rgba(60,50,34,.075)'], [.6, 'rgba(60,50,34,.02)'], [1, 'rgba(60,50,34,.09)']]);
    shade(g, 0, h - 34, w, 34, [[0, 'rgba(40,32,20,0)'], [.55, 'rgba(40,32,20,.10)'], [1, 'rgba(30,24,14,.42)']], false);                   // the fold the whole paper hangs from
    g.lineWidth = 1; g.strokeStyle = 'rgba(70,58,36,.35)'; this.outline(g, w - 5.4, h); g.stroke();
  }
  page(g, scale) {
    const P = this.P, d = this.d, { w, h, m } = P, x1 = w - m - 3; g.fillStyle = INK;
    // masthead, and the line with the date
    const name = { weight: 700, max: (w - 2 * m) * (P === PAGE.tall ? 1 : .8) }; let y = m * .62 + P.mast * .74; type(g, MASTHEAD.name, w / 2, y, P.mast, { ...name, align: 'center' });
    y += P.mast * .30; rule(g, m, x1, y, 2.6); rule(g, m, x1, y + 4, .8); y += 20;
    MASTHEAD.line.forEach((t, i) => type(g, t, [m + 2, w / 2, x1 - 2][i], y, 14, { align: ['left', 'center', 'right'][i] })); y += 7.5; rule(g, m, x1, y, .9);
    const seed = seedOf(d.head), L = m + P.left, tall = P === PAGE.tall, top = y;
    // the story
    const H = headline(d.head, P.left, P.head, tall ? 3 : 2, { weight: 700 }); y += H.size * .93;
    H.lines.forEach((l, i) => { if (i) y += H.size * 1.02; type(g, l, m - H.size * .02, y, H.size, { weight: 700 }); });
    wearInk(g, 1.0, 11, scale);                                               // large type shows how little ink there was
    y += H.size * .30 + P.sub * 1.12; type(g, d.sub, m, y, P.sub, { italic: true, max: P.left }); y += P.sub * .60;
    const cw = (P.left - P.gap * (P.cols - 1)) / P.cols; let base = y + P.lead;
    if (tall) { const ph = 232; this.photo(g, m, y + 10, P.left, ph, seed); base += ph + 26; }
    const lines = compose(d.body, P.body, cw); let per = Math.ceil(lines.length / P.cols), foot = base;
    if (lines[per]?.last && !lines[per].first) per++;                         // no widow at the head of a column
    for (let c = 0; c < P.cols; c++) {
      const part = lines.slice(c * per, (c + 1) * per); foot = Math.max(foot, setLines(g, part, m + c * (cw + P.gap), base, P.body, P.lead));
      if (c) upright(g, m + c * (cw + P.gap) - P.gap / 2, base - P.body * .8, base + (per - 1) * P.lead + 4);
    }
    // everything else on the page is too small to read
    if (!tall) {
      rule(g, m, L, foot - P.lead * .36, .8); foot += P.lead * .42; const n = 4, gap = 13, sw = (P.left - gap * (n - 1)) / n;
      for (let c = 0; c < n; c++) {
        smallPrint(g, m + c * (sw + gap), foot, sw, Math.ceil((h - foot + 10) / FINE), FINE, seed + c * 17, { start: c === 0, end: false });
        if (c) upright(g, m + c * (sw + gap) - gap / 2, foot - 7, h);
      }
      const px = L + 24, pw = x1 - px, ph = Math.round(pw * .69); upright(g, L + 12, top + 12, h); this.photo(g, px, top + 14, pw, ph, seed); this.sides(g, px, top + 14 + ph + 32, pw, h, seed);
    } else { rule(g, m, L, foot - P.lead * .36, .8); this.sides(g, m, foot + 8, P.left, h, seed); }
  }
  photo(g, x, y, w, h, seed) { picture(g, this.d.picture, x, y, w, h, { pitch: this.P.dot }); smallPrint(g, x, y + h + 10.5, w, 1, 8, seed + 5, { size: 7.2, end: false }); }
  /** Three short pieces under the picture. */
  sides(g, x, y, w, h, seed) {
    const s = this.P.side; g.fillStyle = INK;
    this.d.side.forEach(([title, text], i) => {
      if (i) { rule(g, x, x + w, y - s * .9, .7); y += s * .5; } y += s * .15; type(g, title, x, y, s * 1.12, { weight: 700, max: w }); y += s * 1.3;
      y = setLines(g, compose([text], s, w, { indent: 0 }), x, y, s, s * 1.27) + s * .62;
    });
    if (y < h) {
      rule(g, x, x + w, y - s * .9, .7); const gap = 14, cw = (w - gap) / 2; y += s * .2;
      for (let c = 0; c < 2; c++) smallPrint(g, x + c * (cw + gap), y, cw, Math.ceil((h - y + 10) / FINE), FINE, seed + 90 + c, { start: !c, end: false });
    }
  }
  words() { const d = this.d; return `Newspaper. ${MASTHEAD.name}. ${d.head}. ${d.sub}. ${d.body.join(' ')} ${d.side.map(([a, b]) => `${a}: ${b}`).join(' ')}`; }
}

/* ================================================================ a paperback ================================================ */

const OCTAVO = { w: 560, h: 840, m: [78, 52], top: 128, size: 25, lead: 38.5 };
export class BookPage {
  constructor(d) { this.d = d; }
  // held by its fore-edge, so the other side falls away into the spine, and low enough that nobody sees where that leaves the lower corner
  layout(W, H) {
    const s = shape(W, H), up = s === 'tall', size = room(W, H, OCTAVO.w, OCTAVO.h, { share: up ? .93 : .52, show: .86, text: OCTAVO.size, least: 14 });
    return { ...size, curl: up ? .11 : .15, grip: .97, tilt: up ? .6 : 1.3, from: up ? -6 : 9, side: s === 'wide' ? .035 : 0 };
  }
  art(g, scale) {
    const { w, h, m, top, size, lead } = OCTAVO, d = this.d, L = m[0], R = w - m[1];
    // the cover, and the pages still to come
    g.save(); g.fillStyle = '#8e2f2a'; g.beginPath(); g.roundRect(20, 5, w - 21, h, 4); g.fill(); g.fillStyle = 'rgba(255,220,200,.22)'; g.fillRect(w - 2.4, 6, 1, h);
    for (let i = 7; i > 0; i--) { g.fillStyle = i & 1 ? '#cfc4ab' : '#e4dac3'; g.fillRect(24, 9 - i * .9 + (i % 3) * .5, w - 34 + i * 1.05, h); }
    const page = () => {
      g.beginPath(); g.moveTo(0, 9); g.lineTo(w - 14, 9); g.quadraticCurveTo(w - 9, 9, w - 9, 14); g.lineTo(w - 9, h); g.lineTo(0, h); g.closePath();
    };
    page(); stock(g, '#f4ead3', .18); g.save(); g.clip();
    print(g, scale, k => {
      type(k, d.title.toUpperCase(), (L + R) / 2, 62, 14.5, { align: 'center', track: .16, color: 'rgba(40,34,26,.70)' });
      let y = setLines(k, compose(d.text, size, R - L, { indent: size * 1.25 }), L, top, size, lead, { color: '#211d18' }); y += 14; k.fillStyle = 'rgba(40,34,26,.75)';
      k.beginPath(); const x = (L + R) / 2; k.moveTo(x, y - 9); k.lineTo(x + 6, y); k.lineTo(x, y + 9); k.lineTo(x - 6, y); k.fill();
      type(k, String(d.page), (L + R) / 2, h - 52, 17, { align: 'center', color: 'rgba(40,34,26,.75)' });
    }, { cover: 1.03, seed: 11, alpha: .94 });
    // brown at the edges, and print from the other side of a thin leaf
    g.save(); g.globalAlpha = .034; g.translate(w, 0); g.scale(-1, 1); smallPrint(g, m[1], top + 2, R - L, 16, lead, 41, { size: 23, color: '#1c1408' }); g.restore();
    shade(g, w - 120, 0, 120, h, [[0, 'rgba(150,104,44,0)'], [1, 'rgba(150,104,44,.17)']]);
    shade(g, 0, 0, w, 90, [[0, 'rgba(150,104,44,.16)'], [1, 'rgba(150,104,44,0)']], false);
    shade(g, 0, 0, 104, h, [[0, 'rgba(38,26,14,.78)'], [.10, 'rgba(38,26,14,.48)'], [.32, 'rgba(48,34,18,.17)'], [.7, 'rgba(48,34,18,.04)'], [1, 'rgba(48,34,18,0)']]);
    crease(g, w - 70, 9, w - 9, 66, { soft: 12, k: .9 }); g.restore(); g.lineWidth = .9; g.strokeStyle = 'rgba(70,54,30,.4)'; page(); g.stroke(); g.restore();
  }
  words() { const d = this.d; return `Page ${d.page} of a paperback, ${d.title}: ${d.text.join(' ')}`; }
}
