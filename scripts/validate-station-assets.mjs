import { access, readdir, readFile } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import {
  KHR_DF_TRANSFER_LINEAR, KHR_DF_TRANSFER_SRGB, KHR_SUPERCOMPRESSION_NONE, read as readKtx,
} from 'ktx-parse';

await MeshoptDecoder.ready;

const root = fileURLToPath(new URL('../', import.meta.url));
const stationRoot = join(root, 'public', 'assets', 'stations');
const materialRoot = join(stationRoot, 'materials');
const sourceRoot = join(root, 'assets-source', 'stations');

const STATION_TEXTURE_SPECS = [
  { name: 'hull_albedo',   size: 1024, transfer: KHR_DF_TRANSFER_SRGB },
  { name: 'hull_normal',   size: 1024, transfer: KHR_DF_TRANSFER_LINEAR },
  { name: 'hull_orm',      size: 1024, transfer: KHR_DF_TRANSFER_LINEAR },
  { name: 'detail_normal', size: 512,  transfer: KHR_DF_TRANSFER_LINEAR },
  { name: 'emissive',      size: 512,  transfer: KHR_DF_TRANSFER_SRGB },
  { name: 'glaze',         size: 512,  transfer: KHR_DF_TRANSFER_SRGB },
];

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const MAX_MATERIAL_SLOTS = 4;
const MAX_DRAW_CALLS = 7;
const MAX_TRIANGLES = { lod0: 140000, lod1: 60000, lod2: 36000 };
const MEGA_RADIUS_XZ = 84.0;
const MEGA_MIN_Y = -48.0;
const MEGA_MAX_Y = 54.0;

// Structural connectivity & attachment thresholds (model space; runtime scales 8x).
// Unknowables is the sole energy-being faction with intentional field-suspended
// levitating obsidian monoliths (validated against RIMWARD_FIELD proximity instead).
const HULL_VOXEL_CELL = 0.5;
const FIELD_SUSPENDED_FACTIONS = new Set(['unknowables']);
const MAX_RING_HULL_GAP = 1.0;
const MAX_ATTACH_GAP = 0.5;
const MAX_BEACON_GAP = 0.5;
const MAX_FIELD_ANCHOR_GAP = 3.0;

// Open +X fly-in docking canyon clearance tunnel (model space, scaled 8x at runtime -> 136u x 85.6u avenue)
const CANYON_MIN_X = 33.5;
const CANYON_HALF_Z = 8.5;
const CANYON_MIN_Y = -4.3;
const CANYON_MAX_Y = 6.4;

const CELL_SHIFT = 512;
// Reusable 0.5u 3D dense voxel grid for O(1) zero-GC 26-connected flood fill
// (covers x,z in [-90,+90], y in [-54,+60] with a 1-cell guard border).
const GRID_MIN_X = -90.0;
const GRID_MIN_Y = -54.0;
const GRID_MIN_Z = -90.0;
const GRID_NX = 364;
const GRID_NY = 232;
const GRID_NZ = 364;
const GRID_STRIDE_Y = GRID_NZ;
const GRID_STRIDE_X = GRID_NY * GRID_NZ;
const VOXEL_GRID = new Uint8Array(GRID_NX * GRID_NY * GRID_NZ);
const VOXEL_STACK = new Int32Array(1_500_000);
const GRID_OFFSETS_26 = (() => {
  const arr = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dy === 0 && dz === 0) continue;
        arr.push(dx * GRID_STRIDE_X + dy * GRID_STRIDE_Y + dz);
      }
    }
  }
  return new Int32Array(arr);
})();
const failures = [];
let checked = 0;
let texturesChecked = 0;

function expect(cond, msg) {
  if (!cond) failures.push(msg);
}

async function exists(path) {
  try {
    await access(path, fsConstants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function packCell(ix, iy, iz) {
  return ((ix + CELL_SHIFT) * 1048576) + ((iy + CELL_SHIFT) * 1024) + (iz + CELL_SHIFT);
}

function isColorUniform(primitive) {
  const attr = primitive.getAttribute('COLOR_0');
  if (!attr) return false;
  const arr = attr.getArray();
  if (!arr || arr.length === 0) return false;
  const stride = attr.getElementSize();
  const comps = Math.min(stride, 3);
  for (let c = 0; c < comps; c++) {
    const first = arr[c];
    for (let v = 1; v * stride + c < arr.length; v++) {
      if (arr[v * stride + c] !== first) return false;
    }
  }
  return true;
}

function firstBadUv(primitive, tol = 0.01) {
  const attr = primitive.getAttribute('TEXCOORD_0');
  if (!attr) return null;
  const v = [];
  for (let i = 0; i < attr.getCount(); i++) {
    attr.getElement(i, v);
    if (v[0] < -tol || v[0] > 1 + tol || v[1] < -tol || v[1] > 1 + tol) {
      return `${v[0].toFixed(2)}, ${v[1].toFixed(2)}`;
    }
  }
  return null;
}

function primitiveTriangles(primitive) {
  if (primitive.getMode() !== 4) return 0;
  const indices = primitive.getIndices();
  return (indices ? indices.getCount() : primitive.getAttribute('POSITION')?.getCount() ?? 0) / 3;
}

function hasMeshoptMarker(bytes) {
  return Buffer.from(bytes).includes(Buffer.from('EXT_meshopt_compression'));
}

async function discoverFactions() {
  const argFactions = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  if (argFactions.length > 0) return argFactions;
  if (!(await exists(stationRoot))) return [];
  const entries = await readdir(stationRoot, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && e.name !== 'materials')
    .map((e) => e.name)
    .sort();
}

function analyzeTrisVoxelConnectivity(tris, cellSize) {
  if (!tris || tris.length === 0) return { count: 0, largest: 0, ratio: 1, total: 0 };
  const invC = 1 / cellSize;
  const step = cellSize * 0.55;
  const occupied = [];
  for (let ti = 0; ti < tris.length; ti++) {
    const [a, b, c] = tris[ti];
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const ac = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const bc = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
    const maxE = Math.max(ab, ac, bc);
    const nu = maxE <= step ? 1 : Math.min(200, Math.ceil(maxE / step));
    const ax = a[0], ay = a[1], az = a[2];
    const bax = b[0] - ax, bay = b[1] - ay, baz = b[2] - az;
    const cax = c[0] - ax, cay = c[1] - ay, caz = c[2] - az;
    const invNu = 1 / nu;
    for (let i = 0; i <= nu; i++) {
      const u = i * invNu;
      const ux = ax + bax * u, uy = ay + bay * u, uz = az + baz * u;
      const jMax = nu - i;
      for (let j = 0; j <= jMax; j++) {
        const v = j * invNu;
        const ix = Math.floor((ux + cax * v - GRID_MIN_X) * invC) + 1;
        const iy = Math.floor((uy + cay * v - GRID_MIN_Y) * invC) + 1;
        const iz = Math.floor((uz + caz * v - GRID_MIN_Z) * invC) + 1;
        if (ix <= 0 || ix >= GRID_NX - 1 || iy <= 0 || iy >= GRID_NY - 1 || iz <= 0 || iz >= GRID_NZ - 1) continue;
        const idx = ix * GRID_STRIDE_X + iy * GRID_STRIDE_Y + iz;
        if (VOXEL_GRID[idx] === 0) {
          VOXEL_GRID[idx] = 1;
          occupied.push(idx);
        }
      }
    }
  }

  const sizes = [];
  for (let oi = 0; oi < occupied.length; oi++) {
    const start = occupied[oi];
    if (VOXEL_GRID[start] !== 1) continue;
    let count = 0;
    let top = 0;
    VOXEL_GRID[start] = 2;
    VOXEL_STACK[top++] = start;
    while (top > 0) {
      const cur = VOXEL_STACK[--top];
      count++;
      for (let n = 0; n < 26; n++) {
        const nb = cur + GRID_OFFSETS_26[n];
        if (VOXEL_GRID[nb] === 1) {
          VOXEL_GRID[nb] = 2;
          VOXEL_STACK[top++] = nb;
        }
      }
    }
    sizes.push(count);
  }

  for (let oi = 0; oi < occupied.length; oi++) VOXEL_GRID[occupied[oi]] = 0;
  sizes.sort((a, b) => b - a);
  return {
    count: sizes.length,
    largest: sizes[0] ?? 0,
    ratio: occupied.length > 0 ? (sizes[0] ?? 0) / occupied.length : 1,
    total: occupied.length,
  };
}

/** Exact point-to-triangle squared distance (Ericson). */
function pointTriangleDistSq(px, py, pz, a, b, c) {
  const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
  const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2];
  const apx = px - a[0], apy = py - a[1], apz = pz - a[2];

  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;

  const bpx = px - b[0], bpy = py - b[1], bpz = pz - b[2];
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const dx = px - (a[0] + v * abx);
    const dy = py - (a[1] + v * aby);
    const dz = pz - (a[2] + v * abz);
    return dx * dx + dy * dy + dz * dz;
  }

  const cpx = px - c[0], cpy = py - c[1], cpz = pz - c[2];
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const dx = px - (a[0] + w * acx);
    const dy = py - (a[1] + w * acy);
    const dz = pz - (a[2] + w * acz);
    return dx * dx + dy * dy + dz * dz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    const dx = px - (b[0] + w * (c[0] - b[0]));
    const dy = py - (b[1] + w * (c[1] - b[1]));
    const dz = pz - (b[2] + w * (c[2] - b[2]));
    return dx * dx + dy * dy + dz * dz;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const dx = px - (a[0] + abx * v + acx * w);
  const dy = py - (a[1] + aby * v + acy * w);
  const dz = pz - (a[2] + abz * v + acz * w);
  return dx * dx + dy * dy + dz * dz;
}

class TriGrid {
  constructor(tris, cellSize = 2.0) {
    this.tris = tris;
    this.cellSize = cellSize;
    this.cells = new Map();
    this.seenStamp = new Int32Array(tris.length);
    this.stamp = 0;
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let ti = 0; ti < tris.length; ti++) {
      const [a, b, c] = tris[ti];
      const tMinX = Math.min(a[0], b[0], c[0]);
      const tMaxX = Math.max(a[0], b[0], c[0]);
      const tMinY = Math.min(a[1], b[1], c[1]);
      const tMaxY = Math.max(a[1], b[1], c[1]);
      const tMinZ = Math.min(a[2], b[2], c[2]);
      const tMaxZ = Math.max(a[2], b[2], c[2]);
      if (tMinX < minX) minX = tMinX; if (tMaxX > maxX) maxX = tMaxX;
      if (tMinY < minY) minY = tMinY; if (tMaxY > maxY) maxY = tMaxY;
      if (tMinZ < minZ) minZ = tMinZ; if (tMaxZ > maxZ) maxZ = tMaxZ;
      const ix0 = Math.floor(tMinX / cellSize), ix1 = Math.floor(tMaxX / cellSize);
      const iy0 = Math.floor(tMinY / cellSize), iy1 = Math.floor(tMaxY / cellSize);
      const iz0 = Math.floor(tMinZ / cellSize), iz1 = Math.floor(tMaxZ / cellSize);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iy = iy0; iy <= iy1; iy++) {
          for (let iz = iz0; iz <= iz1; iz++) {
            const k = packCell(ix, iy, iz);
            let arr = this.cells.get(k);
            if (!arr) { arr = []; this.cells.set(k, arr); }
            arr.push(ti);
          }
        }
      }
    }
    this.bounds = { minX, maxX, minY, maxY, minZ, maxZ };
    this.minIx = Math.floor(minX / cellSize); this.maxIx = Math.floor(maxX / cellSize);
    this.minIy = Math.floor(minY / cellSize); this.maxIy = Math.floor(maxY / cellSize);
    this.minIz = Math.floor(minZ / cellSize); this.maxIz = Math.floor(maxZ / cellSize);
  }

  nearestDist(px, py, pz, maxSearchDist = Infinity, stopBelow = 0) {
    if (this.tris.length === 0) return Infinity;
    const cs = this.cellSize;
    const dxBox = px < this.bounds.minX ? this.bounds.minX - px : (px > this.bounds.maxX ? px - this.bounds.maxX : 0);
    const dyBox = py < this.bounds.minY ? this.bounds.minY - py : (py > this.bounds.maxY ? py - this.bounds.maxY : 0);
    const dzBox = pz < this.bounds.minZ ? this.bounds.minZ - pz : (pz > this.bounds.maxZ ? pz - this.bounds.maxZ : 0);
    const minPossible = Math.hypot(dxBox, dyBox, dzBox);
    if (minPossible >= maxSearchDist) return Infinity;

    const cx = Math.floor(px / cs);
    const cy = Math.floor(py / cs);
    const cz = Math.floor(pz / cs);
    let bestD2 = maxSearchDist * maxSearchDist;
    const stopD2 = stopBelow * stopBelow;
    const stamp = ++this.stamp;
    const seen = this.seenStamp;
    const startR = Math.max(0, Math.floor(minPossible / cs) - 1);
    const endR = Math.max(
      Math.abs(cx - this.minIx), Math.abs(cx - this.maxIx),
      Math.abs(cy - this.minIy), Math.abs(cy - this.maxIy),
      Math.abs(cz - this.minIz), Math.abs(cz - this.maxIz),
    ) + 1;

    for (let r = startR; r <= endR; r++) {
      const lb = Math.max(0, (r - 1) * cs);
      if (lb * lb >= bestD2) break;
      const ix0 = Math.max(this.minIx, cx - r), ix1 = Math.min(this.maxIx, cx + r);
      const iy0 = Math.max(this.minIy, cy - r), iy1 = Math.min(this.maxIy, cy + r);
      const iz0 = Math.max(this.minIz, cz - r), iz1 = Math.min(this.maxIz, cz + r);
      for (let ix = ix0; ix <= ix1; ix++) {
        const onX = Math.abs(ix - cx) === r;
        for (let iy = iy0; iy <= iy1; iy++) {
          const onY = Math.abs(iy - cy) === r;
          for (let iz = iz0; iz <= iz1; iz++) {
            if (!onX && !onY && Math.abs(iz - cz) !== r) continue;
            const arr = this.cells.get(packCell(ix, iy, iz));
            if (!arr) continue;
            for (let k = 0; k < arr.length; k++) {
              const ti = arr[k];
              if (seen[ti] === stamp) continue;
              seen[ti] = stamp;
              const [a, b, c] = this.tris[ti];
              const d2 = pointTriangleDistSq(px, py, pz, a, b, c);
              if (d2 < bestD2) {
                bestD2 = d2;
                if (bestD2 <= stopD2) return Math.sqrt(bestD2);
              }
            }
          }
        }
      }
    }
    return Math.sqrt(bestD2);
  }
}

/** Partition triangles into vertex-welded topological shells (each primitive/sub-mesh). */
function weldedShells(tris) {
  const n = tris.length;
  if (n === 0) return [];
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const unite = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };

  const vertOwner = new Map();
  for (let ti = 0; ti < n; ti++) {
    const tri = tris[ti];
    for (let v = 0; v < 3; v++) {
      const p = tri[v];
      const key = `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)},${Math.round(p[2] * 1000)}`;
      const prev = vertOwner.get(key);
      if (prev === undefined) vertOwner.set(key, ti);
      else unite(prev, ti);
    }
  }
  const groups = new Map();
  for (let ti = 0; ti < n; ti++) {
    const r = find(ti);
    let g = groups.get(r);
    if (!g) { g = []; groups.set(r, g); }
    g.push(tris[ti]);
  }
  return Array.from(groups.values());
}

/** Exact minimum distance from a triangle list to TriGrid (fast early-out if <= passThreshold). */
function minDistTrisToGrid(tris, grid, passThreshold = -1, sampleStep = 0.8) {
  let best = Infinity;
  // Pass 1: unique vertices (fast; immediately satisfies attached shells in ~1 lookup)
  const seen = new Set();
  for (let ti = 0; ti < tris.length; ti++) {
    const tri = tris[ti];
    for (let v = 0; v < 3; v++) {
      const p = tri[v];
      const vk = `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)},${Math.round(p[2] * 100)}`;
      if (seen.has(vk)) continue;
      seen.add(vk);
      const d = grid.nearestDist(p[0], p[1], p[2], best, Math.max(0, passThreshold));
      if (d < best) {
        best = d;
        if (passThreshold >= 0 && best <= passThreshold) return best;
        if (best <= 1e-4) return 0;
      }
    }
  }
  if (passThreshold >= 0 && best <= passThreshold) return best;
  // Pass 2: interior/edge sampling for long faces whose vertices sit further than mid-span
  for (let ti = 0; ti < tris.length; ti++) {
    const [a, b, c] = tris[ti];
    const maxEdge = Math.max(
      Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]),
      Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]),
    );
    if (maxEdge <= sampleStep) continue;
    const nu = Math.min(16, Math.ceil(maxEdge / sampleStep));
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      for (let j = 0; j <= nu - i; j++) {
        const v = j / nu;
        const w = 1 - u - v;
        if ((i === 0 && j === 0) || (i === nu && j === 0) || (i === 0 && j === nu)) continue;
        const x = a[0] * w + b[0] * u + c[0] * v;
        const y = a[1] * w + b[1] * u + c[1] * v;
        const z = a[2] * w + b[2] * u + c[2] * v;
        const d = grid.nearestDist(x, y, z, best, Math.max(0, passThreshold));
        if (d < best) {
          best = d;
          if (passThreshold >= 0 && best <= passThreshold) return best;
          if (best <= 1e-4) return 0;
        }
      }
    }
  }
  return best;
}

function countDetachedShells(tris, targetGrid, maxGap) {
  if (!tris || tris.length === 0) return { total: 0, detached: 0, maxDist: 0, worstCenter: null };
  const shells = weldedShells(tris);
  let detached = 0;
  let maxDist = 0;
  let worstCenter = null;
  for (const sh of shells) {
    const d = minDistTrisToGrid(sh, targetGrid, maxGap, 0.8);
    if (d > maxGap) {
      detached++;
      if (d > maxDist) {
        maxDist = d;
        const a = sh[0][0];
        worstCenter = `(${a[0].toFixed(1)},${a[1].toFixed(1)},${a[2].toFixed(1)})`;
      }
    }
  }
  return { total: shells.length, detached, maxDist, worstCenter };
}

function triangleIntrudesCanyon(a, b, c, sweptRing) {
  const minY = Math.min(a[1], b[1], c[1]);
  const maxY = Math.max(a[1], b[1], c[1]);
  if (maxY <= CANYON_MIN_Y || minY >= CANYON_MAX_Y) return false;
  if (!sweptRing) {
    const maxX = Math.max(a[0], b[0], c[0]);
    if (maxX < CANYON_MIN_X) return false;
    const minZ = Math.min(a[2], b[2], c[2]);
    const maxZ = Math.max(a[2], b[2], c[2]);
    if (maxZ <= -CANYON_HALF_Z || minZ >= CANYON_HALF_Z) return false;
  } else {
    const maxR = Math.max(
      Math.hypot(a[0], a[2]),
      Math.hypot(b[0], b[2]),
      Math.hypot(c[0], c[2]),
    );
    if (maxR < CANYON_MIN_X) return false;
  }
  const ab = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const ac = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  const bc = Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]);
  const nu = Math.max(1, Math.ceil(Math.max(ab, ac, bc) / 0.9));
  for (let i = 0; i <= nu; i++) {
    const u = i / nu;
    for (let j = 0; j <= nu - i; j++) {
      const v = j / nu;
      const w = 1 - u - v;
      const x = a[0] * w + b[0] * u + c[0] * v;
      const y = a[1] * w + b[1] * u + c[1] * v;
      const z = a[2] * w + b[2] * u + c[2] * v;
      if (y <= CANYON_MIN_Y || y >= CANYON_MAX_Y) continue;
      if (sweptRing) {
        if (Math.hypot(x, z) >= CANYON_MIN_X) return true;
      } else if (x >= CANYON_MIN_X && Math.abs(z) < CANYON_HALF_Z) {
        return true;
      }
    }
  }
  return false;
}

async function validateStationLod(faction, lod) {
  const path = join(stationRoot, faction, `${lod}.glb`);
  const rel = relative(root, path);
  expect(await exists(path), `Missing station LOD ${rel}`);
  if (!(await exists(path))) return;

  const raw = await readFile(path);
  expect(hasMeshoptMarker(raw), `Missing EXT_meshopt_compression in ${rel}`);

  const doc = await io.read(path);
  const docRoot = doc.getRoot();
  const nodes = docRoot.listNodes();
  const materials = docRoot.listMaterials();
  const matNames = new Set(materials.map((m) => m.getName()));
  const isFieldSuspended = FIELD_SUSPENDED_FACTIONS.has(faction);

  const rootNode = nodes.find((n) => n.getName() === 'RIMWARD_STATION_ROOT');
  const ringNode = nodes.find((n) => n.getName() === 'RIMWARD_RING_GROUP');
  const beaconNode = nodes.find((n) => n.getName() === 'RIMWARD_BEACON');
  expect(Boolean(rootNode), `Missing RIMWARD_STATION_ROOT in ${rel}`);
  expect(Boolean(ringNode), `Missing RIMWARD_RING_GROUP in ${rel}`);
  expect(Boolean(beaconNode), `Missing RIMWARD_BEACON in ${rel}`);
  if (rootNode) {
    expect(rootNode.getScale().every((v) => Math.abs(v - 1) < 1e-4), `Non-unit root scale in ${rel}`);
  }
  expect(matNames.has('RIMWARD_HULL'), `Missing RIMWARD_HULL material in ${rel}`);
  expect(matNames.has('RIMWARD_EMISSIVE') || matNames.has('RIMWARD_FIELD'), `Missing emissive/field material in ${rel}`);
  if (isFieldSuspended) {
    expect(matNames.has('RIMWARD_FIELD'), `Missing RIMWARD_FIELD material for ${faction} in ${rel}`);
  }
  expect(materials.length <= MAX_MATERIAL_SLOTS, `Too many materials (${materials.length} > ${MAX_MATERIAL_SLOTS}) in ${rel}`);

  let drawCalls = 0;
  let totalTris = 0;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  const byNode = {
    RIMWARD_HULL: [],
    RIMWARD_EMISSIVE: [],
    RIMWARD_GLAZE: [],
    RIMWARD_FIELD: [],
    RIMWARD_RING_HULL: [],
    RIMWARD_RING_EMISSIVE: [],
    RIMWARD_RING_GLAZE: [],
    RIMWARD_RING_FIELD: [],
  };
  const staticSolidTris = [];
  const ringSolidTris = [];

  for (const node of nodes) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const mat4 = node.getWorldMatrix();
    const nodeName = node.getName();
    const isHull = nodeName === 'RIMWARD_HULL';
    const isRingHull = nodeName === 'RIMWARD_RING_HULL';
    const isRingNode = nodeName.startsWith('RIMWARD_RING');
    const needTris = (!isFieldSuspended && (isHull || isRingHull)) || lod === 'lod0';

    for (const prim of mesh.listPrimitives()) {
      drawCalls++;
      totalTris += primitiveTriangles(prim);
      const pos = prim.getAttribute('POSITION');
      expect(Boolean(pos), `Missing POSITION in ${nodeName} (${rel})`);
      const col = prim.getAttribute('COLOR_0');
      expect(Boolean(col), `Missing COLOR_0 in ${nodeName} (${rel})`);
      if (isHull && col) {
        expect(!isColorUniform(prim), `Uniform COLOR_0 on RIMWARD_HULL in ${rel}`);
      }
      const badUv = firstBadUv(prim);
      expect(!badUv, `Out-of-range UV (${badUv}) on ${nodeName} in ${rel}`);
      const primMatName = prim.getMaterial()?.getName() ?? '';
      const isSolidMat = primMatName === 'RIMWARD_HULL' || primMatName === 'RIMWARD_GLAZE';
      if (pos) {
        const p = [0, 0, 0];
        const pts = needTris ? new Array(pos.getCount()) : null;
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, p);
          const wx = mat4[0] * p[0] + mat4[4] * p[1] + mat4[8] * p[2] + mat4[12];
          const wy = mat4[1] * p[0] + mat4[5] * p[1] + mat4[9] * p[2] + mat4[13];
          const wz = mat4[2] * p[0] + mat4[6] * p[1] + mat4[10] * p[2] + mat4[14];
          if (wx < minX) minX = wx;
          if (wx > maxX) maxX = wx;
          if (wy < minY) minY = wy;
          if (wy > maxY) maxY = wy;
          if (wz < minZ) minZ = wz;
          if (wz > maxZ) maxZ = wz;
          if (pts) pts[i] = [wx, wy, wz];
        }
        if (pts && prim.getMode() === 4) {
          const indices = prim.getIndices();
          const count = indices ? indices.getCount() : pos.getCount();
          const bucket = Object.hasOwn(byNode, nodeName) ? byNode[nodeName] : null;
          for (let t = 0; t + 2 < count; t += 3) {
            const a = pts[indices ? indices.getScalar(t) : t];
            const b = pts[indices ? indices.getScalar(t + 1) : t + 1];
            const c = pts[indices ? indices.getScalar(t + 2) : t + 2];
            if (bucket) bucket.push([a, b, c]);
            if (lod === 'lod0' && isSolidMat) {
              if (isRingNode) ringSolidTris.push([a, b, c]);
              else staticSolidTris.push([a, b, c]);
            }
          }
        }
      }
    }
  }

  expect(drawCalls <= MAX_DRAW_CALLS, `Too many draw calls (${drawCalls} > ${MAX_DRAW_CALLS}) in ${rel}`);
  expect(totalTris > 0 && totalTris <= MAX_TRIANGLES[lod],
    `Triangle count ${Math.round(totalTris)} out of (0, ${MAX_TRIANGLES[lod]}] in ${rel}`);
  const maxXZ = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minZ), Math.abs(maxZ));
  expect(maxXZ <= MEGA_RADIUS_XZ && minY >= MEGA_MIN_Y && maxY <= MEGA_MAX_Y,
    `Envelope breach in ${rel}: xz<=${maxXZ.toFixed(2)}, y=[${minY.toFixed(2)}, ${maxY.toFixed(2)}]`);
  const isMega = maxXZ > 40.0;
  expect(isMega, `Station ${rel} is not unified mega-station scale (maxXZ=${maxXZ.toFixed(2)} <= 40)`);

  // +X fly-in docking canyon clearance check on lod0 for mega-stations:
  // zero solid static triangles and zero Y-swept rotating ring triangles inside
  // x >= 33.5, |z| < 8.5, y in (-4.3, +6.4).
  let canyonStaticHits = 0;
  let canyonRingHits = 0;
  if (lod === 'lod0' && isMega) {
    for (const [a, b, c] of staticSolidTris) {
      if (triangleIntrudesCanyon(a, b, c, false)) canyonStaticHits++;
    }
    for (const [a, b, c] of ringSolidTris) {
      if (triangleIntrudesCanyon(a, b, c, true)) canyonRingHits++;
    }
    expect(canyonStaticHits === 0,
      `Docking canyon intrusion in ${rel}: ${canyonStaticHits} static solid triangle(s) inside x>=${CANYON_MIN_X}, |z|<${CANYON_HALF_Z}, y in (${CANYON_MIN_Y},${CANYON_MAX_Y})`);
    expect(canyonRingHits === 0,
      `Rotating ring clips docking canyon in ${rel}: ${canyonRingHits} ring solid triangle(s) sweep into r>=${CANYON_MIN_X}, y in (${CANYON_MIN_Y},${CANYON_MAX_Y})`);
  }

  // Tight 0.5u single-mass structural connectivity across ALL THREE LODs (lod0/lod1/lod2)
  // for both static RIMWARD_HULL and rotating RIMWARD_RING_HULL (catching sub-4u air gaps
  // AND LOD1/LOD2 connector drops). Unknowables is the sole field-suspended exemption.
  let hullTag = '';
  let ringTag = '';
  if (!isFieldSuspended) {
    if (byNode.RIMWARD_HULL.length > 0) {
      const hConn = analyzeTrisVoxelConnectivity(byNode.RIMWARD_HULL, HULL_VOXEL_CELL);
      expect(hConn.count === 1,
        `Disconnected RIMWARD_HULL in ${rel} (${HULL_VOXEL_CELL}u grid): ${hConn.count} components (primary ${(hConn.ratio * 100).toFixed(1)}%)`);
      hullTag = ` hull=${hConn.count}c/${(hConn.ratio * 100).toFixed(0)}%`;
    }
    if (byNode.RIMWARD_RING_HULL.length > 0) {
      const rConn = analyzeTrisVoxelConnectivity(byNode.RIMWARD_RING_HULL, HULL_VOXEL_CELL);
      expect(rConn.count === 1,
        `Fragmented RIMWARD_RING_HULL in ${rel} (${HULL_VOXEL_CELL}u grid): ${rConn.count} components (primary ${(rConn.ratio * 100).toFixed(1)}%)`);
      ringTag = ` ring=${rConn.count}c`;
    }
  }

  // Precision lod0 attachment, ring grounding, field-anchor, and beacon seating checks.
  let extraTag = '';
  if (lod === 'lod0') {
    const hullGrid = new TriGrid(byNode.RIMWARD_HULL, 2.0);
    const ringGrid = new TriGrid(byNode.RIMWARD_RING_HULL, 2.0);
    const solidGrid = new TriGrid([...staticSolidTris, ...ringSolidTris], 2.0);

    if (beaconNode) {
      const bm = beaconNode.getWorldMatrix();
      const bx = bm[12], by = bm[13], bz = bm[14];
      const bMaxXZ = Math.max(Math.abs(bx), Math.abs(bz));
      expect(bMaxXZ <= MEGA_RADIUS_XZ && by >= MEGA_MIN_Y && by <= MEGA_MAX_Y,
        `RIMWARD_BEACON outside envelope in ${rel}: (${bx.toFixed(1)},${by.toFixed(1)},${bz.toFixed(1)})`);
      const bDist = solidGrid.nearestDist(bx, by, bz);
      expect(bDist <= MAX_BEACON_GAP,
        `Floating RIMWARD_BEACON in ${rel}: (${bx.toFixed(1)},${by.toFixed(1)},${bz.toFixed(1)}) is ${bDist.toFixed(2)}u from solid hull (>${MAX_BEACON_GAP}u)`);
      extraTag += ` beacon=${bDist.toFixed(2)}u`;
    }

    if (!isFieldSuspended) {
      if (byNode.RIMWARD_RING_HULL.length > 0 && byNode.RIMWARD_HULL.length > 0) {
        const ringGap = minDistTrisToGrid(byNode.RIMWARD_RING_HULL, hullGrid, 0.01, 1.0);
        expect(ringGap <= MAX_RING_HULL_GAP,
          `Floating RIMWARD_RING_HULL in ${rel}: min gap to RIMWARD_HULL is ${ringGap.toFixed(2)}u (>${MAX_RING_HULL_GAP}u)`);
        extraTag += ` ringGap=${ringGap.toFixed(2)}u`;
      }
      for (const [label, tris, grid] of [
        ['RIMWARD_EMISSIVE', byNode.RIMWARD_EMISSIVE, hullGrid],
        ['RIMWARD_GLAZE', byNode.RIMWARD_GLAZE, hullGrid],
        ['RIMWARD_RING_EMISSIVE', byNode.RIMWARD_RING_EMISSIVE, ringGrid],
        ['RIMWARD_RING_GLAZE', byNode.RIMWARD_RING_GLAZE, ringGrid],
      ]) {
        if (tris.length === 0) continue;
        const att = countDetachedShells(tris, grid, MAX_ATTACH_GAP);
        expect(att.detached === 0,
          `Floating ${label} in ${rel}: ${att.detached}/${att.total} shell(s) > ${MAX_ATTACH_GAP}u from hull (max=${att.maxDist.toFixed(2)}u near ${att.worstCenter})`);
      }
    } else {
      // Field-suspended station (unknowables): verify field geometry exists and
      // all obsidian monoliths & ring shards sit anchored within the glowing energy field.
      const fieldTris = [...byNode.RIMWARD_FIELD, ...byNode.RIMWARD_RING_FIELD];
      expect(fieldTris.length > 0, `Empty RIMWARD_FIELD geometry in ${rel}`);
      if (fieldTris.length > 0) {
        const fieldGrid = new TriGrid(fieldTris, 2.0);
        const hField = countDetachedShells(byNode.RIMWARD_HULL, fieldGrid, MAX_FIELD_ANCHOR_GAP);
        expect(hField.detached === 0,
          `Stray field-detached RIMWARD_HULL in ${rel}: ${hField.detached}/${hField.total} monolith(s) > ${MAX_FIELD_ANCHOR_GAP}u from RIMWARD_FIELD (max=${hField.maxDist.toFixed(2)}u near ${hField.worstCenter})`);
        const rField = countDetachedShells(byNode.RIMWARD_RING_HULL, fieldGrid, MAX_FIELD_ANCHOR_GAP);
        expect(rField.detached === 0,
          `Stray field-detached RIMWARD_RING_HULL in ${rel}: ${rField.detached}/${rField.total} shard(s) > ${MAX_FIELD_ANCHOR_GAP}u from RIMWARD_FIELD (max=${rField.maxDist.toFixed(2)}u near ${rField.worstCenter})`);
        const rEmiss = countDetachedShells(byNode.RIMWARD_RING_EMISSIVE, ringGrid, MAX_ATTACH_GAP);
        expect(rEmiss.detached === 0,
          `Floating RIMWARD_RING_EMISSIVE in ${rel}: ${rEmiss.detached}/${rEmiss.total} > ${MAX_ATTACH_GAP}u`);
        extraTag += ` field=${fieldTris.length}t/anchored`;
      }
    }
  }

  const canyonTag = (lod === 'lod0' && isMega)
    ? ` canyon=${canyonStaticHits === 0 && canyonRingHits === 0 ? 'CLEAR' : `HIT(${canyonStaticHits}/${canyonRingHits})`}`
    : '';
  const boundsTag = lod === 'lod0'
    ? ` bounds=x[${minX.toFixed(1)},${maxX.toFixed(1)}] y[${minY.toFixed(1)},${maxY.toFixed(1)}] z[${minZ.toFixed(1)},${maxZ.toFixed(1)}]`
    : '';
  console.log(`  ${faction}/${lod}: tris=${Math.round(totalTris)} calls=${drawCalls} size=${(raw.byteLength / 1024).toFixed(1)}KB${boundsTag}${hullTag}${ringTag}${extraTag}${canyonTag}`);

  checked++;
}

async function validateStationMaterials(faction) {
  let okCount = 0;
  let totalBytes = 0;
  for (const spec of STATION_TEXTURE_SPECS) {
    const texPath = join(materialRoot, faction, `${spec.name}.ktx2`);
    const rel = relative(root, texPath);
    const present = await exists(texPath);
    expect(present, `Missing station material texture ${rel}`);
    if (!present) continue;

    const bytes = new Uint8Array(await readFile(texPath));
    totalBytes += bytes.byteLength;
    let tex;
    try {
      tex = readKtx(bytes);
    } catch (err) {
      expect(false, `Corrupt KTX2 header in ${rel}: ${err?.message ?? err}`);
      continue;
    }

    expect(
      tex.pixelWidth === spec.size && tex.pixelHeight === spec.size,
      `Dimension mismatch in ${rel}: got ${tex.pixelWidth}x${tex.pixelHeight}, expected ${spec.size}x${spec.size}`,
    );
    expect(
      tex.levelCount > 1,
      `Missing mipmaps in ${rel}: levelCount=${tex.levelCount} (expected > 1)`,
    );
    const transfer = tex.dataFormatDescriptor[0]?.transferFunction;
    const expectedLabel = spec.transfer === KHR_DF_TRANSFER_SRGB ? 'sRGB' : 'linear';
    expect(
      transfer === spec.transfer,
      `Transfer function mismatch in ${rel}: got ${transfer}, expected ${spec.transfer} (${expectedLabel})`,
    );
    expect(
      tex.supercompressionScheme !== KHR_SUPERCOMPRESSION_NONE,
      `Missing KTX2 supercompression in ${rel}`,
    );
    okCount++;
    texturesChecked++;
  }
  console.log(`  ${faction}/materials: ${okCount}/${STATION_TEXTURE_SPECS.length} KTX2 size=${(totalBytes / 1024).toFixed(1)}KB`);
}

const t0 = Date.now();
const factions = await discoverFactions();
if (factions.length === 0) {
  console.error('No station GLB directories found under public/assets/stations/');
  process.exit(1);
}

for (const faction of factions) {
  const blendPath = join(sourceRoot, `${faction}.blend`);
  expect(await exists(blendPath), `Missing source blend ${relative(root, blendPath)}`);
  for (const lod of ['lod0', 'lod1', 'lod2']) {
    await validateStationLod(faction, lod);
  }
  await validateStationMaterials(faction);
}

const elapsedSec = ((Date.now() - t0) / 1000).toFixed(1);
if (failures.length > 0) {
  console.error(`STATION VALIDATION FAILED (${failures.length} issue(s)) in ${elapsedSec}s:`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`STATION VALIDATION PASS (${factions.length} faction(s), ${checked} LOD GLBs and ${texturesChecked} KTX2 maps checked in ${elapsedSec}s).`);
