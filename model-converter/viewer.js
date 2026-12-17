import * as T from './vendor/three.js';
import { bounds } from './mesh-analysis.js';
import { pickSurface, surfaceOrbit } from './orbit.js';
import { beginSelection } from './selection.js';
import { bindOptions, preference, remember } from './preferences.js';

const $ = (id) => document.getElementById(id);
const directions = [
  [1, -1, 0.85],
  [0, -1, 0],
  [1, 0, 0],
  [0, -0.000001, 1],
];
let panes = [],
  orthographic = preference('orthographic', true),
  style = preference('style', 0, [0, 1, 2]),
  syncing = false;
let visible = [],
  selected = new Set(),
  onSelect;
const tint = new T.Color('#49b9ae');

// OrbitControls listens on the canvas itself. Keep its pointer events, but
// suppress compatibility mouse events and bubbling to page-level gestures.
function containRightDrag(event) {
  if (event.button !== 2 && !(event.buttons & 2)) return;
  if (event.cancelable) event.preventDefault();
  event.stopPropagation();
}

class Pane {
  constructor(host) {
    this.host = host;
    const renderer = (this.renderer = new T.WebGLRenderer({ alpha: true, antialias: true }));
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.append(renderer.domElement);
    for (const type of [
      'pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'contextmenu', 'auxclick',
    ]) {
      renderer.domElement.addEventListener(type, containRightDrag);
    }
    this.scene = new T.Scene();
    this.scene.add(new T.HemisphereLight(0xffffff, 0xc3d5ee, 1.65));
    const key = new T.DirectionalLight(0xfff5e4, 2.5);
    key.position.set(3, -4, 7);
    const rim = new T.DirectionalLight(0xcae6ff, 1.25);
    rim.position.set(-4, 2, 1);
    this.scene.add(key, rim);
    this.group = new T.Group();
    this.scene.add(this.group);
    this.label = document.createElement('span');
    this.label.className = 'caption';
    host.append(this.label);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    renderer.domElement.addEventListener('pointerdown', (e) => {
      this.anchor = null;
      if (e.pointerType === 'touch' || e.button !== 0 || e.shiftKey) return;
      if (onSelect && !e.altKey) {
        // Claim the gesture before OrbitControls registers its drag listeners.
        e.stopImmediatePropagation();
        beginSelection(e, this, onSelect);
        return;
      }
      if (e.ctrlKey || e.metaKey) return;
      const hit = pickSurface(e, this.camera, this.meshes);
      if (hit) this.anchor = surfaceOrbit(this.camera, this.controls.target, hit.point);
    });
    renderer.domElement.ondblclick = (e) => {
      if (onSelect) return;
      const hit = pickSurface(e, this.camera, this.meshes);
      if (hit) this.fit(new T.Box3().setFromObject(hit.object));
    };
  }
  clear() {
    this.group.traverse((obj) => {
      obj.geometry?.dispose();
      obj.material?.dispose();
    });
    this.group.clear();
  }
  set(parts, caption) {
    this.label.hidden = !caption;
    this.label.textContent = caption;
    if (this.parts === parts) return;
    this.parts = parts;
    this.clear();
    const { min, max } = bounds(parts);
    this.box = new T.Box3(new T.Vector3(...min), new T.Vector3(...max));
    const center = this.box.getCenter(new T.Vector3());
    this.span = this.box.getSize(new T.Vector3()).length() || 1;
    this.meshes = parts.map(({ p, i, color }) => {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(p, 3));
      geo.setIndex(new T.BufferAttribute(i, 1));
      const base = color ? new T.Color().fromArray(color) : new T.Color('#7b9fb1');
      const solid = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({
          color: base,
          flatShading: true,
          side: T.DoubleSide,
          roughness: 0.64,
          metalness: 0.15,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        }),
      );
      solid.userData.base = base;
      const wire = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x21465b, wireframe: true }));
      solid.add(wire);
      this.group.add(solid);
      return solid;
    });
    this.grid = new T.GridHelper(this.span * 2, 32, 0xa2b9bb, 0xc8d8dc);
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.set(center.x, center.y, min[2] - this.span * 0.008);
    this.axes = new T.AxesHelper(this.span * 0.19);
    this.axes.position.copy(this.box.min);
    this.frame = new T.Box3Helper(this.box, 0x148576);
    this.group.add(this.grid, this.axes, this.frame);
    this.project(false);
    this.appearance();
  }
  project(keepDirection = true) {
    this.cancelSelection?.();
    this.anchor = null;
    const dir = keepDirection ? this.camera?.position.clone().sub(this.controls.target).normalize() : null;
    this.controls?.dispose();
    const near = this.span / 10000,
      far = this.span * 500;
    const camera = (this.camera = orthographic
      ? new T.OrthographicCamera(-1, 1, 1, -1, near, far)
      : new T.PerspectiveCamera(38, 1, near, far));
    camera.up.set(0, 0, 1);
    this.controls = new T.OrbitControls(camera, this.renderer.domElement);
    this.controls.addEventListener('end', () => {
      this.anchor = null;
    });
    this.controls.addEventListener('change', () => {
      if (!syncing) this.anchor?.();
      this.change();
    });
    this.resize();
    this.fit(this.box, dir);
  }
  resize() {
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h || !this.camera) return;
    this.renderer.setSize(w, h, false);
    const aspect = (this.aspect = w / h);
    const half = (this.span * 0.56) / Math.min(aspect, 1);
    Object.assign(this.camera, {
      aspect,
      left: -half * aspect,
      right: half * aspect,
      top: half,
      bottom: -half,
    });
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  fit(box = this.box, dir) {
    const cam = this.camera,
      controls = this.controls;
    const size = box.getSize(new T.Vector3()).length() || this.span;
    const direction = dir || new T.Vector3(...directions[$('view').selectedIndex]);
    controls.target.copy(box.getCenter(new T.Vector3()));
    cam.position
      .copy(direction)
      .normalize()
      .multiplyScalar(orthographic ? this.span * 2 : (size * 1.65) / Math.min(this.aspect || 1, 1))
      .add(controls.target);
    cam.zoom = orthographic ? this.span / size : 1;
    cam.updateProjectionMatrix();
    controls.update();
    this.change();
  }
  appearance() {
    this.meshes.forEach((mesh, j) => {
      mesh.visible = visible[j] !== false;
      mesh.material.visible = style !== 1;
      mesh.material.color.copy(selected.has(j) ? tint : mesh.userData.base);
      mesh.children[0].visible = style !== 0;
      mesh.children[0].material.color.set(selected.has(j) ? 0x078276 : 0x21465b);
    });
    this.grid.visible = $('grid').checked;
    this.axes.visible = $('axis').checked;
    this.frame.visible = $('box').checked;
    this.draw();
  }
  draw() {
    this.renderer.render(this.scene, this.camera);
  }
  change() {
    this.draw();
    if (syncing || !$('sync').checked) return;
    syncing = true;
    try {
      for (const other of panes) {
        if (other === this || !other.camera || other.camera.type !== this.camera.type) continue;
        other.controls.target.copy(this.controls.target);
        other.camera.position.copy(this.camera.position);
        other.camera.zoom = this.camera.zoom;
        other.camera.updateProjectionMatrix();
        other.controls.update();
        other.draw();
      }
    } finally {
      syncing = false;
    }
  }
  dispose() {
    this.cancelSelection?.();
    this.observer.disconnect();
    this.controls.dispose();
    this.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.host.remove();
  }
}
export function show(models, flags, indices, select) {
  visible = flags;
  selected = indices;
  onSelect = select;
  while (panes.length > models.length) panes.pop().dispose();
  for (const [j, { parts, caption }] of models.entries()) {
    if (!panes[j]) {
      const host = document.createElement('div');
      host.className = 'pane';
      $('views').append(host);
      try {
        panes.push(new Pane(host));
      } catch {
        host.remove();
        $('selectionTips').hidden = true;
        $('tips').hidden = false;
        $('tips').textContent = '当前设备无法开启 WebGL 预览，仍可转换和压缩。';
        return;
      }
    }
    panes[j].cancelSelection?.();
    panes[j].host.classList.toggle('selecting', !!onSelect);
    panes[j].set(parts, caption);
    panes[j].appearance();
  }
}
function reset() {
  for (const pane of panes) pane.fit();
}
bindOptions('view', 'grid', 'axis', 'box', 'sync', 'display');
$('projection').textContent = orthographic ? '正交' : '透视';
$('resetView').onclick = () => {
  $('view').selectedIndex = 0;
  remember({ view: $('view').value });
  reset();
};
$('view').onchange = reset;
$('projection').onclick = () => {
  orthographic = !orthographic;
  remember({ orthographic });
  $('projection').textContent = orthographic ? '正交' : '透视';
  panes.forEach((p) => p.project());
};
$('sync').onchange = () => panes[0]?.change();
for (const id of ['grid', 'axis', 'box']) $(id).onchange = () => panes.forEach((p) => p.appearance());
[...$('style').children].forEach((b, i) => {
  b.setAttribute('aria-pressed', style === i);
  b.onclick = () => {
    style = i;
    remember({ style });
    for (const btn of $('style').children) btn.setAttribute('aria-pressed', btn === b);
    panes.forEach((p) => p.appearance());
  };
});
$('fullscreen').onclick = () =>
  document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen();
document.addEventListener('pointerdown', (e) => {
  if (!$('layers').contains(e.target)) $('layers').open = false;
});
