// Environment cubes captured inside each module at load time: two per module (its tubes only, its accents only), so the
// runtime can dim, flicker or surge what the steel and glass reflect together with the light itself.
import * as THREE from 'three';
import { PREFILTER_FRAG, FS_VERT } from './passes.glsl.js';
import { CELL_TEX } from './surface.js';

const SIZE = 128, LEVELS = 8, MIPS = 6;             // roughness 1 lives in level 5 (4x4); the two smallest levels only make the chain complete
const FACES = [[1, 0, 0, 0, -1, 0], [-1, 0, 0, 0, -1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1], [0, 0, 1, 0, -1, 0], [0, 0, -1, 0, -1, 0]];     // direction, up (GL cube convention)

export class EnvCapture {
  static MIPS = MIPS;
  constructor(renderer, shared) {
    this.r = renderer; this.shared = shared; const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false };
    this.src = new THREE.WebGLCubeRenderTarget(SIZE, { ...opt, depthBuffer: true }); this.cam = new THREE.PerspectiveCamera(90, 1, .05, 220); this.cam.matrixAutoUpdate = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: FS_VERT, fragmentShader: PREFILTER_FRAG, depthTest: false, depthWrite: false, uniforms: { tEnv: { value: null }, uFace: { value: 0 }, uRough: { value: 0 }, uSrcSize: { value: SIZE } } });
    this.quad = new THREE.Mesh(g, this.mat); this.quad.frustumCulled = false; this.fs = new THREE.Scene(); this.fs.add(this.quad); this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.states = ['own', 'acc'].map(k => { const a = new Float32Array(CELL_TEX * CELL_TEX * 3 * 4); for (let i = 0; i < CELL_TEX * CELL_TEX; i++) { if (k === 'own') { a.set([1, 1, 1, 0], i * 4); a.set([1, 1, 1, 0], (i + CELL_TEX * CELL_TEX) * 4); } else a[i * 4 + 3] = 1; } const t = new THREE.DataTexture(a, CELL_TEX, CELL_TEX * 3, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; });
  }
  /**
   * @param scene contains the module at the origin (and its neighbours); layers as in the pipeline.
   * @param panels object that only shines in the accent cube, such as the floodlights of the apron outside
   * @returns [ownCube, accentCube] render targets
   */
  capture(scene, pos, layer, panels = null) {
    const r = this.r, keep = this.shared.tCells.value, out = [], rt0 = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.cam.layers.set(layer);
    for (let s = 0; s < 2; s++) {
      this.shared.tCells.value = this.states[s]; if (panels) panels.visible = s === 1; const tmpU = this.shared.uPt.value.map(p => p.w); this.shared.uPt.value.forEach(p => { p.w = 0; });
      for (let f = 0; f < 6; f++) { this.aim(f, pos); r.setRenderTarget(this.src, f); r.setClearColor(0x05070a, 1); r.clear(); r.render(scene, this.cam); }       // three regenerates the source mips after every face; harmless
      this.shared.uPt.value.forEach((p, i) => { p.w = tmpU[i]; }); out.push(this.prefilter());
    }
    this.shared.tCells.value = keep; r.setRenderTarget(rt0); r.autoClear = ac; return out;
  }
  aim(f, pos) {
    const [x, y, z, ux, uy, uz] = FACES[f], c = this.cam, d = new THREE.Vector3(x, y, z), u = new THREE.Vector3(ux, uy, uz), b = d.clone().negate(), s = new THREE.Vector3().crossVectors(u, b).normalize(); u.crossVectors(b, s);
    c.matrixWorld.makeBasis(s, u, b).setPosition(pos.x, pos.y, pos.z); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.matrixWorldAutoUpdate = false; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }
  /** GGX-prefiltered chain. Built as an allocated-but-empty mip chain that is rendered level by level. */
  prefilter() {
    const r = this.r, rt = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false });
    rt.texture.mipmaps = Array.from({ length: LEVELS }, () => ({})); const u = this.mat.uniforms; u.tEnv.value = this.src.texture;
    for (let m = 0; m < LEVELS; m++) for (let f = 0; f < 6; f++) { const n = SIZE >> m; rt.viewport.set(0, 0, n, n); rt.scissor.set(0, 0, n, n); r.setRenderTarget(rt, f, m); u.uFace.value = f; u.uRough.value = Math.min(1, m / (MIPS - 1)) ** 2; r.render(this.fs, this.ortho); }
    return rt;
  }
  dispose() { this.src.dispose(); this.mat.dispose(); this.states.forEach(t => t.dispose()); }
}
