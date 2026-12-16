import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

export const GILDED = Object.freeze({
  black: 0x151922, ceramic: 0x343c48, slate: 0x505966,
  ivory: 0xede1c7, pearl: 0xfff6de, gold: 0xd5ac61, bronze: 0x917246,
  turquoise: 0x50e2df, ice: 0xb5fffa, teal: 0x17626a,
});

// The small scales are enamel tiles set into much larger armour leaves.
// A grayscale glaze keeps the same relief visible on ceramic and on ivory.
let paint;
export function gildedPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(makePaint, 0x47494c44);
  return paint;
}

function makePaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c?.createLinearGradient || !c?.bezierCurveTo || !c?.stroke) return null;
  for (let j = -2; j < 16; j++) {
    const y = j * 32;
    const glaze = c.createLinearGradient(0, y, 0, y + 47);
    glaze.addColorStop(0, '#999');
    glaze.addColorStop(.35, '#e5e5e5');
    glaze.addColorStop(.82, '#fafafa');
    glaze.addColorStop(1, '#ccc');
    c.fillStyle = glaze;
    for (let i = -1; i < 9; i++) {
      const x = i * 64 + (j & 1) * 32;
      c.beginPath();
      c.moveTo(x - 32, y);
      c.lineTo(x + 32, y);
      c.bezierCurveTo(x + 32, y + 32, x + 28, y + 40, x, y + 47);
      c.bezierCurveTo(x - 28, y + 40, x - 32, y + 32, x - 32, y);
      c.strokeStyle = '#747474';
      c.lineWidth = 5;
      c.stroke();
      c.fill();
      c.strokeStyle = '#fff';
      c.lineWidth = 1;
      c.stroke();
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  texture.userData.shared = true;
  return texture;
}
