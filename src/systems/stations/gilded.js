// The observation gallery turns independently of the stationary auction halls.
import * as THREE from 'three';
import { buildGildedPlace } from '../gilded-places.js';

export const gildedStation = {
  mount(def, scheme) {
    const field = buildGildedPlace('station');
    field.group.name = 'auction-pavilion';
    field.group.scale.setScalar(2.5);
    const group = new THREE.Group();
    group.name = 'gilded-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [.52, .34, 1];
    group.add(field.group);
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('Rotunda'),
      lightMat: field.materials.get('light'),
      beaconPosition: [0, 24.5, 0],
      beaconMat: new THREE.MeshBasicMaterial({ color: scheme.beacon }),
    };
  },
};
