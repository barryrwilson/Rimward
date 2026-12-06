/**
 * Distinct Mech vs Living Afterburner VFX regression test.
 *
 * Verifies:
 *  1. Zero Math.random() draws during active afterburner updates for both
 *     Mech and Living ships (boot RNG parity preserved).
 *  2. Zero solid ribbon meshes or screen-edge speed-line overlays in the FX tree.
 *  3. Mech (built) ships activate the volumetric Mech stack (nozzle-anchored
 *     3-layer 3D-FBM plasma jet + Mach shock-diamond core + vacuum-expansion
 *     ion bell + stern PointLight + fine micro-sparks) in faction glow/beacon
 *     colors, keeping all Living VFX hidden, and overdrive the built GLB
 *     thruster plume cleanly.
 *  4. Living ships (Player Living Hull, Beautiful Ones, Unknowables) activate
 *     the organic Living stack (skin-hugging 3D-FBM current wave + unfurling
 *     3D pelagic silk fin-veils + pinpoint bioluminescent plankton motes),
 *     keeping all Mech VFX hidden, surge hull veins + underLight above cruise,
 *     and adapt hue to live bio mood & faction.
 *  5. First-person camera cleanly hides all aft hull/wake FX (no lens clip, no
 *     screen-edge clutter).
 *  6. reducedMotion suppresses particles/mist while preserving calm steady
 *     overdrive glow.
 *  7. Hull swap (Mech <-> Living), docking, death, and systemLoaded cleanly
 *     reset world-space clouds/mist and engine lights.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/afterburner-fx-test.mjs
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';

import { seedBootRandom, installDomStubs } from './lib/boot-harness.mjs';
import { createCtx } from '../src/core/ctx.js';
import { createShipState } from '../src/game/state.js';
import { styleFor } from '../src/game/faction-style.js';
import { configureShipAssetFileReader, primeShipAsset } from '../src/systems/ship-assets.js';
import { initShip, remountPlayerHull } from '../src/systems/ship.js';

configureShipAssetFileReader((assetPath) =>
  readFile(new URL(`../public${assetPath}`, import.meta.url)));

seedBootRandom();
installDomStubs();

const DT = 1 / 60;

function makeSceneCtx() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 20000);
  const ctx = createCtx({ scene, camera, renderer: null });
  ctx.bio = { mood: 'serene', wounds: 0, growth: 0, speedFactor: 1 };
  ctx.flags.docked = false;
  ctx.flags.camera = 'chase';
  ctx.settings.reducedMotion = false;
  return ctx;
}

function tickShip(ctx, shipSys, n) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    shipSys.update(DT);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function fxOf(ctx) {
  const node = ctx.scene.getObjectByName('player-afterburner-fx');
  assert.ok(node && node.userData.afterburnerFx, 'player-afterburner-fx mounted in scene');
  return node.userData.afterburnerFx;
}

function pulseBurn(ctx, shipSys, frames = 24) {
  ctx.player.power = 100;
  ctx.ship.burnerReadyAt = 0;
  ctx.input.throttle = 1;
  ctx.input.afterburnerPressed = true;
  tickShip(ctx, shipSys, 1);
  ctx.input.afterburnerPressed = false;
  tickShip(ctx, shipSys, frames - 1);
}

await primeShipAsset('freehold', 'light', 'trader');
await primeShipAsset('veridian', 'cutter', 'trader');
await primeShipAsset('ferrous', 'frigate', 'trader');
await primeShipAsset('beautiful', 'light', 'trader');
await primeShipAsset('unknowables', 'light', 'trader');

// ---------------------------------------------------------------------------
// 1. Living starter hull: volumetric pelagic mist, pinpoint spores, vein surge
// ---------------------------------------------------------------------------
{
  const ctx = makeSceneCtx();
  const shipSys = initShip(ctx);
  const fx = fxOf(ctx);

  // Confirm no solid ribbons or screen-edge streak meshes exist
  const names = [];
  fx.root.traverse((o) => { if (o.name) names.push(o.name); });
  assert.ok(!names.some((n) => /ribbon|needle|filament/i.test(n)),
    `no solid ribbon or edge-streak nodes present (got ${JSON.stringify(names)})`);

  ctx.input.throttle = 1;
  tickShip(ctx, shipSys, 30);
  const cruiseEmissive = ctx.ship.hullRig.fleshMat.emissiveIntensity;
  const cruiseUnderLight = ctx.ship.hullRig.underLight.intensity;
  assert.ok(Number.isInteger(ctx.ship.hullRig.tipLeftIdx), 'living hull exposes tipLeftIdx');
  assert.ok(Number.isInteger(ctx.ship.hullRig.tipRightIdx), 'living hull exposes tipRightIdx');
  assert.ok(Number.isInteger(ctx.ship.hullRig.tailIdx), 'living hull exposes tailIdx');

  const origRandom = Math.random;
  let randomCalls = 0;
  Math.random = () => { randomCalls++; return origRandom(); };
  try {
    pulseBurn(ctx, shipSys, 30);
  } finally {
    Math.random = origRandom;
  }
  assert.equal(randomCalls, 0, 'Living afterburner update draws zero Math.random()');

  const st = fx.getState();
  assert.equal(st.style, 'living', 'Living hull runs living style');
  assert.ok(st.burnLevel > 0.85, `Living burnLevel ramped up (${st.burnLevel.toFixed(2)})`);
  assert.equal(st.livingAuraVisible, true, 'Living skin-hugging FBM current wave active');
  assert.equal(st.livingVeilVisible, true, 'Living unfurling pelagic silk fin-veils active');
  assert.equal(st.livingSporesVisible, true, 'Living pinpoint bioluminescent spores active');
  assert.ok(st.livingSporeCount >= 10, `Living pinpoint spores active (${st.livingSporeCount})`);

  assert.equal(st.mechJetVisible, false, 'Mech jet hidden on Living ship');
  assert.equal(st.mechBellVisible, false, 'Mech vacuum bell hidden on Living ship');
  assert.equal(st.mechSparksVisible, false, 'Mech sparks hidden on Living ship');
  assert.equal(st.mechLightIntensity, 0, 'Mech engine light off on Living ship');

  assert.ok(ctx.ship.hullRig.fleshMat.emissiveIntensity > cruiseEmissive + 0.6,
    `Living veins surge on burn (${ctx.ship.hullRig.fleshMat.emissiveIntensity.toFixed(2)} vs cruise ${cruiseEmissive.toFixed(2)})`);
  assert.ok(ctx.ship.hullRig.underLight.intensity > cruiseUnderLight + 12,
    `Living underLight surges on burn (${ctx.ship.hullRig.underLight.intensity.toFixed(1)} vs cruise ${cruiseUnderLight.toFixed(1)})`);

  const serenePrimary = st.livingPrimaryColor;
  ctx.bio.mood = 'feral';
  tickShip(ctx, shipSys, 60);
  const feralState = fx.getState();
  assert.notEqual(feralState.livingPrimaryColor, serenePrimary, 'Living surge color tracks mood shift');
  assert.equal(feralState.livingSecondaryColor, 0xff4a8a, 'Feral mood shifts secondary iridescence to coral-rose');
  console.log('PASS 1 — Living pelagic silk fin-veils, skin current, pinpoint spores & RNG parity');

  // -------------------------------------------------------------------------
  // 2. Switch to Mech (Freehold, Veridian, Ferrous): volumetric FBM flame & vapor
  // -------------------------------------------------------------------------
  ctx.player = createShipState('light', { faction: 'freehold', name: 'Iron Wren' });
  ctx.player.hullKind = 'built';
  remountPlayerHull(ctx);
  ctx.ship.burnerActive = false;
  tickShip(ctx, shipSys, 1);

  const afterSwap = fx.getState();
  assert.equal(afterSwap.livingSporeCount, 0, 'Remount resets prior Living spores');
  assert.equal(afterSwap.livingAuraVisible, false, 'Remount hides Living aura & veils');

  ctx.input.throttle = 1;
  tickShip(ctx, shipSys, 90);
  const th = ctx.ship.hullRig.plated.userData.thruster;
  assert.ok(th, 'Freehold Mech GLB carries thruster rig');
  assert.equal(th.core.visible, true, 'Freehold Mech GLB cruise thruster visible even far from world origin');
  const cruiseCoreOpacity = th.core.material.uniforms.uOpacity.value;

  randomCalls = 0;
  Math.random = () => { randomCalls++; return origRandom(); };
  try {
    pulseBurn(ctx, shipSys, 30);
  } finally {
    Math.random = origRandom;
  }
  assert.equal(randomCalls, 0, 'Mech afterburner update draws zero Math.random()');

  const mst = fx.getState();
  assert.equal(mst.style, 'mech', 'Built hull runs mech style');
  assert.ok(mst.burnLevel > 0.85, `Mech burnLevel ramped up (${mst.burnLevel.toFixed(2)})`);
  assert.equal(mst.mechJetVisible, true, 'Mech volumetric 3D-FBM flame active');
  assert.equal(mst.mechBellVisible, true, 'Mech vacuum-expansion ionization bell active');
  assert.equal(mst.mechSparksVisible, true, 'Mech velocity-aligned micro-sparks active');
  assert.ok(mst.mechSparkCount >= 6, `Mech micro-sparks active (${mst.mechSparkCount})`);
  assert.ok(mst.mechLightIntensity > 10, `Mech stern PointLight illuminated (${mst.mechLightIntensity.toFixed(1)})`);
  assert.equal(mst.mechCoreColor, styleFor('freehold').glow, 'Freehold Mech jet uses freehold glow');
  assert.equal(mst.mechBeaconColor, styleFor('freehold').beacon, 'Freehold Mech core uses freehold beacon');

  assert.equal(mst.livingAuraVisible, false, 'Living aura hidden on Mech ship');
  assert.equal(mst.livingVeilVisible, false, 'Living veils hidden on Mech ship');
  assert.equal(mst.livingSporesVisible, false, 'Living spores hidden on Mech ship');

  assert.ok(th.core.material.uniforms.uOpacity.value > cruiseCoreOpacity * 1.4,
    `Mech GLB thruster core overdrives (${th.core.material.uniforms.uOpacity.value.toFixed(2)} vs cruise ${cruiseCoreOpacity.toFixed(2)})`);

  ctx.player = createShipState('cutter', { faction: 'veridian', name: 'Emerald Cut' });
  ctx.player.hullKind = 'built';
  remountPlayerHull(ctx);
  pulseBurn(ctx, shipSys, 20);
  const vst = fx.getState();
  assert.equal(vst.mechCoreColor, styleFor('veridian').glow, 'Veridian Mech uses emerald glow');
  assert.notEqual(vst.mechCoreColor, mst.mechCoreColor, 'Veridian and Freehold Mech colors differ');

  ctx.player = createShipState('frigate', { faction: 'ferrous', name: 'Bastion Hammer' });
  ctx.player.hullKind = 'built';
  remountPlayerHull(ctx);
  pulseBurn(ctx, shipSys, 20);
  const fst = fx.getState();
  assert.equal(fst.mechCoreColor, styleFor('ferrous').glow, 'Ferrous Frigate uses furnace crimson-orange glow');
  console.log('PASS 2 — Mech 3-layer FBM plasma jet, vacuum bell, sparks & faction palettes');

  // -------------------------------------------------------------------------
  // 3. First-person camera hides aft hull/wake FX cleanly (zero lens clutter)
  // -------------------------------------------------------------------------
  ctx.flags.camera = 'first';
  tickShip(ctx, shipSys, 5);
  const fpMech = fx.getState();
  assert.equal(fpMech.mechJetVisible, false, '1st-person Mech hides nozzle jet');
  assert.equal(fpMech.mechBellVisible, false, '1st-person Mech hides vacuum bell');
  assert.equal(fpMech.mechSparksVisible, false, '1st-person Mech hides aft sparks');

  ctx.player = createShipState('light', { faction: 'beautiful', name: 'Pearl Tide' });
  ctx.player.hullKind = 'living';
  remountPlayerHull(ctx);
  ctx.flags.camera = 'chase';
  ctx.ship.burnerActive = false;
  ctx.input.throttle = 1;
  tickShip(ctx, shipSys, 90);
  const btCruiseHz = ctx.ship.hullRig.plated.userData.swimUniforms.uSwimHz.value;
  pulseBurn(ctx, shipSys, 30);
  const btChase = fx.getState();
  assert.equal(btChase.style, 'living', 'Beautiful Ones GLB runs living style');
  assert.equal(btChase.livingPrimaryColor, styleFor('beautiful').glow, 'Beautiful Ones uses nacre mint');
  assert.equal(btChase.livingAuraVisible, true, 'Beautiful Ones chase shows bio skin current');
  assert.equal(btChase.livingVeilVisible, true, 'Beautiful Ones chase shows pelagic fin-veils');
  const btBurnHz = ctx.ship.hullRig.plated.userData.swimUniforms.uSwimHz.value;
  assert.ok(btBurnHz > btCruiseHz * 1.35,
    `Beautiful Ones GPU swim Hz surges (${btBurnHz.toFixed(2)} vs cruise ${btCruiseHz.toFixed(2)})`);

  ctx.flags.camera = 'first';
  tickShip(ctx, shipSys, 5);
  const btFirst = fx.getState();
  assert.equal(btFirst.livingAuraVisible, false, '1st-person Living hides hull aura');
  assert.equal(btFirst.livingVeilVisible, false, '1st-person Living hides pelagic veils');
  assert.equal(btFirst.livingSporesVisible, false, '1st-person Living hides aft spores');

  ctx.player = createShipState('light', { faction: 'unknowables', name: 'Threshold' });
  ctx.player.hullKind = 'living';
  remountPlayerHull(ctx);
  ctx.flags.camera = 'chase';
  pulseBurn(ctx, shipSys, 18);
  const unkSt = fx.getState();
  assert.equal(unkSt.style, 'living', 'Unknowables runs living style');
  assert.equal(unkSt.livingPrimaryColor, styleFor('unknowables').accent, 'Unknowables uses electric cyan');
  assert.equal(unkSt.livingSecondaryColor, styleFor('unknowables').glow, 'Unknowables uses ultraviolet');
  console.log('PASS 3 — First-person clean glass, Beautiful Ones GPU swim surge & Unknowables palette');

  // -------------------------------------------------------------------------
  // 4. reducedMotion: calm steady overdrive glow, zero particles
  // -------------------------------------------------------------------------
  ctx.settings.reducedMotion = true;
  tickShip(ctx, shipSys, 6);
  const rmLiving = fx.getState();
  assert.equal(rmLiving.livingAuraVisible, true, 'reducedMotion Living keeps calm steady aura');
  assert.equal(rmLiving.livingVeilVisible, true, 'reducedMotion Living keeps calm steady silk veil');
  assert.equal(rmLiving.livingSporesVisible, false, 'reducedMotion suppresses Living spores');

  ctx.player = createShipState('light', { faction: 'freehold', name: 'Iron Wren' });
  ctx.player.hullKind = 'built';
  remountPlayerHull(ctx);
  pulseBurn(ctx, shipSys, 15);
  const rmMech = fx.getState();
  assert.equal(rmMech.mechJetVisible, true, 'reducedMotion Mech keeps calm steady nozzle flame');
  assert.equal(rmMech.mechSparksVisible, false, 'reducedMotion suppresses Mech sparks');
  console.log('PASS 4 — reducedMotion calm parity for Mech & Living');

  // -------------------------------------------------------------------------
  // 5. Reset on systemLoaded, docked, and player destroyed
  // -------------------------------------------------------------------------
  ctx.settings.reducedMotion = false;
  pulseBurn(ctx, shipSys, 18);
  assert.ok(fx.getState().mechSparkCount >= 4, 'active burn populated Mech sparks before system swap');

  ctx.lastEvents = [{ type: 'systemLoaded', to: 'veridian' }];
  ctx.ship.burnerActive = false;
  tickShip(ctx, shipSys, 1);
  assert.equal(fx.getState().mechSparkCount, 0, 'systemLoaded clears exhaust sparks');
  assert.equal(fx.getState().mechJetVisible, false, 'systemLoaded resets jet');

  pulseBurn(ctx, shipSys, 18);
  ctx.flags.docked = true;
  tickShip(ctx, shipSys, 1);
  assert.equal(fx.getState().mechSparkCount, 0, 'docking clears sparks');
  assert.equal(fx.getState().mechLightIntensity, 0, 'docking zeroes engine light');

  ctx.flags.docked = false;
  pulseBurn(ctx, shipSys, 18);
  ctx.player.destroyed = true;
  tickShip(ctx, shipSys, 1);
  assert.equal(fx.getState().mechSparkCount, 0, 'destruction clears sparks');
  assert.equal(fx.getState().mechJetVisible, false, 'destruction hides jet');
  console.log('PASS 5 — systemLoaded, docking & destruction resets');
}

console.log('PASS afterburner-fx-test (all volumetric Mech vs Living contracts verified)');
