// Blender's stationary and moving components use the same bind space.
// Motion axes and periods come from the editable assets (24 fps).
import * as T from 'three';
import { createPlaceBuilder, readPlaceTier } from './rigged-places.js';

const builders = new WeakMap();
export function buildHollowPlace(kind, template) {
  let build = builders.get(template);
  if (!build) {
    const { movement } = template.scene.getObjectByName('near').userData;
    build = createPlaceBuilder({
      faction: 'hollow',
      bake: (_, far) => readPlaceTier(template.scene.getObjectByName(far ? 'far' : 'near')),
      paintMap: () => null, // The packed ceramic surface was sampled into vertex colours.
      emissive: 0x484157,
      radii: { station: 32, gate: 60, wreck: 35, beacon: 48, monument: 46, anomaly: 25 },
      poseFor(_, pivots, joints) {
        if (!movement) return () => {};
        const axis = new T.Vector3().fromArray(movement.axis).normalize();
        const pivot = pivots[joints[0].name];
        const amplitude = movement.degrees * Math.PI / 180;
        return phase => {
          const seconds = phase * 24 / (2 * Math.PI);
          const angle = movement.speed ? seconds * movement.speed
            : amplitude * Math.sin(seconds * 2 * Math.PI * 24 / movement.frames);
          pivot.quaternion.setFromAxisAngle(axis, angle);
        };
      },
    }, 0x52454143);
    builders.set(template, build);
  }
  const place = build(kind);
  if (kind === 'anomaly') {
    // Reproduce the Blender facing mask on the actual interference shell.
    // A flat additive disc obscures the void stone and diffraction lines.
    const shell = place.materials.get('field');
    shell.side = T.FrontSide;
    shell.onBeforeCompile = shader => {
      shader.vertexShader = 'varying float limb;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         float facing = abs(dot(normalize(normalMatrix * normal), normalize(mvPosition.xyz)));
         limb = 0.12 + 0.86 * pow(max(0.0, 1.0 - facing), 3.1);`);
      shader.fragmentShader = 'varying float limb;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>', 'diffuseColor.a *= limb;\n#include <opaque_fragment>');
    };
  }
  // Light-only signals share the motion clock and survey dimming. Leave
  // the boundary stones entirely still. A pause never advances the clock.
  if (kind === 'wreck' || kind === 'beacon' || kind === 'anomaly') {
    const period = kind === 'anomaly' ? 2742 / (11 * 24) : 10;
    const { animate, power } = place;
    let time = 0, last = 0;
    place.animate = (elapsed, reduced) => {
      if (!Number.isFinite(elapsed)) return;
      animate(elapsed, reduced);
      if (!reduced) time += Math.max(0, elapsed - last);
      last = elapsed;
      const level = power.value * (1 + .31 * Math.sin(time * 2 * Math.PI / period));
      place.materials.get('light').color.setScalar(level);
      const shell = place.materials.get('field');
      if (shell) shell.opacity = level * .83;
    };
  }
  return place;
}

// A station tunes the six peripheral aerials to local traffic. Keep the
// mast sockets fixed, and never edit the geometry shared by other visits.
export function tuneArray(group, seed) {
  for (const tier of group.children) {
    const mesh = tier.getObjectByName('station-paint');
    const geometry = mesh.geometry.clone();
    const { position } = geometry.attributes;
    const { aerials } = geometry.userData.fittings;
    aerials.forEach(([start, end], i) => {
      const travel = ((seed >>> (i * 5)) & 31) / 12 - .65;
      for (let j = start; j < end; ++j) {
        if (position.getY(j) > 26) position.setY(j, position.getY(j) + travel);
      }
    });
    geometry.userData = { fittings: { aerials } };
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    mesh.geometry = geometry;
  }
}
