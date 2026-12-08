/**
 * Ship Lighting — single source of truth for all ship presentation lighting.
 *
 * WHY ONE RIG FOR BOTH THE VIEWER AND THE LIVE SCENE:
 * The Models Browser owns a separate WebGLRenderer and Scene from the game
 * (main.js creates the game renderer; modelsbrowser.js creates its own).
 * Both renderers must configure tone-mapping independently, and both scenes
 * must receive the same lights. When light values live in two places they
 * drift: the viewer previously lacked a hemisphere fill and never received
 * scene.environmentIntensity, so dark-iron hulls appeared near-black in the
 * browser while reading correctly in flight. A single frozen constant
 * (SHIP_LIGHT_RIG) plus two helpers (addShipLightRig, applyShipToneMapping)
 * give every caller identical parameters with one place to tune them.
 */

import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

/**
 * Frozen lighting parameters shared by the Models Browser viewer and the
 * live game scene. All intensities, colours, tone-mapping settings, and the
 * IBL boost factor live here and nowhere else.
 *
 * Values chosen to lift shadowed dark-iron hull faces above black while
 * keeping space dark and emissive equipment the brightest element on the ship:
 *
 * - keyIntensity 3.4 — strong directional from upper-front-right; strikes
 *   primary faces cleanly and establishes the hull read.
 * - fillSkyColor / fillGroundColor — cool blue-grey sky over warm dark earth
 *   gives unlit faces a value gradient instead of a uniform floor; the cool
 *   hue reads as space ambient, the warm ground prevents undersides going black.
 * - fillIntensity 2.0 — within the 1.6–2.4 design range; matches the value
 *   measured to lift ferrous-hull median luminance without crushing distinctions
 *   between armour, hull, recess, and trim steps.
 * - rimIntensity 0.65 — low-intensity cool back-light opposite the key; adds
 *   silhouette separation against space without competing with the key.
 * - ambientIntensity 0.18 — tiny floor keeps shadowed concavities from
 *   clipping to zero without flattening the normal-map response.
 * - environmentIntensity 1.8 — the HDR environment is authored at background
 *   strength 0.35, so its raw IBL contribution is weak; 1.8 recovers specular
 *   highlights and metalness response on hull panels.
 * - exposure 1.15 — ACESFilmicToneMapping at 1.0 crushes dark-iron linear
 *   values hard against 0; 1.15 lifts the shadow region enough for iron to
 *   read as metal without blowing emissive equipment or the star background.
 *
 * @type {Readonly<{
 *   keyIntensity: number,
 *   fillSkyColor: number, fillGroundColor: number, fillIntensity: number,
 *   rimColor: number, rimIntensity: number,
 *   ambientColor: number, ambientIntensity: number,
 *   environmentIntensity: number,
 *   exposure: number
 * }>}
 */
export const SHIP_LIGHT_RIG = Object.freeze({
  keyIntensity:         3.4,       // dominant: strong key without clipping bright paint into bloom
  fillSkyColor:         0x7a96b4,  // cool blue-grey — space-ambient sky hemisphere
  fillGroundColor:      0x34291e,  // warm dark bronze — lifts undersides subtly
  fillIntensity:        0.90,      // supports form without flattening shadows
  rimColor:             0x8ec8f0,  // cool steel-blue — crisp silhouette separation
  rimIntensity:         1.25,      // catches far edges and bevels cleanly
  ambientColor:         0x1f2836,  // minimal concavity floor
  ambientIntensity:     0.10,
  environmentIntensity: 1.15,      // calibrated for the 360-degree HDR PMREM rig
  exposure:             1.10,      // balanced ACESFilmic contrast + shadow floor
});

/**
 * Create, configure, and add the full four-light ship rig to `target`
 * (a THREE.Scene or THREE.Group). All values come from SHIP_LIGHT_RIG.
 *
 * Light layout:
 *   key  — DirectionalLight at (0.35, 0.7, 0.6): upper-front-right, like a
 *           high system star. Defines the primary hull read.
 *   fill — HemisphereLight: cool sky, warm ground. Lifts unlit faces with a
 *           hue gradient rather than a flat floor.
 *   rim  — DirectionalLight at (-0.35, -0.7, -0.6): exactly opposite the key.
 *           Cool colour; low intensity for silhouette separation against space.
 *   ambient — AmbientLight: tiny omnidirectional floor; concavity safety net.
 *
 * @param {THREE.Object3D} target  Scene or group that receives the lights.
 * @param {{ keyColor?: number }} [options]
 *   keyColor — hex colour for the key DirectionalLight (default 0xffffff).
 *   Pass the system sun colour to tint the key per faction/system.
 * @returns {{ key: THREE.DirectionalLight, fill: THREE.HemisphereLight,
 *             rim: THREE.DirectionalLight, ambient: THREE.AmbientLight }}
 *   Caller retains these references for tracking and disposal when the scene
 *   or system is torn down.
 */
export function addShipLightRig(target, options = {}) {
  const keyColor = options.keyColor ?? 0xffffff;

  // Primary key — upper-front-right; defines the hull read.
  const key = new THREE.DirectionalLight(keyColor, SHIP_LIGHT_RIG.keyIntensity);
  key.position.set(0.35, 0.7, 0.6);
  target.add(key);
  target.add(key.target); // keep target in the scene so world transforms stay consistent

  // Hemisphere fill — cool sky over warm ground; lifts unlit faces with a
  // value gradient instead of a uniform floor.
  const fill = new THREE.HemisphereLight(
    SHIP_LIGHT_RIG.fillSkyColor,
    SHIP_LIGHT_RIG.fillGroundColor,
    SHIP_LIGHT_RIG.fillIntensity,
  );
  target.add(fill);

  // Cool rim — directly opposite the key; silhouette separation against space.
  const rim = new THREE.DirectionalLight(SHIP_LIGHT_RIG.rimColor, SHIP_LIGHT_RIG.rimIntensity);
  rim.position.set(-0.35, -0.7, -0.6);
  target.add(rim);
  target.add(rim.target);

  // Low ambient — omnidirectional concavity floor; does not flatten normal maps.
  const ambient = new THREE.AmbientLight(
    SHIP_LIGHT_RIG.ambientColor,
    SHIP_LIGHT_RIG.ambientIntensity,
  );
  target.add(ambient);

  return { key, fill, rim, ambient };
}

/**
 * Configure `renderer` output colour space, tone mapping, and exposure from
 * SHIP_LIGHT_RIG. Call once after creating each renderer — the game and
 * Models Browser each own their own renderer and must each be configured.
 *
 * @param {THREE.WebGLRenderer} renderer
 */
export function applyShipToneMapping(renderer) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = SHIP_LIGHT_RIG.exposure;
}

// Per-renderer PMREM cache (WeakMap so it never prevents GC).
const environments = new WeakMap();

/**
 * Build a true 360-degree HDR space-studio PMREM environment synchronously via
 * PMREMGenerator.fromScene(). Replaces the old perspective-rendered HDR image
 * (which was mostly pitch black and left metallic hulls looking like flat clay)
 * with crisp directional HDR light panels, a cool space rim strip, overhead
 * grazing bars, and a subtle warm nadir bounce — zero network latency and zero
 * frame-1 pop-in.
 */
function buildSpaceStudioEnvironment(renderer) {
  let envTexture = null;
  withoutGlobalRandom(() => {
    const envScene = new THREE.Scene();
    const disposables = [];
    const track = (geo, mat) => {
      disposables.push(geo, mat);
      return new THREE.Mesh(geo, mat);
    };

    // Subtle cosmic ambient shell so dark iron/ceramic shadow planes still
    // pick up cool space bounce rather than crushing to flat black.
    const domeGeo = new THREE.SphereGeometry(40, 24, 16);
    const domeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color().setRGB(0.055, 0.075, 0.125),
      side: THREE.BackSide,
    });
    envScene.add(track(domeGeo, domeMat));

    // Helper for HDR emissive reflection panels aimed at the origin.
    const addPanel = (pos, size, rgb) => {
      const geo = new THREE.PlaneGeometry(size[0], size[1]);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2]),
        side: THREE.DoubleSide,
      });
      const mesh = track(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.lookAt(0, 0, 0);
      envScene.add(mesh);
    };

    // Primary sun key softbox (matches directional key at upper-front-right)
    addPanel([7, 14, 12], [11, 11], [7.5, 7.0, 6.2]);
    // Hot specular core inside the sun softbox for crisp bevel glints
    addPanel([6.8, 13.5, 11.6], [3.6, 3.6], [14.0, 13.0, 11.5]);
    // Cool nebula/space rim strip opposite the key — carves metallic silhouettes
    addPanel([-8, -11, -13], [22, 7], [2.4, 4.0, 6.2]);
    // Overhead grazing specular bar — puts sleek light rolls across top armor
    addPanel([0, 17, -4], [24, 4.5], [3.4, 4.0, 5.2]);
    // Starboard cool fill card — prevents shadow flank from reading flat
    addPanel([16, 2, -6], [12, 8], [1.6, 2.2, 3.2]);
    // Port warm industrial bounce card — adds warm/cool metallic split
    addPanel([-15, -3, 7], [14, 7], [2.2, 1.45, 0.92]);
    // Subtle nadir bounce — gives hull undersides metallic form
    addPanel([0, -16, 4], [22, 16], [0.9, 0.72, 0.52]);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.025);
    envTexture = rt.texture;

    for (const item of disposables) item.dispose();
    pmrem.dispose();
  });
  return envTexture;
}

/**
 * Apply the shared 360-degree HDR ship reflection environment to `scene`
 * without changing the visible background. Sets `scene.environmentIntensity`
 * from `SHIP_LIGHT_RIG`. Cached per renderer; safe no-op on headless stubs.
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 */
export function applyShipLighting(renderer, scene) {
  if (!renderer || !scene || typeof renderer.getContext !== 'function') return;
  let texture = environments.get(renderer);
  if (!texture) {
    try {
      texture = buildSpaceStudioEnvironment(renderer);
      if (texture) environments.set(renderer, texture);
    } catch (error) {
      console.error('Ship reflection rig build failed', error);
      return;
    }
  }
  if (texture) {
    scene.environment = texture;
    scene.environmentIntensity = SHIP_LIGHT_RIG.environmentIntensity;
  }
}

/**
 * Dispose any previously cached PMREM environment texture for `renderer` and
 * rebuild `scene.environment` synchronously (used after WebGL context loss).
 *
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.Scene} scene
 */
export function rebuildShipLighting(renderer, scene) {
  if (!renderer || !scene || typeof renderer.getContext !== 'function') return;
  const cached = environments.get(renderer);
  const current = scene.environment;
  if (cached) {
    environments.delete(renderer);
    try { cached.dispose?.(); } catch { /* ignore stale GL handle */ }
  }
  if (current && current !== cached) {
    try { current.dispose?.(); } catch { /* ignore stale GL handle */ }
  }
  scene.environment = null;
  applyShipLighting(renderer, scene);
}
