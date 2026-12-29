import * as THREE from 'three';
import { WEAPONS, HEAT, DEFENSE, U, applyHit, tickShipState, subsystemStatus, MINING_LASERS, miningLaserFor, ORE_TYPES } from '../game/state.js';
import { reticleAimPoint } from '../game/reticle-aim.js';
import { scaleFor } from '../game/ship-scale.js';
import { isUnknowable } from '../game/faction-style.js';
import { PHY } from '../game/physics.js';
import { sunZone } from '../game/collision.js';
import { spendMissileAmmo, spendSlotAmmo } from '../game/hangar.js';
import { getModule } from '../game/modules.js';
import { resolveMountedFit, mountedRowForFit, effectiveTargetRange, bestFittedMiningMod } from '../game/ship-fit.js';
import { getHardpointMuzzleWorld } from './hardpoint-rig.js';
import { isLauncherId, isTurretId, turretCountFor, LAUNCHER_IDS, TURRET_IDS } from '../game/weapon-fit.js';
import {
  isInTurretHemisphere,
  getTurretMuzzleWorld,
  updateTurretAim,
  kickTurretRecoil,
  pickTurretMountForTarget,
} from './turret-rig.js';
import { canFirePsionic, psionicCatalogOk } from '../game/psionic.js';
import { preferredSubsystem } from '../game/subsys-aim.js';
import { worldInterceptTime } from '../game/los-close.js';
import { patrolEscalationProfile } from '../game/piracy-balance.js';
import { isKillContractQuarry } from '../game/prize.js';
import { berthHeld } from './overlay-policy.js';
import { isTravelActive, clearTravelDrive } from '../game/travel-drive.js';
import { scareDamageTotal, recordScareDamage } from '../game/first-scare.js';
import { escapePublicIdentity } from '../game/npc-escape.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import {
  HULL_MARK_POOL,
  HULL_MARK_SIZE,
  HULL_MARK_LIFT,
  isFiniteVec3,
  worldHitToLocal,
  liftLocalOffset,
  nextMarkSlot,
} from '../game/hull-marks.js';
import {
  createCombatFx,
  makeStarFlareTex,
  makePsionicGlowTex,
  makePsionicHelixGeo,
  makePsionicRingGeo,
  createPsionicMaterials,
  patchBoltCoreMaterial,
  patchBoltStreakMaterial,
  patchCombatSparkMaterial,
} from './combat-fx.js';

/**
 * Combat system — player weapons + ALL projectile simulation (player & NPC).
 * Doc §6: projectile-based, dodgeable, readable family identity, no hitscan
 * (the mining beam is an industrial tool, not a weapon).
 *
 * Player aim follows the HUD reticle ray (camera through the glass point),
 * not ship local −Z. Chase and third-person place the reticle off the nose;
 * first-person recenters it so the two coincide.
 *
 * Generosity flows toward the player (§6.1): player projectiles get
 * DEFENSE.playerHitPadding (1.25×) hit volumes vs NPCs; NPC projectiles use
 * the player's true visual bounds (PLAYER_HIT_RADIUS, no padding).
 *
 * Consumes same-frame ctx.events 'npcFire' { ship, weapon, target } from npc.js
 * (NPCs never spawn projectiles themselves). weapon is 'cannon' | 'missile' | 'turret'
 * (spawnNpcShot refuses family === 'psionic').
 * Cannon target is 'player' (or missing, ace legacy) or a live ship. Missile
 * target is always set; missing missile target drops the shot (never aim the
 * player by omission). Turret target must be 'player'; missing turret target
 * drops (do not copy ace cannon omit). NPC turret live cap is separate from
 * the player TURRET_LIVE_CAP. Hit tests follow vsPlayer: NPC-vs-player uses
 * testPlayerHit only; fromPlayer or NPC-vs-NPC uses testNpcHits and never
 * testPlayerHit. Emits mineHit { asteroidId,
 * point } for asteroids.js (read next frame via ctx.lastEvents). Emits
 * playerFire { weapon } only when a player cannon/disruptor/missile/turret/psionic
 * shot actually leaves a pool (not dry-fire, heat-lock, mining, or a dropped shot).
 * Translates applyHit() descriptors into the frozen ctx event vocabulary.
 *
 * Zero per-frame allocation: projectiles/flashes/sparks are pooled, all
 * scratch vectors are module-scope, the mining beam mutates its buffer in
 * place. Wave-6 polish: every pooled projectile carries an additive glow
 * sprite (attached at init, family-tinted, visible iff the bolt is live —
 * it rides as a child of the bolt mesh), and every ship impact spawns a
 * small spark burst from a pooled set of THREE.Points (per-burst material
 * created at init, positions/velocities preallocated). Sparks animate, so
 * they are suppressed under ctx.settings.reducedMotion.
 *
 * Wave-51 mining pass (§6.3 + ORE_TYPES/MINING_LASERS in state.js):
 * - HEAD LADDER: the beam resolves the INSTALLED cutting head via
 *   miningLaserFor(ctx.world.miningLaser) EVERY call (save restores swap
 *   world fields wholesale, so the entry is never cached). Range, heat,
 *   beam colour/width all come from that entry; a mid-flight purchase
 *   retints/reshapes the live beam the next frame.
 * - HARDNESS GATE: a rock whose ORE_TYPES hardness exceeds the head's tier
 *   scatters the beam and yields nothing. The world tells first (§13.1):
 *   'mineBlocked' { asteroidId, oreKey, hardness, needs, line } fires at
 *   most once per second per asteroid id (a pair of scalars — mining
 *   touches one rock at a time — reset on 'systemLoaded'), while amber
 *   sparks kick BACK along the beam and no dust comes off the rock.
 * - BEAM LOOK (wave 55): a thin additive quad strip (4 verts, rebuilt
 *   in place around the camera-facing right vector) with a 1D edge-fade
 *   map so the lance is not a hard rectangle. Half-widths stay in the
 *   pencil band (Mk I ~0.08 muzzle / ~0.11 contact). A bright 2-vertex
 *   core line rides the centre. Contact glow is the shared makeGlowDot
 *   radial sprite — never an untextured square — tinted ore sparkColor
 *   while cutting or BLOCKED_TINT while scattered. Pooled Points rings
 *   throw chips and dust. Pools keep integrating after the beam turns
 *   off so bursts finish naturally; under reducedMotion nothing emits,
 *   live particles still expire, and pulse opacities pin to midpoints.
 *
 * Wave 53 PHY: same-frame bodyHit (ship.js) applies impact damage through
 * applyHit family 'impact' (not a WEAPONS key — 1:1 shields then hull),
 * throttled to one scrape / 0.2 s. sunZone heat ticks DPS while undocked
 * and not jumping; the lethal core emits sunKill once and reuses the
 * existing playerDestroyed / save.js death path. sunHeat is toast-throttled
 * to 2.5 s. Zero new per-frame allocations (module-scope _sunOut).
 *
 * Wave 54 FX-01: pooled muzzle flashes (family-tinted, ~0.1 s, nose spawn,
 * cannon/disruptor only — mining stays the industrial tool), stretched
 * bolt glow/streak (PROJ_RADIUS / segment-vs-capsule unchanged), shield
 * ripple when screen or shell > 0 at impact, stronger hull sparks on
 * unshielded ship hits. reducedMotion: no new spark emission; muzzle and
 * ripple snap one static frame then hide. Emits playerFire { weapon }
 * only when a player bolt actually leaves the pool.
 *
 * Wave 59 FX-DECALS: a fixed pool of dark scorch sprites parents to the
 * scored hull (shields already down). Recycle oldest. Park on
 * npcDestroyed / player death / despawn so teardown cannot dispose them.
 *
 * Wave 111: shielded ripples parent to the host at a local offset. Fail
 * closed to world-space. First-person player host stays world-space.
 */

// ---- module-scope scratch (reused every frame) ----
const _fwd = new THREE.Vector3();
const _nose = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _tmp = new THREE.Vector3();
const _lead = new THREE.Vector3();
const _oc = new THREE.Vector3();
const _aim = new THREE.Vector3();
const _targetFwd = new THREE.Vector3();
// NPC ships use capsule proxies (radius + half-length along local Z). A 900 u/s
// bolt steps ~15 u per 60 fps frame — larger than a proxy sphere — so hits
// are tested segment-vs-capsule (previous position → new position), never point tests.
const _prev = new THREE.Vector3();
const _seg = new THREE.Vector3();
const _f = new THREE.Vector3();
const _closest = new THREE.Vector3();
// Capsule-proxy scratch: axis, segment midpoint, closest point on axis,
// projection scalar, plus ship-local right (_right) and up (_up) vectors
// for projecting the offset onto the ellipse cross-section axes.
// NPC hulls are flat by charter (SHIP_PROPORTION caps spanY/spanZ at 0.60;
// sculpts run 0.19-0.47). A circular cross-section sized to reach the flanks
// must stand equally far above the deck — the veridian cutter's circular
// hitbox was 2.3× the hull's height and scored hits on bolts passing visibly
// over it. The proxy cross-section is therefore an ELLIPSE: rx (half-beam,
// local X) and ry (half-height, local Y) are sized independently so the
// hitbox stays close to the actual hull silhouette.
// These alias with sweptHit scratch — capsule resolution runs first, then
// sweptHit clobbers _seg/_f/_closest. Zero per-frame allocation.
const _axis = new THREE.Vector3();
const _right = new THREE.Vector3();   // ship local X in world space
const _up = new THREE.Vector3();      // ship local Y in world space
const _mid = new THREE.Vector3();
const _cap = new THREE.Vector3();
let _proj = 0;
// mineHit point payloads rotate through this ring: emitted events are read
// NEXT frame via ctx.lastEvents, so a single scratch vector would be mutated
// under the consumer. A ring of 3 outlasts the one-frame rotation.
const _minePoints = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
let _minePointIdx = 0;
// Wave 51 mining scratch: beam endpoint, camera forward, the camera-facing
// ribbon right vector, the -beamDir launch axis for chips/scatter, a dust
// drift direction, per-particle velocity assembly, and a hex→rgb staging
// colour for the particle color buffers. Zero per-frame allocation.
const _beamEnd = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _beamRight = new THREE.Vector3();
const _away = new THREE.Vector3();
const _dustDir = new THREE.Vector3();
const _pvel = new THREE.Vector3();
const _pcol = new THREE.Color();
const _mineQuat = new THREE.Quaternion();
const _mineZAxis = new THREE.Vector3(0, 0, 1);
const _mineCutPos = new THREE.Vector3();
// mineBlocked throttle: mining touches one rock at a time, so a pair of
// scalars (not a Map) caps the refusal at one emit/second per asteroid id.
// Reset on 'systemLoaded' — a fresh field reuses ids.
let _lastBlockedId = -1;
let _lastBlockedAt = -1e9;
// Wave 53 PHY: sunZone writes here (no per-frame object). Impact and heat
// toasts are throttled so scrapes / lingering heat do not flood the HUD.
const _sunOut = { zone: 0, t: 0, dist: 0 };
const IMPACT_GAP = 0.2;
const SUN_HEAT_TOAST_GAP = 2.5;
let _lastImpactAt = -1e9;
let _lastSunHeatAt = -1e9;
let _sunKillEmitted = false;
// Issue #117: the last NPC hull whose projectile hit the player this life.
// playerHit publishes the shooter; playerDestroyed publishes this ref, then
// clears it so a recovered life starts with no attacker on record.
let _lastPlayerAttacker = null;
// Hull-mark stamp scratch. Combat writes sprite.position from these.
const _markPose = { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1, sx: 1, sy: 1, sz: 1 };
const _markLocal = { x: 0, y: 0, z: 0 };
const _ripplePose = { px: 0, py: 0, pz: 0, qx: 0, qy: 0, qz: 0, qw: 1, sx: 1, sy: 1, sz: 1 };
const _rippleLocal = { x: 0, y: 0, z: 0 };
// Seeker scratch — module-scope, no per-frame alloc on the missile path.
const _seekFwd = new THREE.Vector3();
const _seekWant = new THREE.Vector3();
// Phase 3 (#443) multi-socket / swarm / mine / tractor scratch (zero per-frame alloc).
const _sockOrigin = new THREE.Vector3();
const _sockFwd = new THREE.Vector3();
const _fanRight = new THREE.Vector3();
const _fanUp = new THREE.Vector3();
const _fanDir = new THREE.Vector3();
const _pullVec = new THREE.Vector3();
const _flakDiff = new THREE.Vector3();
const _npcLeadTarget = new THREE.Vector3();
// Shared lock wrapper for NPC darts vs the player (event-time write, no alloc).
const _npcPlayerLock = { object: null, state: null };

const BASE_POOL_SIZE = 64;
const POOL_SIZE = 96; // Phase 3 (#443): expanded pre-allocated bolt pool
const MISSILE_POOL = 8; // player darts & heavy torpedoes (Wave 68/83 exact pool cap)
const SWARM_POOL = 16; // dedicated micro-seeker swarm salvo pool (never starves darts/torps)
const NPC_MISSILE_POOL = 4; // separate NPC seekers; do not starve player ordnance (Wave 83 cap)
const MINE_POOL = 12; // aft proximity mines & pursuit breakers
const COMBAT_BEAM_POOL = 4; // continuous beam lasers, active tractor, utility turret beams
const TURRET_LIVE_CAP = 2; // per-turret live bolt cap out of bolt pool
const NPC_TURRET_LIVE_CAP = 4; // NPC turret live cap; fromPlayer === false && wkey === 'turret'
const FLASH_POOL = 16;
const MUZZLE_POOL = 16;
const RIPPLE_POOL = 16;
const CHAFF_TRIGGER_RANGE = 140; // u: auto-deploy chaff when incoming dart closes
const MINE_ARM_SEC = 0.55;
const MINE_TTL = 28;
const MINE_PROX_RADIUS = 28;
const MINE_LOCK_BREAK_RANGE = 380;
const PROJ_RADIUS = 0.4;
const PLAYER_HIT_RADIUS = 2.4; // true visual bounds of the living hull (§6.1)
const NOSE_OFFSET = 3.0; // projectile spawns just past the nose
const AIM_ERROR = Math.tan((2 * Math.PI) / 180); // ±2° NPC aim error
const CONVERGE_DOT = 0.72; // ~44° frontal cone — chase targets sit wider than 32°

const GROUP_WEAPON = { 1: 'cannon', 2: 'disruptor', 3: 'mining' };
// GROUP_WEAPON[4] maps to the seated launcher wkey ('missile' for dart).
// Empty group 4: no missile shot (HUD later shows 4 · —). Do not fall through to cannon via ?? 'cannon'.
// Group 5 → 'psionic' only when the catalog row is complete. Unknown groups (0, 6, 7, …) return null.
// §6.3 + Phase 3 family identity colors.
const FAMILY_COLORS = {
  energy: 0x53f2ff,
  beam: 0x70f8ff,
  plasma: 0xff6a1a,
  kinetic: 0xffd97a,
  rail: 0xc8f4ff,
  flak: 0xffaa44,
  disruptor: 0xc86bff,
  emp: 0x6b8cff,
  mining: 0x51ff9e,
  tractor: 0x44d4ff,
  missile: 0xff8a2a,
  torpedo: 0xff3d1a,
  swarm: 0xffb833,
  mine: 0xff4455,
  psionic: 0xff4d9e,
  turret: 0xffe04a,
  turret_energy: 0xffe04a,
  turret_pd: 0xfff2a6,
  turret_kinetic: 0xffc866,
  turret_util: 0x58e8c8,
};

// Impact sparks (wave-54: stronger than wave-6 6 / 0.35 s / 16 u/s).
const SPARKS_PER_BURST = 11;
const SPARK_TTL = 0.48; // s
const SPARK_SPEED = 24; // u/s outward drift
const SPARK_SIZE = 0.85;
const MUZZLE_TTL = 0.1; // s — short pop, 0.08–0.12 band
const RIPPLE_TTL = 0.2; // s — brief expanding shield ring
const RIPPLE_LIFT = 0.16; // local lift; not HULL_MARK_LIFT
const GLOW_SCALE_ENERGY = 7.2;
const GLOW_SCALE_DISRUPTOR = 9.0;
const GLOW_SCALE_MISSILE = 8.6;
const GLOW_SCALE_PSIONIC = 10.2;
const STREAK_LEN = 8.4;
const _boltAxis = new THREE.Vector3(0, 0, -1);

/**
 * Turn vel toward lockPos, cap |Δθ| at turn*dt. lockPos null → ballistic (vel unchanged).
 * Mutates vel in place. Reuses module scratch; no alloc.
 */
export function steerSeekerVel(vel, pos, lockPos, speed, turn, dt) {
  if (!lockPos) return;
  _seekWant.subVectors(lockPos, pos);
  const w2 = _seekWant.lengthSq();
  if (w2 < 1e-8) return;
  _seekWant.multiplyScalar(1 / Math.sqrt(w2));
  const v2 = vel.lengthSq();
  if (v2 < 1e-8) {
    vel.copy(_seekWant).multiplyScalar(speed);
    return;
  }
  _seekFwd.copy(vel).multiplyScalar(1 / Math.sqrt(v2));
  const maxTurn = turn * dt;
  const dot = Math.max(-1, Math.min(1, _seekFwd.dot(_seekWant)));
  const ang = Math.acos(dot);
  if (ang <= maxTurn || ang < 1e-8) {
    vel.copy(_seekWant).multiplyScalar(speed);
    return;
  }
  const k = maxTurn / ang;
  _seekFwd.lerp(_seekWant, k);
  const n2 = _seekFwd.lengthSq();
  if (n2 < 1e-8) return;
  _seekFwd.multiplyScalar(1 / Math.sqrt(n2));
  vel.copy(_seekFwd).multiplyScalar(speed);
}

function groupWeapon(ctx) {
  const g = ctx.input.weaponGroup | 0;
  if (g === 4) {
    const id = ctx.world.launcher;
    if (!isLauncherId(id)) return null;
    return LAUNCHER_IDS[id].wkey;
  }
  if (g === 5) return psionicCatalogOk() ? 'psionic' : null;
  return Object.hasOwn(GROUP_WEAPON, g) ? GROUP_WEAPON[g] : null;
}

// Mining particles (wave 51): two THREE.Points rings — ore-tinted chips and
// slower rock-powder dust — plus the held-contact emission cadence.
const MINE_SPARKS = 48;
const MINE_DUST = 32;
const MINE_SPARK_INTERVAL = 0.07; // s between chip bursts on a held contact
const MINE_DUST_INTERVAL = 0.16;  // s between dust puffs
const MINE_SPARK_TTL = 0.45;      // chip lifetime
const MINE_DUST_TTL = 1.2;        // rock-powder lifetime
const BLOCKED_TINT = 0xff9a3a;    // hostile amber: too-hard rock scatters the beam
// Wave 55 lance: beamWidth is a unitless head scale (Mk I 0.22 … Mk IV 0.34).
// Half-widths = beamWidth × these factors. Contact stays under ~0.18 even on Mk IV.
const LANCE_W0 = 0.36;
const LANCE_W1 = 0.52;
const LANCE_GLOW = 3.4;
const LANCE_GLOW_PULSE = 0.65;

/** Fill live._proxyRx/_proxyRy/_proxyHalf from mesh proxy or class fallback. */
function ensureShipProxy(s) {
  if (s._proxyRx !== undefined) return;
  const scale = s.object.scale?.x || 1;
  const proxy = s.object.userData.proxy ?? scaleFor(s.state.classKey).proxy;
  s._proxyRx = proxy.rx * scale;
  s._proxyRy = proxy.ry * scale;
  s._proxyHalf = proxy.halfLen * scale;
}

/**
 * First t along a unit ray that enters the ship's cached elliptical capsule.
 * Returns -1 when the ray misses or the hit sits past maxT.
 */
function rayProxyT(origin, dir, s, maxT) {
  ensureShipProxy(s);
  const rx = s._proxyRx;
  const ry = s._proxyRy;
  const halfLen = s._proxyHalf;
  _axis.set(0, 0, 1).applyQuaternion(s.object.quaternion);
  _right.set(1, 0, 0).applyQuaternion(s.object.quaternion);
  _up.set(0, 1, 0).applyQuaternion(s.object.quaternion);

  _oc.subVectors(origin, s.object.position);
  const da = dir.dot(_axis);
  const ocDir = _oc.dot(dir);
  const ocA = _oc.dot(_axis);
  const den = 1 - da * da;
  let tClosest;
  let u;
  if (den < 1e-8) {
    tClosest = 0;
    u = ocA;
  } else {
    tClosest = (da * ocA - ocDir) / den;
    u = ocA - da * ocDir;
    u /= den;
  }
  if (u < -halfLen) u = -halfLen;
  else if (u > halfLen) u = halfLen;
  _cap.copy(s.object.position).addScaledVector(_axis, u);

  let tSamp = tClosest;
  if (tSamp < 0) tSamp = 0;
  else if (tSamp > maxT) tSamp = maxT;
  _tmp.copy(origin).addScaledVector(dir, tSamp).sub(_cap);
  const dx = _tmp.dot(_right);
  const dy = _tmp.dot(_up);
  const d2 = dx * dx + dy * dy;
  let rEff;
  if (d2 < 1e-8) {
    rEff = rx < ry ? rx : ry;
  } else {
    const invD = 1 / Math.sqrt(d2);
    const cx = dx * invD;
    const cy = dy * invD;
    rEff = 1 / Math.sqrt((cx / rx) * (cx / rx) + (cy / ry) * (cy / ry));
  }

  _oc.subVectors(origin, _cap);
  const b = _oc.dot(dir);
  const c = _oc.lengthSq() - rEff * rEff;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let th = -b - sq;
  if (th < 0) th = -b + sq;
  if (th < 0 || th > maxT) return -1;
  return th;
}

/** Soft radial dot sprite shared by projectile glows and spark points. */
function makeGlowDot() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.5)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 1D fade across the ribbon so the quad edges read as a soft lance. */
function makeBeamRibbon() {
  const w = 64;
  const h = 4;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.5, 'rgba(255,255,255,1)');
  grad.addColorStop(0.58, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

// --- Mining HDR plasma-lance, sheath, cut-ring & spark/vapor shader patches ---
// All shaders stay additive HDR (UnrealBloomPass threshold 1.45), freeze
// cleanly under ctx.settings.reducedMotion (uTime pinned to 0, uReduced = 1),
// and keep mine-beam.material.map === ribbonTex intact for wave51h.
const MINE_BEAM_FRAG_INJECT = /* glsl */ `
{
  float across = abs(vBeamUv.x - 0.5) * 2.0;
  float hotCore = exp(-across * across * 16.0);
  float body = exp(-across * across * 4.5);
  float axial = vBeamUv.y * max(uBeamLen, 4.0);
  float w1 = 0.5 + 0.5 * sin(axial * 0.65 - uTime * 22.0);
  float w2 = 0.5 + 0.5 * sin(axial * 1.55 - uTime * 37.0 + across * 2.5);
  float shimmer = 0.5 + 0.5 * sin(axial * 3.8 - uTime * 54.0) * cos(axial * 1.9 + uTime * 19.0);
  float pulse = mix(0.76 + 0.28 * pow(max(w1, 0.0), 1.6) + 0.16 * w2 + 0.10 * shimmer, 1.0, uReduced);
  float endHot = 1.0 + 0.35 * exp(-vBeamUv.y * 8.0) + 0.45 * exp(-(1.0 - vBeamUv.y) * 9.0);
  float tipFade = smoothstep(0.0, 0.025, vBeamUv.y) * smoothstep(1.0, 0.985, vBeamUv.y);
  vec3 coreGlow = mix(diffuse, uCoreColor, 0.72) * (hotCore * (1.25 + 0.35 * pulse) * uBoost);
  outgoingLight = (outgoingLight * (0.75 + 0.45 * body) * pulse * endHot * uBoost) + coreGlow;
  diffuseColor.a *= tipFade;
}
`;

function patchMineBeamMaterial(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uBoost = uniforms.uBoost;
    shader.uniforms.uCoreColor = uniforms.uCoreColor;
    shader.uniforms.uBeamLen = uniforms.uBeamLen;
    shader.uniforms.uReduced = uniforms.uReduced;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBeamUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBeamUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uTime;\nuniform float uBoost;\nuniform vec3 uCoreColor;\nuniform float uBeamLen;\nuniform float uReduced;\nvarying vec2 vBeamUv;',
      )
      .replace('#include <opaque_fragment>', `${MINE_BEAM_FRAG_INJECT}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'rimward-mine-beam-v1';
}

const MINE_SHEATH_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MINE_SHEATH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uTime;
uniform float uIntensity;
uniform float uBeamLen;
uniform float uReduced;
varying vec2 vUv;
void main() {
  float across = abs(vUv.x - 0.5) * 2.0;
  float aura = pow(max(0.0, 1.0 - across), 2.35);
  float axial = vUv.y * max(uBeamLen, 4.0);
  float phase = axial * 0.52 - uTime * 15.0;
  float hxA = vUv.x - (0.5 + 0.24 * sin(phase));
  float hxB = vUv.x - (0.5 - 0.24 * sin(phase + 1.5707963));
  float helixA = exp(-hxA * hxA * 68.0);
  float helixB = exp(-hxB * hxB * 68.0);
  float filaments = (helixA + helixB) * (0.45 + 0.55 * (1.0 - uReduced)) * smoothstep(1.0, 0.22, across);
  float streamWave = mix(0.80 + 0.28 * sin(axial * 0.42 - uTime * 18.0), 1.0, uReduced);
  float tipFade = smoothstep(0.0, 0.06, vUv.y) * smoothstep(1.0, 0.94, vUv.y);
  vec3 col = uColor * (aura * 0.62 * streamWave) + mix(uColor, uCoreColor, 0.5) * (filaments * 0.72);
  col *= uIntensity * tipFade;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const MINE_CUT_RING_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const MINE_CUT_RING_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uCoreColor;
uniform float uBlocked;
uniform float uBoost;
uniform float uReduced;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float a = (r > 1e-4) ? atan(p.y, p.x) : 0.0;
  float edgeMask = smoothstep(1.0, 0.70, r);

  // Extracting: crackling molten plasma cut-ring, inner heat scar & radial wisps.
  float crackle = (0.052 * sin(a * 7.0 + uTime * 9.5) + 0.032 * sin(a * 13.0 - uTime * 16.0)) * (1.0 - 0.65 * uReduced);
  float ringDist = r - (0.42 + crackle);
  float moltenRing = exp(-ringDist * ringDist * 135.0);
  float heatScar = exp(-r * r * 10.5);
  float coreFlash = exp(-r * r * 36.0);
  float w1 = sin(a * 9.0 - uTime * 12.0 + r * 6.0) * 0.5 + 0.5;
  float w2 = sin(a * 15.0 + uTime * 18.0 - r * 9.0) * 0.5 + 0.5;
  float rStream = mix(sin(r * 16.0 - uTime * 22.0) * 0.5 + 0.5, 0.75, uReduced);
  float wisps = pow(max(0.0, w1 * 0.65 + w2 * 0.35), 2.1) * (0.52 + 0.48 * rStream)
    * smoothstep(0.18, 0.46, r) * smoothstep(1.0, 0.40, r);
  vec3 extractCol = uColor * (moltenRing * 1.45 + heatScar * 0.85 + wisps * 1.15)
    + mix(uColor, uCoreColor, 0.75) * (coreFlash * 1.35 + moltenRing * 0.55);
  extractCol *= uBoost * edgeMask;

  // Blocked: sharp sputtering icy-blue ricochet/deflection ring glancing off armor-hard ore.
  vec3 iceBlue = mix(uColor, vec3(0.36, 0.86, 1.0), 0.78);
  vec3 iceWhite = vec3(0.86, 0.97, 1.0);
  float seg = smoothstep(0.18, 0.64, sin(a * 6.0 + uTime * 19.0) * 0.5 + 0.5);
  float seg2 = smoothstep(0.24, 0.72, sin(a * 11.0 - uTime * 27.0) * 0.5 + 0.5);
  float dr1 = r - 0.52;
  float dr2 = r - 0.28;
  float deflRing = exp(-dr1 * dr1 * 260.0) * (0.35 + 0.85 * seg);
  float innerArc = exp(-dr2 * dr2 * 320.0) * (0.30 + 0.70 * seg2);
  float spikes = pow(max(0.0, sin(a * 12.0 - uTime * 24.0)), 6.0)
    * smoothstep(0.24, 0.52, r) * smoothstep(0.98, 0.56, r);
  float tickHash = fract(sin(floor(uTime * 28.0) * 12.9898) * 43758.5453);
  float sputter = mix(0.55 + 0.55 * step(0.22, tickHash), 0.90, uReduced);
  float glanceCore = exp(-r * r * 42.0);
  vec3 blockCol = iceBlue * (deflRing * 1.65 + innerArc * 1.10 + spikes * 1.45)
    + iceWhite * (deflRing * 0.55 + glanceCore * 1.10)
    + uColor * (glanceCore * 0.65);
  blockCol *= sputter * (uBoost * 0.95) * edgeMask;

  vec3 finalCol = mix(extractCol, blockCol, uBlocked);
  gl_FragColor = vec4(finalCol, 1.0);
  #include <colorspace_fragment>
}
`;

const MINE_SPARK_FRAG_INJECT = /* glsl */ `
{
  vec2 pOff = gl_PointCoord - vec2(0.5);
  float r2 = dot(pOff, pOff) * 4.0;
  float hotSpot = exp(-r2 * 5.2);
  float sparkMask = smoothstep(1.0, 0.06, r2);
  float lum = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  outgoingLight = (outgoingLight * (1.35 + 1.55 * hotSpot) + vec3(hotSpot * lum * 0.65)) * sparkMask;
}
`;

const MINE_DUST_FRAG_INJECT = /* glsl */ `
{
  vec2 pOff = gl_PointCoord - vec2(0.5);
  float r2 = dot(pOff, pOff) * 4.0;
  float puff = exp(-r2 * 2.4) * smoothstep(1.0, 0.12, r2);
  float backlit = smoothstep(0.15, 0.72, r2) * smoothstep(1.0, 0.45, r2);
  float lum = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
  outgoingLight = (outgoingLight * (0.62 + 0.32 * puff) + mix(outgoingLight, vec3(lum), 0.35) * (backlit * 0.42)) * smoothstep(1.0, 0.04, r2);
  diffuseColor.a *= 0.78;
}
`;

function patchMinePointsMaterial(material, kind) {
  const inject = kind === 'spark' ? MINE_SPARK_FRAG_INJECT : MINE_DUST_FRAG_INJECT;
  const key = kind === 'spark' ? 'rimward-mine-sparks-hdr-v1' : 'rimward-mine-dust-vapor-v1';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `${inject}\n#include <opaque_fragment>`,
    );
  };
  material.customProgramCacheKey = () => key;
}

/** Soft dark scorch atlas. Material tint supplies the brown; alpha is the chip. */
function makeScorchDot() {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const c = size / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.32, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Additive ring sprite: hollow centre, bright band — shield ripple only. */
function makeRippleRing() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const c = size / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.52, 'rgba(255,255,255,0)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.86, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function initCombat(ctx) {
  const { scene } = ctx;

  // --- Projectile pool: shared geometry, two shared family materials ---
  const projGeo = new THREE.SphereGeometry(PROJ_RADIUS, 8, 6);
  const projMats = {
    energy: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.energy,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
    disruptor: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.disruptor,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
    missile: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.missile,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
    psionic: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.psionic,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
    turret: withoutGlobalRandom(() => new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.turret,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    })),
  };
  // Additive glow sprites: shared family materials, one sprite child per
  // pooled bolt (built at init; visible iff the bolt is live via the parent).
  const glowTex = makeGlowDot();
  const starTex = makeStarFlareTex();
  const psiGlowTex = makePsionicGlowTex();
  const fx = createCombatFx(ctx, glowTex, starTex);
  const psiHelixGeo = makePsionicHelixGeo();
  const psiRingGeo = makePsionicRingGeo();
  const psiMats = createPsionicMaterials(fx.boltUniforms);
  for (const fam of Object.keys(projMats)) {
    patchBoltCoreMaterial(projMats[fam], fam, fx.boltUniforms);
  }
  const glowMats = {
    energy: new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(FAMILY_COLORS.energy).multiplyScalar(1.55),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
    disruptor: new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(FAMILY_COLORS.disruptor).multiplyScalar(1.65),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
    missile: new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(FAMILY_COLORS.missile).multiplyScalar(1.75),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
    psionic: new THREE.SpriteMaterial({
      map: psiGlowTex,
      color: new THREE.Color(0xfff4fb).multiplyScalar(1.55),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    }),
    turret: withoutGlobalRandom(() => new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(FAMILY_COLORS.turret).multiplyScalar(1.75),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    })),
  };
  // Visual-only streak: hit tests still use PROJ_RADIUS on mesh.position.
  const streakGeo = new THREE.CylinderGeometry(0.05, 0.2, STREAK_LEN, 6, 1, true);
  streakGeo.rotateX(-Math.PI / 2); // cylinder +Y → local −Z (bolt forward)
  const streakMats = {
    energy: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.energy,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    disruptor: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.disruptor,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    missile: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.missile,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    psionic: new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.psionic,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    turret: withoutGlobalRandom(() => new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.turret,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      side: THREE.DoubleSide,
    })),
  };
  for (const fam of Object.keys(streakMats)) {
    patchBoltStreakMaterial(streakMats[fam], fam, fx.boltUniforms);
  }
  // Phase 3 (#443): shared materials for expanded weapon families, wrapped in
  // withoutGlobalRandom so boot RNG sequence stays byte-identical.
  withoutGlobalRandom(() => {
    const extraFams = [
      ['plasma', 1.85, 0.95],
      ['kinetic', 1.55, 0.90],
      ['rail', 1.95, 0.96],
      ['flak', 1.70, 0.92],
      ['emp', 1.80, 0.94],
      ['torpedo', 1.95, 0.96],
      ['swarm', 1.75, 0.95],
      ['turret_pd', 1.65, 0.92],
      ['turret_kinetic', 1.55, 0.92],
    ];
    for (let i = 0; i < extraFams.length; i++) {
      const [fam, glowBoost, streakOp] = extraFams[i];
      const hex = FAMILY_COLORS[fam] ?? FAMILY_COLORS.energy;
      const pm = new THREE.MeshBasicMaterial({
        color: hex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      });
      pm.userData.shared = true;
      patchBoltCoreMaterial(pm, fam === 'emp' ? 'disruptor' : (fam === 'torpedo' || fam === 'swarm' || fam === 'plasma' ? 'missile' : 'energy'), fx.boltUniforms);
      projMats[fam] = pm;

      const gm = new THREE.SpriteMaterial({
        map: glowTex,
        color: new THREE.Color(hex).multiplyScalar(glowBoost),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      });
      gm.userData.shared = true;
      glowMats[fam] = gm;

      const sm = new THREE.MeshBasicMaterial({
        color: hex,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: streakOp,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      sm.userData.shared = true;
      patchBoltStreakMaterial(sm, fam === 'emp' ? 'disruptor' : 'energy', fx.boltUniforms);
      streakMats[fam] = sm;
    }
  });

  function makeBoltSlot(index) {
    const mesh = new THREE.Mesh(projGeo, projMats.energy);
    mesh.visible = false;
    const glow = new THREE.Sprite(glowMats.energy);
    glow.scale.set(GLOW_SCALE_ENERGY, GLOW_SCALE_ENERGY, 1);
    mesh.add(glow); // child: hides/shows with the bolt, zero extra bookkeeping
    const streak = new THREE.Mesh(streakGeo, streakMats.energy);
    streak.position.set(0, 0, STREAK_LEN * 0.32); // trail sits behind the core
    mesh.add(streak);
    const psiRig = withoutGlobalRandom(() => {
      const group = new THREE.Group();
      group.visible = false;
      group.userData.shared = true;
      const helix = new THREE.Mesh(psiHelixGeo, psiMats.helixMat);
      helix.userData.shared = true;
      const foreRing = new THREE.Mesh(psiRingGeo, psiMats.ringMat);
      foreRing.position.set(0, 0, -0.45);
      foreRing.scale.set(1.85, 1.85, 1.85);
      foreRing.userData.shared = true;
      const gyroRing = new THREE.Mesh(psiRingGeo, psiMats.ringMat);
      gyroRing.rotation.set(0.78, 0.35, 0);
      gyroRing.scale.set(2.35, 2.35, 2.35);
      gyroRing.userData.shared = true;
      group.add(helix, foreRing, gyroRing);
      mesh.add(group);
      return { group, helix, foreRing, gyroRing };
    });
    scene.add(mesh);
    return {
      mesh,
      glow,
      streak,
      psiRig,
      psiPhase: (index * 1.17) % (Math.PI * 2),
      active: false,
      vel: new THREE.Vector3(),
      shooterPos: new THREE.Vector3(), // for aft/fore facet at hit time
      shooter: null, // live ship that fired; testNpcHits skips this ref
      vsPlayer: false, // NPC bolt aimed at the player (legacy / hunt)
      fromPlayer: true,
      wkey: 'cannon', // WEAPONS key (applyHit family lookup)
      family: 'energy', // §6.3 identity string (events/applyHit)
      visualFamily: 'energy', // projectile/muzzle/spark visual key ('turret' distinct gold)
      mod: null, // Phase 3 frozen MODULE_CATALOG entry (no alloc)
      burstRadius: 0, // Flak proximity detonation radius
      damage: 0,
      speed: 0,
      range: 0,
      traveled: 0,
    };
  }
  const pool = [];
  for (let i = 0; i < BASE_POOL_SIZE; i++) pool.push(makeBoltSlot(i));
  withoutGlobalRandom(() => {
    for (let i = BASE_POOL_SIZE; i < POOL_SIZE; i++) {
      const slot = makeBoltSlot(i);
      slot.mesh.userData.shared = true;
      pool.push(slot);
    }
  });

  // Separate missile pools. Sharing the bolt pool would starve guns.
  // Player ordnance pool = 24 (darts, torpedoes, 4-7 swarm salvos); NPC = 6.
  function makeSeekerSlot(poolTag) {
    const mesh = new THREE.Mesh(projGeo, projMats.missile);
    mesh.visible = false;
    mesh.userData.pool = poolTag;
    const glow = new THREE.Sprite(glowMats.missile);
    glow.scale.set(GLOW_SCALE_MISSILE, GLOW_SCALE_MISSILE, 1);
    mesh.add(glow);
    const streak = new THREE.Mesh(streakGeo, streakMats.missile);
    streak.position.set(0, 0, STREAK_LEN * 0.32);
    mesh.add(streak);
    scene.add(mesh);
    return {
      mesh,
      glow,
      streak,
      active: false,
      vel: new THREE.Vector3(),
      shooterPos: new THREE.Vector3(),
      shooter: null,
      vsPlayer: false,
      fromPlayer: poolTag === 'playerMissile',
      wkey: 'missile',
      family: 'missile',
      visualFamily: 'missile',
      mod: null,
      turn: WEAPONS.missile.turn,
      chaffChecked: false,
      damage: 0,
      speed: 0,
      range: 0,
      traveled: 0,
      lock: null,
    };
  }
  const missilePool = [];
  for (let i = 0; i < MISSILE_POOL; i++) missilePool.push(makeSeekerSlot('playerMissile'));
  const npcMissilePool = [];
  for (let i = 0; i < NPC_MISSILE_POOL; i++) npcMissilePool.push(makeSeekerSlot('npcMissile'));
  const swarmPool = [];
  withoutGlobalRandom(() => {
    for (let i = 0; i < SWARM_POOL; i++) {
      const slot = makeSeekerSlot('playerSwarm');
      slot.fromPlayer = true;
      slot.mesh.userData.shared = true;
      swarmPool.push(slot);
    }
  });

  // Phase 3 (#443): Pre-allocated aft proximity mine pool (12 slots, shared geo/mat)
  // and continuous combat/tractor/utility beam pool (4 slots, mutated in place).
  const { minePool, combatBeams } = withoutGlobalRandom(() => {
    const mineGeo = new THREE.OctahedronGeometry(0.95, 0);
    mineGeo.userData.shared = true;
    const mineMat = new THREE.MeshBasicMaterial({
      color: FAMILY_COLORS.mine,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    mineMat.userData.shared = true;
    const mineGlowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(FAMILY_COLORS.mine).multiplyScalar(1.7),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    mineGlowMat.userData.shared = true;
    const _mines = [];
    for (let i = 0; i < MINE_POOL; i++) {
      const mesh = new THREE.Mesh(mineGeo, mineMat);
      mesh.visible = false;
      mesh.userData.shared = true;
      mesh.userData.pool = 'playerMine';
      const glow = new THREE.Sprite(mineGlowMat);
      glow.scale.set(5.4, 5.4, 1);
      glow.userData.shared = true;
      mesh.add(glow);
      scene.add(mesh);
      _mines.push({
        mesh,
        glow,
        active: false,
        vel: new THREE.Vector3(),
        shooterPos: new THREE.Vector3(),
        age: 0,
        ttl: MINE_TTL,
        armAt: MINE_ARM_SEC,
        proxRadius: MINE_PROX_RADIUS,
        damage: 26,
        mod: null,
        family: 'mine',
      });
    }

    const _beams = [];
    for (let i = 0; i < COMBAT_BEAM_POOL; i++) {
      const lineGeo = new THREE.BufferGeometry();
      const lineArr = new Float32Array(6);
      lineGeo.setAttribute('position', new THREE.BufferAttribute(lineArr, 3));
      lineGeo.userData.shared = true;
      const lineMat = new THREE.LineBasicMaterial({
        color: FAMILY_COLORS.beam,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      });
      lineMat.userData.shared = true;
      const line = new THREE.Line(lineGeo, lineMat);
      line.visible = false;
      line.frustumCulled = false;
      line.userData.shared = true;
      line.userData.pool = 'combatBeam';
      scene.add(line);

      const quadGeo = new THREE.BufferGeometry();
      const quadArr = new Float32Array(12);
      quadGeo.setAttribute('position', new THREE.BufferAttribute(quadArr, 3));
      quadGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
      quadGeo.setIndex([0, 2, 1, 1, 2, 3]);
      quadGeo.userData.shared = true;
      const quadMat = new THREE.MeshBasicMaterial({
        color: FAMILY_COLORS.beam,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      });
      quadMat.userData.shared = true;
      const quad = new THREE.Mesh(quadGeo, quadMat);
      quad.visible = false;
      quad.frustumCulled = false;
      quad.userData.shared = true;
      scene.add(quad);

      const hitMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: FAMILY_COLORS.beam,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      hitMat.userData.shared = true;
      const hitGlow = new THREE.Sprite(hitMat);
      hitGlow.scale.set(2.2, 2.2, 1);
      hitGlow.visible = false;
      hitGlow.userData.shared = true;
      scene.add(hitGlow);

      _beams.push({ line, lineGeo, lineArr, quad, quadGeo, quadArr, hitGlow, used: false });
    }
    return { minePool: _mines, combatBeams: _beams };
  });

  // --- Impact flash pool: per-sprite materials (opacity animated per sprite) ---
  const flashes = [];
  for (let i = 0; i < FLASH_POOL; i++) {
    const mat = new THREE.SpriteMaterial({
      map: starTex,
      color: FAMILY_COLORS.energy,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    scene.add(sprite);
    flashes.push({ sprite, t: 0, ttl: 0.2, s0: 2.2, s1: 6.4 });
  }

  // --- Muzzle flash pool (wave 54): short family-tinted pop at the nose.
  const muzzleTex = starTex;
  const muzzles = [];
  for (let i = 0; i < MUZZLE_POOL; i++) {
    const mat = new THREE.SpriteMaterial({
      map: muzzleTex,
      color: FAMILY_COLORS.energy,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    scene.add(sprite);
    muzzles.push({ sprite, t: 0, ttl: MUZZLE_TTL, snap: false, seen: false, base: 2.6, grow: 3.8 });
  }

  // --- Shield ripple pool (wave 54): expanding ring, shielded hits only.
  const rippleTex = makeRippleRing();
  const ripples = [];
  for (let i = 0; i < RIPPLE_POOL; i++) {
    const mat = new THREE.SpriteMaterial({
      map: rippleTex,
      color: FAMILY_COLORS.energy,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    scene.add(sprite);
    ripples.push({ sprite, t: 0, ttl: RIPPLE_TTL, snap: false, seen: false, host: null });
  }

  // --- Impact spark pool (wave-6): one burst per flash, each a THREE.Points
  // with preallocated position/velocity buffers and a per-burst material
  // (opacity animated per burst). Built once; reused ring-style.
  const sparks = [];
  for (let i = 0; i < FLASH_POOL; i++) {
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(SPARKS_PER_BURST * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      color: FAMILY_COLORS.energy,
      size: SPARK_SIZE * 1.25,
      map: glowTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    patchCombatSparkMaterial(mat);
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    pts.frustumCulled = false; // burst can sit anywhere; skip stale culling
    scene.add(pts);
    sparks.push({ pts, arr, vel: new Float32Array(SPARKS_PER_BURST * 3), t: 0, active: false });
  }

  // --- Hull-mark pool (wave 59): tiny dark sprites, parented to the hit
  // hull so they ride with it. Shared texture + material; slots recycle.
  // Hidden pool root holds idle slots so teardown of a live ship cannot
  // dispose them. userData.shared on root / texture / material.
  const hullMarkTex = makeScorchDot();
  hullMarkTex.userData.shared = true;
  const hullMarkMat = new THREE.SpriteMaterial({
    map: hullMarkTex,
    color: 0x1a120e,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  hullMarkMat.userData.shared = true;
  const hullMarkRoot = new THREE.Group();
  hullMarkRoot.name = 'hull-mark-pool';
  hullMarkRoot.visible = false;
  hullMarkRoot.userData.shared = true;
  scene.add(hullMarkRoot);
  const hullMarks = [];
  for (let i = 0; i < HULL_MARK_POOL; i++) {
    const sprite = new THREE.Sprite(hullMarkMat);
    sprite.visible = false;
    sprite.frustumCulled = false;
    sprite.scale.set(HULL_MARK_SIZE, HULL_MARK_SIZE, 1);
    hullMarkRoot.add(sprite);
    hullMarks.push({ sprite, live: false, stampAt: -1, host: null });
  }

  // --- Wave 51 mining beam: layered, tapered, pulsing (module header) ---
  // Inner core: the crisp 2-vertex centre line, buffer mutated in place.
  const beamCoreGeo = new THREE.BufferGeometry();
  const beamArr = new Float32Array(6);
  beamCoreGeo.setAttribute('position', new THREE.BufferAttribute(beamArr, 3));
  const beamCore = new THREE.Line(
    beamCoreGeo,
    new THREE.LineBasicMaterial({
      color: MINING_LASERS[0].coreColor,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  beamCore.name = 'mine-beam-core';
  beamCore.visible = false;
  beamCore.frustumCulled = false; // endpoints move every frame; skip stale culling
  scene.add(beamCore);

  // Outer beam: a thin tapered quad strip (4 verts / 2 indexed tris,
  // DoubleSide additive + 1D edge-fade map). Rebuilt in place each frame
  // around the camera-facing right vector — a focusing cone, not a slab.
  const ribbonTex = makeBeamRibbon();
  const beamQuadGeo = new THREE.BufferGeometry();
  const beamQuadArr = new Float32Array(12);
  beamQuadGeo.setAttribute('position', new THREE.BufferAttribute(beamQuadArr, 3));
  beamQuadGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
    0, 0, 1, 0, 0, 1, 1, 1,
  ]), 2));
  beamQuadGeo.setIndex([0, 2, 1, 1, 2, 3]);
  const beamMesh = new THREE.Mesh(
    beamQuadGeo,
    new THREE.MeshBasicMaterial({
      map: ribbonTex,
      color: MINING_LASERS[0].beamColor,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    }),
  );
  beamMesh.name = 'mine-beam';
  beamMesh.visible = false;
  beamMesh.frustumCulled = false;
  scene.add(beamMesh);

  // Contact glow: shared radial makeGlowDot map so the flare is a circle
  // from any camera angle. Tint per contact (ore sparkColor / BLOCKED_TINT);
  // scale is a tight flare, not a billboard that swallows the rock.
  const beamGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: MINING_LASERS[0].beamColor,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  beamGlow.name = 'mine-glow';
  beamGlow.scale.set(0.8, 0.8, 1);
  beamGlow.visible = false;
  beamGlow.frustumCulled = false;
  scene.add(beamGlow);

  // Upgrade mining beam with animated HDR plasma-lance shader + pooled sheath,
  // muzzle charge flare, and surface-aligned cut-ring. All new Three.js objects,
  // materials, and geometries are scoped inside withoutGlobalRandom so boot
  // RNG draw counts stay byte-identical, and tagged userData.shared = true so
  // resource-delta teardown guards never see leaks.
  const {
    beamUniforms,
    beamSheathGeo,
    beamSheathArr,
    sheathUniforms,
    beamSheath,
    muzzleFlare,
    cutRingUniforms,
    cutRing,
  } = withoutGlobalRandom(() => {
    const _beamUniforms = {
      uTime: { value: 0 },
      uBoost: { value: 1.6 },
      uCoreColor: { value: new THREE.Color(MINING_LASERS[0].coreColor) },
      uBeamLen: { value: 40 },
      uReduced: { value: 0 },
    };
    patchMineBeamMaterial(beamMesh.material, _beamUniforms);

    // Tier-scaled outer plasma sheath (separate ribbon so mine-beam's lanceThin
    // quad vertices stay untouched).
    const _sheathGeo = new THREE.BufferGeometry();
    const _sheathArr = new Float32Array(12);
    _sheathGeo.setAttribute('position', new THREE.BufferAttribute(_sheathArr, 3));
    _sheathGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
      0, 0, 1, 0, 0, 1, 1, 1,
    ]), 2));
    _sheathGeo.setIndex([0, 2, 1, 1, 2, 3]);
    _sheathGeo.userData.shared = true;
    const _sheathUniforms = {
      uColor: { value: new THREE.Color(MINING_LASERS[0].beamColor) },
      uCoreColor: { value: new THREE.Color(MINING_LASERS[0].coreColor) },
      uTime: { value: 0 },
      uIntensity: { value: 0.24 },
      uBeamLen: { value: 40 },
      uReduced: { value: 0 },
    };
    const _sheathMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_MINE_BEAM_SHEATH',
      vertexShader: MINE_SHEATH_VERT,
      fragmentShader: MINE_SHEATH_FRAG,
      uniforms: _sheathUniforms,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    _sheathMat.userData.shared = true;
    const _sheathMesh = new THREE.Mesh(_sheathGeo, _sheathMat);
    _sheathMesh.name = 'mine-beam-sheath';
    _sheathMesh.visible = false;
    _sheathMesh.frustumCulled = false;
    _sheathMesh.userData.shared = true;
    scene.add(_sheathMesh);

    // Muzzle charge flare: tight HDR additive emitter glow at player nose.
    const _muzzleMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: MINING_LASERS[0].coreColor,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    _muzzleMat.userData.shared = true;
    const _muzzleSprite = new THREE.Sprite(_muzzleMat);
    _muzzleSprite.name = 'mine-muzzle-flare';
    _muzzleSprite.scale.set(0.7, 0.7, 1);
    _muzzleSprite.visible = false;
    _muzzleSprite.frustumCulled = false;
    _muzzleSprite.userData.shared = true;
    scene.add(_muzzleSprite);

    // Surface-aligned molten cut-ring / icy-blue blocked ricochet ring.
    const _ringGeo = new THREE.PlaneGeometry(1, 1);
    _ringGeo.userData.shared = true;
    const _ringUniforms = {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(ORE_TYPES.rawOre.sparkColor) },
      uCoreColor: { value: new THREE.Color(MINING_LASERS[0].coreColor) },
      uBlocked: { value: 0 },
      uBoost: { value: 1.7 },
      uReduced: { value: 0 },
    };
    const _ringMat = new THREE.ShaderMaterial({
      name: 'RIMWARD_MINE_CUT_RING',
      vertexShader: MINE_CUT_RING_VERT,
      fragmentShader: MINE_CUT_RING_FRAG,
      uniforms: _ringUniforms,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    _ringMat.userData.shared = true;
    const _ringMesh = new THREE.Mesh(_ringGeo, _ringMat);
    _ringMesh.name = 'mine-cut-ring';
    _ringMesh.visible = false;
    _ringMesh.frustumCulled = false;
    _ringMesh.userData.shared = true;
    scene.add(_ringMesh);

    return {
      beamUniforms: _beamUniforms,
      beamSheathGeo: _sheathGeo,
      beamSheathArr: _sheathArr,
      sheathUniforms: _sheathUniforms,
      beamSheath: _sheathMesh,
      muzzleFlare: _muzzleSprite,
      cutRingUniforms: _ringUniforms,
      cutRing: _ringMesh,
    };
  });

  // Mining particle pools: single THREE.Points rings with position + color
  // attributes (per-particle fade multiplies toward black — under additive
  // blending black is gone). All buffers preallocated; a ring cursor hands
  // out slots. `drag` is the per-second velocity decay; `live` gates the
  // tick and the visible flag.
  function makeMinePoints(count, size, drag, kind) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size,
      map: glowTex,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      sizeAttenuation: true,
    });
    patchMinePointsMaterial(mat, kind);
    const pts = new THREE.Points(geo, mat);
    pts.visible = false;
    pts.frustumCulled = false; // particles can sit anywhere; skip stale culling
    scene.add(pts);
    return {
      pts,
      pos,
      col,
      vel: new Float32Array(count * 3),
      base: new Float32Array(count * 3), // pre-fade particle colour
      life: new Float32Array(count),
      ttl: new Float32Array(count),
      live: 0,
      cursor: 0,
      drag,
      kind,
    };
  }
  const mineSparks = makeMinePoints(MINE_SPARKS, 0.95, 2.8, 'spark'); // fast HDR chips
  mineSparks.pts.name = 'mine-sparks';
  const mineDust = makeMinePoints(MINE_DUST, 3.0, 0.6, 'dust'); // backlit mineral vapor
  mineDust.pts.name = 'mine-dust';
  // Emission clocks ride the contact; primed to the interval so the first
  // contact frame bursts immediately. Reset by hideMiningFx().
  let mineSparkClock = MINE_SPARK_INTERVAL;
  let mineDustClock = MINE_DUST_INTERVAL;

  /** Ring-emit `count` particles from `point` along `dir` (jittered cone). */
  function emitMineParticles(pool, point, dir, count, colorHex, speed, spread, ttl) {
    _pcol.setHex(colorHex);
    const n = pool.ttl.length;
    const isSpark = pool.kind === 'spark';
    for (let k = 0; k < count; k++) {
      const i = pool.cursor;
      pool.cursor = (pool.cursor + 1) % n;
      if (pool.life[i] <= 0) pool.live++;
      const i3 = i * 3;
      pool.pos[i3] = point.x;
      pool.pos[i3 + 1] = point.y;
      pool.pos[i3 + 2] = point.z;
      _pvel.copy(dir).multiplyScalar(speed * (0.7 + 0.6 * Math.random()));
      _pvel.x += (Math.random() * 2 - 1) * spread;
      _pvel.y += (Math.random() * 2 - 1) * spread;
      _pvel.z += (Math.random() * 2 - 1) * spread;
      pool.vel[i3] = _pvel.x;
      pool.vel[i3 + 1] = _pvel.y;
      pool.vel[i3 + 2] = _pvel.z;
      pool.base[i3] = _pcol.r;
      pool.base[i3 + 1] = _pcol.g;
      pool.base[i3 + 2] = _pcol.b;
      if (isSpark) {
        // White-hot flash at birth; cools toward ore sparkColor in tickMiningParticlePool.
        pool.col[i3] = _pcol.r + (1.0 - _pcol.r) * 0.85;
        pool.col[i3 + 1] = _pcol.g + (0.98 - _pcol.g) * 0.85;
        pool.col[i3 + 2] = _pcol.b + (0.94 - _pcol.b) * 0.80;
      } else {
        // Soft initial puff for backlit mineral vapor.
        pool.col[i3] = _pcol.r * 0.35;
        pool.col[i3 + 1] = _pcol.g * 0.35;
        pool.col[i3 + 2] = _pcol.b * 0.35;
      }
      pool.life[i] = ttl;
      pool.ttl[i] = ttl;
    }
    pool.pts.visible = true;
    pool.pts.geometry.attributes.position.needsUpdate = true;
    pool.pts.geometry.attributes.color.needsUpdate = true;
  }

  /** Integrate + fade a ring. Under `hide` (reducedMotion) particles stay
   * hidden and frozen but still expire — bursts never strand mid-air. */
  function tickMiningParticlePool(pool, dt, hide) {
    if (pool.live <= 0) {
      pool.pts.visible = false;
      return;
    }
    const isSpark = pool.kind === 'spark';
    let live = 0;
    for (let i = 0; i < pool.life.length; i++) {
      if (pool.life[i] <= 0) continue;
      pool.life[i] -= dt;
      const i3 = i * 3;
      if (pool.life[i] <= 0) {
        pool.life[i] = 0;
        pool.col[i3] = pool.col[i3 + 1] = pool.col[i3 + 2] = 0; // additive black = gone
        continue;
      }
      live++;
      if (hide) continue; // no particle motion under reducedMotion
      const dragK = Math.max(0, 1 - pool.drag * dt);
      pool.pos[i3] += pool.vel[i3] * dt;
      pool.pos[i3 + 1] += pool.vel[i3 + 1] * dt;
      pool.pos[i3 + 2] += pool.vel[i3 + 2] * dt;
      pool.vel[i3] *= dragK;
      pool.vel[i3 + 1] *= dragK;
      pool.vel[i3 + 2] *= dragK;
      const f = pool.life[i] / pool.ttl[i];
      if (isSpark) {
        const hot = f > 0.55 ? (f - 0.55) / 0.45 : 0;
        const hot2 = hot * hot;
        const fade = Math.pow(f, 1.35);
        const br = pool.base[i3];
        const bg = pool.base[i3 + 1];
        const bb = pool.base[i3 + 2];
        pool.col[i3] = (br + (1.0 - br) * hot2 * 0.85) * fade;
        pool.col[i3 + 1] = (bg + (0.98 - bg) * hot2 * 0.85) * fade;
        pool.col[i3 + 2] = (bb + (0.94 - bb) * hot2 * 0.80) * fade;
      } else {
        const age = 1 - f;
        const rise = age < 0.18 ? 0.35 + (age / 0.18) * 0.65 : 1.0;
        const env = rise * f * f;
        pool.col[i3] = pool.base[i3] * env;
        pool.col[i3 + 1] = pool.base[i3 + 1] * env;
        pool.col[i3 + 2] = pool.base[i3 + 2] * env;
      }
    }
    pool.live = live;
    pool.pts.visible = !hide && live > 0;
    pool.pts.geometry.attributes.position.needsUpdate = true;
    pool.pts.geometry.attributes.color.needsUpdate = true;
  }

  function clearMiningParticlePool(pool) {
    if (pool.live === 0 && !pool.pts.visible) return;
    pool.live = 0;
    pool.cursor = 0;
    pool.life.fill(0);
    pool.col.fill(0);
    pool.pts.visible = false;
    pool.pts.geometry.attributes.color.needsUpdate = true;
  }

  function clearMiningParticles() {
    clearMiningParticlePool(mineSparks);
    clearMiningParticlePool(mineDust);
  }

  /** Tight radial flare at the cut. Mutates the pooled sprite only. */
  function paintContactGlow(hex, reduced, width) {
    beamGlow.position.copy(_beamEnd);
    const gs = (reduced ? LANCE_GLOW : LANCE_GLOW + LANCE_GLOW_PULSE * Math.sin(ctx.elapsed * 18)) * width;
    beamGlow.scale.set(gs, gs, 1);
    beamGlow.material.color.setHex(hex);
    beamGlow.visible = true;
  }

  /** Surface-aligned molten cut-ring (extracting) or icy-blue deflection ring (blocked). */
  function paintCutRing(colorHex, coreHex, blocked, reduced, tierNorm, boost) {
    _away.copy(_dir).negate();
    _mineCutPos.copy(_beamEnd).addScaledVector(_away, 0.08);
    _mineQuat.setFromUnitVectors(_mineZAxis, _away);
    cutRing.position.copy(_mineCutPos);
    cutRing.quaternion.copy(_mineQuat);
    let rs;
    if (blocked) {
      rs = (1.45 + tierNorm * 0.30) * (reduced ? 1.0 : (0.94 + 0.16 * Math.abs(Math.sin(ctx.elapsed * 41))));
    } else {
      rs = (1.65 + tierNorm * 0.45) * (reduced ? 1.0 : (1.0 + 0.09 * Math.sin(ctx.elapsed * 22)));
    }
    cutRing.scale.set(rs, rs, 1);
    cutRingUniforms.uTime.value = reduced ? 0 : ctx.elapsed;
    cutRingUniforms.uColor.value.setHex(colorHex);
    cutRingUniforms.uCoreColor.value.setHex(coreHex);
    cutRingUniforms.uBlocked.value = blocked ? 1 : 0;
    cutRingUniforms.uBoost.value = boost;
    cutRingUniforms.uReduced.value = reduced ? 1 : 0;
    cutRing.visible = true;
  }

  /** Beam off: hide every beam-layer visual and re-prime the emission
   * clocks. Particle pools are NOT touched — live bursts finish naturally. */
  let miningAudioMode = 'off';
  let miningAudioTier = 1;

  function hideMiningFx() {
    miningAudioMode = 'off';
    beamMesh.visible = false;
    beamCore.visible = false;
    beamGlow.visible = false;
    beamSheath.visible = false;
    muzzleFlare.visible = false;
    cutRing.visible = false;
    mineSparkClock = MINE_SPARK_INTERVAL;
    mineDustClock = MINE_DUST_INTERVAL;
  }

  // Per-weapon fire cooldowns (rof), in world time.
  const nextFireAt = { cannon: 0, disruptor: 0, missile: 0, turret: 0, psionic: 0 };
  const slotNextFireAt = Object.create(null); // Phase 3 (#443): per-socket ROF clocks
  const nextTurretAt = [0, 0, 0, 0]; // per-mount player turret cooldowns (up to 4 turrets)

  function beginCombatBeamsFrame() {
    for (let i = 0; i < combatBeams.length; i++) combatBeams[i].used = false;
  }

  function hideAllCombatBeams() {
    for (let i = 0; i < combatBeams.length; i++) {
      const b = combatBeams[i];
      b.used = false;
      b.line.visible = false;
      b.quad.visible = false;
      b.hitGlow.visible = false;
    }
  }

  function flushUnusedCombatBeams() {
    for (let i = 0; i < combatBeams.length; i++) {
      const b = combatBeams[i];
      if (!b.used) {
        b.line.visible = false;
        b.quad.visible = false;
        b.hitGlow.visible = false;
      }
    }
  }

  function paintCombatBeam(origin, end, colorHex, width, showHit) {
    let slot = null;
    for (let i = 0; i < combatBeams.length; i++) {
      if (!combatBeams[i].used) {
        slot = combatBeams[i];
        break;
      }
    }
    if (!slot) return false;
    slot.used = true;
    const arr = slot.lineArr;
    arr[0] = origin.x; arr[1] = origin.y; arr[2] = origin.z;
    arr[3] = end.x; arr[4] = end.y; arr[5] = end.z;
    slot.lineGeo.attributes.position.needsUpdate = true;
    slot.line.material.color.setHex(colorHex);
    slot.line.visible = true;

    _tmp.subVectors(end, origin);
    const len2 = _tmp.lengthSq();
    if (len2 > 1e-6) _tmp.multiplyScalar(1 / Math.sqrt(len2));
    else _tmp.set(0, 0, -1);
    if (ctx.camera?.getWorldDirection) ctx.camera.getWorldDirection(_camFwd);
    else _camFwd.set(0, 0, -1);
    _beamRight.crossVectors(_tmp, _camFwd);
    if (_beamRight.lengthSq() < 1e-6) _beamRight.set(1, 0, 0);
    else _beamRight.normalize();
    const w0 = width * 0.65;
    const w1 = width;
    const qa = slot.quadArr;
    qa[0] = origin.x + _beamRight.x * w0; qa[1] = origin.y + _beamRight.y * w0; qa[2] = origin.z + _beamRight.z * w0;
    qa[3] = origin.x - _beamRight.x * w0; qa[4] = origin.y - _beamRight.y * w0; qa[5] = origin.z - _beamRight.z * w0;
    qa[6] = end.x + _beamRight.x * w1;    qa[7] = end.y + _beamRight.y * w1;    qa[8] = end.z + _beamRight.z * w1;
    qa[9] = end.x - _beamRight.x * w1;    qa[10] = end.y - _beamRight.y * w1;   qa[11] = end.z - _beamRight.z * w1;
    slot.quadGeo.attributes.position.needsUpdate = true;
    slot.quad.material.color.setHex(colorHex);
    slot.quad.visible = true;

    if (showHit) {
      slot.hitGlow.position.copy(end);
      slot.hitGlow.material.color.setHex(colorHex);
      slot.hitGlow.scale.set(width * 9, width * 9, 1);
      slot.hitGlow.visible = true;
    } else {
      slot.hitGlow.visible = false;
    }
    return true;
  }

  function clearAllMines() {
    for (let i = 0; i < minePool.length; i++) {
      minePool[i].active = false;
      minePool[i].mesh.visible = false;
      minePool[i].mod = null;
    }
  }

  // Session-only engagement memory so player turrets return fire on attackers
  // and assist on ships the player actively fires upon (never persisted).
  const TURRET_ENGAGE_TTL = 20;
  const TURRET_AIM_ENGAGE_DOT = 0.978; // ~12° manual aim cone for un-locked fire
  const engagedShips = new Map();
  const attackedBy = new Map();

  function markPlayerEngaged(ship, now, ttl = TURRET_ENGAGE_TTL) {
    if (!ship?.object || !ship.state || ship.state.destroyed) return;
    if (isUnknowable(ship.state.faction)) return;
    const prev = engagedShips.get(ship) ?? -Infinity;
    const until = now + ttl;
    if (until > prev) engagedShips.set(ship, until);
  }

  function markAttackedBy(ship, now) {
    if (!ship?.object || !ship.state || ship.state.destroyed) return;
    if (isUnknowable(ship.state.faction)) return;
    const prev = attackedBy.get(ship) ?? -Infinity;
    const until = now + TURRET_ENGAGE_TTL;
    if (until > prev) attackedBy.set(ship, until);
  }

  function markManualFireTarget(origin, dir, range, now) {
    const cur = ctx.targets.current;
    if (cur && !cur.lockKind && cur.object && cur.state && !cur.state.destroyed) {
      markPlayerEngaged(cur, now, 15);
      return;
    }
    const maxD2 = (range || U.TARGET_RANGE) * (range || U.TARGET_RANGE);
    let best = null;
    let bestDot = TURRET_AIM_ENGAGE_DOT;
    for (let i = 0; i < ctx.ships.length; i++) {
      const s = ctx.ships[i];
      if (!s?.object || !s.state || s.state.destroyed) continue;
      if (isUnknowable(s.state.faction)) continue;
      _tmp.subVectors(s.object.position, origin);
      const d2 = _tmp.lengthSq();
      if (d2 > maxD2 || d2 < 1) continue;
      _tmp.multiplyScalar(1 / Math.sqrt(d2));
      const dot = _tmp.dot(dir);
      if (dot > bestDot) {
        bestDot = dot;
        best = s;
      }
    }
    if (best) markPlayerEngaged(best, now, 15);
  }

  // ---------- helpers ----------

  function addHeat(amount) {
    const p = ctx.player;
    if (!p || !(amount > 0)) return;
    const maxHeat = Number.isFinite(p.heatMax) && p.heatMax > 0 ? p.heatMax : HEAT.max;
    const wpnHeatMult = subsystemStatus(p, 'weapons') === 'dmg' ? 1.35 : 1;
    p.heat += amount * wpnHeatMult;
    if (p.heat >= maxHeat) {
      p.heat = maxHeat;
      p.overheated = true; // lockout until overheatUnlockAt (§6.3); tickShipState cools/clears
    }
  }

  /**
   * 3-facet impact aspect using zero-allocation scratch vectors:
   *   dot < -0.5 -> 'aft' (within 60 deg of dead astern)
   *   dot >  0.5 -> 'fore' (within 60 deg of dead ahead)
   *   otherwise  -> 'flank' (port/starboard/dorsal/ventral belt)
   */
  function computeHitFacet(targetObj, attackerPos) {
    if (!targetObj?.quaternion || !targetObj.position || !attackerPos) return 'fore';
    _targetFwd.set(0, 0, -1).applyQuaternion(targetObj.quaternion);
    _tmp.subVectors(attackerPos, targetObj.position);
    const lenSq = _tmp.lengthSq();
    if (!(lenSq > 1e-8)) return 'fore';
    const dot = _targetFwd.dot(_tmp) / Math.sqrt(lenSq);
    if (dot < -0.5) return 'aft';
    if (dot > 0.5) return 'fore';
    return 'flank';
  }

  function spawnProjectile(fromPlayer, wkey, w, origin, dir, shooterPos, mod = null, slotId = '') {
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.active) continue;
      p.active = true;
      p.fromPlayer = fromPlayer;
      p.shooter = null;
      p.vsPlayer = false;
      p.wkey = wkey;
      p.mod = mod || null;
      p.burstRadius = mod && Number.isFinite(mod.burstRadius) ? mod.burstRadius : 0;
      p.mesh.userData.fromPlayer = fromPlayer;
      p.mesh.userData.wkey = wkey;
      p.mesh.userData.slotId = slotId || '';
      p.mesh.userData.family = w.family;
      p.mesh.userData.modId = mod?.id || '';
      const isTurret = wkey === 'turret' || w.family === 'turret_energy' || w.family === 'turret_pd' || w.family === 'turret_kinetic';
      const visualFam = w.family === 'turret_pd' ? 'turret_pd'
        : w.family === 'turret_kinetic' ? 'turret_kinetic'
        : isTurret ? 'turret'
        : w.family;
      p.family = w.family;
      p.visualFamily = visualFam;
      p.damage = w.damage;
      p.speed = w.speed;
      p.range = w.range;
      p.traveled = 0;
      p.vel.copy(dir).multiplyScalar(w.speed);
      p.shooterPos.copy(shooterPos);
      p.mesh.material = projMats[visualFam] ?? projMats.energy;
      p.glow.material = glowMats[visualFam] ?? glowMats.energy;
      p.streak.material = streakMats[visualFam] ?? streakMats.energy;
      const gs = isTurret ? GLOW_SCALE_ENERGY * 0.80
        : w.family === 'disruptor' || w.family === 'emp' ? GLOW_SCALE_DISRUPTOR * 1.15
        : w.family === 'plasma' ? GLOW_SCALE_DISRUPTOR * 1.25
        : w.family === 'rail' ? GLOW_SCALE_ENERGY * 1.15
        : w.family === 'kinetic' ? GLOW_SCALE_ENERGY * 0.72
        : w.family === 'flak' ? GLOW_SCALE_MISSILE * 0.95
        : w.family === 'missile' ? GLOW_SCALE_MISSILE * 1.1
        : w.family === 'psionic' ? GLOW_SCALE_PSIONIC
        : GLOW_SCALE_ENERGY;
      p.glow.scale.set(gs, gs, 1);
      if (isTurret) {
        p.mesh.scale.set(0.62, 0.62, 1.85);
        p.streak.scale.set(0.78, 0.78, 1.25);
        p.streak.visible = true;
        if (p.psiRig) p.psiRig.group.visible = false;
      } else if (w.family === 'disruptor' || w.family === 'emp') {
        p.mesh.scale.set(1.42, 1.42, 1.42);
        p.streak.scale.set(1.5, 1.5, 0.88);
        p.streak.visible = true;
        if (p.psiRig) p.psiRig.group.visible = false;
      } else if (w.family === 'plasma') {
        p.mesh.scale.set(1.65, 1.65, 2.0);
        p.streak.scale.set(1.45, 1.45, 1.15);
        p.streak.visible = true;
        if (p.psiRig) p.psiRig.group.visible = false;
      } else if (w.family === 'rail') {
        p.mesh.scale.set(0.65, 0.65, 3.8);
        p.streak.scale.set(0.95, 0.95, 2.4);
        p.streak.visible = true;
        if (p.psiRig) p.psiRig.group.visible = false;
      } else if (w.family === 'kinetic') {
        p.mesh.scale.set(0.55, 0.55, 1.75);
        p.streak.scale.set(0.70, 0.70, 1.15);
        p.streak.visible = true;
        if (p.psiRig) p.psiRig.group.visible = false;
      } else if (w.family === 'flak') {
        p.mesh.scale.set(1.15, 1.15, 1.5);
        p.streak.scale.set(1.1, 1.1, 0.95);
        p.streak.visible = true;
        if (p.psiRig) p.psiRig.group.visible = false;
      } else if (w.family === 'psionic') {
        p.mesh.scale.set(1.05, 1.05, 1.05);
        p.streak.visible = false;
        if (p.psiRig) {
          p.psiPhase = (i * 1.17) % (Math.PI * 2);
          p.psiRig.helix.rotation.z = p.psiPhase;
          p.psiRig.foreRing.scale.set(1.85, 1.85, 1.85);
          p.psiRig.gyroRing.rotation.set(0.78, 0.35, p.psiPhase);
          p.psiRig.group.visible = true;
        }
      } else {
        p.mesh.scale.set(0.85, 0.85, 2.25);
        p.streak.scale.set(1.08, 1.08, 1.35);
        p.streak.visible = true;
        if (p.psiRig) p.psiRig.group.visible = false;
      }
      p.mesh.position.copy(origin);
      orientBolt(p);
      p.mesh.visible = true;
      return p;
    }
    return null; // pool exhausted: shot dropped, no allocation
  }

  function deactivate(p) {
    p.active = false;
    p.mesh.visible = false;
    p.mod = null;
    p.burstRadius = 0;
    p.chaffChecked = false;
    if (p.psiRig) p.psiRig.group.visible = false;
    if (p.lock !== undefined) p.lock = null;
  }

  /** Align the visual streak to velocity. Hit tests ignore mesh rotation. */
  function orientBolt(p) {
    const len2 = p.vel.lengthSq();
    if (len2 < 1e-8) return;
    _tmp.copy(p.vel).multiplyScalar(1 / Math.sqrt(len2));
    p.mesh.quaternion.setFromUnitVectors(_boltAxis.set(0, 0, -1), _tmp);
  }

  /** Spark burst at a hit point: random outward velocities, no allocation. */
  function spawnSparks(pos, family) {
    if (ctx.settings?.reducedMotion) return; // animated burst — hidden under reduced motion
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      if (s.active) continue;
      s.active = true;
      s.t = 0;
      s.pts.material.color.set(FAMILY_COLORS[family] ?? FAMILY_COLORS.energy);
      s.pts.material.opacity = 1;
      for (let j = 0; j < SPARKS_PER_BURST; j++) {
        const j3 = j * 3;
        s.arr[j3] = pos.x;
        s.arr[j3 + 1] = pos.y;
        s.arr[j3 + 2] = pos.z;
        // Random direction on the sphere, written straight into the buffer.
        const a = Math.random() * Math.PI * 2;
        const b = Math.acos(2 * Math.random() - 1);
        const sp = SPARK_SPEED * (0.5 + Math.random());
        const sb = Math.sin(b);
        s.vel[j3] = sb * Math.cos(a) * sp;
        s.vel[j3 + 1] = Math.cos(b) * sp;
        s.vel[j3 + 2] = sb * Math.sin(a) * sp;
      }
      s.pts.geometry.attributes.position.needsUpdate = true;
      s.pts.visible = true;
      return;
    }
  }

  function spawnFlash(pos, family, shielded = true) {
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i];
      if (f.sprite.visible) continue;
      f.t = 0;
      const isMissile = family === 'missile';
      f.ttl = isMissile ? 0.28 : (shielded ? 0.19 : 0.24);
      f.s0 = isMissile ? 3.8 : (shielded ? 2.2 : 2.8);
      f.s1 = isMissile ? 12.5 : (shielded ? 6.2 : 8.4);
      // Distinct visual read: shielded hits flash cool weapon/shield hue;
      // unshielded hull hits blaze hot white-orange armor-breach fire!
      const hex = shielded
        ? (FAMILY_COLORS[family] ?? FAMILY_COLORS.energy)
        : (isMissile ? 0xff7b22 : (family === 'psionic' ? 0x58ffd8 : 0xffad42));
      f.sprite.material.color.setHex(hex).multiplyScalar(shielded ? 1.85 : 2.35);
      f.sprite.material.opacity = 1; // reset — the fade mutates this per-sprite material
      f.sprite.scale.set(f.s0, f.s0, 1);
      f.sprite.position.copy(pos);
      f.sprite.visible = true;
      return;
    }
  }

  /** Muzzle pop at the existing nose point. Mining never calls this.
   * First-person camera sits on the nose (FIRST_PERSON_NOSE z=−2.8); a
   * full-size sprite there fills the glass, so the pop sits a short step
   * along the shot and stays small. */
  function spawnMuzzle(pos, family) {
    const reduced = ctx.settings?.reducedMotion === true;
    const fp = ctx.flags.firstPerson === true;
    const isPsi = family === 'psionic';
    for (let i = 0; i < muzzles.length; i++) {
      const f = muzzles[i];
      if (f.sprite.visible) continue;
      f.t = 0;
      f.ttl = isPsi ? MUZZLE_TTL * 1.35 : MUZZLE_TTL;
      f.snap = reduced;
      f.seen = false;
      f.base = (fp ? 1.2 : 2.7) * (isPsi ? 0.78 : 1);
      f.grow = (fp ? 1.6 : 4.2) * (isPsi ? 0.72 : 1);
      const hex = isPsi ? 0x88ffe8 : (FAMILY_COLORS[family] ?? FAMILY_COLORS.energy);
      f.sprite.material.color.setHex(hex).multiplyScalar(1.95);
      f.sprite.material.opacity = reduced ? 0.85 : 1;
      const s = reduced ? f.base + f.grow * 0.35 : f.base;
      f.sprite.scale.set(s, s, 1);
      f.sprite.position.copy(pos);
      if (fp) f.sprite.position.addScaledVector(_dir, 2.4);
      f.sprite.visible = true;
      return;
    }
  }

  function parkRipple(slot) {
    slot.host = null;
    slot.snap = false;
    slot.sprite.visible = false;
    if (slot.sprite.parent !== scene) scene.add(slot.sprite);
  }

  function parkRipplesOnHost(host) {
    if (!host) return;
    for (let i = 0; i < ripples.length; i++) {
      if (ripples[i].host === host) parkRipple(ripples[i]);
    }
  }

  function parkAllRipples() {
    for (let i = 0; i < ripples.length; i++) parkRipple(ripples[i]);
  }

  /** Expanding shield ring. Skip when both layers are already 0. */
  function spawnRipple(pos, family, host) {
    const reduced = ctx.settings?.reducedMotion === true;
    for (let i = 0; i < ripples.length; i++) {
      const f = ripples[i];
      if (f.sprite.visible) continue;
      f.t = 0;
      f.ttl = RIPPLE_TTL;
      f.snap = reduced;
      f.seen = false;
      f.host = null;
      f.sprite.material.color.set(FAMILY_COLORS[family] ?? FAMILY_COLORS.energy);
      f.sprite.material.opacity = reduced ? 0.75 : 1;
      const s = reduced ? 5.5 : 2.2;
      f.sprite.scale.set(s, s, 1);

      const playerObj = ctx.ship?.object;
      const fpPlayer = !!(host && playerObj && host === playerObj && ctx.flags.firstPerson === true);
      let parented = false;
      if (!fpPlayer && host && pos) {
        try {
          const wx = pos.x, wy = pos.y, wz = pos.z;
          const p = host.position;
          const q = host.quaternion;
          const sc = host.scale;
          if (
            p && q && sc &&
            isFiniteVec3(wx, wy, wz) &&
            typeof worldHitToLocal === 'function'
          ) {
            _ripplePose.px = p.x; _ripplePose.py = p.y; _ripplePose.pz = p.z;
            _ripplePose.qx = q.x; _ripplePose.qy = q.y; _ripplePose.qz = q.z; _ripplePose.qw = q.w;
            _ripplePose.sx = sc.x; _ripplePose.sy = sc.y; _ripplePose.sz = sc.z;
            if (worldHitToLocal(wx, wy, wz, _ripplePose, _rippleLocal)) {
              liftLocalOffset(_rippleLocal, RIPPLE_LIFT);
              if (isFiniteVec3(_rippleLocal.x, _rippleLocal.y, _rippleLocal.z)) {
                f.sprite.position.set(_rippleLocal.x, _rippleLocal.y, _rippleLocal.z);
                host.add(f.sprite);
                f.host = host;
                parented = true;
              }
            }
          }
        } catch {
          parented = false;
          f.host = null;
        }
      }
      if (!parented) {
        try {
          if (f.sprite.parent !== scene) scene.add(f.sprite);
          if (pos) f.sprite.position.copy(pos);
        } catch { /* fail closed: never freeze sim */ }
        f.host = null;
      }
      f.sprite.visible = true;
      return;
    }
  }

  /** Ship impact: ripple if shielded, hull sparks + lasting mark otherwise. */
  function spawnHitFx(pos, family, shielded, host) {
    spawnFlash(pos, family, shielded);
    if (shielded) spawnRipple(pos, family, host);
    else {
      spawnSparks(pos, family);
      stampHullMark(pos, host);
    }
  }

  function parkHullMark(slot) {
    slot.live = false;
    slot.host = null;
    slot.sprite.visible = false;
    if (slot.sprite.parent !== hullMarkRoot) hullMarkRoot.add(slot.sprite);
  }

  function parkMarksOnHost(host) {
    if (!host) return;
    for (let i = 0; i < hullMarks.length; i++) {
      if (hullMarks[i].host === host) parkHullMark(hullMarks[i]);
    }
  }

  function parkAllHullMarks() {
    for (let i = 0; i < hullMarks.length; i++) parkHullMark(hullMarks[i]);
  }

  function stampHullMark(worldPos, host) {
    if (!host || !worldPos) return;
    const wx = worldPos.x, wy = worldPos.y, wz = worldPos.z;
    if (!isFiniteVec3(wx, wy, wz)) return;
    const p = host.position;
    const q = host.quaternion;
    const s = host.scale;
    if (!p || !q || !s) return;
    _markPose.px = p.x; _markPose.py = p.y; _markPose.pz = p.z;
    _markPose.qx = q.x; _markPose.qy = q.y; _markPose.qz = q.z; _markPose.qw = q.w;
    _markPose.sx = s.x; _markPose.sy = s.y; _markPose.sz = s.z;
    if (!worldHitToLocal(wx, wy, wz, _markPose, _markLocal)) return;
    liftLocalOffset(_markLocal, HULL_MARK_LIFT);
    if (!isFiniteVec3(_markLocal.x, _markLocal.y, _markLocal.z)) return;
    const idx = nextMarkSlot(hullMarks);
    if (idx < 0) return;
    const slot = hullMarks[idx];
    if (slot.live) parkHullMark(slot);
    slot.sprite.position.set(_markLocal.x, _markLocal.y, _markLocal.z);
    host.add(slot.sprite);
    slot.sprite.visible = true;
    slot.live = true;
    slot.host = host;
    slot.stampAt = ctx.world.time;
  }

  function reclaimFromEvents(evs) {
    if (!evs) return;
    for (let i = 0; i < evs.length; i++) {
      const e = evs[i];
      if (e.type === 'npcDestroyed' && e.ship?.object) {
        parkMarksOnHost(e.ship.object);
        parkRipplesOnHost(e.ship.object);
        fx.parkOnHost(e.ship.object);
      } else if (e.type === 'playerDestroyed') {
        parkMarksOnHost(ctx.ship?.object);
        parkRipplesOnHost(ctx.ship?.object);
        fx.parkOnHost(ctx.ship?.object);
        hideMiningFx();
        clearMiningParticles();
      } else if (e.type === 'systemLoaded') {
        parkAllHullMarks();
        parkAllRipples();
        fx.parkAll();
        hideMiningFx();
        clearMiningParticles();
      }
    }
  }

  function reclaimHullMarks() {
    for (let i = 0; i < hullMarks.length; i++) {
      const slot = hullMarks[i];
      if (!slot.live) continue;
      if (!slot.host || slot.host.parent == null) parkHullMark(slot);
    }
    for (let i = 0; i < ripples.length; i++) {
      const f = ripples[i];
      if (!f.host) continue;
      if (f.host.parent == null) parkRipple(f);
    }
    reclaimFromEvents(ctx.lastEvents);
    reclaimFromEvents(ctx.events);
    if (ctx.player?.destroyed) {
      parkMarksOnHost(ctx.ship?.object);
      parkRipplesOnHost(ctx.ship?.object);
      fx.parkOnHost(ctx.ship?.object);
      hideMiningFx();
      clearMiningParticles();
    }
  }

  /** Aim ray from an arbitrary 3D muzzle origin using reticle ray + CONVERGE_DOT frontal cone. */
  function aimDirFromOrigin(origin, w, playerObj, outDir) {
    _fwd.set(0, 0, -1).applyQuaternion(playerObj.quaternion); // nose = local -Z
    reticleAimPoint(ctx, w.range || U.WEAPON_EXCHANGE, _aim);
    outDir.subVectors(_aim, origin);
    if (outDir.lengthSq() < 1e-6) outDir.copy(_fwd);
    else outDir.normalize();
    // Slight convergence toward the target's lead point (§6.2), frontal cone only.
    // Phase 4 (#444): sensorsOut disables automated lead assist; visual aim still works.
    const t = ctx.targets.current;
    if (t && !t.lockKind && t.object && t.state && !t.state.destroyed && subsystemStatus(ctx.player, 'sensors') !== 'out') {
      _tmp.subVectors(t.object.position, origin);
      const dist = _tmp.length();
      const maxConv = effectiveTargetRange(ctx);
      if (dist > 1 && dist < maxConv) {
        _tmp.divideScalar(dist);
        if (_tmp.dot(_fwd) > CONVERGE_DOT) {
          _lead.copy(t.object.position);
          if (w.speed > 0 && w.beam !== true) {
            // Issue #487: spawnProjectile fires at world velocity dir * w.speed
            // (without inheriting ship velocity), so lead uses world-frame target
            // velocity only — never subtracting ctx.ship.velocity * tof.
            const tv = t.ai?.velocity;
            if (tv) {
              const tof = worldInterceptTime(origin, t.object.position, tv, w.speed);
              _lead.addScaledVector(tv, tof);
            }
          }
          outDir.subVectors(_lead, origin).normalize();
        }
      }
    }
  }

  /** Nose + reticle ray (same as guns). Writes _fwd/_nose/_dir. Does not snap spawn onto a lock. */
  function playerMuzzleDir(w, playerObj) {
    _fwd.set(0, 0, -1).applyQuaternion(playerObj.quaternion); // nose = local -Z
    _nose.copy(playerObj.position).addScaledVector(_fwd, NOSE_OFFSET);
    aimDirFromOrigin(_nose, w, playerObj, _dir);
  }

  function firePlayerGun(wkey, w, playerObj, now) {
    playerMuzzleDir(w, playerObj);
    const bolt = spawnProjectile(true, wkey, w, _nose, _dir, playerObj.position);
    if (bolt) {
      markManualFireTarget(_nose, _dir, w.range, now);
      spawnMuzzle(_nose, w.family);
      if (wkey === 'psionic') {
        fx.triggerPsionicCast(_nose, _dir, ctx.flags.firstPerson === true);
        ctx.emit('playerFire', { weapon: 'psionic' });
      } else ctx.emit('playerFire', { weapon: wkey });
      const heatMult = Number.isFinite(ctx.player?.heatGenMult) ? ctx.player.heatGenMult : 1;
      addHeat(w.heatPerShot * heatMult);
      if (wkey === 'psionic' && Number.isFinite(w.powerPerShot) && ctx.player) {
        const cur = Number.isFinite(ctx.player.power) ? ctx.player.power : 0;
        ctx.player.power = Math.max(0, cur - w.powerPerShot);
      }
    }
  }

  function occupySeeker(pool, fromPlayer, wkey, w, origin, dir, shooterPos, mod = null, slotId = '') {
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.active) continue;
      p.active = true;
      p.fromPlayer = fromPlayer;
      p.shooter = null;
      p.vsPlayer = false;
      p.lock = null;
      p.wkey = wkey;
      p.family = w.family;
      p.visualFamily = w.family;
      p.mod = mod || null;
      p.turn = Number.isFinite(w.turn) && w.turn > 0 ? w.turn : WEAPONS.missile.turn;
      p.chaffChecked = false;
      p.mesh.userData.fromPlayer = fromPlayer;
      p.mesh.userData.wkey = wkey;
      p.mesh.userData.slotId = slotId || '';
      p.mesh.userData.family = w.family;
      p.mesh.userData.modId = mod?.id || '';
      p.damage = w.damage;
      p.speed = w.speed;
      p.range = w.range;
      p.traveled = 0;
      p.vel.copy(dir).multiplyScalar(w.speed);
      p.shooterPos.copy(shooterPos);
      p.mesh.material = projMats[w.family] ?? projMats.missile;
      p.glow.material = glowMats[w.family] ?? glowMats.missile;
      p.streak.material = streakMats[w.family] ?? streakMats.missile;
      if (w.family === 'torpedo') {
        p.glow.scale.set(GLOW_SCALE_MISSILE * 1.65, GLOW_SCALE_MISSILE * 1.65, 1);
        p.mesh.scale.set(1.55, 1.55, 3.6);
        p.streak.scale.set(1.85, 1.85, 1.45);
      } else if (w.family === 'swarm') {
        p.glow.scale.set(GLOW_SCALE_MISSILE * 0.72, GLOW_SCALE_MISSILE * 0.72, 1);
        p.mesh.scale.set(0.62, 0.62, 1.75);
        p.streak.scale.set(0.82, 0.82, 0.95);
      } else {
        p.glow.scale.set(GLOW_SCALE_MISSILE * 1.15, GLOW_SCALE_MISSILE * 1.15, 1);
        p.mesh.scale.set(0.95, 0.95, 2.55);
        p.streak.scale.set(1.3, 1.3, 1.25);
      }
      p.mesh.position.copy(origin);
      orientBolt(p);
      p.mesh.visible = true;
      return p;
    }
    return null; // dry pool: drop the shot
  }

  function spawnMissile(wkey, w, origin, dir, shooterPos, mod = null, slotId = '') {
    const targetPool = wkey === 'swarm' ? swarmPool : missilePool;
    return occupySeeker(targetPool, true, wkey, w, origin, dir, shooterPos, mod, slotId);
  }

  function spawnAftMine(mod, origin, dir, shooterPos, slotId = '') {
    for (let i = 0; i < minePool.length; i++) {
      const m = minePool[i];
      if (m.active) continue;
      m.active = true;
      m.age = 0;
      m.ttl = MINE_TTL;
      m.armAt = MINE_ARM_SEC;
      m.proxRadius = MINE_PROX_RADIUS;
      m.damage = mod.damage || 26;
      m.mod = mod;
      m.family = 'mine';
      m.shooterPos.copy(shooterPos);
      m.vel.copy(dir).multiplyScalar(14);
      m.mesh.position.copy(origin);
      m.mesh.userData.slotId = slotId || '';
      m.mesh.userData.modId = mod.id || '';
      m.mesh.userData.family = 'mine';
      m.mesh.visible = true;
      return m;
    }
    return null;
  }

  // NPC dart: own pool, no spendMissileAmmo, not spawnNpcShot (that is a bolt).
  function spawnNpcMissile(ship, aimObj, playerState, playerObj) {
    if (!aimObj?.position || !ship?.object) return null;
    if (ship.state && subsystemStatus(ship.state, 'weapons') === 'out') return null;
    if (ship.state && Number.isFinite(ship.state.empStallUntil) && ctx.world.time < ship.state.empStallUntil) return null;
    const w = WEAPONS.missile;
    _fwd.set(0, 0, -1).applyQuaternion(ship.object.quaternion);
    _nose.copy(ship.object.position).addScaledVector(_fwd, NOSE_OFFSET);
    _dir.subVectors(aimObj.position, _nose);
    const dist = _dir.length();
    if (dist < 1) return null;
    _dir.divideScalar(dist);
    const dart = occupySeeker(npcMissilePool, false, 'missile', w, _nose, _dir, ship.object.position);
    if (!dart) return null;
    dart.shooter = ship;
    dart.vsPlayer = true;
    // Issue #496: escalated patrol intercept darts scale modestly against Heavy/Ace/Frigate hulls.
    if (ship.ai?.role === 'patrol' && ship.ai?.target === 'player') {
      const esc = patrolEscalationProfile(ctx, ship, {
        huntingPlayer: true,
        warQuarry: isKillContractQuarry(ctx, ship.record),
      });
      if (esc.damageMult > 1) {
        dart.damage = Math.round(dart.damage * Math.min(1.5, esc.damageMult));
      }
    }
    // Star-Snare T4 sensor flash or sensorsOut: pursuer launches unguided
    const blinded = !!(
      ship.state
      && (
        (Number.isFinite(ship.state.sensorFlashUntil) && ctx.world.time < ship.state.sensorFlashUntil)
        || subsystemStatus(ship.state, 'sensors') === 'out'
      )
    );
    if (!blinded) {
      _npcPlayerLock.object = playerObj;
      _npcPlayerLock.state = playerState;
      dart.lock = _npcPlayerLock;
    }
    spawnMuzzle(_nose, w.family);
    return dart;
  }

  /** Live ship lock in launcher range. Asteroid / gate / no lock → null. */
  function liveMissileLock(playerObj, range) {
    const t = ctx.targets.current;
    if (!t || t.lockKind) return null;
    if (!t.object || !t.object.parent || !t.state || t.state.destroyed) return null;
    if (playerObj.position.distanceToSquared(t.object.position) > range * range) return null;
    return t;
  }

  // spend-on-spawn-only: ammo and heat only after a missile actually leaves the pool.
  function tryPlayerMissile(wkey, now, playerObj) {
    if (now < nextFireAt.missile) return;
    const w = WEAPONS[wkey];
    if (!w) return;
    if (!Number.isInteger(ctx.world.missileAmmo) || ctx.world.missileAmmo <= 0) return;
    const lock = liveMissileLock(playerObj, w.range);
    if (!lock) return;
    playerMuzzleDir(w, playerObj);
    const dart = spawnMissile(wkey, w, _nose, _dir, playerObj.position);
    if (!dart) return; // dry pool: no ammo, no heat
    const spent = spendMissileAmmo(ctx, 1);
    if (!spent) {
      deactivate(dart);
      return;
    }
    dart.lock = lock;
    markPlayerEngaged(lock, now, 20);
    addHeat(w.heatPerShot);
    ctx.emit('playerFire', { weapon: wkey });
    nextFireAt.missile = now + 1 / w.rof;
    spawnMuzzle(_nose, w.family);
  }

  const _PLAYER_HIT_SRC = Object.freeze({ fromPlayer: true, shooter: null });

  function applyNpcHitEvents(s, dmg, events, p, hitPos, hitVel, vFam, fam, shielded) {
    const npcWho = p.fromPlayer ? playerAttacker() : attackerIdentity(p.shooter);
    ctx.emit('npcHit', {
      ship: s,
      damage: dmg,
      shielded: !!shielded,
      family: fam || vFam || 'energy',
      ...(npcWho || { attackerUnknown: true }),
    });
    let shieldBrokeLayer = null;
    for (let j = 0; j < events.length; j++) {
      const ev = events[j];
      if (ev.type === 'shieldDown') {
        emitShieldDown(ev.layer, { ship: s });
        shieldBrokeLayer = ev.layer;
      } else if (ev.type === 'engineOut') ctx.emit('engineOut', { ship: s });
      else if (ev.type === 'subsysOut') ctx.emit('subsysOut', { ship: s, part: ev.part });
      else if (ev.type === 'disabled') ctx.emit('npcDisabled', { ship: s });
      else if (ev.type === 'destroyed') ctx.emit('npcDestroyed', { ship: s });
    }
    spawnHitFx(hitPos, vFam, shielded, s.object);
    const famHex = FAMILY_COLORS[vFam] ?? FAMILY_COLORS.energy;
    const isHeavyOrd = fam === 'missile' || fam === 'torpedo' || fam === 'mine' || fam === 'flak';
    if (shielded) {
      fx.triggerShieldHit(s.object, s.state, hitPos, famHex, false);
      if (shieldBrokeLayer) fx.triggerShieldBreak(s.object, s.state, shieldBrokeLayer, false);
      if (isHeavyOrd) fx.triggerMissileDetonation(hitPos, true);
      if (fam === 'psionic') fx.triggerPsionicImpact(hitPos, true);
    } else {
      fx.triggerHullFlinch(s.object, s.state, hitPos, hitVel, dmg);
      fx.triggerHullBreach(hitPos, hitVel, s.object, fam, dmg, isHeavyOrd);
      if (fam === 'psionic') fx.triggerPsionicImpact(hitPos, false);
    }
    if (s.state.destroyed) {
      parkMarksOnHost(s.object);
      parkRipplesOnHost(s.object);
      fx.parkOnHost(s.object);
    }
  }

  /** Continuous combat beam laser (couples with Unknowables, zero travel lead). */
  function fireBeamLaserSlot(slotId, mod, resolved, playerObj, origin, now, dt) {
    const p = ctx.player;
    const pwrSec = Number.isFinite(mod.powerPerSec) ? mod.powerPerSec : 0;
    if (pwrSec > 0 && p && (p.power ?? 0) < pwrSec * dt) return;
    aimDirFromOrigin(origin, mod, playerObj, _dir);
    let bestT = mod.range || 620;
    let bestShip = null;
    for (let i = 0; i < ctx.ships.length; i++) {
      const s = ctx.ships[i];
      if (!s?.object || !s.state || s.state.destroyed) continue;
      const th = rayProxyT(origin, _dir, s, bestT);
      if (th < 0 || th > bestT) continue;
      bestT = th;
      bestShip = s;
    }
    _beamEnd.copy(origin).addScaledVector(_dir, bestT);
    const beamW = mod.size === 'L' ? 0.34 : mod.size === 'M' ? 0.25 : 0.18;
    const beamCol = mod.tier >= 4 ? 0xa8fff6 : (mod.tier === 3 ? 0x80f4ff : FAMILY_COLORS.beam);
    paintCombatBeam(origin, _beamEnd, beamCol, beamW, !!bestShip);

    const heatMult = (resolved?.heatGenMult ?? 1) * (resolved?.beamHeatMult ?? 1);
    const rof = mod.rof || 5;
    addHeat(mod.heatPerShot * rof * dt * heatMult);
    if (pwrSec > 0 && p) {
      p.powerDrainThisFrame = true;
      p.power = Math.max(0, (p.power ?? 0) - pwrSec * dt);
    }

    const nextAt = slotNextFireAt[slotId] ?? 0;
    if (now + 2 < nextAt || now >= nextAt) {
      slotNextFireAt[slotId] = now + 1 / rof;
      ctx.emit('playerFire', { weapon: 'beam', family: 'beam', modId: mod.id, slotId });
    }

    if (bestShip) {
      const dmg = mod.damage * rof * dt;
      const shielded = bestShip.state.screen > 0 || bestShip.state.shell > 0;
      const facet = computeHitFacet(bestShip.object, playerObj.position);
      const scareBefore = scareDamageTotal(bestShip.state);
      const events = applyHit(bestShip.state, {
        damage: dmg,
        family: 'beam',
        weapon: mod,
        beam: true,
        facet,
        now,
        preferSubsystem: preferredSubsystem(ctx, bestShip),
      });
      recordScareDamage(bestShip, true, scareBefore, now);
      if (bestShip.ai && scareDamageTotal(bestShip.state) < scareBefore) {
        bestShip.ai.lastAttacker = 'player';
      }
      markPlayerEngaged(bestShip, now);
      ctx.emit('npcHit', { ship: bestShip, damage: dmg, shielded: !!shielded, family: 'beam', ...playerAttacker() });
      let beamShieldBroke = null;
      for (let j = 0; j < events.length; j++) {
        const ev = events[j];
        if (ev.type === 'shieldDown') {
          emitShieldDown(ev.layer, { ship: bestShip });
          beamShieldBroke = ev.layer;
        } else if (ev.type === 'engineOut') ctx.emit('engineOut', { ship: bestShip });
        else if (ev.type === 'subsysOut') ctx.emit('subsysOut', { ship: bestShip, part: ev.part });
        else if (ev.type === 'disabled') ctx.emit('npcDisabled', { ship: bestShip });
        else if (ev.type === 'destroyed') ctx.emit('npcDestroyed', { ship: bestShip });
      }
      if (shielded && now - (bestShip._lastBeamShieldFx || -1e9) >= 0.16) {
        bestShip._lastBeamShieldFx = now;
        fx.triggerShieldHit(bestShip.object, bestShip.state, _beamEnd, beamCol, false);
      }
      if (beamShieldBroke) fx.triggerShieldBreak(bestShip.object, bestShip.state, beamShieldBroke, false);
    }
  }

  /** Active tractor beam: pulls nearby cargo pod toward ship and paints tether beam. */
  function fireTractorSlot(slotId, mod, resolved, playerObj, origin, now, dt) {
    const pods = ctx.pods;
    if (!Array.isArray(pods) || pods.length === 0) return;
    const activeBase = 90 + (mod.tier || 1) * 25;
    const reach = Math.max(mod.range || 18, U.SCOOP_RANGE * 3 * (resolved?.scoopRangeMult || 1), activeBase);
    const reach2 = reach * reach;
    const anyAngle = mod.combatGrab === true;
    _fwd.set(0, 0, -1).applyQuaternion(playerObj.quaternion);
    let bestPod = null;
    let bestD2 = reach2;
    const lock = ctx.targets?.current;
    if (lock && lock.lockKind === 'pod' && lock.pod && lock.pod.mesh) {
      const d2 = lock.pod.mesh.position.distanceToSquared(playerObj.position);
      if (d2 <= reach2 && d2 > 1e-4) bestPod = lock.pod;
    }
    if (!bestPod) {
      for (let i = 0; i < pods.length; i++) {
        const pod = pods[i];
        if (!pod?.mesh) continue;
        _pullVec.subVectors(pod.mesh.position, playerObj.position);
        const d2 = _pullVec.lengthSq();
        if (d2 > bestD2 || d2 < 1e-4) continue;
        if (!anyAngle) {
          const inv = 1 / Math.sqrt(d2);
          if (_pullVec.x * inv * _fwd.x + _pullVec.y * inv * _fwd.y + _pullVec.z * inv * _fwd.z < 0.15) continue;
        }
        bestD2 = d2;
        bestPod = pod;
      }
    }
    if (!bestPod) return;
    _pullVec.subVectors(playerObj.position, bestPod.mesh.position);
    const dist = _pullVec.length();
    if (dist > 1e-4) {
      const pullStep = Math.min(dist, (mod.pullSpeed || 18) * dt);
      bestPod.mesh.position.addScaledVector(_pullVec, pullStep / dist);
    }
    paintCombatBeam(origin, bestPod.mesh.position, FAMILY_COLORS.tractor, 0.18, true);
    const heatMult = (resolved?.heatGenMult ?? 1) * (resolved?.beamHeatMult ?? 1);
    addHeat((mod.heatPerShot || 0.5) * dt * heatMult);
    const nextAt = slotNextFireAt[slotId] ?? 0;
    if (now + 2 < nextAt || now >= nextAt) {
      slotNextFireAt[slotId] = now + 0.5;
      ctx.emit('playerFire', { weapon: 'tractor', family: 'tractor', modId: mod.id, slotId });
    }
  }

  /** Fire one fitted hardpoint slot assigned to the active fire group (Phase 3 #443). */
  function firePlayerHardpointSlot(slotEntry, fitEntry, mod, resolved, playerObj, now, dt, stateFlags) {
    const slotId = slotEntry.slotId;
    const fam = mod.family;
    getHardpointMuzzleWorld(playerObj, slotId, resolved.classKey, _sockOrigin, _sockFwd);

    if (fam === 'mining') {
      const ok = updateMining(dt, playerObj, mod, _sockOrigin, stateFlags.primaryMiningUsed);
      if (ok) {
        if (!stateFlags.primaryMiningUsed) stateFlags.beamOn = true;
        stateFlags.primaryMiningUsed = true;
      }
      return;
    }
    if (fam === 'beam') {
      fireBeamLaserSlot(slotId, mod, resolved, playerObj, _sockOrigin, now, dt);
      return;
    }
    if (fam === 'tractor') {
      fireTractorSlot(slotId, mod, resolved, playerObj, _sockOrigin, now, dt);
      return;
    }

    const rofBoost = (fam === 'kinetic' || fam === 'rail' || fam === 'flak'
      || fam === 'missile' || fam === 'torpedo' || fam === 'swarm')
      ? (resolved.kineticRofMult || 1)
      : 1;
    const effRof = (mod.rof || 1) * rofBoost;
    if (!(effRof > 0)) return;
    const prevClock = slotNextFireAt[slotId] ?? 0;
    const maxCd = Math.max(8, 1 / effRof + 3);
    if (prevClock - now > maxCd) slotNextFireAt[slotId] = 0;
    if (now < (slotNextFireAt[slotId] ?? 0)) return;
    const heatMult = resolved.heatGenMult || 1;
    const needsAmmo = mod.ammoMax > 0;
    const haveAmmo = needsAmmo ? (Number.isInteger(fitEntry?.ammo) ? fitEntry.ammo : 0) : 1;
    if (needsAmmo && haveAmmo <= 0) return; // Dry fire: zero ammo, zero heat, zero spawn

    if (fam === 'mine') {
      const mine = spawnAftMine(mod, _sockOrigin, _sockFwd, playerObj.position, slotId);
      if (!mine) return; // Pool exhausted: zero ammo, zero heat
      const spent = spendSlotAmmo(ctx, slotId, 1);
      if (!spent) {
        mine.active = false;
        mine.mesh.visible = false;
        mine.mod = null;
        return;
      }
      if (mod.breaksLock) {
        let broken = 0;
        const r2 = MINE_LOCK_BREAK_RANGE * MINE_LOCK_BREAK_RANGE;
        for (let i = 0; i < npcMissilePool.length; i++) {
          const d = npcMissilePool[i];
          if (!d.active || !d.vsPlayer || !d.lock) continue;
          if (d.mesh.position.distanceToSquared(playerObj.position) <= r2) {
            d.lock = null;
            broken++;
          }
        }
        if (broken > 0) {
          ctx.emit('commLine', { text: 'Aft decoy mine dropped — pursuer seeker lock broken.', from: 'ship' });
        }
      }
      spawnMuzzle(_sockOrigin, 'mine');
      addHeat(mod.heatPerShot * heatMult);
      ctx.emit('playerFire', { weapon: 'mine', family: 'mine', modId: mod.id, slotId });
      slotNextFireAt[slotId] = now + 1 / effRof;
      return;
    }

    if (fam === 'missile' || fam === 'torpedo' || fam === 'swarm') {
      const lock = liveMissileLock(playerObj, mod.range);
      if (!lock) return; // No lock: zero ammo, zero heat
      aimDirFromOrigin(_sockOrigin, mod, playerObj, _dir);
      const wkey = fam === 'missile' ? 'missile' : fam;
      let salvoCount = 1;
      if (fam === 'swarm') {
        const want = Math.max(1, mod.salvoCount || 4);
        _fanRight.set(1, 0, 0).applyQuaternion(playerObj.quaternion);
        _fanUp.set(0, 1, 0).applyQuaternion(playerObj.quaternion);
        let spawnedCount = 0;
        for (let s = 0; s < want; s++) {
          const ang = (s / want) * Math.PI * 2;
          const spread = 0.085;
          _fanDir.copy(_dir)
            .addScaledVector(_fanRight, Math.cos(ang) * spread)
            .addScaledVector(_fanUp, Math.sin(ang) * spread)
            .normalize();
          const dart = spawnMissile(wkey, mod, _sockOrigin, _fanDir, playerObj.position, mod, slotId);
          if (!dart) break;
          dart.lock = lock;
          spawnedCount++;
        }
        if (spawnedCount === 0) return; // Pool exhausted: zero ammo, zero heat
        const spent = spendSlotAmmo(ctx, slotId, 1);
        if (!spent) {
          // Roll back any micro-seekers spawned this frame
          for (let i = 0; i < swarmPool.length; i++) {
            const d = swarmPool[i];
            if (d.active && d.mod === mod && d.traveled === 0 && d.mesh.userData.slotId === slotId) {
              deactivate(d);
            }
          }
          return;
        }
        salvoCount = spawnedCount;
      } else {
        const ord = spawnMissile(wkey, mod, _sockOrigin, _dir, playerObj.position, mod, slotId);
        if (!ord) return; // Pool exhausted: zero ammo, zero heat
        const spent = spendSlotAmmo(ctx, slotId, 1);
        if (!spent) {
          deactivate(ord);
          return;
        }
        ord.lock = lock;
      }
      markPlayerEngaged(lock, now, 20);
      addHeat(mod.heatPerShot * heatMult);
      spawnMuzzle(_sockOrigin, fam);
      ctx.emit('playerFire', fam === 'swarm'
        ? { weapon: wkey, family: fam, modId: mod.id, slotId, salvoCount }
        : { weapon: wkey, family: fam, modId: mod.id, slotId });
      slotNextFireAt[slotId] = now + 1 / effRof;
      if (fam === 'missile') nextFireAt.missile = slotNextFireAt[slotId];
      return;
    }

    // Direct-fire guns: energy, plasma, kinetic, rail, flak, disruptor, emp
    aimDirFromOrigin(_sockOrigin, mod, playerObj, _dir);
    const wkey = fam === 'energy' ? 'cannon' : (fam === 'disruptor' ? 'disruptor' : fam);
    const bolt = spawnProjectile(true, wkey, mod, _sockOrigin, _dir, playerObj.position, mod, slotId);
    if (!bolt) return; // Pool exhausted: zero ammo, zero heat
    if (needsAmmo) {
      const spent = spendSlotAmmo(ctx, slotId, 1);
      if (!spent) {
        deactivate(bolt);
        return;
      }
    }
    markManualFireTarget(_sockOrigin, _dir, mod.range, now);
    spawnMuzzle(_sockOrigin, fam);
    addHeat(mod.heatPerShot * heatMult);
    ctx.emit('playerFire', { weapon: wkey, family: fam, modId: mod.id, slotId });
    slotNextFireAt[slotId] = now + 1 / effRof;
    if (wkey === 'cannon' || wkey === 'disruptor') nextFireAt[wkey] = slotNextFireAt[slotId];
  }

  function countLiveTurretBolts() {
    let n = 0;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.active && p.fromPlayer && p.wkey === 'turret') n++;
    }
    return n;
  }

  function countLiveNpcTurretBolts() {
    let n = 0;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (p.active && p.fromPlayer === false && p.wkey === 'turret') n++;
    }
    return n;
  }

  /** True if a ship is a valid live target for the player's auto turrets. */
  function isTurretTargetEligible(s, now) {
    if (!s?.object || !s.state || s.state.destroyed) return false;
    if (s.state.disabled || s.state.surrendered) return false;
    if (isUnknowable(s.state.faction)) return false;
    if (s.ai?.demanding) return false;
    if (s.ai?.intent) return true;
    const atkUntil = attackedBy.get(s);
    if (atkUntil !== undefined && atkUntil >= now) return true;
    const engUntil = engagedShips.get(s);
    if (engUntil !== undefined && engUntil >= now) return true;
    return false;
  }

  /**
   * Nearest qualifying target inside turret `mountIndex`'s hemisphere.
   * Prioritizes the player's currently locked ship when it is engaged/hostile
   * and within this turret's hemisphere.
   */
  function pickTurretTarget(playerObj, range, mountIndex, now) {
    const range2 = range * range;
    const cur = ctx.targets.current;
    if (cur && !cur.lockKind && isTurretTargetEligible(cur, now)) {
      const d2 = cur.object.position.distanceToSquared(playerObj.position);
      if (d2 <= range2 && d2 >= 1 && isInTurretHemisphere(playerObj, mountIndex, cur.object.position)) {
        return cur;
      }
    }
    let best = null;
    let bestD2 = Infinity;
    for (let i = 0; i < ctx.ships.length; i++) {
      const s = ctx.ships[i];
      if (!isTurretTargetEligible(s, now)) continue;
      const d2 = s.object.position.distanceToSquared(playerObj.position);
      if (d2 > range2 || d2 < 1) continue;
      if (!isInTurretHemisphere(playerObj, mountIndex, s.object.position)) continue;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = s;
      }
    }
    return best;
  }

  /** Nearest active hostile seeker inside PD turret `mountIndex`'s hemisphere. */
  function pickIncomingSeeker(playerObj, range, mountIndex) {
    const range2 = range * range;
    let best = null;
    let bestD2 = range2;
    for (let i = 0; i < npcMissilePool.length; i++) {
      const d = npcMissilePool[i];
      if (!d.active || !d.vsPlayer) continue;
      const d2 = d.mesh.position.distanceToSquared(playerObj.position);
      if (d2 > bestD2) continue;
      if (!isInTurretHemisphere(playerObj, mountIndex, d.mesh.position)) continue;
      bestD2 = d2;
      best = d;
    }
    return best;
  }

  /** Utility turret: auto-scoop pods and auto-mine hardness-compatible rocks inside hemisphere. */
  function tickUtilityTurret(m, slotId, mod, resolved, playerObj, now, dt, canFire, reduced, slewMult = 1) {
    if (!canFire) {
      updateTurretAim(playerObj, m, null, dt, reduced, slewMult);
      return;
    }
    let aimPos = null;
    // 1. Hands-free pod tractoring inside hemisphere
    const pods = ctx.pods;
    const pullR = mod.pullRange || 32;
    const pullR2 = pullR * pullR;
    let pulledPod = null;
    if (Array.isArray(pods) && pods.length > 0) {
      let bestD2 = pullR2;
      for (let i = 0; i < pods.length; i++) {
        const pod = pods[i];
        if (!pod?.mesh) continue;
        const d2 = pod.mesh.position.distanceToSquared(playerObj.position);
        if (d2 > bestD2 || d2 < 1e-4) continue;
        if (!isInTurretHemisphere(playerObj, m, pod.mesh.position)) continue;
        bestD2 = d2;
        pulledPod = pod;
      }
    }
    if (pulledPod) {
      aimPos = pulledPod.mesh.position;
      updateTurretAim(playerObj, m, aimPos, dt, reduced, slewMult);
      _dir.subVectors(aimPos, playerObj.position);
      if (_dir.lengthSq() > 1e-6) {
        _dir.normalize();
        getTurretMuzzleWorld(playerObj, m, _dir, _nose);
        _pullVec.subVectors(playerObj.position, pulledPod.mesh.position);
        const dist = _pullVec.length();
        if (dist > 1e-4) {
          const step = Math.min(dist, 34 * dt);
          pulledPod.mesh.position.addScaledVector(_pullVec, step / dist);
        }
        paintCombatBeam(_nose, pulledPod.mesh.position, FAMILY_COLORS.tractor, 0.14, true);
      }
      return;
    }

    // 2. Automated asteroid mining (S2-S4, M1-M4 with hardness > 0) inside hemisphere
    if (mod.hardness > 0 && canFire && !ctx.player?.overheated && ctx.asteroids?.list) {
      const list = ctx.asteroids.list;
      const range = mod.range || 125;
      const range2 = range * range;
      let targetRock = null;
      const locked = ctx.targets?.current;
      if (locked && list.indexOf(locked) >= 0 && locked.radius > 0 && locked.ore > 0 && (locked.hardness ?? 1) <= mod.hardness) {
        const d2 = locked.position.distanceToSquared(playerObj.position);
        if (d2 <= range2 && isInTurretHemisphere(playerObj, m, locked.position)) {
          targetRock = locked;
        }
      }
      if (!targetRock) {
        let bestD2 = range2;
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          if (!a || !(a.radius > 0) || !(a.ore > 0) || !a.position) continue;
          if ((a.hardness ?? 1) > mod.hardness) continue;
          const d2 = a.position.distanceToSquared(playerObj.position);
          if (d2 > bestD2) continue;
          if (!isInTurretHemisphere(playerObj, m, a.position)) continue;
          bestD2 = d2;
          targetRock = a;
        }
      }
      if (targetRock) {
        aimPos = targetRock.position;
        updateTurretAim(playerObj, m, aimPos, dt, reduced, slewMult);
        _dir.subVectors(aimPos, playerObj.position);
        if (_dir.lengthSq() > 1e-6) {
          _dir.normalize();
          getTurretMuzzleWorld(playerObj, m, _dir, _nose);
          paintCombatBeam(_nose, aimPos, FAMILY_COLORS.turret_util, 0.16, true);
          const pt = _minePoints[_minePointIdx];
          _minePointIdx = (_minePointIdx + 1) % _minePoints.length;
          pt.copy(aimPos);
          ctx.emit('mineHit', {
            asteroidId: targetRock.id,
            actor: 'player',
            point: pt,
            laserTier: mod.hardness,
            extractPerSec: mod.extractPerSec || 1.0,
          });
          const heatMult = (resolved?.heatGenMult ?? 1) * (resolved?.beamHeatMult ?? 1);
          addHeat((mod.heatPerShot || 1.2) * dt * heatMult);
        }
        return;
      }
    }
    updateTurretAim(playerObj, m, null, dt, reduced, slewMult);
  }

  function tryPlayerTurret(now, dt, playerObj, canFire) {
    const reduced = ctx.settings?.reducedMotion === true;
    const slewMult = subsystemStatus(ctx.player, 'weapons') === 'dmg' ? 0.8 : 1;
    const row = mountedRowForFit(ctx);
    if (row && row.fit && typeof row.fit === 'object') {
      const resolved = resolveMountedFit(ctx);
      const turrets = resolved?.turrets;
      if (!Array.isArray(turrets) || turrets.length === 0) return;
      const count = Math.min(4, turrets.length);
      const liveCap = TURRET_LIVE_CAP * count;
      const heatMult = resolved.heatGenMult || 1;

      for (let m = 0; m < count; m++) {
        const tEntry = turrets[m];
        const mod = getModule(tEntry.modId);
        if (!mod) continue;
        const fitEntry = row.fit[tEntry.slotId];

        if (mod.family === 'turret_util') {
          tickUtilityTurret(m, tEntry.slotId, mod, resolved, playerObj, now, dt, canFire, reduced, slewMult);
          continue;
        }

        // Point-Defense priority: intercept incoming enemy darts/torpedoes inside hemisphere!
        if (mod.family === 'turret_pd') {
          const incoming = canFire ? pickIncomingSeeker(playerObj, mod.range, m) : null;
          if (incoming) {
            updateTurretAim(playerObj, m, incoming.mesh.position, dt, reduced, slewMult);
            if (!ctx.player?.overheated) {
              if (now + 2 < nextTurretAt[m]) nextTurretAt[m] = 0;
              if (now >= nextTurretAt[m] && isInTurretHemisphere(playerObj, m, incoming.mesh.position)) {
                _dir.subVectors(incoming.mesh.position, playerObj.position);
                if (_dir.lengthSq() > 1e-6) {
                  _dir.normalize();
                  getTurretMuzzleWorld(playerObj, m, _dir, _nose);
                  paintCombatBeam(_nose, incoming.mesh.position, FAMILY_COLORS.turret_pd, 0.11, true);
                  spawnMuzzle(_nose, 'turret_pd');
                  kickTurretRecoil(playerObj, m, reduced);
                  addHeat(mod.heatPerShot * heatMult);
                  ctx.emit('playerFire', { weapon: 'turret_pd', family: 'turret_pd', modId: mod.id, slotId: tEntry.slotId });
                  const baseChance = mod.interceptChance ?? 0.65;
                  const satPenalty = (incoming.mod?.pdSaturation && !mod.antiSwarm) ? 0.65 : 1.0;
                  if (Math.random() < baseChance * satPenalty) {
                    spawnFlash(incoming.mesh.position, 'turret_pd', false);
                    spawnSparks(incoming.mesh.position, 'turret_pd');
                    deactivate(incoming);
                  }
                  nextTurretAt[m] = now + 1 / (mod.rof || 5);
                  nextFireAt.turret = nextTurretAt[m];
                }
              }
            }
            continue;
          }
        }

        // Combat turret targeting (turret_energy, turret_kinetic, or turret_pd close-range harass fallback)
        const tgt = canFire ? pickTurretTarget(playerObj, mod.range, m, now) : null;
        let aimPos = null;
        if (tgt) {
          _lead.copy(tgt.object.position);
          const tv = tgt.ai?.velocity;
          if (tv && mod.speed > 0) {
            const tof = worldInterceptTime(playerObj.position, tgt.object.position, tv, mod.speed);
            _lead.addScaledVector(tv, tof);
          }
          aimPos = _lead;
        }
        updateTurretAim(playerObj, m, aimPos, dt, reduced, slewMult);
        if (!canFire || !tgt || !aimPos) continue;
        if (ctx.player?.overheated) break;
        if (now + 2 < nextTurretAt[m]) nextTurretAt[m] = 0;
        if (now < nextTurretAt[m]) continue;
        if (!isInTurretHemisphere(playerObj, m, aimPos)) continue;
        if (countLiveTurretBolts() >= liveCap) continue;

        const isKinetic = mod.family === 'turret_kinetic';
        if (isKinetic && !(fitEntry?.ammo > 0)) continue; // Dry kinetic turret: zero heat, zero spawn

        _dir.subVectors(aimPos, playerObj.position);
        if (_dir.lengthSq() < 1e-6) continue;
        _dir.normalize();
        getTurretMuzzleWorld(playerObj, m, _dir, _nose);
        _dir.subVectors(aimPos, _nose);
        if (_dir.lengthSq() < 1e-6) continue;
        _dir.normalize();

        const wkey = 'turret';
        const bolt = spawnProjectile(true, wkey, mod, _nose, _dir, playerObj.position, mod, tEntry.slotId);
        if (!bolt) continue; // dry pool: no ammo, no heat
        if (isKinetic) {
          const spent = spendSlotAmmo(ctx, tEntry.slotId, 1);
          if (!spent) {
            deactivate(bolt);
            continue;
          }
        }
        spawnMuzzle(_nose, mod.family === 'turret_energy' ? 'turret' : mod.family);
        kickTurretRecoil(playerObj, m, reduced);
        addHeat(mod.heatPerShot * heatMult);
        ctx.emit('playerFire', {
          weapon: mod.family === 'turret_energy' ? 'turret' : mod.family,
          family: mod.family,
          modId: mod.id,
          slotId: tEntry.slotId,
        });
        const rof = (mod.rof || 3) * (isKinetic ? (resolved.kineticRofMult || 1) : 1);
        const interval = 1 / rof;
        nextTurretAt[m] = now + interval;
        nextFireAt.turret = nextTurretAt[m];
      }
      return;
    }

    // Legacy fallback for minimal headless fixtures without a hangar row
    if (!isTurretId(ctx.world.turret)) return;
    const count = turretCountFor(ctx.world.turret);
    if (count <= 0) return;
    const wkey = TURRET_IDS[ctx.world.turret].wkey;
    const w = WEAPONS[wkey] || WEAPONS.turret;
    const liveCap = TURRET_LIVE_CAP * count;

    for (let m = 0; m < count; m++) {
      const tgt = canFire ? pickTurretTarget(playerObj, w.range, m, now) : null;
      let aimPos = null;
      if (tgt) {
        _lead.copy(tgt.object.position);
        const tv = tgt.ai?.velocity;
        if (tv && w.speed > 0) {
          const tof = worldInterceptTime(playerObj.position, tgt.object.position, tv, w.speed);
          _lead.addScaledVector(tv, tof);
        }
        aimPos = _lead;
      }
      updateTurretAim(playerObj, m, aimPos, dt, reduced, slewMult);
      if (!canFire || !tgt || !aimPos) continue;
      if (ctx.player?.overheated) break;
      if (now + 2 < nextTurretAt[m]) nextTurretAt[m] = 0;
      if (now < nextTurretAt[m]) continue;
      if (!isInTurretHemisphere(playerObj, m, aimPos)) continue;
      if (countLiveTurretBolts() >= liveCap) continue;

      _dir.subVectors(aimPos, playerObj.position);
      if (_dir.lengthSq() < 1e-6) continue;
      _dir.normalize();
      getTurretMuzzleWorld(playerObj, m, _dir, _nose);
      _dir.subVectors(aimPos, _nose);
      if (_dir.lengthSq() < 1e-6) continue;
      _dir.normalize();

      const bolt = spawnProjectile(true, wkey, w, _nose, _dir, playerObj.position);
      if (!bolt) continue; // dry pool: no heat
      spawnMuzzle(_nose, 'turret');
      kickTurretRecoil(playerObj, m, reduced);
      addHeat(w.heatPerShot);
      ctx.emit('playerFire', { weapon: wkey });
      const interval = 1 / w.rof;
      nextTurretAt[m] = now + interval;
      nextFireAt.turret = nextTurretAt[m];
      if (count > 1 && nextTurretAt[1 - m] <= now) {
        nextTurretAt[1 - m] = now + interval * 0.5;
      }
    }
  }

  // Optional mount index for NPC turret shots, consumed immediately inside spawnNpcShot.
  let _npcTurretMount = -1;

  function spawnNpcShot(ship, weapon, aimObj) {
    const mountIndex = _npcTurretMount;
    _npcTurretMount = -1;
    if (!aimObj?.position) return;
    const wkey = WEAPONS[weapon] ? weapon : 'cannon';
    if (wkey === 'missile' || WEAPONS[wkey]?.family === 'missile') return;
    if (wkey === 'psionic' || WEAPONS[wkey]?.family === 'psionic') return;
    if (wkey === 'turret' && countLiveNpcTurretBolts() >= NPC_TURRET_LIVE_CAP) return;
    const w = WEAPONS[wkey];
    let useMount = -1;
    if (wkey === 'turret') {
      const rig = ship.object?.userData?.turretRig;
      if (rig && rig.mounts.length > 0) {
        useMount = (mountIndex >= 0 && mountIndex < rig.mounts.length)
          ? mountIndex
          : pickTurretMountForTarget(ship.object, rig.mounts.length, aimObj.position);
      }
    }
    if (useMount >= 0) {
      _dir.subVectors(aimObj.position, ship.object.position);
      const roughDist = _dir.length();
      if (roughDist < 1) return;
      _dir.divideScalar(roughDist);
      getTurretMuzzleWorld(ship.object, useMount, _dir, _nose);
    } else {
      _fwd.set(0, 0, -1).applyQuaternion(ship.object.quaternion);
      _nose.copy(ship.object.position).addScaledVector(_fwd, NOSE_OFFSET);
    }
    if (ship.state && subsystemStatus(ship.state, 'weapons') === 'out') return;
    if (ship.state && Number.isFinite(ship.state.empStallUntil) && ctx.world.time < ship.state.empStallUntil) return;
    // Issue #496: escalated patrols hunting a high-fear or Heavy/Ace/Frigate
    // player apply partial world-frame target lead and heavier patrol ordnance
    // (zero per-frame allocations; Tier 0 baseline stays untouched).
    const vsPlayerAim = aimObj === ctx.ship?.object && ship.ai?.role === 'patrol';
    const esc = vsPlayerAim
      ? patrolEscalationProfile(ctx, ship, {
        huntingPlayer: ship.ai?.target === 'player',
        warQuarry: isKillContractQuarry(ctx, ship.record),
      })
      : null;
    const leadPos = aimObj.position;
    if (esc && esc.leadFrac > 0 && ctx.ship?.velocity && w.speed > 0) {
      const tof = worldInterceptTime(_nose, leadPos, ctx.ship.velocity, w.speed) * esc.leadFrac;
      _npcLeadTarget.copy(leadPos).addScaledVector(ctx.ship.velocity, tof);
      _dir.subVectors(_npcLeadTarget, _nose);
    } else {
      _dir.subVectors(leadPos, _nose);
    }
    const dist = _dir.length();
    if (dist < 1) return;
    _dir.divideScalar(dist);
    // Aim error ±2° (§assignment); Star-Snare T4 sensor flash or degraded/offline sensors worsen aim.
    const snsStatus = ship.state ? subsystemStatus(ship.state, 'sensors') : 'ok';
    const blinded = !!(
      ship.state
      && (
        (Number.isFinite(ship.state.sensorFlashUntil) && ctx.world.time < ship.state.sensorFlashUntil)
        || snsStatus === 'out'
      )
    );
    const baseErr = esc ? AIM_ERROR * esc.aimSpreadMult : AIM_ERROR;
    const err = blinded ? AIM_ERROR * 4.5 : (snsStatus === 'dmg' ? baseErr * 2.0 : baseErr);
    _dir.x += (Math.random() * 2 - 1) * err;
    _dir.y += (Math.random() * 2 - 1) * err;
    _dir.z += (Math.random() * 2 - 1) * err;
    _dir.normalize();
    const bolt = spawnProjectile(false, wkey, w, _nose, _dir, ship.object.position);
    if (bolt) {
      if (esc && esc.damageMult > 1) {
        bolt.damage = Math.round(bolt.damage * esc.damageMult);
      }
      bolt.shooter = ship;
      spawnMuzzle(_nose, wkey === 'turret' ? 'turret' : w.family);
      if (useMount >= 0) kickTurretRecoil(ship.object, useMount, ctx.settings?.reducedMotion === true);
    }
    return bolt;
  }

  /** Ray-sphere vs asteroid list; returns true while the beam is on. */
  function updateMining(dt, playerObj, modOverride = null, muzzleOverride = null, secondaryOnly = false) {
    // Resolve fitted mining laser (S/M Mk I-IV) or fall back to legacy world ladder.
    const baseLadder = modOverride
      ? (MINING_LASERS[modOverride.miningIndex ?? 0] ?? MINING_LASERS[0])
      : miningLaserFor(ctx.world.miningLaser);
    const laserTier = modOverride ? (modOverride.hardness ?? baseLadder.tier) : baseLadder.tier;
    const laserRange = modOverride ? (modOverride.range ?? baseLadder.range) : baseLadder.range;
    const laserExtract = modOverride ? (modOverride.extractPerSec ?? baseLadder.extractPerSec) : baseLadder.extractPerSec;
    const laserDamage = modOverride ? (modOverride.damage ?? baseLadder.damage) : baseLadder.damage;
    const laserHeat = modOverride ? (modOverride.heatPerShot ?? baseLadder.heatPerShot) : baseLadder.heatPerShot;
    const laserBeamColor = baseLadder.beamColor;
    const laserCoreColor = baseLadder.coreColor;
    const laserBeamWidth = modOverride && modOverride.size === 'M' ? baseLadder.beamWidth * 1.25 : baseLadder.beamWidth;
    const heatMult = (Number.isFinite(ctx.player?.heatGenMult) ? ctx.player.heatGenMult : 1)
      * (Number.isFinite(ctx.player?.beamHeatMult) ? ctx.player.beamHeatMult : 1);

    _fwd.set(0, 0, -1).applyQuaternion(playerObj.quaternion);
    if (muzzleOverride) _nose.copy(muzzleOverride);
    else _nose.copy(playerObj.position).addScaledVector(_fwd, NOSE_OFFSET * 0.8);
    const t = ctx.targets.current;
    const rockList = ctx.asteroids && ctx.asteroids.list;
    const rockListed = !!(t && rockList && rockList.indexOf(t) >= 0);
    const amOn = !!(ctx.automine && ctx.automine.engaged === true);
    const amRockPos = !!(amOn && rockListed && t.position
      && Number.isFinite(t.position.x)
      && Number.isFinite(t.position.y)
      && Number.isFinite(t.position.z));
    if (amRockPos) {
      // Automine: nose→rock, not the mouse reticle.
      _tmp.subVectors(t.position, _nose);
      if (_tmp.lengthSq() < 1e-6) _dir.copy(_fwd);
      else _dir.copy(_tmp).normalize();
    } else {
      // Extend the chase-camera reticle ray by the camera-to-nose offset so
      // third-person parallax never cuts off rocks within full laser reach.
      const camPad = ctx.camera && ctx.camera.position
        ? Math.min(80, ctx.camera.position.distanceTo(_nose))
        : 24;
      const aimHit = reticleAimPoint(ctx, laserRange + camPad, _aim);
      _dir.subVectors(_aim, _nose);
      if (_dir.lengthSq() < 1e-6) _dir.copy(_fwd);
      else _dir.normalize();
      // If the reticle ray hit a live rock within laser range, keep the chin
      // laser converged cleanly onto that boulder despite camera parallax.
      const aimedRock = !!(aimHit && aimHit.position && !aimHit.object && !aimHit.lockKind
        && aimHit.radius > 0 && aimHit.ore > 0 && rockList && rockList.indexOf(aimHit) >= 0);
      const rockPull = !!(t && t.position && !t.object && !t.lockKind && rockListed);
      if (aimedRock) {
        _tmp.subVectors(aimHit.position, _nose);
        const d = _tmp.length();
        if (d > 1e-3 && d - aimHit.radius <= laserRange) {
          _tmp.divideScalar(d);
          if (_tmp.dot(_dir) > 0.94) _dir.copy(_tmp);
        }
      } else if (rockPull) {
        _tmp.subVectors(t.position, _nose);
        const d = _tmp.length();
        if (d > 1e-3 && _tmp.divideScalar(d).dot(_dir) > CONVERGE_DOT) _dir.copy(_tmp);
      } else if (t && !t.lockKind && t.object && t.state && !t.state.destroyed && isUnknowable(t.state.faction)) {
        _tmp.subVectors(t.object.position, _nose);
        const d = _tmp.length();
        if (d > 1e-3 && _tmp.divideScalar(d).dot(_dir) > CONVERGE_DOT) _dir.copy(_tmp);
      } else if (rockList && rockList.length > 0) {
        // Gentle magnetism to the nearest live rock sitting right inside the
        // player's aiming reticle cone (even without pressing T/V first).
        let snapRock = null;
        let snapDot = CONVERGE_DOT;
        for (let i = 0; i < rockList.length; i++) {
          const a = rockList[i];
          if (!a || !(a.radius > 0) || !(a.ore > 0)) continue;
          _tmp.subVectors(a.position, _nose);
          const d = _tmp.length();
          if (d <= 1e-3 || d - a.radius > laserRange) continue;
          const dot = _tmp.dot(_dir) / d;
          if (dot > snapDot) {
            snapDot = dot;
            snapRock = a;
          }
        }
        if (snapRock) {
          _dir.subVectors(snapRock.position, _nose).normalize();
        }
      }
    }
    // Closest hit along the beam among rocks and Unknowable fields.
    const list = ctx.asteroids?.list;
    let bestT = laserRange;
    let bestEntry = null;
    let bestShip = null;
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!(a.radius > 0)) continue; // issue #149: removed slot, no beam hit
        if (!(a.ore > 0)) continue; // issue #458: depleted collapsing slot, no beam hit
        _oc.subVectors(_nose, a.position);
        const b = _oc.dot(_dir);
        const c = _oc.lengthSq() - a.radius * a.radius;
        const disc = b * b - c;
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        let th = -b - sq;
        if (th < 0) th = -b + sq; // origin inside the sphere
        if (th < 0 || th > bestT) continue;
        bestT = th;
        bestEntry = a;
        bestShip = null;
      }
    }
    for (let i = 0; i < ctx.ships.length; i++) {
      const s = ctx.ships[i];
      if (!s?.object || !s.state || s.state.destroyed) continue;
      if (!isUnknowable(s.state.faction)) continue;
      const th = rayProxyT(_nose, _dir, s, bestT);
      if (th < 0 || th > bestT) continue;
      bestT = th;
      bestShip = s;
      bestEntry = null;
    }
    _beamEnd.copy(_nose).addScaledVector(_dir, bestT); // contact point / reach cap

    const reduced = ctx.settings?.reducedMotion === true;
    const tierNorm = Math.min(1, Math.max(0, (laserTier - 1) / 3));
    const beamBoost = 1.60 + tierNorm * 0.80;

    if (secondaryOnly) {
      paintCombatBeam(_nose, _beamEnd, laserBeamColor, laserBeamWidth * 0.65, !!(bestShip || bestEntry));
    } else {
      // Per-frame head re-application: a mid-flight outfitter purchase (or a
      // save restore) retints/reshapes the live beam immediately. setHex on the
      // existing material colours — never a new THREE.Color per frame.
      beamMesh.material.color.setHex(laserBeamColor);
      beamCore.material.color.setHex(laserCoreColor);

      // Core line endpoints (the original 2-vertex buffer, mutated in place).
      beamArr[0] = _nose.x;
      beamArr[1] = _nose.y;
      beamArr[2] = _nose.z;
      beamArr[3] = _beamEnd.x;
      beamArr[4] = _beamEnd.y;
      beamArr[5] = _beamEnd.z;
      beamCoreGeo.attributes.position.needsUpdate = true;

      // Tapered ribbon: right = normalise(cross(beamDir, cameraForward)).
      ctx.camera.getWorldDirection(_camFwd);
      _beamRight.crossVectors(_dir, _camFwd);
      if (_beamRight.lengthSq() < 1e-6) _beamRight.set(1, 0, 0).applyQuaternion(ctx.camera.quaternion);
      else _beamRight.normalize();
      const w0 = laserBeamWidth * LANCE_W0;
      const w1 = laserBeamWidth * LANCE_W1;
      beamQuadArr[0] = _nose.x + _beamRight.x * w0;
      beamQuadArr[1] = _nose.y + _beamRight.y * w0;
      beamQuadArr[2] = _nose.z + _beamRight.z * w0;
      beamQuadArr[3] = _nose.x - _beamRight.x * w0;
      beamQuadArr[4] = _nose.y - _beamRight.y * w0;
      beamQuadArr[5] = _nose.z - _beamRight.z * w0;
      beamQuadArr[6] = _beamEnd.x + _beamRight.x * w1;
      beamQuadArr[7] = _beamEnd.y + _beamRight.y * w1;
      beamQuadArr[8] = _beamEnd.z + _beamRight.z * w1;
      beamQuadArr[9] = _beamEnd.x - _beamRight.x * w1;
      beamQuadArr[10] = _beamEnd.y - _beamRight.y * w1;
      beamQuadArr[11] = _beamEnd.z - _beamRight.z * w1;
      beamQuadGeo.attributes.position.needsUpdate = true;

      const fxTime = reduced ? 0 : ctx.elapsed;
      if (reduced) {
        beamMesh.material.opacity = 0.68;
        beamCore.material.opacity = 0.95;
      } else {
        beamMesh.material.opacity = 0.62 + 0.16 * Math.sin(ctx.elapsed * 26);
        beamCore.material.opacity = 0.92 + 0.08 * Math.sin(ctx.elapsed * 31);
      }
      beamUniforms.uTime.value = fxTime;
      beamUniforms.uBoost.value = beamBoost;
      beamUniforms.uCoreColor.value.setHex(laserCoreColor);
      beamUniforms.uBeamLen.value = bestT;
      beamUniforms.uReduced.value = reduced ? 1 : 0;
      beamMesh.visible = true;
      beamCore.visible = true;

      const sw0 = w0 * (2.15 + tierNorm * 0.90);
      const sw1 = w1 * (2.25 + tierNorm * 1.20);
      beamSheathArr[0] = _nose.x + _beamRight.x * sw0;
      beamSheathArr[1] = _nose.y + _beamRight.y * sw0;
      beamSheathArr[2] = _nose.z + _beamRight.z * sw0;
      beamSheathArr[3] = _nose.x - _beamRight.x * sw0;
      beamSheathArr[4] = _nose.y - _beamRight.y * sw0;
      beamSheathArr[5] = _nose.z - _beamRight.z * sw0;
      beamSheathArr[6] = _beamEnd.x + _beamRight.x * sw1;
      beamSheathArr[7] = _beamEnd.y + _beamRight.y * sw1;
      beamSheathArr[8] = _beamEnd.z + _beamRight.z * sw1;
      beamSheathArr[9] = _beamEnd.x - _beamRight.x * sw1;
      beamSheathArr[10] = _beamEnd.y - _beamRight.y * sw1;
      beamSheathArr[11] = _beamEnd.z - _beamRight.z * sw1;
      beamSheathGeo.attributes.position.needsUpdate = true;
      sheathUniforms.uColor.value.setHex(laserBeamColor);
      sheathUniforms.uCoreColor.value.setHex(laserCoreColor);
      sheathUniforms.uTime.value = fxTime;
      sheathUniforms.uIntensity.value = (0.24 + tierNorm * 0.62) * (reduced ? 1.0 : (0.92 + 0.12 * Math.sin(ctx.elapsed * 21)));
      sheathUniforms.uBeamLen.value = bestT;
      sheathUniforms.uReduced.value = reduced ? 1 : 0;
      beamSheath.visible = true;

      muzzleFlare.position.copy(_nose);
      const ms = laserBeamWidth * 3.1 * (reduced ? 1.0 : (1.0 + 0.14 * Math.sin(ctx.elapsed * 29)));
      muzzleFlare.scale.set(ms, ms, 1);
      muzzleFlare.material.color.setHex(laserCoreColor).multiplyScalar(1.55 + tierNorm * 0.25);
      muzzleFlare.material.opacity = reduced ? 0.85 : (0.78 + 0.16 * Math.sin(ctx.elapsed * 23 + 1.1));
      muzzleFlare.visible = true;
    }

    if (bestShip) {
      const now = ctx.world.time;
      const dmg = laserDamage * dt * (WEAPONS.mining.rof || 4);
      const bestShielded = bestShip.state.screen > 0 || bestShip.state.shell > 0;
      const facet = computeHitFacet(bestShip.object, playerObj.position);
      const scareBefore = scareDamageTotal(bestShip.state);
      const events = applyHit(bestShip.state, {
        damage: dmg,
        family: 'mining',
        weapon: modOverride,
        beam: true,
        facet,
        now,
        preferSubsystem: preferredSubsystem(ctx, bestShip),
      });
      recordScareDamage(bestShip, true, scareBefore, now);
      if (bestShip.ai && scareDamageTotal(bestShip.state) < scareBefore) {
        bestShip.ai.lastAttacker = 'player';
      }
      markPlayerEngaged(bestShip, now);
      ctx.emit('npcHit', { ship: bestShip, damage: dmg, shielded: !!bestShielded, family: 'mining', ...playerAttacker() });
      miningAudioTier = laserTier;
      miningAudioMode = 'cutting';
      let beamShieldBroke = null;
      for (const ev of events) {
        if (ev.type === 'shieldDown') {
          emitShieldDown(ev.layer, { ship: bestShip });
          beamShieldBroke = ev.layer;
        } else if (ev.type === 'engineOut') ctx.emit('engineOut', { ship: bestShip });
        else if (ev.type === 'subsysOut') ctx.emit('subsysOut', { ship: bestShip, part: ev.part });
        else if (ev.type === 'disabled') ctx.emit('npcDisabled', { ship: bestShip });
        else if (ev.type === 'destroyed') ctx.emit('npcDestroyed', { ship: bestShip });
      }
      if (bestShielded && now - (bestShip._lastBeamShieldFx || -1e9) >= 0.18) {
        bestShip._lastBeamShieldFx = now;
        fx.triggerShieldHit(bestShip.object, bestShip.state, _beamEnd, laserBeamColor, false);
      }
      if (beamShieldBroke) fx.triggerShieldBreak(bestShip.object, bestShip.state, beamShieldBroke, false);
      if (!secondaryOnly) {
        paintContactGlow(laserCoreColor, reduced, laserBeamWidth);
        paintCutRing(laserCoreColor, laserCoreColor, false, reduced, tierNorm, beamBoost);
      }
      addHeat(laserHeat * WEAPONS.mining.rof * dt * heatMult);
    } else if (bestEntry) {
      const oreKey = bestEntry.oreKey ?? 'rawOre';
      const hardness = bestEntry.hardness ?? 1;
      const oreDef = ORE_TYPES[oreKey];
      const blocked = hardness > laserTier; // wave-51 hardness gate
      miningAudioTier = laserTier;
      if (!secondaryOnly || miningAudioMode === 'off') {
        miningAudioMode = blocked ? 'blocked' : 'cutting';
      }
      if (!secondaryOnly) {
        paintContactGlow(blocked ? BLOCKED_TINT : oreDef.sparkColor, reduced, laserBeamWidth);
        paintCutRing(blocked ? BLOCKED_TINT : oreDef.sparkColor, laserCoreColor, blocked, reduced, tierNorm, beamBoost);
      }
      addHeat(laserHeat * WEAPONS.mining.rof * dt * heatMult);

      if (blocked) {
        const now = ctx.world.time;
        if (bestEntry.id !== _lastBlockedId || now - _lastBlockedAt >= 1) {
          _lastBlockedId = bestEntry.id;
          _lastBlockedAt = now;
          let needs = MINING_LASERS[MINING_LASERS.length - 1];
          for (let i = 0; i < MINING_LASERS.length; i++) {
            if (MINING_LASERS[i].tier >= hardness) { needs = MINING_LASERS[i]; break; }
          }
          ctx.emit('mineBlocked', { asteroidId: bestEntry.id, oreKey, hardness, needs, line: oreDef.blockedLine });
        }
        if (!reduced && !secondaryOnly) {
          mineSparkClock += dt;
          if (mineSparkClock >= MINE_SPARK_INTERVAL) {
            mineSparkClock -= MINE_SPARK_INTERVAL;
            _away.copy(_dir).negate();
            emitMineParticles(mineSparks, _beamEnd, _away, 4 + ((Math.random() * 3) | 0), BLOCKED_TINT, 30, 4, MINE_SPARK_TTL * 0.6);
          }
        }
        if (!secondaryOnly) mineDustClock = MINE_DUST_INTERVAL;
      } else {
        const pt = _minePoints[_minePointIdx];
        _minePointIdx = (_minePointIdx + 1) % _minePoints.length;
        pt.copy(_beamEnd);
        ctx.emit('mineHit', { asteroidId: bestEntry.id, actor: 'player', point: pt, laserTier, extractPerSec: laserExtract });
        if (!reduced && !secondaryOnly) {
          mineSparkClock += dt;
          if (mineSparkClock >= MINE_SPARK_INTERVAL) {
            mineSparkClock -= MINE_SPARK_INTERVAL;
            _away.copy(_dir).negate();
            emitMineParticles(mineSparks, _beamEnd, _away, 5 + ((Math.random() * 3) | 0), oreDef.sparkColor, 14, 7, MINE_SPARK_TTL);
          }
          mineDustClock += dt;
          if (mineDustClock >= MINE_DUST_INTERVAL) {
            mineDustClock -= MINE_DUST_INTERVAL;
            _dustDir.copy(_beamRight).multiplyScalar(Math.random() < 0.5 ? -1 : 1);
            emitMineParticles(mineDust, _beamEnd, _dustDir, 2 + ((Math.random() * 2) | 0), oreDef.dustColor, 2.5, 1.6, MINE_DUST_TTL);
          }
        }
      }
    } else if (!secondaryOnly) {
      miningAudioTier = laserTier;
      if (miningAudioMode === 'off') miningAudioMode = 'beam';
      beamGlow.visible = false;
      cutRing.visible = false;
      mineSparkClock = MINE_SPARK_INTERVAL;
      mineDustClock = MINE_DUST_INTERVAL;
    } else {
      miningAudioTier = laserTier;
      if (miningAudioMode === 'off') miningAudioMode = 'beam';
    }
    return true;
  }

  /** Swept hit: closest point on this frame's travel segment to center ≤ radius? */
  function sweptHit(p, center, radius) {
    _seg.subVectors(p.mesh.position, _prev);
    const len2 = _seg.lengthSq();
    _f.subVectors(_prev, center);
    const t = len2 > 0 ? Math.max(0, Math.min(1, -_f.dot(_seg) / len2)) : 0;
    _closest.copy(_prev).addScaledVector(_seg, t);
    if (_closest.distanceToSquared(center) > radius * radius) return false;
    p.mesh.position.copy(_closest); // snap to true impact point
    return true;
  }

  function testNpcHits(p, now) {
    for (let i = 0; i < ctx.ships.length; i++) {
      const s = ctx.ships[i];
      if (!s?.object || !s.state || s.state.destroyed) continue;
      if (p.shooter && s === p.shooter) continue; // shooter does not hit itself
      // Projectile passes through an Unknowable field. Do not consume the bolt.
      if (isUnknowable(s.state.faction)) continue;

      // Cache per live ship: elliptical proxy (rx, ry, halfLen) × object scale.
      // rx = half-beam (local X), ry = half-height (local Y). Both scale uniformly.
      //
      // Source: s.object.userData.proxy, set by buildShipMesh from deriveProxy().
      // This is read from the MESH rather than from scaleFor(state.classKey).proxy,
      // which fixes a genuine bug: a disguised Q-ship is built with its COVER class
      // and COVER faction (see spawnLiveShip), so the mesh's actual geometry — and
      // the proxy derived from it — belong to the cover hull, not to state.classKey.
      // scaleFor(state.classKey) would have used the hidden cutter proxy while the
      // ship was visually a freighter; reading userData gets this right automatically.
      //
      // Proxy cache is invalidated by revealQship (npc.js) on every mesh swap: it
      // resets _proxyRx to undefined so this branch re-reads on the next hit test.
      //
      // Fallback to SHIP_SCALE[classKey].proxy when userData.proxy is absent or
      // null: degenerate hulls return null from deriveProxy; hull-less meshes
      // omit the field. Unknowable fields never reach this cache (skipped above).
      ensureShipProxy(s);
      const rx = s._proxyRx;
      const ry = s._proxyRy;
      const halfLen = s._proxyHalf;

      // Resolve elliptical capsule to closest axis point, then derive an
      // effective isotropic radius in the offset's local-XY direction for sweptHit.
      // Ship's local Z is the capsule axis (stern-ward, symmetric).
      //
      // Per-frame axis cache: NPC movement completes before this loop, so all three
      // applyQuaternion calls yield identical results for every projectile against the
      // same ship in the same frame. Cache the 9 axis-component floats on the live
      // ship object keyed by now (= ctx.world.time, fixed for the whole update call).
      // No per-frame allocation: components are plain numbers written onto an existing
      // object; the module-scope scratch vectors _axis/_right/_up are reused as before.
      // The cache cannot go stale within a frame because now is monotonically increasing
      // across frames and is never mutated during the projectile loop.
      if (s._axisFt !== now) {
        _axis.set(0, 0, 1).applyQuaternion(s.object.quaternion);
        _right.set(1, 0, 0).applyQuaternion(s.object.quaternion);
        _up.set(0, 1, 0).applyQuaternion(s.object.quaternion);
        s._axisAx = _axis.x; s._axisAy = _axis.y; s._axisAz = _axis.z;
        s._axisRx = _right.x; s._axisRy = _right.y; s._axisRz = _right.z;
        s._axisUx = _up.x;   s._axisUy = _up.y;   s._axisUz = _up.z;
        s._axisFt = now;
      } else {
        _axis.set(s._axisAx, s._axisAy, s._axisAz);
        _right.set(s._axisRx, s._axisRy, s._axisRz);
        _up.set(s._axisUx, s._axisUy, s._axisUz);
      }
      // Exact closest point between bolt segment [_prev, p.mesh.position] and
      // ship capsule axis [pos - halfLen*axis, pos + halfLen*axis] (#487).
      // Projecting only the segment midpoint fails on angled hulls at high bolt
      // speeds (1800 u/s = 30 u/frame at 60 Hz) where the midpoint lies 12+ u
      // ahead of impact and slides _cap off-axis beyond rr.
      const segDx = p.mesh.position.x - _prev.x;
      const segDy = p.mesh.position.y - _prev.y;
      const segDz = p.mesh.position.z - _prev.z;
      const wx = _prev.x - s.object.position.x;
      const wy = _prev.y - s.object.position.y;
      const wz = _prev.z - s.object.position.z;
      const dd = segDx * segDx + segDy * segDy + segDz * segDz;
      const da = segDx * _axis.x + segDy * _axis.y + segDz * _axis.z;
      const dw = segDx * wx + segDy * wy + segDz * wz;
      const aw = _axis.x * wx + _axis.y * wy + _axis.z * wz;
      let segU = 0;
      if (dd > 1e-8) {
        const denom = dd - da * da;
        if (denom > 1e-8) {
          segU = (da * aw - dw) / denom;
          if (segU < 0) segU = 0;
          else if (segU > 1) segU = 1;
        } else {
          segU = 0.5;
        }
        _proj = aw + segU * da;
        if (_proj < -halfLen || _proj > halfLen) {
          _proj = _proj < -halfLen ? -halfLen : halfLen;
          segU = (_proj * da - dw) / dd;
          if (segU < 0) segU = 0;
          else if (segU > 1) segU = 1;
          _proj = aw + segU * da;
          if (_proj < -halfLen) _proj = -halfLen;
          else if (_proj > halfLen) _proj = halfLen;
        }
      } else {
        _proj = Math.max(-halfLen, Math.min(halfLen, aw));
      }
      _mid.set(_prev.x + segDx * segU, _prev.y + segDy * segU, _prev.z + segDz * segU);
      _cap.copy(s.object.position).addScaledVector(_axis, _proj); // closest point on axis
      _tmp.subVectors(_mid, _cap); // closest-approach offset from capsule axis to bolt segment
      const dx = _tmp.dot(_right); // local-X component of offset
      const dy = _tmp.dot(_up);   // local-Y component of offset

      // Effective ellipse radius along the offset direction in the local XY plane.
      // Exact for an ellipse: rEff = 1 / sqrt((cx/rx)^2 + (cy/ry)^2) where (cx,cy)
      // is the normalised direction. Guard the degenerate case (offset on the axis,
      // dx≈dy≈0) by falling back to the minor semi-axis.
      const d2 = dx * dx + dy * dy;
      let rEff;
      if (d2 < 1e-8) {
        rEff = Math.min(rx, ry); // on-axis: use minor radius
      } else {
        const invD = 1 / Math.sqrt(d2);
        const cx = dx * invD, cy = dy * invD;   // normalised local-XY direction
        rEff = 1 / Math.sqrt((cx / rx) * (cx / rx) + (cy / ry) * (cy / ry));
      }

      const rr = rEff * DEFENSE.playerHitPadding + PROJ_RADIUS; // padded vs NPCs (§6.1)
      if (!sweptHit(p, _cap, rr)) continue;

      // 3-facet impact geometry: 'fore' / 'aft' / 'flank'.
      const facet = computeHitFacet(s.object, p.shooterPos);

      const shielded = s.state.screen > 0 || s.state.shell > 0;
      const scareBefore = scareDamageTotal(s.state);
      const events = applyHit(s.state, {
        damage: p.damage,
        family: p.mod ? p.mod.family : p.wkey,
        weapon: p.mod,
        facet,
        now,
        preferSubsystem: p.fromPlayer ? preferredSubsystem(ctx, s) : null,
      });
      recordScareDamage(s, p.fromPlayer, scareBefore, now);
      if (s.ai && scareDamageTotal(s.state) < scareBefore) {
        s.ai.lastAttacker = p.fromPlayer ? 'player' : (p.shooter || 'npc');
      }
      if (p.fromPlayer && p.wkey !== 'turret' && p.family !== 'turret_energy' && p.family !== 'turret_kinetic' && p.family !== 'turret_pd') {
        markPlayerEngaged(s, now);
      }
      const vFam = p.visualFamily || p.family;
      applyNpcHitEvents(s, p.damage, events, p, p.mesh.position, p.vel, vFam, p.family, shielded);
      return true;
    }
    return false;
  }

  /** Proximity airburst for player Flak shells against incoming darts & nimble ships. */
  function testFlakProximity(p, now) {
    const r = p.burstRadius;
    if (!(r > 0)) return false;
    const r2 = r * r;
    // 1. Intercept incoming enemy seekers inside flak airburst envelope
    let clearedDart = false;
    for (let i = 0; i < npcMissilePool.length; i++) {
      const d = npcMissilePool[i];
      if (!d.active || !d.vsPlayer) continue;
      if (p.mesh.position.distanceToSquared(d.mesh.position) <= r2) {
        spawnFlash(d.mesh.position, 'flak', false);
        spawnSparks(d.mesh.position, 'flak');
        deactivate(d);
        clearedDart = true;
      }
    }
    if (clearedDart) {
      spawnFlash(p.mesh.position, 'flak', false);
      spawnSparks(p.mesh.position, 'flak');
      return true;
    }
    // 2. Proximity airburst against live non-Unknowable ships
    let triggered = false;
    for (let i = 0; i < ctx.ships.length; i++) {
      const s = ctx.ships[i];
      if (!s?.object || !s.state || s.state.destroyed) continue;
      if (isUnknowable(s.state.faction)) continue;
      ensureShipProxy(s);
      const effR = r + Math.max(s._proxyRx || 4, s._proxyRy || 4);
      if (p.mesh.position.distanceToSquared(s.object.position) <= effR * effR) {
        triggered = true;
        break;
      }
    }
    if (!triggered) return false;
    spawnFlash(p.mesh.position, 'flak', false);
    spawnSparks(p.mesh.position, 'flak');
    fx.triggerMissileDetonation(p.mesh.position, false);
    for (let i = 0; i < ctx.ships.length; i++) {
      const s = ctx.ships[i];
      if (!s?.object || !s.state || s.state.destroyed) continue;
      if (isUnknowable(s.state.faction)) continue;
      ensureShipProxy(s);
      const effR = r + Math.max(s._proxyRx || 4, s._proxyRy || 4);
      _flakDiff.subVectors(s.object.position, p.mesh.position);
      const dist = _flakDiff.length();
      if (dist > effR) continue;
      const falloff = Math.max(0.55, 1 - (dist / Math.max(1, effR)) * 0.45);
      const dmg = p.damage * falloff;
      const shielded = s.state.screen > 0 || s.state.shell > 0;
      const scareBefore = scareDamageTotal(s.state);
      const facet = computeHitFacet(s.object, p.shooterPos);
      const events = applyHit(s.state, {
        damage: dmg,
        family: 'flak',
        weapon: p.mod,
        facet,
        now,
        preferSubsystem: preferredSubsystem(ctx, s),
      });
      recordScareDamage(s, true, scareBefore, now);
      if (s.ai && scareDamageTotal(s.state) < scareBefore) s.ai.lastAttacker = 'player';
      markPlayerEngaged(s, now);
      applyNpcHitEvents(s, dmg, events, p, s.object.position, p.vel, 'flak', 'flak', shielded);
    }
    return true;
  }

  /** Advance armed aft mines and detonate on enemy proximity. */
  function tickAftMinePool(dt, now) {
    const reduced = ctx.settings?.reducedMotion === true;
    for (let i = 0; i < minePool.length; i++) {
      const m = minePool[i];
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.ttl) {
        m.active = false;
        m.mesh.visible = false;
        m.mod = null;
        continue;
      }
      m.mesh.position.addScaledVector(m.vel, dt);
      m.vel.multiplyScalar(Math.exp(-1.6 * dt));
      if (!reduced) {
        m.mesh.rotation.y += dt * 2.2;
        const pulse = 4.6 + 1.4 * Math.sin(m.age * 9);
        m.glow.scale.set(pulse, pulse, 1);
      }
      if (m.age < m.armAt) continue;

      let detonated = false;
      for (let j = 0; j < ctx.ships.length; j++) {
        const s = ctx.ships[j];
        if (!s?.object || !s.state || s.state.destroyed) continue;
        if (isUnknowable(s.state.faction)) continue;
        ensureShipProxy(s);
        const effR = m.proxRadius + Math.max(s._proxyRx || 4, s._proxyRy || 4);
        if (m.mesh.position.distanceToSquared(s.object.position) > effR * effR) continue;
        detonated = true;
        const shielded = s.state.screen > 0 || s.state.shell > 0;
        const scareBefore = scareDamageTotal(s.state);
        const facet = computeHitFacet(s.object, m.mesh.position);
        const events = applyHit(s.state, {
          damage: m.damage,
          family: 'mine',
          weapon: m.mod,
          facet,
          now,
          preferSubsystem: null,
          engineDrag: m.mod?.engineDrag === true,
          sensorBlind: m.mod?.sensorBlind === true,
        });
        recordScareDamage(s, true, scareBefore, now);
        if (s.ai && scareDamageTotal(s.state) < scareBefore) s.ai.lastAttacker = 'player';
        markPlayerEngaged(s, now);
        applyNpcHitEvents(s, m.damage, events, _PLAYER_HIT_SRC, m.mesh.position, m.vel, 'mine', 'mine', shielded);
        break;
      }
      if (detonated) {
        m.active = false;
        m.mesh.visible = false;
        m.mod = null;
      }
    }
  }

  /** Player/NPC shield loss as primitives for the agent ring; HUD still reads ship. */
  function emitShieldDown(layer, extra) {
    const payload = { layer };
    if (extra && extra.player === true) {
      payload.player = true;
      payload.actor = 'player';
    } else {
      payload.actor = 'npc';
      const ship = extra && extra.ship;
      if (ship) {
        payload.ship = ship;
        const id = ship.id;
        if (typeof id === 'string' || typeof id === 'number') payload.targetId = id;
      }
    }
    ctx.emit('shieldDown', payload);
  }

  /** Issue #360: the player as an npcHit attacker, primitives only. */
  function playerAttacker() {
    return { attackerId: 'player', attackerName: ctx.world.shipName ?? 'your ship' };
  }

  /**
   * Issue #117: public attacker identity as PRIMITIVES, derived from the
   * record under the HUD bracket law (a masked Q-ship publishes its cover
   * name until the Mk II eye pierces it). The ship ref never leaves combat.
   */
  function attackerIdentity(ship) {
    const rec = ship && ship.record && typeof ship.record === 'object' ? ship.record : null;
    if (!rec) return null;
    const pub = escapePublicIdentity(rec, ctx.world.scanner);
    if (pub.id === null || pub.id === undefined) return null;
    return { attackerId: pub.id, attackerName: pub.name };
  }

  /** Translate applyHit descriptors into the frozen player event vocabulary. */
  function emitPlayerApplyHits(events) {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type === 'shieldDown') emitShieldDown(ev.layer, { player: true });
      else if (ev.type === 'engineOut') ctx.emit('engineOut', { player: true });
      else if (ev.type === 'subsysOut') ctx.emit('subsysOut', { player: true, part: ev.part });
      else if (ev.type === 'destroyed') {
        // save.js owns the reload flow. Issue #117: name the last hull that
        // hit this life, then forget it so the recovered life starts clean.
        const who = attackerIdentity(_lastPlayerAttacker);
        _lastPlayerAttacker = null;
        ctx.emit('playerDestroyed', who ? { ...who } : {});
        hideMiningFx();
        clearMiningParticles();
      }
    }
  }

  function tickSeekerPool(pool, dt, now, player, playerObj) {
    const chaffR2 = CHAFF_TRIGGER_RANGE * CHAFF_TRIGGER_RANGE;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      // Chaff / Countermeasure Bay (Phase 3 #443): auto-deploy 1 charge when an
      // enemy seeker enters threat distance, giving honest counterplay without a hotkey.
      if (
        p.vsPlayer
        && p.lock === _npcPlayerLock
        && !p.chaffChecked
        && player
        && !player.destroyed
        && playerObj
        && !berthHeld(ctx)
        && (player.chaffCharges | 0) > 0
        && player.chaffSpoof > 0
      ) {
        const isHeavy = p.family === 'torpedo' || p.family === 'swarm';
        if ((!isHeavy || player.chaffAntiHeavy === true) && p.mesh.position.distanceToSquared(playerObj.position) <= chaffR2) {
          p.chaffChecked = true;
          player.chaffCharges = Math.max(0, (player.chaffCharges | 0) - 1);
          _fwd.set(0, 0, 1).applyQuaternion(playerObj.quaternion);
          _tmp.copy(playerObj.position).addScaledVector(_fwd, 3.5);
          spawnFlash(_tmp, 'turret_pd', false);
          spawnSparks(_tmp, 'turret_pd');
          if (Math.random() < player.chaffSpoof) {
            p.lock = null;
            ctx.emit('commLine', { text: `Chaff deployed — incoming seeker lock broken (${player.chaffCharges} left).`, from: 'ship' });
          } else {
            ctx.emit('commLine', { text: `Chaff deployed — seeker held lock (${player.chaffCharges} left).`, from: 'ship' });
          }
        }
      }
      const lock = p.lock;
      const lockLive = !!(lock?.object?.parent && lock.state && !lock.state.destroyed);
      if (!lockLive) p.lock = null;
      let turnRate = Number.isFinite(p.turn) && p.turn > 0 ? p.turn : WEAPONS.missile.turn;
      // Unknowable Hush Rig T4 stealth breaks enemy seeker tracking faster
      if (p.vsPlayer && player?.stealthLockBreak === true) turnRate *= 0.78;
      steerSeekerVel(p.vel, p.mesh.position, lockLive ? lock.object.position : null, p.speed, turnRate, dt);
      _prev.copy(p.mesh.position);
      p.mesh.position.addScaledVector(p.vel, dt);
      p.traveled += p.speed * dt;
      if (p.traveled >= p.range) {
        deactivate(p);
        continue;
      }
      orientBolt(p);
      const hit = (p.fromPlayer || !p.vsPlayer)
        ? testNpcHits(p, now)
        : testPlayerHit(p, now, player, playerObj);
      if (hit) deactivate(p);
    }
  }

  function testPlayerHit(p, now, player, playerObj) {
    if (berthHeld(ctx)) return false;
    if (!player || player.destroyed || !playerObj) return false;
    const rr = PLAYER_HIT_RADIUS + PROJ_RADIUS; // TRUE bounds, no padding (§6.1)
    if (!sweptHit(p, playerObj.position, rr)) return false;

    const facet = computeHitFacet(playerObj, p.shooterPos);
    const fromAft = facet === 'aft';
    const shielded = player.screen > 0 || player.shell > 0;

    const events = applyHit(player, { damage: p.damage, family: p.wkey, facet, now });
    // HUD owns all pixels (incl. subtle screen-edge flash on shield hits) — emit only.
    // Issue #117: the shooter is known here; publish it as primitives.
    const attacker = !p.fromPlayer && p.shooter ? p.shooter : null;
    if (attacker) {
      _lastPlayerAttacker = attacker;
      markAttackedBy(attacker, now);
    }
    const who = attackerIdentity(attacker);
    ctx.emit('playerHit', { damage: p.damage, family: p.family, fromAft, shielded, ...(who || {}) });
    emitPlayerApplyHits(events);
    const vFam = p.visualFamily || p.family;
    spawnHitFx(p.mesh.position, vFam, shielded, playerObj);
    const famHex = FAMILY_COLORS[vFam] ?? FAMILY_COLORS.energy;
    let shieldBrokeLayer = null;
    for (let i = 0; i < events.length; i++) {
      if (events[i].type === 'shieldDown') shieldBrokeLayer = events[i].layer;
    }
    if (shielded) {
      fx.triggerShieldHit(playerObj, player, p.mesh.position, famHex, true);
      if (shieldBrokeLayer) fx.triggerShieldBreak(playerObj, player, shieldBrokeLayer, true);
      if (p.family === 'missile') fx.triggerMissileDetonation(p.mesh.position, true);
    } else {
      fx.triggerHullBreach(p.mesh.position, p.vel, playerObj, p.family, p.damage, p.family === 'missile');
    }
    if (player.destroyed) {
      engagedShips.clear();
      attackedBy.clear();
      parkMarksOnHost(playerObj);
      parkRipplesOnHost(playerObj);
      fx.parkOnHost(playerObj);
    }
    return true;
  }

  // ---------- per-frame ----------

  return {
    update(dt) {
      const now = ctx.world.time;
      miningAudioMode = 'off';
      reclaimHullMarks();
      // Wave 51: a fresh field reuses asteroid ids — reset the mineBlocked
      // throttle so the first refusal in the new system fires immediately.
      for (let i = 0; i < ctx.lastEvents.length; i++) {
        if (ctx.lastEvents[i].type === 'systemLoaded') {
          _lastBlockedId = -1;
          _lastBlockedAt = -1e9;
          _sunKillEmitted = false;
          _lastSunHeatAt = -1e9;
          _lastPlayerAttacker = null;
          engagedShips.clear();
          attackedBy.clear();
          clearAllMines();
          hideMiningFx();
          clearMiningParticles();
          for (let s = 0; s < swarmPool.length; s++) {
            if (swarmPool[s].active) deactivate(swarmPool[s]);
          }
          hideAllCombatBeams();
          for (const k in slotNextFireAt) delete slotNextFireAt[k];
          parkAllHullMarks();
          parkAllRipples();
          fx.parkAll();
          break;
        }
      }
      if (ctx.flags.docked) {
        // Station owns the screen while docked: weapons cold, sim frozen.
        hideMiningFx();
        clearMiningParticles();
        hideAllCombatBeams();
        ctx.songApi?.setMiningBeam?.('off', 1);
        return;
      }
      const player = ctx.player;
      const playerObj = ctx.ship.object;

      // 1. Shared ship-state ticking: shield recharge, heat cooling, engine recovery.
      if (player) tickShipState(player, now, dt);
      for (let i = 0; i < ctx.ships.length; i++) {
        const st = ctx.ships[i]?.state;
        if (st) tickShipState(st, now, dt);
      }

      // 1b. Body impact (same-frame bodyHit from ship.js; combat ticks after ship).
      // Family 'impact' is not a WEAPONS key — applyHit falls back to 1:1
      // screen/shell then hull. One damaging scrape per IMPACT_GAP.
      const hold = berthHeld(ctx);
      if (player && !player.destroyed && !hold && now - _lastImpactAt >= IMPACT_GAP) {
        for (let i = 0; i < ctx.events.length; i++) {
          const e = ctx.events[i];
          if (e.type !== 'bodyHit' || e.kind === 'player') continue;
          const speed = e.speed || 0;
          if (speed < PHY.IMPACT_MIN_SPEED) continue;
          const damage = speed * PHY.IMPACT_SCREEN_PER_U;
          // Sample screens before applyHit so XOR still sees a live layer.
          const shielded = player.screen > 0 || player.shell > 0;
          const events = applyHit(player, { damage, family: 'impact', facet: 'fore', now });
          e.damage = damage;
          ctx.emit('playerHit', { damage, family: 'impact', fromAft: false, shielded });
          emitPlayerApplyHits(events);
          const host = playerObj;
          const pos = host && host.position;
          if (host && pos && isFiniteVec3(pos.x, pos.y, pos.z)) {
            try {
              spawnHitFx(pos, 'impact', shielded, host);
              if (shielded) {
                fx.triggerShieldHit(host, player, pos, FAMILY_COLORS.energy, true);
                for (let j = 0; j < events.length; j++) {
                  if (events[j].type === 'shieldDown') fx.triggerShieldBreak(host, player, events[j].layer, true);
                }
              } else {
                fx.triggerHullBreach(pos, null, host, 'impact', damage, false);
              }
            } catch { /* skip FX; never freeze */ }
          }
          if (player.destroyed) {
            try {
              parkMarksOnHost(host);
              parkRipplesOnHost(host);
              fx.parkOnHost(host);
            } catch { /* skip FX; never freeze */ }
          }
          _lastImpactAt = now;
          break;
        }
      }

      // 1b-ii. Reciprocal NPC collision impact damage (ship-vs-ship / high-speed
      // station ram). Applies real shield/hull impact damage + FX without falsely
      // tagging environmental hull contact as weapons fire.
      const applyNpcBodyImpact = (npc, speed, massRatio, hitX, hitY, hitZ) => {
        if (!npc?.object || !npc.state || npc.state.destroyed) return;
        if (isUnknowable(npc.state.faction)) return;
        if (!(speed >= PHY.IMPACT_MIN_SPEED)) return;
        if (now - (npc._lastBodyImpactAt ?? -999) < IMPACT_GAP) return;
        npc._lastBodyImpactAt = now;
        const mult = Math.max(0.25, Math.min(1.5, (Number.isFinite(massRatio) ? massRatio : 0.7) * 1.4));
        const damage = speed * PHY.IMPACT_SCREEN_PER_U * mult;
        const shielded = npc.state.screen > 0 || npc.state.shell > 0;
        const events = applyHit(npc.state, { damage, family: 'impact', facet: 'fore', now });
        let shieldBrokeLayer = null;
        for (let j = 0; j < events.length; j++) {
          const ev = events[j];
          if (ev.type === 'shieldDown') {
            emitShieldDown(ev.layer, { ship: npc });
            shieldBrokeLayer = ev.layer;
          } else if (ev.type === 'engineOut') ctx.emit('engineOut', { ship: npc });
          else if (ev.type === 'subsysOut') ctx.emit('subsysOut', { ship: npc, part: ev.part });
          else if (ev.type === 'disabled') ctx.emit('npcDisabled', { ship: npc });
          else if (ev.type === 'destroyed') ctx.emit('npcDestroyed', { ship: npc });
        }
        const hostPos = npc.object.position;
        const fxPos = isFiniteVec3(hitX, hitY, hitZ)
          ? _tmp.set(hitX, hitY, hitZ)
          : hostPos;
        if (hostPos && isFiniteVec3(fxPos.x, fxPos.y, fxPos.z)) {
          try {
            spawnHitFx(fxPos, 'impact', shielded, npc.object);
            if (shielded) {
              fx.triggerShieldHit(npc.object, npc.state, fxPos, FAMILY_COLORS.energy, false);
              if (shieldBrokeLayer) fx.triggerShieldBreak(npc.object, npc.state, shieldBrokeLayer, false);
            } else {
              fx.triggerHullFlinch(npc.object, npc.state, fxPos, null, damage);
              fx.triggerHullBreach(fxPos, null, npc.object, 'impact', damage, false);
            }
            if (npc.state.destroyed) {
              parkMarksOnHost(npc.object);
              parkRipplesOnHost(npc.object);
              fx.parkOnHost(npc.object);
            }
          } catch { /* skip FX; never freeze */ }
        }
      };
      if (ctx.ship && ctx.ship._impactNpc) {
        const imp = ctx.ship._impactNpc;
        ctx.ship._impactNpc = null;
        if (!hold) applyNpcBodyImpact(imp.ship, imp.speed, imp.massRatio, imp.x, imp.y, imp.z);
      }
      if (!hold && ctx.ships) {
        for (let i = 0; i < ctx.ships.length; i++) {
          const s = ctx.ships[i];
          if (!s || !s._pendingImpact) continue;
          const imp = s._pendingImpact;
          s._pendingImpact = null;
          applyNpcBodyImpact(s, imp.speed, imp.massRatio, imp.x, imp.y, imp.z);
        }
      }

      // 1c. Star heat / lethal core. Skip while jumping; docked already returned.
      if (player && !player.destroyed && !hold && !ctx.gate?.jumping && playerObj) {
        // Live star only. Scoped harness ctxs copy SYSTEMS but never
        // init solarsystem, so sunRadius stays 0 and mining pins do not
        // die at the origin.
        const sunR = ctx.config.world.sunRadius;
        const sun = ctx.config.world.sunPosition;
        if (sunR > 0 && sun) {
          sunZone(playerObj.position.x, playerObj.position.y, playerObj.position.z, sun.x, sun.y, sun.z, sunR, _sunOut);
          if (_sunOut.zone === 1) {
            const dps = PHY.SUN_HEAT_DPS + _sunOut.t * PHY.SUN_HEAT_RAMP;
            const events = applyHit(player, { damage: dps * dt, family: 'impact', facet: 'fore', now });
            emitPlayerApplyHits(events);
            if (now - _lastSunHeatAt >= SUN_HEAT_TOAST_GAP) {
              _lastSunHeatAt = now;
              ctx.emit('sunHeat', { reason: 'sun', intensity: _sunOut.t, dps });
            }
          } else if (_sunOut.zone === 2) {
            const packet = player.hullMax + player.screenMax + player.shellMax + 1;
            const events = applyHit(player, { damage: packet, family: 'impact', facet: 'fore', now });
            emitPlayerApplyHits(events);
            if (!_sunKillEmitted) {
              _sunKillEmitted = true;
              ctx.emit('sunKill', { reason: 'sun' });
            }
          }
        }
      }

      // 2. NPC fire requests (same-frame events from npc.js, which runs earlier).
      for (let i = 0; i < ctx.events.length; i++) {
        const e = ctx.events[i];
        if (e.type !== 'npcFire') continue;
        const ship = e.ship;
        if (!ship?.object || !ship.state || ship.state.destroyed || ship.state.disabled) continue;
        if (subsystemStatus(ship.state, 'weapons') === 'out') continue;
        if (e.weapon === 'missile') {
          // Missing target must not default to the player. First slice: vsPlayer only.
          if (e.target !== 'player') continue;
          if (hold) continue;
          if (isUnknowable(ship.state.faction)) continue;
          if (!playerObj || !player || player.destroyed) continue;
          markAttackedBy(ship, now);
          spawnNpcMissile(ship, playerObj, player, playerObj);
          continue;
        }
        if (e.weapon === 'turret') {
          // Missing target drops. Do not copy ace cannon omit.
          const mIdx = Number.isInteger(e.mountIndex) ? e.mountIndex : -1;
          if (e.target === 'player') {
            if (hold) continue;
            if (isUnknowable(ship.state.faction)) continue;
            if (!playerObj || !player || player.destroyed) continue;
            markAttackedBy(ship, now);
            _npcTurretMount = mIdx;
            const bolt = spawnNpcShot(ship, 'turret', playerObj);
            if (bolt) bolt.vsPlayer = true;
            continue;
          }
          if (isUnknowable(ship.state.faction)) continue;
          const turretTgt = e.target;
          if (turretTgt && typeof turretTgt === 'object' && turretTgt.object && turretTgt.state && !turretTgt.state.destroyed) {
            _npcTurretMount = mIdx;
            const bolt = spawnNpcShot(ship, 'turret', turretTgt.object);
            if (bolt) bolt.vsPlayer = false;
            continue;
          }
          if (e.target !== 'player') continue;
        }
        const tgt = e.target;
        if (tgt === 'player' || tgt == null) {
          if (hold) continue;
          if (!playerObj) continue;
          markAttackedBy(ship, now);
          const bolt = spawnNpcShot(ship, e.weapon, playerObj);
          if (bolt) bolt.vsPlayer = true;
        } else if (tgt.object && tgt.state && !tgt.state.destroyed) {
          const bolt = spawnNpcShot(ship, e.weapon, tgt.object);
          if (bolt) bolt.vsPlayer = false;
        }
      }

      // 3. Player weapons (configurable fire groups 1–5, multi-socket ROF, heat-locked).
      // Automine mines without fireHeld and ignores weaponGroup (Digit1 cannot cannon).
      beginCombatBeamsFrame();
      const fireState = { beamOn: false, primaryMiningUsed: false };
      const amMine = !!(ctx.automine && ctx.automine.engaged === true && ctx.automine.wantMine === true);
      const weaponsOut = subsystemStatus(player, 'weapons') === 'out';
      if (player && !player.destroyed && !player.overheated && !weaponsOut && playerObj) {
        if (amMine) {
          fireState.beamOn = updateMining(dt, playerObj, bestFittedMiningMod(ctx), null, false);
        } else if (ctx.input.fireHeld) {
          if (isTravelActive(ctx)) {
            clearTravelDrive(ctx, 'weapons');
          } else {
          const row = mountedRowForFit(ctx);
          const g = ctx.input.weaponGroup | 0;
          if (row && row.fit && typeof row.fit === 'object') {
            const resolved = resolveMountedFit(ctx);
            const groupSlots = (g >= 1 && g <= 5) ? resolved?.fireGroups?.[g] : null;
            if (Array.isArray(groupSlots) && groupSlots.length > 0) {
              for (let sIdx = 0; sIdx < groupSlots.length; sIdx++) {
                if (player.overheated) break;
                const slotEntry = groupSlots[sIdx];
                const mod = getModule(slotEntry.modId);
                if (!mod) continue;
                const fitEntry = row.fit[slotEntry.slotId];
                firePlayerHardpointSlot(slotEntry, fitEntry, mod, resolved, playerObj, now, dt, fireState);
              }
            } else if (g === 5 && psionicCatalogOk() && canFirePsionic(ctx)) {
              // Group 5 stays Psionic on bio-capable hulls when no weapon is mapped to group 5.
              if (now + 2 < nextFireAt.psionic) nextFireAt.psionic = 0;
              if (now >= nextFireAt.psionic) {
                const w = WEAPONS.psionic;
                const psiCost = w?.powerPerShot;
                const psiDry = !Number.isFinite(psiCost) || (player.power ?? 0) < psiCost;
                if (w && Number.isFinite(w.rof) && w.rof > 0 && !psiDry) {
                  nextFireAt.psionic = now + 1 / w.rof;
                  firePlayerGun('psionic', w, playerObj, now);
                }
              }
            }
          } else {
            // Minimal fixture fallback without hangar row
            const wkey = groupWeapon(ctx);
            if (wkey === 'mining') {
              fireState.beamOn = updateMining(dt, playerObj);
            } else if (wkey && WEAPONS[wkey]?.family === 'missile') {
              tryPlayerMissile(wkey, now, playerObj);
            } else if (wkey && now >= nextFireAt[wkey]) {
              if (wkey === 'psionic' && !canFirePsionic(ctx)) {
                // Built non-grafted Digit 5: select only. No spawn, heat, emit, or clock.
              } else {
                const w = WEAPONS[wkey];
                const psiCost = wkey === 'psionic' ? w?.powerPerShot : 0;
                const psiDry = wkey === 'psionic' && (
                  !Number.isFinite(psiCost) || (player.power ?? 0) < psiCost
                );
                if (w && Number.isFinite(w.rof) && w.rof > 0 && !psiDry) {
                  nextFireAt[wkey] = now + 1 / w.rof;
                  firePlayerGun(wkey, w, playerObj, now);
                }
              }
            }
          }
          }
        }
      }
      if (!fireState.beamOn) hideMiningFx(); // covers destroyed/overheated too (gate above)

      // 3b. Auto turret(s) — not a weapon group. Slew + fire per hemisphere mount.
      if (playerObj) {
        const turretLive = !!(player && !player.destroyed && !player.overheated && !weaponsOut);
        tryPlayerTurret(now, dt, playerObj, turretLive);
      }
      flushUnusedCombatBeams();

      // 4. Projectiles: integrate, then swept hit tests + flak proximity airburst.
      const reducedBolts = ctx.settings?.reducedMotion === true;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (!p.active) continue;
        _prev.copy(p.mesh.position); // swept segment start (no tunneling)
        p.mesh.position.addScaledVector(p.vel, dt);
        p.traveled += p.speed * dt;
        if (p.traveled >= p.range) {
          deactivate(p);
          continue;
        }
        orientBolt(p);
        if (p.psiRig && p.visualFamily === 'psionic' && !reducedBolts) {
          p.psiPhase += dt * 11.5;
          p.psiRig.helix.rotation.z = p.psiPhase;
          const ringPulse = 1.60 + 0.55 * Math.sin(p.psiPhase * 1.35);
          p.psiRig.foreRing.scale.set(ringPulse, ringPulse, 1);
          p.psiRig.gyroRing.rotation.z = -p.psiPhase * 0.85;
          p.psiRig.gyroRing.rotation.x = 0.78 + 0.25 * Math.sin(p.psiPhase * 0.6);
          const glowPulse = GLOW_SCALE_PSIONIC * (0.92 + 0.14 * Math.cos(p.psiPhase * 1.1));
          p.glow.scale.set(glowPulse, glowPulse, 1);
        }
        let hit = (p.fromPlayer || !p.vsPlayer)
          ? testNpcHits(p, now)
          : testPlayerHit(p, now, player, playerObj);
        if (!hit && p.fromPlayer && p.family === 'flak' && p.burstRadius > 0) {
          hit = testFlakProximity(p, now);
        }
        if (hit) deactivate(p);
      }

      // 4b. Missiles, Torpedoes, Swarms & Aft Mines: simulate even under reducedMotion.
      tickSeekerPool(missilePool, dt, now, player, playerObj);
      tickSeekerPool(swarmPool, dt, now, player, playerObj);
      tickSeekerPool(npcMissilePool, dt, now, player, playerObj);
      tickAftMinePool(dt, now);

      // 5. Impact flashes: grow + fade (per-sprite material, mutated in place).
      for (let i = 0; i < flashes.length; i++) {
        const f = flashes[i];
        if (!f.sprite.visible) continue;
        f.t += dt;
        const k = f.t / f.ttl;
        if (k >= 1) {
          f.sprite.visible = false;
          continue;
        }
        const s = f.s0 + (f.s1 - f.s0) * (1 - (1 - k) * (1 - k));
        f.sprite.scale.set(s, s, 1);
        f.sprite.material.opacity = (1 - k) * (1 - k);
      }

      // 5b. Muzzle pops + shield ripples. reducedMotion snaps one frame.
      for (let i = 0; i < muzzles.length; i++) {
        const f = muzzles[i];
        if (!f.sprite.visible) continue;
        if (f.snap) {
          if (f.seen) {
            f.sprite.visible = false;
            f.snap = false;
            continue;
          }
          f.seen = true;
          continue;
        }
        f.t += dt;
        const k = f.t / f.ttl;
        if (k >= 1) {
          f.sprite.visible = false;
          continue;
        }
        const s = f.base + f.grow * k;
        f.sprite.scale.set(s, s, 1);
        f.sprite.material.opacity = 1 - k;
      }
      for (let i = 0; i < ripples.length; i++) {
        const f = ripples[i];
        if (!f.sprite.visible) continue;
        if (f.snap) {
          if (f.seen) {
            parkRipple(f);
            continue;
          }
          f.seen = true;
          continue;
        }
        f.t += dt;
        const k = f.t / f.ttl;
        if (k >= 1) {
          parkRipple(f);
          continue;
        }
        const s = 2.2 + 7.2 * k;
        f.sprite.scale.set(s, s, 1);
        f.sprite.material.opacity = 1 - k * k;
      }

      // 6. Impact sparks: ballistic drift + fade, in-place buffer writes.
      // Suppressed under reducedMotion (they animate, so hide them).
      const hideSparks = ctx.settings?.reducedMotion === true;
      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        if (!s.active) continue;
        s.t += dt;
        const k = s.t / SPARK_TTL;
        if (k >= 1) {
          s.active = false;
          s.pts.visible = false;
          continue;
        }
        if (hideSparks) {
          s.pts.visible = false;
          continue;
        }
        s.pts.visible = true;
        for (let j = 0; j < s.arr.length; j++) s.arr[j] += s.vel[j] * dt;
        s.pts.geometry.attributes.position.needsUpdate = true;
        s.pts.material.opacity = 1 - k;
      }

      // 7. Mining chips + dust (wave 51): the pools keep integrating after
      // the beam turns off so bursts finish naturally rather than vanishing.
      // Under reducedMotion nothing new emits (updateMining gates it) and
      // live particles expire hidden instead of moving.
      const hideMineFx = ctx.settings?.reducedMotion === true;
      tickMiningParticlePool(mineSparks, dt, hideMineFx);
      tickMiningParticlePool(mineDust, dt, hideMineFx);

      // 8. Volumetric 3D shields, HDR weapon shader clocks, hull flinch springs,
      // molten armor burns, shockwave rings, missile/psionic trails & damage plumes.
      fx.update(dt, missilePool, npcMissilePool, pool);
      ctx.songApi?.setMiningBeam?.(miningAudioMode, miningAudioTier);
    },
  };
}
