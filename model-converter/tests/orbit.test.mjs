import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.js';
import { pickSurface, surfaceOrbit } from '../orbit.js';

const event = {
  clientX: 260,
  clientY: 110,
  currentTarget: { getBoundingClientRect: () => ({ left: 20, top: 30, width: 400, height: 200 }) },
};

for (const perspective of [false, true]) {
  test((perspective ? '透视' : '正交') + '旋转时锁定最近可见表面，忽略线框和隐藏零件', () => {
    const camera = perspective
      ? new T.PerspectiveCamera(45, 2, 0.1, 100)
      : new T.OrthographicCamera(-10, 10, 5, -5, 0.1, 100);
    camera.position.z = 20;
    camera.zoom = 1.4;
    camera.updateProjectionMatrix();
    const meshes = [0, 5, 10].map((z) => {
      const mesh = new T.Mesh(new T.BoxGeometry(10, 8, 2));
      mesh.position.z = z;
      mesh.updateMatrixWorld();
      return mesh;
    });
    meshes[2].visible = false;
    meshes[1].material.visible = false; // wireframe-only display still picks the solid surface
    meshes[1].add(meshes[2].clone());
    const hit = pickSurface(event, camera, meshes);
    assert.equal(hit.object, meshes[1]);
    assert.ok(Math.abs(hit.point.z - 6) < 1e-9);
    assert.equal(pickSurface({ ...event, clientX: 21 }, camera, meshes), undefined);
    const target = new T.Vector3();
    const anchor = surfaceOrbit(camera, target, hit.point);
    const expected = hit.point.clone().project(camera);
    for (const angle of [0.1, 0.55, 1.2, -0.8]) {
      camera.position.set(20 * Math.sin(angle), 0, 20 * Math.cos(angle)).add(target);
      camera.lookAt(target);
      anchor();
      assert.ok(hit.point.clone().project(camera).distanceTo(expected) < 1e-9);
      assert.ok(Math.abs(camera.position.distanceTo(target) - 20) < 1e-9);
    }
  });
}
