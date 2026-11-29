/**
 * Shared HDR Post-Processing — selective bloom + ACES Filmic OutputPass.
 *
 * Used by BOTH the live game renderer (main.js) and the Models Browser
 * (modelsbrowser.js) so ships, engine flares, windows, beacons, and suns read
 * identically in both views.
 *
 * Uses a HalfFloat MSAA WebGLRenderTarget on WebGL 2 so hardware antialiasing
 * is preserved and HDR radiances above 1.0 survive into UnrealBloomPass before
 * OutputPass applies renderer.toneMapping and SRGBColorSpace conversion.
 *
 * Falls back transparently to renderer.render(scene, camera) on headless test
 * stubs or WebGL 1 contexts without HalfFloat MSAA support.
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { withoutGlobalRandom } from '../game/random-scope.js';

export const BLOOM_TUNING = Object.freeze({
  threshold: 1.45, // selective HDR: keeps sunlit cream/white hulls crisp while blooming emissives/sun/flares
  strength: 0.28,  // crisp optical glow without washing out dark space
  radius: 0.42,    // tight halo around windows, nozzles, beacons, and stars
});

/**
 * Create a post-processing wrapper with { render(), setSize(w, h), dispose(), enabled }.
 */
export function createPostFx(renderer, scene, camera, opts = {}) {
  const fallback = {
    enabled: false,
    render() { renderer.render(scene, camera); },
    setSize() {},
    dispose() {},
  };

  if (!renderer || !scene || !camera) return fallback;
  if (!renderer.capabilities?.isWebGL2) return fallback;

  try {
    let composer = null;
    let renderTarget = null;
    let bloomPass = null;
    let outputPass = null;

    withoutGlobalRandom(() => {
      const size = new THREE.Vector2();
      renderer.getSize(size);
      const width = Math.max(1, Math.round(size.x || window.innerWidth || 1280));
      const height = Math.max(1, Math.round(size.y || window.innerHeight || 720));
      const pixelRatio = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;

      renderTarget = new THREE.WebGLRenderTarget(
        Math.max(1, Math.round(width * pixelRatio)),
        Math.max(1, Math.round(height * pixelRatio)),
        {
          type: THREE.HalfFloatType,
          samples: 4,
        },
      );

      composer = new EffectComposer(renderer, renderTarget);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);

      const renderPass = new RenderPass(scene, camera);
      composer.addPass(renderPass);

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        opts.strength ?? BLOOM_TUNING.strength,
        opts.radius ?? BLOOM_TUNING.radius,
        opts.threshold ?? BLOOM_TUNING.threshold,
      );
      composer.addPass(bloomPass);

      outputPass = new OutputPass();
      composer.addPass(outputPass);
    });

    return {
      enabled: true,
      composer,
      bloomPass,
      render() {
        composer.render();
      },
      setSize(width, height) {
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));
        const pr = renderer.getPixelRatio ? renderer.getPixelRatio() : 1;
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
        bloomPass.resolution.set(w, h);
      },
      dispose() {
        composer?.dispose?.();
        renderTarget?.dispose?.();
        bloomPass?.dispose?.();
        outputPass?.dispose?.();
      },
    };
  } catch (err) {
    console.warn('WebSim: HDR post-processing unavailable; falling back to direct render.', err);
    return fallback;
  }
}
