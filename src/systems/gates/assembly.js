import { BORE_RADIUS, GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildAssemblyPlace } from '../assembly-places.js';

export const assemblyGate = {
  id: 'assembly',
  transitTint: { beacon: 0xbdfff4, glow: 0x35dacf },
  mount(group) {
    const field = buildAssemblyPlace('gate');
    field.group.name = 'census-wheel';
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
