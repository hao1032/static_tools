import * as T from './vendor/three.js';
import { pickSurface } from './orbit.js';

export function updateSelection(current, hits, toggle) {
  if (!toggle) return new Set(hits);
  const next = new Set(current);
  for (const index of hits) {
    if (!next.delete(index)) next.add(index);
  }
  return next;
}

export function selectionRect(rect, start, end, dragging) {
  const x = start.clientX - rect.left;
  const y = start.clientY - rect.top;
  const endX = T.MathUtils.clamp(end.clientX - rect.left, 0, rect.width);
  const endY = T.MathUtils.clamp(end.clientY - rect.top, 0, rect.height);
  if (!dragging && Math.hypot(endX - x, endY - y) < 4) return;
  const left = Math.floor(Math.min(x, endX));
  const top = Math.floor(Math.min(y, endY));
  const width = Math.max(1, Math.ceil(Math.max(x, endX)) - left);
  const height = Math.max(1, Math.ceil(Math.max(y, endY)) - top);
  return { left, top, width, height };
}

// Render just the rectangle with a unique RGB value per part. The depth
// buffer excludes occluded parts, and holes remain empty even in wireframe.
function pickBox({ renderer, camera, meshes }, rect, { left, top, width, height }) {
  const view = camera.clone();
  view.setViewOffset(rect.width, rect.height, left, top, width, height);
  const scene = new T.Scene();
  meshes.forEach((mesh, j) => {
    if (!mesh.visible) return;
    const material = new T.MeshBasicMaterial({ side: T.DoubleSide });
    material.color.setHex(j + 1, T.LinearSRGBColorSpace);
    const part = new T.Mesh(mesh.geometry, material);
    part.matrixAutoUpdate = false;
    part.matrix.copy(mesh.matrixWorld);
    scene.add(part);
  });
  const target = new T.WebGLRenderTarget(width, height);
  const previous = renderer.getRenderTarget();
  const pixels = new Uint8Array(width * height * 4);
  try {
    renderer.setRenderTarget(target);
    renderer.render(scene, view);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
    for (const part of scene.children) part.material.dispose();
  }
  const hits = new Set();
  for (let i = 0; i < pixels.length; i += 4) {
    const id = (pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2];
    if (id) hits.add(id - 1);
  }
  return hits;
}

export function beginSelection(start, pane, select) {
  pane.cancelSelection?.();
  const canvas = start.currentTarget;
  const rect = canvas.getBoundingClientRect();
  const toggle = start.ctrlKey || start.metaKey;
  const frame = document.createElement('div');
  frame.className = 'selection-rect';
  frame.hidden = true;
  pane.host.append(frame);
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  canvas.setPointerCapture(start.pointerId);
  function cancel() {
    listeners.abort();
    frame.remove();
    if (canvas.hasPointerCapture(start.pointerId)) canvas.releasePointerCapture(start.pointerId);
    pane.cancelSelection = null;
  }
  pane.cancelSelection = cancel;
  function update(e) {
    const box = selectionRect(rect, start, e, !frame.hidden);
    if (!box) return;
    frame.hidden = false;
    for (const [name, value] of Object.entries(box)) frame.style[name] = value + 'px';
    return box;
  }
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId === start.pointerId) update(e);
  }, options);
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId !== start.pointerId) return;
    const box = update(e);
    cancel();
    if (box) select(pickBox(pane, rect, box), toggle);
    else {
      const hit = pickSurface(e, pane.camera, pane.meshes);
      select(hit ? [pane.meshes.indexOf(hit.object)] : [], toggle);
    }
  }, options);
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => {
      if (e.pointerId === start.pointerId) cancel();
    }, options);
  }
  window.addEventListener('blur', cancel, options);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel();
  }, options);
}
