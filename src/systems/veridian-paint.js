import * as THREE from 'three';
import { withoutGlobalRandom } from '../game/random-scope.js';

// The fleet and its installations share one brushed finish. Neither the
// paint generator nor Three's texture UUIDs may consume world randomness.
let paint, coating;
export function veridianPaintMap() {
  if (typeof document === 'undefined') return null;
  if (paint === undefined) paint = withoutGlobalRandom(brushed, 0x56455249);
  return paint;
}

export function veridianOpticMap() {
  if (typeof document === 'undefined') return null;
  if (coating === undefined) coating = withoutGlobalRandom(polarized, 0x4f505449);
  return coating;
}

function texture(canvas) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  map.userData.shared = true;
  return map;
}

function rotateEdge(c, i) {
  c.save();
  c.translate(256, 256);
  c.rotate(i * Math.PI / 2);
  c.translate(-256, -256);
}

// Short grind marks under a thin oxide coat, with polished plate edges.
function brushed() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 512;
  const c = cv.getContext('2d');
  if (!c?.getImageData || !c?.putImageData || !c?.createLinearGradient || !c?.save || !c?.rotate) return null;
  let seed = 7013;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  c.fillStyle = '#f8f8f6';
  c.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 13500; j++) {
    const x = 512 * random(), y = 512 * random();
    c.fillStyle = 'rgba(31,36,37,' + (0.013 + random() * 0.045) + ')';
    c.fillRect(x, y, random() ** 3 * 137 + 3, 0.3 + random() * 0.85);
  }
  for (let i = 0; i < 4; i++) {
    rotateEdge(c, i);
    const g = c.createLinearGradient(0, 0, 0, 51);
    g.addColorStop(0, 'rgba(255,255,240,.92)');
    g.addColorStop(0.032, 'rgba(40,34,31,.32)');
    g.addColorStop(0.1, 'rgba(31,37,37,.14)');
    g.addColorStop(1, 'rgba(49,54,57,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 512, 51);
    for (let j = 0; j < 115; j++) {
      const x = 512 * random(), y = random() ** 3 * 38;
      c.fillStyle = 'rgba(33,30,20,' + random() * 0.30 + ')';
      c.fillRect(x, y, random() * 1.8, 1 + random() * 3.1);
      c.fillStyle = 'rgba(255,255,236,.68)';
      c.fillRect(x, y + 2, random() * 6, random() * 1.2);
    }
    c.restore();
  }
  // Etched service seam and flush twist locks.
  for (let j = 0; j < 4; j++) {
    rotateEdge(c, j);
    c.fillStyle = 'rgba(16,21,24,.46)';
    c.fillRect(27, 17, 458, 1.6);
    c.fillStyle = 'rgba(255,255,255,.92)';
    c.fillRect(26, 18.6, 458, 2);
    for (const x of [50, 250, 462]) {
      c.fillStyle = 'rgba(19,28,31,.55)';
      c.fillRect(x - 12, 15.3, 24, 5);
      c.fillStyle = 'rgba(220,220,204,.88)';
      c.fillRect(x - 9, 16, 18, 2.5);
    }
    c.restore();
  }
  const pixels = c.getImageData(0, 0, 512, 512);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const delta = (random() - 0.5) * 27;
    for (let j = 0; j < 3; j++) pixels.data[i + j] += delta;
  }
  c.putImageData(pixels, 0, 0);
  const map = texture(cv);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

function polarized() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c = cv.getContext('2d');
  if (!c?.createLinearGradient || !c?.fillRect) return null;
  const shade = c.createLinearGradient(0, 256, 88, -10);
  for (const [stop, color] of [
    [0, '#325d61'], [0.16, '#91afb3'], [0.25, '#e9f7ef'], [0.28, '#def3ed'],
    [0.3, '#a8d5db'], [0.47, '#72959a'], [0.68, '#385259'], [0.94, '#172e35'], [1, '#2e4044'],
  ]) shade.addColorStop(stop, color);
  c.fillStyle = shade;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = '#f3fff609';
  for (let i = 0; i < 170; i++) c.fillRect(0, i * 2, 512, 1);
  return texture(cv);
}
