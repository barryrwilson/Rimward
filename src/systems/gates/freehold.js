// Orchard Crossing. The main ring stays still and two concentric rows of
// guide lights turn in opposite directions clear of the transit cylinder.
import { GATE_VISUAL_SCALE } from '../../game/gate-scale.js';
import { buildFreeholdPlace } from '../freehold-places.js';

export const freeholdGate = {
  id: 'freehold',
  mount(group) {
    const field = buildFreeholdPlace('gate');
    field.group.name = 'orchard-crossing';
    field.group.scale.setScalar(GATE_VISUAL_SCALE);
    group.add(field.group);
    // Both tiers share immutable geometry. Only this gate's materials
    // are released as it leaves the system.
    return {
      hull: field.group,
      field,
      updateLod: field.updateLod,
      disposeMats: [...field.materials.values()],
      disposeGeos: [],
    };
  },
};
