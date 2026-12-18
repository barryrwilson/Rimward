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
  const bgScene = opts.bgScene || null;
  const bgCamera = opts.bgCamera || null;
  const tunnel = opts.tunnel || null;
  const hasDualPass = !!(bgScene && bgCamera);

  const isContextLost = () => {
    try { return !!renderer?.getContext?.()?.isContextLost?.(); } catch { return false; }
  };

  const renderDirect = () => {
    if (isContextLost()) return;
    const prevAutoClear = renderer.autoClear;
    if (!hasDualPass) {
      if (tunnel && tunnel.active) {
        renderer.autoClear = false;
        renderer.clear(true, true, true);
        renderer.render(scene, camera);
        renderer.clearDepth();
        renderer.render(tunnel.scene, tunnel.camera);
        renderer.autoClear = prevAutoClear;
      } else {
        renderer.render(scene, camera);
      }
      return;
    }
    renderer.autoClear = false;
    renderer.clear(true, true, true);
    renderer.render(bgScene, bgCamera);
    renderer.clearDepth();
    renderer.render(scene, camera);
    if (tunnel && tunnel.active) {
      renderer.clearDepth();
      renderer.render(tunnel.scene, tunnel.camera);
    }
    renderer.autoClear = prevAutoClear;
  };

  const fallback = {
    enabled: false,
    render: renderDirect,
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
          // Each scene uses its own depth test and clears depth before drawing.
          // Transit, bloom and output sample only color. Keep MSAA depth in the
          // renderbuffer and skip its unused single-sample copy on both targets.
          resolveDepthBuffer: false,
        },
      );

      composer = new EffectComposer(renderer, renderTarget);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);

      if (hasDualPass) {
        const bgPass = new RenderPass(bgScene, bgCamera);
        bgPass.clear = true;
        bgPass.clearDepth = true;
        composer.addPass(bgPass);

        const mainPass = new RenderPass(scene, camera);
        mainPass.clear = false;
        mainPass.clearDepth = true;
        composer.addPass(mainPass);
      } else {
        const renderPass = new RenderPass(scene, camera);
        composer.addPass(renderPass);
      }

      if (tunnel && tunnel.renderPass) {
        composer.addPass(tunnel.renderPass);
      }

      if (opts.transitPass) {
        composer.addPass(opts.transitPass);
      }

      const baseBloomStrength = opts.strength ?? BLOOM_TUNING.strength;
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        baseBloomStrength,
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
      baseBloomStrength: opts.strength ?? BLOOM_TUNING.strength,
      render() {
        if (isContextLost()) return;
        composer.render();
      },
      setSize(width, height) {
        if (isContextLost()) return;
        if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) return;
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
