// Wayfinding pictograms, arrows and the few glyphs our fonts do not carry, drawn as canvas paths.
//
// Every pictogram lives in a 100 x 100 box, y down, and uses two colours only: `ink` for the figure and `paper` for what
// is cut out of it. They follow the house rules of real airport symbols: one weight of line, round heads, no faces,
// nothing thinner than 1/25 of the box, so they survive being seen from sixty metres away.

const TAU = Math.PI * 2;

function rr(g, x, y, w, h, r) {                         // rounded rectangle sub-path
  r = Math.min(r, w / 2, h / 2);
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const box = (g, x, y, w, h, r = 0) => { g.beginPath(); rr(g, x, y, w, h, r); g.fill(); };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const ring = (g, x, y, r, w) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); };
function poly(g, pts, close = true) {
  g.beginPath(); g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  if (close) g.closePath();
}
function line(g, w, ...pts) { g.lineWidth = w; poly(g, pts, false); g.stroke(); }
function round(g) { g.lineCap = 'round'; g.lineJoin = 'round'; }
function sharp(g) { g.lineCap = 'butt'; g.lineJoin = 'miter'; g.miterLimit = 6; }

/* ------------------------------------------------------------------ people ------------------------------------------------- */

function man(g) {
  disc(g, 50, 10.5, 8.6);
  g.beginPath(); rr(g, 30.5, 22, 39, 24, 8.5); g.fill();                               // shoulders
  box(g, 30.5, 26, 8.6, 35, 4.3); box(g, 60.9, 26, 8.6, 35, 4.3);                      // arms
  box(g, 41.2, 24, 17.6, 40, 1);                                                      // torso
  box(g, 41.2, 50, 8.1, 49, 3.6); box(g, 50.7, 50, 8.1, 49, 3.6);                      // legs
}
function woman(g) {
  disc(g, 50, 10.5, 8.6);
  round(g); line(g, 7.4, 36, 27.5, 25.5, 57); line(g, 7.4, 64, 27.5, 74.5, 57);        // arms
  g.beginPath(); rr(g, 33, 22, 34, 14, 7); g.fill();                                   // shoulders
  poly(g, [43, 26, 57, 26, 60.5, 40, 71.5, 71, 28.5, 71, 39.5, 40]); g.fill();         // dress
  box(g, 41.2, 62, 8.1, 37, 3.6); box(g, 50.7, 62, 8.1, 37, 3.6);
}
/** The figure on emergency exits. pose: 'run' | 'stand' | 'sit' | 'back' — the further from the hub, the less it hurries. */
export function exitFigure(g, pose) {
  round(g);
  if (pose === 'back') { g.translate(100, 0); g.scale(-1, 1); pose = 'run'; }
  if (pose === 'run') {
    disc(g, 62, 12.5, 8.4);
    line(g, 14.5, 54.5, 30.5, 45.5, 51);                                               // torso
    line(g, 7.4, 56, 28, 69, 41, 83, 34); line(g, 7.4, 51, 27, 34, 30, 26, 45);        // arms
    line(g, 9, 47, 54, 64, 63, 59, 85, 67, 88); line(g, 9, 43.5, 53, 38, 73, 17, 80);  // legs
  } else if (pose === 'stand') man(g);
  else {                                                                             // seated, waiting
    disc(g, 41, 25, 8.6); line(g, 14, 41, 43, 41, 62); line(g, 9.4, 42, 66, 63, 66, 63, 93, 70, 93); line(g, 7.4, 43, 44, 52, 56, 63, 57);
    sharp(g); line(g, 5, 28, 40, 28, 76, 56, 76); line(g, 5, 31, 76, 31, 97); line(g, 5, 54, 76, 54, 97);
  }
}

/* ------------------------------------------------------------------ objects ------------------------------------------------ */

/** Aeroplane seen from above, nose up. */
function plane(g) {
  g.beginPath(); g.moveTo(50, 2); g.bezierCurveTo(54.6, 2, 57, 9, 57, 17); g.lineTo(57, 35); g.lineTo(96, 59); g.lineTo(96, 68.5); g.lineTo(57, 57);
  g.lineTo(56, 78); g.lineTo(70, 88.5); g.lineTo(70, 95.5); g.lineTo(50, 90); g.lineTo(30, 95.5); g.lineTo(30, 88.5); g.lineTo(44, 78);
  g.lineTo(43, 57); g.lineTo(4, 68.5); g.lineTo(4, 59); g.lineTo(43, 35); g.lineTo(43, 17); g.bezierCurveTo(43, 9, 45.4, 2, 50, 2); g.closePath(); g.fill();
}
/** Aeroplane in side view, climbing to the right. */
function climber(g) {
  g.save(); g.translate(50, 46); g.rotate(-.42);
  g.beginPath(); g.moveTo(-44, -5); g.lineTo(22, -8.5); g.bezierCurveTo(36, -9, 47, -5, 47, 0); g.bezierCurveTo(47, 4.4, 38, 7, 26, 7); g.lineTo(-30, 6.5);
  g.bezierCurveTo(-39, 6, -43, 2, -44, -5); g.closePath(); g.fill();
  poly(g, [-44, -4, -53, -25, -43, -25, -26, -6]); g.fill();                                          // fin
  poly(g, [15, 1, -14, 33, -26, 33, -13, 1]); g.fill(); poly(g, [9, -7, -9, -23, -18, -23, -10, -5]); g.fill();
  g.restore();
}
function suitcase(g, paper, x = 17, y = 14, w = 66, h = 76) {
  const k = w / 66; g.save(); g.translate(x, y); g.scale(k, h / 76);
  sharp(g); g.lineJoin = 'round'; line(g, 6.6, 21, 20, 21, 5, 45, 5, 45, 20);
  box(g, 0, 17, 66, 57, 7); g.fillStyle = paper; box(g, 12.6, 17, 4.2, 57); box(g, 49.2, 17, 4.2, 57); g.restore();
}
function vending(g, paper) {
  box(g, 19, 3, 62, 91, 5); box(g, 24, 92, 9, 6, 1); box(g, 67, 92, 9, 6, 1);
  const ink = g.fillStyle; g.fillStyle = paper; box(g, 25.5, 10, 33, 55, 2.5); box(g, 64.5, 10, 10.5, 15, 1.6); box(g, 64.5, 30, 10.5, 4.2, 1); box(g, 29, 74, 42, 11, 2.2);
  disc(g, 69.7, 42, 3.4); g.fillStyle = ink;
  for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) box(g, 29 + c * 9.6, 14.5 + r * 17, 6.8, 9.6, 1.6); box(g, 25.5, 25.4 + r * 17, 33, 2.7); }
}

const DRAW = {
  man, woman,
  wc(g) { g.save(); g.translate(-26, 0); man(g); g.restore(); g.save(); g.translate(28, 0); woman(g); g.restore(); box(g, 46.6, 0, 3.4, 100); },
  access(g) {
    round(g); disc(g, 41, 10.5, 8.2); line(g, 9.6, 42, 26, 44, 52, 67, 52, 76, 80, 84, 77.5); line(g, 7.4, 43.5, 36, 62, 36);
    g.lineCap = 'butt'; g.lineWidth = 7.2; g.beginPath(); g.arc(45.5, 69, 23.5, -2.06, .62, true); g.stroke();
  },
  baby(g) {
    round(g); disc(g, 50, 18, 13); line(g, 17, 50, 43, 50, 62); line(g, 8.6, 45, 40, 25, 30); line(g, 8.6, 55, 40, 75, 30);
    line(g, 11, 45, 68, 32, 78, 41, 92); line(g, 11, 55, 68, 68, 78, 59, 92);
  },
  child(g) {                                                                                           // two who agreed to meet
    g.save(); g.translate(-16, 0); man(g); g.restore(); g.save(); g.translate(40, 38); g.scale(.62, .62); man(g); g.restore();
  },
  bag(g, paper) { suitcase(g, paper); },
  claim(g, paper) {                                                                                    // baggage on a belt
    g.beginPath(); g.ellipse(50, 74, 48, 17, 0, 0, TAU); g.ellipse(50, 71.5, 38, 10.5, 0, 0, TAU, true); g.fill();
    g.beginPath(); g.moveTo(2, 74); g.lineTo(2, 82); g.bezierCurveTo(6, 103, 94, 103, 98, 82); g.lineTo(98, 74); g.bezierCurveTo(94, 96.6, 6, 96.6, 2, 74); g.closePath(); g.fill();
    const ink = g.fillStyle; g.fillStyle = paper; box(g, 22, 45, 56, 28, 3); g.fillStyle = ink; suitcase(g, paper, 26, 0, 48, 69);
  },
  transfer(g) {
    g.save(); g.translate(50, 36); g.rotate(Math.PI / 4); g.scale(.74, .74); g.translate(-50, -50); plane(g); g.restore();
    sharp(g); line(g, 6.4, 8, 80, 84, 80); poly(g, [76, 68, 94, 80, 76, 92]); g.fill();
  },
  plane, depart(g) { climber(g); box(g, 8, 88, 84, 7); },
  arrive(g) { g.save(); g.translate(0, 2); g.translate(50, 46); g.rotate(.84); g.translate(-50, -46); climber(g); g.restore(); box(g, 8, 88, 84, 7); },
  lounge(g, paper) {                                                                                   // armchair and lamp
    box(g, 13, 36, 50, 40, 8); box(g, 5, 52, 15, 34, 6); box(g, 56, 52, 15, 34, 6); box(g, 12, 66, 52, 20, 3); box(g, 11, 84, 6, 10); box(g, 59, 84, 6, 10);
    const ink = g.fillStyle; g.fillStyle = paper; box(g, 20, 62, 36, 3.6); g.fillStyle = ink;
    box(g, 82.5, 26, 4.4, 64); box(g, 75, 89, 19.4, 5, 2); poly(g, [79, 8, 90.4, 8, 98, 30, 71.4, 30]); g.fill();
  },
  security(g) {                                                                                        // person inside an arch
    sharp(g); line(g, 9.5, 15, 99, 15, 7.5, 85, 7.5, 85, 99); g.save(); g.translate(12, 22); g.scale(.76, .775); man(g); g.restore();
  },
  exit(g) {
    sharp(g); line(g, 9, 52, 9, 14, 9, 14, 91, 52, 91); line(g, 11, 36, 50, 84, 50); g.lineWidth = 11; poly(g, [66, 27, 89, 50, 66, 73], false); g.stroke();
  },
  passport(g, paper) {
    box(g, 20, 4, 60, 92, 6); const ink = g.strokeStyle; g.strokeStyle = paper; ring(g, 50, 40, 18.5, 3.8); g.lineWidth = 3.4;
    g.beginPath(); g.ellipse(50, 40, 8, 18.5, 0, 0, TAU); g.stroke(); line(g, 3.4, 31.5, 40, 68.5, 40); g.strokeStyle = ink;
    g.fillStyle = paper; box(g, 32, 72, 36, 5.4); box(g, 38, 82, 24, 4.4);
  },
  info(g, paper) { disc(g, 50, 50, 47); g.fillStyle = paper; disc(g, 50, 25.5, 7.4); poly(g, [38, 39, 57, 39, 57, 71, 64, 71, 64, 79, 37, 79, 37, 71, 44, 71, 44, 47, 38, 47]); g.fill(); },
  clock(g) { ring(g, 50, 50, 42, 9); round(g); line(g, 8, 50, 50, 50 + 23 * Math.sin(97 / 360 * TAU), 50 - 23 * Math.cos(97 / 360 * TAU)); line(g, 6, 50, 50, 50 + 33 * Math.sin(84 / 360 * TAU), 50 - 33 * Math.cos(84 / 360 * TAU)); },
  cafe(g) {
    g.beginPath(); g.moveTo(14, 42); g.lineTo(72, 42); g.lineTo(72, 62); g.bezierCurveTo(72, 78, 62, 84, 52, 84); g.lineTo(34, 84); g.bezierCurveTo(24, 84, 14, 78, 14, 62); g.closePath(); g.fill();
    g.lineWidth = 7; g.beginPath(); g.arc(73, 57, 11.5, -1.5, 1.7); g.stroke(); box(g, 6, 88, 76, 6, 3);
    round(g); g.lineWidth = 5; for (const x of [32, 54]) { g.beginPath(); g.moveTo(x, 34); g.bezierCurveTo(x - 9, 26, x + 9, 18, x, 8); g.stroke(); }
  },
  shop(g, paper) {
    poly(g, [16, 32, 84, 32, 90, 95, 10, 95]); g.fill(); g.lineWidth = 6; g.beginPath(); g.arc(50, 32, 18, Math.PI, 0); g.stroke();
    g.strokeStyle = paper; g.lineWidth = 5; g.beginPath(); g.arc(50, 44, 18, .1, Math.PI - .1); g.stroke();
  },
  umbrella(g, paper) {                                                                                  // lost property
    g.beginPath(); g.arc(50, 50, 44, Math.PI, 0); g.closePath(); g.fill(); g.fillStyle = paper; for (const x of [20.5, 50, 79.5]) disc(g, x, 52, 14.6);
    round(g); g.lineWidth = 6.6; g.beginPath(); g.moveTo(50, 40); g.lineTo(50, 82); g.arc(40, 82, 10, 0, Math.PI); g.stroke(); line(g, 6, 50, 3, 50, 10);
  },
  meet(g) {
    for (let i = 0; i < 4; i++) { g.save(); g.translate(50, 50); g.rotate(i * Math.PI / 2); g.translate(-50, -50); sharp(g); line(g, 9, 6, 6, 27, 27); poly(g, [36, 12, 36, 36, 12, 36]); g.fill(); g.restore(); }
    disc(g, 50, 50, 9);
  },
  lift(g, paper) {
    box(g, 12, 22, 76, 76, 4); g.fillStyle = paper; box(g, 19, 29, 62, 62); g.fillStyle = g.strokeStyle;
    for (const x of [31, 50, 69]) { g.save(); g.translate(x - 26, 34); g.scale(.52, .57); man(g); g.restore(); }
    poly(g, [34, 16, 43, 2, 52 - 0, 16]); g.fill(); poly(g, [57, 2, 75, 2, 66, 16]); g.fill();
  },
  stairs(g) { sharp(g); line(g, 9, 4, 92, 26, 92, 26, 70, 48, 70, 48, 48, 70, 48, 70, 26, 96, 26); round(g); disc(g, 40, 9, 7.8); line(g, 11, 38, 25, 34, 40); line(g, 6, 41, 24, 50, 32, 60, 29); line(g, 7.4, 34, 42, 46, 46, 48, 58); line(g, 7.4, 33, 42, 28, 56, 20, 68); },
  phone(g) {
    g.save(); g.translate(50, 50); g.rotate(-.72); g.beginPath(); rr(g, -46, -14, 28, 32, 7); rr(g, 18, -14, 28, 32, 7); g.fill();
    g.beginPath(); g.moveTo(-46, -4); g.bezierCurveTo(-42, -34, 42, -34, 46, -4); g.lineTo(30, -4); g.bezierCurveTo(22, -17, -22, -17, -30, -4); g.closePath(); g.fill(); g.restore();
  },
  rest(g) {                                                                                             // a bed, occupied
    box(g, 4, 18, 8, 74, 2); box(g, 4, 66, 92, 11, 2); box(g, 88, 48, 8, 44, 2); disc(g, 24, 49, 9.4); g.beginPath(); g.moveTo(37, 62); g.lineTo(37, 50); g.bezierCurveTo(40, 38, 56, 40, 84, 50); g.lineTo(84, 62); g.closePath(); g.fill();
  },
  home(g, paper) { poly(g, [50, 6, 97, 49, 84, 49, 84, 94, 16, 94, 16, 49, 3, 49]); g.fill(); g.fillStyle = paper; box(g, 42, 60, 17, 34, 1.5); },
  machine: vending,
  wifi(g) { g.lineCap = 'butt'; for (const r of [24, 46, 68]) { g.lineWidth = 11; g.beginPath(); g.arc(50, 82, r, -Math.PI * .75, -Math.PI * .25); g.stroke(); } disc(g, 50, 80, 9); },
  camera(g, paper) { box(g, 6, 26, 88, 58, 8); box(g, 34, 15, 32, 16, 4); g.fillStyle = paper; disc(g, 50, 55, 21); g.fillStyle = g.strokeStyle; disc(g, 50, 55, 13); g.fillStyle = paper; disc(g, 82, 38, 4); },
  liquid(g, paper) { box(g, 39, 3, 22, 13, 2); g.beginPath(); g.moveTo(43, 14); g.lineTo(57, 14); g.lineTo(57, 25); g.bezierCurveTo(57, 33, 74, 34, 74, 48); g.lineTo(74, 90); g.arcTo(74, 97, 67, 97, 7); g.lineTo(33, 97); g.arcTo(26, 97, 26, 90, 7); g.lineTo(26, 48); g.bezierCurveTo(26, 34, 43, 33, 43, 25); g.closePath(); g.fill(); g.fillStyle = paper; box(g, 33, 54, 34, 26, 2); },
  walkway(g) { g.save(); g.translate(13, 0); g.scale(.74, .74); man(g); g.restore(); box(g, 2, 78, 96, 6, 3); for (let x = 12; x < 92; x += 15.2) disc(g, x, 91, 4.6); },
  seat(g) { round(g); g.lineJoin = 'round'; line(g, 10, 24, 10, 34, 58, 76, 58); sharp(g); line(g, 7, 30, 74, 80, 74); line(g, 7, 40, 74, 33, 96); line(g, 7, 70, 74, 77, 96); },
  train(g, paper) { box(g, 20, 4, 60, 76, 12); poly(g, [28, 80, 40, 80, 24, 98, 12, 98]); g.fill(); poly(g, [60, 80, 72, 80, 88, 98, 76, 98]); g.fill(); g.fillStyle = paper; box(g, 27, 20, 46, 26, 4); disc(g, 33, 64, 5.6); disc(g, 67, 64, 5.6); box(g, 38, 9, 24, 5, 2); },
  taxi(g, paper) { box(g, 39, 14, 22, 9, 2); g.beginPath(); g.moveTo(22, 48); g.lineTo(31, 28); g.quadraticCurveTo(33, 24, 38, 24); g.lineTo(62, 24); g.quadraticCurveTo(67, 24, 69, 28); g.lineTo(78, 48); g.closePath(); g.fill(); box(g, 10, 46, 80, 28, 8); box(g, 16, 68, 14, 18, 3); box(g, 70, 68, 14, 18, 3); g.fillStyle = paper; poly(g, [31, 46, 37, 31, 63, 31, 69, 46]); g.fill(); disc(g, 24, 59, 5); disc(g, 76, 59, 5); },
  car(g, paper) {                                                                                       // from the side, which a taxi never is: a small round one, as they were built in 1961
    g.beginPath(); g.moveTo(2, 63); g.bezierCurveTo(1, 53, 4, 46.5, 12, 45); g.bezierCurveTo(18, 31, 25, 23, 38, 23); g.lineTo(52, 23); g.bezierCurveTo(62, 23, 67, 31, 73, 43); g.bezierCurveTo(88, 44, 98, 47, 98, 60); g.lineTo(98, 65); g.arcTo(98, 71, 92, 71, 6); g.lineTo(8, 71); g.arcTo(2, 71, 2, 65, 6); g.closePath(); g.fill();
    const ink = g.fillStyle; g.fillStyle = paper; for (const x of [24, 76]) disc(g, x, 70, 14.4); poly(g, [20.5, 44, 27, 35, 33, 30.6, 42.5, 30.4, 42.5, 44]); g.fill(); poly(g, [48, 30.4, 54, 30.6, 59, 34.8, 64.4, 44, 48, 44]); g.fill(); disc(g, 89.6, 54.4, 3.9); g.fillStyle = ink; for (const x of [24, 76]) disc(g, x, 70, 10.2);
  },
};
export const PICTOGRAMS = Object.keys(DRAW);

/** Draw a pictogram into the square (x, y, s, s). `paper` must be the colour behind it. Unknown names draw the info disc. */
export function pictogram(g, name, x, y, s, ink, paper) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.fillStyle = g.strokeStyle = ink;
  (DRAW[name] || DRAW.info)(g, paper); g.restore();
}

/* ------------------------------------------------------------------ arrows ------------------------------------------------- */

const TURNS = { right: 0, 'ahead-right': -.25, ahead: -.5, 'ahead-left': -.75, left: 1, 'back-left': .75, 'back-right': .25 };
/** dir: left | right | ahead | back | ahead-left | ahead-right | back-left | back-right. 'back' is a U-turn. */
export function arrow(g, dir, x, y, s, ink) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100); g.strokeStyle = g.fillStyle = ink; sharp(g);
  if (dir === 'back') {
    g.lineWidth = 14; g.beginPath(); g.moveTo(78, 96); g.lineTo(78, 40); g.arc(53, 40, 25, 0, Math.PI, true); g.lineTo(28, 80); g.stroke();
    poly(g, [3, 58, 28, 86, 53, 58], false); g.stroke();
  } else {
    g.translate(50, 50); g.rotate((TURNS[dir] ?? 0) * Math.PI); g.lineWidth = 14.5;
    line(g, 14.5, -46, 0, 36, 0); poly(g, [2, -39, 41, 0, 2, 39], false); g.stroke();
  }
  g.restore();
}

/* ------------------------------------------------------------------ missing glyphs ----------------------------------------- */

/** Inter has no pi. Drawn to match Inter Bold at cap height; (x, y) is the baseline start, size the font size. Returns the advance. */
export function drawPi(g, x, y, size, bold = true) {
  const w = bold ? .138 : .1, h = .66;
  g.save(); g.translate(x, y); g.scale(size, size); g.beginPath();
  g.moveTo(.03, -h + .1); g.bezierCurveTo(.07, -h + .02, .13, -h, .21, -h); g.lineTo(.7, -h); g.lineTo(.7, -h + w * .92); g.lineTo(.61, -h + w * .92);
  g.lineTo(.585, -.2); g.bezierCurveTo(.58, -.135, .6, -.115, .64, -.115); g.quadraticCurveTo(.665, -.115, .69, -.125); g.lineTo(.69, -.008);
  g.bezierCurveTo(.66, .006, .63, .01, .59, .01); g.bezierCurveTo(.49, .01, .435, -.05, .442, -.175); g.lineTo(.468, -h + w * .92);
  g.lineTo(.335, -h + w * .92); g.bezierCurveTo(.325, -.34, .305, -.14, .235, 0); g.lineTo(.085, 0); g.bezierCurveTo(.155, -.15, .185, -.34, .195, -h + w * .92);
  g.bezierCurveTo(.14, -h + w * .92, .1, -h + w * .96, .07, -h + w * 1.28); g.closePath(); g.fill(); g.restore();
  return size * .74;
}
/** Radical sign with its vinculum running over `width`. Baseline at y, cap height `cap`. Returns where the radicand starts. */
export function drawRoot(g, x, y, cap, width) {
  const t = cap * .15; g.save(); sharp(g); g.miterLimit = 12; g.lineWidth = t; const top = y - cap * 1.2;
  poly(g, [x, y - cap * .5, x + cap * .13, y - cap * .56, x + cap * .33, y - cap * .06, x + cap * .62, top, x + cap * .74 + width, top], false); g.stroke(); g.restore();
  return x + cap * .74;
}
