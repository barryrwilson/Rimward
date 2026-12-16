import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

export const FERROUS = Object.freeze({
  iron: 0x727985, steel: 0xabb2bc, dark: 0x242a34, red: 0x8e2126, brass: 0xc99b56,
});

// The fleet, station and outposts use the same machined plates. The
// grayscale finish lets the underlying recognition stripes keep their hue.
let paint;
export function ferrousPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(makePaint, 0x46455252);
  return paint;
}

function makePaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c?.getImageData || !c?.putImageData || !c?.createLinearGradient || !c?.rotate) return null;
  const rand = Math.random;
  function stripe(color, x, y, width, height) {
    c.fillStyle = color;
    c.fillRect(x, y, width, height);
  }
  stripe('#eee', 0, 0, 512, 512);
  // A brushed face, mill marks and recessed access covers.
  for (let i = 0; i < 2400; i++) {
    stripe('rgba(30,30,30,.08)', 512 * rand(), 512 * rand(), 155 * rand(), 0.4 + rand());
  }
  for (let i = 0; i < 4; i++) {
    c.translate(512, 0);
    c.rotate(Math.PI / 2);
    const edge = c.createLinearGradient(0, 0, 0, 32);
    edge.addColorStop(0, '#424242');
    edge.addColorStop(.11, '#888');
    edge.addColorStop(.15, '#fff');
    edge.addColorStop(.21, '#fff');
    edge.addColorStop(.28, '#c0c0c0');
    edge.addColorStop(1, 'rgba(150,150,150,0)');
    stripe(edge, 0, 0, 512, 32);
    for (let j = 0; j < 110; j++) {
      stripe(j % 2 ? '#fff' : '#999', rand() * 512, 5 + rand() ** 3 * 35, 1 + 5 * rand(), 2 + 12 * rand() ** 4);
    }
    for (const x of [22, 100, 412, 490]) {
      stripe('#6e6e6e', x - 4, 15, 8, 8);
      stripe('#fff', x - 3, 18, 6, 5);
    }
    stripe('#b0b0b0', 146, 5, 220, 33);
    stripe('#fff', 148, 6, 216, 31);
    stripe('#dbdbdb', 148, 6, 216, 29);
    for (let j = 0; j < 6; j++) stripe('#959595', 161 + j * 8, 13, 5, 14);
  }
  const pixels = c.getImageData(0, 0, 512, 512);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (rand() - .5) * 40;
    for (let j = 0; j < 3; j++) pixels.data[i + j] += grain;
  }
  c.putImageData(pixels, 0, 0);
  const map = new CanvasTexture(canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  map.userData.shared = true;
  return map;
}
