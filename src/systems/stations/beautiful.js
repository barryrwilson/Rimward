// The Cradle. The nineteen independently hinged shells open above the
// five docking arms. The hanging nursery below is visible on approach.
import * as THREE from 'three';
import { growPlace, mix, surfaceBuilder } from '../beautiful-places.js';
import { tagBreath, tagPulse, tagSway } from '../organic.js';

const { PI, sin, cos, abs, max } = Math;
const tau = 2 * PI;
const ivory = 0xffefd9,
  ice = 0x79f7ff,
  lilac = 0xb997df;
const heart = 0xffb764,
  deep = 0x392051;
const arch = (t) => max(0, sin(PI * t));
const radial = (a, r, y) => [sin(a) * r, y, cos(a) * r];

// Fluted nacre with a curled lip, recessed channels and a hot center vein.
// A shared geometry per whorl lets each valve flex around its own base.
function valve(level, distant = false) {
  const b = surfaceBuilder();
  const rows = distant ? 9 : 32,
    cols = distant ? 6 : 20;
  const reach = [22, 14, 6.5][level];
  const height = [10.8, 17, 21][level];
  const width = [8.7, 5.9, 3.65][level];
  const tint = [0xa8c9ef, 0xd3a8e8, 0xffc69b][level];
  b.sheet(
    (t, v) => {
      const u = 2 * v - 1,
        f = arch(t) ** 0.68;
      const flare = 0.14 + 0.86 * f;
      const radius = 1.5 + reach * (t + [0.12, 0.24, 0.52][level] * arch(t)) - (level === 2 ? 5 : 0) * t * t;
      const ridge = 0.32 * cos(6 * PI * u) + 0.65 * Math.exp(-u * u * 48);
      const r = radius - 2.45 * u * u * f + ridge * f;
      const y =
        height * (t * t * (0.82 - 0.3 * level) + t * (0.18 + 0.3 * level)) +
        [1.9, 0.7, 0.24][level] * sin(t * tau) +
        f * (2.9 * u * u - 0.48 * ridge);
      const twist = 0.67 * t - 0.14;
      const x = u * width * flare * (1 - 0.37 * t) + 0.58 * f * sin(2 * PI * t);
      return [x * cos(twist) + r * sin(twist), y, r * cos(twist) - x * sin(twist)];
    },
    (t, v) => {
      const u = abs(2 * v - 1);
      const rib = 0.5 + 0.5 * cos(6 * PI * u);
      const sheen = 0.16 + 0.63 * t + 0.18 * rib;
      const base = mix(deep, tint, sheen);
      if (u < 0.04) return mix(heart, ivory, t);
      if (u > 0.97) return ivory;
      return mix(base, ivory, 0.75 * t ** 3 + 0.28 * rib);
    },
    rows,
    cols,
  );
  const geo = b.geometry();
  const uv = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) uv.push(j / cols, i / rows);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

export function cradleCrown(veins) {
  const crown = new THREE.Group();
  crown.name = 'cradle-crown';
  crown.position.y = 3.2;
  const membrane = new THREE.MeshPhysicalMaterial({
    color: 0xd8c7e3,
    vertexColors: true,
    roughness: 0.36,
    metalness: 0.13,
    clearcoat: 0.37,
    clearcoatRoughness: 0.28,
    emissive: 0xafffff,
    emissiveMap: veins,
    emissiveIntensity: 0.23,
    transparent: true,
    opacity: 0.935,
    side: THREE.DoubleSide,
    depthWrite: true,
  });
  membrane.forceSinglePass = true;
  tagPulse(membrane, { base: 0.23, amp: 0.14, hz: 0.1, phase: 1.1 });
  const near = new THREE.Group(),
    far = new THREE.Group();
  far.userData.fieldTier = 1;
  far.visible = false;
  crown.add(near, far);
  const distant = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: 0xd8c7e3,
    side: THREE.DoubleSide,
    metalness: 0.13,
    roughness: 0.36,
  });
  const petals = [];
  for (const [level, count] of [7, 7, 5].entries()) {
    const geo = valve(level);
    const whorl = new THREE.InstancedMesh(valve(level, true), distant, count);
    far.add(whorl);
    for (let i = 0; i < count; i++) {
      const hinge = new THREE.Group();
      const j = sin(i * 4.93 + level);
      hinge.rotation.y = ((i + 0.48 * level) * tau) / count + 0.028 * j;
      const petal = new THREE.Mesh(geo, membrane);
      petal.rotation.x = 0.057 * j;
      petal.scale.setScalar(1 + 0.048 * j);
      tagSway(petal, {
        axis: 'x',
        amp: 0.116 - level * 0.026,
        hz: 0.085 + 0.02 * j,
        phase: i * 1.01 + level * 1.8,
      });
      hinge.add(petal);
      near.add(hinge);
      hinge.updateMatrix();
      petals.push({ hinge, petal, whorl, index: i });
    }
  }
  // animateOrganic drives the hinges even while the close model is hidden.
  // Keep instances in crown space so the crown's own spin and sway apply once.
  const pose = new THREE.Matrix4();
  function syncDistantPose() {
    for (const { hinge, petal, whorl, index } of petals) {
      petal.updateMatrix();
      whorl.setMatrixAt(index, pose.multiplyMatrices(hinge.matrix, petal.matrix));
    }
    for (const whorl of far.children) {
      whorl.instanceMatrix.needsUpdate = true;
      whorl.computeBoundingSphere();
    }
  }
  syncDistantPose();
  tagBreath(crown, { depth: 0.026, hz: 0.07 });
  tagSway(crown, { axis: 'x', amp: 0.034, hz: 0.05 });
  return {
    crown,
    setDetail(close) {
      if (!close) syncDistantPose();
      near.visible = close;
      far.visible = !close;
    },
  };
}

function nursery(b) {
  // Keep the scalloped rim below the moving decks. The last curl rises
  // steeply only after the hood has folded inward past the pads.
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) * tau) / 10;
    const s = i % 2 ? 1 : -1;
    const hood = (t, v) => {
      const u = v * 2 - 1,
        h = arch(t);
      const r = 2 + 12.2 * h ** 0.74 + 2 * t - 2 * u * u * h;
      return radial(
        a + 0.6 * t + 0.256 * u * (0.23 + 0.77 * h),
        r,
        -14 + 11.5 * t + 5.5 * t ** 14 + 2.25 * h * u * u + 0.22 * cos(6 * PI * u) * h,
      );
    };
    b.sheet(
      hood,
      (t, v) =>
        mix(
          mix(deep, lilac, 0.84 * t + 0.1 * cos(v * tau * 6)),
          ivory,
          0.77 * abs(2 * v - 1) ** 3 + 0.36 * arch(t),
        ),
      22,
      12,
    );
    b.tube(
      (t) => hood(t, 1),
      (t) => 0.1 + 0.24 * arch(t),
      ivory,
      23,
      6,
    );
    b.glow.tube((t) => hood(t, 0.1), 0.085, ice, 24, 4);
    // An upturned, forked rim cradles the arms instead of obscuring the pads.
    const fin = (t, v) => {
      const h = arch(t),
        w = 2 * v - 1;
      return radial(
        a + 0.45 * t + 0.14 * w * h,
        11 + 16 * t - 1.4 * h * w * w,
        -7 + 9 * t + 1.45 * h * w * w - 3.2 * h + 0.15 * cos(4 * PI * w) * h,
      );
    };
    b.sheet(fin, (t, v) => mix(mix(0x443074, 0x649fca, arch(v)), ivory, 0.88 * t), 17, 8);
    b.tube(
      (t) => fin(t, 0),
      (t) => 0.08 + 0.36 * arch(t),
      ivory,
      17,
      5,
    );
    b.glow.tube((t) => fin(t, 0.83), 0.098, ice, 17, 4);
    for (let j = 1; j < 6; j++) {
      const pos = fin(0.2 + j * 0.11, 1);
      b.glow.pearl(pos, [0.15, 0.28, 0.15], j % 3 ? ice : heart, 6);
    }
    const trail = (t) =>
      radial(a + 1.15 * t + 0.2 * sin(t * tau), 9 - 5 * t + 1.2 * sin(t * tau), -7 - (14 + 2 * s) * t);
    b.tube(
      trail,
      (t) => 0.1 + 0.52 * (1 - t),
      (t, v) => mix(0x745599, ivory, 0.5 + 0.47 * cos(tau * v)),
      21,
      6,
    );
    b.glow.pearl(trail(1), [0.28, 0.63, 0.28], ice, 8);
    // Five amber seed chambers hang from a collar of pale ribs.
    if (s === 1) continue;
    const pos = radial(a + 0.52, 13.6, -11.3);
    b.glow.pearl(
      pos,
      [2.2, 3.5, 2.2],
      (t, v) => mix(0xb74635, heart, 0.22 + 0.66 * arch(t) + 0.12 * cos(v * tau * 5)),
      16,
    );
    for (let k = 0; k < 5; k++) {
      b.tube(
        (t) => {
          const r = 2.52 * arch(t) ** 0.6,
            angle = (k * tau) / 5 + 0.75 * t;
          return [pos[0] + r * cos(angle), pos[1] + (t - 0.5) * 8, pos[2] + r * sin(angle)];
        },
        (t) => 0.15 + 0.32 * (1 - arch(t)),
        ivory,
        15,
        5,
      );
    }
  }
  // Central pollen chamber seen through the crown from above.
  b.glow.pearl(
    [0, 14, 0],
    [4.9, 7.1, 4.9],
    (t, v) => mix(0xb8553d, 0xffd884, arch(t) * (0.86 + 0.13 * cos(5 * tau * v))),
    24,
  );
  for (let i = 0; i < 5; i++) {
    const path = (t) => radial((i * tau) / 5 + 1.65 * t, 1 + 4.7 * arch(t) ** 0.82, 5 + 18 * t);
    b.tube(path, (t) => 0.32 + 0.42 * (1 - arch(t)), ivory, 25, 7);
    b.glow.pearl(path(1), [0.57, 0.96, 0.57], heart, 10);
  }
}

export function cradleNursery() {
  return growPlace('cradle-nursery', nursery, 26, 0.024);
}
