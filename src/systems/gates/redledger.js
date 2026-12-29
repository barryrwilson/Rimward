// The toll keep and inspection piers stay outside the transit bore.
import { BORE_RADIUS, GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildRedledgerPlace } from '../redledger-places.js';

export const redledgerGate = {
  id: 'redledger',
  mount(group) {
    const field = buildRedledgerPlace('gate');
    field.group.name = 'tribute-crossing';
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
