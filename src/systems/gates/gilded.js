import { BORE_RADIUS, GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildGildedPlace } from '../gilded-places.js';

export const gildedGate = {
  id: 'gilded',
  transitTint: { beacon: 0xd8ffff, glow: 0x50e2df },
  mount(group) {
    const field = buildGildedPlace('gate');
    field.group.name = 'inspection-arch';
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
