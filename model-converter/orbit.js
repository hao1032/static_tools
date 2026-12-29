import { Box3, MathUtils, Raycaster, Vector2, Vector3 } from './vendor/three.js';

// Bin large, static preview meshes by the first vertex of each triangle.
// Bounds include all three vertices, so even faces spanning bins are pickable.
export function indexSurface(mesh) {
  const geometry = mesh.geometry;
  const indices = geometry.index.array;
  if (indices.length < 300000) return;
  geometry.computeBoundingBox();
  const positions = geometry.attributes.position;
  const bins = new Array(16 ** 3);
  const next = new Int32Array(indices.length / 3);
  const vertex = new Vector3(), relative = new Vector3();
  const size = geometry.boundingBox.getSize(new Vector3());
  const cell = (x, extent) => MathUtils.clamp(Math.floor((x * 16) / (extent || 1)), 0, 15);
  for (let i = 0; i < indices.length; i += 3) {
    vertex.fromBufferAttribute(positions, indices[i]);
    relative.subVectors(vertex, geometry.boundingBox.min);
    const key = cell(relative.x, size.x) + 16 * cell(relative.y, size.y) + 256 * cell(relative.z, size.z);
    const bin = (bins[key] ??= { box: new Box3(), head: -1 });
    next[i / 3] = bin.head;
    bin.head = i;
    bin.box.expandByPoint(vertex);
    bin.box.expandByPoint(vertex.fromBufferAttribute(positions, indices[i + 1]));
    bin.box.expandByPoint(vertex.fromBufferAttribute(positions, indices[i + 2]));
  }
  const occupied = bins.filter(Boolean);
  // Preview positions are in world coordinates and both sides are visible.
  mesh.raycast = ({ ray, near, far }, hits) => {
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3();
    let nearest;
    for (const { box, head } of occupied) {
      if (!ray.intersectsBox(box)) continue;
      for (let i = head; i >= 0; i = next[i / 3]) {
        a.fromBufferAttribute(positions, indices[i]);
        b.fromBufferAttribute(positions, indices[i + 1]);
        c.fromBufferAttribute(positions, indices[i + 2]);
        if (!ray.intersectTriangle(a, b, c, false, hit)) continue;
        const distance = ray.origin.distanceTo(hit);
        if (distance < near || distance > far) continue;
        far = distance;
        nearest = { distance, point: hit.clone(), object: mesh };
      }
    }
    if (nearest) hits.push(nearest);
  };
}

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

// Keep the model centre at a fixed depth even across successive off-centre
// drags. In perspective the lateral offset must scale with the hit's depth.
export function surfaceOrbit(camera, center, point, box) {
  const distance = -camera.worldToLocal(center.clone()).z;
  const local = point ? camera.worldToLocal(point.clone()) : new Vector3(0, 0, -distance);
  const pivot = point || camera.localToWorld(local.clone());
  const offset = new Vector3();
  const keepInFrame = box && camera.zoom <= 1 && frameOffset(camera, box).length() < distance * 1e-8;
  return (dx, dy, height) => {
    const length = Math.hypot(dx, dy);
    if (!length || !height) return;
    // Rotate about screen axes, including through the top and bottom views.
    camera.rotateOnAxis(offset.set(-dy, -dx, 0).normalize(), (2 * Math.PI * length) / height);
    camera.quaternion.normalize();
    const back = offset.set(0, 0, 1).applyQuaternion(camera.quaternion);
    const depth = distance + center.dot(back) - pivot.dot(back);
    const scale = camera.isPerspectiveCamera ? depth / -local.z : 1;
    offset.set(local.x * scale, local.y * scale, -depth).applyQuaternion(camera.quaternion);
    camera.position.subVectors(pivot, offset);
    camera.updateMatrixWorld();
    if (keepInFrame) {
      camera.position.add(frameOffset(camera, box).applyQuaternion(camera.quaternion));
      camera.updateMatrixWorld();
    }
  };
}

// At full view, move only as far as needed to keep every corner on screen.
// Each corner constrains the allowed camera translation at its own depth.
function frameOffset(camera, { min, max }) {
  const projection = camera.projectionMatrix.elements;
  const corner = new Vector3();
  let left = -Infinity, right = Infinity, bottom = -Infinity, top = Infinity;
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
    corner.applyMatrix4(camera.matrixWorldInverse);
    const depth = camera.isPerspectiveCamera ? -corner.z : 1;
    const w = (0.98 * depth) / projection[0], h = (0.98 * depth) / projection[5];
    left = Math.max(left, corner.x - w);
    right = Math.min(right, corner.x + w);
    bottom = Math.max(bottom, corner.y - h);
    top = Math.min(top, corner.y + h);
  }
  return new Vector3(MathUtils.clamp(0, left, right), MathUtils.clamp(0, bottom, top), 0);
}

export function fitCamera(camera, center, span, box, direction) {
  const size = box.getSize(new Vector3()).length() || span;
  const distance = camera.isPerspectiveCamera ? (1.65 * span) / Math.min(camera.aspect, 1) : 2 * span;
  if (direction) {
    camera.up.set(0, 0, 1);
    camera.position.copy(direction);
    camera.lookAt(0, 0, 0);
  }
  const focus = box.getCenter(new Vector3());
  const back = new Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
  const depth = distance + center.dot(back) - focus.dot(back);
  camera.position.copy(focus).addScaledVector(back, depth);
  camera.zoom = (span / size) * (camera.isPerspectiveCamera ? depth / distance : 1);
  camera.near = Math.max(span * 0.01, distance - span * 1.6);
  camera.far = distance + span * 1.6;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// Use optical zoom for both projections. Dollying into a thin relief can
// put the eye inside it as soon as the long edge turns towards the camera.
export function zoomCamera(camera, factor) {
  camera.zoom = MathUtils.clamp(camera.zoom * factor, 0.01, 1e6);
  camera.updateProjectionMatrix();
}

function pan(camera, center, dx, dy, height) {
  const extent = camera.isPerspectiveCamera
    ? -2 * camera.worldToLocal(center.clone()).z * Math.tan(MathUtils.degToRad(camera.fov / 2))
    : camera.top - camera.bottom;
  const offset = new Vector3(-dx, dy, 0).applyQuaternion(camera.quaternion);
  camera.position.addScaledVector(offset, extent / (height * camera.zoom));
  camera.updateMatrixWorld();
}

export function bindNavigation(canvas, pane) {
  canvas.style.touchAction = 'none';
  const pointers = new Map();
  let rotate;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button > 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    rotate = null;
    if (pointers.size === 1 && e.button === 0 && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      const hit = pickSurface(e, pane.camera, pane.meshes);
      rotate = surfaceOrbit(pane.camera, pane.center, hit?.point, pane.box);
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !canvas.clientHeight) return;
    const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY;
    if (!dx && !dy) return;
    const { camera, center } = pane;
    if (pointers.size === 2) {
      const other = [...pointers.values()].find((p) => p !== prev);
      const gap = (p) => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
      if (gap(prev) && gap(e)) zoomCamera(camera, gap(e) / gap(prev));
      pan(camera, center, dx / 2, dy / 2, canvas.clientHeight);
    } else if (pointers.size === 1) {
      if (rotate) rotate(dx, dy, canvas.clientHeight);
      else if (e.buttons & 4) zoomCamera(camera, Math.pow(0.95, dy / 100));
      else pan(camera, center, dx, dy, canvas.clientHeight);
    }
    pointers.set(e.pointerId, e);
    pane.change();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => {
      if (pointers.delete(e.pointerId)) rotate = null;
    });
  }
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (pointers.size) return;
    zoomCamera(pane.camera, Math.pow(0.95, e.deltaY / (100 * (window.devicePixelRatio | 0))));
    pane.change();
  }, { passive: false });
  return () => {
    pointers.clear();
    rotate = null;
  };
}
