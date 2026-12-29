import * as THREE from 'three';
import { createShipState, U, POWER, JUMP, TRAVEL_DRIVE, subsystemStatus } from '../game/state.js';
import {
  travelSpeedFor,
  clearTravelDrive,
  stationProximityBrake,
  createTravelAudio,
} from '../game/travel-drive.js';
import { hoverTurnRateFor } from '../game/flight-feel.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { PHY } from '../game/physics.js';
import { collectBodies, resolveMover } from '../game/collision.js';
import {
  buildBvhFromMeshes,
  buildHullProbes,
  colliderWorldRadius,
} from '../game/mesh-bvh.js';
import { P, SHIP_SCALE, scaleFor } from '../game/ship-scale.js';
import {
  applyFlightEnvelope,
  registerPlayerRemount,
} from '../game/hangar.js';
import { turretCountFor } from '../game/weapon-fit.js';
import { syncTurretRig, removeTurretRig } from './turret-rig.js';
import {
  syncHardpointRig,
  removeHardpointRig,
  extractCuratedTurretSlots,
} from './hardpoint-rig.js';
import { buildPlayerPlatedMesh, animateShipMesh } from './npc.js';
import { primeShipAsset, releaseShipAsset } from './ship-assets.js';
import {
  LIVING_CADENCE,
  SWIM_IDLE_HZ,
  SWIM_CRUISE_HZ,
  cadenceFor,
  classCruise,
} from '../game/living-cadence.js';
import { LIVING_GAIT, gaitFor } from '../game/living-gait.js';
import { berthHeld } from './overlay-policy.js';
import { registerBerthFlight } from '../game/launch-clearance.js';
import { applyPadSpeedGovernor } from '../game/pad-speed-governor.js';
import { corridorMultiplier, corridorInfo } from '../game/regions.js';
import { SYSTEMS } from '../game/state.js';
import { createAfterburnerFx } from './afterburner-fx.js';

export { applyFlightEnvelope };

/**
 * Ship system — a LIVING ship: grown, not built. Swims through space like a
 * manta/whale/amoeba hybrid. The hull is a sculpted sphere deformed per-frame
 * by four layered motion fields, all of which run forever — the ship is never
 * still, even at zero throttle:
 *
 *   1. Swim wave  — whale-like traveling wave along the spine, growing toward
 *                   the tail; frequency/amplitude scale with speed but have a
 *                   nonzero idle floor.
 *   2. Wing flap  — manta-like flap of the wing membranes, tips lagging root.
 *   3. Breathing  — slow (~4 s) radial expansion/contraction; the emissive
 *                   veins brighten on the exhale.
 *   4. Heartbeat  — subtle ~1.1 Hz thump layered on the breath + vein glow.
 *   No propulsion organs: thrust reads as a bioluminescent surge through the
 *   vein network and a faster, deeper swim stroke. No nozzle, no glow pods.
 *   Plus a low-amplitude amoeba shimmer on the skin and an idle hover bob
 *   (fades out with speed) applied to the flesh child so the flight transform
 *   and chase cam are unaffected. Mood (ctx.bio.mood, §14.6) modulates the
 *   swim/flap rate, vein emissive tint/intensity, and idle jitter.
 *
 * FLIGHT (doc §5): fun-first, non-Newtonian, full 6DOF. Mouse offset
 * pitches and yaws the nose. Q/E rolls around the nose so the player
 * sets what “up” is. Chase and third cameras use the ship's up, not
 * world Y. Yaw/pitch/roll rate is hoverTurnRateFor(class, speed) from
 * flight-feel.js. Velocity eases toward
 * forward × (creep + throttle × (maxSpeed − creep)) with an acceleration
 * clamp plus artificial drag so she settles in ~stopTime at zero throttle.
 * Signature verbs: afterburner (§5.2, ×2 for 6 s, 8 s cooldown, FOV kick
 * §5.4) and vector-hold drift (§5.2, 4 s max, 6 s cooldown, velocity
 * re-aligns to facing over 0.8 s on release). Lateral/vertical strafe
 * rides along the ship's right/up axes.
 *
 * Afterburner VFX (afterburner-fx.js): restrained, volumetric, turn-bending 3D
 * systems for Mech (nozzle-anchored 3-layer 3D-FBM plasma jet, standing Mach
 * shock-diamond core, vacuum-expansion ion bell & fine velocity-aligned micro-
 * sparks in faction glow/beacon hues) vs Living (skin-hugging FBM bioluminescent
 * current wave, unfurling 3D pelagic silk fin-veils with transverse caustic
 * ripples & delicate pinpoint plankton motes in live mood + vein violet hues).
 * Respects ctx.settings.reducedMotion.
 *
 * Owns ctx.ship (object/velocity/speed/burner/drift state) and ctx.player
 * (state record via createShipState); positions ctx.camera every frame.
 * Hit shake is a decaying camera-local offset after chase/third/first
 * placement (lastEvents only; reducedMotion / docked / jump → 0).
 * Weapon recoil (playerFire cannon/disruptor) is a decaying flesh-child
 * kick (local +Z / +Y) plus a small camera punch on the same shake path.
 * It never writes ship.velocity, input.throttle, or flags.matchSpeed.
 * Ship nose points along local -Z; the chase cam sits behind at local
 * (0, 4, 12). All scratch objects are module/init-scope — update() performs
 * zero allocations (vertex data is mutated in place).
 */

// Module-scope scratch (reused every frame; no per-frame allocation).
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _targetVelocity = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _realignFrom = new THREE.Vector3();
// Berth release pose (issue #65): current nose, target radial, minimal rotation.
const _launchFrom = new THREE.Vector3();
const _launchDir = new THREE.Vector3();
const _launchQuat = new THREE.Quaternion();
const _camAnchor = new THREE.Vector3();
const _camOffset = new THREE.Vector3(0, 4, 12); // chase: on-axis, behind + above
// Past the hull tip (ellipsoid z radius ~2.1). Eyes at z=-1.45 must not fill glass.
export const FIRST_PERSON_NOSE = new THREE.Vector3(0, 0.45, -2.8);
const _noseOffset = FIRST_PERSON_NOSE;
const _lockLast = new THREE.Vector3();
const _lockInst = new THREE.Vector3();
const _lockVel = new THREE.Vector3(); // smoothed lock world velocity (rock MATCH)
const _lookTarget = new THREE.Vector3();
const _moodColor = new THREE.Color(0x4fe0c8); // lerped toward the mood tint
const _corridorState = { active: false, dirX: 0, dirY: 0, dirZ: 1, cx: 0, cy: 0, cz: 0 };
const _velDir = new THREE.Vector3();
const _hwyDir = new THREE.Vector3();
const _targetColor = new THREE.Color();
const _eyeBaseColor = new THREE.Color(0x9ffff0);
const _eyeSurgeColor = new THREE.Color(0xe6fffc);

// Hull bounce: reused every frame. collectBodies / resolveMover write in place.
const _bodies = { count: 0, items: [] };
const _hit = {
  px: 0, py: 0, pz: 0,
  vx: 0, vy: 0, vz: 0,
  hit: false, kind: null, speed: 0,
  nx: 0, ny: 0, nz: 0, overlap: 0,
};
const BODY_HIT_EMIT_GAP = 0.15;
let lastEmitAt = -1;
const _padGovFlags = {
  docked: false,
  jumping: false,
  berthHold: false,
  paused: false,
  dockPressed: false,
  burnerActive: false,
  apDock: false,
};
const _padBayPos = { x: 0, y: 0, z: 0 };

// Bio-expression tuning (§14: alive before a status label).
const COLOR_LERP_RATE = 3; // 1/s — mood color easing
const GROWTH_SCALE_MAX = 0.15; // hull grows up to +15% with ctx.bio.growth
const BREATH_SCALE_LERP = 4; // 1/s — smooths breath-depth pops on mood change
const SCAR_THRESHOLD_STEP = 0.18; // wounds per revealed scar patch
// Fixed scar anchor points on the hull (dorsal/ventral/flank), revealed by
// wound severity. Meshes are built once; per-frame work is visibility only.
const SCAR_ANCHORS = [
  [1.15, 0.28, -0.9],
  [-1.6, 0.22, 0.1],
  [0.45, 0.34, 0.85],
  [-0.75, -0.24, -0.5],
  [2.05, 0.14, 0.45],
];

const CAMERA_LERP_RATE = 6; // 1/s — frame-rate independent smoothing
const LOOK_AHEAD = 25; // chase: units in front of the ship the camera aims at
// Hit shake (FX-01): decaying local offset after placement. Caps keep the
// aim glass usable. Decay ~0.2 s (e^{-12·0.2} ≈ 0.09 leftover).
const SHAKE_DECAY = 12; // 1/s
const SHAKE_HIT_PER_DMG = 0.03; // playerHit — cannon 8 → 0.24 u
const SHAKE_BODY_PER_SPEED = 0.012; // bodyHit scrape
const SHAKE_BODY_PER_DMG = 0.03; // bodyHit after combat fills damage
const SHAKE_WRECK_AMP = 0.07; // nearby npcDestroyed rumble
const SHAKE_WRECK_DIST = 80;
const SHAKE_CHASE_MAX = 0.35;
const SHAKE_FIRST_MAX = 0.12;
const SHAKE_FIRE_CANNON = 0.055; // playerFire punch — well under first-person cap
const SHAKE_FIRE_DISRUPTOR = 0.08;
const RECOIL_DECAY = 12; // 1/s — ~0.2 s envelope, same as SHAKE_DECAY
const RECOIL_CANNON_Z = 0.16; // flesh local +Z = backward (nose = −Z)
const RECOIL_CANNON_Y = 0.07;
const RECOIL_DISRUPTOR_Z = 0.22;
const RECOIL_DISRUPTOR_Y = 0.1;
const _shakeWorld = new THREE.Vector3(); // last applied world offset (un-applied before lerp)
// Third: wide tactical follow (Everspace 2 / No Man's Sky style) — shallow
// ~18° elevation, far downrange look-ahead (~3.5° pitch down) so distant
// horizons and stations stay aligned with the reticle, true 1:1 hull scale,
// +6° peripheral FOV, and softer spring-arm follow with subtle speed pullback.
const THIRD_HEIGHT = 7.2;
const THIRD_BACK = 22;
const THIRD_LOOK_AHEAD = 95;
const THIRD_FOV_BONUS = 6;
const THIRD_LERP_RATE = 4.2;
const THIRD_SPEED_PULLBACK = 3.5;
const THIRD_STRAFE_LEAD = 1.6;
const FOV_LERP_RATE = 5; // 1/s — afterburner FOV kick easing (§5.4)

// Flight feel (§5.1/§5.3). Live yaw/pitch/roll: hoverTurnRateFor in flight-feel.js.
const AUTOBANK_LERP_RATE = 7; // 1/s — ease leftover visual bank back to 0
const ENGINE_OUT_THRUST = 0.3; // §6.5: engine-out caps thrust at 30%

// Living-motion tuning. Idle/cruise Hz live in living-cadence.js (BIO-06).
const BREATH_HZ = 0.25; // ~4 s breath cycle
const HEART_HZ = 1.1; // resting heartbeat

// Mood visuals (§14.6): swim/flap rate multiplier, vein emissive tint +
// intensity multiplier, idle jitter amplitude, anxious flicker flag, and
// whole-body breath rate/depth. Serene is the baseline look.
const MOOD_VISUALS = {
  serene: { rate: 1.0, tint: 0x4fe0c8, glow: 1.0, jitter: 0, flicker: 0, breathHz: 0.2, breathDepth: 0.015 }, // warm teal, slow/deep
  keen: { rate: 1.25, tint: 0xb8ffe8, glow: 1.25, jitter: 0, flicker: 0, breathHz: 0.35, breathDepth: 0.012 }, // bright, eager
  anxious: { rate: 1.0, tint: 0xd8dce8, glow: 1.0, jitter: 1, flicker: 1, breathHz: 0.65, breathDepth: 0.006 }, // pale, flickering, fast/shallow
  pained: { rate: 0.6, tint: 0x8a86a0, glow: 0.6, jitter: 0, flicker: 0, breathHz: 0.16, breathDepth: 0.008 }, // slow, dim
  feral: { rate: 1.5, tint: 0xff2a66, glow: 1.1, jitter: 0, flicker: 0, breathHz: 0.55, breathDepth: 0.02 }, // hot red-violet, fast/deep
};
const ANXIOUS_JITTER_AMP = 0.05; // world units of idle flesh tremor

/**
 * Bioluminescent vein texture: branching random-walk lines on dark flesh.
 *
 * Exported so the Models Browser can build the Player hull as the rebuild's
 * scale anchor (docs/FactionShipRebuildPlan.md §5). Forking this sculpt into a
 * second copy would let the yardstick drift away from the ship it measures.
 */
export function makeVeinTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  g.shadowBlur = 6;

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647; // deterministic
    return seed / 2147483647;
  };

  for (let vein = 0; vein < 42; vein++) {
    const magenta = vein % 6 === 0;
    const color = magenta ? '#c86bff' : '#46ffe0';
    g.strokeStyle = color;
    g.shadowColor = color;
    g.lineWidth = 1 + rand() * 1.6;
    g.globalAlpha = 0.35 + rand() * 0.5;

    let x = rand() * w;
    let y = rand() * h;
    let angle = rand() * Math.PI * 2;
    g.beginPath();
    g.moveTo(x, y);
    const segments = 24 + (rand() * 40) | 0;
    for (let s = 0; s < segments; s++) {
      angle += (rand() - 0.5) * 0.9;
      x += Math.cos(angle) * 7;
      y += Math.sin(angle) * 7;
      // wrap so veins flow across UV seams
      if (x < 0) x += w;
      if (x >= w) x -= w;
      if (y < 0) y += h;
      if (y >= h) y -= h;
      g.lineTo(x, y);
    }
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/**
 * Rest-pose scale vs light. Light stays 1 so this sculpt remains P.
 * Other classes use charter target / P. classKey is save-controlled.
 */
function livingRestScale(classKey) {
  const row = scaleFor(classKey);
  if (row === SHIP_SCALE.light) return 1;
  return row.target / P;
}

/** Modest class silhouette on the light sculpt. Light is identity. */
function livingSilhouette(classKey) {
  if (classKey === 'cutter') return { x: 0.88, y: 0.78, z: 1.16 };
  if (classKey === 'heavy') return { x: 1.10, y: 1.32, z: 1.06 };
  if (classKey === 'ace') return { x: 0.82, y: 0.72, z: 1.24 };
  if (classKey === 'frigate') return { x: 1.16, y: 1.28, z: 1.24 };
  if (classKey === 'freighter') return { x: 1.28, y: 1.38, z: 1.18 };
  return { x: 1, y: 1, z: 1 };
}

/**
 * Sculpt a sphere into a manta/whale hull (nose -Z, tail +Z) and return the
 * geometry plus per-vertex animation metadata (base positions, normalized
 * spine coordinate, wingness factor). Animation then mutates positions
 * relative to the base every frame.
 *
 * Default classKey 'light' is P (src/game/ship-scale.js). Models Browser
 * calls with no args so the yardstick stays this exact light sculpt.
 */
export function makeLivingHull(classKey = 'light') {
  const geo = new THREE.SphereGeometry(1, 64, 40);
  const pos = geo.attributes.position;
  const count = pos.count;
  const base = new Float32Array(pos.array); // pristine copy
  const zNorm = new Float32Array(count); // 0 at nose → 1 at tail
  const wingness = new Float32Array(count); // 0 on spine → 1 at wingtips
  const restScale = livingRestScale(classKey);
  const sil = livingSilhouette(classKey);
  const sx = restScale * sil.x;
  const sy = restScale * sil.y;
  const sz = restScale * sil.z;

  let zMin = Infinity;
  let zMax = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let tipLeftIdx = 0;
  let tipRightIdx = 0;
  let tailIdx = 0;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    let x = base[i3];
    let y = base[i3 + 1];
    let z = base[i3 + 2];

    // Elongate into a spine.
    z *= 2.1;
    // Manta disc: widen mid-body, keep nose and tail narrow.
    const mid = Math.exp(-(z * z) * 0.35);
    x *= 1 + 2.3 * mid;
    // Whip tail: compress width hard past z=1.2.
    if (z > 1.2) x *= Math.exp(-(z - 1.2) * 1.6);
    // Flatten vertically; slight dorsal camber so the back is rounded.
    y *= 0.3;
    y += 0.16 * Math.exp(-(x * x * 0.4 + z * z * 0.3)) * (y > 0 ? 1 : 0.4);
    // Head bulge near the nose.
    if (z < -1.2) y += 0.08 * Math.exp(-((z + 1.6) * (z + 1.6)) * 2);

    x *= sx;
    y *= sy;
    z *= sz;

    base[i3] = x;
    base[i3 + 1] = y;
    base[i3 + 2] = z;
    if (z < zMin) zMin = z;
    if (z > zMax) { zMax = z; tailIdx = i; }
    if (x < minX) { minX = x; tipLeftIdx = i; }
    if (x > maxX) { maxX = x; tipRightIdx = i; }
  }

  const zSpan = zMax - zMin;
  const wingStart = 0.7 * sx;
  const wingSpan = 2.3 * sx;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    zNorm[i] = (base[i3 + 2] - zMin) / zSpan;
    const w = (Math.abs(base[i3]) - wingStart) / wingSpan;
    wingness[i] = Math.pow(Math.min(Math.max(w, 0), 1), 1.5);
  }

  pos.array.set(base);
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return { geo, base, zNorm, wingness, count, restScale, sx, sy, sz, tipLeftIdx, tipRightIdx, tailIdx };
}

let currentRig = null;
const _platedBox = new THREE.Box3();
const _platedSize = new THREE.Vector3();
// Measuring bench for platedFitScale. Never added to a scene, never given a
// transform: it exists so an inner mesh can be sized in its own frame.
const _platedScratch = new THREE.Group();

const CLASS_MASS = Object.freeze({
  light: 1,
  ace: 1,
  cutter: 2.5,
  heavy: 6,
  frigate: 18,
  freighter: 45,
});

function shipClassMass(classKey) {
  return Object.prototype.hasOwnProperty.call(CLASS_MASS, classKey) ? CLASS_MASS[classKey] : 1;
}

const livingHullColliders = new Map();

function getLivingHullBaseCollider(classKey, hullMesh) {
  const key = typeof classKey === 'string' && classKey ? classKey : 'light';
  const cached = livingHullColliders.get(key);
  if (cached) return cached;
  hullMesh.updateMatrixWorld(true);
  const invSelf = hullMesh.matrixWorld.clone().invert();
  const bvh = buildBvhFromMeshes([hullMesh], invSelf);
  const probes = bvh ? buildHullProbes(bvh) : null;
  let outerRadius = PHY.PLAYER_RADIUS;
  if (bvh && bvh.verts && bvh.verts.length >= 3) {
    let maxR2 = 0;
    const verts = bvh.verts;
    for (let i = 0; i < verts.length; i += 3) {
      const r2 = verts[i] * verts[i] + verts[i + 1] * verts[i + 1] + verts[i + 2] * verts[i + 2];
      if (r2 > maxR2) maxR2 = r2;
    }
    if (maxR2 > 0) outerRadius = Math.sqrt(maxR2);
  }
  const entry = { bvh, probes, outerRadius };
  livingHullColliders.set(key, entry);
  return entry;
}

function attachPlayerCollider(ship, rig) {
  if (!rig?.root) return null;
  let collider = null;
  if (rig.plated && rig.platedIsAsset && rig.plated.userData?.collider) {
    const innerCol = rig.plated.userData.collider;
    collider = {
      position: rig.root.position,
      quaternion: rig.root.quaternion,
      scale: rig.root.scale,
      scaleRef: rig.hull ? rig.hull.scale : null,
      scaleRef2: rig.flesh ? rig.flesh.scale : null,
      get bvh() { return innerCol.bvh; },
      get probes() { return innerCol.probes; },
      get outerRadius() { return innerCol.outerRadius; },
      ensure: innerCol.ensure,
    };
  } else if (rig.kind === 'living' && rig.hull && !rig.plated) {
    const baseCol = getLivingHullBaseCollider(rig.classKey || 'light', rig.hull);
    collider = {
      position: rig.root.position,
      quaternion: rig.root.quaternion,
      scale: rig.root.scale,
      scaleRef: rig.flesh ? rig.flesh.scale : null,
      scaleRef2: null,
      bvh: baseCol.bvh,
      probes: baseCol.probes,
      outerRadius: baseCol.outerRadius,
    };
  }
  rig.root.userData.collider = collider;
  if (ship) ship.collider = collider;
  return collider;
}

function publishHullPath(ship, rig) {
  if (!ship) return;
  ship.hullPath = rig.kind;
  if (rig.kind === 'living') {
    ship.living = {
      swim: true,
      breath: true,
      heartbeat: true,
      base: rig.base,
      zNorm: rig.zNorm,
      wingness: rig.wingness,
      count: rig.count,
    };
  } else {
    ship.living = null;
  }
}

function makeFallbackPlated() {
  const root = new THREE.Group();
  root.name = 'player-plated-fallback';
  const geo = new THREE.BoxGeometry(2.4, 0.6, 3.6);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x6a7380,
    metalness: 0.7,
    roughness: 0.4,
  });
  const mesh = new THREE.Mesh(geo, mat);
  root.add(mesh);
  root.userData.platedFallback = true;
  return root;
}

/**
 * Uniform wrap scale that fits a plated inner mesh to the player size for its
 * class. Measured in a DETACHED identity frame, never in place: Box3 is an
 * axis-aligned world box, so measuring the live wrap would fold the flight
 * root's rotation (a rotated AABB is larger than the hull), the flesh child's
 * breath and third-person 0.55 view scale, and the dock offset into the fit.
 * Warm construction and the cold-cache upgrade both call this, so a hull is
 * the same size whichever path dressed it.
 */
function platedFitScale(inner, restScale) {
  _platedScratch.add(inner);
  _platedScratch.updateMatrixWorld(true);
  _platedBox.setFromObject(_platedScratch);
  _platedScratch.remove(inner);
  _platedBox.getSize(_platedSize);
  const longest = Math.max(_platedSize.x, _platedSize.y, _platedSize.z, 1e-6);
  const s = restScale > 0 ? restScale : 1;
  return (P * s) / longest;
}

function buildLivingVisual(classKey = 'light') {
  const root = new THREE.Object3D();
  const flesh = new THREE.Object3D();
  root.add(flesh);

  const { geo, base, zNorm, wingness, count, restScale, sx, sy, sz, tipLeftIdx, tipRightIdx, tailIdx } =
    makeLivingHull(classKey);
  const veinTex = makeVeinTexture();
  const fleshMat = new THREE.MeshPhysicalMaterial({
    color: 0x2b2145, // deep violet flesh
    roughness: 0.5,
    metalness: 0.05,
    clearcoat: 0.7, // wet, organic sheen
    clearcoatRoughness: 0.35,
    emissive: 0xffffff,
    emissiveMap: veinTex, // bioluminescent veins
    emissiveIntensity: 0.8,
  });
  const hull = new THREE.Mesh(geo, fleshMat);
  flesh.add(hull);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x9ffff0 });
  const eyeGeo = new THREE.SphereGeometry(0.09 * restScale, 10, 8);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.42 * sx, 0.14 * sy, -1.45 * sz);
    flesh.add(eye);
  }

  const underLight = new THREE.PointLight(0x40ffd8, 20, 28 * restScale);
  underLight.position.set(0, -0.9 * sy, 0.4 * sz);
  flesh.add(underLight);

  const scarGeo = new THREE.PlaneGeometry(0.55 * restScale, 0.34 * restScale);
  const scarMat = new THREE.MeshBasicMaterial({
    color: 0x070410, // dead flesh
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const scars = [];
  for (let i = 0; i < SCAR_ANCHORS.length; i++) {
    const a = SCAR_ANCHORS[i];
    const scar = new THREE.Mesh(scarGeo, scarMat);
    _delta.set(a[0] / 9, a[1] / 0.16, a[2] / 4.41).normalize();
    scar.position.set(a[0] * sx, a[1] * sy, a[2] * sz).addScaledVector(_delta, 0.05 * restScale);
    _targetVelocity.copy(scar.position).add(_delta);
    scar.lookAt(_targetVelocity);
    scar.visible = false;
    flesh.add(scar);
    scars.push(scar);
  }

  const posAttr = geo.attributes.position;
  return {
    kind: 'living',
    classKey,
    root,
    flesh,
    hull,
    geo,
    base,
    zNorm,
    wingness,
    count,
    restScale,
    posAttr,
    arr: posAttr.array,
    tipLeftIdx,
    tipRightIdx,
    tailIdx,
    fleshMat,
    veinTex,
    eyeGeo,
    eyeMat,
    scarGeo,
    scarMat,
    scars,
    underLight,
    plated: null,
    platedIsAsset: false,
  };
}

function buildBuiltVisual(classKey, faction, kind = 'built') {
  const root = new THREE.Object3D();
  const flesh = new THREE.Object3D();
  root.add(flesh);
  const wrap = new THREE.Group();
  wrap.name = kind === 'living' ? 'player-living-asset' : 'player-plated';
  let inner = buildPlayerPlatedMesh(classKey, faction);
  let platedIsAsset = false;
  if (inner) {
    platedIsAsset = true;
  } else {
    inner = makeFallbackPlated();
  }
  const restScale = livingRestScale(classKey);
  wrap.scale.setScalar(platedFitScale(inner, restScale));
  wrap.add(inner);
  flesh.add(wrap);
  return {
    kind,
    root,
    flesh,
    hull: wrap,
    geo: null,
    base: null,
    zNorm: null,
    wingness: null,
    count: 0,
    posAttr: null,
    arr: null,
    fleshMat: null,
    veinTex: null,
    eyeGeo: null,
    eyeMat: null,
    scarGeo: null,
    scarMat: null,
    scars: [],
    underLight: null,
    plated: inner,
    platedIsAsset,
    // The SKU this rig wears. A cold-cache rig starts on the grey fallback and
    // upgrades to the real GLB later, so the request has to remember what it
    // asked for and re-check it before it swaps anything in.
    platedFaction: faction,
    platedClassKey: classKey,
    platedLoad: null,
    platedLoadSeq: 0,
    disposed: false,
    restScale,
  };
}

function disposeUniqueNode(node) {
  if (!node) return;
  if (node.geometry) node.geometry.dispose();
  const mats = Array.isArray(node.material) ? node.material : (node.material ? [node.material] : []);
  for (const m of mats) {
    if (!m) continue;
    m.map?.dispose?.();
    m.emissiveMap?.dispose?.();
    m.dispose?.();
  }
}

// ---- Cold-cache plated hull upgrade ---------------------------------------
// A mounted built hull is remounted synchronously (flight state, dock
// transform, and camera all depend on that), but its GLB template may not be
// primed yet — the common case is a cold reload straight into a saved plated
// hull, before traffic or the yard has ever touched that SKU. buildBuiltVisual
// then dresses the rig in the grey fallback box. This primes the SKU and swaps
// the real asset in under the same `player-plated` wrap, so ship.object, its
// transform, velocity, and hullRig identity never change.
let platedLoadSeq = 0;

/** True while this request is still the one the live rig is waiting for. */
function platedUpgradeWanted(ctx, rig, seq) {
  if (rig.disposed || rig.platedIsAsset) return false;
  if (rig.platedLoadSeq !== seq) return false;
  // A different hull was mounted while the GLB was in flight: that remount
  // built its own rig and disposed (or replaced) this one. These four checks
  // deliberately overlap — under the current remount order any one of them
  // catches a stale completion, and none is cheap enough to be worth pruning
  // down to whichever happens to fire first today.
  if (ctx.ship?.hullRig !== rig) return false;
  if (!rig.root?.parent) return false;
  const p = ctx.player;
  return (p?.classKey || 'light') === rig.platedClassKey
    && (p?.faction || 'independent') === rig.platedFaction;
}

/**
 * Replace the wrap's inner mesh in place. The fit is computed on the detached
 * incoming mesh BEFORE it is attached, so the live root rotation, the flesh
 * breath/view scale, and the camera's visibility toggles cannot reach it: the
 * wrap ends up with exactly the scale warm construction would have given it.
 * Everything else about the wrap — its transform, its name, its visible flag —
 * is left alone, so the flight root and the camera state survive the swap.
 */
function swapPlatedInner(rig, nextInner) {
  const fit = platedFitScale(nextInner, rig.restScale);
  const wrap = rig.hull;
  const prev = rig.plated;
  if (prev) {
    wrap.remove(prev);
    if (rig.platedIsAsset) releaseShipAsset(prev);
    else prev.traverse((node) => { if (node.isMesh) disposeUniqueNode(node); });
  }
  wrap.add(nextInner);
  rig.plated = nextInner;
  rig.platedIsAsset = true;
  wrap.scale.setScalar(fit);
}

function mountedRowOf(ctx) {
  const hangar = ctx?.world?.hangar;
  if (!hangar || !Array.isArray(hangar.hulls) || typeof hangar.mountedId !== 'string') return null;
  return hangar.hulls.find((r) => r && r.id === hangar.mountedId) ?? null;
}

function syncPlayerTurrets(ctx, rig, force = false) {
  if (!rig?.root || !rig.flesh) return;
  const row = mountedRowOf(ctx);
  const classKey = ctx?.player?.classKey || row?.classKey || rig.platedClassKey || 'light';
  const fit = row?.fit && typeof row.fit === 'object' ? row.fit : null;
  const turretSlots = fit ? extractCuratedTurretSlots(fit, classKey) : [];
  const legacyCount = turretCountFor(ctx?.world?.turret);
  const count = turretSlots.length > 0 ? turretSlots.length : legacyCount;
  const measureRoot = rig.hull || rig.flesh;

  syncTurretRig(rig.root, count, {
    mountParent: rig.flesh,
    measureRoot,
    classKey,
    turretSlots: turretSlots.length > 0 ? turretSlots : null,
    force,
  });

  syncHardpointRig(rig.root, fit, classKey, {
    mountParent: rig.flesh,
    measureRoot,
    force,
  });
}

/** Force-sync mounted 3D turret + hardpoint hardware on the live player ship (after refit/preset). */
export function syncPlayerHardware(ctx, force = true) {
  const rig = ctx?.ship?.hullRig || currentRig;
  if (!rig) return;
  syncPlayerTurrets(ctx, rig, force);
}

/** Prime the mounted SKU, then swap the real GLB in if the rig still wants it. */
function loadPlatedAsset(ctx, rig) {
  const faction = rig.platedFaction;
  const classKey = rig.platedClassKey;
  const seq = (platedLoadSeq += 1);
  rig.platedLoadSeq = seq;
  const job = Promise.resolve()
    .then(() => primeShipAsset(faction, classKey, 'trader'))
    .then(() => {
      if (!platedUpgradeWanted(ctx, rig, seq)) return false;
      const inner = withoutGlobalRandom(() => buildPlayerPlatedMesh(classKey, faction));
      // buildPlayerPlatedMesh is synchronous, so the guard above still holds.
      // A null here means the prime resolved without the SKU: keep the box.
      if (!inner) return false;
      withoutGlobalRandom(() => {
        swapPlatedInner(rig, inner);
        attachPlayerCollider(ctx.ship, rig);
        syncPlayerTurrets(ctx, rig, true);
      });
      return true;
    })
    .catch((error) => {
      // Keep the fallback hull. The player keeps flying; only the skin is lost.
      console.error(`Player plated hull load failed for ${faction}:${classKey}`, error);
      return false;
    });
  rig.platedLoad = job;
  return job;
}

function disposeRig(ctx, rig) {
  if (!rig?.root) return;
  rig.disposed = true;
  removeTurretRig(rig.root);
  removeHardpointRig(rig.root);
  if (rig.platedIsAsset && rig.plated) releaseShipAsset(rig.plated);
  ctx.scene?.remove(rig.root);
  if (rig.geo) {
    rig.geo?.dispose();
    rig.veinTex?.dispose();
    rig.fleshMat?.dispose();
    rig.eyeGeo?.dispose();
    rig.eyeMat?.dispose();
    rig.scarGeo?.dispose();
    rig.scarMat?.dispose();
  } else if (rig.plated && !rig.platedIsAsset) {
    rig.plated.traverse((node) => {
      if (node.isMesh) disposeUniqueNode(node);
    });
  }
}

function meshKindFor(ctx) {
  const p = ctx.player;
  if (p?.faction === 'unknowables') return 'living';
  if (p?.hullKind === 'built') return 'built';
  return 'living';
}

function effectiveFaction(ctx) {
  const hangar = ctx.world?.hangar;
  if (hangar && Array.isArray(hangar.hulls) && typeof hangar.mountedId === 'string') {
    const row = hangar.hulls.find((h) => h && h.id === hangar.mountedId);
    if (row && typeof row.faction === 'string' && row.faction) return row.faction;
  }
  return ctx.player?.faction || 'independent';
}

function usesLivingAsset(faction) {
  return faction === 'beautiful' || faction === 'unknowables';
}

/**
 * Replace the player mesh. Keep dock transform. Zero velocity.
 * Unknowables force living before this branch.
 */
export function remountPlayerHull(ctx) {
  const ship = ctx.ship;
  if (!ctx.scene || !ship?.object) return;

  if (ctx.player?.faction === 'unknowables') ctx.player.hullKind = 'living';
  const kind = meshKindFor(ctx);

  const oldRoot = ship.object;
  const prev = ship.hullRig || (currentRig && currentRig.root === oldRoot ? currentRig : null);
  const pos = oldRoot.position;
  const quat = oldRoot.quaternion;

  const classKey = ctx.player?.classKey || 'light';
  const faction = effectiveFaction(ctx);
  const next = withoutGlobalRandom(() => (
    (kind === 'built' || usesLivingAsset(faction))
      ? buildBuiltVisual(classKey, faction, kind)
      : buildLivingVisual(classKey)
  ));

  next.root.position.copy(pos);
  next.root.quaternion.copy(quat);

  ctx.scene.add(next.root);
  ship.object = next.root;
  ship.hullRig = next;
  attachPlayerCollider(ship, next);
  ship.velocity?.set(0, 0, 0);
  ship.speed = 0;
  ship.camSnap = true;
  publishHullPath(ship, next);
  withoutGlobalRandom(() => {
    syncPlayerTurrets(ctx, next, true);
  });

  if (!currentRig || currentRig.root === oldRoot) currentRig = next;
  if (prev && prev.root === oldRoot) disposeRig(ctx, prev);
  else if (oldRoot !== next.root) ctx.scene.remove(oldRoot);

  // Cold cache: the rig is wearing the grey fallback. Fetch the real GLB and
  // swap it in without touching the flight root. Started after the old rig is
  // disposed so the staleness guard sees the settled hullRig.
  if (next.plated && !next.platedIsAsset) loadPlatedAsset(ctx, next);
}

export function initShip(ctx) {
  const { scene, camera, config, input, ship } = ctx;
  const shipCfg = config.ship;

  // --- Living hull (nose toward local -Z). Boot default stays living. ---
  const born = buildLivingVisual();
  let root = born.root;
  currentRig = born;
  ship.hullRig = born;
  attachPlayerCollider(ship, born);
  publishHullPath(ship, born);

  root.position.copy(config.world.shipSpawn);
  // X4 proving ground: point -Z nose directly toward Freehold Landing on fresh spawn
  // so the colossal mega-station fills the frame immediately.
  const spawnStation = config.world.stationPosition;
  if (spawnStation && root.position.distanceToSquared(spawnStation) > 100) {
    root.lookAt(
      root.position.x * 2 - spawnStation.x,
      root.position.y * 2 - spawnStation.y,
      root.position.z * 2 - spawnStation.z,
    );
  } else {
    root.lookAt(config.world.sunPosition);
  }
  scene.add(root);

  const travelAudio = createTravelAudio();

  // --- Afterburner VFX: distinct Mech (plasma jet, Mach diamonds, shock rings,
  // exhaust ribbon, sparks, speed-needles) vs Living (Fresnel slipstream aura,
  // wingtip + tail vortex ribbons, scalloped bio-ripples, swirling spores,
  // bioluminescent filaments). Pooled inside withoutGlobalRandom (zero RNG impact).
  const afterburnerFx = createAfterburnerFx(scene);

  ship.object = root;
  ship.velocity.set(0, 0, 0);
  ship.speed = 0;
  registerPlayerRemount(remountPlayerHull);

  // Player ship state record (§5.3 light row; combat.js/state.js mutate it).
  ctx.player = createShipState('light');

  const baseFov = camera.fov;
  let cameraSnapped = false; // snap (not lerp) on the first frame
  let lastCamMode = ''; // resnap when C cycles chase / third / first
  let shakeAmp = 0; // remaining hit-shake amplitude (world units)
  let shakePhase = 0; // steps on each impulse so hits do not share a waveform
  let recoilZ = 0; // remaining flesh kick, local +Z (backward)
  let recoilY = 0; // remaining flesh kick, local +Y (up)
  let burnKickZ = 0; // decaying ignition surge/kick on flesh Z
  let burnSurge = 0; // eased 0..1 afterburner visual envelope
  let wasBurnerActive = false; // detects rising edge for ignition burst/kick
  let hullJoltAmp = 0; // unshielded hull-hit shudder on player visual hull
  let hullJoltRoll = 0; // decaying roll kick on bare-hull hits
  let hullJoltPitch = 0; // decaying pitch kick on bare-hull hits
  let hullJoltSign = 1; // alternates roll kick side across hits
  let swimPhase = 0; // accumulated (frequency varies with speed + mood)
  let bankAngle = 0; // smoothed auto-bank visual roll
  let agentBurnerOwned = false;
  let dockHelmWasOn = false;
  let amTravelWasOn = false;
  let burnerEndsAt = 0; // ctx.world.time when the current burn cuts out
  let driftEndsAt = 0; // ctx.world.time when vector-hold force-releases
  let realigning = false; // drift release: swinging velocity back to facing
  let realignT = 0; // seconds into the re-align window
  let breathScale = 1; // smoothed whole-body breath + growth scale
  let lockRef = null;
  let lockSpeed = 0;

  /**
   * Berth park (issue #65). Kills every motion carrier the moment the berth
   * takes the ship, so "docked" does not depend on the next update() landing:
   * velocity, published speed, the drift/burner state machines, the private
   * re-align window, and the match-speed flag. Idempotent.
   */
  function parkForBerth() {
    ship.postJumpHold = false;
    ship.velocity.set(0, 0, 0);
    ship.speed = 0;
    ship.driftActive = false;
    ship.burnerActive = false;
    clearTravelDrive(ctx);
    ship.travelFactor = 0;
    ship.highwayActive = false;
    amTravelWasOn = false;
    burnSurge = 0;
    wasBurnerActive = false;
    burnKickZ = 0;
    afterburnerFx.reset();
    realigning = false;
    realignT = 0;
    _realignFrom.set(0, 0, 0);
    ctx.flags.matchSpeed = false;
    return true;
  }

  /**
   * Berth release (issue #65). station.js plans the collision-clear release
   * point and outward radial; ship.js — the only writer of the flight
   * transform — places it. The heading is a MINIMAL rotation of the current
   * nose onto the outward radial, so the player's roll survives while
   * dot(nose, radial-away) lands on 1. Then park: the hull leaves the berth at
   * rest, pointing straight out, with no stale drift or realign to deliver.
   */
  function applyLaunchPose(pose) {
    const obj = ship.object || root;
    if (!obj || !pose) return false;
    const { x, y, z, dirX, dirY, dirZ } = pose;
    if (![x, y, z, dirX, dirY, dirZ].every((v) => typeof v === 'number' && Number.isFinite(v))) {
      return false;
    }
    _launchDir.set(dirX, dirY, dirZ);
    if (!(_launchDir.lengthSq() > 1e-12)) return false;
    _launchDir.normalize();
    obj.position.set(x, y, z);
    _launchFrom.set(0, 0, -1).applyQuaternion(obj.quaternion).normalize();
    _launchQuat.setFromUnitVectors(_launchFrom, _launchDir);
    obj.quaternion.premultiply(_launchQuat);
    obj.quaternion.normalize();
    obj.updateMatrixWorld(true);
    bankAngle = 0;
    cameraSnapped = false; // the chase rig must not lerp across the release
    parkForBerth();
    return true;
  }

  // Keyed by this ctx: a boot fixture with several contexts must never place a
  // pose on another context's ship.
  registerBerthFlight(ctx, (_ctx, pose) => (pose ? applyLaunchPose(pose) : parkForBerth()));

  return {
    update(dt) {
      // Player destroyed: save.js owns the death/reload flow — emit nothing,
      // move nothing (combat.js emits 'playerDestroyed').
      if (ctx.player?.destroyed) {
        burnSurge = 0;
        wasBurnerActive = false;
        burnKickZ = 0;
        afterburnerFx.reset(); // no ghost trail frozen on the death frame
        return;
      }

      root = ship.object || root;
      const rig = ship.hullRig || currentRig || born;
      const flesh = rig.flesh;
      const hull = rig.hull;
      const geo = rig.geo;
      const base = rig.base;
      const zNorm = rig.zNorm;
      const wingness = rig.wingness;
      const count = rig.count;
      const fleshMat = rig.fleshMat;
      const underLight = rig.underLight;
      const scars = rig.scars;
      const posAttr = rig.posAttr;
      const arr = rig.arr;
      const living = rig.kind === 'living' && base && posAttr && arr;
      const restScale = rig.restScale > 0 ? rig.restScale : 1;

      const time = ctx.world.time;
      const docked = ctx.flags.docked;
      // ctx.bio may briefly hold defaults before bio.js init — read with
      // fallbacks so the visuals never crash and always mean something.
      const bio = ctx.bio ?? {};
      const mood = MOOD_VISUALS[bio.mood] ?? MOOD_VISUALS.serene;
      const bioWounds = bio.wounds ?? 0;
      const bioGrowth = bio.growth ?? 0;

      // Engine subsystem (§6.5 + Phase 4 #444):
      //   Offline (<= 30% / engineOut): limp thrust (30%), no afterburner.
      //   Degraded (30% < f < 50%): -25% cruise speed & turn rate.
      const engStatus = subsystemStatus(ctx.player, 'engine');
      const engineOut = engStatus === 'out';
      const engineDegraded = engStatus === 'dmg';
      const thrustCap = engineOut ? ENGINE_OUT_THRUST : 1;
      const engineSpeedMult = (engineDegraded || engineOut) ? 0.75 : 1;
      const engineTurnMult = (engineDegraded || engineOut) ? 0.75 : 1;

      // ======================= FLIGHT =======================
      // Match-speed: ship.js owns flags.matchSpeed. Do not write input.throttle.
      const lock = ctx.targets.current;
      const liveLock = !!(lock && !lock.lockKind && lock.object && lock.state && !lock.state.destroyed);
      // Rock lock: asteroid list row only. Station/gate/pod/landmark refuse.
      const rockList = ctx.asteroids && ctx.asteroids.list;
      const rockListed = !!(lock && rockList && rockList.indexOf(lock) >= 0);
      const rockLock = !!(rockListed && lock.position
        && (lock.lockKind === 'rock' || (!lock.lockKind && !lock.object && !lock.state)));
      const lockPos = liveLock ? lock.object.position : (rockLock ? lock.position : null);
      const lockPosOk = !!(lockPos
        && Number.isFinite(lockPos.x)
        && Number.isFinite(lockPos.y)
        && Number.isFinite(lockPos.z));
      if ((liveLock || rockLock) && lockPosOk) {
        if (lock !== lockRef) {
          lockRef = lock;
          _lockLast.copy(lockPos);
          lockSpeed = 0;
          _lockVel.set(0, 0, 0);
        } else if (dt > 0) {
          const vdt = Math.min(dt, 0.1);
          _lockInst.copy(lockPos).sub(_lockLast).divideScalar(vdt);
          const instOk = Number.isFinite(_lockInst.x)
            && Number.isFinite(_lockInst.y)
            && Number.isFinite(_lockInst.z);
          if (instOk) {
            const k = Math.min(1, vdt * 8);
            if (liveLock) {
              lockSpeed += (_lockInst.length() - lockSpeed) * k;
            } else {
              // Same dt clamp / gain as lockSpeed, but keep the world vector.
              _lockVel.x += (_lockInst.x - _lockVel.x) * k;
              _lockVel.y += (_lockInst.y - _lockVel.y) * k;
              _lockVel.z += (_lockInst.z - _lockVel.z) * k;
            }
            _lockLast.copy(lockPos);
          }
        }
      } else {
        lockRef = null;
        lockSpeed = 0;
        _lockVel.set(0, 0, 0);
      }
      const velOk = Number.isFinite(_lockVel.x)
        && Number.isFinite(_lockVel.y)
        && Number.isFinite(_lockVel.z);
      // NaN rock pose: fail closed. Ships still match on liveLock alone.
      const matchLive = liveLock || (rockLock && lockPosOk && velOk);
      const flee = ctx.flee;
      const fleeOn = !!(flee && flee.engaged === true);
      const ap = ctx.autopilot;
      const apOn = !fleeOn && !!((ap && ap.engaged === true)
        || (ctx.world && ctx.world.nav && ctx.world.nav.autopilot === true));
      const dockHelmOn = !!(apOn && ap && ap.mode === 'dock');
      const dockHelmTakeover = dockHelmOn && !dockHelmWasOn;
      dockHelmWasOn = dockHelmOn;
      const am = ctx.automine;
      // Reserved legacy/internal flee wins when engaged. Else autopilot, then automine.
      const amOn = !apOn && !fleeOn && !!(am && am.engaged === true);
      if (input.matchSpeedPressed && !apOn && !amOn && !fleeOn) {
        if (ctx.flags.matchSpeed) ctx.flags.matchSpeed = false;
        else if (matchLive && !docked && !ctx.gate.jumping && !input.throttleHeld) {
          ctx.flags.matchSpeed = true;
        }
      }
      if (ctx.flags.matchSpeed
        && (docked || ctx.gate.jumping || !matchLive || input.throttleHeld || amOn || fleeOn)) {
        ctx.flags.matchSpeed = false;
      }

      const held = berthHeld(ctx);
      const gateSelecting = !!(ctx.gate && ctx.gate.selecting === true);
      if (!docked && !held && !gateSelecting) {
        // Explicit docking owns thrust. Retire an existing raw burn here,
        // where the burner timers live, and reject queued agent burn edges.
        // Fresh physical Space already cancels the dock helm in autopilot.
        if ((dockHelmOn || engineOut) && ship.burnerActive) {
          ship.burnerActive = false;
          ship.burnerReadyAt = time + shipCfg.afterburner.cooldown;
          agentBurnerOwned = false;
        }
        // --- Afterburner state machine (§5.2): tap Space → ×2 for burnTime,
        // then cooldown before the next burn is allowed.
        if (agentBurnerOwned && (!input.agentBurnerHeld || !ship.burnerActive)) {
          if (ship.burnerActive) {
            ship.burnerActive = false;
            ship.burnerReadyAt = time + shipCfg.afterburner.cooldown;
          }
          agentBurnerOwned = false;
        }
        if (
          input.afterburnerPressed && !dockHelmOn && !engineOut &&
          !ship.burnerActive &&
          time >= ship.burnerReadyAt &&
          (ctx.player?.power ?? 0) >= POWER.afterburnerMin
        ) {
          ship.burnerActive = true;
          agentBurnerOwned = input.agentBurnerHeld === true;
          input.fullStop = false; // burn is a thrust command — cancels full stop
          burnerEndsAt = time + shipCfg.afterburner.burnTime;
        }
        if (ship.burnerActive) {
          const p = ctx.player;
          if (p) {
            p.powerDrainThisFrame = true;
            const cur = Number.isFinite(p.power) ? p.power : 0;
            const drainMult = Number.isFinite(shipCfg.burnDrainMult) && shipCfg.burnDrainMult > 0
              ? shipCfg.burnDrainMult
              : 1;
            p.power = Math.max(0, cur - POWER.afterburnerPerSec * drainMult * dt);
            if (p.power <= 0) {
              ship.burnerActive = false;
              ship.burnerReadyAt = time + shipCfg.afterburner.cooldown;
            }
          }
        }
        if (ship.burnerActive && time >= burnerEndsAt) {
          ship.burnerActive = false;
          ship.burnerReadyAt = time + shipCfg.afterburner.cooldown;
        }
        const burnMult = ship.burnerActive ? shipCfg.afterburner.multiplier : 1;

        // X4 Orbital Highway rail check: only activates inside a trimmed highway
        // tube (well clear of the mega-station) AND when the nose is aligned along
        // the lane, so you never get accidentally slingshotted near a station.
        const corridorMult = corridorMultiplier(ctx, root.position, dt);
        const curDef = ctx.world?.currentSystem ? SYSTEMS[ctx.world.currentSystem] : null;
        corridorInfo(curDef, root.position.x, root.position.y, root.position.z, _corridorState);
        _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
        const laneDot = _corridorState.active
          ? (_forward.x * _corridorState.dirX + _forward.y * _corridorState.dirY + _forward.z * _corridorState.dirZ)
          : 0;
        const laneAligned = _corridorState.active && Math.abs(laneDot) >= 0.65;
        ship.highwayActive = laneAligned && corridorMult > 1.05 && !dockHelmOn && !amOn && !engineOut && !input.fullStop;

        // --- X4 Travel Drive (KeyZ or Shift+1) ---
        // Any hostile damage disrupts Travel Drive cleanly with a short cooldown.
        if (ship.travelState && ship.travelState !== 'off' && Array.isArray(ctx.lastEvents)) {
          for (let ei = 0; ei < ctx.lastEvents.length; ei++) {
            const ev = ctx.lastEvents[ei];
            if (ev && ev.type === 'playerHit' && (ev.damage ?? 1) > 0) {
              clearTravelDrive(ctx, 'hit');
              break;
            }
          }
        }
        const apWantTravel = !!(apOn && ap && ap.wantTravel === true);
        const amWantTravel = !!(amOn && am && am.wantTravel === true);
        const helmTravelControlled = apOn || amOn;
        const helmWantTravel = apWantTravel || amWantTravel;
        const amTravelDrop = amTravelWasOn && !amOn;
        if (input.travelDrivePressed && !helmTravelControlled) {
          if (ship.travelState === 'spooling' || ship.travelState === 'engaged') {
            clearTravelDrive(ctx);
          } else if (engineOut) {
            clearTravelDrive(ctx, 'engine');
          } else if (time >= (ship.travelCooldownUntil || 0)) {
            ship.travelState = 'spooling';
            ship.travelSpool = 0;
            input.fullStop = false;
            ctx.flags.matchSpeed = false;
            if (ship.burnerActive) {
              ship.burnerActive = false;
              ship.burnerReadyAt = time + shipCfg.afterburner.cooldown;
              agentBurnerOwned = false;
            }
          }
        }
        if (helmTravelControlled) {
          if (helmWantTravel && !engineOut && time >= (ship.travelCooldownUntil || 0)) {
            if (!ship.travelState || ship.travelState === 'off') {
              ship.travelState = 'spooling';
              ship.travelSpool = 0;
              if (ship.burnerActive) {
                ship.burnerActive = false;
                ship.burnerReadyAt = time + shipCfg.afterburner.cooldown;
                agentBurnerOwned = false;
              }
            }
          } else if (!helmWantTravel && ship.travelState && ship.travelState !== 'off') {
            clearTravelDrive(ctx);
          }
        } else if (
          (ship.travelState === 'spooling' || ship.travelState === 'engaged')
          && (engineOut || input.fullStop || ship.burnerActive || ctx.flags.matchSpeed || fleeOn || (amTravelDrop && !input.travelDrivePressed))
        ) {
          clearTravelDrive(ctx, engineOut ? 'engine' : '');
        }

        if (ship.travelState === 'spooling') {
          const spoolSec = Math.max(0.2, TRAVEL_DRIVE.spoolSeconds);
          ship.travelSpool = Math.min(1, (ship.travelSpool || 0) + dt / spoolSec);
          if (ship.travelSpool >= 1) {
            ship.travelState = 'engaged';
          }
        }
        if (ship.travelState === 'engaged') {
          if (!helmTravelControlled && stationProximityBrake(ctx, root.position, ship.velocity)) {
            clearTravelDrive(ctx, 'proximity');
          } else {
            ship.travelFactor = Math.min(1, (ship.travelFactor || 0) + (1 - Math.exp(-TRAVEL_DRIVE.accelRate * dt)) * (1 - (ship.travelFactor || 0)) + dt * 0.18);
            if (ship.travelFactor > 1) ship.travelFactor = 1;
          }
        } else {
          ship.travelFactor = (ship.travelFactor || 0) * Math.exp(-TRAVEL_DRIVE.coastDamping * 2.2 * dt);
          if (ship.travelFactor < 1e-3) ship.travelFactor = 0;
        }
        amTravelWasOn = amOn && (ship.travelState === 'spooling' || ship.travelState === 'engaged');
        const travelEngaged = ship.travelState === 'engaged';

        // --- Vector-hold drift (§5.2): while held (and off cooldown) the
        // velocity vector is frozen while facing turns freely. On release
        // (or the 4 s cap) velocity re-aligns to facing over `realign` s.
        if (
          !ship.driftActive &&
          !realigning &&
          input.driftHeld &&
          time >= ship.driftReadyAt
        ) {
          ship.driftActive = true;
          driftEndsAt = time + shipCfg.drift.duration;
        }
        if (ship.driftActive && (!input.driftHeld || time >= driftEndsAt)) {
          ship.driftActive = false;
          ship.driftReadyAt = time + shipCfg.drift.cooldown;
          realigning = true;
          realignT = 0;
          _realignFrom.copy(ship.velocity);
        }

        // --- Steering: yaw/pitch toward the reticle, roll on Q/E.
        // Mouse up always pitches the nose up in ship space.
        const turnMult = Number.isFinite(shipCfg.turnMult) && shipCfg.turnMult > 0
          ? shipCfg.turnMult
          : 1;
        const bioSpeedFactor = rig.kind === 'built' ? 1 : (ctx.bio?.speedFactor ?? 1);
        const bioTurnFactor = rig.kind === 'built' ? 1 : (ctx.bio?.turnFactor ?? 1);
        let turn =
          hoverTurnRateFor(ctx.player?.classKey || 'light', ship.speed, turnMult) *
          bioTurnFactor *
          engineTurnMult;
        // High-speed Travel Drive / Orbital Highway carries satisfying directional weight.
        const highSpeedWeight = Math.min(1, (ship.travelFactor || 0) + (ship.highwayActive ? 0.55 : 0));
        if (highSpeedWeight > 0.01) {
          turn *= 1 - (1 - TRAVEL_DRIVE.turnMult) * highSpeedWeight;
        }
        // Locked hull in front but off the nose: a small extra pull so a
        // chase can finish the last degrees into the sights.
        if (liveLock) {
          _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
          _lockInst.copy(lock.object.position).sub(root.position);
          const lockDist = _lockInst.length();
          if (lockDist > 1) {
            _lockInst.multiplyScalar(1 / lockDist);
            const align = _forward.dot(_lockInst);
            if (align > 0.08 && align < 0.97) turn *= 1.22;
          }
        }
        const rs = turn * dt;
        const holdApJump = apOn && ctx.gate.jumping;
        const steerY = holdApJump ? 0 : (apOn && ap ? ap.pitch : (amOn ? am.pitch : (fleeOn ? flee.pitch : input.steerY)));
        const steerX = holdApJump ? 0 : (apOn && ap ? ap.yaw : (amOn ? am.yaw : (fleeOn ? flee.yaw : input.steerX)));
        const throttleSet = holdApJump ? 0 : (apOn && ap ? ap.throttle : (amOn ? am.throttle : (fleeOn ? flee.throttle : input.throttle)));
        // Jump arrival hold (#255): an unhelmed idle arrival keeps a slow
        // JUMP.arrivalDrift forward momentum out of the jump zone, then
        // rests, instead of the creep floor.
        // Released by player thrust or burn, or by a helm once the jump ends.
        const helmOn = apOn || amOn || fleeOn;
        if (ship.postJumpHold && ((helmOn && !ctx.gate.jumping)
          || throttleSet >= 0.02 || ship.burnerActive)) ship.postJumpHold = false;
        const arrivalIdle = ship.postJumpHold === true && !helmOn;
        if (steerY) root.rotateX(steerY * rs);
        if (steerX) root.rotateY(-steerX * rs);
        if (!apOn && !amOn && !fleeOn && input.roll) root.rotateZ(input.roll * rs);

        // --- Velocity.
        _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
        if (ship.driftActive) {
          // Vector-hold: velocity keeps its vector; facing is free.
        } else if (realigning) {
          // Swing the held vector back onto the nose over `realign` seconds,
          // preserving magnitude.
          realignT += dt;
          const k = Math.min(realignT / shipCfg.drift.realign, 1);
          const ease = k * k * (3 - 2 * k); // smoothstep
          _targetVelocity.copy(_forward).multiplyScalar(_realignFrom.length());
          ship.velocity.copy(_realignFrom).lerp(_targetVelocity, ease);
          if (k >= 1) realigning = false;
        } else {
          // Ease toward forward × (creep + throttle × (maxSpeed − creep)),
          // plus strafe along the ship's right/up axes (§5.1). Full stop
          // (double-tap F) overrides the creep floor — she holds station.
          const throttleEff = throttleSet * thrustCap;
          _right.set(1, 0, 0).applyQuaternion(root.quaternion);
          _up.set(0, 1, 0).applyQuaternion(root.quaternion);
          const amIdle = amOn && throttleSet < 0.02;
          const apIdle = apOn && ap && ap.mode === 'dock' && ap.idle === true
            && throttleSet < 0.02;
          const helmIdle = amIdle || apIdle;
          // The drift only carries her out of the jump zone. Past it she
          // settles to rest, still held off the creep floor, so an idle
          // arrival never drifts on into the sun.
          const arrivalFwd = arrivalIdle && (ctx.gate.jumping || ctx.gate.inZone)
            ? JUMP.arrivalDrift : 0;
          const rockMatch = (ctx.flags.matchSpeed || amOn) && rockLock && lockPosOk && velOk;
          if (rockMatch) {
            // Hold the rock's world vector. Scalar-along-nose misses a slide.
            // Creep/throttle/strafe ride in the rock rest frame; idle holds.
            const relFwd = (input.fullStop || helmIdle || throttleEff < 0.02)
              ? (input.fullStop || helmIdle ? 0 : arrivalFwd)
              : (shipCfg.creep + throttleEff * (shipCfg.maxSpeed - shipCfg.creep)) *
                bioSpeedFactor *
                engineSpeedMult *
                burnMult *
                corridorMult;
            _targetVelocity
              .copy(_lockVel)
              .addScaledVector(_forward, relFwd)
              .addScaledVector(_right, input.strafeX * shipCfg.strafeSpeed)
              .addScaledVector(_up, input.strafeY * shipCfg.strafeSpeed);
          } else {
            let fwdSpeed;
            if (ctx.flags.matchSpeed && liveLock) {
              // Hold lock world speed. Creep floor uses a full-stop *effect*
              // without writing input.fullStop. Cruise clamp, no burn.
              fwdSpeed = lockSpeed < shipCfg.creep
                ? 0
                : Math.min(lockSpeed, shipCfg.maxSpeed * engineSpeedMult);
            } else {
              if (ship.highwayActive && !input.fullStop && !helmIdle && (throttleSet >= 0.02 || travelEngaged)) {
                fwdSpeed = TRAVEL_DRIVE.highwayCruise * bioSpeedFactor * engineSpeedMult;
              } else if (travelEngaged) {
                fwdSpeed = travelSpeedFor(ctx) * bioSpeedFactor * engineSpeedMult;
              } else {
                fwdSpeed = (input.fullStop || helmIdle)
                  ? 0
                  : arrivalIdle
                    ? arrivalFwd
                    : (shipCfg.creep + throttleEff * (shipCfg.maxSpeed - shipCfg.creep)) *
                    bioSpeedFactor *
                    engineSpeedMult *
                    burnMult;
              }
            }
            _targetVelocity
              .copy(_forward)
              .multiplyScalar(fwdSpeed)
              .addScaledVector(_right, input.strafeX * shipCfg.strafeSpeed)
              .addScaledVector(_up, input.strafeY * shipCfg.strafeSpeed);
          }

          // Separate high-speed X4 Flight-Assist carving (Travel Drive / Orbital Highway)
          // from local maneuvering so high-speed turns curve smoothly along the nose
          // instead of sliding sideways like a brick on ice!
          const curSpeed = ship.velocity.length();
          if (ship.highwayActive && !input.fullStop && !helmIdle && (throttleSet >= 0.02 || travelEngaged)) {
            const sign = laneDot >= 0 ? 1 : -1;
            _hwyDir.set(_corridorState.dirX * sign, _corridorState.dirY * sign, _corridorState.dirZ * sign);
            const targetSpd = TRAVEL_DRIVE.highwayCruise * bioSpeedFactor * engineSpeedMult;
            const nextSpd = curSpeed + (targetSpd - curSpeed) * (1 - Math.exp(-2.2 * dt));
            // Pull velocity crisply along the highway rail + gentle centering pull
            ship.velocity.copy(_hwyDir).multiplyScalar(nextSpd);
            ship.velocity.x += (_corridorState.cx - root.position.x) * 0.65;
            ship.velocity.y += (_corridorState.cy - root.position.y) * 0.65;
            ship.velocity.z += (_corridorState.cz - root.position.z) * 0.65;
          } else if (travelEngaged) {
            const targetSpd = travelSpeedFor(ctx) * bioSpeedFactor * engineSpeedMult;
            const nextSpd = curSpeed + (targetSpd - curSpeed) * (1 - Math.exp(-0.95 * dt));
            if (curSpeed > 1) {
              _velDir.copy(ship.velocity).multiplyScalar(1 / curSpeed);
              _velDir.lerp(_forward, 1 - Math.exp(-6.0 * dt)).normalize();
            } else {
              _velDir.copy(_forward);
            }
            ship.velocity.copy(_velDir).multiplyScalar(nextSpd);
          } else if (!ship.burnerActive && !dockHelmOn && curSpeed > shipCfg.maxSpeed * 1.18) {
            // Controlled X4 coast-down glide after dropping out of Travel Drive / Highway:
            // decays speed cleanly while keeping heading locked to the nose (no wild slide).
            const dampRate = (input.fullStop || amIdle) ? 2.4 : 1.15;
            const nextSpd = Math.max(shipCfg.maxSpeed, curSpeed * Math.exp(-dampRate * dt));
            _velDir.copy(ship.velocity).multiplyScalar(1 / curSpeed);
            _velDir.lerp(_forward, 1 - Math.exp(-5.0 * dt)).normalize();
            ship.velocity.copy(_velDir).multiplyScalar(nextSpd);
          } else {
            _delta.subVectors(_targetVelocity, ship.velocity);
            const deltaLen = _delta.length();
            const maxStep = shipCfg.acceleration * dt;
            if (deltaLen > maxStep) _delta.multiplyScalar(maxStep / deltaLen);
            ship.velocity.add(_delta);
          }

          // Artificial drag at (near) zero throttle: settle in ~stopTime
          // instead of drifting forever (§5.1, §5.3 light row).
          // Rock MATCH / Travel Drive / Highway own their own speed curves.
          if (throttleSet < 0.02 && !rockMatch && !(arrivalFwd > 0) && !travelEngaged && !ship.highwayActive) {
            ship.velocity.multiplyScalar(Math.exp(-shipCfg.damping * dt));
          }
        }

        _padGovFlags.docked = docked;
        _padGovFlags.jumping = !!(ctx.gate && ctx.gate.jumping);
        _padGovFlags.berthHold = held;
        _padGovFlags.paused = !!ctx.flags.paused;
        _padGovFlags.dockPressed = !!input.dockPressed;
        _padGovFlags.burnerActive = !!(ship.burnerActive || ship.travelState === 'engaged' || ship.highwayActive);
        // Reuse the normal radial pad envelope once at explicit takeover:
        // a burn can enter closer than physical stopping distance in one
        // command interval. Subsequent updates use normal dock-helm physics.
        _padGovFlags.apDock = (dockHelmOn && !dockHelmTakeover)
          || !!(apOn && ap && (ap.mode === 'waypoint' || ap.mode === 'route'));
        const stGovPos = ctx.station && ctx.station.position;
        if (stGovPos) {
          // Center the closing-speed pad cushion on the actual illuminated +X
          // docking bay apron so flying around the exterior mega-station rings
          // and piers stays brisk and unobstructed.
          _padBayPos.x = stGovPos.x + PHY.STATION_BAY_OFFSET_X;
          _padBayPos.y = stGovPos.y;
          _padBayPos.z = stGovPos.z;
          applyPadSpeedGovernor(
            ship.velocity,
            root.position,
            _padBayPos,
            _padGovFlags,
            PHY.STATION_BAY_RADIUS,
          );
        }

        // --- Integrate position & resolve collisions (sub-stepped at high speed
        // so Travel Drive never tunnels through mega-station rings or canyon walls).
        if (root && !ctx.flags.docked && !ctx.gate.jumping && !ctx.input.dockPressed) {
          collectBodies(ctx, _bodies);
          let kept = 0;
          for (let i = 0; i < _bodies.count; i++) {
            const body = _bodies.items[i];
            if (body.kind === 'sun') continue;
            _bodies.items[kept] = body;
            kept++;
          }
          _bodies.count = kept;
          const stepDist = ship.velocity.length() * dt;
          const playerOuterR = ship.collider
            ? Math.max(PHY.PLAYER_RADIUS, colliderWorldRadius(ship.collider))
            : PHY.PLAYER_RADIUS;
          const stCol = ctx.station && ctx.station.collider;
          let nearMesh = false;
          if (stCol && stCol.position) {
            const boundR = (stCol.outerRadius * stCol.scale) + playerOuterR + stepDist + 40;
            const dxs = root.position.x - stCol.position.x;
            const dys = root.position.y - stCol.position.y;
            const dzs = root.position.z - stCol.position.z;
            nearMesh = (dxs * dxs + dys * dys + dzs * dzs) <= boundR * boundR;
          }
          if (!nearMesh) {
            for (let i = 0; i < _bodies.count; i++) {
              const b = _bodies.items[i];
              if (!b || b.kind !== 'ship' || !b.collider) continue;
              const sr = Math.max(b.r || 0, colliderWorldRadius(b.collider));
              const boundR = sr + playerOuterR + stepDist + 24;
              const dxs = root.position.x - b.x;
              const dys = root.position.y - b.y;
              const dzs = root.position.z - b.z;
              if (dxs * dxs + dys * dys + dzs * dzs <= boundR * boundR) {
                nearMesh = true;
                break;
              }
            }
          }
          const maxStepLen = nearMesh ? 1.4 : 12;
          const subSteps = stepDist > maxStepLen
            ? Math.min(nearMesh ? 20 : 5, Math.ceil(stepDist / maxStepLen))
            : 1;
          const subDt = dt / subSteps;
          const preVx = ship.velocity.x;
          const preVy = ship.velocity.y;
          const preVz = ship.velocity.z;
          let anyHit = false;
          let maxImpactSpeed = 0;
          let impactKind = null;
          let impactId = null;
          let lastNx = 0;
          let lastNy = 1;
          let lastNz = 0;
          for (let s = 0; s < subSteps; s++) {
            root.position.addScaledVector(ship.velocity, subDt);
            resolveMover(
              root.position.x,
              root.position.y,
              root.position.z,
              ship.velocity.x,
              ship.velocity.y,
              ship.velocity.z,
              PHY.PLAYER_RADIUS,
              _bodies,
              'player',
              -1,
              _hit,
              ship.collider || null,
            );
            if (_hit.hit) {
              root.position.set(_hit.px, _hit.py, _hit.pz);
              ship.velocity.set(_hit.vx, _hit.vy, _hit.vz);
              if (!anyHit || _hit.speed > maxImpactSpeed) {
                maxImpactSpeed = _hit.speed;
                impactKind = _hit.kind;
                impactId = _hit.hitId;
                lastNx = _hit.nx;
                lastNy = _hit.ny;
                lastNz = _hit.nz;
              }
              anyHit = true;
            }
          }
          if (anyHit) {
            let effectiveSpeed = maxImpactSpeed;
            let playerRecoilFrac = 1;
            if (impactKind === 'ship' && impactId != null && ctx.ships) {
              let struckNpc = null;
              for (let i = 0; i < ctx.ships.length; i++) {
                const cand = ctx.ships[i];
                if (cand && cand.id === impactId) {
                  struckNpc = cand;
                  break;
                }
              }
              if (struckNpc && struckNpc.object && !struckNpc.state?.destroyed) {
                const nvx = Number.isFinite(struckNpc.ai?._vx) ? struckNpc.ai._vx : 0;
                const nvy = Number.isFinite(struckNpc.ai?._vy) ? struckNpc.ai._vy : 0;
                const nvz = Number.isFinite(struckNpc.ai?._vz) ? struckNpc.ai._vz : 0;
                const relClose = -((preVx - nvx) * lastNx + (preVy - nvy) * lastNy + (preVz - nvz) * lastNz);
                if (relClose > effectiveSpeed) effectiveSpeed = relClose;
                const pMass = shipClassMass(ctx.player?.classKey || 'light');
                const nMass = shipClassMass(struckNpc.state?.classKey || struckNpc.record?.classKey || 'light');
                const sumMass = pMass + nMass;
                playerRecoilFrac = Math.max(0.25, Math.min(1, nMass / sumMass));
                const npcRecoilFrac = Math.max(0.04, Math.min(0.85, pMass / sumMass));
                if (effectiveSpeed >= 6) {
                  const push = Math.min(3.5, npcRecoilFrac * Math.max(0.4, effectiveSpeed * 0.03));
                  struckNpc.object.position.x -= lastNx * push;
                  struckNpc.object.position.y -= lastNy * push;
                  struckNpc.object.position.z -= lastNz * push;
                  if (struckNpc.ai?.driftVel) {
                    const kick = Math.min(24, npcRecoilFrac * Math.max(6, effectiveSpeed * 0.35));
                    struckNpc.ai.driftVel.x -= lastNx * kick;
                    struckNpc.ai.driftVel.y -= lastNy * kick;
                    struckNpc.ai.driftVel.z -= lastNz * kick;
                  }
                }
                if (effectiveSpeed >= PHY.IMPACT_MIN_SPEED) {
                  ship._impactNpc = {
                    ship: struckNpc,
                    speed: effectiveSpeed,
                    massRatio: npcRecoilFrac,
                    x: root.position.x,
                    y: root.position.y,
                    z: root.position.z,
                  };
                }
              }
            }
            // Crisp bounce-off against solid station superstructure and ship hulls
            // so ships visibly rebound clear instead of nose-grinding into geometry.
            if ((impactKind === 'station' || impactKind === 'ship') && effectiveSpeed >= 6) {
              const vOut = ship.velocity.x * lastNx + ship.velocity.y * lastNy + ship.velocity.z * lastNz;
              const minRebound = impactKind === 'station'
                ? Math.min(52, Math.max(18, effectiveSpeed * 0.45))
                : Math.min(44, Math.max(14, effectiveSpeed * 0.42 * playerRecoilFrac));
              if (vOut < minRebound) {
                const kick = minRebound - vOut;
                ship.velocity.x += lastNx * kick;
                ship.velocity.y += lastNy * kick;
                ship.velocity.z += lastNz * kick;
              }
              if (ship.travelState && ship.travelState !== 'off') {
                clearTravelDrive(ctx, 'hit');
              }
            }
            if (time - lastEmitAt >= BODY_HIT_EMIT_GAP || time < lastEmitAt) {
              lastEmitAt = time;
              ctx.emit('bodyHit', { kind: impactKind, speed: effectiveSpeed, damage: 0 });
            }
          }
          ship.speed = ship.velocity.length();
        } else {
          root.position.addScaledVector(ship.velocity, dt);
          ship.speed = ship.velocity.length();
        }

        // Player roll is a real axis now. Do not add a fake visual bank.
        bankAngle += (0 - bankAngle) * (1 - Math.exp(-AUTOBANK_LERP_RATE * dt));
      } else if (gateSelecting && !docked) {
        // Multi-destination hub slipstream hold (#486): suspend flight integration
        // and zero velocity inside the aperture so the ship never drifts away while
        // waiting on destination selection or abort. Do not write input.throttle.
        if (ship.burnerActive) {
          ship.burnerActive = false;
          ship.burnerReadyAt = time + shipCfg.afterburner.cooldown;
          agentBurnerOwned = false;
        }
        ship.velocity.set(0, 0, 0);
        ship.speed = 0;
        ship.driftActive = false;
        ctx.flags.matchSpeed = false;
        realigning = false;
        bankAngle += (0 - bankAngle) * (1 - Math.exp(-AUTOBANK_LERP_RATE * dt));
        _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
      } else if (held && !docked) {
        // Berth hold: skip player flight integrate. Keep velocity for RESUME.
        bankAngle += (0 - bankAngle) * (1 - Math.exp(-AUTOBANK_LERP_RATE * dt));
        _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
      } else {
        // Docked: park — no thrust, drift, or steering; hold position.
        ship.velocity.set(0, 0, 0);
        ship.speed = 0;
        ship.driftActive = false;
        ship.burnerActive = false;
        clearTravelDrive(ctx);
        ship.travelFactor = 0;
        ship.highwayActive = false;
        amTravelWasOn = false;
        ctx.flags.matchSpeed = false;
        realigning = false;
        bankAngle += (0 - bankAngle) * (1 - Math.exp(-AUTOBANK_LERP_RATE * dt));
        _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
      }

      // ================= LIVING MOTION =================
      const t = ctx.elapsed;
      const reducedMotion = ctx.settings?.reducedMotion === true;
      const burnerJustStarted = ship.burnerActive && !wasBurnerActive;
      wasBurnerActive = ship.burnerActive;
      const burnTarget = ship.burnerActive && !docked && !ctx.gate.jumping ? 1 : 0;
      const burnRate = burnTarget > burnSurge ? 10.5 : 4.6;
      burnSurge += (burnTarget - burnSurge) * (1 - Math.exp(-burnRate * dt));
      if (Math.abs(burnTarget - burnSurge) < 1e-3) burnSurge = burnTarget;

      const speedNorm = Math.min(ship.speed / shipCfg.maxSpeed, 1.5);

      // Swim wave: frequency/amplitude scale with speed, never reach zero.
      // Mood paces the stroke (§14.6): keen/feral faster, pained slower.
      // Light (and unknown → light) keeps the live Hz envelope bit-identical.
      const cadence = cadenceFor(ctx.player?.classKey);
      let swimHz;
      let flapAmp;
      if (cadence !== LIVING_CADENCE.light) {
        const cruise = classCruise(ctx.player?.classKey);
        const spd = Number.isFinite(ship.speed) ? Math.max(ship.speed, 0) : 0;
        const hz =
          (SWIM_IDLE_HZ + (SWIM_CRUISE_HZ - SWIM_IDLE_HZ) * Math.min(spd / cruise, 1)) *
          cadence.hzScale;
        swimHz = hz * mood.rate;
        flapAmp = (0.16 + 0.5 * Math.min(speedNorm, 1.5)) * restScale * cadence.sweepScale;
      } else {
        swimHz =
          (SWIM_IDLE_HZ + (SWIM_CRUISE_HZ - SWIM_IDLE_HZ) * Math.min(speedNorm, 1)) *
          mood.rate;
        flapAmp = (0.16 + 0.5 * speedNorm) * restScale;
      }
      if (burnSurge > 0.001) {
        // Bioluminescent surge sprint: visibly faster, deeper strokes while burning.
        swimHz *= 1 + 0.48 * burnSurge;
        flapAmp *= 1 + 0.36 * burnSurge;
      }
      swimPhase += dt * Math.PI * 2 * swimHz;
      const bodyAmp = (0.1 + 0.22 * speedNorm) * restScale * (1 + 0.28 * burnSurge);

      // Breath + heartbeat (always on).
      const breathPhase = t * Math.PI * 2 * BREATH_HZ;
      const breath = Math.sin(breathPhase);
      const heart = Math.pow(Math.max(Math.sin(t * Math.PI * 2 * HEART_HZ), 0), 6);
      const radialScale = 1 + 0.035 * breath + 0.02 * heart;

      if (living) {
        // Deform vertices in place: breath/heart scale → spine wave → wing flap
        // → amoeba shimmer. Light (and unknown → light) stays bit-identical.
        // Other living remounts multiply spine/flap by gait and add Z + radial.
        const playerClass = ctx.player?.classKey;
        const gait =
          typeof playerClass === 'string' &&
          playerClass !== 'light' &&
          Object.hasOwn(LIVING_GAIT, playerClass)
            ? gaitFor(playerClass)
            : null;
        for (let i = 0; i < count; i++) {
          const i3 = i * 3;
          const bx = base[i3];
          const by = base[i3 + 1];
          const bz = base[i3 + 2];

          let x = bx * radialScale;
          let y = by * radialScale;
          let z = bz * radialScale;

          const zn = zNorm[i];
          const w = wingness[i];
          if (gait) {
            x += bodyAmp * zn * zn * Math.sin(6.9 * zn - swimPhase) * gait.spineX;
            if (w > 0) y += flapAmp * w * Math.sin(swimPhase - 1.4 * Math.abs(bx)) * gait.flapY;
            z += bodyAmp * zn * zn * Math.sin(swimPhase - 2.1 * zn) * gait.kickZ;
            const pulse = 1 + 0.04 * gait.radial * Math.sin(swimPhase);
            x *= pulse;
            y *= pulse;
            z *= pulse;
          } else {
            x += bodyAmp * zn * zn * Math.sin(6.9 * zn - swimPhase);
            if (w > 0) y += flapAmp * w * Math.sin(swimPhase - 1.4 * Math.abs(bx));
          }

          y += 0.03 * restScale * Math.sin(1.7 * bx + t * 0.9) * Math.sin(2.3 * bz - t * 1.3);

          arr[i3] = x;
          arr[i3 + 1] = y;
          arr[i3 + 2] = z;
        }
        posAttr.needsUpdate = true;
        geo.computeVertexNormals();

        // Bioluminescence follows mood (§14.6): the vein color EASES toward
        // the mood target each frame, so a mood shift reads as a feeling
        // washing over the hull, not a switch. Scratch colors — no allocation.
        _targetColor.setHex(mood.tint);
        const colorK = 1 - Math.exp(-COLOR_LERP_RATE * dt);
        _moodColor.lerp(_targetColor, colorK);
        fleshMat.emissive.copy(_moodColor);
        underLight.color.lerp(_targetColor, colorK);

        // Veins brighten on the exhale, thump with the heartbeat (mood-scaled).
        // Anxious light is unsteady (flicker); wounds dim the whole network.
        let glow = (0.65 + 0.25 * breath + 0.35 * heart) * mood.glow;
        if (mood.flicker) {
          glow *= 1 - 0.35 * (0.5 + 0.5 * Math.sin(t * 31.7) * Math.sin(t * 17.3));
        }
        fleshMat.emissiveIntensity = glow * (1 - 0.5 * bioWounds);

        // Wound scars: reveal one dark patch per severity threshold.
        for (let i = 0; i < scars.length; i++) {
          scars[i].visible = bioWounds >= (i + 1) * SCAR_THRESHOLD_STEP;
        }

        const thrust =
          input.throttle *
          thrustCap *
          (ship.burnerActive ? shipCfg.afterburner.multiplier : 1);
        const bioSurgePulse = reducedMotion ? 1 : 0.92 + 0.14 * Math.sin(t * 11.0);
        fleshMat.emissiveIntensity += 0.6 * Math.min(thrust, 1) + 1.15 * burnSurge * bioSurgePulse;
        underLight.intensity = 5 + thrust * 22 + heart * 5 + 20 * burnSurge;
        if (rig.eyeMat) {
          rig.eyeMat.color.copy(_eyeBaseColor).lerp(_eyeSurgeColor, burnSurge);
        }
      } else if (rig.plated) {
        // GLB hull (built or faction living): LOD + drive plume / GPU swim.
        // ship.speed is the current velocity magnitude, so the afterburner,
        // vector-hold drift, and living swim cadence all read truthfully.
        if (rig.plated.userData) rig.plated.userData.burnIntensity = burnSurge;
        animateShipMesh(rig.plated, t, ctx.settings?.reducedMotion === true, camera, ship.speed);
      }

      // Idle hover: gentle bob + sway while (nearly) stationary, fading out
      // with speed. Anxious adds a tremor (§14.6) on living hulls only.
      // Applied to the flesh child so flight + camera are clean.
      const isLivingRig = rig.kind !== 'built';
      const idleWeight = 1 - Math.min(ship.speed / 3, 1);
      flesh.position.y = Math.sin(t * 0.8) * 0.12 * idleWeight;
      const jitter = isLivingRig ? ANXIOUS_JITTER_AMP * mood.jitter * idleWeight : 0;
      flesh.position.x = jitter * Math.sin(t * 37.3) * Math.sin(t * 21.7);
      flesh.position.z = jitter * Math.sin(t * 29.1 + 1.3);
      flesh.rotation.z =
        bankAngle + Math.sin(t * 0.5) * 0.03 * idleWeight; // auto-bank + idle sway

      // Whole-body breath + growth (§14): living hulls pulse with mood and grow
      // up to +15% with ctx.bio.growth; built mechanical hulls stay rigid at 1.
      const breathTarget = isLivingRig
        ? (1 + bioGrowth * GROWTH_SCALE_MAX) *
          (1 + mood.breathDepth * Math.sin(t * Math.PI * 2 * mood.breathHz))
        : 1;
      breathScale += (breathTarget - breathScale) * (1 - Math.exp(-BREATH_SCALE_LERP * dt));
      flesh.scale.setScalar(breathScale);
      // ================================================

      // --- Afterburner & gate transit FOV kick (§5.4): +12° while burning,
      // +26° relativistic stretch through the gate fold, easing smoothly back.
      let jumpFovKick = 0;
      if (ctx.gate.jumping && !reducedMotion && !docked) {
        const jp = Math.max(0, Math.min(1, ctx.gate.progress || 0));
        if (jp < 0.44) {
          const k = jp / 0.44;
          jumpFovKick = 26 * k * k * (3 - 2 * k);
        } else if (jp < 0.58) {
          jumpFovKick = 26;
        } else {
          const k = Math.max(0, Math.min(1, (jp - 0.58) / 0.38));
          jumpFovKick = 26 * (1 - k * k * (3 - 2 * k));
        }
      }
      // --- Camera mode (C cycles chase → third → first) read before FOV so
      // wide third-person eases smoothly into its +6° peripheral FOV bonus.
      const camMode = ctx.flags.camera || (ctx.flags.firstPerson ? 'first' : 'chase');
      const thirdFov = camMode === 'third' ? THIRD_FOV_BONUS : 0;
      const travelFov = reducedMotion
        ? 0
        : (ship.highwayActive
          ? TRAVEL_DRIVE.highwayFovKick
          : TRAVEL_DRIVE.fovKick * (ship.travelFactor || 0));
      const fovTarget = baseFov + thirdFov + (ship.burnerActive ? shipCfg.fovKick : 0) + travelFov + jumpFovKick;
      if (Math.abs(camera.fov - fovTarget) > 0.01) {
        const fovRate = ctx.gate.jumping ? FOV_LERP_RATE * 1.45 : FOV_LERP_RATE;
        camera.fov += (fovTarget - camera.fov) * (1 - Math.exp(-fovRate * dt));
        camera.updateProjectionMatrix();
      }

      // Snap the chase camera immediately on systemLoaded so emergence frames
      // the newly loaded system cleanly instead of lerping from the old gate.
      for (let i = 0; i < ctx.lastEvents.length; i++) {
        if (ctx.lastEvents[i] && ctx.lastEvents[i].type === 'systemLoaded') {
          cameraSnapped = false;
          burnSurge = 0;
          wasBurnerActive = false;
          burnKickZ = 0;
          afterburnerFx.reset();
          break;
        }
      }

      // --- Camera: C cycles chase → third → first.
      // Chase: tight on-axis follow. Third: wide tactical follow at true 1:1
      // scale with shallow elevation and far downrange aim. First: nose.
      if (camMode !== lastCamMode) {
        lastCamMode = camMode;
        cameraSnapped = false;
      }
      if (ship.camSnap) {
        cameraSnapped = false;
        ship.camSnap = false;
      }
      syncPlayerTurrets(ctx, ship.hullRig || currentRig, false);
      flesh.scale.setScalar(breathScale);
      if (camMode === 'first') {
        flesh.visible = false;
        hull.visible = false;
        if (underLight) underLight.visible = false;
        for (let si = 0; si < scars.length; si++) scars[si].visible = false;
        _up.set(0, 1, 0).applyQuaternion(root.quaternion);
        camera.up.copy(_up);
        _camAnchor.copy(_noseOffset).multiplyScalar(restScale)
          .applyQuaternion(root.quaternion).add(root.position);
        camera.position.copy(_camAnchor);
        camera.quaternion.copy(root.quaternion);
      } else {
        // Ship-up, not world Y. World-up lookAt locks the horizon and
        // refuses a nose-down attitude (look dir ≈ world ±Y).
        flesh.visible = true;
        hull.visible = true;
        if (underLight) underLight.visible = true;
        _forward.set(0, 0, -1).applyQuaternion(root.quaternion);
        _up.set(0, 1, 0).applyQuaternion(root.quaternion);
        camera.up.copy(_up);
        if (camMode === 'third') {
          const speedFrac = reducedMotion
            ? 0
            : Math.min(1.25, Math.max(0, ship.speed / Math.max(1, shipCfg.maxSpeed || 120)));
          const backDist = (THIRD_BACK + THIRD_SPEED_PULLBACK * speedFrac) * restScale;
          _camAnchor.copy(root.position)
            .addScaledVector(_up, THIRD_HEIGHT * restScale)
            .addScaledVector(_forward, -backDist);
          if (!reducedMotion && (input.strafeX || input.strafeY)) {
            _right.set(1, 0, 0).applyQuaternion(root.quaternion);
            _camAnchor
              .addScaledVector(_right, -input.strafeX * THIRD_STRAFE_LEAD * restScale)
              .addScaledVector(_up, -input.strafeY * THIRD_STRAFE_LEAD * 0.65 * restScale);
          }
          _lookTarget.copy(root.position).addScaledVector(_forward, THIRD_LOOK_AHEAD * restScale);
        } else {
          _camAnchor.copy(_camOffset).multiplyScalar(restScale)
            .applyQuaternion(root.quaternion).add(root.position);
          _lookTarget.copy(root.position).addScaledVector(_forward, LOOK_AHEAD * restScale);
        }
        // Soft padlock: keep a forward lock on glass so a crossing chase
        // does not sit just off the frame.
        if (liveLock) {
          _lockInst.copy(lock.object.position).sub(root.position);
          const lookDist = _lockInst.length();
          if (lookDist > 12 && lookDist < U.TARGET_RANGE) {
            _lockInst.multiplyScalar(1 / lookDist);
            const align = _forward.dot(_lockInst);
            if (align > 0.2) {
              const k = align - 0.2;
              _lookTarget.lerp(lock.object.position, k < 0.5 ? k : 0.5);
            }
          }
        }
        if (!cameraSnapped) {
          camera.position.copy(_camAnchor);
          cameraSnapped = true;
        } else {
          // Strip last frame's shake so the follow lerp does not smear it.
          const camLerpRate = camMode === 'third' ? THIRD_LERP_RATE : CAMERA_LERP_RATE;
          camera.position.sub(_shakeWorld);
          camera.position.lerp(_camAnchor, 1 - Math.exp(-camLerpRate * dt));
        }
        camera.lookAt(_lookTarget);
      }

      // Hit shake + fire recoil: lastEvents only (combat.js emits playerHit
      // / playerFire after this system, so a same-frame event lands next
      // frame). Camera-local offset after placement. Recoil overlays the
      // flesh child only — root / velocity / throttle stay put.
      if (reducedMotion || docked || ctx.gate.jumping) {
        shakeAmp = 0;
        recoilZ = 0;
        recoilY = 0;
        burnKickZ = 0;
        hullJoltAmp = 0;
        hullJoltRoll = 0;
        hullJoltPitch = 0;
        flesh.rotation.x = 0;
        if (!reducedMotion && !docked && ctx.gate.jumping) {
          // Subtle harmonic aperture-charge micro-rumble before the fold (p = 0.06..0.44).
          const jp = ctx.gate.progress || 0;
          if (jp > 0.06 && jp < 0.45) {
            const ramp = jp < 0.36
              ? (jp - 0.06) / 0.30
              : Math.max(0, 1 - (jp - 0.36) / 0.09);
            const jAmp = (camMode === 'first' ? 0.045 : 0.085) * ramp * ramp;
            const ox = Math.sin(t * 68.3) * jAmp;
            const oy = Math.cos(t * 59.1) * jAmp * 0.72;
            const px = camera.position.x;
            const py = camera.position.y;
            const pz = camera.position.z;
            camera.translateX(ox);
            camera.translateY(oy);
            _shakeWorld.set(camera.position.x - px, camera.position.y - py, camera.position.z - pz);
          } else {
            _shakeWorld.set(0, 0, 0);
          }
        } else {
          _shakeWorld.set(0, 0, 0);
        }
      } else {
        const evs = ctx.lastEvents;
        let impulse = 0;
        let fireZ = 0;
        let fireY = 0;
        for (let i = 0; i < evs.length; i++) {
          const ev = evs[i];
          if (ev.type === 'playerHit') {
            const dmg = ev.damage || 0;
            const bareHull = ev.shielded === false;
            const a = Math.min(dmg * SHAKE_HIT_PER_DMG * (bareHull ? 1.35 : 1), SHAKE_CHASE_MAX);
            if (a > impulse) impulse = a;
            if (bareHull) {
              const w = Math.max(0.5, Math.min(1.6, dmg / 10));
              hullJoltSign = -hullJoltSign;
              hullJoltAmp = Math.min(0.28, Math.max(hullJoltAmp, 0.16 * w));
              hullJoltRoll = Math.max(-0.26, Math.min(0.26, hullJoltRoll + hullJoltSign * 0.17 * w));
              hullJoltPitch = Math.max(-0.18, Math.min(0.18, (ev.fromAft ? 0.11 : -0.11) * w));
            }
          } else if (ev.type === 'bodyHit') {
            const dmg = ev.damage || 0;
            const spd = ev.speed || 0;
            const a = dmg > 0
              ? Math.min(dmg * SHAKE_BODY_PER_DMG, SHAKE_CHASE_MAX)
              : Math.min(spd * SHAKE_BODY_PER_SPEED, SHAKE_CHASE_MAX);
            if (a > impulse) impulse = a;
          } else if (ev.type === 'npcDestroyed') {
            const wreck = ev.ship?.object;
            if (wreck) {
              if (wreck.position.distanceToSquared(root.position) < SHAKE_WRECK_DIST * SHAKE_WRECK_DIST) {
                if (SHAKE_WRECK_AMP > impulse) impulse = SHAKE_WRECK_AMP;
              }
            }
          } else if (ev.type === 'playerFire') {
            const w = ev.weapon;
            if (w === 'cannon' || w === 'disruptor' || (w && w !== 'turret' && w !== 'mining' && w !== 'tractor')) {
              const heavy = w === 'disruptor' || w === 'plasma' || w === 'rail' || w === 'emp' || w === 'torpedo' || w === 'psionic';
              const a = heavy ? SHAKE_FIRE_DISRUPTOR : SHAKE_FIRE_CANNON;
              if (a > impulse) impulse = a;
              const z = heavy ? RECOIL_DISRUPTOR_Z : RECOIL_CANNON_Z;
              const y = heavy ? RECOIL_DISRUPTOR_Y : RECOIL_CANNON_Y;
              if (z > fireZ) fireZ = z;
              if (y > fireY) fireY = y;
            }
          }
        }
        if (burnerJustStarted) {
          // Mech gets a punchy mechanical nozzle ignition shudder; Living gets
          // a smoother, subtler pelagic muscular surge impulse.
          const burnImp = isLivingRig
            ? (camMode === 'first' ? 0.032 : 0.072)
            : (camMode === 'first' ? 0.062 : 0.135);
          if (burnImp > impulse) impulse = burnImp;
          burnKickZ = isLivingRig ? -0.15 * restScale : 0.12 * restScale;
        }
        shakeAmp *= Math.exp(-SHAKE_DECAY * dt);
        if (impulse > 0) {
          shakeAmp = Math.max(shakeAmp, impulse);
          shakePhase += 1.7;
        }
        if (shakeAmp < 1e-4) shakeAmp = 0;
        recoilZ *= Math.exp(-RECOIL_DECAY * dt);
        recoilY *= Math.exp(-RECOIL_DECAY * dt);
        burnKickZ *= Math.exp(-8.5 * dt);
        if (fireZ > recoilZ) recoilZ = fireZ;
        if (fireY > recoilY) recoilY = fireY;
        if (recoilZ < 1e-4) recoilZ = 0;
        if (recoilY < 1e-4) recoilY = 0;
        if (Math.abs(burnKickZ) < 1e-4) burnKickZ = 0;
        flesh.position.z += recoilZ + burnKickZ;
        flesh.position.y += recoilY;
        const joltDecay = Math.exp(-9.5 * dt);
        hullJoltAmp *= joltDecay;
        hullJoltRoll *= joltDecay;
        hullJoltPitch *= joltDecay;
        if (hullJoltAmp < 1e-4) hullJoltAmp = 0;
        if (Math.abs(hullJoltRoll) < 1e-4) hullJoltRoll = 0;
        if (Math.abs(hullJoltPitch) < 1e-4) hullJoltPitch = 0;
        if (hullJoltAmp > 0) {
          flesh.position.x += Math.sin(t * 89.3 + shakePhase) * hullJoltAmp;
          flesh.position.y += Math.cos(t * 77.1 + shakePhase * 1.3) * hullJoltAmp * 0.72;
        }
        flesh.rotation.x = hullJoltPitch;
        flesh.rotation.z += hullJoltRoll;
        const peak = camMode === 'first' ? SHAKE_FIRST_MAX : SHAKE_CHASE_MAX;
        const amp = shakeAmp > peak ? peak : shakeAmp;
        if (amp > 0) {
          const ox = Math.sin(t * 73.1 + shakePhase) * amp;
          const oy = Math.cos(t * 61.7 + shakePhase * 1.7) * amp * 0.7;
          const oz = Math.sin(t * 47.3 + shakePhase * 0.4) * amp * 0.15;
          const px = camera.position.x;
          const py = camera.position.y;
          const pz = camera.position.z;
          camera.translateX(ox);
          camera.translateY(oy);
          camera.translateZ(oz);
          _shakeWorld.set(camera.position.x - px, camera.position.y - py, camera.position.z - pz);
        } else {
          _shakeWorld.set(0, 0, 0);
        }
      }

      travelAudio.update(ctx, dt);

      // Afterburner 3D VFX runs after final hull & camera transforms so nozzle
      // jets and pelagic silk fin-veils stay 100% locked to the live hull pose.
      afterburnerFx.update({
        dt,
        elapsed: t,
        rig,
        root,
        camera,
        camMode,
        faction: effectiveFaction(ctx),
        moodKey: bio.mood || 'serene',
        moodColor: _moodColor,
        burnerActive: ship.burnerActive || ship.travelState === 'engaged' || ship.highwayActive === true,
        speed: ship.speed,
        restScale,
        docked,
        jumping: ctx.gate.jumping === true,
        dead: false,
        reducedMotion,
      });
    },
  };
}
