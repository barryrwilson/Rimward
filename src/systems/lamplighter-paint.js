import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

export const LAMPLIGHTER = Object.freeze({
  yellow: 0xffbf2b, honey: 0xe48916, carbon: 0x222630, steel: 0x637483,
  blue: 0x2963b4, ivory: 0xeee5cc, glass: 0x5699ff, lamp: 0xffbe54,
});

// Worn seams, countersunk fasteners and dragged scuffs in the enamel.
// Keep the paint neutral so the same map works on the blue workshop
// recesses, the bare steel ribs and both liveries' coloured panels.
let paint;
export function lamplighterPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(makePaint, 0x4c414d50);
  return paint;
}

function makePaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c?.fillRect || !c?.createLinearGradient) return null;
  c.fillStyle = '#717171';
  c.fillRect(0, 0, 512, 512);
  for (const x of [0, 256]) {
    for (const y of [0, 128, 256, 384]) {
      const steel = c.createLinearGradient(x, y, x, y + 128);
      steel.addColorStop(0, '#fff');
      steel.addColorStop(.06, '#eaeaea');
      steel.addColorStop(.78, Math.random() < .24 ? '#ddd' : '#fafafa');
      steel.addColorStop(1, '#bdbdbd');
      c.fillStyle = steel;
      c.fillRect(x + 1, y + 1, 254, 126);
      for (const u of [x + 8, x + 242]) {
        for (const v of [y + 8, y + 114]) {
          c.fillStyle = '#fff';
          c.fillRect(u, v + 2, 5, 5);
          c.fillStyle = '#888';
          c.fillRect(u, v, 5, 5);
        }
      }
      for (let i = 0; i < 360; i++) {
        const scuff = Math.random() ** 3 * 64;
        c.fillStyle = i % 3 ? '#26262624' : '#ffffff76';
        c.fillRect(x + Math.random() * 243, y + (i % 2 ? scuff : 126 - scuff), 1 + Math.random() * 12, 1.8);
      }
    }
  }
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  map.userData.shared = true;
  return map;
}
