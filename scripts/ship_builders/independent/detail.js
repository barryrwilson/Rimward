import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

// Decimate each solid in isolation so a repair plate is never welded to
// the panel under it, nor a moving part to its bearing.
function simplify({ g, dims }, level) {
  const cost = g.index.count / 3;

  const density = g.userData.fineDetail ? [280, 130, 78, 54] : [850, 260, 98, 54];
  const target = Math.max(12, Math.ceil(dims[0] * density[level]));
  if (target >= cost) return g;
  const { position, normal } = g.attributes;
  // The three stacked crane bearings have shallow overlap. Preserve four
  // opposing points on each mating face as their bevels simplify away.
  const lock = new Uint8Array(position.count);
  if (/^(Gantry base|Slew ring|Slew hub)/.test(g.name)) {
    const center = g.boundingBox.getCenter(new T.Vector3());
    for (let i = 0; i < lock.length; i++) {
      if (Math.abs(position.getX(i) - center.x) < .0001 ||
          Math.abs(position.getZ(i) - center.z) < .0001) lock[i] = 1;
    }
  }
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(g.index.array), position.array, 3, normal.array, 3, [.006, .006, .006],
    lock, target * 3, [g.userData.fineDetail ? .016 : .005, .025, .09, .18][level], ['Permissive'],
  );
  if (!index.length || index.length >= g.index.count) return g;
  const [remap, count] = MeshoptSimplifier.compactMesh(index);
  const geo = new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(index, 1));
  for (const [name, { array, itemSize }] of Object.entries(g.attributes)) {
    const out = new Float32Array(count * itemSize);
    for (let i = 0; i < remap.length; i++) {
      if (remap[i] >= count) continue;
      for (let j = 0; j < itemSize; j++) out[itemSize * remap[i] + j] = array[itemSize * i + j];
    }
    geo.setAttribute(name, new T.BufferAttribute(out, itemSize));
  }
  return geo;
}

function facets(geo) {
  const points = geo.attributes.position;
  const triangles = [];
  for (let i = 0; i < geo.index.count; i += 3) {
    const t = new T.Triangle().setFromAttributeAndIndices(points, ...geo.index.array.subarray(i, i + 3));
    triangles.push({ t, box: new T.Box3().setFromPoints([t.a, t.b, t.c]) });
  }
  return triangles;
}

const ray = new T.Ray(), hit = new T.Vector3();
function intersects(a, b, tolerance) {
  if (b.closestPointToPoint(a.a, hit).distanceToSquared(a.a) < tolerance ||
      b.closestPointToPoint(a.b, hit).distanceToSquared(a.b) < tolerance ||
      b.closestPointToPoint(a.c, hit).distanceToSquared(a.c) < tolerance) return true;
  function crosses(u, v) {
    ray.origin.copy(u);
    ray.direction.subVectors(v, u);
    return ray.intersectTriangle(b.a, b.b, b.c, false, hit) &&
      hit.distanceToSquared(u) <= ray.direction.lengthSq();
  }
  return crosses(a.a, a.b) || crosses(a.b, a.c) || crosses(a.c, a.a);
}

function touches(a, b, tolerance) {
  for (const x of a.faces) {
    if (!x.box.intersectsBox(b.box)) continue;
    for (const y of b.faces) {
      if (!x.box.intersectsBox(y.box)) continue;
      if (intersects(x.t, y.t, tolerance) || intersects(y.t, x.t, tolerance)) return true;
    }
  }
  return false;
}

// Build a graph from actual contacts at this detail, then take fittings
// with their chain of supports all the way back to the central hull.
function supports(parts, length) {
  const distance = .04 * 2 / length;
  for (const p of parts) {
    p.faces = facets(p.geo);
    p.box = new T.Box3();
    for (const face of p.faces) {
      face.box.applyMatrix4(p.transform).expandByScalar(distance / 2);
      p.box.union(face.box);
      for (const v of [face.t.a, face.t.b, face.t.c]) v.applyMatrix4(p.transform);
    }
    p.links = [];
  }
  for (let i = 0; i < parts.length; i++) {
    const a = parts[i];
    for (let j = 0; j < i; j++) {
      const b = parts[j];
      if (!a.box.intersectsBox(b.box) || !touches(a, b, distance * distance)) continue;
      a.links.push(b);
      b.links.push(a);
    }
  }
  const root = parts.reduce((a, b) => a.weight > b.weight ? a : b);
  const reached = new Set([root]);
  for (const p of reached) {
    for (const q of p.links) {
      if (reached.has(q)) continue;
      q.support = p;
      reached.add(q);
    }
  }
  return reached;
}

export function selectParts({ pieces, length }, lod, limit) {
  // Narrow tubular details break up when decimated below 80 pixels.
  // Drop these complete fittings, keeping the hull and actual drive bells.
  const options = pieces.filter(p => lod < 2 || !/^(Aft coolant return|Copper retainer|Cooling coil)/.test(p.g.name)).map(p => {
    const geo = simplify(p, lod);
    const cost = geo.index.count / 3;
    let score = p.weight / Math.sqrt(cost);
    if (p.joint) score *= 4;
    if (p.surface) score *= 8;
    if (p.structural) score += 1000;
    if (p.g.userData.priority) score += p.g.userData.priority;
    if (/^(Standby arc|Ignition collar|Radiator hinge|Survey arm|Radar bearing|King pin|Lifting line|Hoist)/.test(p.g.name)) score += 20;
    if (!lod && /^(IN-\d+|[A-Z] +\d+|K18|Argo|Mistral|A06|Donor door)/.test(p.g.name)) score += 10;
    if (/^Retainer\.00[23]$/.test(p.g.name)) score += 1;
    if (/^(Hex screw\.003$|Door marker$|Dog\.001$|Shoe tread\.011$|Search lamp\.011$)/.test(p.g.name)) score += 5;
    return { ...p, geo, cost, score };
  }).sort((a, b) => b.score - a.score);
  const reached = supports(options, length);

  const keep = new Set();
  let left = limit;
  for (const p of options) {
    if (!reached.has(p) || keep.has(p)) continue;
    const chain = [];
    let cost = 0;
    for (let q = p; q && !keep.has(q); q = q.support) {
      chain.push(q);
      cost += q.cost;
    }
    if (cost > left) continue;
    for (const q of chain) keep.add(q);
    left -= cost;
  }
  const packed = [...keep];
  const joints = new Set(packed.map(p => p.joint));
  if (pieces.some(p => !joints.has(p.joint)) || options.some(p => p.structural && !keep.has(p))) {
    throw Error('Missing drive attachment or mechanism at LOD ' + lod);
  }
  return packed;
}
