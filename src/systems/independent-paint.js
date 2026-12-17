import { RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

// One tile shared by the ships and dockyard. The metal, base pigment and
// patch colours are carried by the meshes, including in headless previews.
let paint;
export function independentPaintMap() {
  if (typeof Image === 'undefined' || typeof document === 'undefined' || !document.createElementNS) return null;
  if (!paint) {
    paint = withoutGlobalRandom(() => new TextureLoader().load('/assets/independent-wear.png'), 0x494e4450);
    paint.colorSpace = SRGBColorSpace;
    paint.flipY = false;
    paint.userData.shared = true;
    paint.wrapS = paint.wrapT = RepeatWrapping;
    paint.repeat.set(16, 16);
  }
  return paint;
}
