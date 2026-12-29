import * as THREE from 'three';
import { buildAssemblyPlace } from '../assembly-places.js';

export const assemblyStation = {
  mount(def, scheme) {
    const field = buildAssemblyPlace('station');
    field.group.name = 'probe-foundry';
    field.group.scale.setScalar(2.5);
    const group = new THREE.Group();
    group.name = 'assembly-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [.42, .37, 1];
    group.add(field.group);
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('Daughters'),
      lightMat: field.materials.get('light'),
      beaconPosition: [0, 24, 0],
      beaconMat: new THREE.MeshBasicMaterial({ color: scheme.beacon }),
    };
  },
};
