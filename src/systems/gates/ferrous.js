import { BORE_RADIUS, GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildFerrousPlace } from '../ferrous-places.js';

export const ferrousGate = {
  id: 'ferrous',
  transitTint: { beacon: 0xe3f2ff, glow: 0x71b2ff },
  mount(group) {
    const field = buildFerrousPlace('gate');
    field.group.name = 'sentinel-arch';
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
