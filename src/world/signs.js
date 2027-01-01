// Every lit sign in the terminal: overhead wayfinding, gate numbers, departure screens, exits, notices and adverts, and the two kinds
// that answer: check-in machines and directory boards. And the machine that buys, which answers too, but does not ask.
//
// The world streams in cells, so signs do too. A cell hands over its anchors and a description of where it is; it gets back one
// small geometry (one draw call per cell) that samples a shared texture array. Artwork is painted on a 2D canvas a little at a
// time, with its own mip chain, into power-of-two slots that are recycled when cells go away. Signs that say the same thing share
// a slot. A sign is printed as finely as its reader can see: small while it is a yellow bar in the distance, again and larger on
// the way there. One ShaderMaterial draws them all: it turns flat artwork into acrylic with tubes behind it, screens, and posters
// under glass, and writes linear HDR radiance.
//
// Anchors, in the module's own three.js coordinates (metres; rooms export them with m.anchor(type, loc, r_deg, **data)):
//
//   { t, p: [x, y, z], r, w, h }     p is the centre of the front face, not of the housing: put it on the front plane of the lamp
//                                    box or bezel, the face floats 1.5 mm in front of it. r is the yaw in radians: 0 faces +z,
//                                    PI/2 faces +x. w x h is the visible face. The housing itself is part of the room's model.
//   two: true, d: .16                lit on both sides; d is the depth of the box, the rear face sits at p - d * normal
//   tilt: radians                    leans the face forward, towards the reader's feet; negative: back, like a desk
//   n: number                        which one of its kind in this cell; default: counted per type in the order given
//   glow: factor                     brighter or dimmer than usual; .05 or less is a box whose tubes have died: the picture is still
//                                    there, in whatever light the room has to offer. Notices are print and ignore it once ambientAt is given.
//
//   way       overhead wayfinding, 4 to 7 m x .4 to .6 m.   ways: [{ icon, label, sub?, dir | to }] replaces the generated ones
//   gate      gate number, any shape from 1:1 to 3:1.       text, sub, art replace the generated number (art: see numeral() in signart.js)
//   fids      departures: a table up to about 2.4:1, wider ones are the strip over a gate desk and show the flight of gate n of
//             the cell.                                     flight: { dest, remark, no, airline, tone, ... } replaces parts of it
//   exit      emergency exit, about 2:1.                    dir | to: the way out; word: true adds the word
//   notice    printed notice, upright or across.            notice: { title, body, ... } replaces the generated one
//   lane      security lane, n = lane number (from 1).      carousel   baggage belt display, n = belt number (from 1)
//   ad_v      poster, 2:3, e.g. 1.2 x 1.8 m.                ad_h       poster, 2:1, e.g. 3.0 x 1.5 m.   id: a campaign of adverts.js
//   kiosk     check-in machine, upright, .330 x .528 m.     plan       directory board, .720 x 1.2545 m
//   exchange  screen of the machine that buys, .470 x .520; exchange_sign and exchange_plate: what else is written on it (exchangeart.js)
//
// Kiosks, plans and the exchange can be told what to show, by number like everything else that is counted: set.tell(type, n, state).
//   kiosk   what messages.kiosk() returns; to: [dx, dz] adds the arrow, for a clue and for the way home. null: waiting for somebody
//   plan    { plan, here: [x, z], known: [bool x5] }, all of it as plan.js understands it. null: an empty board
//   exchange  a page of exchangeart.js, which is what Exchange.screen in src/game/exchange.js always is. null: nobody is there
//
// Directions are either dir, as the reader of the front face sees it ('left' | 'right' | 'ahead' | 'back' and the four corners
// such as 'ahead-left'; mirrored for the rear face), or to: [dx, dz], a vector in the module's coordinates that is worked out
// for whoever reads that face.
import * as THREE from 'three';
import { loadFonts } from '../core/fonts.js';
import { hash, rng } from '../core/rng.js';
import { LIGHTING_GLSL, NUM_POINT_LIGHTS } from '../render/lighting.glsl.js';
import { LAYER } from '../render/pipeline.js';
import * as lore from './lore.js';
import { paintSign } from './signart.js';
import { board, idle, kiosk } from './kioskart.js';
import { exchange } from './exchangeart.js';
import { ADVERTS, advertFor, advertSteps } from './adverts.js';
import { grainTexture } from './grain.js';

/* ============================================================= texture =================================================== */

const SIZE = 2048;             // one layer of the atlas
const LEVELS = 7;              // mip levels kept; the smallest slot side (64 px) is one texel at the last one
const WIDE = 2048, TALL = 1024;  // the sheet signs are painted on

/** Power-of-two rectangles inside a stack of SIZE x SIZE layers. Splits and merges like a buddy allocator. */
class Slots {
  constructor(layers) { this.roots = Array.from({ length: layers }, (_, l) => ({ x: 0, y: 0, w: SIZE, h: SIZE, l, up: null, kids: null, used: false })); this.usedPx = 0; }
  alloc(w, h) {
    let best = null;
    const look = n => { if (n.kids) { look(n.kids[0]); look(n.kids[1]); } else if (!n.used && n.w >= w && n.h >= h && (!best || n.w * n.h < best.w * best.h)) best = n; };
    for (const r of this.roots) { look(r); if (best && best.w * best.h === w * h) break; }
    if (!best) return null;
    while (best.w > w || best.h > h) {
      const across = best.w / w > best.h / h, a = across ? best.w / 2 : best.w, b = across ? best.h : best.h / 2;
      best.kids = [0, 1].map(k => ({ x: best.x + (across ? k * a : 0), y: best.y + (across ? 0 : k * b), w: a, h: b, l: best.l, up: best, kids: null, used: false }));
      best = best.kids[0];
    }
    best.used = true; this.usedPx += w * h; return best;
  }
  free(n) {
    n.used = false; this.usedPx -= n.w * n.h;
    for (let p = n.up; p && !p.kids[0].used && !p.kids[1].used && !p.kids[0].kids && !p.kids[1].kids; p = p.up) p.kids = null;
  }
}

/** Halve an RGBA image. Dark print on a lit face is averaged as is, which keeps letters heavy; light text on a dark screen is
 *  averaged by energy, which keeps it bright. Both stay readable several mip levels longer than a neutral filter would. */
function halve(src, w, h, dst, bright) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  for (let y = 0, o = 0; y < H; y++) {
    let i = (h > 1 ? y * 2 : 0) * w * 4;
    for (let x = 0; x < W; x++, o += 4, i += w > 1 ? 8 : 4) {
      const a = i, b = i + dx, c = i + dy, d = i + dx + dy;
      if (bright) for (let k = 0; k < 3; k++) dst[o + k] = Math.sqrt((src[a + k] * src[a + k] + src[b + k] * src[b + k] + src[c + k] * src[c + k] + src[d + k] * src[d + k]) * .25);
      else for (let k = 0; k < 3; k++) dst[o + k] = (src[a + k] + src[b + k] + src[c + k] + src[d + k] + 2) >> 2;
      dst[o + 3] = (src[a + 3] + src[b + 3] + src[c + 3] + src[d + 3] + 2) >> 2;
    }
  }
}

class Atlas {
  constructor(renderer, layers, anisotropy) {
    this.renderer = renderer; this.layers = layers; this.slots = new Slots(layers); this.scratch = [];
    const t = this.texture = new THREE.DataArrayTexture(null, SIZE, SIZE, layers);
    t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = Math.min(anisotropy, renderer.capabilities.getMaxAnisotropy()); t.name = 'signs';
    // Ask three for storage with room for our own mip levels, but no upload: every texel arrives through write().
    t.mipmaps = Array.from({ length: LEVELS }, () => ({})); t.source.dataReady = false; t.needsUpdate = true;
    this.canvas = document.createElement('canvas'); this.canvas.width = WIDE; this.canvas.height = TALL;
    this.g = this.canvas.getContext('2d', { willReadFrequently: true });       // kept on the CPU: reading back a GPU canvas would stall the frame
    renderer.initTexture(t);
  }
  /** Copy the top left corner of a canvas context into a slot, with mips. The artwork may be `over` (1 or 2) times too large. Pauses where a frame might end. */
  *write(node, g, bright, over = 1) {
    let w = node.w * over, h = node.h * over, px = g.getImageData(0, 0, w, h).data, step = 0; yield;
    const half = () => { const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), need = nw * nh * 4; if (!this.scratch[step] || this.scratch[step].length < need) this.scratch[step] = new Uint8ClampedArray(need); halve(px, w, h, this.scratch[step], bright); px = this.scratch[step++]; w = nw; h = nh; };
    if (over > 1) { half(); yield; }
    for (let l = 0; l < LEVELS; l++) { this.#upload(node, l, w, h, px); if (l === LEVELS - 1) break; if (l < 2) yield; half(); }
  }
  #upload(node, l, w, h, px) {
    const { renderer } = this, gl = renderer.getContext(), T = gl.TEXTURE_2D_ARRAY;
    renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(T, renderer.properties.get(this.texture).__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage3D(T, l, node.x >> l, node.y >> l, node.l, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(px.buffer, px.byteOffset, w * h * 4)); renderer.state.unbindTexture();
  }
  dispose() { this.texture.dispose(); this.canvas.width = this.canvas.height = 0; }
}

/* ============================================================= material ================================================== */

// Kinds of face, as the shader knows them.
const KIND = { box: 0, screen: 1, exit: 2, advert: 3, panel: 4, print: 5 };

const VERT = /* glsl */`
attribute vec4 aRect;                 // slot in the atlas: u0 v0 u1 v1, v runs down the artwork
attribute vec4 aInfo;                 // layer (negative while unpainted), kind, seed, level of the ceiling tubes it mirrors
attribute vec2 aSize;                 // face in metres
attribute vec4 aGlow;                 // x: radiance of white artwork, lit from behind; yzw: light falling on the front, as radiance of white paper
varying vec3 vPos, vNrm, vEye, vWorld, vFace; varying vec2 vUv; flat varying vec2 vSize; flat varying vec4 vRect, vInfo, vGlow;
void main() {
  vPos = position; vNrm = normal; vUv = uv; vRect = aRect; vInfo = aInfo; vSize = aSize; vGlow = aGlow; vWorld = (modelMatrix * vec4(position, 1.)).xyz; vFace = mat3(modelMatrix) * normal;
  vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;      // reflections are worked out in the cell's own frame
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;

const FRAG = /* glsl */`
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray uAtlas; uniform sampler2D uGrain;
uniform float uTime, uPower, uSharp, uBias, uFlicker;
uniform vec4 uCeil;                   // ceiling tubes seen in reflection: height, |z|, half width, radiance
varying vec3 vPos, vNrm, vEye, vWorld, vFace; varying vec2 vUv; flat varying vec2 vSize; flat varying vec4 vRect, vInfo, vGlow;
${LIGHTING_GLSL}

uint mixBits(uint h) { h ^= h >> 16; h *= 0x7feb352du; h ^= h >> 15; h *= 0x846ca68bu; return h ^ (h >> 16); }
float rnd(float seed, int n) { return float(mixBits(uint(seed + .5) * 747796405u + uint(n) * 2891336453u) >> 8) / 16777216.; }
float vnoise(float x, int n) { float i = floor(x), f = x - i; return mix(rnd(i, n), rnd(i + 1., n), f * f * (3. - 2. * f)); }

// Artwork. Clamped by the filter footprint so a neighbour in the atlas never bleeds in. Magnified print is resharpened: the canvas
// left a one-texel ramp on every edge, so stretching the contrast between the local extremes puts the edge back.
vec4 art(vec2 uv, vec2 rectA, vec2 rectB, float layer, bool print) {
  vec2 dx = dFdx(uv), dy = dFdy(uv), texel = vec2(1. / ${SIZE}.), half_ = .5 * (rectB - rectA);
  vec2 inset = min(.5 * (abs(dx) + abs(dy)) + .5 * texel, half_ * .98); uv = clamp(uv, rectA + inset, rectB - inset);
  float k = exp2(uBias); vec4 c = textureGrad(uAtlas, vec3(uv, layer), dx * k, dy * k);
  float per = max(length(dx), length(dy)) * ${SIZE}.;                               // texels per pixel
  if (print && per < .8 && uSharp > 0.) {
    vec4 lo = c, hi = c; float l = dot(c.rgb, vec3(.3, .59, .11)), ll = l, lh = l;
    for (int i = 0; i < 4; i++) {
      vec2 o = (i < 2 ? vec2(i == 0 ? 1. : -1., 0.) : vec2(0., i == 2 ? 1. : -1.)) * texel * 1.15; vec4 s = textureLod(uAtlas, vec3(clamp(uv + o, rectA + .5 * texel, rectB - .5 * texel), layer), 0.);
      float m = dot(s.rgb, vec3(.3, .59, .11)); if (m < ll) { ll = m; lo = s; } if (m > lh) { lh = m; hi = s; }
    }
    float a = sqrt(ll), b = sqrt(lh); if (b - a > .06) { float t = (sqrt(l) - a) / (b - a), g = 1. + uSharp * (min(.8 / per, 4.) - 1.); c = mix(c, mix(lo, hi, clamp((t - .5) * g + .5, 0., 1.)), smoothstep(.06, .2, b - a)); }
  }
  return c;
}

// Light on the back of a diffuser from rows of butt-jointed tubes, averaging about 1. Old tubes differ in age and tint, one in
// thirty is dead, and a few are trying to be. d is the depth of the box: small = visible hot spots.
vec3 tubes(vec2 p, vec2 s, float seed, float pitch, float wear) {
  float rows = clamp(floor(s.y / pitch + .5), 1., 4.), gap = s.y / rows, n = clamp(floor(s.x / 1.15 + .5), 1., 6.), len = s.x / n; vec3 sum = vec3(0.);
  float near = .075, far = .30, yn[4], yf[4];
  for (int r = 0; r < 4; r++) { float y = p.y - (float(r) + .5) * gap, m = min(p.y + (float(r) + .5) * gap, 2. * s.y - p.y - (float(r) + .5) * gap); // m: image in the white side wall
    yn[r] = near / (y * y + near * near); yf[r] = far / (y * y + far * far) + .7 * far / (m * m + far * far); }
  for (int k = 0; k < 6; k++) {
    if (float(k) >= n) break; float a = float(k) * len + .03 - p.x, b = float(k + 1) * len - .03 - p.x;
    float xn = .5 * (b / sqrt(b * b + near * near) - a / sqrt(a * a + near * near)), xf = .5 * (b / sqrt(b * b + far * far) - a / sqrt(a * a + far * far));
    for (int r = 0; r < 4; r++) {
      if (float(r) >= rows) break; int id = k * 7 + r * 31 + 3; float h = rnd(seed, id), life = .90 + .2 * rnd(seed, id + 1);
      if (h < .034 * wear) life = .03; else if (h < .062 * wear) { float t = uTime + h * 9000., burst = smoothstep(.52, .6, vnoise(t * .31, id)); life *= mix(1., mix(.6, .12 + .88 * step(.42, rnd(floor(t * 13.), id)), uFlicker), burst); }
      vec3 tint = mix(vec3(1.02, 1., .95), vec3(.95, 1.01, 1.03), rnd(seed, id + 2)); if (life > .1 && life < .93) tint *= vec3(1.05, .985, .94);   // tired tubes go pink
      sum += tint * (life * (.36 * xn * yn[r] + .50 * xf * yf[r]));
    }
  }
  return sum * gap / 3.14159;
}

void main() {
  vec2 lo = min(vRect.xy, vRect.zw), hi = max(vRect.xy, vRect.zw), f = (vUv - vRect.xy) / (vRect.zw - vRect.xy), p = f * vSize;     // p: metres from the top left corner
  int kind = int(vInfo.y + .5); float seed = vInfo.z; bool blank = vInfo.x < -.5;
  vec3 n = normalize(vNrm), v = normalize(vEye - vPos); float nv = max(dot(n, v), 1e-3);
  vec4 c = blank ? vec4(kind == ${KIND.box} ? vec3(1., .552, .007) : kind == ${KIND.screen} || kind == ${KIND.panel} ? vec3(.003, .006, .01) : kind == ${KIND.exit} ? vec3(0., .323, .076) : vec3(.6), 1.)
                 : art(vUv, lo, hi, vInfo.x, kind != ${KIND.advert});
  float blink = clamp((1. - c.a) * 2., 0., 1.), late = max(0., .43 - c.a) / .31; c.rgb *= mix(1., step(fract(uTime * .93 - late), .55), blink);

  float edge = min(min(p.x, vSize.x - p.x), min(p.y, vSize.y - p.y)), aa = fwidth(edge); vec2 g = p + vec2(seed * .37, seed * .73);
  vec3 grain = texture2D(uGrain, g * .9).rgb, fine = texture2D(uGrain, g * 5.3).rgb;
  vec3 light = vec3(1.), rad, room = vGlow.yzw + pointDiffuse(vWorld, normalize(vFace), 0.); float gloss = 1., rough = .022, lip = .009, paper = .34;   // paper: how white white is without its lamp

  if (kind == ${KIND.box}) {
    light = tubes(p, vSize, seed, .30, 1.) * (1. - .05 * grain.r);
    light *= mix(.70, 1., smoothstep(lip, .055, edge));                                                  // the return of the box shades the rim
    gloss = .6;                                                                                          // satin face: overhead signs are made not to glare
    float floor_ = vSize.y - p.y; light *= 1. - .42 * exp(-max(0., floor_ - lip) / .016) * (.45 + .8 * fine.g);   // years of dust along the bottom, inside
    light *= 1. - .75 * smoothstep(.80, .86, fine.b) * smoothstep(.075, .012, floor_);                    // and the flies that got in
    rad = (c.rgb + .0032 * vec3(1., .75, .35)) * light;                                                  // black vinyl is not quite opaque
  } else if (kind == ${KIND.advert}) {
    bool up = vSize.y > vSize.x * 1.1; light = up ? tubes(p.yx, vSize.yx, seed, .30, .55) : tubes(p, vSize, seed, .30, .55); light = mix(vec3(dot(light, vec3(.333))), light, .5);
    light = mix(vec3(1.), light, .40) * mix(.80, 1., smoothstep(0., .07, edge)); rad = c.rgb * light + .004; paper = .46; gloss = 1.; rough = .012 + .05 * grain.g * grain.g; lip = .012;
  } else if (kind == ${KIND.screen}) {
    float tilt = 1. - nv; float bleed = exp(-edge / .05) * (.5 + grain.r);                                // backlight leaking round the rim
    rad = c.rgb * mix(1., .55, tilt * tilt) + vec3(.0040, .0055, .0085) * (1. + 1.6 * bleed + 5. * tilt * tilt * tilt); paper = 0.; gloss = .5; rough = .10; lip = 0.;
  } else if (kind == ${KIND.exit}) {
    light = vec3(mix(1.16, .84, smoothstep(0., 1., f.y)) * mix(.78, 1., smoothstep(0., .03, edge))); rad = (c.rgb + .006) * light * (1. - .06 * grain.r); lip = .004;
  } else { light = vec3(mix(1.05, .93, f.y) * mix(.86, 1., smoothstep(0., .03, edge))); rad = c.rgb * light * (1. - .05 * grain.r); paper = kind == ${KIND.print} ? .92 * light.x * (1. - .05 * grain.r) : 0.; lip = .004; }

  float frame = lip > 0. ? 1. - smoothstep(lip - aa, lip + aa * .5, edge) : 0.;                            // anodised retainer that holds the face
  rad = (rad * vGlow.x * uPower + c.rgb * paper * room) * (1. - frame);

  // What else the room adds: a little diffuse from dust, and the ceiling tubes mirrored in the surface.
  float dust = kind == ${KIND.screen} ? .004 : .010 + .010 * fine.g; rad += room * (dust + .035 * frame);
  vec3 r = reflect(-v, n); float fres = (.04 + .96 * pow(1. - nv, 5.)) * mix(1., .35, frame), smear = 1. - .30 * smoothstep(.40, .75, grain.r) * fine.g;
  if (r.y > .01) {
    float t = (uCeil.x - vPos.y) / r.y; vec3 q = vPos + r * t; float w = uCeil.z + rough * t * 1.4, d = abs(abs(q.z) - uCeil.y);
    float line = uCeil.z / w * exp(-d * d / (w * w)) * smoothstep(48., 14., t) * step(0., t);             // blurrier the further the tube
    float joint = 1. - .75 * smoothstep(.07 + rough * t, .0, abs(fract(q.x / 1.5) - .5) * 1.5);
    rad += vec3(.9, 1., .93) * uCeil.w * vInfo.w * fres * line * joint * smear * gloss;
  }
  rad += room * fres * gloss * .40;
  gl_FragColor = vec4(min(rad, 60.), length(vEye - vPos));                                             // alpha: distance, which the floor mirror uses to widen its blur
}`;

/* ============================================================= anchors → artwork ========================================== */

// type → look: shader kind, radiance of white (print: of white paper under ordinary tubes), finest print worth having (px per metre), light text on dark?
// lap: metres by which the face is larger than its anchor all round, to cover a picture that is part of the model. px: the finest print in
// pixels, where the powers of two next to w x h times ppm would not do.
const TYPE = {
  way: { kind: KIND.box, glow: 1.5, ppm: 360 }, gate: { kind: KIND.box, glow: 1.5, ppm: 400 }, exit: { kind: KIND.exit, glow: 1.9, ppm: 500, bright: true }, notice: { kind: KIND.print, glow: .8, ppm: 900 },
  fids: { kind: KIND.screen, glow: 1.25, ppm: 800, bright: true }, carousel: { kind: KIND.screen, glow: 1.3, ppm: 500, bright: true }, lane: { kind: KIND.panel, glow: 1.35, ppm: 560, bright: true },
  ad_v: { kind: KIND.advert, glow: 1.55, ppm: 0 }, ad_h: { kind: KIND.advert, glow: 1.55, ppm: 0 }, kiosk: { kind: KIND.screen, glow: 1.05, ppm: 1550, bright: true, lap: .010 }, plan: { kind: KIND.panel, glow: 1.1, ppm: 816, px: [1024, 1024], bright: true, lap: .008 },
  exchange: { kind: KIND.screen, glow: 1.1, ppm: 2100, px: [1024, 1024], bright: true }, exchange_sign: { kind: KIND.panel, glow: 1.7, ppm: 1160, px: [1024, 256], bright: true }, exchange_plate: { kind: KIND.print, glow: .8, ppm: 2700, px: [512, 128] },
};
/** Painters that are not in signart.js; several of them paint one after the other, with a frame in between if need be. */
const PAINTERS = { kiosk: [kiosk], plan: board, exchange: [exchange] };
const HALL = [.40, .44, .41];  // light on an upright face under ordinary tubes, for when nobody can tell us more
const NEAR = 22;               // cells whose middle is closer than this follow every flicker of the room
const COARSEST = 3;            // artwork comes in full size and in 1/2, 1/4 and 1/8 of it
const SPARE = 1.5;             // texels printed per pixel of the reader's screen
const pot = v => 2 ** Math.round(Math.log2(v));
const side = (v, most) => Math.max(64, Math.min(most, pot(v)));

const FLIP = { left: 'right', right: 'left', ahead: 'back', back: 'ahead', 'ahead-left': 'back-right', 'ahead-right': 'back-left', 'back-left': 'ahead-right', 'back-right': 'ahead-left' };
const EIGHT = ['ahead', 'ahead-right', 'right', 'back-right', 'back', 'back-left', 'left', 'ahead-left'];
/** Direction as the reader of a face with yaw r sees it. `to` is a cell-local [dx, dz]; `dir` is relative to the front face. */
function facing(e, yaw, rear) {
  if (e.to) {
    const nx = Math.sin(yaw), nz = Math.cos(yaw), s = rear ? -1 : 1, [x, z] = e.to;       // the reader looks along -n; right of them is (nz, -nx)
    return EIGHT[((Math.round(Math.atan2(s * (x * nz - z * nx), -s * (x * nx + z * nz)) / (Math.PI / 4)) % 8) + 8) % 8];
  }
  return rear ? FLIP[e.dir] || e.dir : e.dir || 'ahead';
}

/** What an anchor should show, as plain data (null: nothing). */
export function describe(a, k, nth, ctx, rear, all) {
  const W = Math.round(a.w * 1000), H = Math.round(a.h * 1000), n = a.n ?? nth, tag = lore.assetTag(ctx, k), seed = hash(ctx.seed || 1, ctx.i | 0, ctx.row | 0, k) & 0xffff, yaw = a.r || 0, turned = ctx.rot || 0;
  switch (a.t) {
    case 'way': {
      const hx = (rear ? 1 : -1) * Math.sin(yaw + turned), hz = (rear ? 1 : -1) * Math.cos(yaw + turned), along = Math.abs(hx) > .7;       // which way in the world its reader walks: piers and gate numbers run along x
      const room = Math.max(1, Math.round(W / H / 3.8) - (ctx.home && W / H < 8.5 ? 1 : 0));                                   // how many items fit without shrinking
      const items = (a.ways || ctx.ways || lore.trueWays(lore.waysFor(ctx, n, along ? Math.sign(hx) : 0, Math.sign(-hz)), ctx, n, room)).map((w, j) => ({ icon: w.icon, label: w.label, sub: w.sub ?? (a.ways ? '' : lore.waySub(w.icon, ctx, j)), dir: w.own ? w.dir : facing(w, yaw, rear) }));
      const home = ctx.home ? { dir: facing(ctx.home, yaw, rear), dist: Math.round(ctx.home.dist) } : null;
      return { type: 'way', W, H, items, home, tag, ghost: seed % 5 === 0 ? 'Gates 1\u201319' : '', seed };
    }
    case 'gate': return { type: 'gate', W, H, label: a.text !== undefined ? { text: a.text, sub: a.sub || '', art: a.art } : pick(lore.gateLabel(ctx, n), ['text', 'sub', 'art']), tag, seed: seed & 7 };
    case 'exit': return { type: 'exit', W, H, pose: lore.exitPose(ctx, n), dir: facing(a.dir || a.to ? a : { dir: seed & 1 ? 'right' : 'left' }, yaw, rear), word: !!a.word };
    case 'notice': return { type: 'notice', W, H, ...(a.notice || lore.noticeFor(ctx, n)), tag, ...(a.notice?.look === 'map' && { ppm: 1400, tag: undefined }) };
    case 'lane': return { type: 'lane', W, H, ...lore.laneText(ctx, a.n ?? nth + 1) };
    case 'carousel': return { type: 'belt', W, H, ...lore.beltText(ctx, a.n ?? nth + 1) };
    case 'fids': {                                         // a wide strip hangs over a gate desk and speaks of that gate only
      const s = screen(lore.screenFor(ctx, n), ctx, n); if (W <= H * 2.4) return { type: 'screen', W, H, ...s };
      const named = all.find(g => g.t === 'gate' && g.text !== undefined && (g.n ?? 0) === n), flight = a.flight || named?.text === '\u221e' && lore.LAST_FLIGHT, desk = { desk: named ? pick(named, ['text', 'art']) : pick(lore.gateLabel(ctx, n), ['text', 'art']), ppm: 440 };
      return flight ? { type: 'screen', W, H, mode: 'board', still: true, flights: [{ ...s.flights[0], ...flight }], ...desk } : { type: 'screen', W, H, ...s, flights: s.flights.slice(0, 1), ...desk };
    }
    case 'kiosk': { const s = ctx.told?.get(a.t + n) || idle(ctx, n); return { type: 'kiosk', W, H, ...s, to: undefined, dir: s.to && facing(s, yaw, rear) }; }
    case 'plan': return { type: 'plan', W, H, ...ctx.told?.get(a.t + n) };
    case 'exchange': return { type: 'exchange', W, H, ...(ctx.told?.get(a.t + n) || { page: 'idle' }) };
    case 'exchange_sign': case 'exchange_plate': return { type: 'exchange', W, H, page: a.t.slice(9) };
    default: return null;
  }
}
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const screen = (s, ctx, n) => (s.mode === 'board' ? s : { ...s, flights: lore.flightsFor(ctx, n, 10) });     // blank screens keep what is burnt in

/* ============================================================= system ==================================================== */

export class SignSystem {
  /**
   * @param {{renderer: THREE.WebGLRenderer, getAsset:(path:string)=>Promise<ArrayBuffer>, layers?:number, anisotropy?:number, ambientAt?:Function, shared?:object}} o
   * layers: 2048 x 2048 RGBA layers of artwork, 21 MB each with mips. Three hold the adverts and 35 live cells
   *   with a good part to spare, on a 4K screen too; two are enough when posters may be half as sharp (they are, below three).
   * ambientAt: (x, y, z, out) => world.ambientAt(x, y, z, out), 18 floats in world axes. Notices are print and show what light falls
   *   on them, and so do boxes whose tubes have died; without it everything is taken to hang under ordinary tubes. May also be set later.
   * shared: the engine's shared uniforms; when given, crystals and the portal light the signs through uPt and uPtCol.
   */
  constructor({ renderer, getAsset, layers = 3, anisotropy = 8, ambientAt = null, shared = null }) {
    this.ambientAt = ambientAt; this.cube = new Float32Array(18); this.renderer = renderer; this.getAsset = getAsset; this.atlas = new Atlas(renderer, layers, anisotropy);
    this.grain = grainTexture(); this.time = 0; this.sets = new Map(); this.order = []; this.turn = 0; this.art = new Map(); this.queue = []; this.running = null; this.painted = 0; this.paintMs = 0; this.fontsReady = false;
    this.material = new THREE.ShaderMaterial({
      name: 'signs', vertexShader: VERT, fragmentShader: FRAG, toneMapped: false, fog: false,
      uniforms: {
        uAtlas: { value: this.atlas.texture }, uGrain: { value: this.grain }, uTime: { value: 0 }, uPower: { value: 1 }, uFlicker: { value: 1 }, uSharp: { value: 1 }, uBias: { value: -.5 },
        uCeil: { value: new THREE.Vector4(5.0, 2.2, .05, 13) },
        ...(shared?.uBeam ? { uBeam: shared.uBeam, uBeamDir: shared.uBeamDir, uBeamCol: shared.uBeamCol } : {}),
        uPt: shared?.uPt || { value: Array.from({ length: NUM_POINT_LIGHTS }, () => new THREE.Vector4()) }, uPtCol: shared?.uPtCol || { value: Array.from({ length: NUM_POINT_LIGHTS }, () => new THREE.Vector3()) },
      },
    });
    this.uniforms = this.material.uniforms; this.eye = new THREE.Vector3(); this.focal = 0;       // where the reader stands, and how many pixels a metre covers one metre away (0: nobody has looked yet)
    this.onSeen = (r, scene, camera) => {                  // three calls this for each of our meshes it draws, so nobody has to tell us where the camera is
      if (!camera.isPerspectiveCamera || !camera.layers.isEnabled(LAYER.WORLD)) return; const e = camera.matrixWorld.elements; this.eye.set(e[12], e[13], e[14]); this.focal = camera.projectionMatrix.elements[5] * r.domElement.height * .5;
    };
    this.onRestored = () => this.#repaintAll(); renderer.domElement.addEventListener('webglcontextrestored', this.onRestored);
    this.ready = this.#fonts();
  }
  async #fonts() {
    if (typeof document !== 'undefined' && ![...document.fonts].some(f => f.family.replace(/["']/g, '') === 'Inter')) await loadFonts(this.getAsset);
    this.fontsReady = true;
  }
  /** Paint the adverts and keep them, two to five seconds' worth of small steps. Call it behind the loading screen, before the first cell arrives. */
  async prepare(onProgress = () => {}) {
    await this.ready;
    for (const [k, ad] of ADVERTS.entries()) { const spec = this._poster(ad), art = this.#artFor(spec); if (art && !art.kept && art.node.w === spec.pw) { art.kept = true; art.refs++; } await this.#drain(12); onProgress((k + 1) / ADVERTS.length); }
  }
  async #drain(slice) { while (this.queue.length || this.running) { this.#paint(slice); await new Promise(ok => setTimeout(ok, 0)); } }
  /** The spec of an advert. With little memory to spare posters are printed at half size. */
  _poster(ad) { const k = this.atlas.layers > 2 ? 1 : .5; return { type: 'advert', as: ad.wide ? 'ad_h' : 'ad_v', id: ad.id, pw: (ad.wide ? 1024 : 512) * k, ph: (ad.wide ? 512 : 1024) * k, aspect: ad.wide ? 2 : 2 / 3 }; }

  /* ---------------------------------------------------------- artwork cache ------------------------------------------------ */

  /** Shared artwork for a spec, `level` halvings below its finest print. Finds it a slot and queues the painting the first time it is asked for. */
  #artFor(spec, level = 0, first = false) {
    const ad = spec.type === 'advert'; let key = ad ? `ad:${spec.id}` : level + JSON.stringify(spec), art = this.art.get(key), small = false;
    if (art) { art.used = this.time; return art; }
    const t = TYPE[spec.as], ppm = spec.ppm || t.ppm; let w = ad ? spec.pw : side((t.px?.[0] || side(spec.W / 1000 * ppm, WIDE)) >> level, WIDE), h = ad ? spec.ph : side((t.px?.[1] || side(spec.H / 1000 * ppm, TALL)) >> level, TALL), node;
    while (!(node = this.atlas.slots.alloc(w, h)) && this.#evict());
    if (!node) {                                           // full house: say it smaller rather than not at all. Whoever shows it keeps asking for the real thing.
      small = true; key = '~' + key; art = this.art.get(key); if (art) { art.used = this.time; return art; }
      while (!node && (w > 64 || h > 64)) { w = Math.max(64, w / 2); h = Math.max(64, h / 2); node = this.atlas.slots.alloc(w, h); }
      if (!node) return null;
    }
    art = { key, small, spec, node, over: !ad && level && w * 2 <= WIDE && h * 2 <= TALL ? 2 : 1, bright: !!t.bright, refs: 0, done: false, faces: new Set(), used: this.time }; this.art.set(key, art);
    if (first) this.queue.unshift(art); else this.queue.push(art);
    return art;
  }
  /** Forget the least recently used artwork nobody is showing. */
  #evict() {
    let old = null; for (const a of this.art.values()) if (!a.refs && (!old || a.used < old.used)) old = a;
    if (!old) return false; this.#drop(old); return true;
  }
  #drop(art) { this.art.delete(art.key); this.atlas.slots.free(art.node); const q = this.queue.indexOf(art); if (q >= 0) this.queue.splice(q, 1); if (this.running?.art === art) this.running = null; }

  #paint(budgetMs) {
    if (!this.fontsReady) return;
    const t0 = performance.now(); let spent = 0;
    while ((this.queue.length || this.running) && spent < budgetMs) {
      if (!this.running) { const art = this.queue.shift(); this.running = { art, steps: this.#print(art) }; }
      const { art, steps } = this.running; if (steps.next().done) this.#finish(art);
      spent = performance.now() - t0;
    }
    this.paintMs += spent;
  }
  /** One artwork from first stroke to last mip, in pieces of a few milliseconds. Small prints are painted twice as large and halved, so that a sign keeps its weight when it changes size. */
  *#print(art) {
    const { spec, node, over } = art, { atlas } = this;
    if (spec.type === 'advert') yield* atlas.write(node, yield* advertSteps(spec, node.w, node.h), false);
    else { for (const [k, p] of (PAINTERS[spec.type] || [undefined]).entries()) { paintSign(atlas.g, spec, node.w * over, node.h * over, p, k > 0); yield; } yield* atlas.write(node, atlas.g, art.bright, over); }
  }
  #finish(art) { this.running = null; art.done = true; this.painted++; for (const f of art.faces) f.set.show(f, art); }
  #repaintAll() { this.running = null; this.renderer.initTexture(this.atlas.texture); for (const a of [...this.art.values()]) if (a.refs) a.done = false; else this.#drop(a); this.queue = [...this.art.values()]; }

  /* ---------------------------------------------------------- public --------------------------------------------------------- */

  /**
   * Signs of one cell. Cheap: painting happens later, in tick(). Until then a face is an unprinted lit panel. Give the mesh its place
   * in the world before the next tick(): what a sign says depends on which way its reader walks.
   *
   * ctx: i, row, lap, seed, stage     where the cell is (i along the pier, row: which pier, lap: how often round) and how many crystals have
   *                                   been found; the text follows from these, and gets stranger with the distance from the hub
   *      home: { dir | to, dist }     the way back to the Machine and how many metres; null: nobody needs to know yet
   *      ways: [{ icon, label, ... }] overhead signs say this instead of what they would make up
   *      tubes: 0                     for rooms without the two lines of tubes at z = +-2.2 under a 5 m ceiling, which faces otherwise mirror
   *      rot, detail                  yaw of the cell, if not that of the mesh; finer (> 1) or coarser printing
   * @returns {SignSet} { geometry, mesh, update(ctx), setPower(sign, room), ready }
   */
  acquire(key, anchors, ctx) {
    if (this.sets.has(key)) this.release(key);
    const set = new SignSet(this, key, anchors, ctx); this.sets.set(key, set); this.order.push(set); return set;
  }
  release(key) { const s = this.sets.get(key); if (s) { this.sets.delete(key); this.order.splice(this.order.indexOf(s), 1); s.dispose(); } }
  /** Call once per frame. Advances flicker and cursors, looks after a few cells in turn, and paints for about budgetMs: the last step may run over, by a millisecond or two as a rule. */
  tick(time, budgetMs = 2) {
    this.time = time; this.uniforms.uTime.value = time % 3600; const { order } = this;
    for (const s of order) if (s.fresh) s.refine();
    for (let k = Math.min(3, order.length); k > 0; k--) order[this.turn = (this.turn + 1) % order.length].refine();
    if (this.ambientAt) for (const s of order) if (s.near) s.relight();                                                      // a notice flickers with the wall it hangs on
    if (this.queue.length || this.running) this.#paint(budgetMs);
  }
  /** Print everything as finely as the last camera position asks for, now. For loading screens and tests. */
  flush() { for (const s of this.order) s.refine(); while (this.fontsReady && (this.queue.length || this.running)) this.#paint(1e9); }
  /** For players who asked for less flashing: failing tubes sink and recover slowly instead of stuttering. */
  set calm(on) { this.uniforms.uFlicker.value = on ? 0 : 1; }
  get calm() { return this.uniforms.uFlicker.value < .5; }
  get pending() { return this.queue.length + (this.running ? 1 : 0); }
  stats() {
    const cap = this.atlas.layers * SIZE * SIZE; let idle = 0, busy = 0; for (const a of this.art.values()) if (a.refs) busy += a.node.w * a.node.h; else idle++;
    return { sets: this.sets.size, artworks: this.art.size, idle, pending: this.pending, used: +(this.atlas.slots.usedPx / cap).toFixed(3), needed: +(busy / cap).toFixed(3), painted: this.painted, msPerPaint: +(this.paintMs / Math.max(1, this.painted)).toFixed(2), megabytes: Math.round(cap * 4 * 1.333 / 1048576) };
  }
  dispose() {
    for (const k of [...this.sets.keys()]) this.release(k);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onRestored); this.atlas.dispose(); this.grain.dispose(); this.material.dispose(); this.art.clear(); this.queue.length = 0; this.running = null;
  }

  // Used by SignSet.
  /** Give a face what it should show, now or as soon as it is painted. False: no room for it at the moment, or only for a smaller print: ask again. */
  _want(face, first) {
    const art = this.#artFor(face.spec, face.level, first); if (!art) return false; const good = !art.small;
    if (face.next === art || (face.art === art && !face.next)) return good;
    if (face.next) this._leave(face, face.next);
    if (face.art === art) { face.next = null; return good; }
    art.refs++; art.faces.add(face); face.next = art; if (art.done) face.set.show(face, art); return good;
  }
  _leave(face, art) { art.faces.delete(face); art.refs--; art.used = this.time; if (!art.refs && !art.done) this.#drop(art); }       // nobody is waiting for it any more
}

/** The signs of one cell: a geometry whose faces change artwork in place. */
class SignSet {
  constructor(system, key, anchors, ctx) {
    this.system = system; this.key = key; this.anchors = anchors; this.ctx = { ...ctx }; this.detail = ctx.detail ?? 1; this.sign = 1; this.room = 1; this.nextChange = 0; this.fresh = true; this.near = false; this.faces = [];
    const seen = {};                                      // anchors without an n are numbered per type, in the order given
    anchors.forEach((a, k) => {
      if (!TYPE[a.t]) return; const nth = seen[a.t] = (seen[a.t] ?? -1) + 1;
      for (const rear of a.two ? [false, true] : [false]) this.faces.push({ set: this, a, k, nth, rear, art: null, next: null, spec: null, level: -1, due: true, O: null, N: null, light: [0, 0, 0], lit: -1 });
    });
    this.#build(); this.geometry.computeBoundingSphere(); this.geometry.computeBoundingBox();
    const mesh = this.mesh = new THREE.Mesh(this.geometry, system.material); mesh.name = `signs:${key}`; mesh.visible = this.faces.length > 0; mesh.layers.enable(LAYER.MIRROR);       // also seen in the polished floor
    mesh.onBeforeRender = system.onSeen;
  }
  get ready() { return this.faces.every(f => !f.next && f.art); }

  #build() {
    const n = this.faces.length, mk = c => new Float32Array(n * 4 * c), pos = mk(3), nrm = mk(3), size = mk(2), info = mk(4), idx = new Uint16Array(n * 6);
    this.faces.forEach((f, j) => {
      const { a } = f, lap = 2 * (TYPE[a.t].lap || 0), w = a.w + lap, h = a.h + lap, y = (a.r || 0) + (f.rear ? Math.PI : 0), t = a.tilt || 0, off = f.rear ? (a.d ?? .16) : 0, sy = Math.sin(y), cy = Math.cos(y), st = Math.sin(t), ct = Math.cos(t);
      const N = [sy * ct, -st, cy * ct], U = [sy * st, ct, cy * st], R = [cy, 0, -sy];
      const O = [a.p[0] + N[0] * (off + .0015), a.p[1] + N[1] * (off + .0015), a.p[2] + N[2] * (off + .0015)];           // a hair proud of the housing
      f.O = O; f.N = N;
      for (let v = 0; v < 4; v++) {
        const s = (v & 1 ? .5 : -.5) * w, q = (v & 2 ? -.5 : .5) * h, o = (j * 4 + v) * 3;
        for (let c = 0; c < 3; c++) { pos[o + c] = O[c] + R[c] * s + U[c] * q; nrm[o + c] = N[c]; }
        size.set([w, h], (j * 4 + v) * 2); info.set([-1, TYPE[a.t].kind, 1 + (hash(this.ctx.seed || 1, this.ctx.i | 0, this.ctx.row | 0, f.k, f.rear ? 1 : 0) & 0xfff), 1], (j * 4 + v) * 4);
      }
      idx.set([0, 2, 1, 1, 2, 3].map(v => j * 4 + v), j * 6);
    });
    const g = this.geometry = new THREE.BufferGeometry(), add = (name, arr, c, live) => { const b = new THREE.BufferAttribute(arr, c); if (live) b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, b); return b; };
    add('position', pos, 3); add('normal', nrm, 3); this.uv = add('uv', mk(2), 2, true); add('aSize', size, 2); this.info = add('aInfo', info, 4, true); this.rect = add('aRect', mk(4), 4, true); this.glow = add('aGlow', mk(4), 4, true);
    g.setIndex(new THREE.BufferAttribute(idx, 1)); this.faces.forEach((f, j) => { f.j = j; this.#uv(f, 0, 0, 1, 1); }); this.#glow();
  }
  #uv(f, x0, y0, x1, y1) { const o = f.j * 4; for (let v = 0; v < 4; v++) { this.uv.setXY(o + v, v & 1 ? x1 : x0, v & 2 ? y1 : y0); this.rect.setXYZW(o + v, x0, y0, x1, y1); } this.uv.needsUpdate = this.rect.needsUpdate = true; }
  /** Write what every face emits, the light that falls on it and the level of the tubes it mirrors. */
  #glow() {
    const { ambientAt } = this.system, tubes = this.room * (this.ctx.tubes ?? 1);
    for (const f of this.faces) {
      const T = TYPE[f.a.t], print = T.kind === KIND.print, l = f.light, x = print ? 0 : T.glow * (f.a.glow ?? 1) * this.sign;
      if (!ambientAt) for (let k = 0; k < 3; k++) l[k] = print ? T.glow * (f.a.glow ?? 1) * (.06 + .94 * this.room) : HALL[k] * this.room;
      for (let v = 0; v < 4; v++) { this.glow.setXYZW(f.j * 4 + v, x, l[0], l[1], l[2]); this.info.setW(f.j * 4 + v, tubes); } f.lit = l[1];
    }
    this.glow.needsUpdate = this.info.needsUpdate = true;
  }
  /** Light falling on the faces, from the baked field and the present state of the lamps. */
  relight() {
    const { ambientAt, cube } = this.system, e = this.mesh.matrixWorld.elements; let changed = false;
    for (const f of this.faces) {
      if (TYPE[f.a.t].kind === KIND.screen) continue; const { O, N, light: l } = f, x = O[0] + N[0] * .25, z = O[2] + N[2] * .25, nx = e[0] * N[0] + e[8] * N[2], nz = e[2] * N[0] + e[10] * N[2], ny = N[1];      // a hand's breadth or two in front; cells only turn about y
      ambientAt(e[0] * x + e[8] * z + e[12], O[1] + N[1] * .25 + e[13], e[2] * x + e[10] * z + e[14], cube); const a = nx > 0 ? 0 : 3, b = ny > 0 ? 6 : 9, c = nz > 0 ? 12 : 15;
      for (let k = 0; k < 3; k++) l[k] = nx * nx * cube[a + k] + ny * ny * cube[b + k] + nz * nz * cube[c + k];
      if (Math.abs(l[1] - f.lit) > .02 * (l[1] + f.lit) + .0005) changed = true;                                        // against what is on show, or a slow change would never arrive
    }
    if (changed) this.#glow();
  }

  /** Called by the system when artwork for a face has been painted. */
  show(f, art) {
    if (f.next !== art && f.art !== art) return;
    const { x, y, w, h, l } = art.node; let u0 = x, v0 = y, u1 = x + w, v1 = y + h;
    if (art.spec.type === 'advert') {                    // posters are cropped to the frame they were given, never stretched
      const want = f.a.w / f.a.h, k = want / art.spec.aspect; if (k < 1) { const cut = w * (1 - k) / 2; u0 += cut; u1 -= cut; } else { const cut = h * (1 - 1 / k) / 2; v0 += cut; v1 -= cut; }
    }
    this.#uv(f, u0 / SIZE, v0 / SIZE, u1 / SIZE, v1 / SIZE); for (let v = 0; v < 4; v++) this.info.setX(f.j * 4 + v, l); this.info.needsUpdate = true;
    if (f.next === art) { if (f.art) this.system._leave(f, f.art); f.art = art; f.next = null; }
  }

  /** Work out what the faces say. New faces are printed by the next refine(), hanging ones right away; first: before anything else. */
  #specify(only, first) {
    for (const f of this.faces) {
      if (only && !only(f)) continue; const { a } = f, wide = a.t === 'ad_h', ad = wide || a.t === 'ad_v';
      f.spec = ad ? this.system._poster(advertFor(this.ctx, a.n ?? f.nth, wide, a.id)) : { as: a.t, ...describe(a, f.k, f.nth, this.ctx, f.rear, this.anchors) }; if (a.t === 'fids' && f.rear) f.spec.page = (f.spec.page || 1) + 1;
      if (only) f.due = f.level < 0 || !this.system._want(f, first);
    }
  }
  /** Decide from where the reader stands how finely each face has to be printed, and have it done. Called every few frames. */
  refine() {
    const { eye, focal } = this.system, e = this.mesh.matrixWorld.elements; if (this.fresh) { this.fresh = false; this.ctx.rot ??= Math.atan2(-e[2], e[0]); this.#specify(null); }     // by now the cell stands where it belongs
    const dx = eye.x - e[12], dy = eye.y - e[13], dz = eye.z - e[14];
    const x = e[0] * dx + e[1] * dy + e[2] * dz, y = e[4] * dx + e[5] * dy + e[6] * dz, z = e[8] * dx + e[9] * dy + e[10] * dz;           // the eye in the cell's own frame
    this.near = dx * dx + dz * dz < NEAR * NEAR; if (this.system.ambientAt) this.relight();
    for (const f of this.faces) {
      let level = f.level; const was = level, ppm = f.spec.ppm || TYPE[f.a.t].ppm;
      if (!ppm) level = 0;                                 // posters come in one size
      else if (!focal) level = 2;                          // nobody has looked yet: something modest, the first frame will tell
      else {
        const ax = x - f.O[0], ay = y - f.O[1], az = z - f.O[2], behind = ax * f.N[0] + ay * f.N[1] + az * f.N[2] < 0;
        const ideal = Math.log2(ppm * Math.max(.5, Math.sqrt(ax * ax + ay * ay + az * az)) / (SPARE * focal * this.detail)) + (behind ? 2 : 0);
        if (was < 0 || ideal > was + .85 || ideal < was - .6) level = Math.max(0, Math.min(COARSEST, Math.round(ideal)));                   // reluctant to change, or a sign half way would be printed for ever
      }
      if (level !== was || f.due) { f.level = level; f.due = !this.system._want(f, level < was); }
    }
  }

  /**
   * Tell the cell what has changed. Cheap enough for every frame; pass any of:
   *   home, ways, places   new directions; overhead signs are repainted at the front of the queue
   *   looked       false while no camera can see the cell: only then do departures change, and signs pick up a new `stage`
   */
  update(ctx = {}) {
    const c = this.ctx; let turn = false;
    if ('home' in ctx) { const a = c.home, b = ctx.home; if (!a !== !b || (b && (a.dir !== b.dir || Math.round(a.dist) !== Math.round(b.dist) || a.to?.[0] !== b.to?.[0] || a.to?.[1] !== b.to?.[1]))) { c.home = b ? { ...b } : null; turn = true; } }
    if ('ways' in ctx && ctx.ways !== c.ways) { c.ways = ctx.ways; turn = true; }
    if ('places' in ctx && String(ctx.places?.map(p => p.id + (p.found ? '-' : '+'))) !== String(c.places?.map(p => p.id + (p.found ? '-' : '+')))) { c.places = ctx.places; turn = true; }
    if (turn) this.#specify(f => f.a.t === 'way', true);
    if (ctx.looked !== false) return;
    if (ctx.stage !== undefined && ctx.stage !== c.stage) { c.stage = ctx.stage; this.#specify(f => f.a.t !== 'fids' && !f.a.t.startsWith('ad')); }
    const now = this.system.time; if (now < this.nextChange) return;
    const r = this.rnd || (this.rnd = rng(hash(c.seed || 1, c.i | 0, c.row | 0, 0x9a7))); this.nextChange = now + r.range(5, 13);
    const boards = this.faces.filter(f => f.a.t === 'fids' && f.spec?.mode === 'board' && !f.spec.still); if (!boards.length) return;
    const f = r.pick(boards), flights = f.spec.flights.map(o => ({ ...o })); lore.mutateFlights(flights, r, lore.strangeness(c)); f.spec = { ...f.spec, flights }; if (f.level >= 0) f.due = !this.system._want(f);
  }
  /**
   * The n-th anchor of a type shows this from now on (see the head of this file), painted before anything else that is waiting; the old
   * page stays until the new one is ready, a few frames later. null: back to what it says by itself.
   */
  tell(type, n, state) {
    const told = this.ctx.told ??= new Map(); if (state) told.set(type + n, state); else told.delete(type + n);
    this.#specify(f => f.a.t === type && (f.a.n ?? f.nth) === n, true);
  }
  /** Follow the building: sign scales what the signs emit, room the ceiling light they reflect. 0 = dead, 1 = normal, more in the surge. */
  setPower(sign, room = sign) { if (Math.abs(sign - this.sign) < .004 && Math.abs(room - this.room) < .004) return; this.sign = sign; this.room = room; this.#glow(); }
  dispose() { for (const f of this.faces) { if (f.art) this.system._leave(f, f.art); if (f.next) this.system._leave(f, f.next); f.art = f.next = null; } this.geometry.dispose(); this.faces = []; }
}
