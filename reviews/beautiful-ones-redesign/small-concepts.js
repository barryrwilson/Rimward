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

// All ships are authored facing -Z (nose at -Z, tail at +Z, dorsal +Y)
// to match Rimward's canonical ship coordinate frame.

// ============================================================================
// 1. LIGHT — OPTION A: "SPORE-LOOM"
//    Helical botanical seedpod + three asymmetric spiraling gossamer sails.
// ============================================================================
function buildLightOptionA() {
  const pal = createXenoPalette({
    bone: '#c9bba8',
    flesh: '#2b244e',
    fleshDark: '#14152a',
    membrane: '#7d8be8',
    nerve: '#6cf5e8',
    core: '#9f82ff',
    warm: '#f7c58e',
    membraneOpacity: 0.76,
  });
  const root = createShipRoot('light-a-spore-loom', pal);
  const body = new THREE.Group();
  root.add(body);

  // Twisted seed-pod inner living nucleus (sleek tapered spindle with helical ribs)
  const boneCol = new THREE.Color('#e6ddd2');
  const fleshCol = new THREE.Color('#2d2552');
  const tealCol = new THREE.Color('#4a8fa3');

  organicLoft(body, {
    spineFn: (u) => {
      const z = -2.2 + u * 4.7;
      const swayY = Math.sin(u * Math.PI * 1.15) * 0.14;
      const swayX = Math.sin(u * Math.PI * 1.4) * 0.06;
      return [swayX, swayY, z];
    },
    profileFn: (u, theta) => {
      const env = Math.sin(Math.pow(u, 0.72) * Math.PI);
      const bulb = 1 + 0.32 * Math.exp(-Math.pow((u - 0.36) / 0.18, 2));
      const rx = 0.04 + 0.44 * env * bulb;
      const ry = 0.04 + 0.36 * env * bulb;
      const twist = u * 2.8;
      const ridge = 1 + 0.14 * Math.cos(theta * 3 + twist);
      return [Math.cos(theta) * rx * ridge, Math.sin(theta) * ry * ridge];
    },
    colorFn: (u, theta, _pos, out) => {
      const twist = u * 2.8;
      const crest = smoothstep(0.2, 0.9, Math.cos(theta * 3 + twist));
      out.copy(fleshCol).lerp(tealCol, smoothstep(0.5, 0.95, u) * 0.35).lerp(boneCol, crest * 0.78);
    },
    uSegs: 60,
    vSegs: 36,
    material: pal.fleshVC,
  });

  // Glowing embryonic seed-heart visible through anterior helical cleft
  const heart = pulsingOrgan(body, {
    center: [0, 0.08, -0.58],
    scale: [0.34, 0.28, 0.56],
    lobeFreq: 3,
    lobeAmp: 0.1,
    material: pal.core,
    innerMaterial: pal.warmCore,
  });

  // Three helical bone-keels & unfurling gossamer spore-sails at 120-degree intervals
  const sailsGroup = new THREE.Group();
  body.add(sailsGroup);

  for (let k = 0; k < 3; k++) {
    const baseAngle = k * ((Math.PI * 2) / 3) + 0.35;
    const scaleFactor = k === 0 ? 1.08 : (k === 1 ? 0.95 : 0.88);
    const sailHolder = new THREE.Group();
    sailsGroup.add(sailHolder);

    // Helical bone leading-edge spar spiraling out from the seedpod
    const sparPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const ang = baseAngle + t * 0.88;
      const rad = 0.22 + Math.sin(Math.pow(t, 0.82) * Math.PI * 0.85) * 1.95 * scaleFactor;
      const z = -1.65 + t * 3.85;
      sparPts.push([Math.cos(ang) * rad, Math.sin(ang) * rad * 0.88 + 0.05, z]);
    }
    boneArch(sailHolder, {
      points: sparPts,
      radiusFn: (t) => (0.11 * Math.sin(Math.pow(t, 0.55) * Math.PI * 0.92) + 0.015) * scaleFactor,
      fluteAmp: 0.16,
      fluteCount: 4,
      twist: 0.8,
      segs: 40,
      sides: 12,
      material: pal.bone,
    });

    // Translucent veined spore-sail sweeping between trunk and helical spar
    gossamerSail(sailHolder, {
      rootFn: (u) => {
        const ang = baseAngle + u * 0.55;
        const z = -1.3 + u * 3.55;
        const r = 0.24 * Math.sin(Math.pow(u, 0.7) * Math.PI) + 0.05;
        return [Math.cos(ang) * r, Math.sin(ang) * r + 0.04, z];
      },
      tipFn: (u) => {
        const ang = baseAngle + u * 1.18 + 0.14;
        const flare = Math.sin(Math.pow(u, 0.75) * Math.PI * 0.96);
        const rad = 0.28 + flare * 2.18 * scaleFactor;
        const z = -1.35 + u * 4.15;
        return [Math.cos(ang) * rad, Math.sin(ang) * rad * 0.9 + 0.04, z];
      },
      camberFn: (u, v) => {
        const ang = baseAngle + u * 0.85 + Math.PI * 0.5;
        const billow = Math.sin(v * Math.PI) * 0.28 * Math.sin(u * Math.PI);
        return [Math.cos(ang) * billow, Math.sin(ang) * billow, 0];
      },
      ruffleAmp: 0.075,
      ruffleFreq: 6,
      uSegs: 42,
      vSegs: 16,
      material: pal.membrane,
      ribCount: 5,
      ribMaterial: pal.nerve,
      ribRadius: 0.012,
    });

    // Trailing spore-pollen filament from each sail tip
    const tipEnd = sparPts[sparPts.length - 1];
    const endAng = baseAngle + 1.05;
    livingTendril(sailHolder, {
      points: [
        tipEnd,
        [tipEnd[0] * 0.95 + Math.cos(endAng) * 0.22, tipEnd[1] * 0.92, tipEnd[2] + 0.65],
        [tipEnd[0] * 0.72, tipEnd[1] * 0.82 - 0.08, tipEnd[2] + 1.45],
        [tipEnd[0] * 0.55, tipEnd[1] * 0.65 + 0.05, tipEnd[2] + 2.1],
      ],
      baseRadius: 0.026,
      tipRadius: 0.004,
      material: pal.bone,
      tipMaterial: pal.nerve,
    });

    root.userData.addMotion((t) => {
      sailHolder.rotation.z = Math.sin(t * 1.3 + k * 2.09) * 0.045;
    });
  }

  // Delicate forward sensory pollen-crown
  coralCrown(body, {
    origin: [0, 0.14, -1.95],
    direction: [0, 0.28, -1],
    count: 5,
    spread: 0.45,
    length: 0.55,
    radius: 0.022,
    material: pal.bone,
    tipMaterial: pal.nerve,
    seed: 11,
  });

  root.userData.addMotion((t) => {
    const breath = 1 + 0.025 * Math.sin(t * 1.7);
    heart.scale.setScalar(breath);
    sailsGroup.rotation.z = Math.sin(t * 0.55) * 0.07;
  });

  return root;
}

// ============================================================================
// 1. LIGHT — OPTION B: "NAUTILUS HARP"
//    Open wishbone coral-bone lyre suspending a glowing organ & harp membranes.
// ============================================================================
function buildLightOptionB() {
  const pal = createXenoPalette({
    bone: '#c8b9a8',
    flesh: '#261e48',
    fleshDark: '#121024',
    membrane: '#6ac4e2',
    nerve: '#7ef8e8',
    core: '#b87cff',
    warm: '#ffba7a',
    membraneOpacity: 0.72,
  });
  const root = createShipRoot('light-b-nautilus-harp', pal);

  // Sleek, tapered forward bone-and-flesh prow-crest joining the twin swept lyre-arms
  const boneCol = new THREE.Color('#cabba9');
  const fleshCol = new THREE.Color('#271d48');
  organicLoft(root, {
    spineFn: (u) => [0, Math.sin(u * Math.PI) * 0.12 - (1 - u) * 0.06, -2.85 + u * 1.65],
    profileFn: (u, theta) => {
      const env = Math.sin(Math.pow(u, 0.8) * Math.PI);
      const rx = 0.02 + 0.36 * env;
      const ry = 0.02 + 0.24 * env;
      const ridge = 1 + 0.22 * Math.cos(theta * 4);
      return [Math.cos(theta) * rx * ridge, Math.sin(theta) * ry * ridge];
    },
    colorFn: (u, theta, _pos, out) => {
      const crest = smoothstep(-0.1, 0.75, Math.sin(theta));
      out.copy(fleshCol).lerp(boneCol, crest * 0.85 * (0.4 + 0.6 * u));
    },
    uSegs: 40,
    vSegs: 28,
    material: pal.fleshVC,
  });

  // Twin sweeping sculpted calcareous lyre-horns enclosing an open hollow nave
  for (const side of [-1, 1]) {
    const outerPts = [
      [side * 0.08, 0.04, -2.55],
      [side * 0.88, 0.26, -1.25],
      [side * 1.78, 0.36, 0.05],
      [side * 1.52, 0.14, 1.45],
      [side * 0.62, -0.02, 2.55],
      [side * 0.16, 0.08, 3.15],
    ];
    boneArch(root, {
      points: outerPts,
      radiusFn: (t) => 0.155 * Math.sin(Math.pow(t, 0.6) * Math.PI * 0.94) + 0.022,
      fluteAmp: 0.22,
      fluteCount: 5,
      twist: side * 0.85,
      segs: 52,
      sides: 16,
      material: pal.bone,
    });

    // Lower secondary rib creating a double-arch cavity with vascular lace
    const lowerPts = [
      [side * 0.08, -0.05, -2.15],
      [side * 0.68, -0.34, -0.78],
      [side * 1.24, -0.36, 0.45],
      [side * 0.78, -0.18, 1.65],
      [side * 0.18, -0.04, 2.45],
    ];
    boneArch(root, {
      points: lowerPts,
      radiusFn: (t) => 0.085 * Math.sin(t * Math.PI) + 0.018,
      fluteAmp: 0.14,
      fluteCount: 3,
      segs: 40,
      sides: 12,
      material: pal.bone,
    });

    // Glowing vascular trabeculae bridging upper and lower bone ribs
    vascularLattice(root, {
      curveA: outerPts.slice(0, 5),
      curveB: lowerPts,
      strands: 11,
      archOut: [side * 0.14, 0.02, 0],
      radius: 0.022,
      material: pal.lattice,
    });

    // Resonant harp-membrane spanning from the central suspended core out to each lyre arm
    gossamerSail(root, {
      rootFn: (u) => [side * (0.28 + 0.12 * Math.sin(u * Math.PI)), 0.02, -1.05 + u * 2.45],
      tipFn: (u) => {
        const s = Math.sin(u * Math.PI);
        return [side * (0.42 + 1.28 * s), 0.24 * s, -1.2 + u * 3.25];
      },
      camberFn: (u, v) => [0, Math.sin(v * Math.PI) * 0.18, 0],
      ruffleAmp: 0.045,
      ruffleFreq: 8,
      uSegs: 36,
      vSegs: 14,
      material: pal.membrane,
      ribCount: 7,
      ribMaterial: pal.nerve,
      ribRadius: 0.011,
    });

    // Sweeping dorsal fin-veil unfurling off the outer lyre ridge
    gossamerSail(root, {
      rootFn: (u) => [side * (0.8 + 0.9 * Math.sin(u * Math.PI)), 0.28 * Math.sin(u * Math.PI), -1.1 + u * 3.4],
      tipFn: (u) => [side * (1.25 + 1.15 * Math.sin(u * Math.PI)), 0.72 * Math.sin(u * Math.PI), -0.7 + u * 3.8],
      camberFn: (_u, v) => [side * Math.sin(v * Math.PI) * 0.12, 0, 0],
      ruffleAmp: 0.06,
      ruffleFreq: 6,
      uSegs: 28,
      vSegs: 10,
      material: pal.membrane,
      ribCount: 4,
      ribMaterial: pal.bone,
      ribRadius: 0.016,
    });
  }

  // Branching coral sensory antlers at the tapered prow
  coralCrown(root, {
    origin: [0, 0.08, -2.55],
    direction: [0, 0.28, -1],
    count: 5,
    spread: 0.52,
    length: 0.65,
    radius: 0.02,
    material: pal.bone,
    tipMaterial: pal.nerve,
    seed: 19,
  });

  // Suspended floating organ-heart held inside the open lyre negative space
  const coreGroup = new THREE.Group();
  root.add(coreGroup);
  pulsingOrgan(coreGroup, {
    center: [0, 0.04, 0.12],
    scale: [0.46, 0.34, 0.98],
    lobeFreq: 4,
    lobeAmp: 0.11,
    material: pal.flesh,
    innerMaterial: pal.warmCore,
  });
  // Translucent dorsal hood over the organ
  sculptedShell(coreGroup, {
    pointFn: (u, v) => {
      const z = -0.85 + u * 2.05;
      const ang = (v - 0.5) * Math.PI * 1.1;
      const env = Math.sin(u * Math.PI);
      const r = 0.54 * (0.35 + 0.65 * env);
      return [Math.sin(ang) * r, Math.cos(ang) * r * 0.72 + 0.15, z];
    },
    thicknessFn: (u) => 0.06 * Math.sin(u * Math.PI) + 0.02,
    uSegs: 28,
    vSegs: 18,
    material: pal.core,
  });

  // Trailing central resonance filaments bridging the aft lyre tips
  for (let i = -1; i <= 1; i++) {
    livingTendril(root, {
      points: [
        [i * 0.14, 0.02, 1.05],
        [i * 0.24, -0.05 + Math.abs(i) * 0.06, 2.15],
        [i * 0.1, 0.04, 3.35],
      ],
      baseRadius: 0.03,
      tipRadius: 0.004,
      material: pal.nerve,
      tipMaterial: pal.warmCore,
    });
  }

  root.userData.addMotion((t) => {
    coreGroup.position.y = Math.sin(t * 1.8) * 0.06;
    const s = 1 + 0.03 * Math.sin(t * 2.1);
    coreGroup.scale.set(s, 1 / Math.sqrt(s), s);
  });

  return root;
}

// ============================================================================
// 2. ACE — OPTION A: "THORN-CILIA"
//    Ultra-sleek tri-radial sickle-blade siphonophore dart with nerve arcs.
// ============================================================================
function buildAceOptionA() {
  const pal = createXenoPalette({
    bone: '#c7b9aa',
    flesh: '#241b48',
    fleshDark: '#100d24',
    membrane: '#9866e8',
    nerve: '#5ff9f2',
    core: '#b86bff',
    warm: '#ff967a',
    veinIntensity: 0.92,
    membraneOpacity: 0.72,
  });
  const root = createShipRoot('ace-a-thorn-cilia', pal);

  // Needle-sharp undulating spine core
  const boneCol = new THREE.Color('#e2dbd5');
  const fleshCol = new THREE.Color('#241b48');
  organicLoft(root, {
    spineFn: (u) => [0, Math.sin(u * Math.PI * 1.3) * 0.1, -3.1 + u * 6.0],
    profileFn: (u, theta) => {
      const nose = Math.pow(u, 0.6);
      const tail = Math.pow(1 - u, 0.85);
      const env = nose * tail * 2.6;
      const rx = 0.025 + 0.34 * env;
      const ry = 0.025 + 0.3 * env;
      const tri = 1 + 0.18 * Math.cos(theta * 3 - Math.PI * 0.5);
      return [Math.cos(theta) * rx * tri, Math.sin(theta) * ry * tri];
    },
    colorFn: (u, theta, _pos, out) => {
      const rib = smoothstep(0.3, 0.92, Math.cos(theta * 3 - Math.PI * 0.5));
      out.copy(fleshCol).lerp(boneCol, rib * 0.8 * (1 - u * 0.4));
    },
    uSegs: 64,
    vSegs: 36,
    material: pal.fleshVC,
  });

  // Three swept sickle-curved calcareous keels (top + two wide lower-lateral vanes)
  const vaneAngles = [Math.PI * 0.5, -Math.PI * 0.16, Math.PI * 1.16];
  const vaneScales = [0.85, 1.18, 1.18];
  const vanes = [];

  vaneAngles.forEach((ang, idx) => {
    const sc = vaneScales[idx];
    const holder = new THREE.Group();
    root.add(holder);
    vanes.push(holder);

    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    // Primary swept sickle cartilage blade
    const outerSpar = [
      [cosA * 0.12, sinA * 0.12, -2.35],
      [cosA * 0.88 * sc, sinA * 0.88 * sc, -0.85],
      [cosA * 1.98 * sc, sinA * 1.98 * sc, 0.85],
      [cosA * 2.35 * sc, sinA * 2.35 * sc, 2.35],
      [cosA * 1.82 * sc, sinA * 1.82 * sc, 3.15],
    ];
    boneArch(holder, {
      points: outerSpar,
      radiusFn: (t) => (0.13 * Math.sin(Math.pow(t, 0.5) * Math.PI * 0.95) + 0.014) * sc,
      fluteAmp: 0.18,
      fluteCount: 4,
      segs: 46,
      sides: 12,
      material: pal.bone,
    });

    // Inner secondary arch carving a dramatic pierced negative-space cutout
    const innerSpar = [
      [cosA * 0.22, sinA * 0.22, -1.1],
      [cosA * 0.95 * sc, sinA * 0.95 * sc, 0.35],
      [cosA * 1.18 * sc, sinA * 1.18 * sc, 1.55],
      [cosA * 0.32, sinA * 0.32, 2.15],
    ];
    boneArch(holder, {
      points: innerSpar,
      radiusFn: (t) => 0.06 * Math.sin(t * Math.PI) + 0.015,
      fluteAmp: 0.08,
      fluteCount: 3,
      segs: 28,
      sides: 10,
      material: pal.bone,
    });

    // Crackling bioluminescent nerve-lattice inside the pierced blade gap
    vascularLattice(holder, {
      curveA: outerSpar.slice(1, 5),
      curveB: innerSpar,
      strands: 8,
      archOut: [0, 0, 0.08],
      radius: 0.016,
      material: pal.nerve,
    });

    // Razor-swept translucent velocity membrane trailing off each sickle blade
    gossamerSail(holder, {
      rootFn: (u) => [cosA * (0.28 + 0.72 * Math.sin(u * Math.PI)) * sc, sinA * (0.28 + 0.72 * Math.sin(u * Math.PI)) * sc, -1.2 + u * 3.3],
      tipFn: (u) => {
        const sweep = Math.pow(u, 0.78);
        return [cosA * (0.2 + 2.05 * sweep) * sc, sinA * (0.2 + 2.05 * sweep) * sc, -1.6 + u * 4.55];
      },
      camberFn: (u, v) => [-sinA * Math.sin(v * Math.PI) * 0.14, cosA * Math.sin(v * Math.PI) * 0.14, 0],
      ruffleAmp: 0.05,
      ruffleFreq: 8,
      uSegs: 36,
      vSegs: 14,
      material: pal.membrane,
      ribCount: 4,
      ribMaterial: pal.nerve,
      ribRadius: 0.01,
    });

    // Whip-like cilia streaming behind the blade tip
    const end = outerSpar[outerSpar.length - 1];
    livingTendril(holder, {
      points: [
        end,
        [end[0] * 0.92, end[1] * 0.92, end[2] + 0.85],
        [end[0] * 0.76 + sinA * 0.18, end[1] * 0.76 - cosA * 0.18, end[2] + 1.85],
        [end[0] * 0.58, end[1] * 0.58, end[2] + 2.65],
      ],
      baseRadius: 0.025,
      tipRadius: 0.003,
      material: pal.nerve,
      tipMaterial: pal.warmCore,
    });
  });

  // Glowing dorsal slipstream pulse sac
  pulsingOrgan(root, {
    center: [0, 0.06, -0.55],
    scale: [0.22, 0.24, 0.85],
    lobeFreq: 3,
    lobeAmp: 0.08,
    material: pal.core,
    innerMaterial: pal.nerve,
  });

  root.userData.addMotion((t) => {
    vanes.forEach((v, i) => {
      v.rotation.z = Math.sin(t * 2.4 + i * 2.1) * 0.032;
    });
  });

  return root;
}

// ============================================================================
// 2. ACE — OPTION B: "GOSSAMER SCYTHE"
//    Asymmetric split twin-tusk bone prow + sweeping pierced lace-vein wing.
// ============================================================================
function buildAceOptionB() {
  const pal = createXenoPalette({
    bone: '#cbbcae',
    flesh: '#291e46',
    fleshDark: '#131026',
    membrane: '#8c69d6',
    nerve: '#68e8ff',
    core: '#a86cff',
    warm: '#ffac82',
    veinIntensity: 0.86,
    membraneOpacity: 0.78,
  });
  const root = createShipRoot('ace-b-gossamer-scythe', pal);

  // Split twin curved bone mandibles / tusks curving asymmetrically forward
  const leftTusk = [
    [-0.14, 0.05, 2.3],
    [-0.45, 0.12, 0.7],
    [-0.62, 0.14, -0.8],
    [-0.44, 0.06, -2.25],
    [-0.12, -0.02, -3.15],
  ];
  const rightTusk = [
    [0.14, -0.04, 2.1],
    [0.52, -0.08, 0.6],
    [0.72, -0.04, -0.7],
    [0.52, 0.08, -2.0],
    [0.18, 0.14, -2.75],
  ];

  boneArch(root, {
    points: leftTusk,
    radiusFn: (t) => 0.22 * Math.sin(Math.pow(t, 0.7) * Math.PI * 0.95) + 0.02,
    fluteAmp: 0.16,
    fluteCount: 5,
    twist: 0.7,
    segs: 52,
    sides: 16,
    material: pal.bone,
  });
  boneArch(root, {
    points: rightTusk,
    radiusFn: (t) => 0.18 * Math.sin(Math.pow(t, 0.7) * Math.PI * 0.95) + 0.02,
    fluteAmp: 0.15,
    fluteCount: 4,
    twist: -0.6,
    segs: 48,
    sides: 14,
    material: pal.bone,
  });

  // Glowing violet vascular trabeculae bridging the open split between tusks
  vascularLattice(root, {
    curveA: leftTusk,
    curveB: rightTusk,
    strands: 12,
    archOut: [0, 0.16, 0],
    radius: 0.024,
    material: pal.lattice,
  });

  // Living slipstream heart suspended inside the split bow
  const core = pulsingOrgan(root, {
    center: [0.02, 0.04, -0.45],
    scale: [0.36, 0.26, 0.95],
    lobeFreq: 3,
    lobeAmp: 0.09,
    material: pal.flesh,
    innerMaterial: pal.nerve,
  });

  // Dramatic asymmetric sweeping scythe-wing (dominant port sweep, counter-balanced starboard blade)
  const wingConfigs = [
    { side: -1, span: 2.85, sweepBack: 2.45, lift: 0.55, thick: 0.13 },
    { side: 1, span: 1.95, sweepBack: 1.9, lift: -0.32, thick: 0.1 },
  ];
  const wingHolders = [];

  wingConfigs.forEach((cfg, idx) => {
    const holder = new THREE.Group();
    root.add(holder);
    wingHolders.push(holder);

    const leadPts = [
      [cfg.side * 0.42, 0.05, -1.2],
      [cfg.side * (cfg.span * 0.48), cfg.lift * 0.35, -0.15],
      [cfg.side * (cfg.span * 0.88), cfg.lift * 0.8, 1.05],
      [cfg.side * cfg.span, cfg.lift, cfg.sweepBack],
    ];
    boneArch(holder, {
      points: leadPts,
      radiusFn: (t) => cfg.thick * (1.1 - 0.85 * t),
      fluteAmp: 0.16,
      fluteCount: 4,
      segs: 40,
      sides: 12,
      material: pal.bone,
    });

    gossamerSail(holder, {
      rootFn: (u) => [cfg.side * (0.35 + 0.15 * Math.sin(u * Math.PI)), 0, -1.1 + u * 3.1],
      tipFn: (u) => {
        const s = Math.pow(u, 0.68);
        const scallop = 1 - 0.14 * Math.pow(Math.sin(u * Math.PI * 3), 2);
        return [
          cfg.side * (0.38 + (cfg.span - 0.38) * s * scallop),
          cfg.lift * s + Math.sin(u * Math.PI) * 0.12,
          -1.15 + u * (cfg.sweepBack + 1.25),
        ];
      },
      camberFn: (u, v) => [0, Math.sin(v * Math.PI) * 0.22 * (idx === 0 ? 1 : -0.7), 0],
      ruffleAmp: 0.06,
      ruffleFreq: 6,
      uSegs: 42,
      vSegs: 16,
      material: pal.membrane,
      ribCount: 6,
      ribMaterial: pal.bone,
      ribRadius: 0.022,
    });
  });

  // Forward coral-filament crest on the longer left tusk
  coralCrown(root, {
    origin: [-0.24, 0.06, -2.5],
    direction: [-0.2, 0.4, -1],
    count: 4,
    spread: 0.42,
    length: 0.58,
    radius: 0.018,
    material: pal.bone,
    tipMaterial: pal.nerve,
    seed: 29,
  });

  // Braided aft nerve streamers
  for (const s of [-1, 1]) {
    livingTendril(root, {
      points: [
        [s * 0.16, 0, 2.05],
        [s * 0.34, s * 0.14, 2.85],
        [s * 0.12, -s * 0.08, 3.65],
      ],
      baseRadius: 0.045,
      tipRadius: 0.005,
      material: pal.flesh,
      tipMaterial: pal.nerve,
    });
  }

  root.userData.addMotion((t) => {
    wingHolders[0].rotation.z = Math.sin(t * 2.1) * 0.055;
    wingHolders[1].rotation.z = -Math.sin(t * 2.1 + 0.4) * 0.065;
    const pulse = 1 + 0.04 * Math.sin(t * 2.5);
    core.scale.setScalar(pulse);
  });

  return root;
}

// ============================================================================
// 3. CUTTER — OPTION A: "CHALICE-KIN"
//    Six-petaled blooming coral-bone calyx cradling a warm glowing core.
// ============================================================================
function buildCutterOptionA() {
  const pal = createXenoPalette({
    bone: '#c7b8a8',
    flesh: '#26244f',
    fleshDark: '#121329',
    membrane: '#6fd3d9',
    nerve: '#7ef8e4',
    core: '#88b8ff',
    warm: '#ffba7c',
    membraneOpacity: 0.74,
  });
  const root = createShipRoot('cutter-a-chalice-kin', pal);

  // Braided three-strand muscular stem-tail anchoring the blooming calyx
  for (let k = 0; k < 3; k++) {
    const a0 = k * ((Math.PI * 2) / 3);
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const a = a0 + t * 2.5;
      const rad = 0.44 * Math.pow(1 - t, 0.85) + 0.04;
      pts.push([Math.cos(a) * rad, Math.sin(a) * rad, 0.25 + t * 3.15]);
    }
    boneArch(root, {
      points: pts,
      radiusFn: (t) => 0.22 * Math.pow(1 - t, 0.72) + 0.025,
      fluteAmp: 0.14,
      fluteCount: 4,
      segs: 42,
      sides: 12,
      material: k === 0 ? pal.bone : pal.flesh,
    });
  }

  // Warm bioluminescent sanctuary-pearl nestled safely inside the open calyx
  const pearl = pulsingOrgan(root, {
    center: [0, 0.02, -0.58],
    scale: [0.62, 0.58, 0.82],
    lobeFreq: 4,
    lobeAmp: 0.08,
    material: pal.warmCore,
    innerMaterial: pal.nerve,
  });

  // Six elongated, bone-ribbed organic guard-fronds cupping gracefully forward
  const boneCol = new THREE.Color('#cabaa8');
  const violetCol = new THREE.Color('#34255c');
  const petals = [];

  for (let k = 0; k < 6; k++) {
    const ang = k * ((Math.PI * 2) / 6) + Math.PI / 6;
    const isMajor = k % 2 === 0;
    const petalLen = isMajor ? 2.85 : 2.35;
    const flareR = isMajor ? 1.48 : 1.18;
    const holder = new THREE.Group();
    holder.rotation.z = ang;
    root.add(holder);
    petals.push({ holder, ang, isMajor });

    // Sculpted twin bone-ribs framing each open-cutout calyx frond
    for (const s of [-1, 1]) {
      const ribPts = [
        [s * 0.12, 0.42, 0.55],
        [s * (isMajor ? 0.48 : 0.36), 0.48 + flareR * 0.58, 0.55 - petalLen * 0.36],
        [s * (isMajor ? 0.36 : 0.26), 0.46 + flareR * 0.94, 0.55 - petalLen * 0.74],
        [0, 0.42 + flareR * 0.62, 0.55 - petalLen],
      ];
      boneArch(holder, {
        points: ribPts,
        radiusFn: (t) => (isMajor ? 0.11 : 0.085) * (1.05 - 0.72 * t) + 0.015,
        fluteAmp: 0.16,
        fluteCount: 4,
        segs: 30,
        sides: 10,
        material: pal.bone,
      });
    }

    // Translucent veined inner calyx membrane stretched between the twin bone ribs
    gossamerSail(holder, {
      rootFn: (u) => [
        -(isMajor ? 0.46 : 0.34) * Math.sin(Math.pow(u, 0.7) * Math.PI),
        0.44 + flareR * Math.sin(Math.pow(u, 0.74) * Math.PI * 0.86) - (u > 0.74 ? Math.pow((u - 0.74) / 0.26, 2) * 0.28 : 0),
        0.52 - u * petalLen,
      ],
      tipFn: (u) => [
        (isMajor ? 0.46 : 0.34) * Math.sin(Math.pow(u, 0.7) * Math.PI),
        0.44 + flareR * Math.sin(Math.pow(u, 0.74) * Math.PI * 0.86) - (u > 0.74 ? Math.pow((u - 0.74) / 0.26, 2) * 0.28 : 0),
        0.52 - u * petalLen,
      ],
      camberFn: (u, v) => [0, Math.sin(v * Math.PI) * 0.18 * Math.sin(u * Math.PI), 0],
      ruffleAmp: 0.03,
      ruffleFreq: 6,
      uSegs: 28,
      vSegs: 12,
      material: pal.membrane,
      ribCount: 5,
      ribMaterial: pal.nerve,
      ribRadius: 0.01,
    });

    // Sculpted flesh-and-bone keel collar at the base of each frond
    sculptedShell(holder, {
      pointFn: (u, v) => {
        const z = 0.65 - u * 1.15;
        const w = Math.sin(u * Math.PI) * (isMajor ? 0.42 : 0.32);
        const phi = (v - 0.5) * 2;
        return [phi * w, 0.38 + u * flareR * 0.56 + (1 - phi * phi) * 0.14, z];
      },
      thicknessFn: (u) => 0.11 * (1 - 0.5 * u) + 0.03,
      colorFn: (u, _v, isOuter, out) => {
        out.copy(isOuter ? boneCol : violetCol).lerp(violetCol, isOuter ? u * 0.45 : 0.2);
      },
      uSegs: 20,
      vSegs: 12,
      material: pal.boneVC,
    });

    // Bioluminescent stamen-filament curling inside each major frond
    if (isMajor) {
      livingTendril(holder, {
        points: [
          [0, 0.38, 0.12],
          [0, 0.88, -0.82],
          [0, 0.96, -1.82],
          [0, 0.66, -2.42],
        ],
        baseRadius: 0.034,
        tipRadius: 0.008,
        material: pal.nerve,
        tipMaterial: pal.warmCore,
      });
    }
  }

  // Three flowing aft stabilizer veils sprouting from the braided tail
  for (let k = 0; k < 3; k++) {
    const a = k * ((Math.PI * 2) / 3) + 0.5;
    const c = Math.cos(a), s = Math.sin(a);
    gossamerSail(root, {
      rootFn: (u) => [c * 0.16 * (1 - u * 0.5), s * 0.16 * (1 - u * 0.5), 0.75 + u * 2.35],
      tipFn: (u) => {
        const w = Math.sin(u * Math.PI) * 1.15;
        return [c * (0.28 + w), s * (0.28 + w), 0.95 + u * 2.65];
      },
      camberFn: (_u, v) => [-s * Math.sin(v * Math.PI) * 0.14, c * Math.sin(v * Math.PI) * 0.14, 0],
      ruffleAmp: 0.06,
      ruffleFreq: 6,
      uSegs: 28,
      vSegs: 12,
      material: pal.membrane,
      ribCount: 4,
      ribMaterial: pal.nerve,
      ribRadius: 0.011,
    });
  }

  root.userData.addMotion((t) => {
    const open = Math.sin(t * 1.15) * 0.04;
    petals.forEach((p, i) => {
      p.holder.rotation.x = open + Math.sin(t * 1.5 + i) * 0.015;
    });
    const pulse = 1 + 0.045 * Math.sin(t * 1.6);
    pearl.scale.setScalar(pulse);
  });

  return root;
}

// ============================================================================
// 3. CUTTER — OPTION B: "AURELIA RING"
//    Living toroidal bone-wreath symbiont with open eye, prism heart & veils.
// ============================================================================
function buildCutterOptionB() {
  const pal = createXenoPalette({
    bone: '#c8baaa',
    flesh: '#27224b',
    fleshDark: '#121329',
    membrane: '#74a8eb',
    nerve: '#6ff7ec',
    core: '#9b7dff',
    warm: '#f7c188',
    membraneOpacity: 0.75,
  });
  const root = createShipRoot('cutter-b-aurelia-ring', pal);

  // Tilted organic bone-and-flesh wreath oriented into the slipstream
  const ringGroup = new THREE.Group();
  ringGroup.rotation.x = Math.PI * 0.34; // tilted graceful halo angle
  root.add(ringGroup);

  const boneCol = new THREE.Color('#e6dfd6');
  const fleshCol = new THREE.Color('#2b2352');

  organicRing(ringGroup, {
    majorRadius: 1.55,
    minorRxFn: (phi) => 0.28 + 0.08 * Math.cos(phi * 2) + 0.04 * Math.sin(phi * 3),
    minorRyFn: (phi) => 0.2 + 0.05 * Math.sin(phi * 2),
    waveZFn: (phi) => 0.24 * Math.sin(phi * 2),
    fluteAmp: 0.14,
    fluteCount: 5,
    colorFn: (_phi, theta, out) => {
      const outer = smoothstep(-0.2, 0.85, Math.cos(theta));
      out.copy(fleshCol).lerp(boneCol, outer * 0.85);
    },
    uSegs: 72,
    vSegs: 24,
    material: pal.fleshVC,
  });

  // Secondary thinner calcareous outer halo arch with vascular webbing
  organicRing(ringGroup, {
    majorRadius: 1.98,
    minorRxFn: (phi) => 0.075 + 0.03 * Math.cos(phi * 3),
    minorRyFn: () => 0.06,
    waveZFn: (phi) => -0.18 * Math.cos(phi * 2),
    fluteAmp: 0.1,
    fluteCount: 3,
    uSegs: 64,
    vSegs: 14,
    material: pal.bone,
  });

  // Three webbed vascular arches spanning the hollow center to hold the central prism-organ
  for (let k = 0; k < 3; k++) {
    const a = k * ((Math.PI * 2) / 3) + 0.3;
    const c = Math.cos(a), s = Math.sin(a);
    boneArch(ringGroup, {
      points: [
        [c * 1.48, s * 1.48, 0.22 * Math.sin(a * 2)],
        [c * 0.92, s * 0.92, 0.28],
        [c * 0.35, s * 0.35, 0.08],
        [0, 0, 0],
      ],
      radiusFn: (t) => 0.11 * (1 - 0.55 * t) + 0.025,
      fluteAmp: 0.1,
      fluteCount: 4,
      segs: 24,
      sides: 10,
      material: pal.bone,
    });
    // Glowing nerve vein along each spoke
    boneArch(ringGroup, {
      points: [
        [c * 1.44, s * 1.44, 0.22 * Math.sin(a * 2) - 0.08],
        [c * 0.88, s * 0.88, 0.15],
        [0, 0, -0.06],
      ],
      radiusFn: () => 0.022,
      fluteAmp: 0,
      segs: 18,
      sides: 8,
      material: pal.nerve,
    });
  }

  // Central suspended prism-organ floating in the ring's eye
  const hubOrgan = pulsingOrgan(ringGroup, {
    center: [0, 0, 0],
    scale: [0.46, 0.46, 0.62],
    lobeFreq: 3,
    lobeAmp: 0.12,
    material: pal.core,
    innerMaterial: pal.warmCore,
  });

  // Twin sweeping gossamer veil-ribbons trailing astern from the flanks of the ring
  const veils = [];
  for (const side of [-1, 1]) {
    const veilHolder = new THREE.Group();
    root.add(veilHolder);
    veils.push(veilHolder);

    gossamerSail(veilHolder, {
      rootFn: (u) => [side * (1.42 - u * 0.68), 0.12 * Math.sin(u * Math.PI), 0.15 + u * 2.85],
      tipFn: (u) => [side * (1.88 + Math.sin(u * Math.PI) * 0.55 - u * 0.72), -0.22 * u + 0.22 * Math.sin(u * Math.PI), 0.35 + u * 3.15],
      camberFn: (_u, v) => [0, Math.sin(v * Math.PI) * 0.16, 0],
      ruffleAmp: 0.09,
      ruffleFreq: 7,
      uSegs: 40,
      vSegs: 14,
      material: pal.membrane,
      ribCount: 5,
      ribMaterial: pal.nerve,
      ribRadius: 0.012,
    });

    // Forward coral-branch feeler trees on the prow rim
    coralCrown(root, {
      origin: [side * 0.78, 0.42, -1.25],
      direction: [side * 0.28, 0.22, -1],
      count: 3,
      spread: 0.38,
      length: 0.65,
      radius: 0.024,
      material: pal.bone,
      tipMaterial: pal.nerve,
      seed: side > 0 ? 41 : 53,
    });
  }

  root.userData.addMotion((t) => {
    ringGroup.rotation.z = Math.sin(t * 0.75) * 0.12;
    hubOrgan.rotation.y = t * 0.5;
    veils.forEach((v, i) => {
      v.rotation.y = Math.sin(t * 1.55 + i * Math.PI) * 0.05;
    });
  });

  return root;
}

export function buildSmallConcept(classId, optionKey) {
  const key = `${classId}:${optionKey}`;
  switch (key) {
    case 'light:a': return buildLightOptionA();
    case 'light:b': return buildLightOptionB();
    case 'ace:a': return buildAceOptionA();
    case 'ace:b': return buildAceOptionB();
    case 'cutter:a': return buildCutterOptionA();
    case 'cutter:b': return buildCutterOptionB();
    default: throw new Error(`Unknown small xenobiology concept: ${key}`);
  }
}
