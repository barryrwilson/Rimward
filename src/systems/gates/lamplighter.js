import { GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildLamplighterPlace } from '../lamplighter-places.js';

export const lamplighterGate = {
  id: 'lamplighter',
  transitTint: { beacon: 0xffd686, glow: 0x589cff },
  mount(group) {
    const field = buildLamplighterPlace('gate');
    field.group.name = 'service-gantry';
    field.group.scale.setScalar(GATE_VISUAL_SCALE);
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
