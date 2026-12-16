import * as THREE from 'three';
import { buildCongregationPlace } from '../congregation-places.js';

export const congregationStation = {
  mount(def, scheme) {
    const field = buildCongregationPlace('station');
    field.group.name = 'pilgrim-sanctuary';
    field.group.scale.setScalar(2.5);
    const group = new THREE.Group();
    group.name = 'congregation-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [.53, .39, 1];
    group.add(field.group);
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('Procession'),
      lightMat: field.materials.get('light'),
      beaconPosition: [0, 24.5, 0],
      beaconMat: new THREE.MeshBasicMaterial({ color: scheme.beacon }),
    };
  },
};
