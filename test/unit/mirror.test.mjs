// The mirrored camera: what stands above the floor keeps its place in the picture, what hangs below it is cut off.
import * as THREE from 'three'; import { clipAtFloor, mirrorPose } from '../../src/render/pipeline.js';
let seed = 7, bad = 0, seen = 0; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a); }, V = () => new THREE.Vector4();
for (let k = 0; k < 400; k++) {
  const cam = new THREE.PerspectiveCamera(rnd(50, 95), rnd(.5, 2.4), .05, 420), m = new THREE.PerspectiveCamera(); cam.position.set(rnd(-9, 9), rnd(.6, 1.8), rnd(-9, 9)); cam.rotation.set(rnd(-1.4, 1.4), rnd(-3, 3), rnd(-.02, .02), 'YXZ'); cam.updateMatrixWorld(true);
  mirrorPose(cam, m); const plain = m.projectionMatrix.clone(); clipAtFloor(m);
  for (let i = 0; i < 60; i++) {
    const w = V().set(rnd(-60, 60), rnd(-3, 9), rnd(-60, 60), 1), up = w.clone().setY(-w.y).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix), p = w.clone().applyMatrix4(m.matrixWorldInverse), A = p.clone().applyMatrix4(plain), B = p.clone().applyMatrix4(m.projectionMatrix);
    if (Math.abs(A.w - up.w) > 1e-6 || Math.abs(Math.abs(A.x) - Math.abs(up.x)) > 1e-6) bad++;                                    // a point and its mirror image meet in the same pixel
    if (!(A.w > 0 && Math.abs(A.x) < A.w && Math.abs(A.y) < A.w && Math.abs(A.z) < A.w)) continue; seen++;
    if (Math.abs(A.x - B.x) + Math.abs(A.y - B.y) + Math.abs(A.w - B.w) > 1e-6) bad++; if ((Math.abs(B.z) <= B.w * 1.00001) !== (w.y > -.01) && Math.abs(w.y + .01) > 1e-3) bad++;
  }
}
console.log(bad || seen < 1000 ? `mirror: ${bad} wrong of ${seen}` : 'mirror ok'); process.exit(bad || seen < 1000 ? 1 : 0);
