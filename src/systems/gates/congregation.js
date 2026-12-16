import { BORE_RADIUS, GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildCongregationPlace } from '../congregation-places.js';

export const congregationGate = {
  id: 'congregation',
  transitTint: { beacon: 0xdadfff, glow: 0x8a7bd8 },
  mount(group) {
    const field = buildCongregationPlace('gate');
    field.group.name = 'shrine-well';
    const scale = BORE_RADIUS / 3.2;
    field.group.scale.set(scale, scale, 4 * GATE_VISUAL_SCALE);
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
