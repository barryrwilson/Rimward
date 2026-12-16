import { createPlaceBuilder } from './rigged-places.js';
import { bakeVeridianSculpt } from './veridian-sculpts.js';
import { veridianPaintMap } from './veridian-paint.js';

export const buildVeridianPlace = createPlaceBuilder({
  faction: 'veridian',
  bake: bakeVeridianSculpt,
  paintMap: veridianPaintMap,
  emissive: 0x263131,
  poseFor,
}, 0x76657269);

const { sin, cos } = Math;
function poseFor(kind, p, joints) {
  switch (kind) {
    case 'station':
      return (f) => {
        p.SurveyHead0.rotation.y = -0.595 + 2 * f;
        p.SurveyHead1.rotation.y = -0.595 - f;
        p.OreIndexer.rotation.y = -f;
        const s = (0.5 - 0.5 * cos(f * 2 + 0.84)) ** 1.65;
        p.PilotLaunch.position.z = -7.56 - 3.382 * s;
        p.PilotLaunch.position.y = -0.566 - 0.428 * s;
        p.PilotLaunch.rotation.x = 0.105 * s;
      };
    case 'gate': {
      const waves = joints.map(({ name }) => p[name]);
      return (f) => {
        for (let j = 0; j < waves.length; j++) {
          const a = waves[j],
            i = j % 4;
          const k = 0.5 + 0.5 * sin(f * 4 - i * 1.16);
          a.position.z = 0.085 + 0.357 * i + 0.199 * k;
          a.scale.setScalar(0.194 + 0.223 * i + 0.197 * k);
        }
      };
    }
    case 'wreck':
      return (f) => {
        for (let i = 0; i < joints.length; i++) {
          const { name, position, phase } = joints[i],
            a = p[name];
          a.position.set(
            position.x + 0.227 * sin(f + phase),
            position.y + 0.366 * cos(f + phase),
            position.z + 0.462 * sin(f + phase),
          );
          a.rotation.set(
            phase + f * ((i % 3) - 1),
            phase * 0.576 + f * (i % 2 ? 1 : -1),
            phase + 0.35 * cos(f + phase),
          );
        }
      };
    case 'beacon':
      return (f) => {
        p.DishAzimuth.rotation.y = 2.28 + f;
        p.OpticalSweep.rotation.y = 3.842 - f * 4;
        p.ElevationB.rotation.x = -0.123 + 0.376 * sin(3 * f);
        p.ElevationA.rotation.x = -0.124 + 0.392 * cos(3 * f);
      };
    case 'monument':
      return (f) => {
        p.Meridian.rotation.y = 0.417 + f;
        p.Calibration.rotation.y = -0.614 - f * 2;
      };
    case 'anomaly':
      return (f) => {
        p.InnerBridle.rotation.set(0.21 * cos(f), f * 2, 0.12 * sin(f));
        p.Inclusion.rotation.set(0.214 * sin(f * 2), -f * 3, 0.317 * cos(f));
        p.OreDrift.rotation.set(-f, f * 2, 0.17);
        p.Diffraction.rotation.set(-0.411, f * 2, f);
      };
  }
}
