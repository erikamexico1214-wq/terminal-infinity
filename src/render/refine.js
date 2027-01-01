// Light maps arrive as 8-bit pictures of cube roots. In a dark corner one step of those is eight per cent of the light, and compression
// gets it wrong by one or two: blotches on every dim wall. Whatever is smaller than the file's own error is not information. It is
// smoothed away here, once per map, by the graphics card, and the result is kept in ten bits, which take no more memory than eight.
import * as THREE from 'three';

const FRAG = /* glsl */`precision highp float; precision highp int; uniform sampler2D t; uniform int uStep; uniform vec2 uTol; uniform float uDither; layout(location = 0) out vec4 o;
const vec3 LUMA = vec3(.299, .587, .114);
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(t, 0) - 1; vec3 c = texelFetch(t, p, 0).rgb; float y = dot(c, LUMA), sy = y, wy = 1., wc = 1.; vec3 sc = c - y, c0 = sc;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    if (i == 0 && j == 0) continue; vec3 q = texelFetch(t, clamp(p + ivec2(i, j) * uStep, ivec2(0), last), 0).rgb; float qy = dot(q, LUMA), dy = (qy - y) / uTol.x; vec3 qc = q - qy, d = (qc - c0) / uTol.y;
    float k = max(0., 1. - dy * dy); k *= k; sy += qy * k; wy += k;
    float m = max(0., 1. - dot(d, d)) * max(0., 1. - dy * dy * .08); m *= m; sc += qc * m; wc += m;
  }
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; o = vec4(vec3(sy / wy) + sc / wc + n * uDither, 1.);
}`;
// distance between taps in texels, then the largest difference that counts as error, in steps of the file: in brightness, where the file is
// exact and grooves and soft shadows live, and in colour, which it stores at half the size and coarsely
const PASSES = [[1, 2.6, 9], [2, 2.3, 8], [4, 2, 7], [8, 1.6, 5]];
const TEN = { format: THREE.RGBAFormat, type: 'UNSIGNED_INT_2_10_10_10_REV', internalFormat: 'RGB10_A2', depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };

export class Refiner {
  constructor(renderer) {
    this.renderer = renderer; this.u = { t: { value: null }, uStep: { value: 1 }, uTol: { value: new THREE.Vector2() }, uDither: { value: 0 } }; this.cam = new THREE.Camera(); this.scene = new THREE.Scene(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: FRAG, uniforms: this.u, depthTest: false, depthWrite: false })); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  /** Takes an 8-bit texture, gives back the better one and throws the first away. */
  run(source) {
    const r = this.renderer, { width, height } = source.image, before = r.getRenderTarget(), auto = r.autoClear, a = new THREE.WebGLRenderTarget(width, height, TEN), b = new THREE.WebGLRenderTarget(width, height, TEN); let from = source, to = a; r.autoClear = false;
    PASSES.forEach(([step, light, colour], i) => { this.u.t.value = from; this.u.uStep.value = step; this.u.uTol.value.set(light / 255, colour / 255); this.u.uDither.value = i === PASSES.length - 1 ? 1 / 1023 : 0; r.setRenderTarget(to); r.render(this.scene, this.cam); from = to.texture; to = to === a ? b : a; });
    r.setRenderTarget(before); r.autoClear = auto; const done = to === a ? b : a; to.dispose(); source.dispose(); source.image.close?.(); done.texture.addEventListener('dispose', () => done.dispose()); return done.texture;
  }
}
