import * as THREE from 'three';

// Shared xenobiology sculpting, procedural organic texturing, and living-motion
// toolkit for the Beautiful Ones scratch-redesign review gallery.
// Self-contained: nothing in src/ imports this directory.

const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _tmpC = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _altUp = new THREE.Vector3(1, 0, 0);

// Deterministic hash for organic variation without flicker.
export function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Smooth 2D value noise for organic surface displacement and textures.
export function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

export function fbm2(x, y, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise2(x * freq, y * freq);
    freq *= 2.03;
    amp *= 0.5;
  }
  return val;
}

// ---------- Procedural Canvas Textures (cached once per session) ----------

let _cachedMaps = null;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function getProceduralMaps() {
  if (_cachedMaps) return _cachedMaps;

  // 1. Living tissue vein & cellular bump + emissive map
  const veinEmCanvas = makeCanvas(512, 512);
  const veinEm = veinEmCanvas.getContext('2d');
  veinEm.fillStyle = '#000000';
  veinEm.fillRect(0, 0, 512, 512);

  const veinBumpCanvas = makeCanvas(512, 512);
  const veinBump = veinBumpCanvas.getContext('2d');
  veinBump.fillStyle = '#707070';
  veinBump.fillRect(0, 0, 512, 512);

  // Subtle organic muscle striations in bump map
  for (let i = 0; i < 42; i++) {
    const y0 = (i / 42) * 512;
    veinBump.strokeStyle = i % 2 === 0 ? 'rgba(175,175,175,0.22)' : 'rgba(55,55,55,0.22)';
    veinBump.lineWidth = 3 + (i % 4);
    veinBump.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const y = y0 + Math.sin(x * 0.025 + i * 0.7) * 9 + Math.cos(x * 0.06 - i) * 3;
      if (x === 0) veinBump.moveTo(x, y);
      else veinBump.lineTo(x, y);
    }
    veinBump.stroke();
  }

  // Branching bioluminescent nerve capillaries
  const drawBranch = (ctxEm, ctxBump, x, y, angle, len, width, depth, seed) => {
    if (depth <= 0 || len < 6) return;
    const steps = 6;
    let cx = x;
    let cy = y;
    let ang = angle;
    ctxEm.beginPath();
    ctxEm.moveTo(cx, cy);
    ctxBump.beginPath();
    ctxBump.moveTo(cx, cy);
    for (let s = 1; s <= steps; s++) {
      ang += (hash2(seed + s * 3.1, depth * 7.3) - 0.5) * 0.38;
      cx += Math.cos(ang) * (len / steps);
      cy += Math.sin(ang) * (len / steps);
      ctxEm.lineTo(cx, cy);
      ctxBump.lineTo(cx, cy);
    }
    const alpha = Math.min(0.95, 0.25 + depth * 0.2);
    ctxEm.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctxEm.lineWidth = width;
    ctxEm.lineCap = 'round';
    ctxEm.stroke();

    ctxBump.strokeStyle = `rgba(235,235,235,${alpha * 0.65})`;
    ctxBump.lineWidth = width * 1.6;
    ctxBump.lineCap = 'round';
    ctxBump.stroke();

    // Photophore node at fork
    if (depth <= 2) {
      ctxEm.fillStyle = 'rgba(255,255,255,0.85)';
      ctxEm.beginPath();
      ctxEm.arc(cx, cy, width * 1.15, 0, Math.PI * 2);
      ctxEm.fill();
    }

    const spread = 0.42 + hash2(seed, depth) * 0.28;
    drawBranch(ctxEm, ctxBump, cx, cy, ang - spread, len * 0.7, width * 0.65, depth - 1, seed + 19.7);
    drawBranch(ctxEm, ctxBump, cx, cy, ang + spread, len * 0.68, width * 0.65, depth - 1, seed + 43.3);
  };

  for (let k = 0; k < 14; k++) {
    const startX = (k / 14) * 512;
    const startY = hash2(k, 1.7) * 512;
    drawBranch(veinEm, veinBump, startX, startY, hash2(k, 9.2) * 0.6 - 0.3, 95, 2.4, 3, k * 13.1);
  }

  // Soft photophore dust
  for (let p = 0; p < 120; p++) {
    const px = hash2(p, 2.3) * 512;
    const py = hash2(p, 8.9) * 512;
    const r = 0.7 + hash2(p, 4.1) * 1.8;
    veinEm.fillStyle = `rgba(255,255,255,${0.18 + hash2(p, 5.5) * 0.45})`;
    veinEm.beginPath();
    veinEm.arc(px, py, r, 0, Math.PI * 2);
    veinEm.fill();
  }

  const veinEmTex = new THREE.CanvasTexture(veinEmCanvas);
  veinEmTex.wrapS = THREE.RepeatWrapping;
  veinEmTex.wrapT = THREE.RepeatWrapping;
  veinEmTex.repeat.set(2, 2);

  const veinBumpTex = new THREE.CanvasTexture(veinBumpCanvas);
  veinBumpTex.wrapS = THREE.RepeatWrapping;
  veinBumpTex.wrapT = THREE.RepeatWrapping;
  veinBumpTex.repeat.set(2, 2);

  // 2. Calcareous bone-ivory fibrous growth-ring bump map
  const boneBumpCanvas = makeCanvas(512, 512);
  const boneCtx = boneBumpCanvas.getContext('2d');
  boneCtx.fillStyle = '#888888';
  boneCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const x0 = (i / 90) * 512;
    boneCtx.strokeStyle = i % 3 === 0 ? 'rgba(215,215,215,0.28)' : 'rgba(65,65,65,0.22)';
    boneCtx.lineWidth = 1.5 + (i % 3);
    boneCtx.beginPath();
    for (let y = 0; y <= 512; y += 16) {
      const x = x0 + Math.sin(y * 0.03 + i * 0.5) * 6;
      if (y === 0) boneCtx.moveTo(x, y);
      else boneCtx.lineTo(x, y);
    }
    boneCtx.stroke();
  }
  // Organic coral pores
  for (let i = 0; i < 240; i++) {
    const x = hash2(i, 12.4) * 512;
    const y = hash2(i, 31.7) * 512;
    const r = 1 + hash2(i, 7.1) * 3.5;
    boneCtx.fillStyle = 'rgba(42,42,42,0.22)';
    boneCtx.beginPath();
    boneCtx.ellipse(x, y, r * 0.65, r * 1.4, hash2(i, 1.1) * Math.PI, 0, Math.PI * 2);
    boneCtx.fill();
  }
  const boneBumpTex = new THREE.CanvasTexture(boneBumpCanvas);
  boneBumpTex.wrapS = THREE.RepeatWrapping;
  boneBumpTex.wrapT = THREE.RepeatWrapping;
  boneBumpTex.repeat.set(2, 3);

  // 3. Gossamer spore-sail veined membrane emissive & alpha-edge map
  const memEmCanvas = makeCanvas(512, 512);
  const memEm = memEmCanvas.getContext('2d');
  memEm.fillStyle = '#0a0a0a';
  memEm.fillRect(0, 0, 512, 512);

  // Luminous outer edge margin (v near 1)
  const edgeGrad = memEm.createLinearGradient(0, 0, 0, 512);
  edgeGrad.addColorStop(0.0, 'rgba(90,90,90,0.45)');
  edgeGrad.addColorStop(0.65, 'rgba(35,35,35,0.18)');
  edgeGrad.addColorStop(0.92, 'rgba(180,180,180,0.55)');
  edgeGrad.addColorStop(1.0, 'rgba(255,255,255,0.92)');
  memEm.fillStyle = edgeGrad;
  memEm.fillRect(0, 0, 512, 512);

  // Fanning vascular ribs running across membrane (v = 0 -> 1)
  for (let i = 0; i < 22; i++) {
    const xStart = (i / 21) * 512;
    memEm.strokeStyle = i % 3 === 0 ? 'rgba(245,245,245,0.72)' : 'rgba(170,170,170,0.38)';
    memEm.lineWidth = i % 3 === 0 ? 2.4 : 1.1;
    memEm.beginPath();
    for (let y = 0; y <= 512; y += 16) {
      const t = y / 512;
      const x = xStart + Math.sin(t * Math.PI * 2.1 + i * 0.6) * 14 * t;
      if (y === 0) memEm.moveTo(x, y);
      else memEm.lineTo(x, y);
    }
    memEm.stroke();
  }
  // Delicate cross-venules
  for (let j = 1; j < 12; j++) {
    const y0 = (j / 12) * 512;
    memEm.strokeStyle = 'rgba(150,150,150,0.22)';
    memEm.lineWidth = 1;
    memEm.beginPath();
    for (let x = 0; x <= 512; x += 16) {
      const y = y0 + Math.sin(x * 0.04 + j) * 7;
      if (x === 0) memEm.moveTo(x, y);
      else memEm.lineTo(x, y);
    }
    memEm.stroke();
  }

  const memEmTex = new THREE.CanvasTexture(memEmCanvas);
  memEmTex.wrapS = THREE.RepeatWrapping;
  memEmTex.wrapT = THREE.ClampToEdgeWrapping;

  _cachedMaps = { veinEmTex, veinBumpTex, boneBumpTex, memEmTex };
  return _cachedMaps;
}

// ---------- Xenobiology Material Palettes ----------

export function createXenoPalette(theme = {}) {
  const {
    bone = '#c4b6a6',
    flesh = '#271e46',
    fleshDark = '#110f24',
    membrane = '#7e6fd1',
    nerve = '#6ef0e8',
    core = '#9c78ff',
    warm = '#f5b27c',
    veinIntensity = 0.88,
    membraneOpacity = 0.74,
  } = theme;

  const maps = getProceduralMaps();

  const boneMat = new THREE.MeshPhysicalMaterial({
    color: bone,
    roughness: 0.48,
    metalness: 0.06,
    clearcoat: 0.34,
    clearcoatRoughness: 0.38,
    iridescence: 0.52,
    iridescenceIOR: 1.34,
    iridescenceThicknessRange: [190, 420],
    bumpMap: maps.boneBumpTex,
    bumpScale: 0.068,
    side: THREE.DoubleSide,
  });

  const boneVC = boneMat.clone();
  boneVC.vertexColors = true;
  boneVC.color = new THREE.Color('#ffffff');

  const fleshMat = new THREE.MeshPhysicalMaterial({
    color: flesh,
    roughness: 0.36,
    metalness: 0.05,
    clearcoat: 0.72,
    clearcoatRoughness: 0.25,
    iridescence: 0.55,
    iridescenceIOR: 1.36,
    iridescenceThicknessRange: [160, 440],
    bumpMap: maps.veinBumpTex,
    bumpScale: 0.038,
    emissive: new THREE.Color(nerve),
    emissiveMap: maps.veinEmTex,
    emissiveIntensity: veinIntensity,
    side: THREE.DoubleSide,
  });

  const fleshVC = fleshMat.clone();
  fleshVC.vertexColors = true;
  fleshVC.color = new THREE.Color('#ffffff');

  const darkMat = new THREE.MeshPhysicalMaterial({
    color: fleshDark,
    roughness: 0.44,
    metalness: 0.04,
    clearcoat: 0.6,
    clearcoatRoughness: 0.32,
    iridescence: 0.35,
    bumpMap: maps.veinBumpTex,
    bumpScale: 0.028,
    emissive: new THREE.Color(core),
    emissiveMap: maps.veinEmTex,
    emissiveIntensity: 0.36,
    side: THREE.DoubleSide,
  });

  const membraneMat = new THREE.MeshPhysicalMaterial({
    color: membrane,
    roughness: 0.28,
    metalness: 0.02,
    clearcoat: 0.65,
    clearcoatRoughness: 0.22,
    iridescence: 0.85,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: [140, 520],
    transparent: true,
    opacity: membraneOpacity,
    depthWrite: false,
    emissive: new THREE.Color(nerve),
    emissiveMap: maps.memEmTex,
    emissiveIntensity: 0.65,
    bumpMap: maps.memEmTex,
    bumpScale: 0.015,
    side: THREE.DoubleSide,
  });

  const latticeMat = new THREE.MeshPhysicalMaterial({
    color: core,
    roughness: 0.32,
    metalness: 0.02,
    clearcoat: 0.45,
    emissive: new THREE.Color(core),
    emissiveIntensity: 1.15,
    side: THREE.DoubleSide,
  });

  const nerveMat = new THREE.MeshPhysicalMaterial({
    color: nerve,
    roughness: 0.22,
    metalness: 0.0,
    emissive: new THREE.Color(nerve),
    emissiveIntensity: 1.55,
    side: THREE.DoubleSide,
  });

  const coreMat = new THREE.MeshPhysicalMaterial({
    color: core,
    roughness: 0.18,
    metalness: 0.02,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
    iridescence: 0.72,
    emissive: new THREE.Color(core),
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0.88,
  });

  const warmCoreMat = new THREE.MeshPhysicalMaterial({
    color: warm,
    roughness: 0.22,
    metalness: 0.02,
    clearcoat: 0.85,
    clearcoatRoughness: 0.18,
    iridescence: 0.5,
    emissive: new THREE.Color(warm),
    emissiveIntensity: 0.88,
    transparent: true,
    opacity: 0.9,
  });

  return {
    bone: boneMat,
    boneVC,
    flesh: fleshMat,
    fleshVC,
    dark: darkMat,
    membrane: membraneMat,
    lattice: latticeMat,
    nerve: nerveMat,
    core: coreMat,
    warmCore: warmCoreMat,
    pulseMaterials: [coreMat, warmCoreMat, nerveMat, latticeMat],
  };
}

// ---------- Motion Registration ----------

export function createShipRoot(name, palette) {
  const root = new THREE.Group();
  root.name = name;
  const updaters = [];
  root.userData.addMotion = (fn) => updaters.push(fn);
  root.userData.update = (elapsed, reducedMotion = false) => {
    if (reducedMotion) return;
    for (let i = 0; i < updaters.length; i++) {
      updaters[i](elapsed);
    }
    if (palette?.pulseMaterials) {
      const pulse = 0.84 + 0.18 * Math.sin(elapsed * 1.9);
      palette.core.emissiveIntensity = 0.95 * pulse;
      palette.warmCore.emissiveIntensity = 0.88 * (0.86 + 0.16 * Math.sin(elapsed * 1.45 + 1.1));
      palette.nerve.emissiveIntensity = 1.45 * (0.88 + 0.16 * Math.sin(elapsed * 2.4 + 0.4));
    }
  };
  return root;
}

// ---------- Sculptural Geometry Builders ----------

/**
 * Continuous organic loft along an arbitrary 3D spine with custom profile
 * cross-section, optional vertex colors, and clean tapered caps.
 */
export function organicLoft(parent, {
  spineFn,
  profileFn,
  uSegs = 56,
  vSegs = 36,
  capStart = true,
  capEnd = true,
  colorFn = null,
  material,
}) {
  const ringStride = vSegs + 1;
  const ringVerts = (uSegs + 1) * ringStride;
  const extraCaps = (capStart ? 1 : 0) + (capEnd ? 1 : 0);
  const totalVerts = ringVerts + extraCaps;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = colorFn ? new Float32Array(totalVerts * 3) : null;
  const indices = [];

  const centers = [];
  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const c = spineFn(u);
    centers.push(new THREE.Vector3(c[0], c[1], c[2]));
  }

  // Parallel-transport frame along the spine for twist-free smooth lofts.
  const tangents = [];
  const normals = [];
  const binormals = [];
  for (let i = 0; i <= uSegs; i++) {
    const prev = centers[Math.max(0, i - 1)];
    const next = centers[Math.min(uSegs, i + 1)];
    const tan = next.clone().sub(prev);
    if (tan.lengthSq() < 1e-10) tan.set(0, 0, 1);
    else tan.normalize();
    tangents.push(tan);
  }

  const refUp = Math.abs(tangents[0].dot(_up)) > 0.92 ? _altUp : _up;
  let right = new THREE.Vector3().crossVectors(refUp, tangents[0]).normalize();
  let up = new THREE.Vector3().crossVectors(tangents[0], right).normalize();
  normals.push(right.clone());
  binormals.push(up.clone());

  for (let i = 1; i <= uSegs; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const axis = new THREE.Vector3().crossVectors(prevT, currT);
    const sinA = axis.length();
    if (sinA > 1e-6) {
      axis.divideScalar(sinA);
      const angle = Math.acos(Math.max(-1, Math.min(1, prevT.dot(currT))));
      right = right.clone().applyAxisAngle(axis, angle);
      up = up.clone().applyAxisAngle(axis, angle);
    } else {
      right = right.clone();
      up = up.clone();
    }
    right.sub(currT.clone().multiplyScalar(right.dot(currT))).normalize();
    up.crossVectors(currT, right).normalize();
    normals.push(right);
    binormals.push(up);
  }

  const tmpColor = new THREE.Color();
  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const c = centers[i];
    const n = normals[i];
    const b = binormals[i];
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const theta = v * Math.PI * 2;
      const [px, py] = profileFn(u, theta);
      const idx = i * ringStride + j;
      const ox = c.x + n.x * px + b.x * py;
      const oy = c.y + n.y * px + b.y * py;
      const oz = c.z + n.z * px + b.z * py;
      positions[idx * 3] = ox;
      positions[idx * 3 + 1] = oy;
      positions[idx * 3 + 2] = oz;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      if (colors) {
        colorFn(u, theta, [ox, oy, oz], tmpColor);
        colors[idx * 3] = tmpColor.r;
        colors[idx * 3 + 1] = tmpColor.g;
        colors[idx * 3 + 2] = tmpColor.b;
      }
      if (i < uSegs && j < vSegs) {
        const a = i * ringStride + j;
        const a1 = a + 1;
        const b0 = a + ringStride;
        const b1 = b0 + 1;
        indices.push(a, b0, a1, b0, b1, a1);
      }
    }
  }

  let capIdx = ringVerts;
  if (capStart) {
    const c = centers[0];
    positions[capIdx * 3] = c.x;
    positions[capIdx * 3 + 1] = c.y;
    positions[capIdx * 3 + 2] = c.z;
    uvs[capIdx * 2] = 0;
    uvs[capIdx * 2 + 1] = 0.5;
    if (colors) {
      colorFn(0, 0, [c.x, c.y, c.z], tmpColor);
      colors[capIdx * 3] = tmpColor.r;
      colors[capIdx * 3 + 1] = tmpColor.g;
      colors[capIdx * 3 + 2] = tmpColor.b;
    }
    for (let j = 0; j < vSegs; j++) {
      indices.push(capIdx, j, j + 1);
    }
    capIdx++;
  }
  if (capEnd) {
    const c = centers[uSegs];
    positions[capIdx * 3] = c.x;
    positions[capIdx * 3 + 1] = c.y;
    positions[capIdx * 3 + 2] = c.z;
    uvs[capIdx * 2] = 1;
    uvs[capIdx * 2 + 1] = 0.5;
    if (colors) {
      colorFn(1, 0, [c.x, c.y, c.z], tmpColor);
      colors[capIdx * 3] = tmpColor.r;
      colors[capIdx * 3 + 1] = tmpColor.g;
      colors[capIdx * 3 + 2] = tmpColor.b;
    }
    const base = uSegs * ringStride;
    for (let j = 0; j < vSegs; j++) {
      indices.push(capIdx, base + j + 1, base + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

/**
 * Thickened sculptural organic shell / petal / carapace valve.
 * Evaluates a parametric mid-surface pointFn(u, v) and extrudes along smooth
 * vertex normals by thicknessFn(u, v) so petals/shells have genuine 3D volume
 * and rounded living edges rather than paper-thin sheets.
 */
export function sculptedShell(parent, {
  pointFn,
  thicknessFn = () => 0.08,
  uSegs = 36,
  vSegs = 22,
  colorFn = null,
  material,
}) {
  const stride = vSegs + 1;
  const gridCount = (uSegs + 1) * stride;
  const mid = new Float32Array(gridCount * 3);
  const norms = new Float32Array(gridCount * 3);

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const p = pointFn(u, v);
      const k = (i * stride + j) * 3;
      mid[k] = p[0];
      mid[k + 1] = p[1];
      mid[k + 2] = p[2];
    }
  }

  // Estimate smooth normals via central finite differences on the grid.
  for (let i = 0; i <= uSegs; i++) {
    const im = Math.max(0, i - 1);
    const ip = Math.min(uSegs, i + 1);
    for (let j = 0; j <= vSegs; j++) {
      const jm = Math.max(0, j - 1);
      const jp = Math.min(vSegs, j + 1);
      const kU0 = (im * stride + j) * 3;
      const kU1 = (ip * stride + j) * 3;
      const kV0 = (i * stride + jm) * 3;
      const kV1 = (i * stride + jp) * 3;
      _tmpA.set(mid[kU1] - mid[kU0], mid[kU1 + 1] - mid[kU0 + 1], mid[kU1 + 2] - mid[kU0 + 2]);
      _tmpB.set(mid[kV1] - mid[kV0], mid[kV1 + 1] - mid[kV0 + 1], mid[kV1 + 2] - mid[kV0 + 2]);
      _tmpC.crossVectors(_tmpA, _tmpB);
      if (_tmpC.lengthSq() < 1e-12) _tmpC.set(0, 1, 0);
      else _tmpC.normalize();
      const k = (i * stride + j) * 3;
      norms[k] = _tmpC.x;
      norms[k + 1] = _tmpC.y;
      norms[k + 2] = _tmpC.z;
    }
  }

  // Front layer (0..gridCount-1) + Back layer (gridCount..2*gridCount-1)
  const positions = new Float32Array(gridCount * 2 * 3);
  const uvs = new Float32Array(gridCount * 2 * 2);
  const colors = colorFn ? new Float32Array(gridCount * 2 * 3) : null;
  const tmpColor = new THREE.Color();

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const idx = i * stride + j;
      const k = idx * 3;
      // Taper thickness gently right at edges for rounded sculptural lips.
      const edgeTaper = Math.sin(Math.min(1, Math.min(u, 1 - u) * 8) * Math.PI * 0.5)
        * Math.sin(Math.min(1, Math.min(v, 1 - v) * 8) * Math.PI * 0.5);
      const halfT = thicknessFn(u, v) * (0.28 + 0.72 * edgeTaper) * 0.5;
      const nx = norms[k], ny = norms[k + 1], nz = norms[k + 2];

      // Top face
      positions[k] = mid[k] + nx * halfT;
      positions[k + 1] = mid[k + 1] + ny * halfT;
      positions[k + 2] = mid[k + 2] + nz * halfT;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      // Bottom face
      const bIdx = idx + gridCount;
      const bk = bIdx * 3;
      positions[bk] = mid[k] - nx * halfT;
      positions[bk + 1] = mid[k + 1] - ny * halfT;
      positions[bk + 2] = mid[k + 2] - nz * halfT;
      uvs[bIdx * 2] = u;
      uvs[bIdx * 2 + 1] = v;

      if (colors) {
        colorFn(u, v, true, tmpColor);
        colors[k] = tmpColor.r; colors[k + 1] = tmpColor.g; colors[k + 2] = tmpColor.b;
        colorFn(u, v, false, tmpColor);
        colors[bk] = tmpColor.r; colors[bk + 1] = tmpColor.g; colors[bk + 2] = tmpColor.b;
      }
    }
  }

  const indices = [];
  for (let i = 0; i < uSegs; i++) {
    for (let j = 0; j < vSegs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      // Top
      indices.push(a, b, a + 1, b, b + 1, a + 1);
      // Bottom (reversed winding)
      const ba = a + gridCount;
      const bb = b + gridCount;
      indices.push(ba, ba + 1, bb, bb, ba + 1, bb + 1);
    }
  }
  // Stitch perimeter edges so shell is completely watertight
  for (let i = 0; i < uSegs; i++) {
    // j = 0 edge
    const t0 = i * stride;
    const t1 = (i + 1) * stride;
    indices.push(t0, t0 + gridCount, t1, t1, t0 + gridCount, t1 + gridCount);
    // j = vSegs edge
    const s0 = i * stride + vSegs;
    const s1 = (i + 1) * stride + vSegs;
    indices.push(s0, s1, s0 + gridCount, s1, s1 + gridCount, s0 + gridCount);
  }
  for (let j = 0; j < vSegs; j++) {
    // i = 0 edge
    const t0 = j;
    const t1 = j + 1;
    indices.push(t0, t1, t0 + gridCount, t1, t1 + gridCount, t0 + gridCount);
    // i = uSegs edge
    const s0 = uSegs * stride + j;
    const s1 = uSegs * stride + j + 1;
    indices.push(s0, s0 + gridCount, s1, s1, s0 + gridCount, s1 + gridCount);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}

/**
 * Fluted, organic calcareous bone arch / rib / tusk along control points.
 */
export function boneArch(parent, {
  points,
  radiusFn = (t) => 0.14 * (1 - 0.55 * t),
  fluteAmp = 0.12,
  fluteCount = 4,
  twist = 0.5,
  segs = 44,
  sides = 14,
  material,
}) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return organicLoft(parent, {
    spineFn: (u) => {
      const p = curve.getPointAt(u);
      return [p.x, p.y, p.z];
    },
    profileFn: (u, theta) => {
      const baseR = Math.max(0.004, radiusFn(u));
      const flute = 1 + fluteAmp * Math.cos(theta * fluteCount + u * twist * Math.PI * 2);
      const r = baseR * flute;
      return [Math.cos(theta) * r, Math.sin(theta) * r * 0.86];
    },
    uSegs: segs,
    vSegs: sides,
    capStart: true,
    capEnd: true,
    material,
  });
}

/**
 * Translucent, cambered, organically ruffled gossamer spore-sail stretched
 * between a root curve and a scalloped outer margin, with optional raised
 * cartilage vein-ribs along the membrane.
 */
export function gossamerSail(parent, {
  rootFn,
  tipFn,
  camberFn = (u, v) => [0, Math.sin(v * Math.PI) * 0.16, 0],
  ruffleAmp = 0.06,
  ruffleFreq = 5,
  uSegs = 40,
  vSegs = 18,
  material,
  ribCount = 0,
  ribMaterial = null,
  ribRadius = 0.025,
}) {
  const stride = vSegs + 1;
  const count = (uSegs + 1) * stride;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const indices = [];

  const evalSail = (u, v) => {
    const r = rootFn(u);
    const t = tipFn(u);
    const c = camberFn(u, v);
    const ruffle = Math.sin(u * Math.PI * ruffleFreq + v * 2.2) * ruffleAmp * v * v;
    return [
      r[0] + (t[0] - r[0]) * v + c[0],
      r[1] + (t[1] - r[1]) * v + c[1] + ruffle,
      r[2] + (t[2] - r[2]) * v + c[2],
    ];
  };

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const p = evalSail(u, v);
      const idx = i * stride + j;
      positions[idx * 3] = p[0];
      positions[idx * 3 + 1] = p[1];
      positions[idx * 3 + 2] = p[2];
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      if (i < uSegs && j < vSegs) {
        const a = idx;
        const b = a + stride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);

  if (ribCount > 0 && ribMaterial) {
    for (let k = 0; k < ribCount; k++) {
      const u = (k + 0.5) / ribCount;
      const pts = [];
      for (let s = 0; s <= 6; s++) {
        pts.push(evalSail(u, s / 6));
      }
      boneArch(parent, {
        points: pts,
        radiusFn: (t) => ribRadius * (1.25 - 0.85 * t),
        fluteAmp: 0.05,
        fluteCount: 3,
        segs: 16,
        sides: 8,
        material: ribMaterial,
      });
    }
  }
  return mesh;
}

/**
 * Branching vascular trabeculae webbing bridging recessed cavities between two
 * curves (inspired by the glowing purple-blue bone lattice in 06-beautiful-ones-ship.png).
 */
export function vascularLattice(parent, {
  curveA,
  curveB,
  strands = 10,
  archOut = [0, 0.08, 0],
  radius = 0.022,
  material,
}) {
  const cA = new THREE.CatmullRomCurve3(curveA.map((p) => new THREE.Vector3(...p)));
  const cB = new THREE.CatmullRomCurve3(curveB.map((p) => new THREE.Vector3(...p)));
  const out = new THREE.Vector3(...archOut);

  for (let i = 0; i < strands; i++) {
    const t0 = (i + 0.4) / strands;
    const t1 = Math.max(0.02, Math.min(0.98, t0 + ((i % 2 === 0 ? 1 : -1) * 0.085)));
    const pA = cA.getPointAt(t0);
    const pB = cB.getPointAt(t1);
    const mid = pA.clone().lerp(pB, 0.5).add(out);
    const q1 = pA.clone().lerp(mid, 0.55);
    const q2 = mid.clone().lerp(pB, 0.45);
    boneArch(parent, {
      points: [
        [pA.x, pA.y, pA.z],
        [q1.x, q1.y, q1.z],
        [mid.x, mid.y, mid.z],
        [q2.x, q2.y, q2.z],
        [pB.x, pB.y, pB.z],
      ],
      radiusFn: (t) => radius * (0.65 + 0.75 * Math.pow(Math.abs(t - 0.5) * 2, 1.4)),
      fluteAmp: 0.04,
      fluteCount: 3,
      segs: 14,
      sides: 7,
      material,
    });
  }
}

/**
 * Multi-lobed translucent living organ sac / sanctuary orb / seed-pod.
 */
export function pulsingOrgan(parent, {
  center = [0, 0, 0],
  scale = [0.5, 0.5, 0.5],
  lobeFreq = 3,
  lobeAmp = 0.09,
  material,
  innerMaterial = null,
}) {
  const group = new THREE.Group();
  group.position.fromArray(center);

  const geo = new THREE.SphereGeometry(1, 32, 24);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const phi = Math.atan2(z, x);
    const theta = Math.acos(Math.max(-1, Math.min(1, y)));
    const disp = 1 + lobeAmp * Math.sin(phi * lobeFreq) * Math.sin(theta * 2)
      + lobeAmp * 0.5 * Math.cos(theta * (lobeFreq + 1));
    pos.setXYZ(i, x * scale[0] * disp, y * scale[1] * disp, z * scale[2] * disp);
  }
  geo.computeVertexNormals();
  const outer = new THREE.Mesh(geo, material);
  group.add(outer);

  if (innerMaterial) {
    const innerGeo = new THREE.SphereGeometry(0.62, 22, 16);
    innerGeo.scale(scale[0], scale[1], scale[2]);
    group.add(new THREE.Mesh(innerGeo, innerMaterial));
  }

  parent.add(group);
  return group;
}

/**
 * Recursive branching coral/antler sensory crown with glowing bioluminescent tips.
 */
export function coralCrown(parent, {
  origin = [0, 0, -1],
  direction = [0, 0.35, -1],
  count = 6,
  spread = 0.55,
  length = 0.9,
  radius = 0.028,
  material,
  tipMaterial,
  seed = 1,
}) {
  const group = new THREE.Group();
  const dir = new THREE.Vector3(...direction).normalize();
  const ref = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(ref, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const orig = new THREE.Vector3(...origin);

  const tipGeo = new THREE.SphereGeometry(radius * 1.15, 10, 8);

  const grow = (start, heading, len, rad, depth, s) => {
    const mid = start.clone()
      .addScaledVector(heading, len * 0.52)
      .addScaledVector(up, (hash2(s, depth) - 0.3) * len * 0.22);
    const end = start.clone()
      .addScaledVector(heading, len)
      .addScaledVector(up, (hash2(s + 3.7, depth) - 0.2) * len * 0.35)
      .addScaledVector(right, (hash2(s + 7.1, depth) - 0.5) * len * 0.28);

    boneArch(group, {
      points: [
        [start.x, start.y, start.z],
        [mid.x, mid.y, mid.z],
        [end.x, end.y, end.z],
      ],
      radiusFn: (t) => rad * (1 - 0.58 * t),
      fluteAmp: 0.05,
      fluteCount: 3,
      segs: 10,
      sides: 7,
      material,
    });

    if (depth <= 1) {
      if (tipMaterial) {
        const tip = new THREE.Mesh(tipGeo, tipMaterial);
        tip.position.copy(end);
        tip.scale.setScalar(0.65 + hash2(s, 11.3) * 0.6);
        group.add(tip);
      }
      return;
    }

    const fork1 = heading.clone()
      .addScaledVector(right, 0.35 + hash2(s, 2.1) * 0.25)
      .addScaledVector(up, 0.18).normalize();
    const fork2 = heading.clone()
      .addScaledVector(right, -(0.35 + hash2(s, 5.4) * 0.25))
      .addScaledVector(up, 0.28).normalize();
    grow(end, fork1, len * 0.62, rad * 0.58, depth - 1, s * 1.9 + 5.1);
    grow(end, fork2, len * 0.56, rad * 0.55, depth - 1, s * 2.3 + 9.7);
  };

  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
    const h = dir.clone()
      .addScaledVector(right, frac * spread)
      .addScaledVector(up, (1 - Math.abs(frac) * 0.6) * spread * 0.45)
      .normalize();
    const stemLen = length * (0.78 + 0.32 * (1 - Math.abs(frac)));
    grow(orig, h, stemLen, radius, 2, seed * 17 + i * 3.7);
  }

  parent.add(group);
  return group;
}

/**
 * Tapering living sensory whip / cilia filament with optional glowing terminal bead.
 */
export function livingTendril(parent, {
  points,
  baseRadius = 0.06,
  tipRadius = 0.005,
  segs = 32,
  sides = 8,
  material,
  tipMaterial = null,
}) {
  const mesh = boneArch(parent, {
    points,
    radiusFn: (t) => tipRadius + (baseRadius - tipRadius) * Math.pow(1 - t, 1.35),
    fluteAmp: 0.04,
    fluteCount: 3,
    segs,
    sides,
    material,
  });
  if (tipMaterial) {
    const end = points[points.length - 1];
    const bead = new THREE.Mesh(new THREE.SphereGeometry(Math.max(tipRadius * 3.2, 0.028), 10, 8), tipMaterial);
    bead.position.fromArray(end);
    parent.add(bead);
  }
  return mesh;
}

/**
 * Sculpted toroidal / closed-loop organic bone-and-flesh ring with varying
 * cross-section, organic waves, and fluting.
 */
export function organicRing(parent, {
  majorRadius = 1.6,
  minorRxFn = () => 0.22,
  minorRyFn = () => 0.16,
  waveZFn = () => 0,
  fluteAmp = 0.1,
  fluteCount = 4,
  uSegs = 64,
  vSegs = 20,
  colorFn = null,
  material,
}) {
  const ringStride = vSegs + 1;
  const totalVerts = (uSegs + 1) * ringStride;
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = colorFn ? new Float32Array(totalVerts * 3) : null;
  const indices = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i <= uSegs; i++) {
    const u = i / uSegs;
    const phi = u * Math.PI * 2;
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    const rMaj = majorRadius * (1 + 0.06 * Math.cos(phi * 3));
    const cx = cosP * rMaj;
    const cy = sinP * rMaj;
    const cz = waveZFn(phi);
    const rx = minorRxFn(phi);
    const ry = minorRyFn(phi);

    for (let j = 0; j <= vSegs; j++) {
      const v = j / vSegs;
      const theta = v * Math.PI * 2;
      const flute = 1 + fluteAmp * Math.cos(theta * fluteCount + phi * 2);
      const radOut = Math.cos(theta) * rx * flute;
      const radZ = Math.sin(theta) * ry * flute;
      const idx = i * ringStride + j;
      const ox = cx + cosP * radOut;
      const oy = cy + sinP * radOut;
      const oz = cz + radZ;
      positions[idx * 3] = ox;
      positions[idx * 3 + 1] = oy;
      positions[idx * 3 + 2] = oz;
      uvs[idx * 2] = u * 3;
      uvs[idx * 2 + 1] = v;
      if (colors) {
        colorFn(phi, theta, tmpColor);
        colors[idx * 3] = tmpColor.r;
        colors[idx * 3 + 1] = tmpColor.g;
        colors[idx * 3 + 2] = tmpColor.b;
      }
      if (i < uSegs && j < vSegs) {
        const a = idx;
        const b = a + ringStride;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  parent.add(mesh);
  return mesh;
}
