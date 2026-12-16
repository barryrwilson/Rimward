// The Bookkeeper. The main refinery turns about a horizontal axle.
import * as THREE from 'three';
import { buildRedledgerPlace } from '../redledger-places.js';

export const redledgerStation = {
  mount(def, scheme) {
    const field = buildRedledgerPlace('station');
    field.group.name = 'the-bookkeeper';
    field.group.scale.setScalar(2.5);
    const group = new THREE.Group();
    group.name = 'redledger-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [0.57, 0.29, 1];
    group.add(field.group);
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('Refinery'),
      lightMat: field.materials.get('light'),
      beaconPosition: [0, 21.75, 0],
      beaconMat: new THREE.MeshBasicMaterial({ color: scheme.beacon }),
    };
  },
};
