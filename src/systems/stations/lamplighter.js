import * as THREE from 'three';
import { buildLamplighterPlace } from '../lamplighter-places.js';

export const lamplighterStation = {
  mount(def, scheme) {
    const field = buildLamplighterPlace('station');
    field.group.name = 'cable-reel';
    const group = new THREE.Group();
    group.name = 'lamplighter-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [.44, .36, 1];
    group.add(field.group);
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('Drum'),
      lightMat: field.materials.get('light'),
      beaconPosition: [0, 29, 0],
      beaconMat: new THREE.MeshBasicMaterial({ color: scheme.beacon }),
    };
  },
};
