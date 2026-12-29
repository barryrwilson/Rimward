// The Commonyard. Seven clear arrival decks frame the stationary upper
// village, while the orchard galleries turn on their own hub underneath.
import * as THREE from 'three';
import { buildFreeholdPlace } from '../freehold-places.js';

export const freeholdStation = {
  mount(def, scheme) {
    const field = buildFreeholdPlace('station');
    field.group.name = 'common-yard';
    field.group.scale.setScalar(1.2);
    const group = new THREE.Group();
    group.name = 'freehold-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [-0.62, 0.44, 1];
    group.add(field.group);
    const beaconMat = new THREE.MeshBasicMaterial({ color: scheme.beacon });
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('farm-ring'),
      lightMat: field.materials.get('light'),
      beaconMat,
    };
  },
};
