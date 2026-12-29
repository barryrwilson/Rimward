// Iron Bastion. The watch array alone turns above the parade court.
import * as THREE from 'three';
import { buildFerrousPlace } from '../ferrous-places.js';

export const ferrousStation = {
  mount(def, scheme) {
    const field = buildFerrousPlace('station');
    field.group.name = 'iron-bastion';
    field.group.scale.setScalar(2.5);
    const group = new THREE.Group();
    group.name = 'ferrous-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [.64, .53, 1];
    group.add(field.group);
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('Watch'),
      lightMat: field.materials.get('light'),
      beaconPosition: [0, 28, 0],
      beaconMat: new THREE.MeshBasicMaterial({ color: scheme.beacon }),
    };
  },
};
