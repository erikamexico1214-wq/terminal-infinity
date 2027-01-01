// Frame orchestration. Order: floor mirror → contact shadows → opaque HDR → haze → glass & light → TAA/upscale → bloom → film.
import * as THREE from 'three';
import * as P from './passes.glsl.js';

export const LAYER = { WORLD: 0, MIRROR: 1, CONTACT: 2, GLASS: 3 };      // what each camera pass can see
const SPAN = 24, CONTACT = 768;                                            // contact shadows: metres around the player, and texels
const HALF = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false };
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
const JITTER = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5]);

// px: most pixels the finished picture may have. Smoothing, glow and film run on all of them, so without a limit a low setting would hardly
// be cheaper on a large screen. contact: texels of the contact shadows, whose blur costs the same whatever the size of the window.
export const QUALITY = {
  low:    { scale: .8,  dpr: 1.0,  px: .92e6, contact: 384, mirror: .34, steps: 5,  ssr: 0,  taps: 3 },
  medium: { scale: .78, dpr: 1.25, px: 1.5e6, contact: 512, mirror: .42, steps: 7,  ssr: 12, taps: 5 },
  high:   { scale: .85, dpr: 1.5,  px: 2.6e6, contact: 768, mirror: .5,  steps: 10, ssr: 20, taps: 7 },
  ultra:  { scale: 1.0, dpr: 2.0,  px: 8.3e6, contact: 768, mirror: .6,  steps: 14, ssr: 28, taps: 7 },
};

/** Make the floor itself the near plane of the mirrored camera (Lengyel's oblique frustum). Whatever hangs below it, like the
 *  girders of the bridges, would otherwise stand between that camera and the room. Picture positions do not change. */
export function clipAtFloor(cam, y = -.01) {
  const q = cam.projectionMatrix.elements, v = cam.matrixWorldInverse.elements, a = v[4], b = v[5], c = v[6], d = -(a * v[12] + b * v[13] + c * v[14]) - y;
  const f = 2 / (a * (Math.sign(a) + q[8]) / q[0] + b * (Math.sign(b) + q[9]) / q[5] - c + d * (1 + q[10]) / q[14]);
  q[2] = a * f; q[6] = b * f; q[10] = c * f + 1; q[14] = d * f; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
/** The camera as the floor sees it: position and axes reflected in y = 0, then x negated to keep a rotation (the picture is mirrored; the lookup matrix knows). */
export function mirrorPose(cam, m) {
  const e = m.matrixWorld.elements, w = cam.matrixWorld.elements;
  e[0] = -w[0]; e[1] = w[1]; e[2] = -w[2]; e[4] = w[4]; e[5] = -w[5]; e[6] = w[6]; e[8] = w[8]; e[9] = -w[9]; e[10] = w[10]; e[12] = w[12]; e[13] = -w[13]; e[14] = w[14]; e[3] = e[7] = e[11] = 0; e[15] = 1;
  m.matrixWorldInverse.copy(m.matrixWorld).invert(); m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse); m.matrixWorldAutoUpdate = false;
}

export class Pipeline {
  constructor(renderer, shared) {
    this.r = renderer; this.shared = shared;               // shared = uniforms referenced by every surface material
    renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.fsMesh = new THREE.Mesh(g); this.fsMesh.frustumCulled = false; this.fsScene = new THREE.Scene(); this.fsScene.add(this.fsMesh);
    this.frame = 0; this.reset = 1; this.size = new THREE.Vector2(); this.quality = { ...QUALITY.high }; this.renderScale = 1; this.targets = [];
    this.jitter = new THREE.Vector2(); this.vp = new THREE.Matrix4(); this.prevVP = new THREE.Matrix4(); this.invVP = new THREE.Matrix4(); this.invRel = new THREE.Matrix4(); this.prevRel = new THREE.Matrix4(); this._m = new THREE.Matrix4(); this.camPos = new THREE.Vector3();
    this.mirrorCam = new THREE.PerspectiveCamera(); this.mirrorCam.layers.set(LAYER.MIRROR); this.mirrorCam.matrixAutoUpdate = false; this.mirrorVP = new THREE.Matrix4();
    this.contactCam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0, 2.2); this.contactCam.layers.set(LAYER.CONTACT); this.contactCam.up.set(0, 0, 1);                    // looking up with +z at the top: the picture's axes are the floor's x and z
    this.glassCam = new THREE.PerspectiveCamera(); this.glassCam.layers.set(LAYER.GLASS); this.glassCam.matrixAutoUpdate = false;
    // look: everything gameplay may animate
    this.look = { exposure: 1.0, bloom: .075, grain: .8, vignette: .42, aberration: .0014, strain: 0, tint: new THREE.Vector3(1, 1, 1), flash: 0, fade: new THREE.Vector4(0, 0, 0, 0), warp: 0, sharp: .55, auto: 1, glow: .012 };
    const u = v => ({ value: v }), depth = () => ({ tDepth: u(null), uInvRel: u(this.invRel), uCam: u(this.camPos) });
    this.mHaze = this.mat(P.HAZE_FRAG, { ...depth(), tColor: u(null), tCells: shared.tCells, uFrame: u(0), uFogDensity: shared.uFogDensity, uTime: shared.uTime, uSteps: u(10), uPt: shared.uPt, uPtCol: shared.uPtCol, uBeam: shared.uBeam, uBeamDir: shared.uBeamDir, uBeamCol: shared.uBeamCol, uGlow: u(.01) });
    this.mTaa = this.mat(P.TAA_FRAG, { ...depth(), tCur: u(null), tHist: u(null), uCurSize: u(new THREE.Vector2()), uOutSize: u(this.size), uJitter: u(this.jitter), uPrevRel: u(this.prevRel), uReset: u(1), uBlend: u(.085) });
    this.mDown = this.mat(P.BLOOM_DOWN, { tSrc: u(null), uTexel: u(new THREE.Vector2()), uFirst: u(1) });
    this.mUp = this.mat(P.BLOOM_UP, { tSrc: u(null), tAdd: u(null), uTexel: u(new THREE.Vector2()), uMix: u(.5) });
    this.mExp = this.mat(P.EXPOSE_FRAG, { tSrc: u(null), tPrev: u(null), uRate: u(.05), uReset: u(1) });
    this.mBlur = this.mat(P.CONTACT_BLUR, { tSrc: u(null), uDir: u(new THREE.Vector2()) });
    this.mFinal = this.mat(P.FINAL_FRAG, { tScene: u(null), tBloom: u(null), tWide: u(null), tExp: u(null), uSize: u(this.size), uTime: shared.uTime, uExposure: u(1), uBloom: u(.05), uGrain: u(1), uVignette: u(.4), uAberration: u(.01), uStrain: u(0), uTint: u(this.look.tint), uFlash: u(0), uFade: u(this.look.fade), uWarp: u(0), uSharp: u(.5), uAuto: u(1) });
    this.contact = [0, 1].map(() => new THREE.WebGLRenderTarget(CONTACT, CONTACT, { ...HALF, type: THREE.UnsignedByteType }));
    this.expo = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { ...HALF, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    shared.tContact.value = this.contact[0].texture;
  }
  mat(frag, uniforms) { return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: P.FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); }

  /** CSS size of the canvas; `scale` in 0.5..1 is the adaptive part of the internal resolution. */
  resize(w, h, dpr = window.devicePixelRatio || 1, scale = this.renderScale) {
    const q = this.quality, d = Math.min(dpr, q.dpr, Math.sqrt(q.px / Math.max(1, w * h))), W = Math.max(2, Math.round(w * d)), H = Math.max(2, Math.round(h * d)), k = q.scale * scale, iw = Math.max(2, Math.round(W * k)), ih = Math.max(2, Math.round(H * k)), mk = q.mirror;
    this.renderScale = scale; const key = [W, H, iw, ih, mk].join(); if (key === this.key) return; const sameOut = this.size.x === W && this.size.y === H; this.key = key;
    this.r.setPixelRatio(1); if (!sameOut) this.r.setSize(W, H, false);
    this.r.domElement.style.width = w + 'px'; this.r.domElement.style.height = h + 'px'; this.size.set(W, H);
    for (const t of this.targets) t.dispose(); this.targets = [];
    const mk_ = (w_, h_, o) => { const t = new THREE.WebGLRenderTarget(w_, h_, { ...HALF, ...o }); this.targets.push(t); return t; };
    const dt = new THREE.DepthTexture(iw, ih, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter;
    this.rtMain = mk_(iw, ih, { depthBuffer: true, depthTexture: dt, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }); this.rtScene = mk_(iw, ih, {}); this.rtCopy = mk_(iw, ih, {});
    this.rtMirror = mk_(Math.max(2, Math.round(iw * mk)), Math.max(2, Math.round(ih * mk)), { depthBuffer: true, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true });
    if (!sameOut || !this.hist) { this.hist?.forEach(t => t.dispose()); this.hist = [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, HALF)); this.reset = 1;
      this.bloom?.forEach(b => { b.d.dispose(); b.u.dispose(); }); this.bloom = []; let bw = W, bh = H; for (let i = 0; i < 6; i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); this.bloom.push({ d: new THREE.WebGLRenderTarget(bw, bh, HALF), u: new THREE.WebGLRenderTarget(bw, bh, HALF) }); } }
    if (this.contact[0].width !== q.contact) this.contact.forEach(t => t.setSize(q.contact, q.contact));
    this.shared.tMirror.value = this.rtMirror.texture; this.shared.uMirrorSize.value.set(this.rtMirror.width, this.rtMirror.height);
  }
  setQuality(name) { Object.assign(this.quality, QUALITY[name]); this.key = null; }
  pass(material, target) { this.fsMesh.material = material; this.r.setRenderTarget(target); this.r.render(this.fsScene, this.fsCam); }

  /** @param scene everything, sorted into LAYERs  @param cam main camera (not jittered)  @param env {clear: Color, contactCenter: Vector3} */
  render(scene, cam, dt, env) {
    const r = this.r, s = this.shared, L = this.look; r.info.reset(); this.frame++;
    cam.updateMatrixWorld(); this.camPos.setFromMatrixPosition(cam.matrixWorld);
    // --- floor mirror: a camera reflected in y = 0, looking up through the floor
    const mir = this.camPos.y > .05 && s.uMirrorOn.value > .5;
    if (mir) {
      const m = this.mirrorCam; mirrorPose(cam, m);
      this.mirrorVP.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse); s.uMirrorVP.value.copy(this.mirrorVP);
      clipAtFloor(m);
      r.setRenderTarget(this.rtMirror); r.setClearColor(env.clear, 1); r.getContext().clearColor(env.clear.r, env.clear.g, env.clear.b, 160); r.getContext().clear(16640); r.render(scene, m);
    }
    // --- contact shadows
    const cc = env.contactCenter, grid = SPAN / this.contact[0].width; cc.x = Math.round(cc.x / grid) * grid; cc.z = Math.round(cc.z / grid) * grid;                   // whole texels, or the shadows crawl
    this.contactCam.position.set(cc.x, -.001, cc.z); this.contactCam.lookAt(cc.x, 1, cc.z); this.contactCam.updateMatrixWorld(); s.uContact.value.set(cc.x, cc.z, 1 / SPAN, 0);
    r.setClearColor(0x000000, 1); r.setRenderTarget(this.contact[0]); r.clear(); r.render(scene, this.contactCam);
    this.mBlur.uniforms.tSrc.value = this.contact[0].texture; this.mBlur.uniforms.uDir.value.set(1 / CONTACT, 0); this.pass(this.mBlur, this.contact[1]); this.mBlur.uniforms.tSrc.value = this.contact[1].texture; this.mBlur.uniforms.uDir.value.set(0, 1 / CONTACT); this.pass(this.mBlur, this.contact[0]);
    // --- opaque
    const iw = this.rtMain.width, ih = this.rtMain.height, j = JITTER[this.frame % JITTER.length], pe = cam.projectionMatrix.elements, ox = pe[8], oy = pe[9];
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.invVP.copy(this.vp).invert(); this.jitter.set(j[0], j[1]);
    const M = this._m.makeTranslation(this.camPos.x, this.camPos.y, this.camPos.z); this.prevRel.multiplyMatrices(this.prevVP, M); this.invRel.multiplyMatrices(this.vp, M).invert();
    pe[8] -= 2 * j[0] / iw; pe[9] -= 2 * j[1] / ih; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    r.setRenderTarget(this.rtMain); r.setClearColor(env.clear, 1); r.clear(); cam.layers.set(LAYER.WORLD); r.render(scene, cam);
    // --- haze
    let u = this.mHaze.uniforms; u.tColor.value = this.rtMain.texture; u.tDepth.value = this.rtMain.depthTexture; u.uFrame.value = this.frame; u.uSteps.value = this.quality.steps; u.uGlow.value = L.glow; this.pass(this.mHaze, this.rtScene);
    // --- glass, crystals, portal: they read the picture so far, so they draw on a copy
    this.copyMat ??= this.mat(`precision highp float; in vec2 vUv; layout(location=0) out vec4 o; uniform sampler2D t; void main(){ o = texture(t, vUv); }`, { t: { value: null } });
    s.tSceneColor.value = this.rtCopy.texture; s.tSceneDepth.value = this.rtMain.depthTexture; s.uSceneSize.value.set(iw, ih); s.uInvVP.value.copy(this.invVP); s.uVP.value.copy(this.vp); s.uFrame.value = this.frame; s.uSsr.value = this.quality.ssr;
    this.copyMat.uniforms.t.value = this.rtScene.texture; this.pass(this.copyMat, this.rtCopy);
    const gc = this.glassCam; gc.matrixWorld.copy(cam.matrixWorld); gc.matrixWorldInverse.copy(cam.matrixWorldInverse); gc.matrixWorldAutoUpdate = false; gc.projectionMatrix.copy(cam.projectionMatrix); gc.projectionMatrixInverse.copy(cam.projectionMatrixInverse); r.setRenderTarget(this.rtScene); r.render(scene, gc);
    pe[8] = ox; pe[9] = oy; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    // --- temporal resolve to output resolution
    const h0 = this.hist[this.frame & 1], h1 = this.hist[1 - (this.frame & 1)]; u = this.mTaa.uniforms; u.tCur.value = this.rtScene.texture; u.tDepth.value = this.rtMain.depthTexture; u.tHist.value = h1.texture; u.uCurSize.value.set(iw, ih); u.uReset.value = this.reset; this.pass(this.mTaa, h0); this.prevVP.copy(this.vp);
    // --- bloom
    let src = h0; const B = this.bloom; for (let i = 0; i < B.length; i++) { u = this.mDown.uniforms; u.tSrc.value = src.texture; u.uTexel.value.set(1 / src.width, 1 / src.height); u.uFirst.value = i === 0 ? 1 : 0; this.pass(this.mDown, B[i].d); src = B[i].d; }
    let up = B[B.length - 1].d; for (let i = B.length - 2; i >= 0; i--) { u = this.mUp.uniforms; u.tSrc.value = up.texture; u.tAdd.value = B[i].d.texture; u.uTexel.value.set(1 / up.width, 1 / up.height); u.uMix.value = .62; this.pass(this.mUp, B[i].u); up = B[i].u; }
    // --- exposure
    const e0 = this.expo[this.frame & 1], e1 = this.expo[1 - (this.frame & 1)]; u = this.mExp.uniforms; u.tSrc.value = B[4].d.texture; u.tPrev.value = e1.texture; u.uRate.value = 1 - Math.exp(-dt * .9); u.uReset.value = this.reset; this.pass(this.mExp, e0);
    // --- film
    u = this.mFinal.uniforms; u.tScene.value = h0.texture; u.tBloom.value = B[0].u.texture; u.tWide.value = B[3].u.texture; u.tExp.value = e0.texture; u.uExposure.value = L.exposure; u.uBloom.value = L.bloom; u.uGrain.value = L.grain; u.uVignette.value = L.vignette; u.uAberration.value = L.aberration; u.uStrain.value = L.strain; u.uFlash.value = L.flash; u.uWarp.value = L.warp; u.uSharp.value = L.sharp; u.uAuto.value = L.auto; this.pass(this.mFinal, null);
    this.reset = 0;
  }
  /** A plain picture of another scene, for looking through an opening. The camera's matrices are taken as they are. */
  view(scene, cam, target, clear) { const r = this.r, s = this.shared, on = s.uMirrorOn.value; s.uMirrorOn.value = 0; r.setRenderTarget(target); r.setClearColor(clear, 1); r.clear(); cam.layers.set(LAYER.WORLD); r.render(scene, cam); s.uMirrorOn.value = on; }
  cut() { this.reset = 1; }                                               // teleports must not smear
  dispose() { [...this.targets, ...(this.hist || []), ...this.contact, ...this.expo, ...(this.bloom || []).flatMap(b => [b.d, b.u])].forEach(t => t.dispose()); }
}

/** Uniform objects shared by reference across all surface, glass and effect materials. */
export function createShared() {
  const v = x => ({ value: x }), V4 = () => new THREE.Vector4(), V3 = () => new THREE.Vector3();
  return {
    tMat: v(null), tLA: v(null), tLN: v(null), tSA: v(null), tSN: v(null), tWear: v(null), tCells: v(null), uTime: v(0), uFogDensity: v(.008), uHaze: v(V3()),
    uPt: v([V4(), V4(), V4()]), uPtCol: v([V3(), V3(), V3()]), uBeam: v(V4()), uBeamDir: v(V3().set(0, 0, 1)), uBeamCol: v(V3()), tMirror: v(null), uMirrorVP: v(new THREE.Matrix4()), uMirrorSize: v(new THREE.Vector2(1, 1)), uMirrorOn: v(1), tContact: v(null), uContact: v(V4()),
    tSceneColor: v(null), tSceneDepth: v(null), uSceneSize: v(new THREE.Vector2(1, 1)), uInvVP: v(new THREE.Matrix4()), uVP: v(new THREE.Matrix4()), uFrame: v(0), uSsr: v(20), uAmb: v(Array.from({ length: 6 }, V3)),
  };
}
