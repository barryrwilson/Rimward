import * as THREE from 'three';
import { SYSTEMS } from '../game/state.js';
import { addShipLightRig } from './ship-lighting.js';
import { getCelestialLayer } from './celestial-layer.js';
import { withoutGlobalRandom } from '../game/random-scope.js';
import { resolveCelestialProfile } from './celestial-profiles.js';
import { buildStarAssembly, buildStarPreviewModel, STAR_KINDS } from './celestial-stars.js';
import { buildPlanetAssembly, buildPlanetPreviewModel, PLANET_BIOMES } from './celestial-planets.js';

/**
 * Solar system — Dual-Camera Scaled Space celestial architecture (Option 2A).
 *
 * Driven by per-system celestial composition profiles (`celestial-profiles.js`):
 *  - Diverse primary star & exotic shaders (`celestial-stars.js`: main sequence,
 *    red giant, binary pair, white dwarf, pulsar, black-hole singularity, veil locus)
 *  - Diverse 3D GLSL planet & moon biome shaders + eclipsed ring styles
 *    (`celestial-planets.js`: continental ocean, banded gas giant, volcanic magma,
 *    cryo ice, arid canyon, airless cratered barren, shattered world, living
 *    bioluminescent, ecumenopolis)
 *
 * When a dual-camera celestial layer is attached (live main.js), the celestial
 * backdrop (`celestial-sun`, `celestial-hero-planet`, companion moons, rings)
 * renders inside `celestialScene` behind the 1:1 playable world with subtle
 * 0.002x orbital parallax. Playable-space directional lighting (`addShipLightRig`)
 * lives in `ctx.scene` and aligns its key/rim vectors directly to the primary.
 *
 * Option 2A (true distant star): `ctx.config.world.sunRadius` stays 0 (no
 * invisible local heat-damage sphere).
 *
 * Headless test contexts without a celestial layer mount the celestial group
 * inside `ctx.scene` so resource-delta guards observe every geometry, material,
 * and texture cleanly on `systemLoaded` teardown.
 */

// Legacy orbital slots table preserved for Models Browser (`PLANET_SLOT_COUNT`)
// and backward-compatible callers.
const SLOTS = [
  { radius: 9, orbitRadius: 500, tilt: 0.05 },
  { radius: 14, orbitRadius: 840, tilt: 0.4 },
  { radius: 16, orbitRadius: 1280, tilt: 0.41 },
  { radius: 12, orbitRadius: 1840, tilt: 0.44 },
  { radius: 30, orbitRadius: 2800, tilt: 0.1 },
];

/** Remove an object subtree from its parent and free all GPU resources. */
function disposeObject(root) {
  if (!root) return;
  if (root.parent) root.parent.remove(root);
  const seenTex = new Set();
  const seenMat = new Set();
  const seenGeo = new Set();
  root.traverse((obj) => {
    if (obj.geometry && !seenGeo.has(obj.geometry)) {
      seenGeo.add(obj.geometry);
      obj.geometry.dispose();
    }
    const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
    for (const m of mats) {
      if (!m || seenMat.has(m)) continue;
      seenMat.add(m);
      for (const tex of [m.map, m.emissiveMap, m.alphaMap]) {
        if (tex && !seenTex.has(tex)) {
          seenTex.add(tex);
          tex.dispose();
        }
      }
      if (m.uniforms) {
        for (const u of Object.values(m.uniforms)) {
          if (u && u.value && u.value.isTexture && !seenTex.has(u.value)) {
            seenTex.add(u.value);
            u.value.dispose();
          }
        }
      }
      m.dispose();
    }
  });
}

function appendAssembly(celestialRoot, assembly, spinners, timeUniforms) {
  if (!assembly) return;
  if (assembly.group) celestialRoot.add(assembly.group);
  if (Array.isArray(assembly.spinners)) {
    for (let i = 0; i < assembly.spinners.length; i++) {
      spinners.push(assembly.spinners[i]);
    }
  }
  if (Array.isArray(assembly.timeUniforms)) {
    for (let i = 0; i < assembly.timeUniforms.length; i++) {
      timeUniforms.push(assembly.timeUniforms[i]);
    }
  }
}

export function initSolarSystem(ctx) {
  let lightRoot = null;
  let celestialRoot = null;
  let timeUniforms = [];
  let spinners = [];
  const bodies = []; // Scaled-space planets have no 1:1 arena marble collision

  function build(def) {
    // Wrap THREE construction so UUID allocation never perturbs Math.random().
    withoutGlobalRandom(() => {
      const celestial = getCelestialLayer(ctx);
      const skyParent = celestial?.scene || ctx.scene;

      // Option 2A: the star lives in distant scaled space (no invisible local
      // burn sphere at (0,0,0)).
      ctx.config.world.sunRadius = 0;

      const profile = resolveCelestialProfile(def);
      const sunDir = new THREE.Vector3(
        profile.star.sunDir[0],
        profile.star.sunDir[1],
        profile.star.sunDir[2],
      ).normalize();

      // --- Playable-space lighting rig (aligned to the visible celestial sun) ---
      lightRoot = new THREE.Group();
      lightRoot.name = 'solar-lights';
      const rig = addShipLightRig(lightRoot, { keyColor: profile.star.color });
      if (rig?.key) {
        rig.key.position.copy(sunDir);
        rig.key.intensity *= Math.max(0.75, profile.star.keyIntensityScale ?? 1.0);
      }
      if (rig?.rim) rig.rim.position.copy(sunDir).negate();
      ctx.scene.add(lightRoot);

      // --- Scaled-space celestial backdrop ---
      celestialRoot = new THREE.Group();
      celestialRoot.name = 'celestial-system';
      skyParent.add(celestialRoot);

      spinners = [];
      timeUniforms = [];

      // 1. Primary Star / Exotic Phenomenon (7 distinct GLSL classes)
      const sunScaleNorm = THREE.MathUtils.clamp(((def?.sunRadius || 45) - 26) / 36, 0, 1);
      const baseRadius = 1380 + sunScaleNorm * 720;
      const starAsm = buildStarAssembly(profile.star, {
        dist: 14500,
        baseRadius,
        centered: false,
      });
      appendAssembly(celestialRoot, starAsm, spinners, timeUniforms);

      // 2. Hero Low-Orbit Planet (`celestial-hero-planet`, 9 3D-GLSL biomes + 4 ring styles)
      const heroAsm = buildPlanetAssembly(profile.hero, sunDir, {
        isHero: true,
        centered: false,
      });
      appendAssembly(celestialRoot, heroAsm, spinners, timeUniforms);

      // 3. Companion Moons / Sister Worlds (0–3 distinct bodies)
      for (let i = 0; i < profile.moons.length; i++) {
        const moonAsm = buildPlanetAssembly(profile.moons[i], sunDir, {
          isHero: false,
          moonIndex: i,
          centered: false,
        });
        appendAssembly(celestialRoot, moonAsm, spinners, timeUniforms);
      }
    });
  }

  function rebuild(to) {
    ctx.config.world.sunRadius = 0;
    disposeObject(lightRoot);
    disposeObject(celestialRoot);
    lightRoot = null;
    celestialRoot = null;
    timeUniforms = [];
    spinners = [];
    bodies.length = 0;
    build(SYSTEMS[to]);
  }

  build(SYSTEMS[ctx.world.currentSystem]);
  ctx.planetBodies = bodies;

  // --- Per-frame update: stately celestial spin + shader plasma time. Zero allocations. ---
  function update(dt) {
    for (let i = 0; i < ctx.lastEvents.length; i++) {
      const ev = ctx.lastEvents[i];
      if (ev.type === 'systemLoaded') {
        rebuild(ev.to);
        break;
      }
    }

    const reduced = ctx.settings?.reducedMotion === true;
    if (reduced) return;

    for (let i = 0; i < spinners.length; i++) {
      const s = spinners[i];
      const delta = s.speed * dt;
      if (s.axis === 'x') s.mesh.rotation.x += delta;
      else if (s.axis === 'z') s.mesh.rotation.z += delta;
      else s.mesh.rotation.y += delta;
    }
    for (let i = 0; i < timeUniforms.length; i++) {
      const t = timeUniforms[i];
      const u = t?.uniform ?? t;
      if (u && typeof u.value === 'number') {
        u.value += dt * (t?.scale ?? 1);
      }
    }
  }

  return { update };
}

function formatKindLabel(id) {
  return String(id || '')
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

/**
 * Standalone star model for the Models Browser — uses the live celestial star
 * shader suite (`celestial-stars.js`).
 */
export function buildStarModel(systemId = 'freehold') {
  const def = SYSTEMS[systemId];
  if (!def) {
    throw new Error(`Unknown system: ${systemId}`);
  }
  const profile = resolveCelestialProfile(def);
  const label = `${def.name} — ${formatKindLabel(profile.star.kind)}`;
  return buildStarPreviewModel(profile.star, label);
}

/**
 * Standalone planet model for the Models Browser — uses the live 3D GLSL biome
 * shader suite (`celestial-planets.js`).
 * - slotIndex 0: the system's signature hero planet (including rings/clouds/atmo)
 * - slotIndex 1..N: companion moons, or deterministic biome variants when a
 *   system has fewer moons than `PLANET_SLOT_COUNT - 1`.
 */
export function buildPlanetModel(systemId = 'freehold', slotIndex = 0) {
  const def = SYSTEMS[systemId];
  const slot = SLOTS[slotIndex];
  if (!def) {
    throw new Error(`Unknown system: ${systemId}`);
  }
  if (!slot) {
    throw new Error(`Invalid slot index: ${slotIndex}`);
  }
  const profile = resolveCelestialProfile(def);
  if (slotIndex === 0) {
    return buildPlanetPreviewModel(
      profile.hero,
      `${def.name} — Hero (${formatKindLabel(profile.hero.biome)})`,
    );
  }
  const moon = profile.moons[slotIndex - 1];
  if (moon) {
    return buildPlanetPreviewModel(
      moon,
      `${def.name} — Moon ${slotIndex} (${formatKindLabel(moon.biome)})`,
    );
  }
  const fallbackBiome = PLANET_BIOMES[((def.worldSeed || 1) + slotIndex * 3) % PLANET_BIOMES.length];
  return buildPlanetPreviewModel(
    { biome: fallbackBiome, seed: (def.worldSeed || 1) * 97 + slotIndex * 31 },
    `${def.name} — Planet ${slotIndex + 1} (${formatKindLabel(fallbackBiome)})`,
  );
}

export { STAR_KINDS, PLANET_BIOMES, buildStarPreviewModel, buildPlanetPreviewModel };

/** Number of available planet slots for enumeration. */
export const PLANET_SLOT_COUNT = SLOTS.length;
