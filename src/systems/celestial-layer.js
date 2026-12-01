/**
 * Dual-camera Scaled Space registry (zero new fields on ctx).
 *
 * Keeps celestial backdrops (starfield skybox, colossal low-orbit hero planet,
 * moons, rings, distant star) in an isolated Three.js scene rendered behind
 * the playable 1:1 world before depth clear. Camera rotation and FOV match the
 * main camera identically; translation is scaled by `parallax` (default 0.002)
 * so celestial giants exhibit subtle, believable 3D orbital parallax without
 * float-precision loss or long travel times.
 *
 * Headless test contexts that never call attachCelestialLayer() receive null
 * from getCelestialLayer() and fall back cleanly to ctx.scene.
 */

const LAYERS = new WeakMap();

export const DEFAULT_CELESTIAL_PARALLAX = 0.002;

/** Register a dual-camera scaled-space layer for a live ctx. */
export function attachCelestialLayer(ctx, layer) {
  if (!ctx || !layer) return;
  LAYERS.set(ctx, layer);
}

/** Look up the registered scaled-space layer for ctx, or null when headless. */
export function getCelestialLayer(ctx) {
  return ctx ? (LAYERS.get(ctx) || null) : null;
}

/**
 * Sync the celestial camera's orientation, scaled position, and lens to the
 * main gameplay camera. Allocation-free; safe to call every frame.
 */
export function syncCelestialCamera(ctx) {
  const layer = getCelestialLayer(ctx);
  if (!layer || !layer.camera || !ctx?.camera) return;
  const mainCam = ctx.camera;
  const bgCam = layer.camera;
  const p = Number.isFinite(layer.parallax) ? layer.parallax : DEFAULT_CELESTIAL_PARALLAX;
  bgCam.quaternion.copy(mainCam.quaternion);
  bgCam.position.copy(mainCam.position).multiplyScalar(p);
  if (bgCam.fov !== mainCam.fov || bgCam.aspect !== mainCam.aspect) {
    bgCam.fov = mainCam.fov;
    bgCam.aspect = mainCam.aspect;
    bgCam.updateProjectionMatrix();
  }
}
