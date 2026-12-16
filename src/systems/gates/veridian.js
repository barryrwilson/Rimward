// The six-sided assay gate has a fixed plaza and four non-solid refracting
// wavefronts on each face. Keep the plaza clear of both arrival points.
import { BORE_RADIUS, GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildVeridianPlace } from '../veridian-places.js';

export const veridianGate = {
  id: 'veridian',
  mount(group) {
    const field = buildVeridianPlace('gate');
    field.group.name = 'assay-crossing';
    const scale = BORE_RADIUS / 3.2;
    field.group.scale.set(scale, scale, 3.6 * GATE_VISUAL_SCALE);
    group.add(field.group);
    return {
      hull: field.group,
      field,
      updateLod: field.updateLod,
      disposeMats: [...field.materials.values()],
      disposeGeos: [],
    };
  },
};
