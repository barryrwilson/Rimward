// Veridian Spire. The assay drums and berths are stationary. The two
// receivers, ore carousel and pilot launch have independent drives.
import * as THREE from 'three';
import { buildVeridianPlace } from '../veridian-places.js';

export const veridianStation = {
  mount(def, scheme) {
    const field = buildVeridianPlace('station');
    field.group.name = 'veridian-spire';
    field.group.scale.setScalar(2.5);
    const group = new THREE.Group();
    group.name = 'veridian-station';
    group.position.fromArray(def.station.position);
    group.userData.previewDirection = [0.62, 0.44, -1];
    group.add(field.group);
    return {
      group,
      field,
      ringGroup: field.group.getObjectByName('OreIndexer'),
      lightMat: field.materials.get('light'),
      // The signal sits on the crown mast of the rear assay drum.
      beaconPosition: [-2.575, 17.2, 3.175],
      beaconMat: new THREE.MeshBasicMaterial({ color: scheme.beacon }),
    };
  },
};
