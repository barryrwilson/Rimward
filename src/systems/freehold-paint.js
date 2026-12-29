import * as T from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

let paint;
export function freeholdPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(enamel, 0xafa23c4f);
  return paint;
}

// A thin enamel, with rain marks, nicks and scuffs concentrated near plate edges.
function enamel() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const c = cv.getContext('2d');
  if (!c?.getImageData || !c?.putImageData || !c?.createLinearGradient || !c?.save || !c?.rotate) return null;
  let seed = 516;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  c.fillStyle = '#fcfaf7';
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 520; i++) {
    c.fillStyle = 'rgba(62,44,28,' + random() * 0.065 + ')';
    c.fillRect(512 * random(), 512 * random(), random() * 4, random() * 65);
  }
  for (let i = 0; i < 1400; i++) {
    const edge = random() ** 4 * 220;
    const x = random() < 0.5 ? edge : 511 - edge;
    c.fillStyle = 'rgba(46,39,34,' + random() * 0.65 + ')';
    if (i % 2) c.fillRect(x, 512 * random(), random() * 3.3, random() * 2.2);
    else c.fillRect(512 * random(), x, random() * 2.5, random() * 3.1);
  }
  for (let n = 0; n < 410; n++) {
    let x = 512 * random(),
      y = random() ** 3 * 165;
    c.save();
    c.translate(256, 256);
    c.rotate((n % 4) * Math.PI * 0.5);
    c.translate(-256, -256);
    for (let j = 0; j < 14; j++) {
      const s = random() ** 3 * 8;
      c.fillStyle = 'rgba(63,47,38,' + (0.09 + random() * 0.45) + ')';
      c.fillRect(x + random() * 8, y + random() * 6, s, s * 0.47);
    }
    c.restore();
  }
  for (let i = 0; i < 4; i++) {
    c.save();
    c.translate(256, 256);
    c.rotate((i * Math.PI) / 2);
    c.translate(-256, -256);
    const g = c.createLinearGradient(0, 0, 0, 44);
    g.addColorStop(0, 'rgba(38,28,19,.4)');
    g.addColorStop(0.24, 'rgba(60,37,22,.13)');
    g.addColorStop(1, 'rgba(58,40,27,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 44);
    c.restore();
  }
  const pixels = c.getImageData(0, 0, 512, 512);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const delta = (random() - 0.58) * 37;
    for (let j = 0; j < 3; j++) pixels.data[i + j] += delta;
  }
  c.putImageData(pixels, 0, 0);
  const tex = new T.CanvasTexture(cv);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.userData.shared = true;
  return tex;
}
