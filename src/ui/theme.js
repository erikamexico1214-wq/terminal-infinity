// The graphic world of the airport, in one place: wayfinding yellow, black, off-white, boarding-pass stock.
// The stylesheet reads these as custom properties and the canvas artwork (pass, stamps) reads them directly.
export const COLOR = {
  yellow: '#ffc72e',      // one use per view: it always marks the way onward
  black: '#0e0f10',
  white: '#f1efe9',
  paper: '#ece7da',
  ink: '#1c1b19',
};

/** The five crystals. `screen` reads on dark glass, `ink` is the same hue as a stamp pad would give it on paper. */
export const CRYSTALS = [
  { id: 0, name: 'Arrival',   place: 'Baggage claim',   screen: '#5fdcf5', ink: '#0b7391' },
  { id: 1, name: 'Duty',      place: 'Duty free',       screen: '#fb4b55', ink: '#bf1a2a' },
  { id: 2, name: 'Layover',   place: 'Meridian Lounge', screen: '#ff9a38', ink: '#c0650f' },
  { id: 3, name: 'Screening', place: 'Security',        screen: '#a97bff', ink: '#5a35a3' },
  { id: 4, name: 'Departure', place: 'Gate \u221e',     screen: '#41e09a', ink: '#0f7a4b' },
];

// The logotype. The capitals are Inter Bold converted to outlines, so the sign is right before any font has loaded;
// the infinity is drawn for it: curvature is continuous all the way round, the stroke carries the same contrast as
// the capitals (308 at the sides, 268 at the tops) and thins by 7% where the strokes cross so the join does not clot.
export const LOGO = {
  cap: 1490, wordW: 10439, gap: 470, infW: 2665.5, infH: 1249.9,
  word: 'M0 253V0H1217V253H762V1490H456V253ZM1413 1490V0H2410V253H1718V613H2358V862H1718V1237H2412V1490ZM2643 1490V0H3224Q3394 0 3513 60Q3632 120 3694 229Q3757 338 3757 485Q3757 632 3694 738Q3630 845 3510 902Q3389 958 3217 958H2823V711H3168Q3262 711 3322 686Q3382 660 3412 610Q3442 559 3442 485Q3442 409 3412 358Q3382 306 3322 279Q3261 252 3167 252H2948V1490ZM3472 1490L3109 812H3440L3810 1490ZM3974 1490V0H4442L4684 684Q4699 732 4718 808Q4738 884 4758 972Q4778 1060 4796 1143Q4813 1226 4824 1287H4765Q4776 1227 4794 1144Q4811 1062 4831 974Q4851 886 4870 809Q4890 732 4905 684L5143 0H5613V1490H5306V788Q5306 739 5308 666Q5309 593 5312 508Q5314 424 5316 338Q5318 253 5319 177H5338Q5319 260 5296 348Q5273 437 5250 520Q5226 603 5205 672Q5184 742 5169 788L4922 1490H4665L4414 788Q4399 742 4378 674Q4357 605 4334 522Q4310 439 4286 350Q4262 262 4241 177H4264Q4265 249 4267 334Q4269 419 4272 504Q4274 590 4276 664Q4277 737 4277 788V1490ZM6173 0V1490H5868V0ZM6429 1490V0H6769L7240 754Q7276 812 7313 880Q7350 948 7388 1031Q7427 1114 7465 1218H7434Q7427 1135 7422 1041Q7416 947 7412 861Q7408 775 7408 715V0H7720V1490H7379L6951 806Q6904 729 6864 656Q6824 584 6780 496Q6737 409 6677 287H6716Q6722 395 6728 494Q6734 593 6738 674Q6741 754 6741 805V1490ZM7890 1490L8399 0H8799L9321 1490H8982L8743 771Q8700 632 8656 466Q8611 301 8562 105H8629Q8581 302 8540 468Q8498 635 8457 771L8227 1490ZM8208 1144V905H9003V1144ZM9491 1490V0H9796V1237H10439V1490Z',
  inf: 'M1333 380C1507 143 1752 -19 2056 2C2278 17 2483 137 2591 334C2691 516 2690 734 2591 916C2482 1113 2278 1233 2055 1248C1751 1269 1507 1106 1333 870C1158 1106 914 1269 610 1248C388 1233 183 1113 75 916C-25 734 -25 516 75 334C183 137 387 17 610 2C914 -19 1158 143 1333 380ZM1498 625C1619 451 1794 257 2025 268C2146 274 2253 340 2312 446C2373 556 2373 694 2312 804C2253 910 2146 976 2025 982C1794 993 1618 798 1498 625ZM1167 625C1047 451 872 257 640 268C519 274 413 340 354 446C293 556 293 694 354 804C413 910 520 976 641 982C872 993 1047 798 1167 625Z',
};
LOGO.width = LOGO.wordW + LOGO.gap + LOGO.infW;

const infAt = (x, y) => `<path fill-rule="evenodd" transform="translate(${x} ${y})" d="${LOGO.inf}"/>`;
/** TERMINAL ∞ as inline SVG; sized by CSS height, coloured by currentColor. */
export const logoSVG = () => `<svg class="ti-logo" viewBox="0 0 ${LOGO.width} ${LOGO.cap}" aria-hidden="true">`
  + `<path d="${LOGO.word}"/>${infAt(LOGO.wordW + LOGO.gap, (LOGO.cap - LOGO.infH) / 2)}</svg>`;
/** The ∞ alone. */
export const infinitySVG = () => `<svg class="ti-inf" viewBox="0 0 ${LOGO.infW} ${LOGO.infH}" aria-hidden="true">${infAt(0, 0)}</svg>`;

/** Fill the ∞ (centred on x,y) or the whole logotype (left edge x, cap-height middle y) on a 2D canvas. */
let infPath, wordPath;
export function drawInfinity(ctx, x, y, height) {
  infPath ||= new Path2D(LOGO.inf);
  const k = height / LOGO.infH;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.translate(-LOGO.infW / 2, -LOGO.infH / 2); ctx.fill(infPath, 'evenodd'); ctx.restore();
}
export function drawLogo(ctx, x, y, cap) {
  wordPath ||= new Path2D(LOGO.word);
  const k = cap / LOGO.cap;
  ctx.save(); ctx.translate(x, y - cap / 2); ctx.scale(k, k); ctx.fill(wordPath); ctx.restore();
  drawInfinity(ctx, x + (LOGO.wordW + LOGO.gap + LOGO.infW / 2) * k, y, LOGO.infH * k);
  return LOGO.width * k;
}

// Pictograms on a 24-unit grid, drawn like the airport's own: solid heads, limbs of one weight, square-cut arrows.
const line = (d, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}"/>`;
const limb = d => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>`;
const ICONS = {
  arrow: line('M2 12H20.6M12.6 3.6 21 12l-8.4 8.4', 3.1),
  close: line('M5 5 19 19M19 5 5 19', 2.2),
  pause: '<path d="M7 5h3.4v14H7zM13.6 5H17v14h-3.4z"/>',
  use: '<circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6"/>',
  run: '<circle cx="15.6" cy="3.9" r="2.25"/>' + limb('M13.7 8.1 11.1 13.7 14.7 16.5 13.8 21.6M11.1 13.7 8.7 17.7 4 18M13.7 8.1 16.5 11.3 19.7 10.3M13.4 8.1 9 8.5 7.1 12'),
  crouch: '<circle cx="13.4" cy="6.2" r="2.25"/>' + limb('M11.7 10.4 8.3 16.2 14.4 15.6 13.2 21.2 16 21.2M8.3 16.2 10.1 21.2M11.9 10.8 16.1 12.6 18.2 11.2'),
  ticket: '<path fill-rule="evenodd" d="M2 6h20v4a2 2 0 0 0 0 4v4H2v-4a2 2 0 0 0 0-4zM15 8.2v1.6h1.5V8.2zm0 3v1.6h1.5v-1.6zm0 3v1.6h1.5v-1.6z"/>',
  map: '<path fill-rule="evenodd" d="M2.6 5.6 8.9 3.2l6.2 2.4 6.3-2.4v15.2l-6.3 2.4-6.2-2.4-6.3 2.4zM8.1 5.7 4.4 7.1v11.1l3.7-1.4zM9.9 5.7v11.1l4.2 1.6V7.3zM15.9 7.3v11.1l3.7-1.4V5.9z"/>',
  mouse: line('M12 2.4a5.6 5.6 0 0 1 5.6 5.6v8a5.6 5.6 0 0 1-11.2 0V8A5.6 5.6 0 0 1 12 2.4Z', 1.7) + line('M12 5.8v4', 2),
  // behind the wheel: a bulb horn, the hand brake as every dashboard has it, a door that stands open, and a stick that goes both ways
  horn: '<circle cx="5.4" cy="15.7" r="4.1"/><path d="M8.7 11.6 11.3 10.4C14.9 8.8 16.3 6 16.6 2.4L18.6 1.5 23.6 13.1 21.6 14C18.8 11.8 15.9 11.3 12.9 13.1L10.3 14.8Z"/>',
  handbrake: '<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="1.9"/>' + line('M4.9 4.6a10.3 10.3 0 0 0 0 14.8M19.1 4.6a10.3 10.3 0 0 1 0 14.8', 1.9) + '<path fill-rule="evenodd" d="M9.9 8.2h2.7a2.5 2.5 0 0 1 0 5h-.8v2.7H9.9zm1.9 1.6v1.8h.7a.9.9 0 0 0 0-1.8z"/>',
  getout: '<path fill-rule="evenodd" d="M5.4 1.8h4.2a3.6 3.6 0 0 1 3.6 3.6v13.2a3.6 3.6 0 0 1-3.6 3.6H5.4a3.6 3.6 0 0 1-3.6-3.6V5.4a3.6 3.6 0 0 1 3.6-3.6zM4 7.2 4.7 10h5.6L11 7.2Q7.5 5.9 4 7.2zM4.5 16.4v2.3h6v-2.3z"/>' + line('M13 7.6 18.6 3.4', 2.1) + line('M12 13.4h9.2M17.6 9.4l4 4-4 4', 2.3),
  drive: '<circle cx="12" cy="12" r="9.4" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="12" cy="12" r="3"/><path d="M12 4.2 14.6 7.4H9.4zM12 19.8 9.4 16.6h5.2zM4.2 12l3.2-2.6v5.2zM19.8 12l-3.2 2.6V9.4z"/>',
  phones: line('M4 15v-2.6a8 8 0 0 1 16 0V15', 1.8) + '<path d="M2.9 13.8h3.9v7H4.9a2 2 0 0 1-2-2zM17.2 13.8h3.9v5a2 2 0 0 1-2 2h-1.9z"/>',
};
export const icon = (name, cls = '') => `<svg class="ti-icon ${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[name]}</svg>`;
