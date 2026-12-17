import factory from './vendor/lib3mf.mjs';
import { unzipSync } from './vendor/fflate.js';
import { Matrix4, Vector3 } from './vendor/three.js';
import { unitScale } from './mesh-analysis.js';

const units = ['um', 'mm', 'cm', 'in', 'ft', 'm'];
// The worker owns the module, all Embind handles and its temporary filesystem.
let instance;
async function library() {
  const m = await (instance ||= factory({
    locateFile: (name) => new URL('./vendor/' + name, import.meta.url).href,
  }));
  const wrapper = new m.CWrapper();
  return { m, wrapper, model: wrapper.CreateModel() };
}

function matrix(t) {
  const values = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 3; col++) values.push(t['get_Fields_' + row + '_' + col]());
    values.push(row === 3 ? 1 : 0);
  }
  t.delete();
  return new Matrix4().fromArray(values);
}

// Only the core geometry subset can be round-tripped during simplification.
function checkPackage(bytes) {
  let extended = false,
    size = 0;
  const files = unzipSync(bytes, {
    filter: (entry) => {
      size += entry.originalSize;
      if (size > 512 * 1024 * 1024) throw Error('3MF 解压后超过 512 MiB，建议拆分模型。');
      if (
        !/^(\[Content_Types\]\.xml|_rels\/\.rels|3D\/3dmodel\.model|Metadata\/thumbnail\.png|.*\/)$/i.test(
          entry.name,
        )
      )
        extended = true;
      return /\.model$/i.test(entry.name);
    },
  });
  for (const data of Object.values(files)) {
    const xml = new TextDecoder().decode(data);
    if (
      /\s(?:requiredextensions|pid|pindex|p1|p2|p3|paint_color|(?!xml:lang\b|p:uuid\b|xmlns:)[\w.-]+:[\w.-]+)\s*=/i.test(
        xml,
      ) ||
      /<(?:[\w.-]+:|basematerials\b|metadatagroup\b)|\btype\s*=\s*["'](?:modifier|support|other|solidsupport)["']|(?:slic3r|prusaslicer|bambustudio|orcaslicer):/i.test(
        xml,
      )
    )
      extended = true;
  }
  return extended;
}

export async function read3mf(bytes) {
  const extended = checkPackage(bytes);
  const { m, model } = await library();
  m.FS.writeFile('/input.3mf', bytes);
  const reader = model.QueryReader('3mf');
  reader.ReadFromFile('/input.3mf');
  const unit = units[model.GetUnit().value],
    parts = [];
  const pos = new Vector3();
  function visit(obj, transform, path, depth) {
    if (depth > 64 || parts.length > 10000) throw Error('装配层级或零件数量过多。');
    const name = obj.GetName() || '零件 ' + (parts.length + 1);
    const id = obj.GetResourceID();
    if (obj.IsComponentsObject()) {
      const group = model.GetComponentsObjectByID(id);
      for (let j = 0; j < group.GetComponentCount(); j++) {
        const child = group.GetComponent(j);
        visit(
          child.GetObjectResource(),
          transform.clone().multiply(matrix(child.GetTransform())),
          [...path, name],
          depth + 1,
        );
      }
    } else if (obj.IsMeshObject()) {
      const mesh = model.GetMeshObjectByID(id);
      const p = new Float32Array(3 * mesh.GetVertexCount()),
        i = new Uint32Array(3 * mesh.GetTriangleCount());
      for (let j = 0; j < p.length; j += 3) {
        const v = mesh.GetVertex(j / 3);
        pos
          .set(v.get_Coordinates0(), v.get_Coordinates1(), v.get_Coordinates2())
          .applyMatrix4(transform)
          .toArray(p, j);
        v.delete();
      }
      const mirror = transform.determinant() < 0;
      for (let j = 0; j < i.length; j += 3) {
        const t = mesh.GetTriangle(j / 3);
        i[j] = t.get_Indices0();
        i[j + (mirror ? 2 : 1)] = t.get_Indices1();
        i[j + (mirror ? 1 : 2)] = t.get_Indices2();
        t.delete();
      }
      parts.push({ name, path, p, i });
    } else throw Error('此 3MF 包含非网格对象。');
  }
  const build = model.GetBuildItems();
  while (build.MoveNext()) {
    const item = build.GetCurrent();
    visit(item.GetObjectResource(), matrix(item.GetObjectTransform()), [], 0);
  }
  return { parts, unit, extended: extended || !!reader.GetWarningCount() };
}

export async function write3mf(parts, unit) {
  const { m, wrapper, model } = await library();
  model.SetUnit(m.eModelUnit.values[units.indexOf(unit)]);
  const pos = new m.sPosition(),
    tri = new m.sTriangle();
  for (const { p, i, name } of parts) {
    const mesh = model.AddMeshObject();
    mesh.SetName(name);
    for (let j = 0; j < p.length; j += 3) {
      pos.set_Coordinates0(p[j] / unitScale[unit]);
      pos.set_Coordinates1(p[j + 1] / unitScale[unit]);
      pos.set_Coordinates2(p[j + 2] / unitScale[unit]);
      mesh.AddVertex(pos);
    }
    for (let j = 0; j < i.length; j += 3) {
      tri.set_Indices0(i[j]);
      tri.set_Indices1(i[j + 1]);
      tri.set_Indices2(i[j + 2]);
      mesh.AddTriangle(tri);
    }
    model.AddBuildItem(mesh, wrapper.GetIdentityTransform());
  }
  const writer = model.QueryWriter('3mf');
  writer.SetDecimalPrecision(9);
  writer.WriteToFile('/output.3mf');
  return m.FS.readFile('/output.3mf');
}
