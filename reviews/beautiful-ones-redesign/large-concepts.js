import * as THREE from 'three';
import {
  createXenoPalette,
  createShipRoot,
  organicLoft,
  sculptedShell,
  boneArch,
  gossamerSail,
  vascularLattice,
  pulsingOrgan,
  coralCrown,
  livingTendril,
  organicRing,
  smoothstep,
} from './xeno-kit.js';

// ============================================================================
// 4. HEAVY — OPTION A: "OSSUARY SHELL"
//    Sculpted radiolarian bone-bastion with vaulted ribs & glowing vascular vaults.
// ============================================================================
function buildHeavyOptionA() {
  const pal = createXenoPalette({
    bone: '#c7b8a7',
    flesh: '#261a44',
    fleshDark: '#110d22',
    membrane: '#8c6cd8',
    nerve: '#68efff',
    core: '#9e6fff',
    warm: '#f6aa78',
    veinIntensity: 0.96,
    membraneOpacity: 0.78,
  });
  const root = createShipRoot('heavy-a-ossuary-shell', pal);

  // Dense, muscular deep-violet living core body (broad shoulders, deep keel)
  const boneCol = new THREE.Color('#c7b8a7');
  const fleshCol = new THREE.Color('#271b45');
  const darkCol = new THREE.Color('#120e24');

  organicLoft(root, {
    spineFn: (u) => [0, Math.sin(u * Math.PI) * 0.16 - 0.12, -3.2 + u * 6.8],
    profileFn: (u, theta) => {
      const env = Math.sin(Math.pow(u, 0.58) * Math.PI);
      const shoulder = 1 + 0.34 * Math.exp(-Math.pow((u - 0.35) / 0.22, 2));
      const rx = 0.08 + 1.15 * env * shoulder;
      const ry = 0.08 + 0.88 * env * shoulder;
      const dorsalBump = Math.sin(theta) > 0 ? 1 + 0.1 * Math.cos(theta * 5) : 1.08;
      return [Math.cos(theta) * rx, Math.sin(theta) * ry * dorsalBump];
    },
    colorFn: (u, theta, _pos, out) => {
      const top = smoothstep(0.15, 0.9, Math.sin(theta));
      out.copy(darkCol).lerp(fleshCol, 0.7).lerp(boneCol, top * 0.35 * (1 - u * 0.25));
    },
    uSegs: 60,
    vSegs: 40,
    material: pal.fleshVC,
  });

  // Sweeping central dorsal bone-crest spine anchoring the vaulted buttresses
  boneArch(root, {
    points: [
      [0, 0.22, -3.35],
      [0, 1.38, -1.65],
      [0, 1.62, 0.15],
      [0, 1.24, 1.95],
      [0, 0.35, 3.55],
    ],
    radiusFn: (t) => 0.28 * Math.sin(Math.pow(t, 0.55) * Math.PI * 0.94) + 0.04,
    fluteAmp: 0.22,
    fluteCount: 5,
    segs: 52,
    sides: 14,
    material: pal.bone,
  });

  // Five heavy arched calcareous radiolarian bone-buttresses sweeping back from the spine
  for (let k = 0; k < 5; k++) {
    const frac = k / 4;
    const z = -1.75 + frac * 3.6;
    const archSpan = 1.68 * Math.sin(0.28 + frac * 0.62 * Math.PI);
    const archHeight = 1.42 * Math.sin(0.32 + frac * 0.6 * Math.PI);
    const archPts = [
      [-archSpan, -0.45, z + 0.58],
      [-archSpan * 0.94, archHeight * 0.45, z + 0.22],
      [-archSpan * 0.44, archHeight * 0.96, z - 0.1],
      [0, archHeight * 1.12, z - 0.26],
      [archSpan * 0.44, archHeight * 0.96, z - 0.1],
      [archSpan * 0.94, archHeight * 0.45, z + 0.22],
      [archSpan, -0.45, z + 0.58],
    ];
    boneArch(root, {
      points: archPts,
      radiusFn: (t) => 0.175 * (0.65 + 0.55 * Math.sin(t * Math.PI)),
      fluteAmp: 0.2,
      fluteCount: 5,
      segs: 44,
      sides: 14,
      material: pal.bone,
    });
  }

  // Sweeping bilateral longitudinal bone-spurs framing deep vascular lattice vaults
  for (const side of [-1, 1]) {
    const upperRail = [
      [side * 0.38, 0.58, -3.05],
      [side * 1.42, 0.96, -1.25],
      [side * 1.78, 0.84, 0.38],
      [side * 1.36, 0.48, 2.0],
      [side * 0.4, 0.16, 3.35],
    ];
    const lowerRail = [
      [side * 0.36, -0.35, -2.85],
      [side * 1.54, -0.48, -1.1],
      [side * 1.98, -0.36, 0.5],
      [side * 1.46, -0.24, 2.05],
      [side * 0.36, -0.1, 3.2],
    ];
    boneArch(root, {
      points: upperRail,
      radiusFn: (t) => 0.2 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.94) + 0.035,
      fluteAmp: 0.18,
      fluteCount: 4,
      segs: 46,
      sides: 14,
      material: pal.bone,
    });
    boneArch(root, {
      points: lowerRail,
      radiusFn: (t) => 0.18 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.94) + 0.035,
      fluteAmp: 0.16,
      fluteCount: 4,
      segs: 44,
      sides: 14,
      material: pal.bone,
    });

    // Open violet-blue glowing trabeculae webbing inside the bone-cage flanks
    vascularLattice(root, {
      curveA: upperRail,
      curveB: lowerRail,
      strands: 16,
      archOut: [side * 0.18, 0.06, 0],
      radius: 0.034,
      material: pal.lattice,
    });

    // Swept sculpted bone-rimmed flank shield-fins (ribbed + arched, not smooth pods)
    const finSpar = [
      [side * 1.45, -0.1, -1.45],
      [side * 2.68, 0.24, -0.15],
      [side * 3.18, 0.08, 1.35],
      [side * 2.32, -0.28, 2.65],
    ];
    boneArch(root, {
      points: finSpar,
      radiusFn: (t) => 0.22 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.94) + 0.04,
      fluteAmp: 0.2,
      fluteCount: 5,
      segs: 36,
      sides: 14,
      material: pal.bone,
    });

    gossamerSail(root, {
      rootFn: (u) => [side * (1.42 + 0.42 * Math.sin(u * Math.PI)), -0.18, -1.35 + u * 3.85],
      tipFn: (u) => {
        const s = Math.sin(Math.pow(u, 0.7) * Math.PI);
        return [side * (1.55 + 1.65 * s), 0.15 * s - 0.18 * u, -1.3 + u * 4.15];
      },
      camberFn: (_u, v) => [0, Math.sin(v * Math.PI) * 0.28, 0],
      ruffleAmp: 0.08,
      ruffleFreq: 7,
      uSegs: 34,
      vSegs: 14,
      material: pal.membrane,
      ribCount: 6,
      ribMaterial: pal.nerve,
      ribRadius: 0.018,
    });

    // Heavy calcified prow horn-crest curving forward
    boneArch(root, {
      points: [
        [side * 0.48, 0.42, -2.55],
        [side * 0.86, 0.84, -3.25],
        [side * 0.62, 1.12, -3.85],
      ],
      radiusFn: (t) => 0.15 * (1 - 0.82 * t) + 0.015,
      fluteAmp: 0.22,
      fluteCount: 5,
      segs: 24,
      sides: 12,
      material: pal.bone,
    });
  }

  // Deep luminous ventral heart-vault pulsing under the ribs
  const heart = pulsingOrgan(root, {
    center: [0, -0.42, -0.4],
    scale: [0.85, 0.56, 1.38],
    lobeFreq: 4,
    lobeAmp: 0.08,
    material: pal.core,
    innerMaterial: pal.warmCore,
  });

  // Short dense stern nerve-plume
  for (let i = -2; i <= 2; i++) {
    livingTendril(root, {
      points: [
        [i * 0.22, -0.04, 3.15],
        [i * 0.34, 0.08 - Math.abs(i) * 0.05, 3.95],
        [i * 0.18, -0.06, 4.75],
      ],
      baseRadius: 0.065,
      tipRadius: 0.008,
      material: pal.flesh,
      tipMaterial: pal.nerve,
    });
  }

  root.userData.addMotion((t) => {
    const b = 1 + 0.028 * Math.sin(t * 1.15);
    heart.scale.set(b, b * 1.02, b);
  });

  return root;
}

// ============================================================================
// 4. HEAVY — OPTION B: "BIVALVE CRUCIBLE"
//    Twin spiral-fluted horned seed-valves clamping a recessed glowing mantle chasm.
// ============================================================================
function buildHeavyOptionB() {
  const pal = createXenoPalette({
    bone: '#c8b8a5',
    flesh: '#2b1846',
    fleshDark: '#130b24',
    membrane: '#a874e6',
    nerve: '#6ff2f0',
    core: '#ca72ff',
    warm: '#ffaa6a',
    veinIntensity: 1.05,
    membraneOpacity: 0.78,
  });
  const root = createShipRoot('heavy-b-bivalve-crucible', pal);

  // Recessed glowing indigo-magenta living mantle core safely inside the clamped valves
  const mantle = pulsingOrgan(root, {
    center: [0, 0, -0.05],
    scale: [1.38, 0.88, 2.25],
    lobeFreq: 5,
    lobeAmp: 0.08,
    material: pal.flesh,
    innerMaterial: pal.warmCore,
  });

  // Luminous glowing core organs pulsing visibly along the open equatorial chasm
  for (const side of [-1, 1]) {
    pulsingOrgan(root, {
      center: [side * 1.12, 0, -0.35],
      scale: [0.46, 0.38, 1.38],
      lobeFreq: 4,
      lobeAmp: 0.1,
      material: pal.core,
      innerMaterial: pal.nerve,
    });
  }

  // Twin massive spiral-fluted horned calcareous valves (dorsal dome + ventral keel valve)
  // Cleanly separated along Y so a dramatic glowing vascular chasm runs around the equator!
  const boneCol = new THREE.Color('#cabba8');
  const mauveCol = new THREE.Color('#4a3466');
  const valves = [];

  for (const dir of [1, -1]) {
    const holder = new THREE.Group();
    root.add(holder);
    valves.push({ holder, dir });

    sculptedShell(holder, {
      pointFn: (u, v) => {
        // u: 0 at horned prow (-3.25) -> 1 at coiled stern (+2.85)
        // v: 0..1 across width (port to starboard)
        const z = -3.25 + u * 6.1;
        const env = Math.sin(Math.pow(u, 0.58) * Math.PI);
        const angle = (v - 0.5) * Math.PI * 1.06;
        // Deep sculpted calcareous radial ribs
        const flute = 1 + 0.16 * Math.cos(angle * 7 + u * 2.4);
        const width = (0.18 + 2.08 * env) * flute;
        const dome = (0.24 + 1.05 * env) * flute;
        // Clear 0.34-unit chasm gap so the glowing core & lattice shine through cleanly
        const y = dir * (0.34 + Math.cos(angle) * dome * 0.92 + (1 - u) * 0.14);
        const x = Math.sin(angle) * width;
        const curlX = Math.pow(u, 2.3) * dir * 0.28;
        return [x + curlX, y, z];
      },
      thicknessFn: (u, v) => 0.22 * (0.55 + 0.45 * Math.sin(u * Math.PI)) * (0.7 + 0.3 * Math.sin(v * Math.PI)),
      colorFn: (u, v, isOuter, out) => {
        const fluteTone = 0.5 + 0.5 * Math.cos((v - 0.5) * Math.PI * 7 + u * 2.4);
        out.copy(isOuter ? boneCol : mauveCol).lerp(mauveCol, isOuter ? (1 - fluteTone) * 0.42 : 0.35);
      },
      uSegs: 44,
      vSegs: 30,
      material: pal.boneVC,
    });

    // Swept dorsal/ventral prow crest horn extending forward from each valve
    boneArch(holder, {
      points: [
        [0, dir * 0.55, -2.5],
        [0, dir * 0.85, -3.25],
        [0, dir * 0.58, -3.9],
      ],
      radiusFn: (t) => 0.19 * (1 - 0.85 * t) + 0.02,
      fluteAmp: 0.2,
      fluteCount: 5,
      segs: 24,
      sides: 12,
      material: pal.bone,
    });
  }

  // Vascular glowing trabeculae bridging upper and lower valve rims across the equatorial chasm
  for (const side of [-1, 1]) {
    vascularLattice(root, {
      curveA: [
        [side * 0.55, 0.42, -2.4],
        [side * 1.75, 0.48, -0.8],
        [side * 1.85, 0.46, 0.9],
        [side * 0.85, 0.4, 2.2],
      ],
      curveB: [
        [side * 0.55, -0.42, -2.4],
        [side * 1.75, -0.48, -0.8],
        [side * 1.85, -0.46, 0.9],
        [side * 0.85, -0.4, 2.2],
      ],
      strands: 14,
      archOut: [side * 0.2, 0, 0],
      radius: 0.028,
      material: pal.lattice,
    });

    // Sweeping bone-framed flank shield wings extending out cleanly from the equatorial chasm
    const shieldPts = [
      [side * 1.55, 0.04, -1.65],
      [side * 2.75, 0.34, -0.25],
      [side * 3.15, 0.14, 1.35],
      [side * 2.15, -0.14, 2.65],
    ];
    boneArch(root, {
      points: shieldPts,
      radiusFn: (t) => 0.22 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.92) + 0.04,
      fluteAmp: 0.18,
      fluteCount: 5,
      segs: 38,
      sides: 14,
      material: pal.bone,
    });

    gossamerSail(root, {
      rootFn: (u) => [side * (1.42 + 0.35 * Math.sin(u * Math.PI)), 0, -1.5 + u * 3.85],
      tipFn: (u) => [side * (1.65 + 1.55 * Math.sin(Math.pow(u, 0.7) * Math.PI)), 0.22 * Math.sin(u * Math.PI), -1.55 + u * 4.25],
      camberFn: (_u, v) => [0, Math.sin(v * Math.PI) * 0.28, 0],
      ruffleAmp: 0.08,
      ruffleFreq: 7,
      uSegs: 34,
      vSegs: 14,
      material: pal.membrane,
      ribCount: 6,
      ribMaterial: pal.nerve,
      ribRadius: 0.018,
    });

    // Heavy pulsing propulsion bladders tucked aft
    pulsingOrgan(root, {
      center: [side * 0.88, -0.05, 2.45],
      scale: [0.46, 0.4, 0.78],
      lobeFreq: 3,
      lobeAmp: 0.09,
      material: pal.core,
      innerMaterial: pal.nerve,
    });
  }

  // Forward glowing sensory coral-filaments peeking from between the clamped valves
  coralCrown(root, {
    origin: [0, 0, -2.95],
    direction: [0, 0.02, -1],
    count: 6,
    spread: 0.58,
    length: 0.85,
    radius: 0.028,
    material: pal.nerve,
    tipMaterial: pal.warmCore,
    seed: 73,
  });

  root.userData.addMotion((t) => {
    const breath = Math.sin(t * 1.1) * 0.055;
    valves.forEach((v) => {
      v.holder.position.y = v.dir * breath;
    });
    const pulse = 1 + 0.035 * Math.sin(t * 1.1);
    mantle.scale.set(pulse, pulse, 1);
  });

  return root;
}

// ============================================================================
// 5. FRIGATE — OPTION A: "CORAL SPIRE"
//    Vaulted gothic bone-cathedral with 3 suspended sanctuary globes & tiered sails.
// ============================================================================
function buildFrigateOptionA() {
  const pal = createXenoPalette({
    bone: '#c8b9a8',
    flesh: '#241e46',
    fleshDark: '#101024',
    membrane: '#7da5e8',
    nerve: '#6ef6ee',
    core: '#9b84ff',
    warm: '#f8be86',
    veinIntensity: 0.88,
    membraneOpacity: 0.74,
  });
  const root = createShipRoot('frigate-a-coral-spire', pal);

  // Long majestic dorsal bone-keel and ventral spine framing a hollow vaulted nave
  const dorsalKeel = [
    [0, 0.35, -5.8],
    [0, 1.38, -3.4],
    [0, 1.72, -0.8],
    [0, 1.48, 2.0],
    [0, 0.82, 4.6],
    [0, 0.12, 6.6],
  ];
  const ventralKeel = [
    [0, -0.25, -5.4],
    [0, -1.08, -2.8],
    [0, -1.25, 0.0],
    [0, -0.92, 2.8],
    [0, -0.22, 5.8],
  ];
  boneArch(root, {
    points: dorsalKeel,
    radiusFn: (t) => 0.34 * Math.sin(Math.pow(t, 0.58) * Math.PI * 0.94) + 0.05,
    fluteAmp: 0.18,
    fluteCount: 5,
    segs: 64,
    sides: 16,
    material: pal.bone,
  });
  boneArch(root, {
    points: ventralKeel,
    radiusFn: (t) => 0.28 * Math.sin(Math.pow(t, 0.62) * Math.PI * 0.94) + 0.04,
    fluteAmp: 0.16,
    fluteCount: 4,
    segs: 56,
    sides: 14,
    material: pal.bone,
  });

  // Six vaulted gothic bone-rib arches enclosing the open inner nave
  const ribZ = [-3.8, -2.2, -0.5, 1.2, 2.85, 4.35];
  const ribSpans = [1.2, 1.65, 1.78, 1.52, 1.15, 0.72];
  const ribTopY = [1.22, 1.62, 1.72, 1.56, 1.24, 0.78];
  const ribBotY = [-0.88, -1.16, -1.24, -1.08, -0.78, -0.42];

  for (let i = 0; i < ribZ.length; i++) {
    const z = ribZ[i];
    const sp = ribSpans[i];
    const ty = ribTopY[i];
    const by = ribBotY[i];
    for (const side of [-1, 1]) {
      boneArch(root, {
        points: [
          [0, ty, z - 0.18],
          [side * sp * 0.68, ty * 0.65, z],
          [side * sp, 0.06, z + 0.24],
          [side * sp * 0.7, by * 0.7, z + 0.12],
          [0, by, z - 0.08],
        ],
        radiusFn: (t) => (0.17 - i * 0.014) * (0.75 + 0.35 * Math.sin(t * Math.PI)),
        fluteAmp: 0.16,
        fluteCount: 4,
        segs: 34,
        sides: 12,
        material: pal.bone,
      });
    }
  }

  // Three luminous suspended sanctuary globes aligned along the vaulted hollow nave
  const globes = [];
  const globeSpecs = [
    { z: -2.45, scale: [0.82, 0.78, 1.05], mat: pal.core, inner: pal.warmCore },
    { z: -0.1, scale: [0.96, 0.88, 1.22], mat: pal.core, inner: pal.warmCore },
    { z: 2.3, scale: [0.68, 0.64, 0.92], mat: pal.core, inner: pal.nerve },
  ];
  globeSpecs.forEach((g) => {
    const orb = pulsingOrgan(root, {
      center: [0, 0.06, g.z],
      scale: g.scale,
      lobeFreq: 4,
      lobeAmp: 0.08,
      material: g.mat,
      innerMaterial: g.inner,
    });
    globes.push(orb);
  });

  // Glowing spinal nerve conduit linking all three sanctuary orbs
  boneArch(root, {
    points: [
      [0, 0.05, -4.6],
      [0, 0.08, -2.4],
      [0, 0.06, 0.0],
      [0, 0.04, 2.3],
      [0, 0.0, 5.6],
    ],
    radiusFn: (t) => 0.14 * Math.sin(t * Math.PI) + 0.035,
    fluteAmp: 0.08,
    fluteCount: 4,
    segs: 40,
    sides: 12,
    material: pal.nerve,
  });

  // Twin layered tiers of sweeping gossamer membrane-sails (upper grand sails + lower stabilizers)
  const sailTiers = [];
  for (const side of [-1, 1]) {
    const upperHolder = new THREE.Group();
    root.add(upperHolder);
    sailTiers.push({ holder: upperHolder, side, phase: 0 });

    const sparPts = [
      [side * 1.15, 0.75, -3.5],
      [side * 2.85, 1.35, -1.2],
      [side * 4.15, 1.48, 1.65],
      [side * 3.45, 0.92, 4.15],
    ];
    boneArch(upperHolder, {
      points: sparPts,
      radiusFn: (t) => 0.16 * (1 - 0.72 * t) + 0.025,
      fluteAmp: 0.16,
      fluteCount: 4,
      segs: 40,
      sides: 12,
      material: pal.bone,
    });

    gossamerSail(upperHolder, {
      rootFn: (u) => [side * (1.2 + 0.52 * Math.sin(u * Math.PI)), 0.42 * Math.sin(u * Math.PI) + 0.22, -3.5 + u * 7.6],
      tipFn: (u) => {
        const s = Math.sin(Math.pow(u, 0.74) * Math.PI);
        return [side * (1.35 + 2.95 * s), 0.35 + 1.25 * s, -3.4 + u * 8.1];
      },
      camberFn: (_u, v) => [0, Math.sin(v * Math.PI) * 0.36, 0],
      ruffleAmp: 0.11,
      ruffleFreq: 8,
      uSegs: 48,
      vSegs: 16,
      material: pal.membrane,
      ribCount: 8,
      ribMaterial: pal.nerve,
      ribRadius: 0.018,
    });

    const lowerHolder = new THREE.Group();
    root.add(lowerHolder);
    sailTiers.push({ holder: lowerHolder, side, phase: 1.4 });

    gossamerSail(lowerHolder, {
      rootFn: (u) => [side * (0.95 + 0.45 * Math.sin(u * Math.PI)), -0.52, -2.1 + u * 6.4],
      tipFn: (u) => {
        const s = Math.sin(Math.pow(u, 0.8) * Math.PI);
        return [side * (1.1 + 1.85 * s), -0.65 - 0.65 * s, -1.8 + u * 6.9];
      },
      camberFn: (_u, v) => [0, -Math.sin(v * Math.PI) * 0.22, 0],
      ruffleAmp: 0.09,
      ruffleFreq: 7,
      uSegs: 36,
      vSegs: 14,
      material: pal.membrane,
      ribCount: 6,
      ribMaterial: pal.bone,
      ribRadius: 0.022,
    });

    vascularLattice(root, {
      curveA: [
        [side * 1.15, 0.85, -3.2],
        [side * 1.72, 0.92, -0.5],
        [side * 1.38, 0.72, 2.4],
        [side * 0.72, 0.42, 4.3],
      ],
      curveB: [
        [side * 1.05, -0.62, -3.1],
        [side * 1.62, -0.78, -0.4],
        [side * 1.25, -0.62, 2.3],
        [side * 0.65, -0.35, 4.2],
      ],
      strands: 14,
      archOut: [side * 0.18, 0, 0],
      radius: 0.026,
      material: pal.lattice,
    });
  }

  coralCrown(root, {
    origin: [0, 0.35, -5.65],
    direction: [0, 0.32, -1],
    count: 7,
    spread: 0.68,
    length: 1.45,
    radius: 0.048,
    material: pal.bone,
    tipMaterial: pal.nerve,
    seed: 91,
  });

  for (let i = -2; i <= 2; i++) {
    livingTendril(root, {
      points: [
        [i * 0.22, 0.05, 5.8],
        [i * 0.42, -0.15 + Math.abs(i) * 0.1, 7.1],
        [i * 0.26, 0.08, 8.4],
      ],
      baseRadius: 0.055,
      tipRadius: 0.006,
      material: pal.nerve,
      tipMaterial: pal.warmCore,
    });
  }

  root.userData.addMotion((t) => {
    globes.forEach((g, idx) => {
      const s = 1 + 0.04 * Math.sin(t * 1.4 - idx * 0.9);
      g.scale.setScalar(s);
      g.position.y = 0.06 + Math.sin(t * 1.1 + idx) * 0.045;
    });
    sailTiers.forEach((tier) => {
      tier.holder.rotation.z = Math.sin(t * 1.1 + tier.phase) * 0.032 * tier.side;
    });
  });

  return root;
}

// ============================================================================
// 5. FRIGATE — OPTION B: "SIPHON CHAIN"
//    Articulated siphonophore super-organism: open chevron crowns, glowing zooids
//    & sweeping paired sail-fronds waving along a coiled nerve-trunk.
// ============================================================================
function buildFrigateOptionB() {
  const pal = createXenoPalette({
    bone: '#c7b8a8',
    flesh: '#271b48',
    fleshDark: '#110d24',
    membrane: '#9876ec',
    nerve: '#64f6f0',
    core: '#b87cff',
    warm: '#f8b97e',
    veinIntensity: 0.96,
    membraneOpacity: 0.76,
  });
  const root = createShipRoot('frigate-b-siphon-chain', pal);

  // Thick sinuous colonial nerve-trunk linking all five living zooids in an S-wave
  const spinePts = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const z = -5.5 + t * 12.6;
    const y = Math.sin(t * Math.PI * 1.65) * 0.44;
    const x = Math.sin(t * Math.PI * 2.0) * 0.22;
    spinePts.push([x, y, z]);
  }
  boneArch(root, {
    points: spinePts,
    radiusFn: (t) => 0.26 * (1 - 0.65 * t) + 0.06,
    fluteAmp: 0.14,
    fluteCount: 5,
    segs: 72,
    sides: 14,
    material: pal.flesh,
  });

  // Twin glowing nerve-vein braids coiled around the spinal cord
  for (const phase of [0, Math.PI]) {
    const cordPts = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const z = -5.3 + t * 12.2;
      const a = t * Math.PI * 7 + phase;
      const r = 0.26 * (1 - 0.52 * t) + 0.09;
      cordPts.push([
        Math.sin(t * Math.PI * 2.0) * 0.22 + Math.cos(a) * r,
        Math.sin(t * Math.PI * 1.65) * 0.44 + Math.sin(a) * r,
        z,
      ]);
    }
    boneArch(root, {
      points: cordPts,
      radiusFn: () => 0.042,
      fluteAmp: 0,
      segs: 56,
      sides: 8,
      material: pal.nerve,
    });
  }

  // Five articulated colonial zooid nodes: open sculpted bone-chevron crowns + dramatic wing-fronds
  const zooidSpecs = [
    { z: -4.2, scale: 1.24, sailSpan: 4.15, isMatriarch: true },
    { z: -1.55, scale: 1.04, sailSpan: 3.65, isMatriarch: false },
    { z: 1.05, scale: 0.88, sailSpan: 3.05, isMatriarch: false },
    { z: 3.45, scale: 0.72, sailSpan: 2.35, isMatriarch: false },
    { z: 5.5, scale: 0.56, sailSpan: 1.68, isMatriarch: false },
  ];
  const zooidGroups = [];

  zooidSpecs.forEach((spec, idx) => {
    const t = (spec.z + 5.5) / 12.6;
    const cy = Math.sin(t * Math.PI * 1.65) * 0.44;
    const cx = Math.sin(t * Math.PI * 2.0) * 0.22;

    const g = new THREE.Group();
    g.position.set(cx, cy, spec.z);
    root.add(g);
    zooidGroups.push({ group: g, idx, baseY: cy });

    const s = spec.scale;

    // Luminous colonial zooid organ sac (translucent core + warm glowing heart)
    pulsingOrgan(g, {
      center: [0, 0, 0],
      scale: [0.64 * s, 0.54 * s, 0.94 * s],
      lobeFreq: 4,
      lobeAmp: 0.12,
      material: idx === 0 ? pal.flesh : pal.core,
      innerMaterial: idx % 2 === 0 ? pal.warmCore : pal.nerve,
    });

    // Open-crowned twin swept calcareous chevron-arches framing each zooid (not closed white bulbs!)
    for (const side of [-1, 1]) {
      boneArch(g, {
        points: [
          [0, 0.78 * s, -0.95 * s],
          [side * 0.65 * s, 0.68 * s, -0.25 * s],
          [side * 0.98 * s, 0.12 * s, 0.45 * s],
          [side * 0.62 * s, -0.45 * s, 0.85 * s],
        ],
        radiusFn: (u) => (0.14 * s) * (1.05 - 0.6 * u),
        fluteAmp: 0.2,
        fluteCount: 5,
        segs: 26,
        sides: 12,
        material: pal.bone,
      });

      // Sweeping dorsal horn-crest rising off each zooid crown
      boneArch(g, {
        points: [
          [side * 0.25 * s, 0.55 * s, -0.55 * s],
          [side * 0.52 * s, 1.15 * s, 0.25 * s],
          [side * 0.32 * s, 1.38 * s, 1.15 * s],
        ],
        radiusFn: (u) => 0.1 * s * (1 - 0.82 * u) + 0.014,
        fluteAmp: 0.18,
        fluteCount: 4,
        segs: 20,
        sides: 10,
        material: pal.bone,
      });

      // Grand sweeping bioluminescent sail-fronds fanning wide from each zooid
      const span = spec.sailSpan;
      boneArch(g, {
        points: [
          [side * 0.62 * s, 0.18 * s, -0.42 * s],
          [side * span * 0.56, 0.65 * s, 0.45 * s],
          [side * span, 0.35 * s, 1.68 * s],
        ],
        radiusFn: (u) => 0.11 * s * (1 - 0.78 * u) + 0.015,
        fluteAmp: 0.16,
        fluteCount: 4,
        segs: 26,
        sides: 10,
        material: pal.bone,
      });

      gossamerSail(g, {
        rootFn: (u) => [side * 0.55 * s, 0.08 * s, (-0.45 + u * 1.65) * s],
        tipFn: (u) => {
          const w = Math.sin(Math.pow(u, 0.7) * Math.PI);
          return [
            side * (0.62 * s + (span - 0.5 * s) * w),
            (0.58 * w - 0.14 * u) * s,
            (-0.3 + u * 2.55) * s,
          ];
        },
        camberFn: (_u, v) => [0, Math.sin(v * Math.PI) * 0.32 * s, 0],
        ruffleAmp: 0.09 * s,
        ruffleFreq: 7,
        uSegs: 28,
        vSegs: 12,
        material: pal.membrane,
        ribCount: 5,
        ribMaterial: pal.nerve,
        ribRadius: 0.014 * s,
      });

      // Trailing ventral sensor-curtain hanging below each zooid
      livingTendril(g, {
        points: [
          [side * 0.34 * s, -0.42 * s, 0.1 * s],
          [side * 0.56 * s, -1.05 * s, 0.95 * s],
          [side * 0.32 * s, -1.25 * s, 1.95 * s],
        ],
        baseRadius: 0.048 * s,
        tipRadius: 0.005,
        material: pal.nerve,
        tipMaterial: pal.warmCore,
      });
    }
  });

  // Forward sensory coral-crest on the Matriarch prow
  coralCrown(root, {
    origin: [0, 0.28, -5.55],
    direction: [0, 0.22, -1],
    count: 6,
    spread: 0.62,
    length: 1.45,
    radius: 0.044,
    material: pal.bone,
    tipMaterial: pal.nerve,
    seed: 108,
  });

  // Long luminous siphonophore tail-whip
  livingTendril(root, {
    points: [
      [0, -0.22, 6.45],
      [0.26, -0.38, 7.9],
      [-0.18, -0.08, 9.25],
    ],
    baseRadius: 0.09,
    tipRadius: 0.008,
    material: pal.bone,
    tipMaterial: pal.nerve,
  });

  root.userData.addMotion((t) => {
    zooidGroups.forEach((z) => {
      const wave = Math.sin(t * 1.75 - z.idx * 0.85);
      z.group.position.y = z.baseY + wave * 0.09;
      z.group.rotation.z = wave * 0.045;
    });
  });

  return root;
}

// ============================================================================
// 6. FREIGHTER — OPTION A: "SPORE-ARK"
//    Titanic mycelial seed-bearer cradling 6 glowing amber embryonic cargo pods
//    in rib-cradles beneath towering terraced ivory-and-glow fungal canopies.
// ============================================================================
function buildFreighterOptionA() {
  const pal = createXenoPalette({
    bone: '#c7b8a4',
    flesh: '#271c42',
    fleshDark: '#110d20',
    membrane: '#66c2be',
    nerve: '#7cf5e2',
    core: '#6bd8c9',
    warm: '#ffba6c',
    veinIntensity: 0.92,
    membraneOpacity: 0.74,
  });
  const root = createShipRoot('freighter-a-spore-ark', pal);

  // Titanic deep-violet living trunk ribbed with bone ridges (not a smooth white loaf!)
  const boneCol = new THREE.Color('#c8b8a4');
  const fleshCol = new THREE.Color('#251a40');
  const tealCol = new THREE.Color('#2e5e6e');

  organicLoft(root, {
    spineFn: (u) => [0, Math.sin(u * Math.PI) * 0.32 - 0.25, -7.2 + u * 14.8],
    profileFn: (u, theta) => {
      const env = Math.sin(Math.pow(u, 0.56) * Math.PI);
      const bulk = 1 + 0.18 * Math.sin(u * Math.PI * 3);
      const rx = 0.16 + 2.15 * env * bulk;
      const ry = 0.14 + 1.42 * env;
      const flute = 1 + 0.12 * Math.cos(theta * 8);
      return [Math.cos(theta) * rx * flute, Math.sin(theta) * ry * flute];
    },
    colorFn: (u, theta, _pos, out) => {
      const ridge = smoothstep(0.35, 0.92, Math.cos(theta * 8));
      out.copy(fleshCol).lerp(tealCol, smoothstep(0.4, 0.9, u) * 0.35).lerp(boneCol, ridge * 0.55);
    },
    uSegs: 68,
    vSegs: 42,
    material: pal.fleshVC,
  });

  // Six massive glowing amber & aqua embryonic cargo pods held in flank bone rib-cradles!
  const podZ = [-3.1, 0.05, 3.2];
  const podScale = [1.08, 1.24, 0.98];
  const pods = [];

  for (const side of [-1, 1]) {
    // Sweeping longitudinal flank bone-rail framing the 3 cargo pod bays
    const railUpper = [
      [side * 1.2, 0.65, -5.8],
      [side * 2.95, 0.92, -2.6],
      [side * 3.28, 0.88, 0.4],
      [side * 2.75, 0.62, 3.6],
      [side * 0.95, 0.25, 6.5],
    ];
    const railLower = [
      [side * 1.1, -0.75, -5.6],
      [side * 2.85, -1.18, -2.5],
      [side * 3.18, -1.22, 0.4],
      [side * 2.65, -0.95, 3.5],
      [side * 0.85, -0.35, 6.3],
    ];
    boneArch(root, {
      points: railUpper,
      radiusFn: (t) => 0.28 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.94) + 0.05,
      fluteAmp: 0.18,
      fluteCount: 5,
      segs: 48,
      sides: 14,
      material: pal.bone,
    });
    boneArch(root, {
      points: railLower,
      radiusFn: (t) => 0.24 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.94) + 0.05,
      fluteAmp: 0.16,
      fluteCount: 4,
      segs: 46,
      sides: 12,
      material: pal.bone,
    });

    podZ.forEach((z, idx) => {
      const sc = podScale[idx];
      const px = side * (2.68 * sc * 0.92);
      const py = -0.22;

      // Glowing embryonic seed-cargo pod (rich amber-gold + cyan nucleus)
      const pod = pulsingOrgan(root, {
        center: [px, py, z],
        scale: [1.05 * sc, 0.92 * sc, 1.38 * sc],
        lobeFreq: 5,
        lobeAmp: 0.09,
        material: idx % 2 === 0 ? pal.warmCore : pal.core,
        innerMaterial: idx % 2 === 0 ? pal.nerve : pal.warmCore,
      });
      pods.push({ pod, idx });

      // Curved bone rib-cradle clasping the pod from above and below
      for (const zOff of [-0.62 * sc, 0.62 * sc]) {
        boneArch(root, {
          points: [
            [side * 1.45, 0.85, z + zOff * 0.72],
            [side * (2.82 * sc * 0.95), 0.72 * sc, z + zOff],
            [side * (3.65 * sc * 0.95), -0.22, z + zOff],
            [side * (2.75 * sc * 0.95), -1.24 * sc, z + zOff],
            [side * 1.25, -1.08, z + zOff * 0.72],
          ],
          radiusFn: (t) => 0.19 * (0.75 + 0.35 * Math.sin(t * Math.PI)),
          fluteAmp: 0.16,
          fluteCount: 4,
          segs: 28,
          sides: 10,
          material: pal.bone,
        });
      }
    });

    // Colossal broad sweeping glide-veil wings emerging behind the pod racks
    const sparPts = [
      [side * 2.25, 0.55, -4.4],
      [side * 4.85, 1.08, -1.1],
      [side * 6.75, 0.92, 2.35],
      [side * 5.4, 0.28, 5.6],
    ];
    boneArch(root, {
      points: sparPts,
      radiusFn: (t) => 0.28 * (1 - 0.68 * t) + 0.04,
      fluteAmp: 0.18,
      fluteCount: 5,
      segs: 44,
      sides: 12,
      material: pal.bone,
    });

    gossamerSail(root, {
      rootFn: (u) => [side * (2.35 + 0.85 * Math.sin(u * Math.PI)), 0.42, -4.2 + u * 9.9],
      tipFn: (u) => {
        const s = Math.sin(Math.pow(u, 0.72) * Math.PI);
        return [side * (2.55 + 4.45 * s), 0.32 + 0.88 * s, -4.1 + u * 10.7];
      },
      camberFn: (_u, v) => [0, Math.sin(v * Math.PI) * 0.58, 0],
      ruffleAmp: 0.16,
      ruffleFreq: 9,
      uSegs: 48,
      vSegs: 16,
      material: pal.membrane,
      ribCount: 9,
      ribMaterial: pal.nerve,
      ribRadius: 0.026,
    });
  }

  // Towering terraced mycelial / shelf-fungus biosphere canopies growing along the dorsal spine!
  // Fixed polar winding: top face gets warm ribbed ivory-bone, underside gets glowing violet-teal gills!
  const canopySpecs = [
    { z: -3.25, y: 1.58, rx: 1.78, rz: 1.92, tilt: 0.07 },
    { z: -0.75, y: 2.28, rx: 2.55, rz: 2.65, tilt: -0.05 },
    { z: 0.42, y: 3.02, rx: 1.68, rz: 1.78, tilt: 0.06 },
    { z: 2.55, y: 1.95, rx: 2.02, rz: 2.15, tilt: -0.08 },
    { z: 4.5, y: 1.25, rx: 1.28, rz: 1.42, tilt: 0.05 },
  ];
  const shelfTopCol = new THREE.Color('#cfc0ad');
  const shelfCrestCol = new THREE.Color('#8e75a8');
  const shelfGillCol = new THREE.Color('#442f68');

  canopySpecs.forEach((c, idx) => {
    boneArch(root, {
      points: [
        [0, c.y - 1.08, c.z + 0.15],
        [c.tilt * 1.4, c.y - 0.5, c.z],
        [0, c.y + 0.05, c.z - 0.05],
      ],
      radiusFn: (t) => (0.58 - 0.22 * Math.sin(t * Math.PI)) * (c.rx / 2.0),
      fluteAmp: 0.2,
      fluteCount: 6,
      segs: 16,
      sides: 14,
      material: pal.bone,
    });

    // Fluted wavy shelf-fungus cap — note v reversed (-ang) so outward normal points +Y!
    sculptedShell(root, {
      pointFn: (u, v) => {
        const rFrac = 0.05 + u * 0.95;
        const ang = -v * Math.PI * 2;
        const scallop = 1 + 0.14 * Math.sin(ang * 7 + idx * 1.7) + 0.06 * Math.cos(ang * 3);
        const x = Math.cos(ang) * c.rx * rFrac * scallop;
        const z = c.z + Math.sin(ang) * c.rz * rFrac * scallop;
        const dome = Math.cos(rFrac * Math.PI * 0.5) * 0.56 + Math.sin(ang * 7 + idx) * 0.1 * rFrac;
        return [x, c.y + dome + x * c.tilt, z];
      },
      thicknessFn: (u) => 0.24 * (1 - 0.62 * u) + 0.06,
      colorFn: (u, v, isTop, out) => {
        const ribTone = 0.5 + 0.5 * Math.sin(-v * Math.PI * 14 + idx * 1.7);
        if (isTop) {
          out.copy(shelfTopCol).lerp(shelfCrestCol, (1 - ribTone) * 0.35 + u * 0.25);
        } else {
          out.copy(shelfGillCol).lerp(shelfTopCol, u * 0.2);
        }
      },
      uSegs: 20,
      vSegs: 36,
      material: pal.boneVC,
    });

    // Glowing bioluminescent spore-ring nestled visibly under each shelf canopy
    const ring = organicRing(root, {
      majorRadius: c.rx * 0.64,
      minorRxFn: () => 0.095,
      minorRyFn: () => 0.075,
      waveZFn: (phi) => Math.sin(phi * 5) * 0.07,
      uSegs: 40,
      vSegs: 10,
      material: idx % 2 === 0 ? pal.warmCore : pal.nerve,
    });
    ring.rotation.x = Math.PI * 0.5;
    ring.position.set(0, c.y - 0.06, c.z);
  });

  // Grand forward prow sensory antler-grove
  coralCrown(root, {
    origin: [0, 0.32, -7.05],
    direction: [0, 0.24, -1],
    count: 7,
    spread: 0.72,
    length: 1.85,
    radius: 0.06,
    material: pal.bone,
    tipMaterial: pal.nerve,
    seed: 131,
  });

  root.userData.addMotion((t) => {
    pods.forEach((p) => {
      const s = 1 + 0.032 * Math.sin(t * 1.1 + p.idx * 1.2);
      p.pod.scale.setScalar(s);
    });
  });

  return root;
}

// ============================================================================
// 6. FREIGHTER — OPTION B: "ROOT-ATOLL"
//    Monumental hollow braided root-and-bone archipelago barge with open
//    ventral lagoon, towering vaulted biosphere dome & tethered seed-buoys.
// ============================================================================
function buildFreighterOptionB() {
  const pal = createXenoPalette({
    bone: '#c9baa7',
    flesh: '#251e46',
    fleshDark: '#100f22',
    membrane: '#8295e8',
    nerve: '#6ef6e8',
    core: '#a47eff',
    warm: '#f9be82',
    veinIntensity: 0.92,
    membraneOpacity: 0.72,
  });
  const root = createShipRoot('freighter-b-root-atoll', pal);

  const ringHolder = new THREE.Group();
  ringHolder.rotation.x = Math.PI * 0.5;
  root.add(ringHolder);

  const boneCol = new THREE.Color('#cabba8');
  const fleshCol = new THREE.Color('#271e48');

  // Primary monumental braided superstructure ring (elongated along Z)
  const mainAtoll = organicRing(ringHolder, {
    majorRadius: 4.35,
    minorRxFn: (phi) => 0.72 + 0.26 * Math.cos(phi * 2) + 0.14 * Math.sin(phi * 5),
    minorRyFn: (phi) => 0.56 + 0.18 * Math.sin(phi * 3),
    waveZFn: (phi) => 0.55 * Math.cos(phi * 2),
    fluteAmp: 0.18,
    fluteCount: 6,
    colorFn: (_phi, theta, out) => {
      const ridge = smoothstep(-0.2, 0.85, Math.sin(theta));
      out.copy(fleshCol).lerp(boneCol, ridge * 0.85);
    },
    uSegs: 84,
    vSegs: 26,
    material: pal.fleshVC,
  });
  mainAtoll.scale.set(1.0, 1.38, 1.0);

  // Intertwined secondary bone root-strand weaving around the main atoll ring
  const braidRing = organicRing(ringHolder, {
    majorRadius: 4.95,
    minorRxFn: (phi) => 0.22 + 0.08 * Math.sin(phi * 4),
    minorRyFn: () => 0.18,
    waveZFn: (phi) => -0.62 * Math.sin(phi * 3),
    fluteAmp: 0.16,
    fluteCount: 4,
    uSegs: 76,
    vSegs: 14,
    material: pal.bone,
  });
  braidRing.scale.set(1.0, 1.38, 1.0);

  // Glowing vascular nerve-ring woven inside the atoll rim
  const nerveRing = organicRing(ringHolder, {
    majorRadius: 3.92,
    minorRxFn: () => 0.08,
    minorRyFn: () => 0.08,
    waveZFn: (phi) => 0.35 * Math.sin(phi * 4),
    uSegs: 72,
    vSegs: 10,
    material: pal.nerve,
  });
  nerveRing.scale.set(1.0, 1.38, 1.0);

  // Six soaring vaulted root-arches rising from the atoll rim to crown the central biosphere dome
  for (let k = 0; k < 6; k++) {
    const a = k * ((Math.PI * 2) / 6) + Math.PI / 6;
    const x0 = Math.cos(a) * 4.25;
    const z0 = Math.sin(a) * 5.85;
    boneArch(root, {
      points: [
        [x0, -0.35, z0],
        [x0 * 0.78, 1.65, z0 * 0.78],
        [x0 * 0.36, 2.95, z0 * 0.36],
        [0, 3.35, 0],
      ],
      radiusFn: (t) => 0.38 * (1 - 0.52 * t) + 0.1,
      fluteAmp: 0.2,
      fluteCount: 5,
      segs: 36,
      sides: 14,
      material: pal.bone,
    });

    // Lower counter-arch cupping the open ventral lagoon sanctuary
    boneArch(root, {
      points: [
        [x0, -0.45, z0],
        [x0 * 0.65, -1.78, z0 * 0.65],
        [x0 * 0.22, -2.08, z0 * 0.22],
        [0, -1.85, 0],
      ],
      radiusFn: (t) => 0.26 * (1 - 0.55 * t) + 0.07,
      fluteAmp: 0.16,
      fluteCount: 4,
      segs: 32,
      sides: 12,
      material: pal.bone,
    });
  }

  // Central suspended glowing biosphere sanctuary dome floating in the open atoll eye
  const biosphere = pulsingOrgan(root, {
    center: [0, 0.58, 0],
    scale: [2.25, 1.68, 2.85],
    lobeFreq: 5,
    lobeAmp: 0.09,
    material: pal.core,
    innerMaterial: pal.warmCore,
  });

  // Sculpted organic coral-canopy crown arches & glowing spore-domes atop the biosphere
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI * 0.5);
    const cx = Math.cos(a) * 1.15;
    const cz = Math.sin(a) * 1.45;
    // Sculpted curving horn-arch framing the upper crown
    boneArch(root, {
      points: [
        [cx * 1.6, 2.15, cz * 1.6],
        [cx * 1.25, 3.35, cz * 1.25],
        [cx * 0.45, 4.15, cz * 0.45],
        [0, 4.45, 0],
      ],
      radiusFn: (t) => 0.22 * (1 - 0.75 * t) + 0.03,
      fluteAmp: 0.18,
      fluteCount: 4,
      segs: 24,
      sides: 10,
      material: pal.bone,
    });
    // Secondary glowing nursery spore-pod nestled beneath the crown arches
    pulsingOrgan(root, {
      center: [cx * 0.95, 2.35, cz * 0.95],
      scale: [0.58, 0.48, 0.64],
      lobeFreq: 3,
      lobeAmp: 0.1,
      material: k % 2 === 0 ? pal.warmCore : pal.nerve,
    });
  }
  // Crown apex glowing spire-beacon
  pulsingOrgan(root, {
    center: [0, 3.65, 0],
    scale: [0.68, 0.95, 0.68],
    lobeFreq: 4,
    lobeAmp: 0.1,
    material: pal.core,
    innerMaterial: pal.warmCore,
  });

  // Billowing gossamer spore-curtains sweeping off the port & starboard atoll flanks
  const curtains = [];
  for (const side of [-1, 1]) {
    const holder = new THREE.Group();
    root.add(holder);
    curtains.push({ holder, side });

    gossamerSail(holder, {
      rootFn: (u) => {
        const phi = (u - 0.5) * Math.PI * 0.85;
        return [side * Math.cos(phi) * 4.45, 0.15 * Math.cos(phi * 2), Math.sin(phi) * 6.05];
      },
      tipFn: (u) => {
        const phi = (u - 0.5) * Math.PI * 0.92;
        const flare = Math.sin(u * Math.PI);
        return [side * (Math.cos(phi) * 4.95 + 2.45 * flare), -0.85 - 0.88 * flare, Math.sin(phi) * 6.55 + 1.85];
      },
      camberFn: (_u, v) => [side * Math.sin(v * Math.PI) * 0.35, -Math.sin(v * Math.PI) * 0.45, 0],
      ruffleAmp: 0.18,
      ruffleFreq: 9,
      uSegs: 42,
      vSegs: 14,
      material: pal.membrane,
      ribCount: 7,
      ribMaterial: pal.nerve,
      ribRadius: 0.022,
    });
  }

  // Four tethered satellite seed-buoys drifting gently beneath the ventral lagoon arches
  const buoys = [];
  const buoySpecs = [
    [-2.4, -2.55, -2.2, 0.64],
    [2.5, -2.4, -1.8, 0.58],
    [-2.1, -2.7, 2.5, 0.68],
    [2.3, -2.5, 2.4, 0.6],
  ];
  buoySpecs.forEach(([x, y, z, r], idx) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    root.add(g);
    buoys.push({ group: g, baseY: y, idx });

    pulsingOrgan(g, {
      center: [0, 0, 0],
      scale: [r, r * 1.15, r * 1.1],
      lobeFreq: 3,
      lobeAmp: 0.09,
      material: idx % 2 === 0 ? pal.warmCore : pal.core,
      innerMaterial: pal.nerve,
    });
    livingTendril(root, {
      points: [
        [x * 1.18, -0.55, z * 1.12],
        [x * 1.08, y * 0.52, z * 1.05],
        [x, y + r * 0.85, z],
      ],
      baseRadius: 0.075,
      tipRadius: 0.032,
      material: pal.nerve,
    });
  });

  // Grand prow figurehead arch
  boneArch(root, {
    points: [
      [-1.85, 0.25, -5.3],
      [-0.85, 0.95, -6.95],
      [0, 1.15, -7.85],
      [0.85, 0.95, -6.95],
      [1.85, 0.25, -5.3],
    ],
    radiusFn: (t) => 0.34 * (0.65 + 0.45 * Math.sin(t * Math.PI)),
    fluteAmp: 0.18,
    fluteCount: 5,
    segs: 36,
    sides: 12,
    material: pal.bone,
  });

  root.userData.addMotion((t) => {
    const b = 1 + 0.025 * Math.sin(t * 0.95);
    biosphere.scale.set(b, b, b);
    buoys.forEach((buoy) => {
      buoy.group.position.y = buoy.baseY + Math.sin(t * 1.2 + buoy.idx * 1.5) * 0.14;
    });
    curtains.forEach((c) => {
      c.holder.rotation.z = Math.sin(t * 0.9 + c.side) * 0.025;
    });
  });

  return root;
}

export function buildLargeConcept(classId, optionKey) {
  const key = `${classId}:${optionKey}`;
  switch (key) {
    case 'heavy:a': return buildHeavyOptionA();
    case 'heavy:b': return buildHeavyOptionB();
    case 'frigate:a': return buildFrigateOptionA();
    case 'frigate:b': return buildFrigateOptionB();
    case 'freighter:a': return buildFreighterOptionA();
    case 'freighter:b': return buildFreighterOptionB();
    default: throw new Error(`Unknown large xenobiology concept: ${key}`);
  }
}
