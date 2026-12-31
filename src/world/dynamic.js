// Things that move or change by themselves: suitcases on the belt, clock hands, casing plates. They use the same surface
// shader as the building, but take their light from the probe grid at their current position instead of from a bake.
import * as THREE from 'three';
import { createSurfaceMaterial } from '../render/surface.js';
import { LAYER } from '../render/pipeline.js';
import { CONTACT_OUT } from '../render/passes.glsl.js';

/** Soft contact shadows: everything here is drawn from below; the closer to the floor, the darker. */
export const contactMaterial = new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  vertexShader: 'out float vH; void main() { vec4 w = modelMatrix * vec4(position, 1.); vH = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `precision highp float; in float vH; layout(location = 0) out vec4 o; void main() { float h = max(vH, 0.); o = ${CONTACT_OUT}; }`,
});

export class DynamicProp {
  /** @param name prop name, or a BufferGeometry from Library.propGeometry-compatible data
   *  opts: { def: ModuleDef whose room it reflects, contact: bool, mirror: bool, emit: number, tint: [r,g,b], side } */
  constructor(lib, name, opts = {}) {
    const v = x => ({ value: x }), geo = typeof name === 'string' ? lib.propGeometry(name) : name, env = opts.def?.envU || lib.anyEnv(); this.lib = lib; this.own = typeof name === 'string'; this.object = new THREE.Group(); this.amb = new Float32Array(18); this.geo = geo;
    this.u = { uUvScale: v(1), uUvOff: v(new THREE.Vector2()), uAmb: v(Array.from({ length: 6 }, () => new THREE.Vector3(.2, .2, .2))), uCellPos: v(new THREE.Vector3()), uAxis: v(new THREE.Vector2(1, 0)), uEmitScale: v(opts.emit ?? 1), uTintMul: v(new THREE.Vector3(...(opts.tint || [1, 1, 1]))), ...env };
    this.mat = createSurfaceMaterial({ DYNAMIC: 1 }, lib.shared, this.u, opts); this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.layers.set(LAYER.WORLD); this.object.add(this.mesh);
    if (opts.mirror !== false) { this.matM = createSurfaceMaterial({ DYNAMIC: 1, MIRROR: 1 }, lib.shared, this.u, opts); this.mirror = new THREE.Mesh(geo, this.matM); this.mirror.layers.set(LAYER.MIRROR); this.object.add(this.mirror); }
    if (opts.contact !== false) { this.contact = new THREE.Mesh(geo, contactMaterial); this.contact.layers.set(LAYER.CONTACT); this.object.add(this.contact); }
    this.tick = Math.floor(Math.random() * 4); this._p = new THREE.Vector3();
  }
  /** Refresh light and reflections from where the object is now. Cheap enough for every few frames. */
  relight(world, force = false) {
    if (!force && (this.tick = (this.tick + 1) & 3)) return; const p = this._p.setFromMatrixPosition(this.object.matrixWorld), c = world.cellAt(p.x, p.z); if (!c) return;
    world.ambientAt(p.x, p.y + .4, p.z, this.amb); for (let i = 0; i < 6; i++) this.u.uAmb.value[i].fromArray(this.amb, i * 3);
    this.u.uCellPos.value.set(c.cx * 24, 0, c.cz * 24); this.u.uAxis.value.set(c.cos, -c.sin); const e = c.def.envU; for (const k of ['tEnvOwn', 'tEnvAcc', 'uBoxMin', 'uBoxMax', 'uEnvPos', 'uEnvMips']) if (this.mat.uniforms[k] !== e[k]) { this.mat.uniforms[k] = e[k]; this.mat.uniformsNeedUpdate = true; }
  }
  set visible(v) { this.object.visible = v; }
  dispose() { this.mat.dispose(); this.matM?.dispose(); if (this.own) this.geo.dispose(); this.object.removeFromParent(); }
}
