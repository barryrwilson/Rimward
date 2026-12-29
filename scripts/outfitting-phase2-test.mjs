/**
 * Phase 2 Focused Verification Suite (#442):
 * Unified 4-Tab Drydock, Curated 3D/2D Placement Bay, Live Hardware Rig,
 * Magical Locker, Role Presets & `window.rimward` Agent API Parity.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/outfitting-phase2-test.mjs
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';

import { installDomStubs, bootGameSystems, seedBootRandom, makeTick } from './lib/boot-harness.mjs';
import { configureShipAssetFileReader } from '../src/systems/ship-assets.js';
import { DOCK_KEY_SERVICES } from '../src/systems/station.js';
import { COMMAND_NAMES, COMMAND_SPECS } from '../src/game/agent-schema.js';
import {
  HULL_CLASS_KEYS,
  HULL_SOCKETS,
  formatHullSocketSummary,
  getFactionAffinity,
} from '../src/game/hull-sockets.js';
import { modulePrice, moduleResalePrice } from '../src/game/modules.js';
import { purchaseYardHull } from '../src/game/shipyard.js';
import { sanitizeHangar, switchTo } from '../src/game/hangar.js';
import { renameHangarHull } from '../src/systems/shipyard-desk.js';
import {
  resolveHullSocketAnchors,
  syncHardpointRig,
  removeHardpointRig,
  hardpointMountCount,
  hardwareArchetypeFor,
} from '../src/systems/hardpoint-rig.js';
import { syncTurretRig, turretMountCount, HEMISPHERE_DOT } from '../src/systems/turret-rig.js';
import { renderBlueprint2D } from '../src/systems/drydock-bay.js';
import { getPreviewLifecycleStats } from '../src/systems/yard-preview.js';
import { remountPlayerHull, syncPlayerHardware } from '../src/systems/ship.js';

let passed = 0;
let failed = 0;
function check(label, fn) {
  try {
    fn();
    console.log(`ok ${label}`);
    passed++;
  } catch (err) {
    console.error(`FAIL ${label}:`, err?.message || err);
    failed++;
  }
}

async function checkAsync(label, fn) {
  try {
    await fn();
    console.log(`ok ${label}`);
    passed++;
  } catch (err) {
    console.error(`FAIL ${label}:`, err?.message || err);
    failed++;
  }
}

// Configure real GLB file reader from public/ for 3D hardware seating verification.
configureShipAssetFileReader((assetPath) =>
  readFile(new URL(`../public${assetPath}`, import.meta.url)));

seedBootRandom(20260442);
const dom = installDomStubs();
globalThis.window.location.search = '?agent=1';

// ---------------------------------------------------------------------------
// 1. Static Security & Contract Audit (zero innerHTML, frozen root digits)
// ---------------------------------------------------------------------------
check('frozen DOCK_KEY_SERVICES preserves all 10 root keys', () => {
  assert.deepEqual([...DOCK_KEY_SERVICES], [
    'market', 'jobs', 'bar', 'feed', 'repair',
    'outfitting', 'people', 'launch', 'epics', 'shipyard',
  ]);
});

check('Phase 2 modules contain zero innerHTML or insertAdjacentHTML', () => {
  const files = [
    'src/systems/drydock-bay.js',
    'src/systems/outfitting-desk.js',
    'src/systems/hardpoint-rig.js',
    'src/systems/shipyard-desk.js',
    'src/systems/station.js',
  ];
  for (const f of files) {
    const src = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.equal(/\.innerHTML\b/.test(src), false, `${f} must not use innerHTML`);
    assert.equal(/insertAdjacentHTML/.test(src), false, `${f} must not use insertAdjacentHTML`);
  }
});

check('agent-schema registers all 7 bounded drydock commands', () => {
  const expected = ['fitSlot', 'clearSlot', 'confirmRefit', 'sellModule', 'applyPreset', 'savePreset', 'restockAll'];
  for (const name of expected) {
    assert.ok(COMMAND_NAMES.includes(name), `${name} in COMMAND_NAMES`);
    assert.ok(COMMAND_SPECS[name], `${name} in COMMAND_SPECS`);
  }
});

// ---------------------------------------------------------------------------
// 2. Curated 3D Hardware & Turret Seating across Living + Faction GLB Hulls
// ---------------------------------------------------------------------------
await checkAsync('3D hardpoint & turret rigs seat cleanly on living & faction GLBs with shared assets', async () => {
  const scene = new THREE.Scene();

  // A. Living independent light hull (procedural mesh)
  {
    const root = new THREE.Object3D();
    scene.add(root);
    const ctx = {
      scene,
      ship: { object: root, hullRig: null, velocity: new THREE.Vector3(), speed: 0 },
      player: { classKey: 'light', faction: 'independent', hullKind: 'living', name: 'She' },
      world: {
        turret: '',
        hangar: {
          mountedId: 'h_live',
          hulls: [{
            id: 'h_live',
            classKey: 'light',
            faction: 'independent',
            hullKind: 'living',
            fit: {
              hp_fore_l: { mod: 'railgun_s2', group: 1 },
              hp_fore_r: { mod: 'beam_laser_s2', group: 2 },
              hp_chin: { mod: 'mining_laser_s2', group: 3 },
              core_reactor: { mod: 'core_reactor_s2' },
              core_drives: { mod: 'core_drives_s1' },
              core_shields: { mod: 'core_shields_s1' },
              core_sensors: { mod: 'core_sensors_s1' },
            },
          }],
        },
      },
    };
    remountPlayerHull(ctx);
    const rig = ctx.ship.hullRig;
    assert.equal(rig.kind, 'living');
    assert.equal(hardpointMountCount(rig.root), 3, 'living light mounts 3 external hardware pods');
    assert.equal(turretMountCount(rig.root), 0, 'light has 0 turrets');
    const hpRig = rig.root.userData.hardpointRig;
    assert.equal(hpRig.mountParent, rig.flesh, 'hardpoint rig attaches to rig.flesh');
    assert.deepEqual(
      hpRig.mounts.map((m) => m.kind).sort(),
      ['emitter', 'mining', 'rail'],
      'distinct archetypes mounted',
    );
    hpRig.container.traverse((n) => {
      if (n.isMesh) {
        assert.equal(n.geometry.userData.shared, true, 'pod geometry tagged shared');
        assert.equal(n.material.userData.shared, true, 'pod material tagged shared');
        assert.equal(n.userData.wkey, undefined, 'pod never sets wkey');
      }
    });
    // Living swim geometry intact
    assert.ok(rig.geo && rig.base && rig.base.length > 0, 'living swim geometry untouched');
    // Steady-frame sync is a no-op (same container ref)
    const prevContainer = hpRig.container;
    syncPlayerHardware(ctx, false);
    assert.equal(rig.root.userData.hardpointRig.container, prevContainer, 'steady-frame sync skips rebuild');
  }

  // B. Plated Ferrous Frigate GLB with 4 curated turrets + 2 bow cannons + 2 ordnance pods
  {
    const root = new THREE.Object3D();
    scene.add(root);
    const ctx = {
      scene,
      ship: { object: root, hullRig: null, velocity: new THREE.Vector3(), speed: 0 },
      player: { classKey: 'frigate', faction: 'ferrous', hullKind: 'built', name: 'Bastion' },
      world: {
        turret: 'auto2',
        hangar: {
          mountedId: 'h_frig',
          hulls: [{
            id: 'h_frig',
            classKey: 'frigate',
            faction: 'ferrous',
            hullKind: 'built',
            fit: {
              hp_bow_l: { mod: 'pulse_cannon_l1', group: 1 },
              hp_bow_r: { mod: 'autocannon_l2', group: 1 },
              hp_ord_l: { mod: 'torpedo_m2', group: 4 },
              hp_ord_r: { mod: 'swarm_pod_m2', group: 4 },
              hp_tur_d1: { mod: 'turret_energy_m2' },
              hp_tur_v1: { mod: 'turret_pd_m2' },
              hp_tur_p1: { mod: 'turret_kinetic_m2' },
              hp_tur_s1: { mod: 'turret_util_m2' },
              core_reactor: { mod: 'core_reactor_l2' },
              core_drives: { mod: 'core_drives_l1' },
              core_shields: { mod: 'core_shields_l1' },
              core_sensors: { mod: 'core_sensors_l1' },
            },
          }],
        },
      },
    };
    remountPlayerHull(ctx);
    if (ctx.ship.hullRig.platedLoad) await ctx.ship.hullRig.platedLoad;
    const rig = ctx.ship.hullRig;
    assert.equal(rig.platedIsAsset, true, 'ferrous frigate upgraded to real GLB');
    assert.equal(turretMountCount(rig.root), 4, 'frigate seats all 4 curated turrets');
    assert.equal(hardpointMountCount(rig.root), 4, 'frigate seats all 4 non-turret external pods');
    for (const m of rig.root.userData.turretRig.mounts) {
      assert.ok(Number.isFinite(m.localPos.x) && Number.isFinite(m.localPos.y) && Number.isFinite(m.localPos.z));
      assert.ok(Math.abs(m.normal.length() - 1) < 1e-3, 'turret normal is unit vector');
    }
    assert.equal(HEMISPHERE_DOT, -0.08);
    // Clean detach
    removeHardpointRig(rig.root);
    assert.equal(hardpointMountCount(rig.root), 0);
  }

  // C. All 6 hull classes resolve finite curated socket anchors
  for (const ck of HULL_CLASS_KEYS) {
    const stubHost = new THREE.Group();
    const anchors = resolveHullSocketAnchors(stubHost, stubHost, ck);
    assert.equal(anchors.length, HULL_SOCKETS[ck].hardpoints.length, `${ck} anchor count matches HULL_SOCKETS`);
    for (const a of anchors) {
      assert.ok(Number.isFinite(a.localPos.x) && Number.isFinite(a.localPos.y) && Number.isFinite(a.localPos.z));
      assert.ok(Math.abs(a.normal.length() - 1) < 1e-3);
    }
  }
  assert.equal(hardwareArchetypeFor({ family: 'tractor' }), 'utility');
  assert.equal(hardwareArchetypeFor({ family: 'mine' }), 'utility');
  assert.equal(hardwareArchetypeFor({ family: 'torpedo' }), 'ordnance');
});

// ---------------------------------------------------------------------------
// 3. Full Booted Integration: 4-Tab Drydock, Keyboard, 2D SVG, Locker, Presets & Agent API
// ---------------------------------------------------------------------------
const { ctx, systems } = await bootGameSystems({ dom });
const counters = { frame: 0 };
const tick = makeTick(ctx, systems, counters, 1 / 60, (err, frameNo, label) => {
  throw err;
});

// Complete title + origin boot cleanly
const rw = globalThis.window.rimward;
assert.ok(rw && typeof rw.observe === 'function' && typeof rw.act === 'function', 'window.rimward ready');
rw.act({ v: 2, name: 'startGame', args: {} });
tick(2);
const origObs = rw.observe();
if (origObs.session.phase === 'origin') {
  rw.act({ v: 2, name: 'chooseOrigin', args: { id: origObs.session.origins[0].id } });
  tick(2);
}

// Dock at Freehold station
function dockAt(sysId) {
  if (ctx.flags.docked) ctx.stationDesk.undock();
  if (ctx.world.currentSystem !== sysId) {
    ctx.world.currentSystem = sysId;
    ctx.emit('systemLoaded', { to: sysId });
    tick(2);
  }
  const stp = ctx.systems[sysId].station.position;
  for (const s of ctx.ships) {
    if (s?.object) s.object.position.set(stp[0] + 9000, stp[1] + 9000, stp[2] + 9000);
  }
  ctx.flags.combat = false;
  ctx.ship.object.position.set(stp[0] + 36, stp[1], stp[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  tick(2);
  ctx.input.dockPressed = true;
  tick(3);
  ctx.input.dockPressed = false;
  assert.equal(ctx.flags.docked, true, `docked at ${sysId}`);
}

const allOverlayNodes = () => [...dom.walkDom(document.body)];
const allTexts = () => allOverlayNodes().map((n) => n.textContent).filter((t) => typeof t === 'string');

// Verify undocked observation: ship.fit & ship.budgets present; station.drydock null
check('undocked observe() publishes ship.fit & ship.budgets and null station.drydock', () => {
  const obs = rw.observe();
  assert.ok(obs.ship.fit && obs.ship.fit.classKey === 'light', 'ship.fit populated');
  assert.ok(obs.ship.budgets && obs.ship.budgets.powerOk === true, 'ship.budgets populated');
  assert.equal(obs.station.drydock, null, 'station.drydock null when undocked');
  assert.equal(obs.availability.fitSlot.ok, false, 'fitSlot unavailable undocked');
  const refused = rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_s2' } });
  assert.equal(refused.ok, false);
  assert.equal(refused.token, 'no-service');
});

dockAt('freehold');

check('Digit 0 opens Unified 4-Tab Drydock on Hangar with Role Summary & Yard slot/affinity badges', () => {
  dom.dispatchKey('Digit0');
  tick(1);
  const texts = allTexts();
  assert.ok(texts.includes('SHIPYARD'), 'SHIPYARD heading shown');
  assert.ok(texts.includes('HANGAR'), 'Hangar pane open');
  assert.ok(texts.includes('1 — Hangar') && texts.includes('2 — Yard')
    && texts.includes('3 — Outfit & Placement') && texts.includes('4 — Locker'),
    'all 4 Drydock tabs rendered');
  assert.ok(texts.some((t) => /\d+ guns? · 20 hold/.test(t)), 'Hangar card shows Role Summary badge');

  // Switch to Tab 2 (Yard) via Digit 2
  dom.dispatchKey('Digit2');
  tick(1);
  const yardTexts = allTexts();
  assert.ok(yardTexts.includes('YARD'), 'Yard pane open');
  assert.ok(yardTexts.some((t) => t.includes(formatHullSocketSummary('heavy'))), 'Yard shows curated slot badge');
  const aff = getFactionAffinity('freehold');
  assert.ok(yardTexts.some((t) => t.includes(aff.label)), 'Yard shows faction chassis affinity');

  // Keyboard BracketRight moves Yard -> Outfit -> Locker -> Hangar
  dom.dispatchKey('BracketRight');
  tick(1);
  assert.equal(rw.observe().station.drydock?.tab, 'outfit', 'BracketRight advances to Outfit');
  dom.dispatchKey('BracketRight');
  tick(1);
  assert.equal(rw.observe().station.drydock?.tab, 'locker', 'BracketRight advances to Locker');
  // On Locker, Digit 1..4 switch tabs directly
  dom.dispatchKey('Digit1');
  tick(1);
  assert.equal(rw.observe().station.drydock?.tab, 'hangar', 'Locker Digit 1 returns to Hangar');
});

check('Hangar rename is text-safe, control-stripped, and persists on row + world', () => {
  const mountedId = ctx.world.hangar.mountedId;
  const xss = '<img src=x onerror=alert(1)>';
  const res = renameHangarHull(ctx, mountedId, `${xss}\x00\x07`);
  assert.equal(res.ok, true);
  assert.equal(ctx.world.shipName, res.name);
  assert.equal(ctx.player.name, res.name);
  assert.equal(/[\x00-\x1f]/.test(res.name), false, 'control chars stripped');
  dom.dispatchKey('Digit1');
  tick(1);
  assert.equal(allOverlayNodes().some((n) => n.tagName === 'IMG'), false, 'zero injected IMG nodes');
  renameHangarHull(ctx, mountedId, 'She');
});

check('Digit 6 opens Outfit & Placement directly with 2D SVG blueprint & clickable pins', () => {
  dom.dispatchKey('Escape');
  tick(1);
  dom.dispatchKey('Digit6');
  tick(1);
  const obs = rw.observe();
  assert.equal(obs.station.service, 'outfitting');
  assert.equal(obs.station.drydock?.tab, 'outfit');
  assert.ok(allTexts().includes('OUTFITTING — hull work & instruments'), 'exact heading preserved');

  // Verify 2D SVG blueprint rendered cleanly in WebGL-less headless DOM
  const svgNodes = allOverlayNodes().filter((n) => n.tagName === 'SVG');
  assert.ok(svgNodes.length >= 1, '2D SVG blueprint mounted automatically without WebGL');
  const pinNodes = allOverlayNodes().filter((n) => typeof n.getAttribute === 'function' && n.getAttribute('data-slot-id'));
  assert.ok(pinNodes.length >= HULL_SOCKETS.light.hardpoints.length, 'curated socket pins present in blueprint');

  // Standalone blueprint interaction check (click & keyboard Enter)
  let clickedSlot = null;
  const host = document.createElement('div');
  renderBlueprint2D(host, {
    classKey: 'heavy',
    fit: { hp_dorsal: { mod: 'turret_energy_s2' }, hp_fore_l: { mod: 'pulse_cannon_m1', group: 1 } },
    selectedSlotId: 'hp_dorsal',
    powerOk: true,
    onSelectSlot: (sid) => { clickedSlot = sid; },
  });
  const pins = [...dom.walkDom(host)].filter((n) => n.getAttribute?.('data-slot-id') === 'hp_fore_l');
  assert.ok(pins.length >= 1, 'heavy blueprint renders hp_fore_l pin');
  pins[0].click();
  assert.equal(clickedSlot, 'hp_fore_l', 'clicking 2D blueprint socket pin invokes onSelectSlot');
});

check('Agent API Drydock flow: observe, fail-closed validation, over-MW lock, Esc discard, commit refit', () => {
  ctx.world.credits = 50000;
  ctx.world.reputation.freehold = 0;

  const d0 = rw.observe().station.drydock;
  assert.ok(d0 && Array.isArray(d0.sockets) && d0.sockets.length === HULL_SOCKETS.light.slotOrder.length);
  assert.ok(Array.isArray(d0.stock) && d0.stock.length > 50, 'dock stock listed');
  assert.ok(d0.stock.some((m) => m.tier === 3 && m.eligible === false), 'standing-locked T3 surfaced clearly');

  // Fail-closed invalid slot & oversized module
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: '__proto__', moduleId: 'pulse_cannon_s1' } }).ok, false);
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_l1' } }).ok, false);
  assert.equal(rw.act({ v: 2, name: 'clearSlot', args: { slotId: 'core_reactor' } }).ok, false);

  // Over-MW draft must refuse Confirm Refit with zero debit
  const credsBefore = ctx.world.credits;
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'hp_fore_l', moduleId: 'railgun_s2', fireGroup: 1 } }).ok, true);
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'hp_fore_r', moduleId: 'railgun_s2', fireGroup: 2 } }).ok, true);
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'hp_chin', moduleId: 'plasma_lance_s2', fireGroup: 3 } }).ok, true);
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'int_s1', moduleId: 'int_shield_s2' } }).ok, true);
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'int_s2', moduleId: 'int_shield_s2' } }).ok, true);
  const overObs = rw.observe().station.drydock;
  assert.equal(overObs.budgets.powerOk, false, 'over-MW draft detected in observe().station.drydock');
  assert.equal(overObs.quote.valid, false);
  const overCommit = rw.act({ v: 2, name: 'confirmRefit', args: {} });
  assert.equal(overCommit.ok, false, 'over-MW Confirm Refit refused');
  assert.equal(overCommit.token, 'over-power');
  assert.equal(ctx.world.credits, credsBefore, 'zero debit on over-MW refusal');

  // Esc discards dirty draft cleanly without leaving outfitting
  dom.dispatchKey('Escape');
  tick(1);
  assert.equal(rw.observe().station.service, 'outfitting', 'Esc discarded draft first instead of exiting service');
  assert.equal(rw.observe().station.drydock.dirty, false, 'draft reset to clean');

  // Valid upgrade commit: pulse_cannon_s2 in hp_fore_l + cargo rack s2 in int_s1
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'hp_fore_l', moduleId: 'pulse_cannon_s2', fireGroup: 1 } }).ok, true);
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'int_s1', moduleId: 'int_cargo_s2' } }).ok, true);
  const wantCost = modulePrice('pulse_cannon_s2', 0) + modulePrice('int_cargo_s2', 0);
  const okCommit = rw.act({ v: 2, name: 'confirmRefit', args: {} });
  assert.equal(okCommit.ok, true, `valid refit committed: ${okCommit.notice}`);
  assert.equal(ctx.world.credits, credsBefore - wantCost, 'exact net UU debited');
  assert.equal(rw.observe().ship.fit.sockets.hp_fore_l.mod, 'pulse_cannon_s2');
  assert.equal(rw.observe().ship.budgets.cargoCapacity, 24, 'light hold updated to 10 + 14 = 24');
  // Displaced starter modules moved into Magical Locker
  const lockerAfter = rw.observe().station.drydock.locker;
  assert.ok(lockerAfter.some((m) => m.id === 'pulse_cannon_s1' && m.qty === 1), 'displaced pulse_cannon_s1 in Locker');
  assert.ok(lockerAfter.some((m) => m.id === 'int_cargo_s1' && m.qty === 1), 'displaced int_cargo_s1 in Locker');
});

check('Cross-hull Locker transfer (0 UU), Role Presets across save/restore, 60% resale & restockAll', () => {
  // Save Preset 0 on starter light
  const saveRes = rw.act({ v: 2, name: 'savePreset', args: { index: 0, name: 'Upgraded Light' } });
  assert.equal(saveRes.ok, true, 'savePreset succeeds');

  // Buy a heavy hull at Freehold Yard, mount it, equip displaced int_cargo_s1 from Locker for 0 UU
  const buy = purchaseYardHull(ctx, 'heavy');
  assert.equal(buy.ok, true);
  assert.equal(switchTo(ctx, buy.row.id).ok, true);
  tick(1);
  // Switch Drydock inspection to newly mounted heavy
  ctx.stationDesk.selectService('outfitting');
  tick(1);

  const credsBeforeSwap = ctx.world.credits;
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'int_s2', moduleId: 'int_cargo_s1' } }).ok, true);
  const swapCommit = rw.act({ v: 2, name: 'confirmRefit', args: {} });
  assert.equal(swapCommit.ok, true, 'cross-hull Locker equip succeeds');
  assert.equal(ctx.world.credits, credsBeforeSwap, 'equipping owned Locker module costs 0 UU');

  // Fit an ammo-fed autocannon on heavy, drain ammo, verify restockAll restores it
  assert.equal(rw.act({ v: 2, name: 'fitSlot', args: { slotId: 'hp_fore_l', moduleId: 'autocannon_m1', fireGroup: 1 } }).ok, true);
  assert.equal(rw.act({ v: 2, name: 'confirmRefit', args: {} }).ok, true);
  const heavyRow = ctx.world.hangar.hulls.find((h) => h.id === buy.row.id);
  const fullAmmo = heavyRow.fit.hp_fore_l.ammo;
  assert.ok(fullAmmo > 20, 'newly bought autocannon loaded full');
  heavyRow.fit.hp_fore_l.ammo = fullAmmo - 20;
  const credsBeforeRestock = ctx.world.credits;
  const restockRes = rw.act({ v: 2, name: 'restockAll', args: {} });
  assert.equal(restockRes.ok, true, 'restockAll succeeds');
  const heavyAfterRestock = ctx.world.hangar.hulls.find((h) => h.id === buy.row.id);
  assert.equal(heavyAfterRestock.fit.hp_fore_l.ammo, fullAmmo, 'ammo restored to cap on live row');
  assert.equal(rw.observe().ship.fit.sockets.hp_fore_l.ammo, fullAmmo, 'observe().ship.fit reports full ammo');
  assert.ok(ctx.world.credits < credsBeforeRestock, 'restock debited authored UU');
  assert.equal(rw.act({ v: 2, name: 'restockAll', args: {} }).ok, false, 'restockAll refuses when full');

  // Sell displaced pulse_cannon_s1 from Locker at exact 60% resale
  const credsBeforeSell = ctx.world.credits;
  const expectedResale = moduleResalePrice('pulse_cannon_s1');
  const sellRes = rw.act({ v: 2, name: 'sellModule', args: { moduleId: 'pulse_cannon_s1', qty: 1 } });
  assert.equal(sellRes.ok, true, 'sellModule succeeds');
  assert.equal(ctx.world.credits, credsBeforeSell + expectedResale, 'exact 60% resale credited');

  // Switch back to starter light, clear hp_fore_l, verify preset survives JSON round-trip and restores at 0 UU
  const starterId = ctx.world.hangar.hulls[0].id;
  assert.equal(switchTo(ctx, starterId).ok, true);
  ctx.stationDesk.selectService('outfitting');
  tick(1);
  assert.equal(rw.act({ v: 2, name: 'clearSlot', args: { slotId: 'hp_fore_l' } }).ok, true);
  assert.equal(rw.act({ v: 2, name: 'confirmRefit', args: {} }).ok, true);
  assert.equal(rw.observe().ship.fit.sockets.hp_fore_l, undefined, 'hp_fore_l cleared');

  // Simulate reload JSON round-trip on hangar + locker
  ctx.world.hangar = JSON.parse(JSON.stringify(ctx.world.hangar));
  ctx.world.locker = JSON.parse(JSON.stringify(ctx.world.locker));
  sanitizeHangar(ctx);

  const credsBeforePreset = ctx.world.credits;
  const applyRes = rw.act({ v: 2, name: 'applyPreset', args: { index: 0 } });
  assert.equal(applyRes.ok, true, 'applyPreset succeeds after JSON reload');
  assert.equal(ctx.world.credits, credsBeforePreset, 'applyPreset costs 0 UU');
  assert.equal(rw.observe().ship.fit.sockets.hp_fore_l.mod, 'pulse_cannon_s2', 'Preset 0 restored pulse_cannon_s2 from Locker');
});

check('#547 Hangar Rename owns typing, survives refresh and edits only the chosen hull', () => {
  ctx.stationDesk.switchDrydockTab('hangar');
  const names = () => ctx.world.hangar.hulls.map(row => row.name);
  const original = names();
  assert.equal(original.length, 2);
  const rename = i => allOverlayNodes().filter(n => n.textContent === 'Rename')[i].click();
  const editor = () => allOverlayNodes().find(n => n.classList?.contains('drydock-text-input'));

  // Give the boot DOM real focus and selection semantics just for this input.
  const { createElement, getElementById, activeElement } = document;
  document.getElementById = id => allOverlayNodes().find(n => n.id === id) ?? getElementById(id);
  document.createElement = tag => {
    const el = createElement(tag);
    if (tag === 'input') {
      el.focus = () => { document.activeElement = el; };
      el.setSelectionRange = (start, end) => { el.selectionStart = start; el.selectionEnd = end; };
      el.select = () => el.setSelectionRange(0, el.value.length);
    }
    return el;
  };
  function key(code, key = code) {
    const target = editor();
    let prevented = false;
    for (const type of ['keydown', 'keyup']) {
      let stopped = false;
      const event = { code, key, target, preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } };
      for (const fn of target._listeners[type] ?? []) fn(event);
      if (!stopped) for (const fn of dom.winListeners[type] ?? []) fn(event);
      if (type === 'keyup') assert.equal(stopped, false, 'releases still reach flight controls');
    }
    return prevented;
  }
  function edit(value) {
    const input = editor();
    input.value = value;
    for (const fn of input._listeners.input) fn({ target: input });
  }
  try {
    rename(1);
    assert.ok(editor() && document.activeElement === editor(), 'Rename focuses the new field');
    assert.deepEqual([editor().selectionStart, editor().selectionEnd], [0, original[1].length]);
    for (const code of ['KeyO', 'KeyP', 'KeyB', 'KeyI', 'Digit2', 'Space', 'ArrowLeft', 'Backspace']) {
      assert.equal(key(code), false, code + ' keeps native editing');
      assert.equal(ctx.settingsApi.isOpen(), false);
      assert.equal(ctx.flags.docked, true);
      assert.ok(document.activeElement === editor());
    }
    edit('Orbit 2');
    editor().setSelectionRange(1, 4);
    const old = editor();
    // The boot stub has no closest() match, so a credit change forces a rebuild.
    ctx.world.credits++;
    tick(61);
    assert.ok(editor() !== old && document.activeElement === editor(), 'redraw keeps editor focused');
    assert.deepEqual([editor().value, editor().selectionStart, editor().selectionEnd], ['Orbit 2', 1, 4]);
    allOverlayNodes().find(n => n.textContent === 'Save name').click();
    assert.deepEqual(names(), [original[0], 'Orbit 2']);
    assert.equal(ctx.world.shipName, original[0]);
    rename(0);
    edit('Discard');
    key('Escape');
    assert.ok(!editor());
    assert.deepEqual(names(), [original[0], 'Orbit 2']);
  } finally {
    Object.assign(document, { createElement, getElementById, activeElement });
    ctx.stationDesk.switchDrydockTab('outfit');
  }
});

check('Digit 8 stays Launch, Digit 9 stays Standing, and WebGL preview cache cleans up on undock', () => {
  dom.dispatchKey('Escape'); // leave outfitting -> level 1
  tick(1);
  dom.dispatchKey('Digit9'); // Standing (epics)
  tick(1);
  assert.equal(rw.observe().station.service, 'epics', 'Digit 9 stays Standing');
  dom.dispatchKey('Escape');
  tick(1);
  dom.dispatchKey('Digit8'); // Launch
  tick(2);
  assert.equal(ctx.flags.docked, false, 'Digit 8 stays Launch');
  const life = getPreviewLifecycleStats();
  assert.equal(life.viewCount, 0, 'zero active preview views after undock');
  assert.equal(life.hasRenderer, false, 'preview WebGL renderer disposed on undock');
});

console.log(`OUTFITTING PHASE 2: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
