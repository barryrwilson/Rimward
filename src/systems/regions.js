import * as THREE from 'three';
import { SYSTEMS } from '../game/state.js';
import { styleFor } from '../game/faction-style.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { regionsOf, lanesOf, trimmedLaneSegment, CORRIDOR_RADIUS } from '../game/regions.js';

/**
 * X4-Style In-System Sub-Regions & Orbital Superhighway Presentation.
 *
 * Turns P5b sub-regions and transit lanes into genuinely monumental, navigable
 * outer orbital zones across a 100-200 km X4 sector:
 *  - Glowing instanced orbital highway guide rings spaced along every lane
 *    (oriented cleanly perpendicular to the corridor segment — 1 draw call)
 *  - Bright directional lane beacon streams (1 draw call)
 *  - Monumental 3D modular landmarks at each outer sub-region ('outpost' agrarian
 *    ring complex, 'field' refinery spire, 'wreck' colossal skeletal hulk,
 *    'anomaly' monolith arcs) so riding a highway delivers you to a real place!
 *  - Static lane root (no global root rotation) so visual rings stay 100% locked
 *    onto corridorAt() physics; only local outpost rings spin smoothly.
 */

const RNG_SALT = 0x5b350000;
const BEACON_LIFT = 85;

const _dummy = new THREE.Object3D();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Soft circular glow sprite so PointsMaterial beacons never draw flat squares. */
function makeBeaconDotTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.68)');
  grad.addColorStop(0.50, 'rgba(255,255,255,0.18)');
  grad.addColorStop(0.78, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.95, 'rgba(255,255,255,0.0)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Remove the subtree from the scene and dispose every owned resource once. */
function disposeObject(root) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const mat of mats) {
      if (!mat) continue;
      materials.add(mat);
      if (mat.map && mat.map.isTexture) textures.add(mat.map);
    }
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) mat.dispose();
  for (const tex of textures) tex.dispose();
  root.parent?.remove(root);
}

const KIND_TINT = {
  outpost: 0xffd27a,
  field: 0x9aa7b8,
  wreck: 0xc24c38,
  anomaly: 0x7fe0a8,
};

function addSubRegionStructure(root, region, style, mats, geos, spinners) {
  const [cx, cy, cz] = region.center;
  const group = new THREE.Group();
  group.name = `region-structure-${region.id || region.kind}`;
  group.position.set(cx, cy, cz);

  if (region.kind === 'outpost') {
    // Monumental 760 u orbital agrarian / relay ring outpost
    const spine = new THREE.Mesh(geos.cyl, mats.hull);
    spine.scale.set(42, 420, 42);
    group.add(spine);
    const ring = new THREE.Group();
    const torus = new THREE.Mesh(geos.outpostRing, mats.dark);
    torus.rotation.x = Math.PI * 0.5;
    ring.add(torus);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const deck = new THREE.Mesh(geos.box, i % 2 === 0 ? mats.hull : mats.glow);
      deck.position.set(Math.cos(a) * 340, 0, Math.sin(a) * 340);
      deck.rotation.y = -a;
      deck.scale.set(34, 24, 92);
      ring.add(deck);
    }
    group.add(ring);
    spinners.push({ obj: ring, rate: 0.032 });
  } else if (region.kind === 'field') {
    // Deep-belt industrial ore refinery & tall sorting beacon spire
    const tower = new THREE.Mesh(geos.cyl, mats.dark);
    tower.scale.set(34, 460, 34);
    group.add(tower);
    for (const dy of [-110, 0, 110]) {
      const drum = new THREE.Mesh(geos.box, mats.hull);
      drum.position.set(0, dy, 0);
      drum.scale.set(170, 34, 64);
      drum.rotation.y = dy * 0.01;
      group.add(drum);
    }
    const beacon = new THREE.Mesh(geos.box, mats.glow);
    beacon.position.set(0, 242, 0);
    beacon.scale.set(18, 18, 18);
    group.add(beacon);
  } else if (region.kind === 'wreck') {
    // Colossal broken capital-ship keel & ribcage (~780 u derelict salvage yard)
    const keel = new THREE.Mesh(geos.box, mats.dark);
    keel.scale.set(42, 32, 740);
    keel.rotation.set(0.18, 0.42, 0.25);
    group.add(keel);
    for (let k = -3; k <= 3; k++) {
      const rib = new THREE.Mesh(geos.box, mats.hull);
      rib.position.set(k * 28, k * 14, k * 82);
      rib.rotation.set(0.18, 0.42, 0.25 + k * 0.06);
      rib.scale.set(168, 18, 22);
      group.add(rib);
    }
    const distress = new THREE.Mesh(geos.box, mats.beacon);
    distress.position.set(0, 95, 0);
    distress.scale.set(16, 16, 16);
    group.add(distress);
  } else {
    // Eerie rotating anomaly monolith rings
    const ringA = new THREE.Mesh(geos.outpostRing, mats.glow);
    ringA.scale.setScalar(0.75);
    group.add(ringA);
    const ringB = new THREE.Mesh(geos.outpostRing, mats.beacon);
    ringB.scale.setScalar(0.52);
    ringB.rotation.x = Math.PI * 0.35;
    group.add(ringB);
    spinners.push({ obj: ringA, rate: 0.045 });
    spinners.push({ obj: ringB, rate: -0.06 });
  }

  root.add(group);
  void style;
}

export function initRegions(ctx) {
  let root = null;
  const spinners = [];

  function build(def) {
    withoutGlobalRandom(() => {
      const regions = regionsOf(def);
      if (!regions.length) return;
      root = new THREE.Group();
      root.name = 'regions';
      root.position.copy(ctx.config.world.sunPosition);
      ctx.scene.add(root);
      spinners.length = 0;

      const rng = makeRng(RNG_SALT + ((def.worldSeed | 0) >>> 0));
      const style = styleFor(def.faction);
      const accent = style?.accent ?? 0x6ff2e0;
      const beacon = style?.beacon ?? 0xffdca0;
      const hullColor = style?.hull ?? 0x7c5a40;
      const counts = {
        system: def.id,
        worldSeed: def.worldSeed,
        regions: regions.length,
        lanes: 0,
        sceneryPoints: 0,
        beaconNodes: 0,
        highwayRings: 0,
        drawCalls: 0,
        triangles: 0,
      };

      const sharedGeos = {
        box: new THREE.BoxGeometry(1, 1, 1),
        cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
        outpostRing: new THREE.TorusGeometry(340, 14, 8, 56),
      };
      const sharedMats = {
        hull: new THREE.MeshStandardMaterial({ color: hullColor, metalness: 0.45, roughness: 0.5 }),
        dark: new THREE.MeshStandardMaterial({ color: 0x262c36, metalness: 0.6, roughness: 0.42 }),
        glow: new THREE.MeshBasicMaterial({ color: accent }),
        beacon: new THREE.MeshBasicMaterial({ color: beacon }),
      };

      const dotTex = makeBeaconDotTexture();

      // --- 1. Per-region mineral/scenery clouds + monumental 3D structures ---
      for (let i = 0; i < regions.length; i++) {
        const region = regions[i];
        if (!region || !Array.isArray(region.center)) continue;
        const pointCount = 90 + Math.floor(rng() * 70);
        const positions = new Float32Array(pointCount * 3);
        const colors = new Float32Array(pointCount * 3);
        const color = new THREE.Color();
        const tint = new THREE.Color(KIND_TINT[region.kind] ?? accent);
        const [cx, cy, cz] = region.center;
        const rad = region.radius ?? 600;
        for (let k = 0; k < pointCount; k++) {
          const a = rng() * Math.PI * 2;
          const r = Math.sqrt(rng()) * rad;
          positions[k * 3 + 0] = cx + Math.cos(a) * r;
          positions[k * 3 + 1] = cy + (rng() - 0.5) * rad * 0.28;
          positions[k * 3 + 2] = cz + Math.sin(a) * r;
          color.copy(tint).multiplyScalar(0.6 + rng() * 0.4);
          colors[k * 3 + 0] = color.r;
          colors[k * 3 + 1] = color.g;
          colors[k * 3 + 2] = color.b;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const points = new THREE.Points(geo, new THREE.PointsMaterial({
          size: 14,
          sizeAttenuation: true,
          map: dotTex,
          vertexColors: true,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }));
        points.name = 'region-scenery-' + i;
        points.userData = { regionId: region.id ?? '', kind: region.kind ?? '', count: pointCount };
        points.frustumCulled = true;
        root.add(points);
        counts.sceneryPoints += pointCount;
        counts.drawCalls += 1;

        addSubRegionStructure(root, region, style, sharedMats, sharedGeos, spinners);
        counts.drawCalls += 3;
      }

      // --- 2. X4-Style Glowing Orbital Highway Rings & Beacons ---------------
      const lanes = lanesOf(def);
      const ringTransforms = [];
      const beaconPos = [];
      const beaconCol = [];
      const bColor = new THREE.Color();

      for (const lane of lanes) {
        const seg = trimmedLaneSegment(def, lane);
        if (!seg) continue;
        const [a, b] = [seg.a, seg.b];
        counts.lanes += 1;
        const len = seg.length;
        if (!(len > 100)) continue;
        _dir.set(seg.dirX, seg.dirY, seg.dirZ);

        // Space glowing highway guide rings along the EXACT trimmed physical lane,
        // with entry/exit portals sitting cleanly at t=0 and t=1!
        const ringStep = len > 8000 ? 1850 : 950;
        const ringCount = Math.max(3, Math.min(24, Math.floor(len / ringStep) + 1));
        for (let k = 0; k < ringCount; k++) {
          const frac = ringCount > 1 ? k / (ringCount - 1) : 0.5;
          const dist = frac * len;
          ringTransforms.push({
            x: a[0] + _dir.x * dist,
            y: a[1] + _dir.y * dist,
            z: a[2] + _dir.z * dist,
            dx: _dir.x,
            dy: _dir.y,
            dz: _dir.z,
            portal: k === 0 || k === ringCount - 1,
          });
        }

        const nodeCount = Math.max(8, Math.min(36, Math.round(len / 900)));
        for (let k = 0; k < nodeCount; k++) {
          const t = (k + 0.5) / nodeCount;
          const jitter = (rng() - 0.5) * CORRIDOR_RADIUS * 0.25;
          beaconPos.push(
            a[0] + (b[0] - a[0]) * t,
            a[1] + (b[1] - a[1]) * t + BEACON_LIFT,
            a[2] + (b[2] - a[2]) * t + jitter,
          );
          bColor.set(k % 3 === 0 ? beacon : accent).multiplyScalar(0.85 + rng() * 0.25);
          beaconCol.push(bColor.r, bColor.g, bColor.b);
          counts.beaconNodes += 1;
        }
      }

      if (ringTransforms.length) {
        const hoopGeo = new THREE.TorusGeometry(118, 3.8, 6, 28);
        const hoopMat = new THREE.MeshBasicMaterial({
          color: accent,
          transparent: true,
          opacity: 0.42,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const ringsInst = new THREE.InstancedMesh(hoopGeo, hoopMat, ringTransforms.length);
        ringsInst.name = 'region-highway-rings';
        ringsInst.frustumCulled = false;
        const q = new THREE.Quaternion();
        for (let i = 0; i < ringTransforms.length; i++) {
          const r = ringTransforms[i];
          _dir.set(r.dx, r.dy, r.dz).normalize();
          q.setFromUnitVectors(_zAxis, _dir);
          _dummy.position.set(r.x, r.y, r.z);
          _dummy.quaternion.copy(q);
          _dummy.scale.setScalar(r.portal ? 1.45 : 1);
          _dummy.updateMatrix();
          ringsInst.setMatrixAt(i, _dummy.matrix);
        }
        ringsInst.instanceMatrix.needsUpdate = true;
        root.add(ringsInst);
        counts.highwayRings = ringTransforms.length;
        counts.drawCalls += 1;
      }

      if (beaconPos.length) {
        const beaconGeo = new THREE.BufferGeometry();
        beaconGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(beaconPos), 3));
        beaconGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(beaconCol), 3));
        const beacons = new THREE.Points(beaconGeo, new THREE.PointsMaterial({
          size: 32,
          sizeAttenuation: true,
          map: dotTex,
          vertexColors: true,
          transparent: true,
          opacity: 0.92,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }));
        beacons.name = 'region-lane-beacons';
        beacons.frustumCulled = false;
        root.add(beacons);
        counts.drawCalls += 1;
      }

      root.userData.regions = counts;
    });
  }

  function rebuild(to) {
    disposeObject(root);
    root = null;
    spinners.length = 0;
    const def = SYSTEMS[to];
    if (!def) return;
    build(def);
  }

  function update(dt) {
    for (let i = 0; i < ctx.lastEvents.length; i++) {
      if (ctx.lastEvents[i].type === 'systemLoaded') {
        rebuild(ctx.lastEvents[i].to);
        break;
      }
    }
    if (!root) return;
    if (ctx.settings?.reducedMotion === true) return;
    for (let i = 0; i < spinners.length; i++) {
      spinners[i].obj.rotation.y += spinners[i].rate * dt;
    }
  }

  const initial = SYSTEMS[ctx.world.currentSystem];
  if (initial) build(initial);
  return { update };
}
