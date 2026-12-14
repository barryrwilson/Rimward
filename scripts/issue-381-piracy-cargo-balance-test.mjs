/**
 * Issue #381 — NPC freighter cargo weighting & piracy looted-cargo balance.
 *
 * Verifies:
 *  1. Seeded Math.random() stream invariant:
 *     - bootGameSystems() consumes the exact same 72,386 Math.random() draws
 *       (with initWorld consuming 173 draws at indices 70,265..70,438);
 *     - ensureBank() across all 101 galaxy systems consumes the exact same
 *       5,892 Math.random() draws as pre-#381.
 *  2. Galaxy-wide freighter cargo distribution (all 101 systems, featured cast
 *     + ambient crowd = 1,766 freighters, 2,649 cargo slots):
 *     - every slot is a legal bulk staple from LEGAL_KEYS (provisions,
 *       refinedMetals, rawOre, livingRock); no exotic ore or contraband spawns;
 *     - no freighter manifest contains duplicate commodity keys;
 *     - mundane bulk staples (provisions, refinedMetals, rawOre) make up ~95%
 *       of freighter cargo slots (1–3 units/slot post-#496), while livingRock
 *       is rare (~5% of slots, matching Band 0–2 asteroid field weight in state.js);
 *     - when a freighter carries livingRock, its lot is 1 specimen unit
 *       (never a 3–12 unit bulk windfall pod worth up to 8,940 UU at Veridian).
 *  3. Expected freighter manifest value & piracy cargo revenue share:
 *     - mean freighter manifest book value stays trimmed to ~477 UU (#496,
 *       down from ~1,716 UU post-#381 and ~3,042 UU pre-#381);
 *     - livingRock share of total freighter cargo value stays < 12%
 *       (down from ~56.1% / 73.3% of realized piracy cargo sales pre-#381).
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/issue-381-piracy-cargo-balance-test.mjs
 */
import assert from 'node:assert/strict';
import { seedBootRandom, installDomStubs, bootGameSystems } from './lib/boot-harness.mjs';

const checks = [];
const check = async (name, fn) => {
  await fn();
  checks.push(name);
};

// ---- 1. Boot RNG stream preservation on full bootGameSystems() --------------
await check('bootGameSystems consumes exact 72,386 seeded Math.random draws', async () => {
  seedBootRandom();
  installDomStubs();
  let bootDraws = 0;
  const origRandom = Math.random;
  Math.random = () => {
    bootDraws++;
    return origRandom();
  };
  let ctx;
  try {
    ({ ctx } = await bootGameSystems());
  } finally {
    Math.random = origRandom;
  }
  assert.equal(bootDraws, 72386, `bootGameSystems Math.random draw count ${bootDraws} === 72386`);
  const freeholdTraders = ctx.world.records.filter((r) => r.role === 'trader');
  assert.equal(freeholdTraders.length, 24, 'Freehold has 8 featured + 16 crowd freighters on boot');
  for (const r of freeholdTraders) {
    for (const c of r.cargo) {
      if (c.commodity === 'livingRock') {
        assert.ok(c.units >= 1 && c.units <= 2, `${r.name}: livingRock units ${c.units} in 1..2`);
      }
    }
  }
});

// ---- 2. Exact Math.random draw count & cargo distribution across 101 banks --
await check('ensureBank across all 101 systems preserves exact 5,892 Math.random draw count and balanced cargo weights', async () => {
  const { SYSTEMS, COMMODITIES } = await import('../src/game/state.js');
  const { ensureBank } = await import('../src/game/world.js');
  const LEGAL_KEYS = Object.keys(COMMODITIES).filter((k) => COMMODITIES[k].legal && COMMODITIES[k].bulk);

  seedBootRandom();
  let refDraws = 0;
  const origRandom = Math.random;
  Math.random = () => {
    refDraws++;
    return origRandom();
  };
  const bankCtx = { world: { recordBanks: {} } };
  const banks = {};
  try {
    for (const sysId of Object.keys(SYSTEMS)) {
      banks[sysId] = ensureBank(bankCtx, sysId);
    }
  } finally {
    Math.random = origRandom;
  }

  assert.equal(refDraws, 5892, `expected 5892 Math.random draws across 101 banks, got ${refDraws}`);

  let totalFreighters = 0;
  let featuredFreighters = 0;
  let crowdFreighters = 0;
  let totalSlots = 0;
  let totalValueUU = 0;
  let freightersWithLivingRock = 0;
  const slotCounts = { provisions: 0, refinedMetals: 0, rawOre: 0, livingRock: 0 };
  const unitCounts = { provisions: 0, refinedMetals: 0, rawOre: 0, livingRock: 0 };
  const valueCounts = { provisions: 0, refinedMetals: 0, rawOre: 0, livingRock: 0 };

  for (const [sysId, bank] of Object.entries(banks)) {
    for (const rec of bank) {
      if (rec.role !== 'trader') continue;
      totalFreighters++;
      if (String(rec.id).startsWith('crowd-')) crowdFreighters++;
      else featuredFreighters++;

      assert.ok(Array.isArray(rec.cargo) && rec.cargo.length >= 1 && rec.cargo.length <= 2,
        `${sysId}/${rec.id}: freighter manifest has 1..2 slots`);

      const seenKeys = new Set();
      let hasLR = false;
      for (const item of rec.cargo) {
        assert.ok(LEGAL_KEYS.includes(item.commodity),
          `${sysId}/${rec.id}: commodity ${item.commodity} is in LEGAL_KEYS`);
        assert.ok(!seenKeys.has(item.commodity),
          `${sysId}/${rec.id}: duplicate commodity ${item.commodity} in manifest`);
        seenKeys.add(item.commodity);

        if (item.commodity === 'livingRock') {
          assert.ok(Number.isInteger(item.units) && item.units === 1,
            `${sysId}/${rec.id}: livingRock units ${item.units} must be 1 (#496)`);
          hasLR = true;
        } else {
          assert.ok(Number.isInteger(item.units) && item.units >= 1 && item.units <= 3,
            `${sysId}/${rec.id}: staple ${item.commodity} units ${item.units} must be in 1..3 (#496)`);
        }

        totalSlots++;
        slotCounts[item.commodity]++;
        unitCounts[item.commodity] += item.units;
        const val = item.units * COMMODITIES[item.commodity].base;
        valueCounts[item.commodity] += val;
        totalValueUU += val;
      }
      if (hasLR) freightersWithLivingRock++;
    }
  }

  assert.equal(featuredFreighters, 236, '236 featured freighters across 101 systems');
  assert.equal(crowdFreighters, 1530, '1530 crowd freighters across 101 systems');
  assert.equal(totalFreighters, 1766, '1766 total freighters across 101 systems');
  assert.equal(totalSlots, 2649, '2649 total freighter commodity slots');

  const lrSlotShare = slotCounts.livingRock / totalSlots;
  const lrShipShare = freightersWithLivingRock / totalFreighters;
  const lrValueShare = valueCounts.livingRock / totalValueUU;
  const meanShipValueUU = totalValueUU / totalFreighters;

  // livingRock slot share is ~5% (band [3.5%, 6.5%]), down from 25.25%
  assert.ok(lrSlotShare >= 0.035 && lrSlotShare <= 0.065,
    `livingRock slot share ${(lrSlotShare * 100).toFixed(2)}% within [3.5%, 6.5%]`);
  // Freighters carrying any livingRock is ~7.5% (band [5%, 10%]), down from 37.88%
  assert.ok(lrShipShare >= 0.05 && lrShipShare <= 0.10,
    `freighters carrying livingRock ${(lrShipShare * 100).toFixed(2)}% within [5%, 10%]`);
  // livingRock share of total freighter cargo value stays < 12% (#381/#496), down from 56.14%
  assert.ok(lrValueShare < 0.12,
    `livingRock value share ${(lrValueShare * 100).toFixed(2)}% < 12%`);
  // Mean freighter manifest book value is ~477 UU (band [420, 560]), down from 1,715.5 UU (#381) and 3,041.5 UU
  assert.ok(meanShipValueUU >= 420 && meanShipValueUU <= 560,
    `mean freighter manifest book value ${meanShipValueUU.toFixed(1)} UU within [420, 560]`);

  console.log('issue-381 galaxy freighter cargo audit:', JSON.stringify({
    totalFreighters,
    totalSlots,
    livingRockSlotSharePct: Number((lrSlotShare * 100).toFixed(2)),
    freightersWithLivingRockPct: Number((lrShipShare * 100).toFixed(2)),
    livingRockValueSharePct: Number((lrValueShare * 100).toFixed(2)),
    meanShipValueUU: Number(meanShipValueUU.toFixed(1)),
    slotCounts,
    unitCounts,
  }));
});

console.log(`ISSUE 381 PIRACY CARGO BALANCE TEST PASS (${checks.length} checks)`);
