import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

export const CONGREGATION = Object.freeze({
  midnight: 0x1d1e2d, indigo: 0x2b3264, steel: 0x495471, silver: 0xa8b0b8,
  trim: 0xd7bd97, amber: 0xd8a25a, candle: 0xffe2ab,
  iris: 0x48426f, violet: 0x8a7bd8, pearl: 0xb8bffc,
});

// Staggered, folded sheets of rolled metal. Fine abrasion runs along the
// folds. Keep the map neutral so the same finish works on silver and navy.
let paint;
export function congregationPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(makePaint, 0x53484f52);
  return paint;
}

function makePaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c?.createLinearGradient || !c?.fillRect) return null;
  for (let i = 0; i < 16; i++) {
    const x = i * 32;
    const metal = c.createLinearGradient(x, 0, x + 32, 0);
    metal.addColorStop(0, '#757575');
    metal.addColorStop(.07, '#fff');
    metal.addColorStop(.18, '#dadada');
    metal.addColorStop(.84, '#eee');
    metal.addColorStop(1, '#bcbcbc');
    c.fillStyle = metal;
    c.fillRect(x, 0, 32, 512);
    for (let y = (i % 3) * 32; y < 512; y += 128) {
      c.fillStyle = '#777';
      c.fillRect(x, y, 32, 2);
      c.fillStyle = '#fff';
      c.fillRect(x, y + 2, 32, 1);
      for (const dx of [5, 25]) c.fillRect(x + dx, y + 5, 2, 2);
    }
  }
  for (let i = 0; i < 3200; i++) {
    c.fillStyle = i % 3 ? '#ffffff22' : '#12121216';
    c.fillRect(Math.random() * 512, Math.random() * 512, 1, 4 + Math.random() * 26);
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.userData.shared = true;
  return texture;
}
