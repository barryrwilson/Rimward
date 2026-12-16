import * as THREE from 'three';
import { classCruise } from '../game/living-cadence.js';
import { styleFor } from '../game/faction-style.js';

/**
 * Thruster FX — a velocity-driven drive plume for every BUILT hull.
 *
 * Every GLB ship carries a RIMWARD_ENGINE_GLOW flare bead that ship-assets.js
 * parks in the root's 'engine-effect' group (root.userData.glow). Before this
 * module the bead was static: a freighter at rest and a cutter at full burn
 * wore the same pearl. attachThruster hangs two additive cones behind that
 * bead — a short bright core and a longer soft halo — in the faction's glow
 * colour (faction-style.js), and updateThruster stretches them with the
 * hull's speed each frame:
 *
 *   level = speed / classCruise(classKey), eased (~6/s) so throttle steps read
 *           as a ramp, not a switch; clamped to LEVEL_MAX so an afterburner or
 *           a burn-speed NPC reads hotter than cruise without a mile-long cone.
 *   plume  length = radius-scaled max × level; width breathes with level;
 *           opacity rises with level; hidden entirely below LEVEL_SHOW.
 *           Issue #351: the halo stretch is capped at PLUME_LEN_CAP world
 *           units (a freighter bounding radius otherwise reaches ~54 u and
 *           reads as a glowing cone the size of a gate pylon), and past
 *           FADE_START the cones fade with camera distance, reaching zero at
 *           FADE_END so gate-lane traffic never glows at landmark scale. The
 *           flare bead stays lit: up close it is the drive, far away it reads
 *           as a distant drive light on the lane.
 *   bead   the flare itself swells up to +60% at cruise.
 *   flicker a small two-sine shimmer on length/width, OFF under reducedMotion
 *           (the plume then scales with speed only — still, no motion).
 *
 * Two factions are excluded by contract: the Beautiful Ones have no
 * propulsion organs (Bio03ClassLookDesign.md — "thrust reads as a
 * bioluminescent surge … no nozzle, no glow pods"), and the Unknowables have
 * no hull at all (faction-style.js — additive light fields, not a ship). The
 * player's living manta keeps its vein surge in ship.js. attachThruster is a
 * no-op for all of them.
 *
 * The cones are SIBLINGS of the bead inside the glow group, never children of
 * it and never the group itself: npc.js animates glow.scale / glow.visible for
 * the shaken waver, the pirate telegraph flash, and the disabled flicker, and
 * the wave-39 pins hold glow.scale at EXACTLY 1 under reducedMotion. This
 * module touches only its own meshes plus the bead's local scale.
 *
 * Zero per-frame allocation: geometry is one shared module lathe, the two
 * shader materials are per instance (opacity animates per ship) and are
 * disposed by releaseShipAsset through userData.thruster.
 */

export const THRUSTER_EXCLUDED_FACTIONS = Object.freeze(['beautiful', 'unknowables']);

const LEVEL_MAX = 1.6; // burn ≈ 2× cruise; cap the stretch short of that
const LEVEL_SHOW = 0.03; // below this the plume is hidden outright
const LEVEL_RATE = 6; // 1/s — ease toward the speed target
const DT_MAX = 0.1; // clamp a stalled frame so the ease cannot jump
const CORE_LEN = 0.45; // × hull bounding radius at level 1
const HALO_LEN = 0.85;
// Issue #351: a freighter hull (bounding radius ≈ 40 u) at LEVEL_MAX used to
// stretch the halo to ~54 u — a glowing cone on gate-lane traffic that reads
// as landmark structure from a few hundred units out. PLUME_LEN_CAP bounds
// the halo length in absolute world units (the core keeps its CORE_LEN:HALO_LEN
// ratio); FADE_START..FADE_END fade the plume cones out with camera distance.
// Both leave small-hull plumes byte-identical: the cap binds only when the
// radius-scaled stretch exceeds it, and the fade is 1 inside FADE_START.
export const PLUME_LEN_CAP = 26;
export const FADE_START = 300;
export const FADE_END = 750;
const WIDTH_FLOOR = 0.07; // plume base half-width ≥ this × hull bounding radius
const CORE_WIDTH = 0.75; // × plume width at level 1
const HALO_WIDTH = 1.9;
const BEAD_SWELL = 0.6; // bead scale = 1 + BEAD_SWELL × min(level, 1)
const CORE_OPACITY = 1.0;
const HALO_OPACITY = 0.45;
const FLICKER_AMP = 0.09;

// One plume body, base at the local origin, tip at local +Z (aft; nose is
// -Z). A lathe with a blunt (1-z)^0.55 taper, not a straight cone: a cone's
// linear silhouette reads as a blade. Vertex colour fades white → black from
// base to tip: under additive blending black is transparent, so the plume
// dissolves instead of ending in a hard point.
const plumeGeometry = (() => {
  const profile = [];
  const SEG = 12;
  for (let i = 0; i <= SEG; i++) {
    const y = i / SEG;
    profile.push(new THREE.Vector2(Math.pow(1 - y, 0.55), y));
  }
  const geo = new THREE.LatheGeometry(profile, 16);
  geo.rotateX(Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const z = Math.min(Math.max(pos.getZ(i), 0), 1); // 0 base → 1 tip
    const c = Math.pow(1 - z, 1.6);
    col[i * 3] = c;
    col[i * 3 + 1] = c;
    col[i * 3 + 2] = c;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
})();

const _size = new THREE.Vector3();
const _center = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
// Flicker phase: a golden-angle walk, not Math.random — the plume must never
// perturb the shared RNG stream that world generation and the boot test read.
let phaseWalk = 0;

function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}

/** True when `faction` flies built hulls that carry a drive plume. */
export function thrusterFaction(faction) {
  return !THRUSTER_EXCLUDED_FACTIONS.includes(faction);
}

// Silhouette-soft additive plume shader. A flat-shaded body always shows a
// hard outline; this dims each fragment by how squarely its surface faces the
// eye (|n·v|^EDGE_POWER), so the rim of the plume melts into space from every
// angle, and multiplies by the per-vertex length fade baked into the geometry.
// Alpha is folded into RGB: additive blending adds src.rgb × src.a onto the
// frame, so black is transparent and no depth sorting is needed.
const PLUME_VERTEX = /* glsl */ `
varying float vFade;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  vec3 n = normalize(transformedNormal);
  vec3 v = normalize(-mvPosition.xyz);
  float facing = max(abs(dot(n, v)), 0.001);
  vFade = color.r * pow(facing, EDGE_POWER);
}
`;
const PLUME_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vFade;
void main() {
  gl_FragColor = vec4(uColor * (vFade * uOpacity), 1.0);
  #include <colorspace_fragment>
}
`;

function plumeMaterial(color, opacity) {
  return new THREE.ShaderMaterial({
    name: 'RIMWARD_THRUSTER_PLUME',
    vertexShader: PLUME_VERTEX,
    fragmentShader: PLUME_FRAGMENT,
    defines: { EDGE_POWER: '1.6' },
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uOpacity: { value: opacity },
    },
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// Multi-drive hulls share the same three draws as a single nozzle. Convert
// socket locations to the packed mesh's bind frame once per GLB template.
export function driveSockets(primary, renderScale, meshScale) {
  const axis = new THREE.Vector3(0, 0, 1);
  function socket(position, scale, { joint, direction }) {
    const q = new THREE.Quaternion();
    if (direction) q.setFromUnitVectors(axis, new THREE.Vector3().fromArray(direction).normalize());
    const bind = new THREE.Matrix4().compose(
      position.divideScalar(meshScale), q, scale.divide(primary.scale),
    );
    return { bind, joint };
  }
  const sockets = [socket(primary.position.clone(), primary.scale.clone(), primary.userData)];
  for (const extra of primary.userData.sockets) {
    sockets.push(socket(
      new THREE.Vector3().fromArray(extra.position).multiplyScalar(renderScale),
      new THREE.Vector3().fromArray(extra.scale).multiplyScalar(renderScale),
      extra,
    ));
  }
  return { sockets, meshScale };
}

const _drive = new THREE.Matrix4();
const _instance = new THREE.Matrix4();
const _pulse = new THREE.Vector3();
function poseDrives(root, th) {
  const { sockets, meshScale } = th.drives;
  const { mechanical, glow } = root.userData;
  for (let i = 0; i < sockets.length; i++) {
    const { joint, bind } = sockets[i];
    _drive.multiplyMatrices(mechanical.rig.matrices[joint], bind);
    // Restore the same class scale that the vertex shader gets from the mesh.
    _drive.setPosition(_center.setFromMatrixPosition(_drive).multiplyScalar(meshScale));
    for (const mesh of th.effects) {
      if (!mesh.visible) continue;
      _instance.makeTranslation(mesh.position.x, mesh.position.y, mesh.position.z);
      _instance.scale(_pulse.multiplyVectors(mesh.scale, glow.scale));
      mesh.setMatrixAt(i, _instance.premultiply(_drive));
    }
  }
  for (const mesh of th.effects) if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
}

/**
 * Hang the plume behind `bead` inside `glowGroup`. Returns the thruster
 * record (also stored on root.userData.thruster) or null for an excluded
 * faction or a missing bead.
 */
export function attachThruster(root, faction, classKey, glowGroup, bead, drives) {
  if (!root || !glowGroup || !bead || !thrusterFaction(faction)) return null;
  const style = styleFor(faction);
  // Bead extents in its own frame (Blender bakes the ellipsoid scale into the
  // geometry, so the mesh's local box is the flare's true size).
  if (bead.geometry) {
    if (!bead.geometry.boundingBox) bead.geometry.computeBoundingBox();
    bead.geometry.boundingBox.getSize(_size);
    bead.geometry.boundingBox.getCenter(_center);
  } else {
    _size.set(0.2, 0.16, 0.14);
    _center.set(0, 0, 0);
  }
  // The GLB keeps the flare's ellipsoid as the NODE scale (the geometry is a
  // unit-ish sphere), so the true flare size is box × rest scale. That rest
  // scale is remembered once and every per-frame swell multiplies it — the
  // authored size is never clobbered.
  const restScale = bead.scale.clone();
  const halfWidth = Math.max(_size.x * restScale.x, _size.y * restScale.y, 0.05) * 0.5;
  const halfDepth = Math.max(_size.z * restScale.z, 0.05) * 0.5;
  const hullRadius = Number.isFinite(root.userData.radius) && root.userData.radius > 0
    ? root.userData.radius
    : Math.max(halfWidth * 8, 1);
  // Plume width: the flare bead is a small bright point on a big hull, so the
  // cone takes the wider of the bead and a hull-proportional floor.
  const plumeWidth = drives ? halfWidth : Math.max(halfWidth, hullRadius * WIDTH_FLOOR);

  const plume = opacity => drives
    ? new THREE.InstancedMesh(plumeGeometry, plumeMaterial(style.glow, opacity), drives.sockets.length)
    : new THREE.Mesh(plumeGeometry, plumeMaterial(style.glow, opacity));
  const core = plume(CORE_OPACITY);
  core.name = 'RIMWARD_THRUSTER_CORE';
  const halo = plume(HALO_OPACITY);
  halo.name = 'RIMWARD_THRUSTER_HALO';
  for (const mesh of [core, halo]) {
    // Base on the bead's aft face; the bead sits on the hull's drive end.
    mesh.position.copy(bead.position);
    mesh.position.x += _center.x * restScale.x;
    mesh.position.y += _center.y * restScale.y;
    mesh.position.z += _center.z * restScale.z + halfDepth * 0.5;
    mesh.quaternion.copy(bead.quaternion);
    mesh.visible = false;
    mesh.scale.set(plumeWidth, plumeWidth, 0.001);
    mesh.frustumCulled = false; // it stretches per frame; culling by rest bounds would pop
    mesh.renderOrder = 1; // after the opaque hull, with the other additive fields
    glowGroup.add(mesh);
  }
  const thruster = {
    core,
    halo,
    bead,
    restScale,
    classKey,
    plumeWidth,
    hullRadius,
    baseColor: new THREE.Color(style.glow),
    beaconColor: new THREE.Color(style.beacon),
    level: 0,
    lastElapsed: null,
    phase: (phaseWalk++ * 2.399963) % (Math.PI * 2),
  };
  if (drives) {
    // NPC signals and throttle still control scale. Apply that scale at
    // each socket inside its instance matrix so the nozzles never drift.
    glowGroup.matrixAutoUpdate = false;
    thruster.drives = drives;
    thruster.effects = [bead, core, halo];
    for (const mesh of thruster.effects) {
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
    }
    poseDrives(root, thruster);
  }
  root.userData.thruster = thruster;
  return thruster;
}

/**
 * Drive the plume from `speed` (world units per second). `elapsed` is the
 * caller's monotonic clock; the ease derives its own dt from it. `camera`,
 * when given, drives the issue #351 distance fade (null = no fade, the
 * node-test path); `root.position` must be the hull's world position.
 * Optional `burnIntensity` (0..1, default 0) overdrives the player's built
 * nozzle flare & plume into white-hot beacon HDR during afterburner while
 * keeping NPCs and cruise byte-identical.
 */
export function updateThruster(root, speed, elapsed, reducedMotion = false, camera = null, burnIntensity = 0) {
  const th = root && root.userData && root.userData.thruster;
  if (!th) return;
  const spd = Number.isFinite(speed) && speed > 0 ? speed : 0;
  const burn = Number.isFinite(burnIntensity) && burnIntensity > 0 ? clamp(burnIntensity, 0, 1) : 0;
  const target = clamp(spd / classCruise(th.classKey), 0, LEVEL_MAX);
  const t = Number.isFinite(elapsed) ? elapsed : 0;
  const dt = th.lastElapsed === null ? DT_MAX : clamp(t - th.lastElapsed, 0, DT_MAX);
  th.lastElapsed = t;
  th.level += (target - th.level) * (1 - Math.exp(-LEVEL_RATE * dt));
  if (Math.abs(target - th.level) < 1e-3) th.level = target;
  const level = th.level;

  const lit = Math.min(level, 1);
  th.bead.scale.copy(th.restScale).multiplyScalar(1 + BEAD_SWELL * lit + 0.40 * burn);

  // Issue #351 distance fade: the cones fade out with camera distance so
  // gate-lane traffic never glows at landmark scale. The bead is untouched —
  // a lit drive point at range is traffic, a 50 u cone is an artifact.
  // Use world position when the asset root is nested under a parent group
  // (e.g. the player's wrap -> flesh -> ship.object rig, where root.position
  // stays at local 0,0,0 while the ship flies thousands of units from origin).
  const cam = camera && camera.isPerspectiveCamera ? camera : null;
  let fade = 1;
  if (cam) {
    const pos = root.parent && !root.parent.isScene
      ? root.getWorldPosition(_worldPos)
      : root.position;
    fade = 1 - clamp((cam.position.distanceTo(pos) - FADE_START) / (FADE_END - FADE_START), 0, 1);
  }

  if ((level < LEVEL_SHOW && burn <= 0.01) || fade <= 0) {
    th.core.visible = false;
    th.halo.visible = false;
    if (th.drives) poseDrives(root, th);
    return;
  }
  const flicker = reducedMotion
    ? 1
    : 1 + FLICKER_AMP * Math.sin(t * 37 + th.phase) * Math.sin(t * 23.3 + th.phase * 0.7);
  const effectiveLevel = Math.max(level, burn * 1.15);
  const w = th.plumeWidth * (0.6 + 0.4 * lit + 0.36 * burn) * flicker;
  // Issue #351: cap the absolute stretch. The cap is expressed on the halo
  // length (PLUME_LEN_CAP), so len saturates at CAP / HALO_LEN and the core
  // keeps its authored CORE_LEN:HALO_LEN proportion under the cap.
  const len = Math.min(th.hullRadius * effectiveLevel * (1 + 0.25 * burn) * flicker, PLUME_LEN_CAP / HALO_LEN);
  th.core.visible = true;
  th.halo.visible = true;
  th.core.scale.set(w * CORE_WIDTH, w * CORE_WIDTH, len * CORE_LEN);
  th.halo.scale.set(w * HALO_WIDTH, w * HALO_WIDTH, len * HALO_LEN);
  if (th.baseColor && th.beaconColor) {
    th.core.material.uniforms.uColor.value.copy(th.baseColor).lerp(th.beaconColor, 0.45 * burn);
    th.halo.material.uniforms.uColor.value.copy(th.baseColor).lerp(th.beaconColor, 0.18 * burn);
  }
  th.core.material.uniforms.uOpacity.value = CORE_OPACITY * (0.35 + 0.65 * lit + 0.65 * burn) * fade;
  th.halo.material.uniforms.uOpacity.value = HALO_OPACITY * (0.3 + 0.7 * lit + 0.45 * burn) * fade;
  if (th.drives) poseDrives(root, th);
}

/** Dispose the instance-owned plume materials. Geometry is shared; keep it. */
export function releaseThruster(root) {
  const th = root && root.userData && root.userData.thruster;
  if (!th) return;
  th.core.material.dispose();
  th.halo.material.dispose();
  if (th.drives) for (const mesh of th.effects) mesh.dispose();
  root.userData.thruster = null;
}
