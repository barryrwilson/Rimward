/**
 * Starting-ships & living-care gating regression test.
 *
 * Verifies:
 *  1. Origin picker previews reflect each origin's hull (faction + light + mech/living),
 *     start system (Cradle for Beautiful Ones Initiate), and experience tier.
 *  2. Exactly one origin (beautiful) starts with the Player Living Hull (procedural
 *     living light, faction 'independent', in bt_cradle, bio HUD, psionics, starter
 *     grace, outward safe spawn — NOT the Beautiful Ones faction light GLB).
 *  3. Every other origin starts with the smallest mech hull (light, hullKind: 'built')
 *     of the starting system's faction (freehold for greenhand; redledger in rl_toll
 *     for ledgerDebt; gilded in gc_auction for marked; redledger in redmarch for drifter),
 *     mech HUD, no psionics, and real faction GLB load.
 *  4. Living-ship care (bio.js drift/wounds/mood factors, onboarding feed hint, and
 *     station Feed & tend desk/badge/actions) is gated to living hulls while preserving
 *     world atrocity witness events.
 *  5. Death with no save (freshStart) rebuilds the active origin's starter hull
 *     (mech for greenhand, living for beautiful) and legacy no-origin saves remain intact.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/starting-ships-test.mjs
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';
import { SYSTEMS } from '../src/game/state.js';
import { PHY } from '../src/game/physics.js';
import { canFirePsionic } from '../src/game/psionic.js';
import { hudFamily } from '../src/systems/hud.js';
import { starterGraceBlocksAcquire, mayHuntPlayer } from '../src/systems/npc.js';
import { configureShipAssetFileReader } from '../src/systems/ship-assets.js';
import { restore } from '../src/game/save.js';

configureShipAssetFileReader((assetPath) =>
  readFile(new URL(`../public${assetPath}`, import.meta.url)));

const DT = 1 / 60;

function tick(ctx, systems, n) {
  for (let i = 0; i < n; i++) {
    ctx.world.time += DT;
    ctx.elapsed += DT;
    for (const [, sys] of systems) sys.update?.(DT);
    ctx.lastEvents = ctx.events;
    ctx.events = [];
  }
}

function dockAtCurrent(ctx, systems) {
  const sysDef = SYSTEMS[ctx.world.currentSystem];
  const p = sysDef.station.position;
  ctx.flags.combat = false;
  ctx.ship.object.position.set(p[0] + 36, p[1], p[2]);
  ctx.ship.velocity.set(0, 0, 0);
  ctx.ship.speed = 0;
  ctx.input.dockPressed = true;
  tick(ctx, systems, 3);
  ctx.input.dockPressed = false;
  assert.equal(ctx.flags.docked, true, `docked at ${ctx.world.currentSystem}`);
}

const EXPECTED = {
  greenhand: {
    system: 'freehold',
    faction: 'freehold',
    hullKind: 'built',
    hud: 'mech',
    psionic: false,
    hold: 20,
    previewHull: 'Hull Freehold light (mech) 100 \u00b7 Mk I \u00b7 hold 20',
    previewStart: 'Start Freehold Drift',
    previewExp: 'New player',
  },
  ledgerDebt: {
    system: 'rl_toll',
    faction: 'redledger',
    hullKind: 'built',
    hud: 'mech',
    psionic: false,
    hold: 20,
    previewHull: 'Hull Red Ledger light (mech) 100 \u00b7 Mk I \u00b7 hold 20',
    previewStart: 'Start Toll',
    previewExp: 'Experienced',
  },
  marked: {
    system: 'gc_auction',
    faction: 'gilded',
    hullKind: 'built',
    hud: 'mech',
    psionic: false,
    hold: 22,
    previewHull: 'Hull Gilded Chain light (mech) 100 \u00b7 Mk I \u00b7 hold 22',
    previewStart: 'Start The Auction',
    previewExp: 'Experienced',
  },
  beautiful: {
    system: 'bt_cradle',
    faction: 'independent',
    hullKind: 'living',
    proceduralLiving: true,
    hud: 'bio',
    psionic: true,
    hold: 20,
    previewHull: 'Hull Living light 100 \u00b7 Mk I \u00b7 hold 20',
    previewStart: 'Start Cradle',
    previewExp: 'New player \u2014 living-ship care',
  },
  drifter: {
    system: 'redmarch',
    faction: 'redledger',
    hullKind: 'built',
    hud: 'mech',
    psionic: false,
    hold: 20,
    previewHull: 'Hull Red Ledger light (mech) 100 \u00b7 Mk I \u00b7 hold 20',
    previewStart: 'Start The Redmarch',
    previewExp: 'Experienced',
  },
};

const singleOrigin = process.argv[2];

if (singleOrigin) {
  const exp = EXPECTED[singleOrigin];
  assert.ok(exp, `unknown origin arg: ${singleOrigin}`);

  seedBootRandom(401);
  const dom = installDomStubs();
  const { ctx, systems } = await bootGameSystems();
  ctx.titleApi.start();

  // Verify the origin overlay preview rows before picking
  const rows = [...dom.walkDom(document.body)].filter((el) => el.className === 'rw-origin-row');
  assert.equal(rows.length, 5, 'origin overlay renders all 5 origin rows');
  const order = ['greenhand', 'ledgerDebt', 'marked', 'beautiful', 'drifter'];
  const idx = order.indexOf(singleOrigin);
  const previewTexts = [...dom.walkDom(rows[idx])]
    .filter((el) => el.className === 'rw-origin-preview-line')
    .map((el) => el.textContent);
  assert.ok(previewTexts.some((t) => t.startsWith(exp.previewHull)),
    `${singleOrigin} preview shows "${exp.previewHull}" (got ${JSON.stringify(previewTexts)})`);
  assert.ok(previewTexts.some((t) => t.includes(exp.previewStart)),
    `${singleOrigin} preview shows "${exp.previewStart}" (got ${JSON.stringify(previewTexts)})`);
  assert.ok(previewTexts.includes(exp.previewExp),
    `${singleOrigin} preview shows "${exp.previewExp}" (got ${JSON.stringify(previewTexts)})`);

  // Pick the origin
  const err = ctx.originsApi.choose(singleOrigin);
  assert.equal(err, '', `choose(${singleOrigin}) succeeded`);
  tick(ctx, systems, 15);

  // Starting system, player hull identity, hangar row, HUD, psionics
  assert.equal(ctx.world.currentSystem, exp.system, `${singleOrigin} system`);
  assert.equal(ctx.player.classKey, 'light', `${singleOrigin} smallest class light`);
  assert.equal(ctx.player.faction, exp.faction, `${singleOrigin} faction`);
  assert.equal(ctx.player.hullKind, exp.hullKind, `${singleOrigin} hullKind`);
  assert.equal(ctx.cargoCapacity, exp.hold, `${singleOrigin} cargoCapacity matches hull + affinity`);
  assert.equal(hudFamily(ctx), exp.hud, `${singleOrigin} hudFamily`);
  assert.equal(canFirePsionic(ctx), exp.psionic, `${singleOrigin} psionic eligibility`);
  assert.equal(ctx.ship.hullPath, exp.hullKind, `${singleOrigin} ship.hullPath`);
  assert.equal(ctx.ship.hullRig?.kind, exp.hullKind, `${singleOrigin} ship.hullRig.kind`);

  assert.equal(ctx.world.hangar?.hulls?.length, 1, `${singleOrigin} single starter hangar row`);
  const row = ctx.world.hangar.hulls[0];
  assert.equal(row.id, ctx.world.hangar.mountedId, `${singleOrigin} mountedId matches starter`);
  assert.equal(row.faction, exp.faction, `${singleOrigin} hangar row faction`);
  assert.equal(row.classKey, 'light', `${singleOrigin} hangar row classKey`);
  assert.equal(row.hullKind, exp.hullKind, `${singleOrigin} hangar row hullKind`);

  // Verify visual rig: procedural Player Living Hull vs real faction mech GLB
  if (exp.proceduralLiving) {
    assert.equal(ctx.ship.hullRig?.plated, null, `${singleOrigin} wears procedural Player Living Hull (no plated GLB)`);
    assert.equal(ctx.ship.hullRig?.platedIsAsset, false, `${singleOrigin} does not wear a faction GLB asset`);
    assert.ok(ctx.ship.hullRig?.fleshMat && ctx.ship.hullRig?.veinTex, `${singleOrigin} builds living flesh/vein rig`);
  } else {
    if (ctx.ship.hullRig?.platedLoad) {
      const upgraded = await ctx.ship.hullRig.platedLoad;
      assert.equal(upgraded, true, `${singleOrigin} GLB prime succeeded`);
    }
    assert.equal(ctx.ship.hullRig?.platedIsAsset, true, `${singleOrigin} wears real GLB asset`);
    assert.equal(ctx.ship.hullRig?.platedFaction, exp.faction, `${singleOrigin} GLB faction matches`);
    assert.equal(ctx.ship.hullRig?.platedClassKey, 'light', `${singleOrigin} GLB classKey matches`);
  }

  // Verify HUD root data-family reflects mounted hull
  const hudEl = document.getElementById('hud');
  assert.equal(hudEl?.dataset?.family, exp.hud, `${singleOrigin} #hud[data-family]`);

  // For relocated origins (bt_cradle, redmarch), verify clear spawn outside station + outward heading
  if (exp.system !== 'freehold') {
    const sp = SYSTEMS[exp.system].station.position;
    const pos = ctx.ship.object.position;
    const distStation = Math.hypot(pos.x - sp[0], pos.y - sp[1], pos.z - sp[2]);
    assert.ok(distStation > PHY.STATION_CYL_RADIUS + 20,
      `${singleOrigin} spawns clear of station cylinder (dist=${distStation.toFixed(1)})`);
    const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(ctx.ship.object.quaternion).normalize();
    const out = pos.clone().normalize();
    assert.ok(nose.dot(out) > 0.9, `${singleOrigin} faces away from star (dot=${nose.dot(out).toFixed(3)})`);
  }

  // Origin-specific behavioral checks
  if (singleOrigin === 'beautiful') {
    assert.equal(ctx.cargo.find((c) => c.commodity === 'livingRock')?.units, 2, 'beautiful starts with 2 livingRock');
    assert.equal(
      starterGraceBlocksAcquire(ctx, { record: {} }, ctx.world.time),
      true,
      'beautiful has starter grace in bt_cradle',
    );
    // Living bio ticks hunger and wounds
    const h0 = ctx.bio.hunger;
    ctx.emit('playerHit', { damage: 30 });
    tick(ctx, systems, 120);
    assert.ok(ctx.bio.hunger > h0, 'beautiful living hull accrues hunger');
    assert.ok(ctx.bio.wounds > 0, 'beautiful living hull accrues wounds');

    // Feed & tend is live at dock
    dockAtCurrent(ctx, systems);
    ctx.stationDesk.selectService('feed');
    const feedButtons = [...dom.walkDom(document.body)].filter(
      (n) => n.tagName === 'BUTTON' && typeof n.textContent === 'string' && n.textContent.includes('Feed biomass'),
    );
    assert.equal(feedButtons.length, 1, 'living hull sees Feed biomass button');
    const fed = ctx.stationDesk.feed({ kind: 'rock' });
    assert.equal(fed.ok, true, 'living hull can feed living rock');

    // Death with no save rebuilds Player Living Hull with tenderness wound
    ctx.stationDesk.undock();
    tick(ctx, systems, 2);
    dom.store.delete('rimward-save-v1');
    dom.store.delete('rimward-save-v1-berth');
    ctx.emit('playerDestroyed', {});
    tick(ctx, systems, 3);
    dom.dispatchKey('Enter');
    assert.equal(ctx.player.hullKind, 'living', 'beautiful freshStart stays living');
    assert.equal(ctx.player.faction, 'independent', 'beautiful freshStart keeps Player Living Hull faction');
    assert.equal(ctx.ship.hullRig?.plated, null, 'beautiful freshStart wears procedural Player Living Hull');
    assert.equal(ctx.bio.mood, 'pained', 'beautiful freshStart retains companion wound tenderness');
  } else if (singleOrigin === 'greenhand') {
    // Living-ship care is paused on built mech hulls
    const h0 = ctx.bio.hunger;
    const w0 = ctx.bio.wounds;
    const m0 = ctx.bio.mood;
    ctx.emit('playerHit', { damage: 45 });
    tick(ctx, systems, 120);
    assert.equal(ctx.bio.hunger, h0, 'mech hull pauses hunger drift');
    assert.equal(ctx.bio.wounds, w0, 'mech hull accrues no bio wounds');
    assert.equal(ctx.bio.mood, m0, 'mech hull does not shift bio mood');
    assert.equal(ctx.bio.speedFactor, 1, 'mech hull keeps speedFactor 1');
    assert.equal(ctx.bio.turnFactor, 1, 'mech hull keeps turnFactor 1');

    // Atrocity witness event still fires for unlawful disabled kill
    ctx.emit('npcDestroyed', { ship: { state: { surrendered: true }, record: { id: 'bystander_1' } } });
    tick(ctx, systems, 2);
    assert.equal(ctx.bio.mood, m0, 'mech hull does not go feral on atrocity');

    // Onboarding 'feed' hint stays suppressed on mech hull even with high hunger
    ctx.world.onboarding.seen = ['look', 'throttle', 'target', 'hail', 'dock', 'chart'];
    ctx.bio.hunger = 0.95;
    tick(ctx, systems, 20);
    assert.ok(!ctx.world.onboarding.seen.includes('feed'), 'feed onboarding hint suppressed on mech hull');

    // Dock Feed & tend shows living-only badge/copy and refuses feed actions
    dockAtCurrent(ctx, systems);
    const feedHomeBtn = [...dom.walkDom(document.body)].find(
      (n) => n.tagName === 'BUTTON' && typeof n.textContent === 'string' && n.textContent.includes('Feed & tend'),
    );
    assert.equal(feedHomeBtn?.getAttribute('data-badge'), 'Living hull only', 'Dock Home Feed badge says Living hull only');
    ctx.stationDesk.selectService('feed');
    const feedBtns = [...dom.walkDom(document.body)].filter(
      (n) => n.tagName === 'BUTTON' && typeof n.textContent === 'string' && n.textContent.includes('Feed biomass'),
    );
    assert.equal(feedBtns.length, 0, 'mech hull sees no Feed biomass button');
    const creditsBefore = ctx.world.credits;
    const res = ctx.stationDesk.feed({ kind: 'biomass' });
    assert.equal(res.ok, false, 'feed action refused on mech hull');
    assert.equal(ctx.world.credits, creditsBefore, 'refused feed debits 0 UU');

    // Death with no save rebuilds Freehold Compact built light hull
    ctx.stationDesk.undock();
    tick(ctx, systems, 2);
    dom.store.delete('rimward-save-v1');
    dom.store.delete('rimward-save-v1-berth');
    ctx.emit('playerDestroyed', {});
    tick(ctx, systems, 3);
    dom.dispatchKey('Enter');
    assert.equal(ctx.player.hullKind, 'built', 'greenhand freshStart stays built mech');
    assert.equal(ctx.player.faction, 'freehold', 'greenhand freshStart keeps freehold faction');
    assert.equal(ctx.world.hangar.hulls[0]?.hullKind, 'built', 'greenhand freshStart hangar row is built');
    assert.equal(ctx.bio.speedFactor, 1, 'greenhand freshStart keeps neutral bio speedFactor');

    // Legacy v1 save restore without origin or hangar still migrates to living starter
    restore(ctx, {
      v: 1,
      world: { currentSystem: 'freehold', credits: 100 },
      cargo: [],
    });
    assert.equal(ctx.world.hangar.hulls.length, 1);
    assert.equal(ctx.world.hangar.hulls[0].hullKind, 'living', 'legacy v1 no-origin restore stays living');
  } else if (singleOrigin === 'ledgerDebt') {
    assert.equal(ctx.world.reputation.redledger, -5, 'ledgerDebt starts at -5 Red Ledger standing (strained, not instant patrol-hostile)');
    assert.equal(
      mayHuntPlayer(ctx, { ai: { role: 'patrol' }, record: { faction: 'redledger' }, state: { faction: 'redledger' } }),
      false,
      'local Red Ledger patrols do not hunt ledgerDebt on spawn',
    );
  } else if (singleOrigin === 'marked') {
    assert.equal(ctx.world.reputation.veridian, -15, 'marked keeps -15 Veridian standing');
    assert.equal(
      mayHuntPlayer(ctx, { ai: { role: 'patrol' }, record: { faction: 'gilded' }, state: { faction: 'gilded' } }),
      false,
      'local Gilded Chain patrols do not hunt marked on spawn',
    );
  }

  console.log(`PASS starting-ships (${singleOrigin})`);
} else {
  // Run each origin in a clean isolated child process so module state never leaks.
  const origins = Object.keys(EXPECTED);
  const livingOrigins = origins.filter((id) => EXPECTED[id].hullKind === 'living');
  assert.deepEqual(livingOrigins, ['beautiful'], 'exactly one origin starts with a living ship');
  const startSystems = new Set(origins.map((id) => EXPECTED[id].system));
  assert.equal(startSystems.size, origins.length, 'each origin starts in its own system');

  for (const id of origins) {
    const r = spawnSync(
      process.execPath,
      ['--import', new URL('./with-css-stub.mjs', import.meta.url).href, fileURLToPath(import.meta.url), id],
      { stdio: 'inherit', windowsHide: true },
    );
    if (r.error || r.status !== 0) {
      throw new Error(`starting-ships child failed for origin "${id}" (status=${r.status})`);
    }
  }
  console.log(`PASS starting-ships suite (${origins.length} origins verified)`);
}
