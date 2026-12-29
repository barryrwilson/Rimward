import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

export const ASSEMBLY = Object.freeze({
  ivory: 0xe3dcc9, chalk: 0xf7f1df, sand: 0xb8ac94, orange: 0xe17b35, rust: 0xb14a22,
  carbon: 0x1d2734, ink: 0x0c1420, steel: 0x455267, silver: 0x98a8b0,
  teal: 0x35dacf, lens: 0x087f88, ice: 0xaffff1,
});

let paint;
export function assemblyPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(makePaint, 0x41534d42);
  return paint;
}

// Different generations of the same enamelled access plate. Small chips
// gather around the edges where the service clamps seat.
function makePaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c?.fillRect || !c?.createLinearGradient) return null;
  c.fillStyle = '#787878';
  c.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 128) {
    for (let y = 0; y < 512; y += 256) {
      const plate = c.createLinearGradient(x, y, x + 125, y + 10);
      plate.addColorStop(0, '#bbb');
      plate.addColorStop(.14, '#ddd');
      plate.addColorStop(.6, Math.random() < .33 ? '#e6e6e6' : '#fafafa');
      plate.addColorStop(1, '#ccc');
      c.fillStyle = plate;
      c.fillRect(x + 1, y + 2, 126, 253);
      for (const u of [x + 8, x + 116]) {
        for (const v of [y + 9, y + 242]) {
          c.fillStyle = '#fafafa';
          c.fillRect(u, v, 4, 6);
          c.fillStyle = '#777';
          c.fillRect(u, v, 4, 4);
        }
      }
      for (let i = 0; i < 600; i++) {
        const offset = Math.random() ** 3 * 64;
        c.fillStyle = i % 3 ? '#36363620' : '#ffffff60';
        c.fillRect(x + (i % 2 ? offset : 126 - offset), y + Math.random() * 256, 1.6, 1 + Math.random() * 6);
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.userData.shared = true;
  return texture;
}
