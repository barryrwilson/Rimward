import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

export const LEDGER = Object.freeze({
  iron: 0x58585c, dark: 0x2f3037, steel: 0x848188, red: 0xad3029, oxide: 0x762320,
  copper: 0xb27148, brass: 0xc69869, amber: 0xff9c39, hot: 0xffdf96, bone: 0xd8c6ad,
});

// Each plate gets the same worn edges. Colour and alloy vary per plate.
// Keep the finish on the shared map so distant levels can shed the hardware.
let paint;
export function redledgerPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(makePaint, 0x5245444c);
  return paint;
}

function makePaint() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c?.getImageData || !c?.putImageData || !c?.createLinearGradient || !c?.rotate) return null;
  const rand = Math.random;
  c.fillStyle = '#e6e5e3';
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1800; i++) {
    c.fillStyle = 'rgba(80,51,42,' + rand() * 0.16 + ')';
    c.fillRect(rand() * 512, rand() * 512, 3 + rand() ** 3 * 76, 1 + rand() * 16);
  }
  for (let i = 0; i < 4; i++) {
    c.translate(512, 0);
    c.rotate(Math.PI / 2);
    const border = c.createLinearGradient(0, 0, 0, 54);
    border.addColorStop(0, '#171519');
    border.addColorStop(0.091, '#59423b');
    border.addColorStop(0.119, '#fff8ea');
    border.addColorStop(0.145, '#fff8ea');
    border.addColorStop(0.19, 'rgba(73,32,20,.22)');
    border.addColorStop(1, 'rgba(88,45,19,0)');
    c.fillStyle = border;
    c.fillRect(0, 0, 512, 54);
    for (let j = 0; j < 380; j++) {
      const x = rand() * 512, y = 5 + rand() ** 4 * 133;
      c.fillStyle = j % 2 ? '#fffaf3' : 'rgba(57,37,24,.56)';
      c.fillRect(x, y, 1 + rand() * 10, 2 + rand() ** 4 * 42);
    }
    // Heat discolouration and short arcs of broken weld around the rim.
    for (let j = 0; j < 25; j++) {
      const x = rand() * 480;
      c.fillStyle = 'rgba(32,24,19,.43)';
      c.fillRect(x, 2, 31, 12);
      for (let k = 0; k < 6; k++) {
        c.fillStyle = k % 2 ? '#fffce3' : '#aea596';
        c.fillRect(x + k * 5, 2 + rand() * 6, 4, 5 + rand() * 9);
      }
    }
    for (const x of [28, 164, 348, 484]) {
      c.fillStyle = '#262124';
      c.fillRect(x - 10, 20, 20, 18);
      c.fillStyle = '#fff8eb';
      c.fillRect(x - 7, 24, 13, 10);
    }
  }
  const pixels = c.getImageData(0, 0, 512, 512);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (rand() - 0.46) * 59;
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
