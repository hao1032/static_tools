import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three.js';
import { fitCamera, indexSurface, pickSurface, surfaceOrbit, zoomCamera } from '../orbit.js';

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
    const rotate = surfaceOrbit(camera, target, hit.point);
    const expected = hit.point.clone().project(camera);
    for (const [dx, dy] of [[10, 5], [0, 100], [100, -80], [-30, -70]]) {
      rotate(dx, dy, 200);
      const actual = hit.point.clone().project(camera);
      assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < 1e-9);
      assert.ok(Math.abs(camera.worldToLocal(target.clone()).z + 20) < 1e-9);
    }
  });

  test((perspective ? '透视' : '正交') + '浮雕连续翻转越过上下极点，放大和切换支点后深度仍在裁剪范围内', () => {
    const camera = perspective
      ? new T.PerspectiveCamera(38, 1.5)
      : new T.OrthographicCamera(-18, 18, 12, -12);
    const box = new T.Box3(new T.Vector3(), new T.Vector3(11.74, 3.5, 18.26));
    const center = box.getCenter(new T.Vector3());
    const span = box.min.distanceTo(box.max);
    fitCamera(camera, center, span, box, new T.Vector3(0, -1, 0));
    const start = camera.quaternion.clone();
    const rotate = surfaceOrbit(camera, center);
    for (let i = 0; i < 8; i++) {
      const previous = camera.quaternion.clone();
      rotate(0, 50, 400);
      assert.ok(Math.abs(previous.angleTo(camera.quaternion) - Math.PI / 4) < 1e-9);
    }
    assert.ok(start.angleTo(camera.quaternion) < 1e-7);
    for (let i = 0; i < 4; i++) {
      const pivot = i % 2 ? box.min : box.max;
      const flip = surfaceOrbit(camera, center, pivot, box);
      for (let step = 0; step < 8; step++) {
        flip(0, 25, 400);
        for (let j = 0; j < 8; j++) {
          const corner = box.getCenter(new T.Vector3());
          for (let axis = 0; axis < 3; axis++) {
            corner.setComponent(axis, (j & (1 << axis) ? box.max : box.min).getComponent(axis));
          }
          const { x, y, z } = corner.project(camera);
          assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1);
        }
      }
    }
    zoomCamera(camera, 20);
    for (let i = 0; i < 40; i++) {
      surfaceOrbit(camera, center, i % 2 ? box.min : box.max)(17, 123, 400);
      const depth = -camera.worldToLocal(center.clone()).z;
      assert.ok(depth - span / 2 > camera.near);
      assert.ok(depth + span / 2 < camera.far);
    }
  });
}

test('大网格加速拾取与原始求交一致，支持平面及跨分区三角形', () => {
  const camera = new T.OrthographicCamera(-10, 10, 5, -5, 0.1, 100);
  camera.position.z = 20;
  const geometry = new T.PlaneGeometry(16, 8, 250, 200);
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide }));
  const original = geometry.index.array.slice();
  const samples = [event, { ...event, clientX: 78 }, { ...event, clientX: 21 }];
  const expected = samples.map((e) => pickSurface(e, camera, [mesh])?.point);
  indexSurface(mesh);
  assert.notEqual(mesh.raycast, T.Mesh.prototype.raycast);
  for (const [j, e] of samples.entries()) {
    assert.deepEqual(pickSurface(e, camera, [mesh])?.point, expected[j]);
  }
  assert.deepEqual(geometry.index.array, original);
  camera.near = 21;
  camera.updateProjectionMatrix();
  assert.equal(pickSurface(event, camera, [mesh]), undefined);
});
