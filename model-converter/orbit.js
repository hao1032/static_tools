import { Raycaster, Vector2, Vector3 } from './vendor/three.js';

export function pickSurface(event, camera, meshes) {
  const rect = event.currentTarget.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const pointer = new Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    1 - ((event.clientY - rect.top) / rect.height) * 2,
  );
  camera.updateMatrixWorld();
  const ray = new Raycaster();
  ray.setFromCamera(pointer, camera);
  // Ray distances are measured along the picking ray, clipping planes along camera Z.
  const depth = -ray.ray.direction.dot(new Vector3().setFromMatrixColumn(camera.matrixWorld, 2));
  ray.near = camera.near / depth;
  ray.far = camera.far / depth;
  return ray.intersectObjects(meshes.filter((mesh) => mesh.visible), false)[0];
}

export function surfaceOrbit(camera, target, point) {
  // OrbitControls looks at the screen centre. Preserve the off-centre hit's
  // camera-space coordinates by translating the camera and its target together.
  const local = camera.worldToLocal(point.clone());
  const offset = new Vector3();
  return () => {
    offset.copy(local).applyQuaternion(camera.quaternion).add(camera.position);
    offset.subVectors(point, offset);
    camera.position.add(offset);
    target.add(offset);
    camera.updateMatrixWorld();
  };
}
