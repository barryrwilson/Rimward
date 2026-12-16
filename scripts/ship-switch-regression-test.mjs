// Regression coverage for frigate/hull switching fixes:
// 1. Living faction hulls (Beautiful Ones, Unknowables) load their faction GLB
//    assets on remount while preserving hullPath === 'living' and bio HUD.
//    Independent starter living hulls keep CPU swim and distinct class proportions.
// 2. switchTo() triggers requestAutosave() so mountedId persists before undock.
// 3. Docked state clears ctx.flags.combat in npc.js even when hostiles are inside
//    ENCOUNTER_BUBBLE outside the station, so shipyard swaps are never blocked.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';

import { createCtx } from '../src/core/ctx.js';
import { createShipState, SYSTEMS, U } from '../src/game/state.js';
import { purchaseYardHull } from '../src/game/shipyard.js';
import { sanitizeHangar, switchTo, registerPlayerRemount } from '../src/game/hangar.js';
import { configureShipAssetFileReader } from '../src/systems/ship-assets.js';
import { makeLivingHull, remountPlayerHull } from '../src/systems/ship.js';
import { hudFamily } from '../src/systems/hud.js';
import { initNpc } from '../src/systems/npc.js';

// Real GLB reader from public/
configureShipAssetFileReader((assetPath) =>
  readFile(new URL(`../public${assetPath}`, import.meta.url)));

// In-memory localStorage shim
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => { storage.set(k, String(v)); },
  removeItem: (k) => { storage.delete(k); },
  clear: () => { storage.clear(); },
};

// 1. Living faction GLB remount (Beautiful Ones & Unknowables frigates)
{
  const scene = new THREE.Scene();
  const root = new THREE.Object3D();
  scene.add(root);
  const ctx = {
    scene,
    ship: { object: root, hullRig: null, velocity: new THREE.Vector3(), speed: 0 },
    player: createShipState('frigate', { faction: 'beautiful', name: 'Soft Awakening' }),
  };
  ctx.player.hullKind = 'living';

  remountPlayerHull(ctx);
  assert.equal(ctx.ship.hullPath, 'living', 'beautiful frigate keeps living hullPath');
  assert.equal(hudFamily(ctx), 'bio', 'beautiful frigate keeps bio HUD family');
  assert.equal(ctx.ship.hullRig.kind, 'living', 'beautiful frigate rig kind is living');
  assert.ok(ctx.ship.hullRig.platedLoad, 'cold beautiful frigate starts async GLB prime');
  const upgraded = await ctx.ship.hullRig.platedLoad;
  assert.equal(upgraded, true, 'beautiful frigate upgrades from fallback to real GLB');
  assert.equal(ctx.ship.hullRig.platedIsAsset, true, 'beautiful frigate wears GLB asset');
  assert.equal(ctx.ship.hullRig.plated?.name, 'npc-ship-asset', 'beautiful frigate inner is ship asset');

  const size = new THREE.Box3().setFromObject(ctx.ship.hullRig.root).getSize(new THREE.Vector3());
  assert.ok(Math.abs(Math.max(size.x, size.y, size.z) - 32.0) < 0.2,
    `beautiful frigate fits charter 32u span (got ${size.toArray().map((n) => n.toFixed(2)).join('x')})`);

  // Unknowables frigate mounts the animated field while staying living.
  ctx.player.faction = 'unknowables';
  ctx.player.hullKind = 'built'; // must be forced to living
  remountPlayerHull(ctx);
  assert.equal(ctx.player.hullKind, 'living', 'unknowables forced to living');
  assert.equal(ctx.ship.hullPath, 'living', 'unknowables frigate keeps living hullPath');
  const unkUpgraded = await ctx.ship.hullRig.platedLoad;
  assert.equal(unkUpgraded, true, 'unknowables frigate upgrades to its field');
  assert.equal(ctx.ship.hullRig.platedIsAsset, true, 'unknowables frigate wears a ship asset');
  assert.ok(ctx.ship.hullRig.plated.getObjectByName('unknowables-frigate-lod0'));
}

// 1b. Independent procedural living hull class silhouettes differ from light
{
  const aspectOf = (classKey) => {
    const { geo } = makeLivingHull(classKey);
    geo.computeBoundingBox();
    const s = geo.boundingBox.getSize(new THREE.Vector3());
    geo.dispose();
    return { xy: s.x / s.y, zy: s.z / s.y };
  };
  const light = aspectOf('light');
  for (const cls of ['ace', 'frigate', 'freighter']) {
    const a = aspectOf(cls);
    const diff = Math.abs(a.xy - light.xy) + Math.abs(a.zy - light.zy);
    assert.ok(diff > 0.05, `living ${cls} silhouette differs from light (diff=${diff.toFixed(3)})`);
  }
}

// 2. switchTo() autosaves mountedId immediately while still docked
{
  storage.clear();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.5, 20000);
  const ctx = createCtx({ scene, camera, renderer: null });
  ctx.systems = SYSTEMS;
  const root = new THREE.Object3D();
  scene.add(root);
  ctx.ship.object = root;
  ctx.player = createShipState('light', { faction: 'independent', name: 'She' });
  ctx.player.hullKind = 'living';
  ctx.world.currentSystem = 'fx_bastion';
  ctx.world.credits = 500000;
  ctx.world.reputation = { ferrous: 50 };
  ctx.flags.docked = true;
  ctx.flags.combat = false;
  registerPlayerRemount(remountPlayerHull);
  sanitizeHangar(ctx);

  const bought = purchaseYardHull(ctx, 'frigate');
  assert.equal(bought.ok, true, 'ferrous frigate purchase succeeds');
  const beforeSwitch = JSON.parse(storage.get('rimward-save-v1-berth'));
  assert.equal(beforeSwitch.world.hangar.mountedId, 'hull_starter', 'berth save starts on starter');

  const sw = switchTo(ctx, bought.row.id);
  assert.equal(sw.ok, true, 'switchTo ferrous frigate succeeds');
  assert.equal(ctx.player.classKey, 'frigate');
  assert.equal(ctx.player.faction, 'ferrous');
  assert.equal(ctx.player.hullKind, 'built');

  const afterSwitch = JSON.parse(storage.get('rimward-save-v1'));
  const afterBerth = JSON.parse(storage.get('rimward-save-v1-berth'));
  assert.equal(afterSwitch.world.hangar.mountedId, bought.row.id, 'autosave persists mounted frigate');
  assert.equal(afterBerth.world.hangar.mountedId, bought.row.id, 'berth save persists mounted frigate');
  if (ctx.ship.hullRig?.platedLoad) await ctx.ship.hullRig.platedLoad;
  assert.equal(ctx.ship.hullRig.platedIsAsset, true, 'ferrous frigate upgrades to GLB');
}

// 3. Docked state clears ctx.flags.combat in npc.js even with a hostile right outside
{
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, 1, 0.5, 20000);
  const ctx = createCtx({ scene, camera, renderer: null });
  ctx.systems = SYSTEMS;
  ctx.world.currentSystem = 'fx_bastion';
  ctx.ship.object = new THREE.Object3D();
  ctx.ship.object.position.set(0, 0, 0);
  ctx.player = createShipState('light', { faction: 'independent', name: 'She' });
  ctx.station = { position: new THREE.Vector3(0, 0, 0) };
  const npcSys = initNpc(ctx);

  const hostileObj = new THREE.Object3D();
  hostileObj.position.set(Math.min(150, U.ENCOUNTER_BUBBLE * 0.25), 0, 0);
  ctx.ships.push({
    id: 'hostile_outside',
    object: hostileObj,
    role: 'patrol',
    faction: 'redledger',
    state: createShipState('cutter', { faction: 'redledger', name: 'Red Patrol' }),
    record: { id: 'hostile_outside', role: 'patrol', faction: 'redledger', classKey: 'cutter', state: 'live' },
    ai: {
      mode: 'loiter',
      intent: true,
      hostile: true,
      velocity: new THREE.Vector3(),
      avoidBias: new THREE.Vector3(),
      smoothDir: new THREE.Vector3(0, 0, -1),
      waypoints: [new THREE.Vector3(150, 0, 0)],
      wp: 0,
      t: 0,
      resolveAt: Infinity,
      fireCooldown: 99,
    },
    tier: 'near',
  });

  ctx.flags.docked = false;
  npcSys.update(0.016);
  assert.equal(ctx.flags.combat, true, 'undocked with nearby hostile sets flags.combat');

  ctx.flags.docked = true;
  npcSys.update(0.016);
  assert.equal(ctx.flags.combat, false, 'docking clears flags.combat despite hostile outside');
}

console.log('SHIP SWITCH REGRESSION PASS');
