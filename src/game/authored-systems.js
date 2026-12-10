/**
 * System definitions. Systems are SWAPPED IN PLACE: on gate jump, jump.js
 * emits 'systemLoaded' { to } and per-system modules (solarsystem, asteroids,
 * station) rebuild their content from SYSTEMS[ctx.world.currentSystem].
 * All positions are plain [x,y,z] arrays — JSON-serializable.
 *
 * Each system has a GATE NETWORK: gates[] lists every transit ring in the
 * system as { position, to }. gates[0] is the primary gate (the route anchor
 * world.js geography helpers use); jump.js arrives at the destination gate
 * whose `to` points back at the origin system (fallback gates[0]).
 * tradesRestricted marks stations that always trade restricted components
 * (station.js reads the flag; unflagged systems never do).
 *
 * priceBase multipliers set each system's market baseline vs COMMODITIES.base,
 * creating deliberate arbitrage spreads (Freehold grows food, Veridian refines
 * metal): buy low here, sell high there (§10.1).
 *
 * band indexes BANDS (§15): 0 = core, 3 = the deepest rim, 4 = past the rim
 * (the Verge). Pacing modules read it
 * to stretch event/chatter/song gaps the farther out you fly.
 * landmarks[] are authored POIs { id, name, kind, position, line } discovered
 * at 100u; clues[] are mystery breadcrumbs { id, position, line } discovered
 * at 35u (mystery.js owns discovery; ctx.world.mystery tracks found/visited).
 * Both sit away from station/field/gates so finding them means traveling.
 *
 * Issue #340 (system scale/population Phase 3, P5a): playable system extent is
 * uniformly x2 on the x and z axes; y is authored and left unchanged. Every
 * station, field centre, gate, hub, landmark and clue position below is already
 * scaled. Chart coords, ids, names, lines, cast, crowd and priceBase are not.
 *
 * This module is pure data with zero imports: state.js merges it into SYSTEMS
 * and scripts/generate-galaxy.mjs derives its authored stubs from it, so the
 * two can never drift apart.
 */
export const AUTHORED_SYSTEMS = {
  freehold: {
    id: 'freehold',
    name: 'Freehold Drift',
    faction: 'freehold',
    worldSeed: 11,
    chart: [1620, 760], // galactic map coords (2000x1400 box, x decreases rimward)
    // Lamplighter junction: routes served from the hub gate (galaxy-map pick)
    hub: { position: [1650, 70, -1700], routes: ['fh_hearth', 'fh_haven', 'fh_meridian', 'fx_bastion'] },
    sunColor: 0xffe0b0,
    sunRadius: 60,
    planetCount: 5,
    station: { name: 'Freehold Landing', position: [240, 20, 1240], palette: 0xb0703a },
    field: { center: [-900, -30, -500], radius: 320, count: 130, oreMult: 1 },
    gates: [{ position: [-800, 60, -2100], to: 'veridian' }],
    // Wave 51 / Issue #476: band-monotonic exotic-ore and living-rock spread.
    // Systems pay more for ore their own band cannot produce and less for what
    // their field is full of, while keeping adjacent Band 0/1 pairs bounded so
    // short core flips cannot print 100k+ UU/hr on scout hulls. Generated
    // systems carry no exotic entries and fall through to ×1.0 (baselineFor).
    priceBase: {
      provisions: 1.0, refinedMetals: 1.1, restrictedComponents: 1.0, rawOre: 1.0, livingRock: 0.98,
      slagIron: 0.85, brineIce: 0.90, chromeSalt: 1.15, gildvein: 1.12,
      emberglass: 1.12, voidPlatinum: 1.14, wakeglass: 1.12,
    },
    cast: { traders: 8, pirates: 4, patrols: 2, ace: true },
    // Issue #339 (system scale/population Phase 2): ambient crowd records are
    // content-only data appended after the featured cast. Total records/system
    // must stay in the 25-50 band; crowd pirates carry bounty 0 so the explicit
    // PIRATE_BOUNTY_CAP 2 board stays stable.
    crowd: { traders: 16, pirates: 8, patrols: 3, miners: 3 },
    band: 0,
    landmarks: [
      { id: 'fh_shepherd', name: 'The Shepherd', kind: 'beacon', position: [1500, 90, -200], line: 'A navigation beacon, older than the charts that cite it. Still broadcasting a lane nobody flies.' },
    ],
    clues: [],
    // Issue #355 (P5b): sub-regions at 3,500-8,000 u on x/z, chained by fast
    // transit lanes core -> r1 -> r2 -> r3. Every leg is <= 8,000 u (the
    // freighter crosses the longest at ~14.4 s at corridor speed) and every
    // center keeps >= 500 u clear of every pre-P5b anchor. Purely additive:
    // nothing above moves.
    regions: [
      { id: 'freehold_r1', name: 'The Long Acre', kind: 'field', center: [4100, 40, 2300], radius: 360 },
      { id: 'freehold_r2', name: 'Hollows Claim', kind: 'outpost', center: [900, -30, -4600], radius: 300 },
      { id: 'freehold_r3', name: 'The Salt Lick', kind: 'anomaly', center: [-4600, 80, -3200], radius: 260 },
    ],
    lanes: [
      { from: 'core', to: 'freehold_r1' },
      { from: 'freehold_r1', to: 'freehold_r2' },
      { from: 'freehold_r2', to: 'freehold_r3' },
    ],
  },
  veridian: {
    id: 'veridian',
    name: 'Veridian Reach',
    faction: 'veridian',
    worldSeed: 47,
    chart: [1470, 830],
    hub: { position: [-1850, 55, 1650], routes: ['vd_survey', 'vd_prospect', 'vd_canaan', 'gc_auction'] },
    sunColor: 0xcfe8ff,
    sunRadius: 55,
    planetCount: 3,
    station: { name: 'Veridian Spire', position: [-280, 30, -1100], palette: 0x58c49a }, // wave 37: emerald (D1)
    field: { center: [1000, -40, 600], radius: 240, count: 90, oreMult: 1.5 },
    gates: [
      { position: [0, 50, 2250], to: 'freehold' },
      { position: [2200, 45, -750], to: 'redmarch' },
    ],
    // Combine refineries bid up smeltable feedstock and dump what they finish.
    // Issue #476: Band 0 exotic ores track core scarcity instead of discounting
    // wakeglass/emberglass below Band 2-3 rim prices.
    priceBase: {
      provisions: 1.35, refinedMetals: 0.75, restrictedComponents: 1.2, rawOre: 0.8, livingRock: 1.08,
      slagIron: 1.20, brineIce: 1.05, chromeSalt: 1.30, gildvein: 1.06,
      emberglass: 1.04, voidPlatinum: 1.06, wakeglass: 1.04,
    },
    cast: { traders: 7, pirates: 3, patrols: 3, ace: false },
    crowd: { traders: 15, pirates: 8, patrols: 3, miners: 2 },
    tradesRestricted: true,
    band: 0,
    landmarks: [
      { id: 'vd_hulk_row', name: 'Hulk Row', kind: 'wreck', position: [-1400, -60, 700], line: 'Five refinery hulls parked in a perfect line. No distress log on file for any of them.' },
    ],
    clues: [
      { id: 'vd_c_shanty', position: [-1200, 100, -200], line: 'A hull plate etched with a work-song verse. The last line was scratched out by hand.' },
    ],
    // Issue #355 (P5b): sub-regions chained core -> r1 -> r2; legs <= 8,000 u,
    // centers >= 500 u clear of every pre-P5b anchor. Purely additive.
    regions: [
      { id: 'veridian_r1', name: 'Filing Twelve Deep', kind: 'field', center: [5200, -20, -3800], radius: 340 },
      { id: 'veridian_r2', name: 'The Retort', kind: 'outpost', center: [1400, 60, -6800], radius: 280 },
    ],
    lanes: [
      { from: 'core', to: 'veridian_r1' },
      { from: 'veridian_r1', to: 'veridian_r2' },
    ],
  },
  redmarch: {
    id: 'redmarch',
    name: 'The Redmarch',
    faction: 'redledger',
    worldSeed: 73,
    chart: [1300, 780],
    hub: { position: [2150, 60, -1100], routes: ['rl_toll', 'rl_reckoning', 'rl_cutter', 'blackstation'] },
    sunColor: 0xff9a8a,
    sunRadius: 50,
    planetCount: 4,
    station: { name: 'Ledger Anchorage', position: [400, 40, -960], palette: 0xa03434 },
    field: { center: [-760, -50, 760], radius: 280, count: 110, oreMult: 1.2 },
    gates: [
      { position: [-400, 55, -2350], to: 'veridian' },
      { position: [-2250, 50, 150], to: 'hollowreach' },
    ],
    // The Ledger settles in gildvein more often than in UU.
    priceBase: {
      provisions: 1.3, refinedMetals: 0.9, restrictedComponents: 0.7, rawOre: 1.1, livingRock: 1.06,
      slagIron: 1.05, brineIce: 1.10, chromeSalt: 1.00, gildvein: 1.16,
      emberglass: 1.02, voidPlatinum: 1.00, wakeglass: 0.94,
    },
    cast: { traders: 5, pirates: 7, patrols: 1, ace: false },
    crowd: { traders: 12, pirates: 10, patrols: 2, miners: 2 },
    tradesRestricted: true,
    band: 1,
    landmarks: [
      { id: 'rm_tithe_stone', name: 'The Tithe Stone', kind: 'monument', position: [1200, -80, 1000], line: 'A ledger carved in rock ten decks tall. The names stop mid-column, chisel marks still fresh.' },
    ],
    clues: [
      { id: 'rm_c_tally', position: [-200, 140, 200], line: 'A drifter\'s tally-board, counting something in sevens. The count ends at a number no one round here will say aloud.' },
    ],
    // Issue #355 (P5b): sub-regions chained core -> r1 -> r2; legs <= 8,000 u,
    // centers >= 500 u clear of every pre-P5b anchor. Purely additive.
    regions: [
      { id: 'redmarch_r1', name: 'The Pawnshop', kind: 'outpost', center: [-3600, 50, -5300], radius: 300 },
      { id: 'redmarch_r2', name: 'Quiet Ledger', kind: 'wreck', center: [-6800, -40, -800], radius: 260 },
    ],
    lanes: [
      { from: 'core', to: 'redmarch_r1' },
      { from: 'redmarch_r1', to: 'redmarch_r2' },
    ],
  },

  hollowreach: {
    id: 'hollowreach',
    name: 'Hollow Reach',
    faction: 'hollow',
    worldSeed: 99,
    chart: [1130, 840],
    hub: { position: [-2250, 65, 1150], routes: ['lastbeacon', 'uc_drift', 'uc_sorrow'] },
    sunColor: 0x8a7a9a,
    sunRadius: 40,
    planetCount: 2,
    station: { name: 'Hollow Anchorage', position: [-600, 30, 1000], palette: 0x7a6a8a },
    field: { center: [840, -60, -640], radius: 200, count: 60, oreMult: 2.0 },
    gates: [
      { position: [650, 70, 2350], to: 'redmarch' },
      { position: [1750, 60, -1650], to: 'hush' },
    ],
    // oreMult 2.0: the Reach is knee-deep in rock and short of everything else.
    priceBase: {
      provisions: 1.6, refinedMetals: 1.2, restrictedComponents: 0.6, rawOre: 0.9, livingRock: 0.94,
      slagIron: 0.80, brineIce: 0.75, chromeSalt: 0.85, gildvein: 0.96,
      emberglass: 0.94, voidPlatinum: 0.92, wakeglass: 0.90,
    },
    cast: { traders: 2, pirates: 3, patrols: 0, ace: false },
    crowd: { traders: 12, pirates: 7, patrols: 1, miners: 3 },
    tradesRestricted: true,
    band: 2,
    landmarks: [
      { id: 'hr_quiet_beacon', name: 'The Quiet Beacon', kind: 'beacon', position: [1100, 150, 800], line: 'A beacon still transmitting to no one. Its message is one word, repeated, in a cipher the colonies never used.' },
      { id: 'hr_first_wreck', name: 'The First Wreck', kind: 'wreck', position: [-1100, -100, -900], line: 'A wreck field older than the colonies. The hull alloy doesn\'t match any foundry in the rim.' },
    ],
    clues: [
      { id: 'hr_c_answer', position: [300, -20, 300], line: 'Your ship\'s song went out ahead of you — and something here answered in the same key.' },
      { id: 'hr_c_garden', position: [-300, 200, -1200], line: 'A ring of stones arranged like a garden. Whatever was planted here was dug up and taken rimward.' },
    ],
    // Issue #355 (P5b): sub-regions chained core -> r1 -> r2; legs <= 8,000 u,
    // centers >= 500 u clear of every pre-P5b anchor. Purely additive.
    regions: [
      { id: 'hollowreach_r1', name: 'The Undertow', kind: 'anomaly', center: [2900, 90, -6100], radius: 280 },
      { id: 'hollowreach_r2', name: 'Marrow Drift', kind: 'field', center: [-3800, -60, -4900], radius: 360 },
    ],
    lanes: [
      { from: 'core', to: 'hollowreach_r1' },
      { from: 'hollowreach_r1', to: 'hollowreach_r2' },
    ],
  },
  // Wave 7: band 3. The convergence heading ends here. One keeper, no patrols,
  // the sparsest cast in the rim — the Hush is where the silence was going.
  hush: {
    id: 'hush',
    name: 'The Hush',
    faction: 'hollow',
    worldSeed: 131,
    chart: [980, 800],
    sunColor: 0x6a5a7a,
    sunRadius: 34,
    planetCount: 1,
    station: { name: 'Threshold', position: [520, 40, 840], palette: 0x5a4a6a },
    field: { center: [-700, -50, -560], radius: 180, count: 45, oreMult: 2.5 },
    gates: [
      { position: [0, 80, -2300], to: 'hollowreach' },
      { position: [2150, 90, -1000], to: 'verge' },
      { position: [-2250, 85, 950], to: 'veil' },
    ],
    // Band 3: hard ore underfoot, and emberglass keeps the lamps lit.
    priceBase: {
      provisions: 1.9, refinedMetals: 1.3, restrictedComponents: 0.55, rawOre: 0.85, livingRock: 0.90,
      slagIron: 0.75, brineIce: 0.70, chromeSalt: 0.80, gildvein: 0.88,
      emberglass: 1.06, voidPlatinum: 0.84, wakeglass: 0.86,
    },
    cast: { traders: 1, pirates: 2, patrols: 0, ace: false },
    crowd: { traders: 11, pirates: 7, patrols: 1, miners: 3 },
    tradesRestricted: true,
    band: 3,
    landmarks: [
      { id: 'th_lanes_end', name: "The Lane's End", kind: 'beacon', position: [-1300, 120, 600], line: "The Shepherd's broadcast ends here, at a second beacon answering it across everything between. Someone built a lane to nowhere — or to this." },
      { id: 'th_first_garden', name: 'The First Garden', kind: 'monument', position: [1000, -140, -1000], line: 'The stones from Hollow Reach were not taken rimward. They were brought home. The garden here is older — and it is not empty.' },
      { id: 'th_veil', name: 'The Veil', kind: 'anomaly', position: [1360, 70, 1560], line: 'A lens hangs in the hush that is not a gate. It does not open. It waits for a heading no chart yet carries.' },
    ],
    clues: [
      { id: 'th_c_keeper', position: [200, -60, -300], line: "The Threshold's keeper logs every arrival in two columns. The second column is arrivals that have not happened yet." },
      { id: 'th_c_song', position: [-500, 180, 1100], line: 'Out here the answer is louder than the song. She has stopped leading the duet.' },
    ],
  },
  // Wave 8: band 4. Past the Hush, the authored space ends in a place, not
  // an answer. One keeper gone quiet, one pirate, no one else.
  verge: {
    id: 'verge',
    name: 'The Verge',
    faction: 'hollow',
    worldSeed: 151,
    chart: [850, 830],
    sunColor: 0x4a3a5a,
    sunRadius: 28,
    planetCount: 1,
    station: { name: 'The Vigil', position: [360, 30, 720], palette: 0x4a3a5a },
    field: { center: [-600, -40, -480], radius: 160, count: 35, oreMult: 3.0 },
    gates: [{ position: [0, 90, -2500], to: 'hush' }],
    // The terminus. Wakeglass is native here, so it is worth least where it
    // grows — HERMIT's ×1.25 scarcity multipliers ride on top of these.
    priceBase: {
      provisions: 2.2, refinedMetals: 1.4, restrictedComponents: 0.5, rawOre: 0.8, livingRock: 0.84,
      slagIron: 0.70, brineIce: 0.65, chromeSalt: 0.75, gildvein: 0.82,
      emberglass: 1.00, voidPlatinum: 0.74, wakeglass: 0.72,
    },
    cast: { traders: 0, pirates: 1, patrols: 0, ace: false },
    // Hermit economy: crowd traders stay at 0, so no trader ever comes.
    crowd: { traders: 0, pirates: 12, patrols: 2, miners: 10 },
    tradesRestricted: true,
    // Wave 9: hermit economy — no traders ever come; see HERMIT.
    hermit: true,
    band: 4,
    landmarks: [
      { id: 'vg_choir_stones', name: 'The Choir Stones', kind: 'monument', position: [1200, 110, -800], line: 'When your ship sings, the stones answer — a half-beat late, in a chord with more notes than there are stones.' },
      { id: 'vg_unfinished', name: 'The Unfinished', kind: 'anomaly', position: [-1100, -200, 1000], line: 'Not a wreck, not a station, not a song. Whatever the correspondence was building toward, it has not finished becoming it — or it has, and this is what it looks like from outside.' },
    ],
    // MANDATORY empty: keeps the authored clue count at 6 so CONVERGENCE
    // (cluesNeeded 3) and DEEPENING (cluesNeeded 5) math and the wave-7
    // comments stay true. The mystery chain stops at 'The Answer' — the
    // Verge is the non-verbal continuation, a place, not an explanation.
    clues: [],
  },
  // Wave 94: Unknowables origin. Band 3, gated from the Hush. Empty clues
  // so the authored mystery count stays 6 (verge precedent).
  veil: {
    id: 'veil',
    name: 'The Veil',
    faction: 'unknowables',
    worldSeed: 173,
    chart: [890, 640],
    sunColor: 0x4a5a8a,
    sunRadius: 30,
    planetCount: 1,
    station: { name: 'The Quiet', position: [440, 24, 760], palette: 0x404c77 },
    field: { center: [-640, -40, -520], radius: 160, count: 40, oreMult: 2.2 },
    gates: [{ position: [0, 80, -2200], to: 'hush' }],
    priceBase: {
      provisions: 1.9, refinedMetals: 1.3, restrictedComponents: 0.55, rawOre: 0.85, livingRock: 0.90,
      slagIron: 0.75, brineIce: 0.70, chromeSalt: 0.80, gildvein: 0.88,
      emberglass: 1.06, voidPlatinum: 0.84, wakeglass: 0.86,
    },
    cast: { traders: 0, pirates: 0, patrols: 0, ace: false },
    crowd: { traders: 14, pirates: 8, patrols: 1, miners: 2 },
    band: 3,
    landmarks: [],
    clues: [],
  },
};
