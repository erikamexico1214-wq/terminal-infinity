// The only tree: an old oak that has stood alone all its life. Wood and leaves come from pipeline/field_tree.py, and so does everything
// slow about the light, which may be worked out beforehand because the sun of this field stands still: how much of the sun and of the
// sky reaches every twig through the others. What is left for the picture is the sun on a leaf, the sun through a leaf, and the wind.
//
// Far and near are one tree. The leaves are instances of a bent card that flattens with the distance, and the wood of the far version is
// every second corner of the near one: where the two are exchanged, both look the same.
import * as THREE from 'three';
import { readTpak } from '../core/tpak.js';
import { LAYER } from '../render/pipeline.js';
import { decodeImage, imageTexture } from './library.js';
import { FIELD_GLSL } from './field_light.js';

const TWIG = .58;                                                          // as CELL in pipeline/field_tree.py, metres
const FLAT = [7, 12], SWAP = 19.4;                                         // cards lose their bend between these distances; the crown reaches 7 m out, so at SWAP all of them are flat
const COMMON = /* glsl */`
uniform float uTime, uCalm;
${FIELD_GLSL}
/** Where the wind takes a place of the tree. bend: how thin what carries it is (0 trunk, 1 the last twig). */
vec3 sway(vec3 p, float bend, out vec2 wind) {
  vec2 o = modelMatrix[3].xz; float h = p.y / 12.; wind = gust(o + p.xz, uTime - .5 * h); vec2 whole = gust(o, uTime - .8); float l = length(wind), ph = p.x * .55 + p.z * .43;
  vec3 d = vec3(whole.x, 0., whole.y) * h * h * .10; bend = bend * bend * .55 + bend * .45;
  d.xz += wind * bend * .62 + vec2(sin(uTime * 1.13 + ph), cos(uTime * 1.37 + ph * 1.3)) * bend * l * .13; d.y += (sin(uTime * 1.71 + ph * 1.7) * .16 - .22) * bend * l; return d;
}`;
const LIGHT = /* glsl */`
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise2(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash2(i), hash2(i + vec2(1., 0.)), f.x), mix(hash2(i + vec2(0., 1.)), hash2(i + 1.), f.x), f.y); }
/** The crown lets the share s of the sun through: not evenly, but as flecks, drawn along the sun. Far away only their mean is left. */
float flecks(float s, vec3 p, float d) {
  float k = 1. - smoothstep(9., 30., d); if (k <= 0. || s > .985 || s < .015) return s;
  const vec3 A = vec3(.9131, 0., .4078); vec2 q = vec2(dot(p, A), dot(p, cross(SUN_DIR, A))) + .05 * sin(uTime * vec2(.9, 1.2) + p.xz); float n = .62 * noise2(q * 5.5) + .38 * noise2(q * 15. + 7.3);
  return mix(s, smoothstep(-.13, .13, s - clamp((n - .5) * 1.75 + .5, 0., 1.)), k * .92);
}`;

const WOOD_VERT = /* glsl */`
precision highp float; in vec3 nrm; in vec2 uvs; in vec4 lit; uniform float uScale; out vec3 vPos, vRest, vNrm; out vec2 vUv; out vec4 vLit;
${COMMON}
void main() {
  vec3 p = position * uScale; vec2 w; vRest = p; p += sway(p, lit.z, w); vec4 q = modelMatrix * vec4(p, 1.); vPos = q.xyz; vNrm = nrm; vUv = uvs * vec2(1. / 32., 1. / 512.); vLit = lit; gl_Position = projectionMatrix * viewMatrix * q;
}`;
const WOOD_FRAG = /* glsl */`
precision highp float; in vec3 vPos, vRest, vNrm; in vec2 vUv; in vec4 vLit; layout(location = 0) out vec4 outColor;
uniform sampler2D tBark, tRelief; uniform float uTime;
${FIELD_GLSL}${LIGHT}
float noise3(vec3 p) { float i = floor(p.y), f = p.y - i; f = f * f * (3. - 2. * f); return mix(noise2(p.xz + i * 17.17), noise2(p.xz + (i + 1.) * 17.17), f); }
void main() {
  vec3 N = normalize(vNrm), rd = vPos - cameraPosition; float d = length(rd); rd /= d; if (!gl_FrontFacing) N = -N;
  float rad = vLit.w * vLit.w * .5, old = smoothstep(.018, .15, rad); vec2 uv = vec2(vUv.x, -vUv.y), gx = dFdx(uv), gy = dFdy(uv);
  // the frame of the texture on the surface, out of how both change from pixel to pixel
  vec3 px = dFdx(vPos), py = dFdy(vPos), cx = cross(py, N), cy = cross(N, px), T = cx * gx.x + cy * gy.x, B = cx * gx.y + cy * gy.y; float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12)); T *= k; B *= k;
  // fissures as deep as a finger: near by, look for where the eye really meets the bark
  float deep = old * (1. - smoothstep(3.5, 7., d)), h;
  if (deep > .01) {
    vec3 v = vec3(dot(rd, T), dot(rd, B), max(-dot(rd, N), .22)); vec2 dir = v.xy / v.z * .034 * deep; float z = 1., was = 0., dz = 1. / 12.; vec2 q = uv; h = 1.;
    for (int i = 0; i < 12; i++) { h = textureGrad(tRelief, q, gx, gy).b; if (h >= z) break; was = z - h; z -= dz; q += dir * dz; }
    if (h > z) q -= dir * dz * (h - z) / max(h - z + was, 1e-4); uv = q;
  }
  vec3 n = textureGrad(tRelief, uv, gx, gy).rgb, a = textureGrad(tBark, uv, gx, gy).rgb; h = n.b; n.xy = (n.xy * 2. - 1.) * mix(.35, 1., old);
  // young wood is smooth and olive; patches of other ages and weathers over all of it, so that no tile shows
  float big = noise3(vRest * vec3(1.9, .9, 1.9)), mid = noise3(vRest * vec3(6., 3.5, 6.) + 9.), fine = noise3(vRest * vec3(41., 33., 41.)), lum = dot(a, vec3(.3, .6, .1));
  a = mix(mix(vec3(.118, .104, .076), a, .45), a, old) * mix(.72, 1.22, big) * mix(vec3(1.06, 1., .92), vec3(.94, 1., 1.05), mid);
  // moss where the sun never comes, on top of what lies, and around the foot
  float shade = .5 + .5 * dot(N, normalize(vec3(-.25, .25, 1.))), foot = exp(-max(vRest.y, 0.) * 1.1), moss = smoothstep(.60, .84, big * .42 + mid * .30 + fine * .10 + shade * .26 + foot * .30 + .16 * max(N.y, 0.) - .18 * h + .02) * old;
  vec3 green = mix(vec3(.030, .042, .010), vec3(.082, .098, .022), fine * .6 + .4 * h); a = mix(a, green, moss * .92); n.xy = mix(n.xy, n.xy * .55 + (vec2(fine, noise3(vRest * 47.)) - .5) * .9, moss);
  n = normalize(T * n.x + B * n.y + N * max(sqrt(max(1. - dot(n.xy, n.xy), 0.)), .2));
  float hole = mix(1., smoothstep(-.15, .62, h), .85 * old), sky = vLit.y * hole, sun = flecks(vLit.x, vRest, d) * mix(1., smoothstep(.0, .5, h), .8 * old), nl = max(dot(n, SUN_DIR), 0.);
  vec3 c = a * (skyLight(n) * sky + SKY_GROUND * 1.6 * (1. - vLit.y) * (.5 - .5 * n.y) * hole + SUN_COL * nl * sun);
  float g = pow(1. - max(dot(n, -rd), 0.), 4.); vec3 r = reflect(rd, n); c += SUN_COL * sun * step(0., dot(N, SUN_DIR)) * pow(max(dot(r, SUN_DIR), 0.), 14.) * .05 + skyColor(vec3(r.x, abs(r.y), r.z)) * sky * (.012 + .10 * g) * mix(1., .4, moss);
  c += green * moss * SUN_COL * sun * pow(1. - abs(dot(N, rd)), 3.) * .35;                                                                 // its fine hairs catch the light at the edge
  outColor = vec4(airBetween(c, d, rd), 1.);
}`;

const LEAF_VERT = /* glsl */`
precision highp float; in vec3 at; in vec4 turn; in vec4 form; in vec2 lit; in vec3 open; uniform float uScale; uniform vec2 uFlat; out vec3 vPos, vRest, vT, vB, vN, vOpen; out vec2 vUv; flat out vec3 vTwig; flat out vec2 vLit;
${COMMON}
vec3 rot(vec4 q, vec3 v) { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec4 r = normalize(turn); vec3 p = at * uScale, X = rot(r, vec3(1., 0., 0.)), Y = rot(r, vec3(0., 1., 0.)), Z = rot(r, vec3(0., 0., 1.)); vec2 w; float id = form.z * 255., size = form.x; vec3 s = sway(p, form.w, w);
  // bent: the twig hangs over a little at its end, and its sides turn up. y: along the twig, x: across
  float l = length(w), b = 1. - smoothstep(uFlat.x, uFlat.y, distance(cameraPosition, (modelMatrix * vec4(p, 1.)).xyz)), y = position.y, x = position.x, hang = -(.10 + .22 * fract(id * .37)) * b, cup = (.55 * fract(id * .61) - .10) * b;
  float beat = sin(uTime * (4.3 + 2.6 * fract(id * .17)) + id), beat2 = sin(uTime * (6.1 + 3.1 * fract(id * .29)) + id * 1.7), f = (.012 + .30 * l) * uCalm;
  float dzy = 2. * hang * y + f * beat * .45, dzx = 2. * cup * x * 2. + f * beat2 * 1.1; vec3 q = X * x + Y * y + Z * (hang * y * y + cup * 2. * x * x + f * beat * .45 * y + f * beat2 * 1.1 * x * y);
  vT = X + Z * dzx; vB = Y + Z * dzy; vN = normalize(cross(vT, vB)); p += s + q * size + vec3(w.x, -.25 * l, w.y) * y * y * size * .55; vRest = at * uScale + q * size;
  float kind = floor(form.y * 3.99 + .01); vUv = (vec2(mod(kind, 2.), floor(kind * .5)) + vec2(x + .5, 1. - y)) * .5; vOpen = open; vTwig = vec3(fract(id * .731), fract(id * .413), form.x); vLit = lit;
  vec4 m = modelMatrix * vec4(p, 1.); vPos = m.xyz; gl_Position = projectionMatrix * viewMatrix * m;
}`;
const LEAF_FRAG = /* glsl */`
precision highp float; in vec3 vPos, vRest, vT, vB, vN, vOpen; in vec2 vUv; flat in vec3 vTwig; flat in vec2 vLit; layout(location = 0) out vec4 outColor;
uniform sampler2D tLeaf, tLeafN; uniform float uTime, uFrame, uKeep[9];
${FIELD_GLSL}${LIGHT}
void main() {
  vec4 a = texture(tLeaf, vUv, -.8); vec2 gx = dFdx(vUv) * 1024., gy = dFdy(vUv) * 1024.; float lod = clamp(.5 * log2(max(max(dot(gx, gx), dot(gy, gy)), 1.)) - .8, 0., 7.99); int i = int(lod);
  // Small mip levels hold grey instead of leaves and gaps. Raised so far that as much is left as near by, and compared with a grain that changes from picture to picture: the temporal smoothing makes lace of it.
  float al = a.a * mix(uKeep[i], uKeep[i + 1], fract(lod)), grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uFrame, 64.), vec2(.06711056, .00583715))));
  vec3 rd = vPos - cameraPosition, flatN = normalize(vN); float d = length(rd); rd /= d; al *= .2 + .8 * smoothstep(.0, .17, abs(dot(flatN, rd)));                     // a card seen from the side is no twig
  if (al < mix(.5, .24 + .46 * grain, smoothstep(1., 3., lod) * .85 + .15)) discard;
  vec3 m = texture(tLeafN, vUv, -.5).rgb; vec2 t = (m.xy * 2. - 1.) * mix(1., .6, smoothstep(2., 5., lod)); vec3 N = normalize(normalize(vT) * t.x + normalize(vB) * t.y + flatN * sqrt(max(1. - dot(t, t), .05)));
  if (dot(flatN, rd) > 0.) N = -N; if (dot(N, rd) > 0.) N = normalize(N - rd * 1.02 * dot(N, rd));
  // no two twigs are of one green; the underside is paler and dull
  float under = gl_FrontFacing ? 0. : 1.; vec3 c = a.rgb * mix(vec3(.80, .86, .84), vec3(1.22, 1.12, .96), vTwig.x) * (.88 + .24 * vTwig.y); c = mix(c, c * .78 + vec3(.022, .027, .018), under * .8);
  float sun = flecks(vLit.x, vRest, d), sky = vLit.y + .05 * (1. - vLit.y), nl = dot(N, SUN_DIR); vec3 D = normalize(N * .75 + normalize(vOpen) * .65 + vec3(0., .12, 0.));
  // what shines through is the light without the blue and red that the leaf lives on
  vec3 through = vec3(.100, .176, .013) * mix(vec3(.72, .88, .8), vec3(1.26, 1.08, 1.), vTwig.x) * (.18 + 1.02 * m.z * m.z) + c * .12; float ahead = max(dot(rd, SUN_DIR), 0.); ahead *= ahead;
  vec3 o = c * (skyLight(D) * sky + SKY_GROUND * 1.5 * (.5 - .5 * D.y) * (.4 + .6 * sky) + SUN_COL * max(nl, 0.) * sun);
  o += through * (SUN_COL * sun * (max(-nl, 0.) * (.95 + 1.1 * ahead * ahead) + .16 + .30 * ahead * ahead * ahead) + skyLight(-D) * sky * .6 + SUN_COL * (.008 + .05 * vLit.x));                     // the last: green light from leaf to leaf
  // skin of wax: the sky in it at a flat angle, and the sun
  float nv = max(-dot(N, rd), .1), f = .035 + .26 * pow(1. - nv, 5.); vec3 r = reflect(rd, N), hv = normalize(SUN_DIR - rd); float nh = max(dot(N, hv), 0.);
  o += (skyLight(vec3(r.x, abs(r.y), r.z)) * sky * f * .8 + SUN_COL * sun * step(0., nl) * (pow(nh, 42.) * .32 + pow(nh, 9.) * .03) * (f * 3. + .25)) * (1. - .65 * under);
  outColor = vec4(airBetween(o, d, rd), 1.);
}`;

/** A card of n x n pieces, x -.5..5 across and y 0..1 along the twig. */
function card(n) {
  const p = [], ix = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) p.push(i / n - .5, j / n, 0);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; ix.push(a, b, d, a, d, c); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix); return g;
}

export class Tree {
  /** small: telephones, which change to the far version earlier. */
  static async load({ getAsset, renderer, small = false }) {
    const img = n => decodeImage(getAsset, `tex/field_${n}.webp`), [pack, la, ln, ba, bn, sh] = await Promise.all([getAsset('field.tpk').then(readTpak), img('leaf_a'), img('leaf_n'), img('bark_a'), img('bark_n'), img('leaf_shadow')]);
    return new Tree(pack, { la, ln, ba, bn, sh }, renderer, small);
  }
  constructor({ meta, arrays: A }, images, renderer, small) {
    const most = Math.min(small ? 2 : 8, renderer.capabilities.getMaxAnisotropy()), tex = (b, o) => imageTexture(b, { mips: true, aniso: most, ...o });
    this.shadow = tex(images.sh, { aniso: most }); this.shadowRect = meta.rect; this.radius = meta.radius; this.height = meta.height;
    this.textures = [this.shadow, tex(images.la, { srgb: true, aniso: Math.min(most, 4) }), tex(images.ln, { aniso: Math.min(most, 4) }), tex(images.ba, { srgb: true, repeat: true }), tex(images.bn, { repeat: true })];
    const v = value => ({ value }), flat = small ? [3, 6] : FLAT; this.swap = SWAP - FLAT[1] + flat[1]; this.near = null; this._p = new THREE.Vector3();
    this.u = { uTime: v(0), uCalm: v(1), uFrame: v(0), uScale: v(meta.scale), uFlat: v(new THREE.Vector2(...flat)), uKeep: v(meta.keep), tLeaf: v(this.textures[1]), tLeafN: v(this.textures[2]), tBark: v(this.textures[3]), tRelief: v(this.textures[4]) };
    const mat = (vertexShader, fragmentShader, side) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: this.u, side }), wood = mat(WOOD_VERT, WOOD_FRAG, THREE.FrontSide), leaf = mat(LEAF_VERT, LEAF_FRAG, THREE.DoubleSide); this.materials = [wood, leaf];
    const ball = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 10.5), at = (a, c, norm) => new THREE.BufferAttribute(a.data, c, norm), per = (a, c, norm) => new THREE.InstancedBufferAttribute(a.data, c, norm);
    const pos = at(A.pos, 3, false), nrm = at(A.nrm, 3, true), uv = at(A.uv, 2, false), lit = at(A.lit, 4, true), trunk = index => { const g = new THREE.BufferGeometry(); g.setAttribute('position', pos); g.setAttribute('nrm', nrm); g.setAttribute('uvs', uv); g.setAttribute('lit', lit); g.setIndex(new THREE.BufferAttribute(index.data, 1)); g.boundingSphere = ball; return g; };
    const inst = [['at', per(A.cpos, 3, false)], ['turn', per(A.cquat, 4, true)], ['form', per(A.cform, 4, true)], ['lit', per(A.clit, 2, true)], ['open', per(A.cout, 3, true)]], crown = n => { const g = card(n); for (const [k, a] of inst) g.setAttribute(k, a); g.instanceCount = meta.cards; g.boundingSphere = ball; return g; };
    this.object = new THREE.Group(); this.object.name = 'tree'; this.parts = [[trunk(A.idx), crown(2)], [trunk(A.far), crown(1)]].map((g, far) => g.map((x, i) => { const m = new THREE.Mesh(x, [wood, leaf][i]); m.name = `tree ${['wood', 'leaves'][i]} ${far ? 'far' : 'near'}`; m.layers.set(LAYER.WORLD); m.renderOrder = i; m.matrixAutoUpdate = false; this.object.add(m); return m; }));
    this.object.matrixAutoUpdate = false; this.object.updateMatrixWorld(true); this.show(false);
  }
  show(near) { if (near === this.near) return; this.near = near; this.parts.forEach((p, far) => p.forEach(m => { m.visible = near !== !!far; })); }
  /** calm: the leaves do not tremble, the limbs still breathe. */
  update({ time, camera, calm = false }) {
    this.u.uTime.value = time; this.u.uCalm.value = calm ? .35 : 1; this.u.uFrame.value = (this.u.uFrame.value + 1) % 64;
    const e = this.object.matrixWorld.elements, p = this._p.setFromMatrixPosition(camera.matrixWorld), d = Math.hypot(p.x - e[12], p.z - e[14]); this.show(d < this.swap + (this.near ? .4 : 0));
  }
  dispose() { this.object.removeFromParent(); for (const m of this.parts.flat()) m.geometry.dispose(); for (const m of this.materials) m.dispose(); for (const t of this.textures) { t.image?.close?.(); t.dispose(); } }
}
