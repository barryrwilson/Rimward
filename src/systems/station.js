import * as THREE from 'three';
import { PHY } from '../game/physics.js';
import { rememberMarket, bestRememberedPrices } from '../game/price-memory.js';
import '../ui/screens.css';
import { U, COMMODITIES, ECON, RESCUE, FACTIONS, EPICS, RANK_LADDER, rankFor, createShipState, SHIP_CLASSES, HERMIT, FACTION_SERVICES, FACTION_COMP, HIDDEN_MOUNTS, MINING_LASERS, miningLaserFor, SYSTEMS, ORE_TYPES, ACES, NAMED_GUNS, cargoHoldFor, HOLD_RACK_STEP, HOLD_RACK_MAX, RECOVERY_HAZARD_TIERS, DEFENSE, SUBSYSTEM_KEYS, REPAIR_RATES, repairClassMultiplier } from '../game/state.js'; // #375 hazard pay
import { claimedHullsOf } from '../game/derelict.js';
import { dockFactionOf, yardStockFor } from '../game/shipyard.js'; // issue #186: the outfitter names the yard that sells a bigger hold
import * as pods from '../game/pods.js';
import { marketSupplyAt, commitMarketSupply, marketSupplyMultiplier } from '../game/market-supply.js';
import { marketEventAt } from '../game/market.js'; // issue #179: name the event behind a transient quote
import { tradeOrderLimit, tradeQty } from '../game/trade-order.js';
import { cargoSplit, consignedHoldUnits, splitLabel, FERRY_UNITS, RECOVERY_COMMODITY, RECOVERY_UNITS, recoveryConsignedUnits } from '../game/consignment.js'; // issue #177/#479: fronted ferry & recovered salvage units are not the player's stock
import { recoveryWreck, tickRecovery, recoveryObjective, RECOVERY_COLD, recoverySiteHazardProfile } from '../game/recovery.js';
// Issue #294: the patrol tally constants moved to game/patrol.js so the board
// card, the tick that advances the contract and the agent row read one source.
import { PATROL_REWARD, PATROL_REP, PATROL_NEED, patrolObjective } from '../game/patrol.js';
import { AUTHORED_SYSTEMS } from '../game/authored-systems.js'; // wave 24: authored-six guard (contacts.js pattern)
import { contactsForSystem, bumpTrust, addFavor, spendFavor, rumorFor, recognitionLine, keeperLedgerLine, chartedMarkNotes, KEEPER_COMP_TRUST, GENERATED_KNOWN_TRUST } from '../game/contacts.js';
import { portraitFor, portraitVariant } from '../game/portraits.js'; // wave 41: faction character portraits
import { epicEffects } from '../game/epics.js';
import { styleFor, isUnknowable } from '../game/faction-style.js'; // wave 37: per-faction station schemes
import { withoutGlobalRandom } from '../game/random-scope.js';
import {
  isStationGlbFaction,
  isMegaGlbFaction,
  isStationAssetReady,
  canLoadStationAssets,
  primeStationAsset,
  buildStationAsset,
  updateStationShaderTime,
} from './station-assets.js';
import { buildMegaStationComplex } from './station-mega.js';
import { assembleUnknowablesStation, UNKNOWABLES_STATION_PATH } from './stations/unknowables.js'; // wave 94: dedicated Unknowables origin dock
import { detailBuilder } from './station-detail.js'; // waves 43-45: merged-geometry detail kit
import { freeholdStation } from './stations/freehold.js'; // wave 45: one detail sculpt module per faction
import { veridianStation } from './stations/veridian.js';
import { ferrousStation } from './stations/ferrous.js';
import { redledgerStation } from './stations/redledger.js';
import { gildedStation } from './stations/gilded.js';
import { congregationStation } from './stations/congregation.js';
import { assemblyStation } from './stations/assembly.js';
import { lamplighterStation } from './stations/lamplighter.js';
import { independentStation } from './stations/independent.js'; // wave 46: the placeholder loses its live sites
import { hollowStation } from './stations/hollow.js';
import { isBeautiful, ORGANIC, organicMaterials, makePetalGeometry, makeStarfishArmGeometry, makeWebGeometry, makeOrganicVeinTexture, makeOrganicGlowTexture, tagSway, tagBreath, tagPulse, collectOrganic, animateOrganic } from './organic.js'; // wave 27: Beautiful Ones grown station
import { renderShipyardDesk, handleShipyardDigit, setShipyardPane, cancelYardPending, cancelGraftPending, cancelTrainPending, cancelSellPending, cancelClaimPending, cancelRenamePending, claimedDockNotice, resetShipyardSale, SHIPYARD_PANE_HANGAR, SHIPYARD_PANE_BUY } from './shipyard-desk.js';
import {
  DRYDOCK_TABS,
  renderOutfittingDesk,
  ensureDrydockState,
  resetDrydockState,
  discardDrydockDraft,
  isDrydockHoldActive,
  releaseDrydockHold,
  handleLockerDigit,
  drydockFitSlot,
  drydockClearSlot,
  drydockConfirmRefit,
  drydockSellModule,
  drydockApplyPreset,
  drydockSavePreset,
  drydockRestockAll,
  drydockPullModule,
  peekDrydockState,
} from './outfitting-desk.js';
import { flushDisconnectedPreviews } from './yard-preview.js';
import { syncPlayerHardware } from './ship.js';
import { decodeKeyCode } from './key-code.js';
import {
  LAWFUL_FEAR_SELL_MULT,
  LAWFUL_FEAR_REPAIR_MULT,
  isLawfulHighFear,
  lawfulFearSellMult,
  lawfulFearRepairMult,
} from '../game/piracy-balance.js';
import {
  WAR_RANK_PAY_MULT,
  WAR_KILL_STANDING_DELTA,
  warPayBase,
  warRankPayMult,
  warEmployerStanding,
  isWarRecordAlreadyAccepted,
} from '../game/war-balance.js';
import { BASIC_REFIT_MIN_REP, HOSTILE_REFIT_SURCHARGE } from '../game/modules.js';
import {
  LONG_RUN_MIN_HOPS,
  chartedSystem,
  nearRunDests,
  hubRunDests,
  pickWeightedLongRunDest,
  postingHops,
  postingHopsOk,
  hopPayMult,
  hopSpanMult,
  hopsLabel,
} from '../game/job-distance.js';
import { destJumpRefused } from '../game/jump.js';
import { plotRoute, isNavStandingBlocked, findRoutePath, recalcOnLoad } from '../game/nav.js';
import { formatStationSystem, resolveJobObjective } from '../game/job-tracker.js';
import { writeMountedGear, applyAbominationStanding, restockChaff, applyFlightEnvelope } from '../game/hangar.js';
import { resolveMountedFit, effectiveTargetRange } from '../game/ship-fit.js';
import {
  grantSwornGift,
  giftNoticeFor,
  isSwornGiftVisible,
  grantMarketSeed,
  seedNoticeFor,
  isMarketSeedVisible,
  SEED_MARKET_UU,
  SEED_ARM_LINE,
} from '../game/bio-seed.js';
import {
  LAUNCHER_IDS,
  TURRET_IDS,
  canSeat,
  maxTurretCount,
  turretCountFor,
  isLauncherId,
  isTurretId,
  healMissileAmmo,
  launcherAmmoMax,
} from '../game/weapon-fit.js';
import { trafficLots, applySurvivorSale } from '../game/trafficking.js';
import { PRISONER_HANDOVER, prisonerHandoverRates, prisonerUnits, applyPrisonerHandover } from '../game/prisoners.js'; // issue #273: the employer dock takes hunt prisoners
import {
  planLaunch,
  launchBlockedLine,
  applyBerthFlight,
  applyBerthInput,
} from '../game/launch-clearance.js';
import { requestLaneClearance } from './npc.js';
import { SUSPEND_AFTER_MS } from './controls.js';
import { COURIER_SHADOW, DOSSIER_CONFLICT } from '../game/state.js';
import { codeOf, shortLabel } from './bindings.js';
import { guideOwnsScreen, settingsOwnsScreen } from './overlay-policy.js';
import { nonMarketHoldSummaryParts } from '../game/cargo-manifest.js';
import { renderHoldManifestBody, holdKeyShortLabel } from './hold-manifest.js';
import {
  certifyShadowSystem,
  freshShadowState,
  sanitizeShadowState,
  shadowEarnedPay,
  closeShadowDossier,
  shadowDossierTerms,
  shadowDossierBlocked,
  deepSuspicionGainFor,
  deepSuspicionRateLine,
  deepSuspicionCaveat,
  deepSuspicionExplanation,
  isShadowJob,
  pointInCorridor,
  SHADOW_COPY,
  shadowCourierName,
  shadowDetectable,
  shadowFrameSeconds,
  shadowHullExtent,
  shadowPlanetsClear,
  shadowRecordId,
  shadowRendezvousSide,
  shadowRoute,
  shadowSightClear,
  stepShadow,
  // Issue #240: the one dossier-conflict scenario.
  conflictNames,
  dossierReference,
  evidenceRef,
  freshConflictState,
  isConflictPairing,
  newEvidenceId,
  setShadowConflict,
  shadowBetrayalReceipt,
  shadowConflictJobValid,
  conflictBuyerPay,
  shadowConflictTerms,
  shadowConflictTermLines,
  shadowTermLines,
  shadowDeclineReceipt,
  shadowHonourReceipt,
  voidShadowConflict,
} from '../game/courier-shadow.js';
import {
  createShadowCourier,
  findShadowCourier,
  releaseShadowCourier,
  shadowBankReady,
  requestWarReplenish, // issue #367: the war slot refill asks world.js for one bounded replenish pick
  requestRecoveryReplenish, // issue #370: the recovery board asks world.js for one bounded lane-wreck replenish when dry
} from '../game/world.js';
import { requestAutosave, stripControlChars, NAME_MAX, JOB_HISTORY_MAX } from '../game/save.js';
import {
  DATA_CRYSTAL,
  DATA_CUBE,
  DATA_LABELS,
  DATA_SOURCES,
  DATA_ORIGIN_FACTIONS,
  ARCHIVE_OWN_UU,
  ARCHIVE_RIVAL_UU,
  LAUNDER_UU,
  isDataCommodity,
  isDataCargo,
  isDataSource,
  isDataOriginFaction,
  dataCommodityLabel,
  sanitizeDataCargoRow,
  copyDataCargoEntry,
  dataRowsMatch,
  standingRead,
  archiveFilePrice,
  addDataCargoRow,
  removeDataCargoUnits,
  launderDataLot,
} from '../game/data-trade.js';
import {
  RESTITUTION_UU,
  REMOTE_RESTITUTION_UU,
  offendedFaction,
  restitutionOffered,
  restitutionShort,
  applyRestitution,
  remoteRestitutionFactions,
  remoteRestitutionOffered,
  remoteRestitutionShort,
  applyRemoteRestitution,
} from '../game/restitution.js';
import { POLICE_LEAVE_LINE, POLICE_LEAVE_RADIUS } from '../game/police-leave.js';
import { noteSessionEvent } from '../game/agent-schema.js';
import {
  exploreLandmarkOk,
  exploreSiteCount,
  isExploreSlotValid,
  resolveExploreSite,
  exploreSurveyBasePay,
  exploreSiteHops,
} from '../game/survey-nav.js';
import { LANDMARK_RADIUS } from '../game/mystery.js';
import { COVERING_LINE, COVERING_STANDING_MIN } from '../game/police-cover.js';
import { JUMP_REFUSE_LINE, JUMP_REFUSE_STANDING, JUMP_REFUSE_SKIP } from '../game/jump.js';
import {
  CHAIN_ORIGIN,
  chainEmployerKeys,
  parseChainId,
  chainDestSystem,
  chainEmployerFaction,
  chainGrantSpec,
  chainStandingGate,
  chainCardCopy,
  makeChainJob,
  liveChainForEmployer,
} from '../game/jobs-chains.js';

/**
 * Station — identity driven by SYSTEMS[ctx.world.currentSystem].station
 * (doc §12, §18.2). Freehold Landing keeps the frontier rust/sodium look;
 * Veridian Spire is clean white/cyan corporate (§18.2) with the same service
 * layout. On 'systemLoaded' the mesh is torn down and rebuilt with the new
 * palette/name/position and ctx.station is updated in place.
 *
 * Owns: ctx.flags.docked, ctx.station = { position, name, inZone } (HUD reads
 * it for the dock prompt), ctx.world.jobs (created here), ctx.world.scanner.
 * Mutates on purchase only: ctx.world.credits, ctx.cargo, ctx.cargoCapacity,
 * mounted hangar gear (then world scanner / miningLaser / concealedMounts /
 * launcher / missileAmmo / turret),
 * ctx.bio (feed/tend — agreed with bio.js), ctx.player (repair), ctx.world
 * reputation on job completion and on survivor return (wave 60). Emits
 * 'docked' / 'undocked' (+ 'commLine' for job completions in space;
 * 'survivorRescued' + 'commLine' when people come home). Emits 'survivorSold'
 * via trafficking applySurvivorSale. Never emits for
 * the dock prompt — hud.js reads ctx.station.inZone itself.
 *
 * Restricted components (§12/§16): Freehold Landing refuses unless fear ≥
 * ECON.fear.tributeOpensAt or rep.freehold < -25. A system whose def flies
 * `tradesRestricted: true` (Veridian Spire, Redmarch) ALWAYS trades them —
 * patent stock is their commodity (§16), flavor noted.
 *
 * Jobs: ctx.world.jobs is created once here (ace bounty, patrol, haul), then
 * the board syncs pirate bounties on render — up to PIRATE_BOUNTY_CAP live,
 * priced pirates of the CURRENT system, posted only at their home station.
 * Every bounty claim needs a player-caused incident (Witness Rule §8.7).
 * Issue #124: the fence's marker (restricted-locker favor) is banked by a
 * bounty claim OR by a player-caused surrender that paid (tickFenceMarker).
 *
 * Haul job (§10.1): cross-system. Accept at either station, buy 5 Provisions,
 * deliver at the OTHER system's station for 140% of the stamped origin buy
 * cost. Origin system/price are JSON-plain fields on the job entry.
 *
 * UI (§12.1: no more than two menu levels): full-screen dim + panel, world
 * keeps ticking behind. Keyboard: 1-9 service select, digit hotkeys inside
 * services, Esc/B launch (Esc backs out of a service first). Mouse: panel has
 * pointer-events auto. update() performs zero allocations.
 *
 * Faction epics (wave 6): the 'epics' service ("Standing") surfaces EPICS
 * progress for this station's faction, and epicEffects(ctx, faction)
 * multiplies trade prices, refit totals, restricted-component sales, and job
 * payouts at transaction time (all read live; nothing cached per frame).
 *
 * Wave 26: generated-system depth, part 4. (1) Generated-system dockmasters
 * hold a favor economy: every finished contract banks +1 favor once the
 * post-bump trust reads >= GENERATED_KNOWN_TRUST (AUTHORED_SYSTEMS-guarded
 * by id, so the authored six stay byte-identical), and their people card
 * gains the keeper-pattern 'Call in a favor' button — a spent marker comps
 * the yard session-scoped and speaks the faction's FACTION_COMP line, shown
 * verbatim as the repair screen's note (ui.compNote, reset in undock()).
 * (2) Ferry/haul quotes become agreements: acceptJob stamps job.payQuoted
 * (JSON-plain, computed with the DESTINATION system's jobPayFor) and the
 * payout reads the snapshot with a jobPay fallback for old saves, so a
 * mid-contract standing shift never moves an agreed price. Bounty, patrol,
 * salvage, and recovery payouts are untouched.
 *
 * Wave 27: Beautiful Ones bloom station. When isBeautiful(def.faction) the
 * mesh is built by buildBeautifulStation — a flower–starfish hybrid sculpted
 * from organic.js primitives. update() drives the tagged breath/sway parts
 * via animateOrganic (zero-allocation; frozen under reducedMotion) and the
 * per-build tagPulse materials. Cached shared organic materials/textures
 * (including the module-cached bloom vein texture) are never disposed or
 * pulse-tagged (teardownMesh skips userData.shared); per-build materials
 * dispose exactly as before. Every other faction's station path is
 * byte-identical.
 *
 * Wave 33 (bloom station v2, toward BeautifulOnes_Station_Example.png): the
 * opaque green flesh becomes GLASS. The body bell and five starfish arms
 * share a translucent lagoon-teal MeshPhysicalMaterial (transparent, no
 * depth write, clearcoat sheen) with teal/amber veins glowing from WITHIN
 * the emissiveMap — so each arm reads as a veined petal of sea-glass with a
 * warm golden 'beautiful-hearth' chamber lit inside it. A circular landing
 * pad ('beautiful-pad') is embedded on the dorsal mid-bulge of every arm —
 * dark disc, twin gilt rings, mint rim lamps on the pulsing lightMat, amber
 * center — and a glowing teal 'beautiful-node' orb sits at every arm root.
 * The orchid crown gains a third whorl: five steep, nearly-closed bud
 * petals inside the outer/inner sevens (19 petals total) so the ringGroup
 * reads as a tall layered bud. Kept from v1: the breathing membrane webs,
 * chandelier clusters, throat pearl beacon + glow, mint halo, spore motes,
 * the dual-axis Lissajous arm sway, every tag convention, and the exact
 * return record update() consumes.
 *
 * Wave 38 (FactionVisualUpdatePlan Phase 3): buildStationMesh dispatches on
 * def.faction for the eight factions with reference art; the placeholder
 * stays the fallback for independent/hollow/unknown, and beautiful keeps its
 * own grown path. Every branch returns the placeholder's exact record shape
 * and disposes through teardownMesh unchanged.
 *
 * Wave 45 (Phase 6, decision D5): those eight sculpts are now merged
 * vertex-coloured detail modules under ./stations/, dispatched through
 * DETAIL_STATIONS. buildDetailStation owns every invariant they share; a
 * sculpt module knows only the station-detail.js toolkit and its faction's
 * FACTION_STYLE record.
 */

const RING_SPIN = 0.018; // rad/s — slow, massive inertia for 8x megastructure core rings
const STATION_VISUAL_SCALE = 8; // 8x core (512 u) inside 1,280 u (~4.66 km) X4 orbital complex
export const DOCK_KEY_SERVICES = Object.freeze(['market', 'jobs', 'bar', 'feed', 'repair', 'outfitting', 'people', 'launch', 'epics', 'shipyard']);

const RESTRICTED_REP_GATE = -25; // a burned Compact name opens the locker

const FEED_COST = 60;
const TEND_COST = 25;
const ROUND_COST = 5;
// Itemized yard pricing (§12 repair bays) is tuning, so REPAIR_RATES and the
// issue #208 hull-class multipliers live with the rest of the tuning data in
// state.js. The desk only composes them.
const CARGO_UPGRADE_COST = 600;
const CARGO_UPGRADE_STEP = HOLD_RACK_STEP;
const CARGO_UPGRADE_MAX = HOLD_RACK_MAX;
const SCANNER_COST = 400;
const SCANNER2_COST = 900;

const HAUL_UNITS = 5;
const HAUL_MARGIN = 1.4;
// FERRY_UNITS is owned by consignment.js: the fronted quantity, the hold
// reservation and the settlement demand must never drift apart (§12.x).
const FERRY_REWARD = 350;
const RECOVERY_REWARD = 300;
const FIXER_CUT_TRUST = 30; // fixer trust that earns the restricted-sale markup
const FIXER_MARKUP = 1.10; // × on restrictedComponents sales the fixer brokers
const FIXER_TRUST_PER_SALE = 2;
const DOCKMASTER_TRUST_PER_JOB = 5;
// Wave 11: keeper trust that comps a pilot at a deep-rim dock — the hermit
// scarcity markup is waived and the keeper card shows the comp note.
// Wave 18: the constant lives in contacts.js (KEEPER_COMP_TRUST) — the
// recognition/vouch/ledger/chart-mark tiers already key on it there.
const DEFAULT_ACE_NAME = 'Carver Illyx';
const DEFAULT_ACE_BOUNTY = 2500;
const PIRATE_BOUNTY_CAP = 2; // max pirate bounty cards per system's board
const PIRATE_BOUNTY_FALLBACK = 400; // UU, until world.js prices every pirate
const MINING_SLOTS_PER_SYSTEM = 2;
const TRADE_SLOTS_PER_SYSTEM = 2;
const HUNT_SLOTS_PER_SYSTEM = 2;
const PASSENGER_SLOTS_PER_SYSTEM = 2;
const PASSENGER_TERMS_HEAD = 'No buy-in; uses no cargo hold. Full hold OK. 2 party slots per origin. Each party earns its own fare, even on one trip.';
const PASSENGER_TERMS = `${PASSENGER_TERMS_HEAD} Dock within 10 min of acceptance; fare locks then. Expiry pays nothing.`;
const EXPLORE_SLOTS_PER_SYSTEM = 2;
const ESPIONAGE_SLOTS_PER_SYSTEM = 2;
const WAR_SLOTS_PER_SYSTEM = 2;
const MINING_REP = 2;
// Issue #377 / #475: explorer survey balance. Surveys no longer borrow the
// RECOVERY_REWARD * HAUL_MARGIN (420 UU) pod-haul quote, the 600 s
// MINING_DEADLINE, or the +2 MINING_REP standing grant; they use dedicated
// explorer-tuned constants (180 UU Band 0 base in state.js scaled via
// BANDS[band].explorePayMult, 240 s in-system deadline, +1 standing).
const EXPLORE_DEADLINE = 240;
const EXPLORE_REP = 1;
// Issue #481: salvager recovery contracts award modest dock-flag standing
// (+1, matching Explore #377) on settlement so a pure Salvager advances out
// of Stranger across a career.
export const RECOVERY_REP = 1;
const SPY_EXPOSE_DELTA = -2;
const WAR_TARGET_DELTA = -2;
// Cite world.js WRECK_TTL (line 811). Do not import world.js.
const MINING_DEADLINE = 600;
// Issue #359: a standard hunt's window must survive one documented patrol
// cycle from the posting station — undock, work the sighting lane out to the
// quarry's authored far end, back — with the lock search and the kill inside
// it. Measured in the natural playtest (#359: accepted t=7592, lapsed t=8192),
// one undock -> patrol -> redock cycle consumed the entire old 600 s window
// before the quarry ever crossed the ~600 u lock envelope, so the affordable
// tier could never pay. The hunt window doubles to 1200 s: a find on the
// SECOND patrol pass still finishes inside the deadline. Flight is a small
// share of that (worst authored station–gate round trip, fx_liron 4093 u each
// way at the starter light hull's 240 u/s cruise, is ~34 s); the window is
// dominated by the measured operational cycle. Same persisted `deadline`
// field, same lapse path — no new fields, no copy or event changes.
const HUNT_DEADLINE = 1200;
let miningSeq = 0;
let tradeSeq = 0;
let huntSeq = 0;
let passengerSeq = 0;
let exploreSeq = 0;
let spySeq = 0;
let warSeq = 0;
const HUNT_RECORD_ID = /^rec-(0|[1-9][0-9]*)$/;
const HUNT_FALLBACK_NAME = 'the marked reaver';
// Issue #272: a quarry posting at or above this bounty is a hardened reaver —
// the card says so, and the pay premium makes preparation worth it.
const HUNT_HARD_BOUNTY_AT = 700;
// Issue #272: the empty-board line. The world refills the supply (world.js
// reaver replenish), so the copy promises drift, not a dead board.
const HUNT_BOARD_EMPTY_LINE = 'HUNTS — Every local reaver is dead or gone. New names drift onto the lanes over time; this board refills as they arrive. Take other work in the meantime.';
// Issue #285: the lawful-kill line and the tier base copy are shared by
// makeHuntJob (persisted job.detail) and renderJobs (live card), so the
// persisted field and the rendered card can never drift apart again.
const HUNT_LAWFUL_LINE = 'A finished hunt pays the full bounty; the kill is lawful work.';
const huntTierBase = (name, stationName, tier) => (tier === 'hard'
  ? `${name} is a hardened reaver — one of the names the lanes whisper. The dock at ${stationName} pays a premium on a witnessed kill; bring a worked hull.`
  : `${name} haunts the lanes of this system. The dock at ${stationName} pays on a witnessed kill.`);
const WAR_FALLBACK_NAME = 'the marked patrol';
const PAY_QUOTED_MAX = 20000;
const TRADE_SEED = ['provisions', 'provisions', 'refinedMetals', 'rawOre'];
const MINING_ORE_KEYS = [];
for (const oreKey of Object.keys(ORE_TYPES)) {
  if (ORE_TYPES[oreKey].hardness <= 1 && Object.hasOwn(COMMODITIES, oreKey)) MINING_ORE_KEYS.push(oreKey);
}

const _pulse = new THREE.Color();

// ------------------------------------------------------------- palette ----

/**
 * Per-FACTION material schemes (wave 37). Pre-wave-37 only Freehold and
 * Veridian had authored schemes and everything else fell back to a neutral
 * gray tinted by def.station.palette. Now every scheme derives from the
 * faction's FACTION_STYLE record (faction-style.js — colors sampled from the
 * Docs/FactionExamples reference art): hull/hullDark structure, style.glow
 * running lights, style.beacon, and style.patch for the habitat-module
 * patchwork (freehold's donated red/cream/blue panels, lamplighter's
 * yellow/cobalt…). def.station.palette is no longer consulted here.
 */
function _dim(hex, f) {
  const r = Math.round(((hex >> 16) & 255) * f);
  const g = Math.round(((hex >> 8) & 255) * f);
  const b = Math.round((hex & 255) * f);
  return (r << 16) | (g << 8) | b;
}
function _rgba(hex, a) {
  return `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;
}

function schemeFor(def) {
  const st = styleFor(def.faction);
  return {
    hull: st.hull, hullEmissive: _dim(st.hull, 0.15), hullMetalness: st.metalness, hullRoughness: st.roughness,
    dark: st.hullDark, darkEmissive: _dim(st.hullDark, 0.2), darkMetalness: Math.min(st.metalness + 0.05, 1), darkRoughness: Math.min(st.roughness + 0.1, 1),
    light: st.glow, beacon: st.beacon, accent: st.accent,
    patch: st.patch,
    glowInner: _rgba(st.glow, 0.8), glowOuter: _rgba(st.glow, 0),
    beaconGlowInner: _rgba(st.beacon, 0.95), beaconGlowOuter: _rgba(st.glow, 0),
  };
}

// ---------------------------------------------------------------- mesh ----

/** Additive radial-gradient sprite texture (glow halos, beacon). */
function makeGlowTexture(inner, outer) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const half = size / 2;
  const grad = g.createRadialGradient(half, half, 0, half, half, half);
  // Smooth Gaussian-like falloff reaching zero before the quad edge eliminates
  // the circular Mach-band cutoff disc produced by a 2-stop linear gradient.
  const m = typeof inner === 'string' && inner.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
  if (m) {
    const r = Number(m[1]), gr = Number(m[2]), b = Number(m[3]);
    const a = m[4] !== undefined ? Number(m[4]) : 1;
    const stop = (t, f) => grad.addColorStop(t, `rgba(${r},${gr},${b},${(a * f).toFixed(4)})`);
    stop(0.0, 1.0);
    stop(0.16, 0.58);
    stop(0.36, 0.24);
    stop(0.58, 0.07);
    stop(0.78, 0.015);
    stop(0.94, 0.0);
    stop(1.0, 0.0);
  } else {
    grad.addColorStop(0, inner);
    grad.addColorStop(0.94, outer);
    grad.addColorStop(1, outer);
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildUnknowablesStation(ctx, systemId, def) {
  const scheme = schemeFor(def);
  const kit = assembleUnknowablesStation(def, scheme);
  return stationRecord(ctx, {
    scheme,
    group: kit.group,
    lightMat: kit.lightMat,
    beaconMat: kit.beaconMat,
  }, kit.ringGroup, DETAIL_BEACON_Y);
}

function buildGlbStation(ctx, systemId, def) {
  let rec;
  withoutGlobalRandom(() => {
    const scheme = schemeFor(def);
    const built = buildStationAsset(def.faction, systemId);
    built.group.position.fromArray(def.station.position);
    const beaconMat = new THREE.MeshBasicMaterial({ color: scheme.beacon });
    rec = stationRecord(ctx, {
      scheme,
      group: built.group,
      lightMat: built.lightMat,
      beaconMat,
    }, built.ringGroup, built.beaconPos ?? built.beaconY ?? DETAIL_BEACON_Y);
    // Keep GLB station silhouettes razor-crisp in close-ups while preserving
    // the soft distant atmospheric glow and blinking navigation beacon.
    for (const child of rec.group.children) {
      if (child.isSprite) {
        if (child.position.lengthSq() > 1) child.scale.setScalar(18);
        else child.scale.setScalar(110);
      } else if (child.isMesh && child.material === beaconMat) {
        child.scale.setScalar(0.75);
      }
    }
    // Per-part emissive hues live in COLOR_0 on GLB stations; pulse white scalar
    // so multi-color windows/bays/greenhouses breathe without tint squaring.
    rec.lightColor = new THREE.Color(0xffffff);
    rec.isGlbStation = true;
    rec.collider = built.collider || null;
    rec.updateLod = built.updateLod;
    rec.releaseAsset = built.release;
    // The Beautiful Ones sanctuary is a living xenobiology organism: give its
    // inner lotus crown a gentle organic sway + breath (honouring reducedMotion).
    if (isBeautiful(def.faction)) {
      rec.group.userData.organic = true;
      if (built.ringGroup) {
        tagSway(built.ringGroup, { axis: 'z', amp: 0.045, hz: 0.08, phase: 0.4 });
        tagBreath(built.ringGroup, { depth: 0.018, hz: 0.11, phase: 0.7 });
      }
      rec.organicParts = collectOrganic(rec.group);
    }
  });
  return rec;
}

/**
 * Approach runway guide lights extending along the +X / -X docking corridors
 * outside the 3x station perimeter. Mounted as a sibling Points object on
 * ctx.scene (so station group mesh bounds stay exact) and disposed in teardownMesh.
 */
function buildApproachFunnel(ctx, def, scheme) {
  let funnel = null;
  withoutGlobalRandom(() => {
    const pos = def?.station?.position;
    if (!Array.isArray(pos) || pos.length < 3) return;
    const pairsPerSide = 6;
    const total = pairsPerSide * 4; // 2 rails × 2 sides (+X and -X)
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const cNear = new THREE.Color(scheme?.beacon ?? 0xffdca0);
    const cFar = new THREE.Color(scheme?.accent ?? 0x6ff2e0);
    const tmp = new THREE.Color();
    let idx = 0;
    const startX = PHY.STATION_CYL_RADIUS + 26; // just outside 128 u hull
    const stepX = 34;
    for (const side of [1, -1]) {
      for (let i = 0; i < pairsPerSide; i++) {
        const t = i / (pairsPerSide - 1);
        const dist = startX + i * stepX;
        const spread = 12 + t * 24;
        tmp.copy(cNear).lerp(cFar, t);
        for (const rail of [-1, 1]) {
          const i3 = idx * 3;
          positions[i3] = pos[0] + side * dist;
          positions[i3 + 1] = pos[1] + (rail * 4);
          positions[i3 + 2] = pos[2] + rail * spread;
          colors[i3] = tmp.r;
          colors[i3 + 1] = tmp.g;
          colors[i3 + 2] = tmp.b;
          idx++;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 4.5,
      map: makeGlowTexture(scheme?.beaconGlowInner ?? 'rgba(255,235,190,1)', scheme?.beaconGlowOuter ?? 'rgba(255,190,110,0)'),
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    funnel = new THREE.Points(geo, mat);
    funnel.name = 'station-approach-funnel';
    ctx.scene.add(funnel);
  });
  return funnel;
}

function buildStationMesh(ctx, systemId, def) {
  let rec;
  if (isStationGlbFaction(def.faction) && isStationAssetReady(def.faction)) {
    rec = buildGlbStation(ctx, systemId, def);
  } else if (isBeautiful(def.faction)) {
    rec = buildBeautifulStation(ctx, systemId, def); // wave 27
  } else if (isUnknowable(def.faction)) {
    rec = buildUnknowablesStation(ctx, systemId, def); // wave 94: dedicated, not DETAIL_STATIONS
  } else {
    const spec = Object.hasOwn(DETAIL_STATIONS, def.faction) ? DETAIL_STATIONS[def.faction] : null; // wave 45: per-faction detail sculpts
    rec = spec ? buildDetailStation(ctx, systemId, def, spec) : buildPlaceholderStation(ctx, systemId, def);
  }
  if (rec?.group) {
    rec.group.scale.setScalar(STATION_VISUAL_SCALE);
  }
  if (rec?.collider) {
    rec.collider.scale = STATION_VISUAL_SCALE;
  }
  rec.megaComplex = buildMegaStationComplex(ctx, systemId, def, schemeFor(def), {
    liveFxOnly: !!(rec?.isGlbStation && isMegaGlbFaction(def.faction)),
  });
  return rec;
}

function buildPlaceholderStation(ctx, systemId, def) {
  const scheme = schemeFor(def);
  const group = new THREE.Group();
  group.position.fromArray(def.station.position);

  const rustMat = new THREE.MeshStandardMaterial({
    color: scheme.hull, metalness: scheme.hullMetalness,
    roughness: scheme.hullRoughness, emissive: scheme.hullEmissive,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: scheme.dark, metalness: scheme.darkMetalness,
    roughness: scheme.darkRoughness, emissive: scheme.darkEmissive,
  });
  const lightMat = new THREE.MeshBasicMaterial({ color: scheme.light }); // running lights
  const beaconMat = new THREE.MeshBasicMaterial({ color: scheme.beacon });
  // Wave 37 patchwork: one per-build material per patch color; habitat
  // modules and drum bands cycle them (freehold's mismatched donated panels
  // are the archetype). Disposed with the mesh like rustMat/darkMat.
  const patchMats = scheme.patch.map((hex) => new THREE.MeshStandardMaterial({
    color: hex, metalness: scheme.hullMetalness,
    roughness: scheme.hullRoughness, emissive: _dim(hex, 0.12),
  }));
  const accentMat = new THREE.MeshBasicMaterial({ color: scheme.accent });

  // Central spindle.
  const spindle = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 84, 12), rustMat);
  group.add(spindle);
  const dockingArm = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.2, 22), darkMat);
  dockingArm.position.set(0, -6, 14);
  group.add(dockingArm);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), beaconMat);
  beacon.position.set(0, 45, 0);
  group.add(beacon);

  // Rotating habitat ring (spins about the spindle axis). Habitat modules
  // cycle the faction patch palette; an accent collar ring carries the
  // faction identity color.
  const ringGroup = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(30, 2.6, 10, 56), rustMat);
  ring.rotation.x = Math.PI / 2;
  ringGroup.add(ring);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(30, 0.5, 6, 56), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.4;
  ringGroup.add(collar);
  const habGeo = new THREE.BoxGeometry(9, 5, 5.5);
  const lightGeo = new THREE.SphereGeometry(0.85, 8, 6);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const hab = new THREE.Mesh(habGeo, patchMats[i % patchMats.length]);
    hab.position.set(Math.cos(a) * 30, 0, Math.sin(a) * 30);
    hab.rotation.y = -a;
    ringGroup.add(hab);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const lamp = new THREE.Mesh(lightGeo, lightMat);
    lamp.position.set(Math.cos(a) * 30, 2.8, Math.sin(a) * 30);
    ringGroup.add(lamp);
  }
  group.add(ringGroup);

  // Habitat drums on the spindle with window bands alternating faction glow
  // and accent.
  const drumGeo = new THREE.CylinderGeometry(6, 6, 13, 14);
  const bandGeo = new THREE.TorusGeometry(6.05, 0.18, 6, 28);
  for (const y of [-19, 15]) {
    const drum = new THREE.Mesh(drumGeo, rustMat);
    drum.position.y = y;
    group.add(drum);
    const band = new THREE.Mesh(bandGeo, y < 0 ? lightMat : accentMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    group.add(band);
  }

  // Approach beacon glow + halo (additive sprites, pulsed in update).
  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(scheme.glowInner, scheme.glowOuter),
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.35,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(150);
  group.add(glow);
  const beaconGlowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(scheme.beaconGlowInner, scheme.beaconGlowOuter),
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8,
  });
  const beaconGlow = new THREE.Sprite(beaconGlowMat);
  beaconGlow.scale.setScalar(30);
  beaconGlow.position.set(0, 45, 0);
  group.add(beaconGlow);

  ctx.scene.add(group);
  return {
    group, ringGroup, lightMat, beaconMat, glowMat, beaconGlowMat,
    lightColor: new THREE.Color(scheme.light),
  };
}

// ----------------------------------------------------- faction sculpts ----
// Wave 38 gave the eight factions with reference art their own station
// builders; wave 45 replaced all eight with merged vertex-coloured DETAIL
// sculpts (FactionVisualUpdatePlan Phase 6, decision D5). Each faction's
// sculpt is ONE module under ./stations/ exporting
// `{ ringY, build(b, ringB, st) }`, and buildDetailStation below owns
// everything they share, so the invariants live in one place:
//   - group name '<faction>-station', positioned at def.station.position
//   - exactly ONE direct Group child: the spinning ringGroup at spec.ringY
//   - six merged chunks — hull/glow/glaze on the group, ringHull/ringGlow/
//     ringGlaze in the ring — wearing 3 materials between them
//   - no PointLight and no shared assets: teardownMesh disposes everything
//   - the stationRecord beacon at DETAIL_BEACON_Y, inside the U.DOCK_RANGE
//     envelope (|x|,|z| <= 32, y in [-26, 33])
// The placeholder stays the fallback for independent/hollow/unknown.

/** Mount the group, add the beacon + halo, return the update() record. */
function stationRecord(ctx, kit, ringGroup, beaconAnchor) {
  const { group, scheme } = kit;
  const [bx, by, bz] = Array.isArray(beaconAnchor) ? beaconAnchor : [0, beaconAnchor, 0];
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), kit.beaconMat);
  beacon.position.set(bx, by, bz);
  group.add(beacon);
  const glowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(scheme.glowInner, scheme.glowOuter),
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.35,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(150);
  group.add(glow);
  const beaconGlowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(scheme.beaconGlowInner, scheme.beaconGlowOuter),
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.8,
  });
  const beaconGlow = new THREE.Sprite(beaconGlowMat);
  beaconGlow.scale.setScalar(30);
  beaconGlow.position.set(bx, by, bz);
  group.add(beaconGlow);
  ctx.scene.add(group);
  return {
    group, ringGroup,
    lightMat: kit.lightMat, beaconMat: kit.beaconMat, glowMat, beaconGlowMat,
    lightColor: new THREE.Color(scheme.light),
  };
}

/** Beacon height shared by every detail sculpt — the envelope's ceiling. */
const DETAIL_BEACON_Y = 31;

/**
 * Stable per-SYSTEM seed (FNV-1a over the system id), handed to every sculpt.
 *
 * Wave 46: independent flies 12 systems and hollow 3, all previously sharing
 * one placeholder. A sculpt authored for a whole faction would repeat itself 12
 * times, so `build` takes this seed and varies its DRESSING with it — which
 * optional spurs exist, crate layout, which drums are lit, plate shade mixes.
 * Same id always yields the same seed, so the wave-45 determinism pin (two
 * independent builds of one system are byte-identical) still holds; different
 * ids diverge. The eight reference-art factions ignore the argument: their
 * sculpts answer to concept art, not to variety.
 */
function seedForSystem(systemId) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < systemId.length; i++) {
    h ^= systemId.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Build one faction's station from its detail sculpt module.
 *
 * The sculpt emits primitives into six named channels through the
 * station-detail.js builders and never touches THREE: part colour rides in
 * vertex attributes, so ~2,300 primitives cost 8 geometries and 6 materials.
 * That budget is the point — the wave-39 ten-jump pin constrains scene-wide
 * RESOURCE count with ~1 unit of margin, so per-part materials could not
 * scale, while a small box costs 36 vertices and nothing else.
 *
 * Channel discipline: `hull`/`ringHull` are sun-lit through one
 * vertex-coloured MeshStandardMaterial. `glow`/`ringGlow` wear the pulsed
 * lightMat, whose colour MULTIPLIES their vertex colours, so those stay
 * near-neutral (every sRGB channel >= 0.6). `glaze`/`ringGlaze` wear a white,
 * never-animated material and carry the faction's saturated glass.
 */
function buildDetailStation(ctx, systemId, def, spec) {
  const scheme = schemeFor(def);
  const st = styleFor(def.faction);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true,
    metalness: st.metalness, roughness: st.roughness,
    emissive: _dim(st.hull, 0.10),
  });
  const lightMat = new THREE.MeshBasicMaterial({ color: scheme.light, vertexColors: true });
  const glazeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
  const beaconMat = new THREE.MeshBasicMaterial({ color: scheme.beacon });

  const group = new THREE.Group();
  group.name = `${def.faction}-station`;
  group.position.fromArray(def.station.position);

  const b = detailBuilder();
  const ringB = detailBuilder();
  spec.build(b, ringB, st, seedForSystem(systemId));

  // A missing channel would mount a Mesh with an undefined geometry and fail
  // deep inside the renderer; name the sculpt and the channel instead.
  const chunk = (parent, geos, ch, mat) => {
    const geo = geos[ch];
    if (!geo) throw new Error(`${def.faction} station sculpt emitted no '${ch}' chunk`);
    parent.add(new THREE.Mesh(geo, mat));
  };

  const ringGroup = new THREE.Group();
  ringGroup.position.y = spec.ringY;
  const ringGeos = ringB.build();
  chunk(ringGroup, ringGeos, 'ringHull', hullMat);
  chunk(ringGroup, ringGeos, 'ringGlow', lightMat);
  chunk(ringGroup, ringGeos, 'ringGlaze', glazeMat);
  group.add(ringGroup);

  const geos = b.build();
  chunk(group, geos, 'hull', hullMat);
  chunk(group, geos, 'glow', lightMat);
  chunk(group, geos, 'glaze', glazeMat);

  return stationRecord(ctx, { scheme, group, lightMat, beaconMat }, ringGroup, DETAIL_BEACON_Y);
}

// Wave 46: independent and hollow join the table, so the placeholder no longer
// has a live site — it stays the fallback for an unknown faction key only.
// unknowables is grown by buildUnknowablesStation (Wave 94; still not in this
// table — D3) and beautiful is grown by
// buildBeautifulStation, so this table carries 10 of the 12 faction keys. The
// other two dispatch tables cover different sets by design: npc.js DETAIL_SHIPS
// (wave 47) is the same 10 faction keys as this table — the 8 with ship
// reference art plus independent and hollow from the lore — while gate.js
// OVERLAY_FACTIONS is the 9 with gate dress (independent/hollow gates stay
// plain brass).
const DETAIL_STATIONS = {
  freehold: freeholdStation,
  veridian: veridianStation,
  ferrous: ferrousStation,
  redledger: redledgerStation,
  gilded: gildedStation,
  congregation: congregationStation,
  assembly: assemblyStation,
  lamplighter: lamplighterStation,
  independent: independentStation,
  hollow: hollowStation,
};

/**
 * Wave 27: 'The Bloom' — a Beautiful Ones station, grown not built. A
 * flower–starfish hybrid: an OPAQUE deep-flesh body (the ship.js living-
 * hull recipe — no translucency) with mint+crimson veins glowing from
 * emissiveMaps and breathing via pulsed emissiveIntensity, five starfish
 * arms in perpetual two-axis undulation (0.09/0.13 Hz incommensurate
 * sways — the tips trace a slow Lissajous sweep that never dwells), and
 * translucent membrane web-fans breathing in the gaps between arms (the
 * one delicate translucent note). The orchid-petal crown (the rotating
 * ringGroup) is rooted at the arm-ring center so the flower grows OUT of
 * the starfish disc; a small pearl beacon lantern blinks at the flower's
 * throat (update() drives beaconMat/beaconGlowMat as on every station);
 * mint chandelier clusters hang tight beneath the body; spore-lantern
 * motes drift on slow sway. Dock logic is position-only
 * (ctx.station.position) — no docking-arm silhouette is needed. Envelope
 * stays ~30u radius, −15…+18 vertical so arrival framing holds.
 *
 * Shared cached organic materials (flesh/membrane/gilt/veinGlow) are used
 * directly for sculpted parts and NEVER disposed or pulse-tagged
 * (teardownMesh skips userData.shared). The translucent skin/web/heart and
 * per-arm vein materials are PER-BUILD (pulse params live on
 * material.userData, so pulsing requires a per-assembly material); their
 * .map references the shared cached textures, which teardown skips while
 * disposing the materials themselves. Light/beacon/glow materials and the
 * organic glow textures are per-build too, disposing with the mesh exactly
 * as the stock station's do. update() spins ringGroup and pulses lightMat/
 * beaconMat/glowMat/beaconGlowMat unchanged; organicParts rides the same
 * record.
 */
// The Bloom's vein texture: mint family plus a CRIMSON accent every 6th
// vein (user-directed contrast). Count 16 (vs the toolkit default 42):
// the station's surfaces are huge and fill the screen, so the default
// density reads as a glowing lattice instead of branching veins on dark
// flesh. Module-cached and userData.shared-marked like the
// organicMaterials() caches — NEVER disposed (teardownMesh only disposes
// maps lacking the shared mark).
let _bloomVeinTex = null;
function bloomVeinTexture() {
  if (_bloomVeinTex) return _bloomVeinTex;
  // Wave 33: teal veins with a warm amber thread — the v2 lagoon/gold look.
  _bloomVeinTex = makeOrganicVeinTexture({ seed: 7331, colors: ['#5fe0c8', '#a8f0e0', '#e0a048'], count: 16 });
  _bloomVeinTex.userData.shared = true;
  return _bloomVeinTex;
}

function buildBeautifulStation(ctx, systemId, def) {  const mats = organicMaterials(); // cached shared set — never disposed, never pulse-tagged
  const group = new THREE.Group();
  group.name = 'beautiful-station';
  group.userData.organic = true;
  group.position.fromArray(def.station.position);

  const lightMat = new THREE.MeshBasicMaterial({ color: 0x7fe0a8 }); // chandeliers
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xfdf6ec }); // opal-white

  // --- per-build flesh materials (dispose with the mesh; the emissiveMap
  // is the module-cached bloom vein texture, which teardown skips via
  // userData.shared). Wave 33: the skin is SEA-GLASS — a translucent
  // lagoon-teal MeshPhysicalMaterial (transparent, depthWrite off so the
  // golden hearths glow through, clearcoat wet sheen so the fill light and
  // sun catch glossy highlights) with the vein network still glowing softly
  // UNDER it (emissive 0xffffff × vein texture). tagPulse rides
  // emissiveIntensity: the vein network slowly brightens and dims.
  // Wave 36: emissive is distance-independent while the lit fill is not, so
  // past ~150u only the lattice read (wave-33 review P3) — opacity rises
  // 0.58 → 0.72 and the vein pulse drops (base 0.6 → 0.42, amp 0.18 → 0.10)
  // to rebalance skin vs lattice, and roughness 0.3 → 0.55 broadens the
  // diffuse lobe so the sun's directional term shows on the fill.
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: ORGANIC.lagoon, // glassy deep-teal epidermis — translucent
    transparent: true, opacity: 0.72, depthWrite: false, // hearths show through
    roughness: 0.55, metalness: 0,
    clearcoat: 0.6, clearcoatRoughness: 0.3, // wet-glass sheen
    emissive: 0xffffff, emissiveMap: bloomVeinTexture(), emissiveIntensity: 0.42,
  });
  tagPulse(skinMat, { base: 0.42, amp: 0.10, hz: 0.07 }); // veins breathe
  const webMat = new THREE.MeshStandardMaterial({
    color: 0x1f4a46, // deep teal membrane — translucent, the delicate contrast
    transparent: true, opacity: 0.5,
    roughness: 0.5, metalness: 0,
    emissive: 0xffffff, emissiveMap: bloomVeinTexture(), emissiveIntensity: 0.5,
    side: THREE.DoubleSide, depthWrite: false,
  });
  tagPulse(webMat, { base: 0.5, amp: 0.15, hz: 0.075, phase: 2.1 }); // offset from skin — never syncs

  // --- wave 33 golden interior: ONE per-build warm-amber basic material
  // carries every lit chamber (the five arm hearths and the five pad
  // centers). MeshBasicMaterial has no emissiveIntensity, so tagPulse rides
  // opacity — the golden chambers softly breathe (intended).
  const hearthMat = new THREE.MeshBasicMaterial({
    color: ORGANIC.amber, // warm gold — reads as a lit room through the glass
    transparent: true, opacity: 0.92,
  });
  tagPulse(hearthMat, { base: 0.88, amp: 0.1, hz: 0.11 });
  // Pad deck plate: dark gunmetal-teal so the gilt rings and amber center pop.
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x14262b, metalness: 0.6, roughness: 0.45,
  });

  // --- core body: a squashed glass sphere, breathing as one. The squash
  // lives on the mesh; tagBreath sits on a holder group because breath
  // drives scale.setScalar (uniform) around its base. The bell shares
  // skinMat — the same translucent lagoon sea-glass as the arms, with the
  // crown heart glowing through it.
  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 4;
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), skinMat);
  body.scale.set(2.2, 1.5, 2.2); // quarter of the original pod (user: 50% smaller again)
  bodyGroup.add(body);
  tagBreath(bodyGroup, { depth: 0.02, hz: 0.18 });
  group.add(bodyGroup);

  // --- bioluminescent fill: a soft teal point light at the body center so
  // the translucent flesh READS as volume (the ship carries underLight for
  // the same reason). Without it, far from the sun, only the emissive veins
  // show and the body collapses to a glowing lattice. Wave 36: 300 → 60 —
  // at 300/decay-2 it delivered ~1.2-13x the flat decay-0 sun's irradiance
  // (2.5) at skin distances (3-10u), swamping all sunward/anti-sun shading;
  // 60 puts it at parity (~2.4 at 5u) so the sun now shapes the bell and
  // arms (wave-33 review P3).
  const fleshLight = new THREE.PointLight(0x7fe0d0, 60, 140, 2);
  fleshLight.position.set(0, 6, 0);
  group.add(fleshLight);

  // --- five starfish arms: one shared tapered/drooping geometry. The veins
  // live in skinMat's emissiveMap (no overlay cage); the translucent skin
  // now reveals each arm's golden hearth chamber. Nested flex group = the
  // second sway axis (incommensurate frequencies never dwell). Every arm
  // carries its hearth, its dorsal landing pad, and its root node orb
  // INSIDE the holder/flex chain so they ride the sway.
  const armGeo = makeStarfishArmGeometry({ length: 20, rootRadius: 3.4, tipRadius: 0.4, droop: 6.5 });
  // Arm spine (see makeStarfishArmGeometry): at parameter t the center is
  // (2.4·sin πt, −6.5·t², 20·t), radius (3.4−3t)(1+0.15·sin πt) — the
  // hearth/pad/node placements below are read straight off that curve.
  const bulbGeo = new THREE.SphereGeometry(1, 10, 8);
  const hearthGeo = new THREE.SphereGeometry(1, 12, 10);
  const nodeGeo = new THREE.SphereGeometry(1.2, 14, 10);
  const padDiscGeo = new THREE.CylinderGeometry(3, 3.2, 0.35, 24);
  const padRingGeo = new THREE.TorusGeometry(2.15, 0.1, 8, 28);
  const padRingGeo2 = new THREE.TorusGeometry(1.35, 0.08, 8, 24);
  const padCenterGeo = new THREE.CircleGeometry(1.0, 20);
  // Shared per-build additive glow for the five node orbs (like the halo,
  // but teal and small); not pulse-tagged — the orb cores pulse instead.
  const nodeGlowMat = new THREE.SpriteMaterial({
    map: makeOrganicGlowTexture('rgba(140,240,220,0.9)', 'rgba(46,143,134,0)'),
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7,
  });
  for (let i = 0; i < 5; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i * Math.PI * 2) / 5 + (i % 2 ? 0.05 : -0.04); // grown, never machined
    // Inner flex group: a SECOND sway axis at an incommensurate frequency.
    // A single-axis sinusoid dwells motionless near each extremum for
    // seconds (reads as "stopped"); two axes at 0.09/0.13 Hz never stall
    // together — the tip traces a slow Lissajous sweep, always drifting.
    const flex = new THREE.Group();
    holder.add(flex);
    const armMesh = new THREE.Mesh(armGeo, skinMat);
    flex.add(armMesh);

    // Golden hearth: the lit chamber inside the arm — an elongated amber
    // core (~54% of arm length, slim radius) nested along the spine's mid
    // reach and pitched with the droop, reading through the glass skin.
    // Wave 34: scale.z 6.3 → 5.4. The wave-33 review flagged a ~0.41u tip
    // breach near spine t≈0.72 (droop slope 0.47 vs the hearth's fixed 0.27
    // pitch); wave-34 re-derivation shows 6.3 was in fact contained (+0.434u
    // worst margin — the breach figure was the margin, sign-flipped). 5.4
    // still taken: worst margin rises to +0.782u (tip at t≈0.68, 0.51u
    // off-axis vs a 1.53u skin radius), and the boot test wave-34 leg c now
    // pins the envelope so any future length/droop change trips it.
    const hearth = new THREE.Mesh(hearthGeo, hearthMat);
    hearth.name = 'beautiful-hearth';
    hearth.scale.set(1.05, 1.05, 5.4);
    hearth.position.set(2.32, -1.15, 8.4); // spine at t≈0.42
    hearth.rotation.x = 0.27; // droop slope at mid-arm
    flex.add(hearth);

    // Landing pad: a circular deck embedded in the dorsal mid-bulge — dark
    // disc, two concentric gilt rings, six mint rim lamps (lightMat, so
    // update() pulses them with the chandeliers), warm amber center. ONE
    // named group per arm; userData.pad is the arm index.
    const pad = new THREE.Group();
    pad.name = 'beautiful-pad';
    pad.userData.pad = i;
    pad.position.set(2.4, 0.6, 10.6); // dorsal surface at the mid bulge (t≈0.5)
    pad.rotation.x = 0.32; // pad top faces up/out of the arm silhouette
    const padDisc = new THREE.Mesh(padDiscGeo, padMat);
    pad.add(padDisc);
    const padRing = new THREE.Mesh(padRingGeo, mats.gilt);
    padRing.rotation.x = Math.PI / 2;
    padRing.position.y = 0.22;
    pad.add(padRing);
    const padRing2 = new THREE.Mesh(padRingGeo2, mats.gilt);
    padRing2.rotation.x = Math.PI / 2;
    padRing2.position.y = 0.24;
    pad.add(padRing2);
    const padCenter = new THREE.Mesh(padCenterGeo, hearthMat);
    padCenter.rotation.x = -Math.PI / 2; // face up
    padCenter.position.y = 0.26;
    pad.add(padCenter);
    for (let k = 0; k < 6; k++) {
      const lamp = new THREE.Mesh(bulbGeo, lightMat);
      lamp.scale.setScalar(0.3);
      const la = (k * Math.PI * 2) / 6 + (i % 2 ? 0.06 : -0.05);
      lamp.position.set(Math.cos(la) * 2.65, 0.3, Math.sin(la) * 2.65);
      pad.add(lamp);
    }
    flex.add(pad);

    // Node orb: a glowing teal sphere nested on the arm root where the arm
    // meets the body disc. Per-node material so tagPulse phases the five
    // orbs around the ring; the shared additive sprite sells the glow.
    const nodeMat = new THREE.MeshBasicMaterial({
      color: ORGANIC.lagoonHot, transparent: true, opacity: 0.95,
    });
    tagPulse(nodeMat, { base: 0.9, amp: 0.1, hz: 0.15, phase: i * 1.256 });
    const node = new THREE.Mesh(nodeGeo, nodeMat);
    node.name = 'beautiful-node';
    node.position.set(0, 2.6, 4.0); // dorsal side of the root, beside the bell
    holder.add(node);
    const nodeGlow = new THREE.Sprite(nodeGlowMat);
    nodeGlow.scale.setScalar(6);
    nodeGlow.position.copy(node.position);
    holder.add(nodeGlow);

    tagSway(holder, { axis: 'x', amp: 0.09, hz: 0.09, phase: i * 1.1 }); // vertical sweep: ±1.8u at the tip
    tagSway(flex, { axis: 'z', amp: 0.06, hz: 0.13, phase: i * 1.7 + 0.9 }); // lateral roll: ±1.2u, off-beat
    group.add(holder);
  }

  // --- five membrane webs fanning between adjacent arms, breathing against
  // them: the flower-skirt / starfish-webbing hybrid. One shared fan
  // geometry, each rotated to bisect its gap.
  const webGeo = makeWebGeometry({ inner: 3.5, outer: 16, spread: (Math.PI * 2 / 5) * 0.92, droop: 2.5, ruffle: 0.7 });
  for (let i = 0; i < 5; i++) {
    const web = new THREE.Mesh(webGeo, webMat);
    web.rotation.y = ((i + 0.5) * Math.PI * 2) / 5;
    web.position.y = 0.5;
    tagBreath(web, { depth: 0.03, hz: 0.13, phase: i * 0.7 });
    group.add(web);
  }

  // --- petal crown: THREE whorls rooted at the arm-ring center (y 4, inside
  // the bell pod) so the flower grows OUT of the starfish disc — seven
  // large outer petals, seven smaller inner sepals offset a half-step, and
  // (wave 33) five steep, nearly-closed bud petals at the heart offset a
  // quarter-step, raising the crown into the tall layered bud of the
  // reference. Deterministic per-petal jitter (sin-hash walk) in angle,
  // openness, and size: grown, never machined. petalMat is per-build
  // glassy lagoon-pale flesh carrying the bloom vein emissiveMap — the
  // flower shares the body's living veins. Activity: every petal flexes
  // open/closed on its OWN incommensurate frequency, the whole crown
  // breathes and slowly nods; update() spins it as always (RING_SPIN).
  const petalMat = new THREE.MeshPhysicalMaterial({
    color: 0x9fd0c8, // pale glassy lagoon petal flesh (harmonized with the skin)
    roughness: 0.45, metalness: 0,
    clearcoat: 0.4, clearcoatRoughness: 0.4,
    emissive: 0xffffff, emissiveMap: bloomVeinTexture(), emissiveIntensity: 0.35,
    transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
  });
  tagPulse(petalMat, { base: 0.35, amp: 0.12, hz: 0.09, phase: 1.1 }); // petal veins breathe, offset from skin/web
  const ringGroup = new THREE.Group();
  ringGroup.position.y = 4;
  const outerGeo = makePetalGeometry({ length: 26, width: 11, curl: 8, cup: 3.2, segs: 14 });
  const innerGeo = makePetalGeometry({ length: 17, width: 8, curl: 10, cup: 4.5, segs: 12 });
  const PETALS = 7;
  for (let i = 0; i < PETALS; i++) {
    // Deterministic 0..1 jitter per petal (no RNG import; stable per index).
    const j1 = Math.sin(i * 12.9898) * 0.5 + 0.5;
    const j2 = Math.sin(i * 78.233) * 0.5 + 0.5;
    // Outer whorl.
    const tilt = new THREE.Group();
    tilt.rotation.y = (i * Math.PI * 2) / PETALS + (j1 - 0.5) * 0.14;
    const petal = new THREE.Mesh(outerGeo, petalMat);
    petal.rotation.x = -0.55 - j1 * 0.18; // uneven openness
    petal.scale.set(1 + (j2 - 0.5) * 0.24, 1, 1 + (j1 - 0.5) * 0.2);
    tagSway(petal, { axis: 'x', amp: 0.11 + j1 * 0.06, hz: 0.09 + j2 * 0.09, phase: i * 0.9 }); // deeper, slower flex
    tilt.add(petal);
    ringGroup.add(tilt);
    // Inner whorl — half-step offset, steeper, smaller.
    const tilt2 = new THREE.Group();
    tilt2.rotation.y = ((i + 0.5) * Math.PI * 2) / PETALS + (j2 - 0.5) * 0.12;
    const sepal = new THREE.Mesh(innerGeo, petalMat);
    sepal.rotation.x = -0.95 - j2 * 0.15;
    sepal.scale.setScalar(0.9 + j1 * 0.2);
    tagSway(sepal, { axis: 'x', amp: 0.09 + j2 * 0.05, hz: 0.11 + j1 * 0.07, phase: i * 1.3 + 0.6 });
    tilt2.add(sepal);
    ringGroup.add(tilt2);
  }
  // Innermost bud whorl (wave 33): five steep, nearly-closed petals cupped
  // tight around the crown heart — taller curl/cup, smaller scale, offset a
  // quarter-step from the inner whorl. 7 outer + 7 inner + 5 bud = 19.
  const budGeo = makePetalGeometry({ length: 15, width: 6, curl: 12, cup: 5.5, segs: 12 });
  const BUDS = 5;
  for (let i = 0; i < BUDS; i++) {
    const j1 = Math.sin(i * 12.9898 + 4.7) * 0.5 + 0.5; // same sin-hash, own salt
    const j2 = Math.sin(i * 78.233 + 2.3) * 0.5 + 0.5;
    const tilt3 = new THREE.Group();
    tilt3.rotation.y = ((i + 0.25) * Math.PI * 2) / BUDS + (j1 - 0.5) * 0.1; // quarter-step offset
    const bud = new THREE.Mesh(budGeo, petalMat);
    bud.rotation.x = -1.2 - j2 * 0.15; // nearly closed: -1.20..-1.35
    bud.scale.setScalar(0.85 + j1 * 0.2);
    tagSway(bud, { axis: 'x', amp: 0.07 + j1 * 0.04, hz: 0.13 + j2 * 0.06, phase: i * 1.9 + 0.3 });
    tilt3.add(bud);
    ringGroup.add(tilt3);
  }
  tagBreath(ringGroup, { depth: 0.04, hz: 0.07 }); // the whole bloom slowly opens/closes
  tagSway(ringGroup, { axis: 'x', amp: 0.06, hz: 0.04 }); // …and nods (rotation.y spin is +=, unaffected)
  const crownHeart = new THREE.Mesh(new THREE.SphereGeometry(2.5, 14, 10), mats.gilt);
  ringGroup.add(crownHeart);
  group.add(ringGroup);

  // --- no docking arm: the bloom is a single unified creature (dock logic
  // is position-only — ctx.station.position — so no silhouette is needed).
  // (bulbGeo is declared with the arm geometries above.)

  // --- chandelier light clusters hanging tight beneath the body underside
  // (lightMat — update() pulses its color toward lightColor, as on every
  // station). Kept close to the bell so they read as hanging FROM it, not
  // floating mid-air.
  for (let c = 0; c < 3; c++) {
    const ca = (c * Math.PI * 2) / 3 + 0.5;
    const cx = Math.cos(ca) * 3;
    const cz = Math.sin(ca) * 3;
    const cy = -1.5 - c * 1.2;
    for (let i = 0; i < 5; i++) {
      const bulb = new THREE.Mesh(bulbGeo, lightMat);
      const s = 0.55 + ((i + c) % 3) * 0.22;
      bulb.scale.setScalar(s);
      bulb.position.set(
        cx + Math.cos(i * 2.4) * 1.6,
        cy - i * 1.0,
        cz + Math.sin(i * 2.4) * 1.6,
      );
      group.add(bulb);
    }
  }

  // --- beacon: a small pearl lantern nestled at the flower's throat (where
  // the petals converge), modest glow — update() blinks it as always. No
  // floating ball above the silhouette.
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10), beaconMat);
  beacon.position.set(0, 11, 0);
  group.add(beacon);
  const beaconGlowMat = new THREE.SpriteMaterial({
    map: makeOrganicGlowTexture('rgba(215,255,235,0.95)', 'rgba(127,224,168,0)'),
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8,
  });
  const beaconGlow = new THREE.Sprite(beaconGlowMat);
  beaconGlow.scale.setScalar(12);
  beaconGlow.position.set(0, 11, 0);
  group.add(beaconGlow);

  // --- halo: big mint-tinted additive glow (update() breathes its opacity).
  const glowMat = new THREE.SpriteMaterial({
    map: makeOrganicGlowTexture('rgba(165,240,205,0.8)', 'rgba(55,175,120,0)'),
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.3,
  });
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(150);
  group.add(glow);

  // --- spore lantern motes: tiny bioluminescent bulbs drifting on slow
  // sway around the bloom. Solid lightMat bulbs — mats.veinGlow on a sphere
  // reads as a wireframe ball.
  for (let i = 0; i < 8; i++) {
    const orbit = new THREE.Group();
    orbit.rotation.y = i * 2.4; // golden-ish spread
    const mote = new THREE.Mesh(bulbGeo, lightMat);
    mote.scale.setScalar(0.5 + (i % 3) * 0.18);
    mote.position.set(20 + (i % 3) * 4, -14 + i * 4, 0);
    orbit.add(mote);
    tagSway(orbit, { axis: 'y', amp: 0.6, hz: 0.07, phase: i * 0.8 });
    group.add(orbit);
  }

  ctx.scene.add(group);
  return {
    group, ringGroup, lightMat, beaconMat, glowMat, beaconGlowMat,
    lightColor: new THREE.Color(0x7fe0a8),
    organicParts: collectOrganic(group),
  };
}

/** Standalone station model for the Models Browser — unparented, origin-centered. */
export function buildStationModel(faction, systemId = faction) {
  const def = {
    faction,
    station: { position: [0, 0, 0], name: 'Station Model' },
    name: 'System Model',
  };

  const throwawayScene = new THREE.Group();
  const throwawayCtx = { scene: throwawayScene, elapsed: 0, settings: { reducedMotion: false } };

  let record;
  if (isStationGlbFaction(faction) && isStationAssetReady(faction)) {
    record = buildGlbStation(throwawayCtx, systemId, def);
  } else if (isBeautiful(faction)) {
    record = buildBeautifulStation(throwawayCtx, systemId, def);
  } else if (isUnknowable(faction)) {
    record = buildUnknowablesStation(throwawayCtx, systemId, def);
  } else if (Object.hasOwn(DETAIL_STATIONS, faction)) {
    record = buildDetailStation(throwawayCtx, systemId, def, DETAIL_STATIONS[faction]);
  } else {
    record = buildPlaceholderStation(throwawayCtx, systemId, def);
  }

  throwawayScene.remove(record.group);
  record.group.position.set(0, 0, 0);

  const label = def.name;

  return {
    object: record.group,
    update: (elapsed, reducedMotion, camera) => {
      updateStationShaderTime(elapsed, reducedMotion);
      if (!reducedMotion) {
        record.ringGroup.rotation.y = RING_SPIN * elapsed;
        _pulse.copy(record.lightColor).multiplyScalar(0.72 + 0.28 * Math.sin(elapsed * 2));
        record.lightMat.color.copy(_pulse);
        record.beaconMat.visible = (elapsed % 1.6) < 1.05;
        record.glowMat.opacity = 0.3 + 0.12 * Math.sin(elapsed * 0.8);
        record.beaconGlowMat.opacity = record.beaconMat.visible ? 0.85 : 0.1;
      } else {
        record.lightMat.color.copy(record.lightColor);
        record.beaconMat.visible = true;
        record.glowMat.opacity = 0.3;
        record.beaconGlowMat.opacity = 0.85;
      }
      if (record.organicParts) animateOrganic(record.organicParts, elapsed, reducedMotion);
      if (camera && record.updateLod) record.updateLod(camera);
    },
    label,
  };
}
/** Remove the station mesh and release every GPU resource it holds. */
function teardownMesh(ctx, mesh) {
  mesh?.releaseAsset?.();
  if (mesh?.megaComplex) {
    mesh.megaComplex.dispose();
    mesh.megaComplex = null;
  }
  if (mesh?.approachFunnel) {
    ctx.scene.remove(mesh.approachFunnel);
    mesh.approachFunnel.geometry?.dispose?.();
    mesh.approachFunnel.material?.map?.dispose?.();
    mesh.approachFunnel.material?.dispose?.();
    mesh.approachFunnel = null;
  }
  ctx.scene.remove(mesh.group);
  mesh.group.traverse((obj) => {
    if (obj.geometry && !obj.geometry.userData?.shared) obj.geometry.dispose();
    const mat = obj.material;
    if (mat) {
      // Wave 27: cached shared organic materials (and their maps) are
      // never disposed — they outlive any single station build.
      if (mat.userData.shared) return;
      if (mat.map && !mat.map.userData.shared) mat.map.dispose();
      mat.dispose();
    }
  });
}

// ------------------------------------------------------------- helpers ----

export function holdUnits(ctx, commodity) {
  let n = 0;
  for (const c of ctx.cargo) if (c.commodity === commodity) n += c.units;
  return n;
}
/** Issue #177: hold-total suffix naming every fronted unit aboard. */
function consignedHoldNote(ctx) {
  const n = consignedHoldUnits(ctx);
  return n > 0 ? ` · ${n} consigned` : '';
}
/** Issue #177/#479: one refusal line for every sell path that meets consigned goods. */
function consignedRefusal(name, split, commodity = null) {
  const owned = split.owned === 0
    ? 'none of them are yours'
    : `only ${split.owned} ${split.owned === 1 ? 'is' : 'are'} yours`;
  const owner = commodity === RECOVERY_COMMODITY ? 'a recovery contract' : 'the factor';
  return `Cannot sell: ${split.consigned} ${name} ${split.consigned === 1 ? 'is' : 'are'} consigned to ${owner} — ${owned}.`;
}
function cargoUsed(ctx) {
  let n = 0;
  for (const c of ctx.cargo) n += c.units;
  return n;
}
export function isSurvivorCargo(row) {
  if (typeof pods.isSurvivorCargo === 'function') return pods.isSurvivorCargo(row);
  return !!row && row.commodity === 'survivor';
}
export function isMarketCommodity(key) {
  return Object.hasOwn(COMMODITIES, key);
}
function baseHoldCap(ctx) {
  const cap = Number(ctx?.cargoCapacity);
  return Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : 99;
}
function holdCap(ctx) {
  return baseHoldCap(ctx) + prisonerHandoverRates(ctx).brigCapacity;
}
function generalCargoUsed(ctx) {
  const brig = prisonerHandoverRates(ctx).brigCapacity;
  let prisoners = 0;
  let other = 0;
  for (const c of ctx.cargo ?? []) {
    if (!c || !Number.isFinite(c.units)) continue;
    if (isSurvivorCargo(c) && c.source === 'playerKill') prisoners += c.units;
    else other += c.units;
  }
  return other + Math.max(0, prisoners - brig);
}
function survivorUnitCount(row, cap) {
  const n = Number(row?.units);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const u = Math.floor(n);
  return u > cap ? 0 : u;
}
function survivorSourceRank(source) {
  if (source === 'other') return 0;
  if (source === 'playerKill') return 2;
  return 1;
}
export function survivorUnitsForFaction(ctx, faction) {
  const cap = holdCap(ctx);
  let n = 0;
  for (const c of ctx.cargo ?? []) {
    if (!isSurvivorCargo(c) || c.faction !== faction) continue;
    n += survivorUnitCount(c, cap);
  }
  return n;
}
export function otherSurvivorFactionNames(ctx, hereFaction) {
  const names = [];
  const seen = new Set();
  for (const c of ctx.cargo ?? []) {
    if (!isSurvivorCargo(c) || c.faction === hereFaction) continue;
    const name = Object.hasOwn(FACTIONS, c.faction) ? FACTIONS[c.faction].name : null;
    if (!name || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

export function cancelTrafficPending(ui) {
  if (!ui?.trafficPending) return false;
  ui.trafficPending = null;
  ui.notice = '';
  return true;
}

export function cancelDataPending(ui) {
  if (!ui?.dataPending) return false;
  ui.dataPending = null;
  ui.notice = '';
  return true;
}

export function cancelLaunderPending(ui) {
  if (!ui?.launderPending) return false;
  ui.launderPending = null;
  ui.notice = '';
  return true;
}

function factionDisplayName(key) {
  if (typeof key !== 'string' || !key) return '';
  if (!Object.hasOwn(FACTIONS, key)) return '';
  const name = FACTIONS[key].name;
  return typeof name === 'string' && name ? name : '';
}

function writeFactionStanding(ctx, faction, delta) {
  if (typeof faction !== 'string' || !Object.hasOwn(FACTIONS, faction)) return false;
  if (typeof delta !== 'number' || !Number.isFinite(delta)) return false;
  const world = ctx?.world;
  if (!world) return false;
  let bag = world.reputation;
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) {
    bag = {};
    world.reputation = bag;
  }
  bag[faction] = standingRead(bag, faction) + delta;
  return true;
}

function ladderNameAt(min) {
  for (let i = 0; i < RANK_LADDER.length; i++) {
    const rung = RANK_LADDER[i];
    if (rung && rung.min === min && typeof rung.name === 'string') return rung.name;
  }
  return '';
}

export function standingLadderLines() {
  const lines = [];
  for (let i = 0; i < RANK_LADDER.length; i++) {
    const rung = RANK_LADDER[i];
    if (!rung || typeof rung.name !== 'string') continue;
    lines.push(`${rung.name} ${rung.min}`);
  }
  return lines;
}

export function nextStandingRung(rep) {
  const n = typeof rep === 'number' && Number.isFinite(rep) ? rep : 0;
  for (let i = RANK_LADDER.length - 1; i >= 0; i--) {
    const rung = RANK_LADDER[i];
    if (rung && typeof rung.min === 'number' && rung.min > n) return rung;
  }
  return null;
}

export function standingMoveNotes() {
  const freehold = factionDisplayName('freehold') || 'Freehold';
  const beautiful = factionDisplayName('beautiful') || 'Beautiful';
  return [
    `Mining jobs add +${MINING_REP} standing to the dock flag.`,
    `Patrol jobs add +${PATROL_REP} standing with ${freehold}.`,
    `Rescue adds +${RESCUE.otherRep} standing, or +${RESCUE.playerKillRep} if your kill, with the matching faction.`,
    'Sale at the People desk moves victim standing and Gilded standing by the live table.',
    `Graft caps ${beautiful} at min(current, -10) while any grafted row remains.`,
  ];
}

export function standingLiveNotes() {
  const freehold = factionDisplayName('freehold') || 'Freehold';
  const beautiful = factionDisplayName('beautiful') || 'Beautiful';
  const known = ladderNameAt(10) || 'Known';
  const trusted = ladderNameAt(25) || 'Trusted';
  const sworn = ladderNameAt(50) || 'Sworn';
  const marked = ladderNameAt(-1000) || 'Marked';
  const suspect = ladderNameAt(-25) || 'Suspect';
  const fearOpen = ECON.fear.tributeOpensAt;
  const fearClose = ECON.fear.lawfulClosesAt;
  const skipNames = [];
  JUMP_REFUSE_SKIP.forEach((key) => {
    if (typeof key !== 'string' || !key) return;
    const name = factionDisplayName(key);
    if (name) skipNames.push(name);
  });
  const skipJoin = skipNames.join(', ');
  return [
    'Patrols hunt at standing -10 or below.',
    `Lawful patrols hunt at fear ${fearClose} or more (escalating vs Heavy/Ace/Frigate hulls); lawful docks fence market sales at ${Math.round(LAWFUL_FEAR_SELL_MULT * 100)}%, add +${Math.round((LAWFUL_FEAR_REPAIR_MULT - 1) * 100)}% to repairs, and refuse yard hull sales.`,
    `Hostile band standing below 0 and above -10, ${POLICE_LEAVE_RADIUS} u: ${POLICE_LEAVE_LINE}`,
    'Yards refuse a sale when standing is below 0.',
    `Basic T1–T2 outfitting stays open down to standing ${BASIC_REFIT_MIN_REP} (+${Math.round(HOSTILE_REFIT_SURCHARGE * 100)}% surcharge below 0); faction T3/T4 gear still requires ${known}/${trusted}/${sworn}.`,
    `War contracts scale with employer standing (${known} +${Math.round((WAR_RANK_PAY_MULT[1] - 1) * 100)}%, ${trusted} +${Math.round((WAR_RANK_PAY_MULT[2] - 1) * 100)}%, ${sworn} +${Math.round((WAR_RANK_PAY_MULT[3] - 1) * 100)}%); sanctioned war strikes cost ${WAR_KILL_STANDING_DELTA + WAR_TARGET_DELTA} target standing.`,
    `Ace hulls need ${known} 10. Frigate hulls need ${trusted} 25.`,
    `${known} ${COVERING_STANDING_MIN}: a local patrol covers the pirate or ace you fight. ${COVERING_LINE}`,
    `Yard discount ${known}+ 5/10/15% (${known}/${trusted}/${sworn}).`,
    'Market sell pays +2% per positive rank tier.',
    `Restricted locker: fear ${fearOpen} or more, or ${freehold} standing below -25 (${marked}; -25 ${suspect} does not open).`,
    `Graft: ${beautiful} min(current, -10) while any grafted row remains.`,
    `Mining +${MINING_REP} employer. Patrol +${PATROL_REP} ${freehold}.`,
    `Restitution ${RESTITUTION_UU} UU at this dock when standing is below 0.`,
    `Brokered restitution ${REMOTE_RESTITUTION_UU} UU at other docks lifts inbound gate lockout (standing below ${JUMP_REFUSE_STANDING}).`,
    `Inbound jump dest standing below ${JUMP_REFUSE_STANDING} (${marked}; ${JUMP_REFUSE_STANDING} ${suspect} does not lock). Skip ${skipJoin}. Dock stays open. ${JUMP_REFUSE_LINE}`,
  ];
}

export function standingRemedialNotes() {
  const stranger = ladderNameAt(-10) || 'Stranger';
  const known = ladderNameAt(10) || 'Known';
  const beautiful = factionDisplayName('beautiful') || 'Beautiful';
  const freehold = factionDisplayName('freehold') || 'Freehold';
  return [
    `After restitution, this dock is 0 (${stranger}) unless ${beautiful} graft cap holds. Jobs board mining, trade, hunt, passenger, explore, spy, and war add +${MINING_REP} to this dock's flag.`,
    `That is how standing climbs from 0. Five such jobs reach ${known} 10. Patrol adds +${PATROL_REP} ${freehold} only.`,
  ];
}

function authoredUu(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function archiveDeskAllowed(faction) {
  if (faction === 'assembly') return Object.hasOwn(DETAIL_STATIONS, 'assembly');
  if (faction === 'unknowables') return UNKNOWABLES_STATION_PATH === true;
  return false;
}

function archiveHostile(ctx, dockFaction) {
  if (dockFaction !== 'assembly' && dockFaction !== 'unknowables') return true;
  return standingRead(ctx?.world?.reputation, dockFaction) < 0;
}

function archiveOwnSku(dockFaction) {
  if (dockFaction === 'unknowables') return DATA_CRYSTAL;
  if (dockFaction === 'assembly') return DATA_CUBE;
  return null;
}

function archivePriceAtDesk(dockFaction, verb, commodity, source, originFaction) {
  if (dockFaction === 'assembly') {
    return archiveFilePrice(verb, commodity, source, originFaction);
  }
  if (dockFaction !== 'unknowables') return null;
  if (commodity === DATA_CRYSTAL && originFaction === 'unknowables') {
    if (verb === 'buy') return source === 'legal' ? ARCHIVE_OWN_UU : null;
    if (verb === 'sell') return source === 'legal' ? ARCHIVE_OWN_UU : null;
    return null;
  }
  if (verb === 'sell' && commodity === DATA_CUBE && originFaction === 'assembly' && isDataSource(source)) {
    return ARCHIVE_RIVAL_UU;
  }
  return null;
}

function archiveIllegalOriginNotice(dockFaction) {
  if (dockFaction === 'unknowables') return 'Captured crystal — illegal in origin. Filing refused.';
  return 'Captured cube — illegal in origin. Filing refused.';
}

function liveFixerAtDock(ctx, systemId) {
  if (systemId !== 'veridian' && systemId !== 'redmarch') return null;
  const bag = ctx?.world?.contacts;
  if (!Array.isArray(bag)) return null;
  for (let i = 0; i < bag.length; i++) {
    const c = bag[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    if (!Object.hasOwn(c, 'system') || c.system !== systemId) continue;
    if (!Object.hasOwn(c, 'role') || c.role !== 'fixer') continue;
    return c;
  }
  return null;
}

function dataHoldLots(ctx) {
  const cargo = ctx?.cargo;
  const lots = [];
  if (!Array.isArray(cargo)) return lots;
  for (let i = 0; i < cargo.length; i++) {
    const row = sanitizeDataCargoRow(cargo[i]);
    if (!row || !isDataCargo(row)) continue;
    let merged = false;
    for (let j = 0; j < lots.length; j++) {
      if (dataRowsMatch(lots[j], row)) {
        lots[j].units += row.units;
        merged = true;
        break;
      }
    }
    if (!merged) {
      const copy = copyDataCargoEntry(row);
      if (copy) lots.push(copy);
    }
  }
  return lots;
}

function liveDataLot(ctx, commodity, source, originFaction) {
  if (!isDataCommodity(commodity) || !isDataSource(source) || !isDataOriginFaction(originFaction)) return null;
  const lots = dataHoldLots(ctx);
  for (let i = 0; i < lots.length; i++) {
    const lot = lots[i];
    if (lot.commodity === commodity && lot.source === source && lot.originFaction === originFaction) return lot;
  }
  return null;
}

function dataPendingKey(pending) {
  if (!pending || typeof pending !== 'object' || Array.isArray(pending)) return null;
  if (!Object.hasOwn(pending, 'verb') || !Object.hasOwn(pending, 'commodity')) return null;
  if (!Object.hasOwn(pending, 'source') || !Object.hasOwn(pending, 'originFaction')) return null;
  const verb = pending.verb;
  if (verb !== 'buy' && verb !== 'sell' && verb !== 'refuse') return null;
  const commodity = pending.commodity;
  if (!isDataCommodity(commodity)) return null;
  const source = isDataSource(pending.source) ? pending.source : null;
  const originFaction = isDataOriginFaction(pending.originFaction) ? pending.originFaction : null;
  if (!source || !originFaction) return null;
  return { verb, commodity, source, originFaction };
}

export function confirmArchivePending(ctx, ui, dockFaction) {
  if (!ui || ui.dataBusy || !ui.dataPending) return;
  ui.dataBusy = true;
  try {
    const armed = dataPendingKey(ui.dataPending);
    ui.dataPending = null;
    if (!armed) {
      ui.notice = 'The filing is no longer in the hold.';
      return;
    }
    if (!archiveDeskAllowed(dockFaction)) {
      ui.notice = 'The archive will not file here.';
      return;
    }
    if (archiveHostile(ctx, dockFaction)) {
      ui.notice = 'No sale.';
      return;
    }
    const ownSku = archiveOwnSku(dockFaction);
    if (armed.verb === 'refuse' || (ownSku && armed.commodity === ownSku && armed.originFaction === dockFaction && armed.source !== 'legal')) {
      ui.notice = archiveIllegalOriginNotice(dockFaction);
      return;
    }
    if (armed.verb === 'buy' && armed.commodity !== ownSku) {
      ui.notice = dockFaction === 'unknowables' ? 'The archive does not buy cubes.' : 'The archive does not buy crystals.';
      return;
    }
    const price = archivePriceAtDesk(dockFaction, armed.verb, armed.commodity, armed.source, armed.originFaction);
    if (!authoredUu(price)) {
      ui.notice = 'The archive will not file.';
      return;
    }
    const world = ctx?.world;
    if (!world || typeof world !== 'object') {
      ui.notice = 'The archive will not file.';
      return;
    }
    const credits = world.credits;
    if (typeof credits !== 'number' || !Number.isFinite(credits)) {
      ui.notice = 'Not enough UU.';
      return;
    }
    if (armed.verb === 'buy') {
      if (credits < price) {
        ui.notice = 'Not enough UU.';
        return;
      }
      const nextCredits = credits - price;
      if (!(nextCredits >= 0) || !Number.isFinite(nextCredits)) {
        ui.notice = 'Not enough UU.';
        return;
      }
      if (!Array.isArray(ctx.cargo)) {
        ui.notice = 'Hold is full.';
        return;
      }
      if (generalCargoUsed(ctx) + 1 > baseHoldCap(ctx)) {
        ui.notice = 'Hold is full.';
        return;
      }
      const added = addDataCargoRow(ctx.cargo, {
        commodity: ownSku,
        units: 1,
        source: 'legal',
        originFaction: dockFaction,
      });
      if (!added) {
        ui.notice = 'Hold is full.';
        return;
      }
      world.credits = nextCredits;
      ui.notice = dockFaction === 'unknowables'
        ? `The archive files a legal crystal. ${price} UU.`
        : `The archive files a legal cube. ${price} UU.`;
      requestAutosave(ctx);
      return;
    }
    if (armed.verb !== 'sell') {
      ui.notice = 'The archive will not file.';
      return;
    }
    const lot = liveDataLot(ctx, armed.commodity, armed.source, armed.originFaction);
    if (!lot) {
      ui.notice = 'The filing is no longer in the hold.';
      return;
    }
    if (!removeDataCargoUnits(ctx.cargo, armed, 1)) {
      ui.notice = 'The filing is no longer in the hold.';
      return;
    }
    const nextCredits = credits + price;
    if (!Number.isFinite(nextCredits) || nextCredits < credits) {
      addDataCargoRow(ctx.cargo, {
        commodity: armed.commodity,
        units: 1,
        source: armed.source,
        originFaction: armed.originFaction,
      });
      ui.notice = 'The archive will not file.';
      return;
    }
    world.credits = nextCredits;
    const label = dataCommodityLabel(armed.commodity) || 'filing';
    ui.notice = `The archive files the ${label.toLowerCase()}. ${price} UU.`;
    requestAutosave(ctx);
  } finally {
    ui.dataBusy = false;
  }
}

export function renderArchiveDesk(h, btn, panel, ctx, ui, dockFaction, redraw) {
  if (!(ui?.level === 2 && ui.service === 'market')) return;
  if (!archiveDeskAllowed(dockFaction)) return;
  if (typeof DATA_LABELS !== 'object' || !Array.isArray(DATA_SOURCES) || !Array.isArray(DATA_ORIGIN_FACTIONS)) return;

  const reduced = ctx?.settings?.reducedMotion === true;
  const ownSku = archiveOwnSku(dockFaction);
  const rivalSku = dockFaction === 'unknowables' ? DATA_CUBE : DATA_CRYSTAL;
  const rivalOrigin = dockFaction === 'unknowables' ? 'assembly' : 'unknowables';
  h('div', 'screen-sub', panel, reduced ? 'ARCHIVE' : 'ARCHIVE — filing desk');
  h('div', 'screen-note', panel,
    reduced
      ? (dockFaction === 'unknowables'
        ? `Legal crystals ${ARCHIVE_OWN_UU} UU. Rival cubes ${ARCHIVE_RIVAL_UU} UU.`
        : `Legal cubes ${ARCHIVE_OWN_UU} UU. Rival crystals ${ARCHIVE_RIVAL_UU} UU.`)
      : (dockFaction === 'unknowables'
        ? `The archive files legal crystals at ${ARCHIVE_OWN_UU} UU and rival cubes at ${ARCHIVE_RIVAL_UU} UU.`
        : `The archive files legal cubes at ${ARCHIVE_OWN_UU} UU and rival crystals at ${ARCHIVE_RIVAL_UU} UU.`));

  if (archiveHostile(ctx, dockFaction)) {
    h('div', 'screen-note', panel, 'No sale.');
    return;
  }

  if (ui.dataPending) {
    const armed = dataPendingKey(ui.dataPending);
    let vanished = !armed;
    if (armed && armed.verb === 'sell') {
      vanished = !liveDataLot(ctx, armed.commodity, armed.source, armed.originFaction);
    }
    if (vanished) {
      ui.dataPending = null;
      ui.notice = 'The filing is no longer in the hold.';
    } else if (armed) {
      const label = dataCommodityLabel(armed.commodity) || 'filing';
      const price = archivePriceAtDesk(dockFaction, armed.verb, armed.commodity, armed.source, armed.originFaction);
      const meta = armed.verb === 'refuse' || !authoredUu(price)
        ? archiveIllegalOriginNotice(dockFaction)
        : `${label} · ${price} UU · Confirm filing`;
      const box = h('div', 'screen-btnrow people-actions', panel);
      h('div', 'screen-note', box, meta);
      btn(box, 'Confirm filing', () => {
        confirmArchivePending(ctx, ui, dockFaction);
        redraw();
      }, 'screen-btn screen-btn-warm');
      btn(box, 'Esc — Cancel', () => {
        cancelDataPending(ui);
        redraw();
      });
      return;
    }
  }

  const buyRow = h('div', 'screen-btnrow people-actions', panel);
  h('div', 'screen-note', buyRow, `${dataCommodityLabel(ownSku)} · legal · ${ARCHIVE_OWN_UU} UU`);
  btn(buyRow, reduced ? 'File buy' : (dockFaction === 'unknowables' ? 'File a legal crystal' : 'File a legal cube'), () => {
    ui.dataPending = { verb: 'buy', commodity: ownSku, source: 'legal', originFaction: dockFaction };
    ui.notice = '';
    redraw();
  });
  h('div', 'screen-note', panel, dockFaction === 'unknowables' ? 'The archive does not buy cubes.' : 'The archive does not buy crystals.');

  const lots = dataHoldLots(ctx);
  if (lots.length === 0) {
    h('div', 'screen-note', panel, 'No crystal or cube in the hold.');
    return;
  }
  for (let i = 0; i < lots.length; i++) {
    const lot = lots[i];
    const label = dataCommodityLabel(lot.commodity) || 'filing';
    const originName = factionDisplayName(lot.originFaction) || 'archive';
    const src = lot.source === 'legal' ? 'legal' : 'captured';
    const price = archivePriceAtDesk(dockFaction, 'sell', lot.commodity, lot.source, lot.originFaction);
    const line = reduced
      ? `${lot.units} · ${label}`
      : `${lot.units} ${label} · ${src} · ${originName}`;
    if (lot.commodity === ownSku && lot.originFaction === dockFaction && lot.source !== 'legal') {
      h('div', 'screen-note', panel, `${line}. ${archiveIllegalOriginNotice(dockFaction)}`);
      continue;
    }
    if (lot.commodity === rivalSku && lot.originFaction !== rivalOrigin) {
      h('div', 'screen-note', panel, `${line}. Filing refused.`);
      continue;
    }
    if (lot.commodity === ownSku && !(lot.originFaction === dockFaction && lot.source === 'legal')) {
      h('div', 'screen-note', panel, `${line}. Filing refused.`);
      continue;
    }
    if (!authoredUu(price)) {
      h('div', 'screen-note', panel, `${line}. Filing refused.`);
      continue;
    }
    const priced = `${line} · ${price} UU`;
    const row = h('div', 'screen-btnrow people-actions', panel);
    h('div', 'screen-note', row, priced);
    btn(row, reduced ? 'File sell' : 'File from the hold', () => {
      ui.dataPending = {
        verb: 'sell',
        commodity: lot.commodity,
        source: lot.source,
        originFaction: lot.originFaction,
      };
      ui.notice = '';
      redraw();
    });
  }
}

function launderPendingKey(pending) {
  if (!pending || typeof pending !== 'object' || Array.isArray(pending)) return null;
  if (!Object.hasOwn(pending, 'commodity') || !Object.hasOwn(pending, 'source') || !Object.hasOwn(pending, 'originFaction')) return null;
  const commodity = pending.commodity;
  if (!isDataCommodity(commodity)) return null;
  if (pending.source !== 'captured') return null;
  if (!isDataOriginFaction(pending.originFaction)) return null;
  return { commodity, source: 'captured', originFaction: pending.originFaction };
}

export function confirmLaunderPending(ctx, ui, systemId) {
  if (!ui || ui.launderBusy || !ui.launderPending) return;
  ui.launderBusy = true;
  try {
    const armed = launderPendingKey(ui.launderPending);
    ui.launderPending = null;
    if (!armed) {
      ui.notice = 'The filing is no longer in the hold.';
      return;
    }
    if (!liveFixerAtDock(ctx, systemId)) {
      ui.notice = 'No fixer at this dock.';
      return;
    }
    if (!authoredUu(LAUNDER_UU)) {
      ui.notice = 'The fixer will not mark this lot.';
      return;
    }
    const lot = liveDataLot(ctx, armed.commodity, armed.source, armed.originFaction);
    if (!lot) {
      ui.notice = 'The filing is no longer in the hold.';
      return;
    }
    const world = ctx?.world;
    const credits = world && world.credits;
    if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < LAUNDER_UU) {
      ui.notice = 'Not enough UU.';
      return;
    }
    const nextCredits = credits - LAUNDER_UU;
    if (!(nextCredits >= 0) || !Number.isFinite(nextCredits)) {
      ui.notice = 'Not enough UU.';
      return;
    }
    if (!launderDataLot(ctx.cargo, armed)) {
      ui.notice = 'The filing is no longer in the hold.';
      return;
    }
    world.credits = nextCredits;
    ui.notice = `The lot is marked legal. ${LAUNDER_UU} UU.`;
    requestAutosave(ctx);
  } finally {
    ui.launderBusy = false;
  }
}

export function renderFixerLaunder(h, btn, card, ctx, ui, systemId, contact, redraw) {
  if (!(ui?.level === 2 && ui.service === 'people')) return;
  if (!contact || typeof contact !== 'object' || Array.isArray(contact)) return;
  if (!Object.hasOwn(contact, 'role') || contact.role !== 'fixer') return;
  if (systemId !== 'veridian' && systemId !== 'redmarch') return;
  if (!liveFixerAtDock(ctx, systemId)) return;
  if (!authoredUu(LAUNDER_UU)) return;

  const reduced = ctx?.settings?.reducedMotion === true;

  if (ui.launderPending) {
    const armed = launderPendingKey(ui.launderPending);
    const lot = armed ? liveDataLot(ctx, armed.commodity, armed.source, armed.originFaction) : null;
    if (!lot) {
      ui.launderPending = null;
      ui.notice = 'The filing is no longer in the hold.';
    } else {
      const label = dataCommodityLabel(armed.commodity) || 'filing';
      const meta = reduced
        ? `${label} · ${LAUNDER_UU} UU · Confirm mark`
        : `${lot.units} ${label} · captured · ${LAUNDER_UU} UU · Confirm mark`;
      const box = h('div', 'screen-btnrow people-actions', card);
      h('div', 'people-note', box, meta);
      btn(box, 'Confirm mark', () => {
        confirmLaunderPending(ctx, ui, systemId);
        redraw();
      }, 'screen-btn screen-btn-warm');
      btn(box, 'Esc — Cancel', () => {
        cancelLaunderPending(ui);
        redraw();
      });
      return;
    }
  }

  const lots = dataHoldLots(ctx);
  let listed = 0;
  for (let i = 0; i < lots.length; i++) {
    const lot = lots[i];
    if (lot.source !== 'captured') continue;
    const label = dataCommodityLabel(lot.commodity) || 'filing';
    const originName = factionDisplayName(lot.originFaction) || 'archive';
    const line = reduced
      ? `${lot.units} · ${label} · ${LAUNDER_UU} UU`
      : `${lot.units} ${label} · captured · ${originName} · ${LAUNDER_UU} UU`;
    const row = h('div', 'screen-btnrow people-actions', card);
    h('div', 'people-note', row, line);
    btn(row, reduced ? 'Mark legal' : 'Mark this lot legal', () => {
      ui.launderPending = {
        commodity: lot.commodity,
        source: lot.source,
        originFaction: lot.originFaction,
      };
      ui.notice = '';
      redraw();
    });
    listed += 1;
  }
  if (listed === 0) return;
}

// Outfitting Digit 8/9. Bind only when ui.level === 2 && ui.service ===
// 'outfitting'. Digit 8 on the dock root is Launch; Digit 9 is Standing.
let outfitBuyInFlight = false;

function mountedHangarRowOf(ctx) {
  const hangar = ctx?.world?.hangar;
  const mountedId = hangar?.mountedId;
  const hulls = hangar?.hulls;
  if (typeof mountedId !== 'string' || !Array.isArray(hulls)) return null;
  for (const row of hulls) {
    if (row && row.id === mountedId) return row;
  }
  return null;
}

function mountedClassKey(ctx) {
  const row = mountedHangarRowOf(ctx);
  if (row && typeof row.classKey === 'string') return row.classKey;
  const playerKey = ctx?.player?.classKey;
  return typeof playerKey === 'string' ? playerKey : 'light';
}

function liveLauncher(ctx) {
  const row = mountedHangarRowOf(ctx);
  if (row && typeof row.launcher === 'string') return row.launcher;
  const world = ctx?.world?.launcher;
  return typeof world === 'string' ? world : '';
}

function liveTurret(ctx) {
  const row = mountedHangarRowOf(ctx);
  if (row && typeof row.turret === 'string') return row.turret;
  const world = ctx?.world?.turret;
  return typeof world === 'string' ? world : '';
}

function liveMissileAmmo(ctx) {
  const launcher = liveLauncher(ctx);
  const row = mountedHangarRowOf(ctx);
  if (row) return healMissileAmmo(launcher, row.missileAmmo);
  return healMissileAmmo(launcher, ctx?.world?.missileAmmo);
}

function authoredCost(n) {
  return Number.isInteger(n) && n >= 0 ? n : null;
}

/** Desk row for Digit 8. Cost is authored catalog, never a blob field. */
export function outfitLauncherState(classKey, launcher, ammo) {
  void ammo;
  if (!canSeat(classKey, 'missile')) return { kind: 'noseat', cost: 0, id: '' };
  if (isLauncherId(launcher)) {
    const sku = LAUNCHER_IDS[launcher];
    const cost = authoredCost(sku.restockCost);
    return { kind: 'restock', cost: cost ?? 0, id: launcher };
  }
  const sku = LAUNCHER_IDS.dart;
  const cost = authoredCost(sku.cost);
  return { kind: 'offer', cost: cost ?? 0, id: 'dart' };
}

/** Desk row for Digit 9. No ammo restock; supports 1–2 turrets where the hull seats them. */
export function outfitTurretState(classKey, turret) {
  const max = maxTurretCount(classKey);
  if (max <= 0 || !canSeat(classKey, 'turret')) return { kind: 'noseat', cost: 0, id: '', count: 0, max: 0 };
  const count = Math.min(turretCountFor(turret), max);
  if (count >= max) return { kind: 'seated', cost: 0, id: turret, count, max };
  const nextId = count === 0 ? 'auto' : 'auto2';
  const sku = TURRET_IDS[nextId];
  const cost = authoredCost(sku.cost);
  return { kind: 'offer', cost: cost ?? 0, id: nextId, count, max };
}

export function cancelOutfitPending(ui) {
  if (!ui?.outfitPending) return false;
  ui.outfitPending = null;
  ui.notice = '';
  return true;
}

/** Digit 8/9 arms papers. Does not debit. Fail closed off outfitting level 2. */
export function armOutfitPapers(ctx, ui, n) {
  if (!ui || ui.level !== 2 || ui.service !== 'outfitting') return false;
  if (n !== 8 && n !== 9) return false;
  if (ui.outfitPending) return true;
  const classKey = mountedClassKey(ctx);
  if (n === 8) {
    const st = outfitLauncherState(classKey, liveLauncher(ctx), liveMissileAmmo(ctx));
    if (st.kind === 'noseat') {
      ui.notice = 'This hull has no launcher hardpoint.';
      return true;
    }
    if (st.kind === 'offer' || st.kind === 'restock') {
      ui.outfitPending = { slot: 'launcher', kind: st.kind, id: st.id };
      ui.notice = '';
      return true;
    }
    return true;
  }
  const st = outfitTurretState(classKey, liveTurret(ctx));
  if (st.kind === 'noseat') {
    ui.notice = 'This hull has no turret hardpoint.';
    return true;
  }
  if (st.kind === 'offer') {
    ui.outfitPending = { slot: 'turret', kind: 'offer', id: st.id };
    ui.notice = '';
    return true;
  }
  return true;
}

function refuseOutfit(ui, reason, line) {
  if (ui) ui.notice = line;
  return { ok: false, reason };
}

function applyOutfitPending(ctx, ui, pending) {
  const slotRaw = Object.hasOwn(pending, 'slot') ? pending.slot : null;
  const kindRaw = Object.hasOwn(pending, 'kind') ? pending.kind : null;
  const idRaw = Object.hasOwn(pending, 'id') ? pending.id : '';
  const slot = slotRaw === 'turret' ? 'turret' : slotRaw === 'launcher' ? 'launcher' : null;
  const kind = kindRaw === 'restock' || kindRaw === 'offer' ? kindRaw : null;
  const id = typeof idRaw === 'string' ? idRaw : '';
  if (!slot || !kind) return refuseOutfit(ui, 'invalid', 'No papers to file.');

  const classKey = mountedClassKey(ctx);
  if (slot === 'launcher') {
    if (!isLauncherId(id)) return refuseOutfit(ui, 'invalid', 'The yard cannot seat that.');
    const live = outfitLauncherState(classKey, liveLauncher(ctx), liveMissileAmmo(ctx));
    if (live.kind !== kind || live.id !== id) {
      return refuseOutfit(ui, 'invalid', 'Those papers no longer match this hull.');
    }
    const sku = LAUNCHER_IDS[id];
    const cost = authoredCost(kind === 'restock' ? sku.restockCost : sku.cost);
    if (cost == null) return refuseOutfit(ui, 'invalid', 'The yard cannot seat that.');
    const credits = ctx?.world?.credits;
    if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < cost) {
      return refuseOutfit(ui, 'credits', 'Not enough UU.');
    }
    const nextCredits = credits - cost;
    if (!(nextCredits >= 0) || !Number.isFinite(nextCredits)) {
      return refuseOutfit(ui, 'credits', 'Not enough UU.');
    }
    if (kind === 'offer') {
      if (!canSeat(classKey, 'missile')) {
        return refuseOutfit(ui, 'noseat', 'This hull has no launcher hardpoint.');
      }
      const ammoMax = launcherAmmoMax(id);
      const row = writeMountedGear(ctx, { launcher: id, missileAmmo: ammoMax });
      if (!row || row.launcher !== id) {
        return refuseOutfit(ui, 'release', 'The yard cannot seat that.');
      }
      ctx.world.credits = nextCredits;
      ui.notice = `${sku.name} bolted in.`;
      return { ok: true, price: cost, id };
    }
    const have = liveMissileAmmo(ctx);
    const unit = authoredCost(sku.restockUnit);
    if (unit == null || unit <= 0) return refuseOutfit(ui, 'invalid', 'The yard cannot seat that.');
    const cap = launcherAmmoMax(id);
    if (have >= cap) return refuseOutfit(ui, 'full', 'The rack is already full.');
    const row = writeMountedGear(ctx, { missileAmmo: have + unit });
    if (!row || row.missileAmmo <= have) {
      return refuseOutfit(ui, 'full', 'The rack is already full.');
    }
    ctx.world.credits = nextCredits;
    ui.notice = `${sku.name} restocked.`;
    return { ok: true, price: cost, id };
  }

  if (!isTurretId(id) || kind !== 'offer') {
    return refuseOutfit(ui, 'invalid', 'The yard cannot seat that.');
  }
  const live = outfitTurretState(classKey, liveTurret(ctx));
  if (live.kind !== 'offer' || live.id !== id) {
    return refuseOutfit(ui, 'invalid', 'Those papers no longer match this hull.');
  }
  const sku = TURRET_IDS[id];
  const cost = authoredCost(sku.cost);
  if (cost == null) return refuseOutfit(ui, 'invalid', 'The yard cannot seat that.');
  const credits = ctx?.world?.credits;
  if (typeof credits !== 'number' || !Number.isFinite(credits) || credits < cost) {
    return refuseOutfit(ui, 'credits', 'Not enough UU.');
  }
  const nextCredits = credits - cost;
  if (!(nextCredits >= 0) || !Number.isFinite(nextCredits)) {
    return refuseOutfit(ui, 'credits', 'Not enough UU.');
  }
  if (!canSeat(classKey, 'turret') || turretCountFor(id) > maxTurretCount(classKey)) {
    return refuseOutfit(ui, 'noseat', 'This hull has no turret hardpoint.');
  }
  const row = writeMountedGear(ctx, { turret: id });
  if (!row || row.turret !== id) {
    return refuseOutfit(ui, 'release', 'The yard cannot seat that.');
  }
  ctx.world.credits = nextCredits;
  ui.notice = id === 'auto2' ? 'Second auto turret bolted in.' : `${sku.name} bolted in.`;
  return { ok: true, price: cost, id };
}

/** Confirm papers. Re-reads live credits, canSeat, and catalog cost. */
export function confirmOutfitPapers(ctx, ui) {
  if (!ui || ui.level !== 2 || ui.service !== 'outfitting') {
    return { ok: false, reason: 'invalid' };
  }
  if (outfitBuyInFlight) {
    ui.notice = 'Papers are already in flight.';
    return { ok: false, reason: 'busy' };
  }
  outfitBuyInFlight = true;
  try {
    const pending = ui.outfitPending;
    ui.outfitPending = null;
    if (!pending || typeof pending !== 'object' || Array.isArray(pending)) {
      return refuseOutfit(ui, 'invalid', 'No papers to file.');
    }
    return applyOutfitPending(ctx, ui, pending);
  } finally {
    outfitBuyInFlight = false;
  }
}

function trafficSourceOf(source) {
  return source === 'playerKill' ? 'playerKill' : source === 'other' ? 'other' : null;
}

function trafficFactionOf(faction) {
  if (typeof faction !== 'string') return null;
  if (!Object.hasOwn(FACTIONS, faction)) return null;
  if (faction === 'unknowables') return null;
  return faction;
}

function holdHasSurvivor(ctx) {
  const cargo = ctx?.cargo;
  if (!Array.isArray(cargo)) return false;
  for (const row of cargo) {
    if (isSurvivorCargo(row)) return true;
  }
  return false;
}

function pendingLotKey(pending) {
  if (!pending || typeof pending !== 'object' || Array.isArray(pending)) return null;
  if (!Object.hasOwn(pending, 'faction') || !Object.hasOwn(pending, 'source')) return null;
  const faction = trafficFactionOf(pending.faction);
  const source = trafficSourceOf(pending.source);
  if (!faction || !source) return null;
  return { faction, source };
}

function liveTrafficLot(ctx, faction, source) {
  const wantFaction = trafficFactionOf(faction);
  const wantSource = trafficSourceOf(source);
  if (!wantFaction || !wantSource) return null;
  for (const lot of trafficLots(ctx)) {
    if (lot.faction === wantFaction && lot.source === wantSource) return lot;
  }
  return null;
}

function confirmTrafficTransfer(ctx, ui, dockFaction, redraw) {
  if (!ui || ui.trafficBusy || !ui.trafficPending) return;
  const armed = pendingLotKey(ui.trafficPending);
  ui.trafficBusy = true;
  try {
    const result = armed
      ? applySurvivorSale(ctx, armed.faction, armed.source, dockFaction)
      : null;
    if (result) {
      ui.notice = result.line;
      requestAutosave(ctx);
    } else {
      ui.notice = 'They are no longer in the hold.';
    }
    ui.trafficPending = null;
    redraw();
  } finally {
    ui.trafficBusy = false;
  }
}

/** People level-2 Gilded transfer desk. Gate fail-closed. */
export function renderTrafficDesk(h, btn, panel, ctx, ui, dockFaction, redraw) {
  if (!(ui?.level === 2 && ui.service === 'people')) return;
  if (dockFaction !== 'gilded') return;

  const reduced = ctx?.settings?.reducedMotion === true;
  const lots = trafficLots(ctx);
  if (ui.trafficPending) {
    const armed = pendingLotKey(ui.trafficPending);
    const lot = armed ? liveTrafficLot(ctx, armed.faction, armed.source) : null;
    if (!lot) {
      ui.trafficPending = null;
      ui.notice = 'They are no longer in the hold.';
    } else {
      h('div', 'people-note', panel,
        reduced ? 'Transfer desk.' : 'The Chain keeps a transfer desk. They pay for people still in the hold.');
      const meta = reduced
        ? `${lot.total} UU · Confirm`
        : `${lot.units} · ${lot.total} UU · Confirm transfer`;
      const box = h('div', 'screen-btnrow people-actions', panel);
      h('div', 'people-note', box, meta);
      btn(box, 'Confirm transfer', () => {
        confirmTrafficTransfer(ctx, ui, dockFaction, redraw);
      }, 'screen-btn screen-btn-warm');
      btn(box, 'Esc — Cancel', () => {
        cancelTrafficPending(ui);
        redraw();
      });
      return;
    }
  }

  if (lots.length === 0) {
    if (holdHasSurvivor(ctx)) {
      h('div', 'people-note', panel, 'The desk will not take them.');
    } else {
      h('div', 'people-note', panel,
        reduced
          ? 'Transfer desk — none aboard.'
          : 'The Chain keeps a transfer desk here for recovered or captured people in the hold. None aboard.');
    }
    return;
  }

  h('div', 'people-note', panel,
    reduced ? 'Transfer desk.' : 'The Chain keeps a transfer desk. They pay for people still in the hold.');
  for (const lot of lots) {
    const faction = trafficFactionOf(lot.faction);
    const source = trafficSourceOf(lot.source);
    if (!faction || !source) continue;
    const fname = FACTIONS[faction].name;
    if (typeof fname !== 'string' || !fname) continue;
    const srcLabel = source === 'playerKill' ? 'your kill' : 'recovered';
    const line = reduced
      ? `${lot.units} · ${lot.unitPrice} UU`
      : `${lot.units} ${fname} · ${srcLabel} · ${lot.unitPrice} UU each`;
    const row = h('div', 'screen-btnrow people-actions', panel);
    h('div', 'people-note', row, line);
    btn(row, reduced ? 'Offer' : 'Offer to the Chain', () => {
      ui.trafficPending = { faction, source };
      ui.notice = '';
      redraw();
    });
  }
}

/** Remove matching-faction survivors. 'other' first, then unknown, then playerKill. */
export function removeSurvivorsForFaction(ctx, faction) {
  const cargo = ctx.cargo ?? [];
  const cap = holdCap(ctx);
  const matches = [];
  for (let i = 0; i < cargo.length; i++) {
    const c = cargo[i];
    if (!isSurvivorCargo(c) || c.faction !== faction) continue;
    const units = survivorUnitCount(c, cap);
    if (units <= 0) continue;
    matches.push({ i, c, units, rank: survivorSourceRank(c.source) });
  }
  matches.sort((a, b) => a.rank - b.rank || a.i - b.i);
  const drop = new Set(matches.map((m) => m.c));
  if (drop.size > 0) {
    let w = 0;
    for (let r = 0; r < cargo.length; r++) {
      if (drop.has(cargo[r])) continue;
      cargo[w++] = cargo[r];
    }
    cargo.length = w;
  }
  return matches.map((m) => ({ source: m.c.source, units: m.units }));
}
function speakRescueLine(faction, source) {
  const name = Object.hasOwn(FACTIONS, faction) ? FACTIONS[faction].name : 'this dock';
  const tmpl = source === 'playerKill' ? RESCUE.lineKill : RESCUE.lineOther;
  return tmpl.replace('{faction}', name);
}
export function applySurvivorRescue(ctx, faction) {
  if (!Object.hasOwn(FACTIONS, faction)) return null;
  const removed = removeSurvivorsForFaction(ctx, faction);
  if (removed.length === 0) return null;
  let count = 0;
  let nOther = 0;
  let nKill = 0;
  for (const r of removed) {
    count += r.units;
    if (r.source === 'other') nOther += r.units;
    else nKill += r.units;
  }
  const source = nOther > 0 && nKill === 0 ? 'other' : nKill > 0 && nOther === 0 ? 'playerKill' : 'mixed';
  const repDelta = nOther * RESCUE.otherRep + nKill * RESCUE.playerKillRep;
  const bag = ctx.world?.reputation;
  if (bag && typeof bag === 'object') {
    const cur = Number(bag[faction]);
    bag[faction] = (Number.isFinite(cur) ? cur : 0) + repDelta;
  }
  const spokenSource = source === 'playerKill' ? 'playerKill' : 'other';
  const line = speakRescueLine(faction, spokenSource);
  const fname = factionDisplayName(faction) || 'this dock';
  const reason = `Standing +${repDelta} with the ${fname}.`;
  const payload = { faction, source: source === 'mixed' ? 'other' : source, count, repDelta, line };
  ctx.emit?.('survivorRescued', payload);
  ctx.emit?.('commLine', { text: `${line} ${reason}`, from: 'station' });
  return payload;
}
export function addCargo(ctx, commodity, units) {
  if (commodity === 'survivor') {
    ctx.cargo.push({ commodity, units });
    return;
  }
  for (const c of ctx.cargo) {
    if (isSurvivorCargo(c)) continue;
    if (c.commodity === commodity) { c.units += units; return; }
  }
  ctx.cargo.push({ commodity, units });
}
// ------------------------------------------- issue 182: arrival manifest ----
// A delivery is a HAUL: the goods have to arrive with the ship. Before this,
// docking empty and buying the destination market's own stock filled a trade
// agreement or the unique `haul-provisions` consignment on the spot, so the
// berth paid a delivery margin on goods that never crossed a gate.
//
// Issue 219: one manifest per SYSTEM visit. Launching and docking again never
// turns local purchases into a haul. removeCargo spends the shared entitlement
// as goods leave; purchases never add to it. A genuine system change refreshes
// it from the goods carried through the gate.
// Session-only limitation: boot/restore starts from the restored hold. Saved
// cargo provenance is not persisted, so reloading can still qualify local stock.
let arrivalHold = null;
let arrivalOwner = null;
let arrivalSystem = null;
let arrivalBanks = null;

/** Snapshot a new system visit or restored session, never a new berth. */
function captureArrivalHold(ctx) {
  const snap = new Map();
  const rows = Array.isArray(ctx?.cargo) ? ctx.cargo : [];
  for (const c of rows) {
    if (!c || isSurvivorCargo(c) || typeof c.commodity !== 'string') continue;
    const n = Number(c.units);
    if (!Number.isFinite(n) || n <= 0) continue;
    snap.set(c.commodity, (snap.get(c.commodity) ?? 0) + n);
  }
  arrivalHold = snap;
  arrivalOwner = ctx;
  arrivalSystem = ctx.world.currentSystem;
  arrivalBanks = ctx.world.recordBanks;
}

function ensureArrivalHold(ctx) {
  // world.js uses this bank ownership change to detect same-system restores.
  // Ordinary gate travel changes bank entries, not the owning map.
  if (!arrivalHold || arrivalOwner !== ctx || arrivalSystem !== ctx.world.currentSystem
    || arrivalBanks !== ctx.world.recordBanks) captureArrivalHold(ctx);
}

/** Units of `commodity` that are BOTH still aboard and arrived with the ship.
 * Clamped to the live hold, so a wholesale hold swap (hangar, restore, rewind)
 * can never leave the manifest promising more than the ship is carrying. */
function arrivedUnits(ctx, commodity) {
  ensureArrivalHold(ctx);
  const have = holdUnits(ctx, commodity);
  const n = arrivalHold.get(commodity);
  return Math.min(have, Number.isFinite(n) && n > 0 ? n : 0);
}

/** Spend the arrival manifest as goods leave the hold, whatever took them. */
function spendArrivedUnits(ctx, commodity, units) {
  ensureArrivalHold(ctx);
  if (!(units > 0)) return;
  const have = arrivalHold.get(commodity);
  if (!Number.isFinite(have) || have <= 0) return;
  const left = have - units;
  if (left > 0) arrivalHold.set(commodity, left);
  else arrivalHold.delete(commodity);
}

export function removeCargo(ctx, commodity, units) {
  if (commodity === 'survivor') return;
  spendArrivedUnits(ctx, commodity, units);
  let left = units;
  for (let i = 0; i < ctx.cargo.length && left > 0; i++) {
    const c = ctx.cargo[i];
    if (isSurvivorCargo(c) || c.commodity !== commodity) continue;
    const take = Math.min(c.units, left);
    c.units -= take;
    left -= take;
    if (c.units <= 0) {
      ctx.cargo.splice(i, 1);
      i -= 1;
    }
  }
}
export function priceOf(ctx, key) {
  if (key === 'survivor') return 0;
  if (isDataCommodity(key)) return 0;
  if (!isMarketCommodity(key)) return ctx.world?.prices?.[key] ?? 0;
  return ctx.world.prices[key] ?? COMMODITIES[key].base;
}
/** True for a record that can carry the faction-level ace contract. */
function isAceRecord(rec) {
  return !!rec && (rec.role === 'ace' || rec.classKey === 'ace');
}
function isLiveRecord(rec) {
  // Issue #269: a crew-gone derelict is a wreck in the lane, not a flying Gun.
  // Dead, captured and derelict all fail the "living" test; the derelict record
  // still resolves to its terminal state later.
  return !!rec && rec.state !== 'dead' && rec.state !== 'captured' && rec.state !== 'derelict';
}
/**
 * Issue #269 / #380: the living Named Gun the ace posting should name, or null
 * when none flies. Only real ace records qualify. Order: the current system's
 * bank (a local Named Gun such as Sister Vane), then the authored ace home,
 * then any other generated bank, and finally the authored default while the
 * home bank has never been generated. A dead, captured or derelict bearer is
 * skipped, so a defeated ace can never keep the posting.
 *
 * Issue #380: when `targetName` is supplied (resolving a specific job target),
 * only living ace records carrying that name match; if multiple living bearers
 * of the same name exist across banks, a bearer matching `expectedReward`
 * wins, else the highest-bounty / newest bearer wins.
 */
function liveAceRecord(ctx, targetName = null, expectedReward = null) {
  const banks = ctx.world.recordBanks ?? {};
  const currentId = ctx.world.currentSystem;
  const homeId = aceHomeSystem(ctx);
  const wantName = typeof targetName === 'string' && targetName.length > 0 ? targetName : null;
  const wantReward = typeof expectedReward === 'number' && Number.isFinite(expectedReward) && expectedReward > 0
    ? expectedReward : null;
  if (wantName) {
    const orderedBanks = [];
    const seenBanks = new Set();
    const pushBank = (bank) => {
      if (Array.isArray(bank) && !seenBanks.has(bank)) {
        seenBanks.add(bank);
        orderedBanks.push(bank);
      }
    };
    pushBank(ctx.world.records);
    pushBank(banks[homeId]);
    for (const sysId of Object.keys(banks).sort()) {
      if (sysId === currentId || sysId === homeId) continue;
      pushBank(banks[sysId]);
    }
    const matches = [];
    for (const bank of orderedBanks) {
      for (let i = bank.length - 1; i >= 0; i--) {
        const r = bank[i];
        if (r && r.name === wantName && isAceRecord(r) && isLiveRecord(r)) matches.push(r);
      }
    }
    if (matches.length > 0) {
      if (wantReward !== null) {
        const exact = matches.find((r) => Math.round(r.bounty) === Math.round(wantReward));
        if (exact) return exact;
      }
      let best = matches[0];
      for (let i = 1; i < matches.length; i++) {
        const cand = matches[i];
        if ((cand.bounty ?? 0) > (best.bounty ?? 0)) best = cand;
      }
      return best;
    }
    if (!Array.isArray(banks[homeId]) && wantName === DEFAULT_ACE_NAME) {
      return { name: DEFAULT_ACE_NAME, bounty: DEFAULT_ACE_BOUNTY, system: homeId };
    }
    return null;
  }
  const firstLive = (bank) => {
    if (!Array.isArray(bank)) return null;
    for (let i = bank.length - 1; i >= 0; i--) {
      const r = bank[i];
      if (isAceRecord(r) && isLiveRecord(r)) return r;
    }
    return null;
  };
  const current = firstLive(ctx.world.records);
  if (current) return current;
  const home = firstLive(banks[homeId]);
  if (home) return home;
  for (const sysId of Object.keys(banks).sort()) {
    if (sysId === currentId || sysId === homeId) continue;
    const rec = firstLive(banks[sysId]);
    if (rec) return rec;
  }
  // The authored ace home has never been generated: its default ace still
  // flies there, so the contract can name him before the player visits.
  if (!Array.isArray(banks[homeId])) {
    return { name: DEFAULT_ACE_NAME, bounty: DEFAULT_ACE_BOUNTY, system: homeId };
  }
  return null;
}
/**
 * Issue #269 follow-up: resolve the record an ace claim names. The name is a
 * mantle (lineage reuses it), so the CURRENT bearer wins — a living same-name
 * ace is returned even while it flies, so a stale kill of a dead predecessor
 * cannot settle the living successor's contract. Only when no same-name ace is
 * live does the newest dead/captured/derelict one resolve the claim (a derelict
 * is a crew-gone wreck, not a flying bearer). A legacy save
 * (pre-#269) could carry an ordinary pirate's name on the ace row; ace records
 * win by name, then the ordinary-pirate record keeps that agreement payable.
 * Current bank first, then any generated bank (a defeated ace can have migrated
 * with the escape rules).
 */
function findClaimableRecord(ctx, target) {
  const targetName = typeof target === 'string' ? target : '';
  if (!targetName) return null;
  const banks = [];
  if (Array.isArray(ctx.world.records)) banks.push(ctx.world.records);
  const recordBanks = ctx.world.recordBanks ?? {};
  for (const sysId of Object.keys(recordBanks).sort()) {
    if (sysId === ctx.world.currentSystem) continue;
    if (Array.isArray(recordBanks[sysId])) banks.push(recordBanks[sysId]);
  }
  // Records are appended when they spawn, so a backwards scan finds the newest
  // bearer of a reused name.
  const newest = (aceOnly, wantLive) => {
    for (const bank of banks) {
      for (let i = bank.length - 1; i >= 0; i--) {
        const r = bank[i];
        if (!r || r.name !== targetName) continue;
        if (isAceRecord(r) !== aceOnly) continue;
        if (isLiveRecord(r) === wantLive) return r;
      }
    }
    return null;
  };
  // Ace records win: a live bearer blocks settlement (it has not died yet),
  // a dead bearer settles it. A legacy pirate name resolves only when no ace
  // record carries that name.
  return newest(true, true)
    ?? newest(true, false)
    ?? newest(false, false)
    ?? newest(false, true);
}
/** The most recent recorded incident naming `name`, or null. */
function latestIncidentFor(ctx, name) {
  const incidents = ctx.world.incidents || [];
  for (let i = incidents.length - 1; i >= 0; i--) {
    const inc = incidents[i];
    if (inc && inc.name === name) return inc;
  }
  return null;
}
/** The board copy for one ace: title, detail, target and posted reward. */
function aceContractFields(ctx, ace) {
  const name = ace?.name ?? DEFAULT_ACE_NAME;
  const homeId = ace?.system ?? aceHomeSystem(ctx);
  const homeName = ctx.systems?.[homeId]?.name ?? 'Freehold Drift';
  const reward = Number.isFinite(ace?.bounty) ? ace.bounty : DEFAULT_ACE_BOUNTY;
  return {
    name,
    reward,
    homeId,
    title: `Bounty: ${name}`,
    // Issue #314: the ace claim is kill-only — a Named Gun's surrender is
    // never taken as a capture, so the card states the exception up front.
    detail: `${name} flies an ace frame and bleeds the lanes of ${homeName} dry. The Compact pays on confirmation of the kill — a Named Gun's surrender is never taken as a capture, so only a kill closes this claim.`,
  };
}
/** A system whose def flies tradesRestricted trades restricted components openly (§16). */
function stationAlwaysTradesRestricted(ctx) {
  return ctx.systems?.[ctx.world.currentSystem]?.tradesRestricted === true;
}
/** Per-faction open-trade Market note for `tradesRestricted: true` docks (#450). */
export function openTradeMarketNote(faction) {
  switch (faction) {
    case 'veridian':
      return 'Restricted components trade openly here — Veridian Combine patent hardware, licensed across the counter. No lockers, no questions.';
    case 'gilded':
      return 'Restricted components trade openly at the auction floor — catalogued and cleared at the counter without a locker.';
    case 'redledger':
      return 'Restricted components trade openly on Ledger floors — tallied at the counter with terms and receipts, no locker required.';
    case 'independent':
      return 'Restricted components trade openly on this rim dock — bought and sold across the counter with no locker gate.';
    case 'hollow':
      return 'Restricted components trade openly out here — core customs do not reach this dock, so the counter stays open.';
    default:
      return 'Restricted components trade openly at this dock — cleared across the counter without a locker.';
  }
}
/** Per-faction open-trade Bar hint for `tradesRestricted: true` docks (#450). */
export function openTradeBarHint(faction) {
  switch (faction) {
    case 'veridian':
      return 'A quiet word from the bartender: Combine patent hardware moves across the counter here, licensed and logged. The Combine asks nothing because the Combine already holds the registry.';
    case 'gilded':
      return 'A quiet word from the bartender: the Chain catalogues restricted hardware on the open floor. Pay the house fee, keep the seal intact, and no one asks where it came from.';
    case 'redledger':
      return 'A quiet word from the bartender: the Ledger clears restricted hardware right at the counter. Every part gets a tally mark and a receipt; provenance is your own business.';
    case 'independent':
      return 'A quiet word from the bartender: out on an independent rim berth, restricted hardware changes hands across the open counter. Core customs do not run this floor.';
    case 'hollow':
      return 'A quiet word from the bartender: core registries end before the Reach. Restricted hardware moves quietly across the open counter here.';
    default:
      return 'A quiet word from the bartender: restricted hardware moves across the open counter here, no locker needed.';
  }
}

/** Authored system & named hub dockside bar names (#477). */
export const BAR_NAMES_BY_SYSTEM = Object.freeze({
  freehold: 'THE SODIUM LAMP',
  veridian: 'THE GLASS CONCOURSE',
  redmarch: 'THE COPPER TALLY',
  hollowreach: 'THE SHUTTERED LANTERN',
  hush: 'THE LISTENING ROOM',
  verge: 'THE COLD LANTERN',
  veil: 'THE PHASE WELL',
  lastbeacon: 'THE ARC LAMP',
  as_census: 'THE TENTH FACET',
  as_archive: 'THE REPORT GALLERY',
  fx_bastion: 'THE HARD LINE',
  gc_auction: 'THE IVORY SALON',
  blackstation: 'THE DEAD RECKONING',
  stolenwomb: 'THE SANCTUARY HOLLOW',
});

/** Per-faction dockside bar names for all 12 FACTIONS (#477). */
export const BAR_NAMES_BY_FACTION = Object.freeze({
  freehold: 'THE COMMON HEARTH',
  veridian: 'THE SURVEY LOUNGE',
  redledger: 'THE IRON RECEIPT',
  hollow: 'THE DUSK WATCH',
  independent: 'THE SECOND HAND',
  ferrous: 'THE BRASS MESS',
  gilded: 'THE TURQUOISE PARLOR',
  beautiful: 'THE BREATHING GROVE',
  congregation: 'THE AMBER NAVE',
  assembly: 'THE BUS CANTEEN',
  lamplighter: 'THE CABLE REEL',
  unknowables: 'THE LATTICE EXCHANGE',
});

const DEFAULT_BAR_NAME = 'THE DOCKSIDE TAP';

/**
 * Pure, deterministic, prototype-safe dockside bar name lookup (#477).
 * Preserves THE SODIUM LAMP at `freehold` and THE GLASS CONCOURSE at `veridian`,
 * gives every other authored hub and all 12 FACTIONS a distinct lore-fitting
 * name, and uses zero Math.random() draws.
 */
export function docksideBarName(systemId, faction) {
  if (typeof systemId === 'string' && Object.hasOwn(BAR_NAMES_BY_SYSTEM, systemId)) {
    return BAR_NAMES_BY_SYSTEM[systemId];
  }
  const resolvedFaction = (typeof faction === 'string' && Object.hasOwn(BAR_NAMES_BY_FACTION, faction))
    ? faction
    : (typeof systemId === 'string' && Object.hasOwn(SYSTEMS, systemId) ? SYSTEMS[systemId]?.faction : null);
  if (typeof resolvedFaction === 'string' && Object.hasOwn(BAR_NAMES_BY_FACTION, resolvedFaction)) {
    return BAR_NAMES_BY_FACTION[resolvedFaction];
  }
  return DEFAULT_BAR_NAME;
}
function restrictedAllowed(ctx, fenceUnlocked = false) {
  if (stationAlwaysTradesRestricted(ctx)) return true;
  if (fenceUnlocked) return true; // the fence called ahead — locker opens this session
  return ctx.world.fear >= ECON.fear.tributeOpensAt || ctx.world.reputation.freehold < RESTRICTED_REP_GATE;
}
/** The system on the other side of the primary gate (haul jobs §10.1). */
function otherSystemId(ctx, id) {
  return ctx.systems?.[id]?.gates?.[0]?.to ?? id;
}
/** Home system of the bounty ace (world.js keeps him there; §15 cast). */
function aceHomeSystem(ctx) {
  for (const key of Object.keys(ctx.systems ?? {})) {
    if (ctx.systems[key].cast?.ace) return key;
  }
  return 'freehold';
}

// ---------------------------------------------------------------- jobs ----

function makeJobs(ctx) {
  // Issue #269: seed the contract from a living ace record (or the authored
  // default while its home bank has never been generated), never from any
  // bounty-bearing record — an ordinary pirate is not the faction's ace.
  const ace = aceContractFields(ctx, liveAceRecord(ctx));
  return [
    {
      id: 'bounty-ace', kind: 'bounty', target: ace.name,
      title: ace.title,
      detail: ace.detail,
      reward: ace.reward, state: 'offered', progress: 0, need: 1,
    },
    {
      id: 'patrol-lane', kind: 'patrol',
      title: 'Patrol the lane',
      detail: `Pirates have been working the approach. Kill or drive off ${PATROL_NEED} of them and the dockmaster posts ${PATROL_REWARD} UU plus the Compact's thanks.`,
      reward: PATROL_REWARD, state: 'offered', progress: 0, need: PATROL_NEED,
    },
    // Issue 206: the unique `haul-provisions` consignment is NOT seeded any
    // more. Every board already generates a Provisions trade row for the same
    // five units, the same gate destination and the same pay, so the legacy
    // posting was a duplicate of a real row on every dock — and the weaker of
    // the two, because it carries no commodity/destSystem/deadline an agent can
    // filter on. Retired, not deleted: `kind: 'haul'` settlement stays intact
    // for an old save that is still carrying an ACCEPTED agreement.
    {
      id: 'ferry-consignment', kind: 'ferry',
      title: 'Ferry a consignment',
      detail: ferryRunDetail(FERRY_REWARD, 1),
      reward: FERRY_REWARD, state: 'offered', progress: 0, need: FERRY_UNITS,
      originSystem: null, destSystem: null, // stamped on accept (JSON-plain)
    },
  ];
}

function ensureJobs(ctx) {
  if (!Array.isArray(ctx.world.jobs)) ctx.world.jobs = [];
  if (ctx.world.jobs.length === 0) ctx.world.jobs = makeJobs(ctx);
}

/**
 * Issue #269: keep the OFFERED ace contract pointed at the living Named Gun.
 * Returns that record (or null when none flies) so the board can also decide
 * whether the offered posting exists at all.
 *
 * An ACCEPTED agreement is not silently rewritten while its named bearer still
 * flies, or while the player's kill on that name is still owed: it keeps its
 * name until it settles, so a board read between the kill and the delivery tick
 * cannot retarget the claim. Only when the named bearer is gone and nothing is
 * owed does it follow a living Named Gun, so a successor can still be claimed.
 * A legacy save's ordinary-pirate agreement is never rewritten.
 */
function refreshBountyJob(ctx) {
  const live = liveAceRecord(ctx);
  if (!live) return null; // no living Named Gun: the offered posting is withdrawn
  const fields = aceContractFields(ctx, live);
  for (const j of ctx.world.jobs) {
    if (j.id !== 'bounty-ace' || j.state === 'done') continue;
    if (j.state === 'accepted' && !acceptedAceFollows(ctx, j)) continue;
    j.target = fields.name;
    j.reward = fields.reward;
    j.title = fields.title;
    j.detail = fields.detail;
  }
  return live;
}

/** Whether an ACCEPTED ace agreement should follow the living Named Gun now. */
function acceptedAceFollows(ctx, job) {
  const rec = findClaimableRecord(ctx, job.target);
  if (!rec) return true; // nothing named resolves: follow the living ace
  if (!isAceRecord(rec)) return false; // legacy ordinary-pirate agreement: keep it payable
  if (isLiveRecord(rec)) return false; // the named bearer still flies
  // The named bearer is gone (dead, captured or a crew-gone derelict): keep
  // the agreement while the player's kill on that name is still owed, otherwise
  // let it follow a living successor.
  return latestIncidentFor(ctx, job.target)?.causer !== 'player';
}

function pirateBountyId(name) {
  return `bounty-pirate-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

/**
 * Post a bounty card for each live, priced pirate of the current system
 * (cap PIRATE_BOUNTY_CAP). Offered cards for quarries already dead or
 * captured are pulled. Claims follow the same witness rule as the ace (§8.7).
 */
/**
 * Issue #394: has a pirate record already been captured, or already surrendered
 * / yielded (either on a live instantiated hull or in its retained escape
 * snapshot)? Captured or yielded pirates are ineligible for fresh Hunt or
 * Bounty contract postings.
 */
function isRecordSurrenderedOrYielded(rec, ctx) {
  if (!rec) return true;
  if (rec.state === 'dead' || rec.state === 'captured' || rec.state === 'derelict') return true;
  const esc = rec.escape;
  if (esc && typeof esc === 'object') {
    if (esc.cond?.flags?.surrendered === true) return true;
    if (esc.condition?.surrendered === true) return true;
    if (esc.peace?.surrenderDone === true) return true;
  }
  const ships = ctx?.ships;
  if (Array.isArray(ships)) {
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (!s) continue;
      if (s.record === rec || (typeof rec.id === 'string' && rec.id && (s.id === rec.id || s.record?.id === rec.id))) {
        if (s.state?.surrendered === true || s.ai?.surrenderDone === true || s.ai?.capturedDone === true) {
          return true;
        }
      }
    }
  }
  return false;
}

function syncPirateBounties(ctx, sysId) {
  const jobs = ctx.world.jobs;
  const recs = ctx.world.records || [];
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (j.kind !== 'bounty' || !j.id.startsWith('bounty-pirate-') || j.state !== 'offered') continue;
    let live = false;
    if (!acceptedHuntClaimsName(ctx, j.target)) {
      for (const r of recs) {
        if (r.role === 'pirate' && pirateBountyId(r.name) === j.id
          && !isRecordSurrenderedOrYielded(r, ctx)) { live = true; break; }
      }
    }
    if (!live) jobs.splice(i, 1);
  }
  let posted = 0;
  for (const j of jobs) {
    if (j.kind === 'bounty' && j.id.startsWith('bounty-pirate-')
      && j.system === sysId && j.state !== 'done') posted++;
  }
  const sysName = ctx.systems?.[sysId]?.name ?? sysId;
  for (const r of recs) {
    if (posted >= PIRATE_BOUNTY_CAP) break;
    if (r.system !== sysId || r.role !== 'pirate' || !(r.bounty > 0)) continue;
    if (isRecordSurrenderedOrYielded(r, ctx)) continue;
    if (acceptedHuntClaimsName(ctx, r.name)) continue;
    const id = pirateBountyId(r.name);
    if (jobs.some((j) => j.id === id)) continue;
    jobs.push({
      id, kind: 'bounty', target: r.name, system: sysId, // home board (JSON-plain)
      title: `Bounty: ${r.name}`,
      detail: `${r.name} runs with a reaver crew and bleeds the lanes of ${sysName} dry. The Compact pays on confirmation of the kill or capture — your guns, your name on the claim. Run them down: a fleeing hull leads somewhere real, and the fight waits where it stops.`,
      reward: r.bounty || PIRATE_BOUNTY_FALLBACK,
      state: 'offered', progress: 0, need: 1,
    });
    posted++;
  }
}

/**
 * Post a recovery card while an unexpired wreck of the CURRENT system drifts
 * unsalvaged (§12.x). Same render-time sync pattern as syncPirateBounties:
 * offered cards whose wreck expired (or was never real — Witness Rule §8.7,
 * wrecks only stage from real kills) are pulled. Never posts twice for one
 * wreck id.
 */
function syncRecoveryJob(ctx, sysId) {
  const jobs = ctx.world.jobs;
  let aftermath = ctx.world.aftermath || [];
  // Pull offered cards whose wreck is gone or expired.
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (j.kind !== 'recovery' || j.state !== 'offered') continue;
    if (!recoveryWreck(ctx, j)) jobs.splice(i, 1);
  }
  // Issue #370: if no unclaimed unexpired wreck/derelict exists in sysId,
  // ask world.js for one bounded lane-wreck replenish when due.
  const hasCandidate = aftermath.some((a) => a
    && a.kind === 'wreck' && a.system === sysId && a.expiresAt > ctx.world.time
    && !jobs.some((j) => j.id === `recovery-${a.id}` && j.state !== 'offered'));
  if (!hasCandidate) {
    requestRecoveryReplenish(ctx, sysId);
    aftermath = ctx.world.aftermath || [];
  }
  // Post for the first in-system wreck with no job yet (one card at a time).
  for (const a of aftermath) {
    if (a.kind !== 'wreck' || a.system !== sysId || !(a.expiresAt > ctx.world.time)) continue;
    const id = `recovery-${a.id}`;
    if (jobs.some((j) => j.id === id)) continue;
    // Issue #148: a derelict (crew gone) posts through the same card; only
    // the words differ. Same on-ramp, same marker, same receipts.
    const derelict = typeof a.derelictId === 'string';
    const hazard = derelict ? null : recoverySiteHazardProfile(sysId, a.id);
    const wreckDetail = hazard?.tier === 'high'
      ? 'A confirmed wreck in contested space — expect hostiles guarding the site. Accept, launch, follow the Recovery pod flight marker with 2 hold units free, then return the salvaged canister to the issuing dock for payment.'
      : (hazard?.tier === 'moderate'
        ? 'A confirmed wreck along a raided lane — scavengers may be patrolling the site. Accept, launch, follow the Recovery pod flight marker with 2 hold units free, then return the salvaged canister to the issuing dock for payment.'
        : 'A confirmed wreck. Accept, launch, follow the Recovery pod flight marker with 2 hold units free, then return the salvaged canister to the issuing dock for payment. The marker expires.');
    jobs.push({
      id, kind: 'recovery', wreckId: a.id,
      title: derelict ? 'Recovery: derelict hull' : 'Recovery: wreck salvage',
      detail: derelict
        ? 'A yielded hull, crew gone, drifting unclaimed. Accept, launch, follow the Recovery pod flight marker with 2 hold units free, then return the salvaged canister to the issuing dock for payment. A salvage tug may claim it first; the marker expires.'
        : wreckDetail,
      reward: RECOVERY_REWARD, state: 'offered', progress: 0, need: 1,
      originSystem: sysId, collected: false, // JSON-plain
    });
    break;
  }
}

function clampJobPay(n) {
  const x = Math.round(n);
  if (!Number.isFinite(x) || x < 0) return 0;
  return x > PAY_QUOTED_MAX ? PAY_QUOTED_MAX : x;
}

function pickMiningCommodityExcluding(usedSet) {
  const n = MINING_ORE_KEYS.length;
  if (n === 0) return null;
  const used = usedSet && typeof usedSet.has === 'function' ? usedSet : null;
  const available = [];
  const attempts = n + 2;
  for (let i = 0; i < n && i < attempts; i++) {
    const key = MINING_ORE_KEYS[i];
    if (used && used.has(key)) continue;
    if (!Object.hasOwn(COMMODITIES, key)) continue;
    available.push(key);
  }
  if (available.length === 0) return null;
  return available[(Math.random() * available.length) | 0];
}

function pickMiningCommodity() {
  return pickMiningCommodityExcluding(null);
}

function isAuthoredMiningKey(key) {
  if (typeof key !== 'string' || !key) return false;
  for (let i = 0; i < MINING_ORE_KEYS.length; i++) {
    if (MINING_ORE_KEYS[i] === key) return true;
  }
  return false;
}

function miningSiblingCommodities(jobs, sysId, excludeSlot) {
  const used = new Set();
  if (!Array.isArray(jobs)) return used;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j.kind !== 'mining' || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    if (j.slot === excludeSlot) continue;
    if (!isAuthoredMiningKey(j.commodity)) continue;
    used.add(j.commodity);
  }
  return used;
}

function nextMiningId(jobs, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const prefix = `mine-${sysId}-`;
  let n = miningSeq;
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^(0|[1-9][0-9]*)$/.test(rest)) continue;
    const k = Number(rest);
    if (k >= n) n = k + 1;
  }
  let id = `${prefix}${n}`;
  while (jobs.some((j) => j.id === id)) {
    n += 1;
    id = `${prefix}${n}`;
  }
  miningSeq = n + 1;
  return id;
}

function miningPayBase(ctx, commodity, need) {
  return Math.round(need * priceOf(ctx, commodity) * HAUL_MARGIN);
}

function makeMiningJob(ctx, sysId, slot) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return null;
  const used = miningSiblingCommodities(jobs, sysId, slot);
  const commodity = pickMiningCommodityExcluding(used);
  if (!commodity || !Object.hasOwn(COMMODITIES, commodity)) return null;
  const id = nextMiningId(jobs, sysId);
  if (!id) return null;
  const oreName = COMMODITIES[commodity].name;
  const stationName = SYSTEMS[sysId].station?.name ?? SYSTEMS[sysId].name;
  const need = FERRY_UNITS;
  return {
    id,
    kind: 'mining',
    slot,
    originSystem: sysId,
    commodity,
    title: `Mine ${oreName}`,
    detail: `Cut reachable ${oreName} in this system's field and deliver ${need} units at ${stationName}.`,
    reward: miningPayBase(ctx, commodity, need),
    need,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + MINING_DEADLINE,
  };
}

function healOfferedMiningTwins(ctx, sysId) {
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  const live = [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j.kind !== 'mining' || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    live.push(j);
  }
  const victims = [];
  for (let a = 0; a < live.length; a++) {
    for (let b = a + 1; b < live.length; b++) {
      if (live[a].commodity !== live[b].commodity) continue;
      const ja = live[a];
      const jb = live[b];
      const aOff = ja.state === 'offered';
      const bOff = jb.state === 'offered';
      if (!aOff && !bOff) continue;
      let victim;
      if (aOff && bOff) {
        victim = ja.slot === 1 ? ja : jb.slot === 1 ? jb : jb;
      } else {
        victim = aOff ? ja : jb;
      }
      if (victim.state === 'offered' && victims.indexOf(victim) < 0) victims.push(victim);
    }
  }
  if (victims.length > 1) {
    victims.sort((x, y) => (y.slot === 1) - (x.slot === 1));
  }
  const cap = MINING_SLOTS_PER_SYSTEM;
  for (let i = 0; i < victims.length && i < cap; i++) {
    if (victims[i].state !== 'offered') continue;
    replaceMiningJob(ctx, victims[i]);
  }
}

function jobSlotOf(job) {
  if (!job || typeof job !== 'object' || !Object.hasOwn(job, 'slot')) return null;
  if (job.slot === 1) return 1;
  if (job.slot === 0) return 0;
  // Issue #236: slot 2 exists for the EXACT courier-shadow subtype and for
  // nothing else in espionage, so an old or stuffed espionage row with slot 2
  // still has no slot at all.
  if (job.slot === COURIER_SHADOW.slot && isShadowJob(job)) return COURIER_SHADOW.slot;
  // Issue #473: multi-landmark origins (> 2 landmarks, e.g. `hush` -> `th_veil`)
  // index explore slots 2..N-1 while keeping max EXPLORE_SLOTS_PER_SYSTEM (2)
  // concurrent postings on the board.
  if (job.kind === 'explore' && Number.isInteger(job.slot) && job.slot >= 2
    && isExploreSlotValid(null, job.originSystem, job.slot)) {
    return job.slot;
  }
  return null;
}

function jobSlotTaken(jobs, origin, slot, kind) {
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== kind || j.originSystem !== origin || j.slot !== slot) continue;
    if (j.state === 'offered' || j.state === 'accepted') return true;
  }
  return false;
}
// Shared slot mechanics keep board maintenance identical across job families.
function detachJobSlot(ctx, job, kind) {
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return null;
  const origin = job.originSystem;
  const slot = jobSlotOf(job);
  const idx = jobs.indexOf(job);
  if (idx >= 0) jobs.splice(idx, 1);
  if (slot == null || !Object.hasOwn(SYSTEMS, origin) || jobSlotTaken(jobs, origin, slot, kind)) return null;
  return slot;
}
function syncJobSlots(ctx, sysId, kind, cap, make, canMake = null) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  const used = new Set();
  let count = 0;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== kind || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    count += 1;
    if (j.slot === 0 || j.slot === 1) used.add(j.slot);
  }
  while (count < cap) {
    const slot = used.has(0) ? 1 : 0;
    if (canMake && !canMake(ctx, sysId, slot)) break;
    const job = make(ctx, sysId, slot);
    if (!job) break;
    jobs.push(job);
    used.add(slot);
    count += 1;
  }
}

function syncMiningJobs(ctx, sysId) {
  syncJobSlots(ctx, sysId, 'mining', MINING_SLOTS_PER_SYSTEM, makeMiningJob);
  if (Object.hasOwn(SYSTEMS, sysId) && Array.isArray(ctx.world.jobs)) healOfferedMiningTwins(ctx, sysId);
}





/** Splice a mining row and push a fresh offered card for the same origin+slot. */
function replaceMiningJob(ctx, job) {
  const slot = detachJobSlot(ctx, job, 'mining');
  if (slot == null) return;
  const jobs = ctx.world.jobs;
  const origin = job.originSystem;
  const next = makeMiningJob(ctx, origin, slot);
  if (next) jobs.push(next);
}

function miningOreName(job) {
  return Object.hasOwn(COMMODITIES, job.commodity) ? COMMODITIES[job.commodity].name : 'ore';
}

function miningStationName(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  return SYSTEMS[sysId].station?.name ?? SYSTEMS[sysId].name;
}

/** Remaining time for a mining card. Missing/non-finite deadline → empty (fail closed). */
function miningTimeLeftLabel(ctx, job) {
  const deadline = job.deadline;
  const now = ctx.world.time;
  if (!Number.isFinite(deadline) || !Number.isFinite(now)) return '';
  const left = deadline - now;
  if (!Number.isFinite(left)) return '';
  const sec = left > 0 ? Math.floor(left) : 0;
  if (sec < 120) return `${sec}s left`;
  return `${Math.floor(sec / 60)}m left`;
}

function maybeRefreshJobsBoard(ctx, ui, render) {
  if (!ctx.flags.docked || typeof render !== 'function' || !ui) return;
  if (ui.level === 2 && ui.service === 'jobs') render();
}

function uniqueFourId(id) {
  return id === 'bounty-ace' || id === 'patrol-lane'
    || id === 'haul-provisions' || id === 'ferry-consignment';
}

/**
 * Issue 206: the retired legacy consignment id. `makeJobs` no longer seeds it,
 * so the only row that can ever carry it is one restored from an older save.
 *
 * An ACCEPTED legacy row is a live agreement the player already paid into: it
 * keeps its board card, its named destination, its accept-time quote and its
 * payout untouched. Any other state — an `offered` posting that was never taken,
 * or a `done` one already paid — is stale paper: it never posts on a board again
 * and can never be accepted. `uniqueFourId`, the persist/handle plumbing and the
 * save contract are deliberately unchanged, so a legacy row still survives a
 * save/load round trip while it is being flown.
 */
const RETIRED_HAUL_ID = 'haul-provisions';
function retiredHaulRow(job) {
  return !!job && job.id === RETIRED_HAUL_ID;
}

function persistJobById(list, id) {
  if (!Array.isArray(list) || typeof id !== 'string' || !id) return null;
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id === id) return list[i];
  }
  return null;
}

function uniqueHaulIsOpen(jobs) {
  if (!Array.isArray(jobs)) return false;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j && j.id === 'haul-provisions' && j.kind === 'haul' && j.state === 'accepted') return true;
  }
  return false;
}

function destPayHeldForUniqueHaul(ctx, ui, jobs) {
  return uniqueHaulIsOpen(jobs) || ui?.uniqueHaulPaid === true;
}

// Issue 181: the blanket settlement compatibility fence above no longer decides
// whether an ordinary trade or passenger delivery settles — it used to hold the
// whole berth, before AND after the unique haul paid, so four deliveries for the
// dock the player was standing in needed a relaunch. What the unique consignment
// actually needs is narrower: it is quoted on five Provisions it must carry to
// its named dock, so an ordinary trade row for Provisions must not spend them
// while that agreement is open. Nothing else is reserved. Refined metals,
// parties and every other delivery for this dock settle in the same berth.
function uniqueHaulReserved(jobs, commodity) {
  return commodity === 'provisions' && uniqueHaulIsOpen(jobs) ? HAUL_UNITS : 0;
}

// Issue 182/#479: units that this agreement may actually spend — aboard AND
// arrived with the ship, less anything the unique consignment (issue 181) or
// collected recovery salvage canisters (issue #479) still reserve.
function recoveryReserved(ctx, commodity) {
  return commodity === RECOVERY_COMMODITY ? recoveryConsignedUnits(ctx) : 0;
}
function deliverableUnits(ctx, jobs, commodity) {
  return Math.max(0, arrivedUnits(ctx, commodity) - uniqueHaulReserved(jobs, commodity) - recoveryReserved(ctx, commodity));
}

/** Issue 182: the one bounded desk line for "you bought these here".
 * The goods ARE in the hold and the berth is the named dock, but they did not
 * arrive with the ship, so the run was never made. The throttled delivery tick
 * runs twice a second, so each agreement says this once per berth visit. */
let arrivalNoticePending = false;
function noteArrivalShort(ui, job, commodity) {
  if (!ui || !job || typeof job.id !== 'string') return false;
  if (!(ui.arrivalNotices instanceof Set)) ui.arrivalNotices = new Set();
  if (ui.arrivalNotices.has(job.id)) return false;
  ui.arrivalNotices.add(job.id);
  const name = Object.hasOwn(COMMODITIES, commodity) ? COMMODITIES[commodity].name : 'The cargo';
  ui.notice = `Delivery unpaid — ${name} must arrive with the ship. Dockside stock bought here does not fill the run.`;
  arrivalNoticePending = true;
  return true;
}

// The one bounded reason an otherwise eligible trade delivery has not paid: the
// units are aboard, but they are the unique consignment's. It is a property of
// the hold, not of a berth, so the row carries the same reason at its own dock,
// at the origin and in transit. Derived on every read, so nothing stale is
// persisted or drawn once the consignment settles.
function tradeReserveHold(ctx, jobs, job) {
  if (!job || job.kind !== 'trade' || job.state !== 'accepted') return null;
  const commodity = job.commodity;
  if (!isTradeCommodity(commodity)) return null;
  const reserved = uniqueHaulReserved(jobs, commodity);
  if (reserved <= 0) return null;
  const need = job.need;
  if (!Number.isInteger(need)) return null;
  const have = holdUnits(ctx, commodity);
  if (have < need || have - reserved >= need) return null;
  return `held — ${reserved} ${COMMODITIES[commodity].name} are committed to the unique consignment`;
}

function isTradeCommodity(key) {
  if (typeof key !== 'string') return false;
  if (!Object.hasOwn(COMMODITIES, key)) return false;
  if (COMMODITIES[key].bulk !== true) return false;
  if (key === 'livingRock') return false;
  return true;
}

function tradeTwin(ctx, origin, commodity, skip, dest = skip?.destSystem) {
  const hops = dest && postingHopsOk(origin, dest) ? postingHops(origin, dest) : 1;
  const pay = jobPayFor(ctx, origin, Math.round(tradePayBase(ctx, commodity, HAUL_UNITS) * hopPayMult(hops)));
  return ctx.world.jobs.some(j => j !== skip && j.kind === 'trade'
    && j.originSystem === origin && j.commodity === commodity && j.need === HAUL_UNITS
    && (j.state === 'offered' || (j.state === 'accepted'
      && (!dest || j.destSystem === dest) && j.payQuoted === pay)));
}

function pickTradeCommodity(ctx, origin) {
  // Keep the authored weights among eligible cargo; a repeat RNG roll must
  // not re-create the sibling's identical delivery agreement.
  const available = TRADE_SEED.filter(key => !tradeTwin(ctx, origin, key));
  return available.length ? available[(Math.random() * available.length) | 0] : null;
}

function nextTradeId(jobs, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const prefix = `trade-${sysId}-`;
  let n = tradeSeq;
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^(0|[1-9][0-9]*)$/.test(rest)) continue;
    const k = Number(rest);
    if (k >= n) n = k + 1;
  }
  let id = `${prefix}${n}`;
  while (jobs.some((j) => j.id === id)) {
    n += 1;
    id = `${prefix}${n}`;
  }
  tradeSeq = n + 1;
  return id;
}

function tradePayBase(ctx, commodity, need) {
  return Math.round(need * priceOf(ctx, commodity) * HAUL_MARGIN);
}

function tradeDestId(ctx, origin) {
  if (!Object.hasOwn(SYSTEMS, origin)) return null;
  const primary = otherSystemId(ctx, origin);
  if (primary && primary !== origin && Object.hasOwn(SYSTEMS, primary)) return primary;
  const near = nearRunDests(origin);
  return near.length ? near[0] : null;
}

function canOfferDest(ctx, dest) {
  if (typeof dest !== 'string' || !Object.hasOwn(SYSTEMS, dest)) return false;
  return !destJumpRefused(dest, ctx?.world?.reputation);
}

function usedNearDests(ctx, origin, kind = null, skip = null) {
  const used = new Set();
  const jobs = ctx?.world?.jobs;
  if (!Array.isArray(jobs)) return used;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j === skip || (j.state !== 'offered' && j.state !== 'accepted')) continue;
    if (j.originSystem !== origin) continue;
    if (kind ? j.kind !== kind : (j.kind !== 'trade' && j.kind !== 'passenger')) continue;
    if (j.destSystem && postingHops(origin, j.destSystem) === 1) used.add(j.destSystem);
  }
  return used;
}

function boardHasHubNear(ctx, origin, skip = null) {
  const hubs = hubRunDests(origin);
  if (!hubs.length) return false;
  const hubSet = new Set(hubs);
  const jobs = ctx?.world?.jobs;
  if (!Array.isArray(jobs)) return false;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || j === skip || (j.state !== 'offered' && j.state !== 'accepted')) continue;
    if (j.originSystem !== origin) continue;
    if (j.kind !== 'trade' && j.kind !== 'passenger') continue;
    if (hubSet.has(j.destSystem)) return true;
  }
  return false;
}

/**
 * Pick one direct 1-jump destination across all outbound `gates[]` and
 * `hub.routes[]` links, diversifying sibling postings and avoiding standing-
 * refused destinations when alternatives exist.
 */
function pickNearRunDest(ctx, origin, opts = null) {
  const near = nearRunDests(origin);
  if (!near.length) return tradeDestId(ctx, origin);
  let pool = near.filter((id) => canOfferDest(ctx, id));
  if (!pool.length) pool = near;
  if (opts?.preferHub) {
    const hubs = hubRunDests(origin);
    if (hubs.length) {
      const hubSet = new Set(hubs);
      const hubPool = pool.filter((id) => hubSet.has(id));
      if (hubPool.length) pool = hubPool;
    }
  }
  const exclude = opts?.exclude;
  if (exclude && typeof exclude.has === 'function') {
    const fresh = pool.filter((id) => !exclude.has(id));
    if (fresh.length) pool = fresh;
  }
  return pool[(Math.random() * pool.length) | 0];
}

function tradeStationName(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  return formatStationSystem(sysId, SYSTEMS[sysId].station?.name ?? SYSTEMS[sysId].name);
}

function tradeCommodityName(key) {
  return isTradeCommodity(key) ? COMMODITIES[key].name : 'cargo';
}

function makeTradeJob(ctx, sysId, slot) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const dest = pickNearRunDest(ctx, sysId, { exclude: usedNearDests(ctx, sysId, 'trade') });
  if (!dest) return null;
  const commodity = pickTradeCommodity(ctx, sysId);
  if (!commodity) return null;
  const id = nextTradeId(ctx.world.jobs, sysId);
  if (!id) return null;
  const name = COMMODITIES[commodity].name;
  const destName = tradeStationName(dest) ?? 'the far station';
  const need = HAUL_UNITS;
  const hops = postingHops(sysId, dest);
  return {
    id,
    kind: 'trade',
    slot,
    originSystem: sysId,
    destSystem: dest,
    commodity,
    title: `Haul ${name}`,
    detail: tradeRunDetail(need, name, destName, hops),
    reward: Math.round(tradePayBase(ctx, commodity, need) * hopPayMult(hops)),
    need,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + MINING_DEADLINE * hopSpanMult(hops),
  };
}

function syncTradeJobs(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId) || !tradeDestId(ctx, sysId)) return;
  // Old offered twins can be replaced; accepted quotes are agreements.
  for (const j of ctx.world.jobs.slice()) {
    if (j.kind === 'trade' && j.originSystem === sysId && j.state === 'offered'
      && tradeTwin(ctx, sysId, j.commodity, j)) replaceTradeJob(ctx, j);
  }
  syncJobSlots(ctx, sysId, 'trade', TRADE_SLOTS_PER_SYSTEM, makeTradeJob);
}





/** Splice a trade row and push a fresh offered card for the same origin+slot. */
function replaceTradeJob(ctx, job) {
  const slot = detachJobSlot(ctx, job, 'trade');
  if (slot == null) return;
  const jobs = ctx.world.jobs;
  const origin = job.originSystem;
  if (!tradeDestId(ctx, origin)) return;
  const next = makeTradeJob(ctx, origin, slot);
  if (next) jobs.push(next);
}

function huntDisplayName(raw) {
  if (typeof raw !== 'string') return '';
  return stripControlChars(raw).trim().slice(0, NAME_MAX);
}

function isNamedGunName(name) {
  if (typeof name !== 'string' || !name) return false;
  if (name === ACES.hunter.name || name === ACES.illyx.name) return true;
  const names = NAMED_GUNS.aspirants?.names;
  if (!Array.isArray(names)) return false;
  for (let i = 0; i < names.length; i++) {
    if (names[i] === name) return true;
  }
  return false;
}

function huntIdOrigin(job) {
  if (typeof job?.id !== 'string') return null;
  const parts = job.id.split('-');
  if (parts.length !== 3 || parts[0] !== 'hunt') return null;
  const sysId = parts[1];
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  return sysId;
}

function huntBank(ctx, origin) {
  const banks = ctx.world.recordBanks;
  if (banks && typeof banks === 'object' && !Array.isArray(banks)
    && Object.hasOwn(banks, origin) && Array.isArray(banks[origin])) {
    return banks[origin];
  }
  if (ctx.world.currentSystem === origin && Array.isArray(ctx.world.records)) {
    return ctx.world.records;
  }
  return null;
}

function huntRecordInBank(bank, recordId) {
  if (!Array.isArray(bank) || typeof recordId !== 'string') return null;
  for (let i = 0; i < bank.length; i++) {
    const rec = bank[i];
    if (rec && rec.id === recordId) return rec;
  }
  return null;
}

function resolveHuntRecord(ctx, job) {
  const origin = huntIdOrigin(job);
  if (!origin || job.originSystem !== origin) return null;
  if (typeof job.recordId !== 'string' || !HUNT_RECORD_ID.test(job.recordId)) return null;
  const rec = huntRecordInBank(huntBank(ctx, origin), job.recordId);
  if (!rec) return null;
  if (rec.role !== 'pirate' || rec.system !== origin) return null;
  if (rec.role === 'ace' || rec.classKey === 'ace') return null;
  return rec;
}

function huntCardName(ctx, job) {
  const rec = resolveHuntRecord(ctx, job);
  let name = huntDisplayName(rec && rec.name);
  if (!name) name = huntDisplayName(job.target);
  if (!name || HUNT_RECORD_ID.test(name)) return HUNT_FALLBACK_NAME;
  return name;
}

function isEligibleHuntQuarry(rec, origin, boundIds, ctx) {
  if (!rec || rec.role !== 'pirate') return false;
  if (rec.classKey === 'ace' || rec.role === 'ace') return false;
  if (rec.system !== origin) return false;
  if (isRecordSurrenderedOrYielded(rec, ctx)) return false;
  if (typeof rec.id !== 'string' || !HUNT_RECORD_ID.test(rec.id)) return false;
  const name = huntDisplayName(rec.name);
  if (!name) return false;
  if (isNamedGunName(rec.name) || isNamedGunName(name)) return false;
  if (boundIds && boundIds.has(rec.id)) return false;
  if (!(rec.bounty > 0)) return false;
  return true;
}

function huntBoundRecordIds(jobs, origin, skipJob, bank) {
  const bound = new Set();
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j === skipJob || !j) continue;
    if (j.kind === 'hunt' && j.originSystem === origin) {
      if (j.state !== 'offered' && j.state !== 'accepted') continue;
      if (typeof j.recordId === 'string' && j.recordId) bound.add(j.recordId);
      continue;
    }
    // Issue #394: a pirate record already bound to an ACCEPTED pirate bounty is
    // excluded from fresh hunt postings so the board does not repost a kill-only
    // hunt on a target the player is actively hunting/capturing on a bounty.
    if (j.kind === 'bounty' && j.state === 'accepted'
      && typeof j.id === 'string' && j.id.startsWith('bounty-pirate-')
      && Array.isArray(bank)) {
      for (let k = 0; k < bank.length; k++) {
        const r = bank[k];
        if (r && r.role === 'pirate' && r.name === j.target && typeof r.id === 'string' && r.id) {
          bound.add(r.id);
        }
      }
    }
  }
  return bound;
}

function pickHuntQuarry(bank, origin, boundIds, ctx) {
  if (!Array.isArray(bank)) return null;
  for (let i = 0; i < bank.length; i++) {
    if (isEligibleHuntQuarry(bank[i], origin, boundIds, ctx)) return bank[i];
  }
  return null;
}

function nextHuntId(jobs, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const prefix = `hunt-${sysId}-`;
  let n = huntSeq;
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^(0|[1-9][0-9]*)$/.test(rest)) continue;
    const k = Number(rest);
    if (k >= n) n = k + 1;
  }
  let id = `${prefix}${n}`;
  while (jobs.some((j) => j.id === id)) {
    n += 1;
    id = `${prefix}${n}`;
  }
  huntSeq = n + 1;
  return id;
}

/**
 * Issue #272: the quarry's danger tier, read off the record the board binds.
 * A hardened cutter (HUNT_HARD_BOUNTY_AT or above, or a stamped veteran
 * reaver from the world's replenish) posts a higher pay line and a fair warn-
 * ing, so danger scales with what the contract pays. Purely descriptive —
 * the hull behind the tier is the record itself; nothing here rewrites it.
 */
function huntTierOf(rec) {
  if (rec && ((Object.hasOwn(rec, 'reaverTier') && rec.reaverTier === 'veteran')
    || (Object.hasOwn(rec, 'bounty') && typeof rec.bounty === 'number'
      && Number.isFinite(rec.bounty) && rec.bounty >= HUNT_HARD_BOUNTY_AT))) return 'hard';
  return 'standard';
}

/**
 * Issue #271: the People desk's fresher sighting for a live local hunt: the
 * same static lane phrase as the card, plus a coarse freshness bucket read off
 * the record's own lane progress. No timestamp, no coordinate, no live handle.
 * Null when no offered/accepted hunt here binds a living quarry — the caller
 * falls through to the ordinary rumor.
 */
function huntSightingLine(ctx, sysId) {
  try {
    const jobs = ctx.world.jobs;
    if (!Array.isArray(jobs)) return null;
    let picked = null;
    let pickedRec = null;
    for (const j of jobs) {
      if (!j || j.kind !== 'hunt' || j.originSystem !== sysId) continue;
      if (j.state !== 'offered' && j.state !== 'accepted') continue;
      const rec = resolveHuntRecord(ctx, j);
      if (!rec || rec.state === 'dead' || rec.state === 'captured' || rec.state === 'derelict') continue;
      picked = j;
      pickedRec = rec;
      if (j.state === 'accepted') break; // the contract you are flying answers first
    }
    if (!picked || !pickedRec) return null;
    const haunt = huntHauntPhrase(ctx, sysId, pickedRec);
    if (!haunt) return null;
    const name = huntDisplayName(pickedRec.name) || HUNT_FALLBACK_NAME;
    const leg = Number.isFinite(pickedRec.legT) ? pickedRec.legT : 0;
    const freshness = leg < 0.34 ? 'recently' : leg < 0.8 ? 'a while back' : 'some days ago';
    return `${name}? ${haunt} — someone traded that way ${freshness}.`;
  } catch {
    return null;
  }
}

/**
 * Issue #271: the STATIC lane phrase a hunt card and the People desk quote as
 * the quarry's haunt — derived from the record's own route waypoints against
 * the system's authored geography, the same "route geometry off a sheet, not a
 * sighting" law the #239 flight-plan brief runs under. No live position, no
 * handle, no arrival time, no coordinate: the phrase names one of the three
 * places a cast pirate's authored lane actually touches (the station–gate
 * lane, the ore field, or a gate), and every name it prints comes from
 * SYSTEMS/AUTHORED copy, stripped and bounded like every other job string.
 * Unknown geometry fails open to the old "haunts the lanes" wording.
 */
function huntHauntPhrase(ctx, sysId, rec) {
  try {
    const def = SYSTEMS[sysId];
    if (!def || !rec || !Array.isArray(rec.route) || rec.route.length === 0) return null;
    const vec = (p) => {
      if (!p || (typeof p !== 'object' && !Array.isArray(p))) return null;
      const x = Number.isFinite(p.x) ? p.x : (Array.isArray(p) ? p[0] : NaN);
      const y = Number.isFinite(p.y) ? p.y : (Array.isArray(p) ? p[1] : NaN);
      const z = Number.isFinite(p.z) ? p.z : (Array.isArray(p) ? p[2] : NaN);
      return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z) ? { x, y, z } : null;
    };
    const wps = rec.route.map(vec).filter(Boolean);
    if (wps.length === 0) return null;
    const sp = Array.isArray(def.station?.position) ? vec(def.station.position) : null;
    if (!sp) return null;
    const dist2 = (a, b) => {
      const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
      return dx * dx + dy * dy + dz * dz;
    };
    const stationName = def.station?.name ?? def.name;
    // A gate waypoint: any authored gate ring the route touches.
    const gates = Array.isArray(def.gates) ? def.gates : [];
    const field = def.field && Array.isArray(def.field.center) ? def.field : null;
    const fieldPos = field ? vec(field.center) : null;
    const nearField = fieldPos && field && Number.isFinite(field.radius)
      ? wps.some((w) => dist2(w, fieldPos) <= field.radius * field.radius)
      : false;
    if (nearField) {
      const fieldName = def.field?.name;
      if (typeof fieldName === 'string' && fieldName) return `holding near the ${fieldName}`;
      return 'holding near the ore field';
    }
    const nearGate = gates.some((g) => {
      const gp = vec(g?.position);
      return gp && wps.some((w) => dist2(w, gp) <= 150 * 150);
    });
    if (nearGate) {
      const tos = gates.map((g) => g?.to).filter((t) => typeof t === 'string' && Object.hasOwn(SYSTEMS, t));
      const destName = tos.length === 1 ? (SYSTEMS[tos[0]].name ?? '') : '';
      return destName ? `seen near the gate to ${destName}` : 'seen near the system gate';
    }
    // Default cast shape: gate -> lane-mid -> gate. The lane mid is between
    // the station and the primary gate, so "working the <Station>–gate lane"
    // is true without ever naming a coordinate.
    const laneMid = wps.find((w) => dist2(w, sp) > 200 * 200);
    if (laneMid) return `working the ${stationName}–gate lane`;
    return `loitering just off ${stationName}`;
  } catch {
    return null;
  }
}

/**
 * Issue #489: resolve the living pirate record bound by an offered or
 * accepted hunt row. Read-only, zero-RNG, prototype-safe; returns null when
 * the row is not an offered/accepted hunt or its bound record is missing,
 * dead, captured, derelict, or escaped out of its origin system. Shared by
 * the Jobs card and observe().jobs so both quote one truth.
 */
function resolveLiveHuntQuarry(ctx, job) {
  if (!ctx || typeof ctx !== 'object' || !ctx.world || typeof ctx.world !== 'object') return null;
  if (!job || typeof job !== 'object') return null;
  if (!Object.hasOwn(job, 'kind') || job.kind !== 'hunt') return null;
  if (!Object.hasOwn(job, 'state') || (job.state !== 'offered' && job.state !== 'accepted')) return null;
  if (!Object.hasOwn(job, 'id') || !Object.hasOwn(job, 'originSystem') || !Object.hasOwn(job, 'recordId')) return null;
  const rec = resolveHuntRecord(ctx, job);
  if (!rec) return null;
  if (rec.state === 'dead' || rec.state === 'captured' || rec.state === 'derelict') return null;
  if (rec.escapedFrom === job.originSystem) return null;
  return rec;
}

/**
 * Issue #489: the static haunt phrase for a live offered or accepted hunt
 * row (#271 vocabulary via huntHauntPhrase). Derived from the living bound
 * record's authored route against its origin system — zero live coordinates,
 * zero live handles, zero RNG, zero persisted fields. Returns null when the
 * row binds no living quarry or carries no valid route geometry.
 */
export function huntLastSeenPhrase(ctx, job) {
  try {
    const rec = resolveLiveHuntQuarry(ctx, job);
    if (!rec) return null;
    const phrase = huntHauntPhrase(ctx, job.originSystem, rec);
    return typeof phrase === 'string' && phrase ? phrase : null;
  } catch {
    return null;
  }
}

/**
 * Issue #489: the hunt heat read a Jobs card or observe().jobs row quotes —
 * the posted price on the living bound quarry plus #272's danger tier
 * (`standard` | `hard`), matching #315's bounty heat shape `{ bounty, tier }`.
 * Read-only, zero-RNG, prototype-safe; returns null when the row binds no
 * living quarry or lacks a finite positive bounty.
 */
export function huntHeatOf(ctx, job) {
  try {
    const rec = resolveLiveHuntQuarry(ctx, job);
    if (!rec || !Object.hasOwn(rec, 'bounty')
      || typeof rec.bounty !== 'number' || !Number.isFinite(rec.bounty) || !(rec.bounty > 0)) {
      return null;
    }
    return { bounty: Math.round(rec.bounty), tier: huntTierOf(rec) };
  } catch {
    return null;
  }
}

/**
 * Issue #315: the system a bounty row is posted for, bounded to authored
 * systems; anything else falls back to the current one, as #292/#301 did.
 */
function bountyQuarrySystem(ctx, job) {
  return typeof job.system === 'string' && Object.hasOwn(SYSTEMS, job.system)
    ? job.system : ctx.world.currentSystem;
}

/**
 * Issue #315: the record an offered/accepted bounty row binds, resolved the
 * way the board and settlement read it — a living pirate carrying the named
 * target (current bank first, then the other generated banks), or the living
 * ace whose mantle the `bounty-ace` row names. Read-only; null means the row
 * binds no living quarry. Shared by the #292/#301 last-seen copy and the #315
 * heat read so both quote one record, never a second rule set.
 */
function resolveBountyQuarry(ctx, job) {
  if (!job || job.kind !== 'bounty') return null;
  if (job.state !== 'offered' && job.state !== 'accepted') return null;
  const id = typeof job.id === 'string' ? job.id : '';
  const target = typeof job.target === 'string' ? job.target : '';
  if (!target) return null;
  if (id === 'bounty-ace') {
    const ace = liveAceRecord(ctx, target, job.reward);
    return ace && ace.name === target ? ace : null;
  }
  if (!id.startsWith('bounty-pirate-')) return null;
  const sysId = bountyQuarrySystem(ctx, job);
  const banks = [];
  if (Array.isArray(ctx.world.records)) banks.push(ctx.world.records);
  const recordBanks = ctx.world.recordBanks;
  if (recordBanks && typeof recordBanks === 'object' && !Array.isArray(recordBanks)) {
    for (const bId of Object.keys(recordBanks).sort()) {
      if (bId !== sysId && Array.isArray(recordBanks[bId])) banks.push(recordBanks[bId]);
    }
  }
  for (const bank of banks) {
    for (let i = bank.length - 1; i >= 0; i--) {
      const r = bank[i];
      if (r && r.role === 'pirate' && r.name === target
        && r.state !== 'dead' && r.state !== 'captured') return r;
    }
  }
  return null;
}

/**
 * Issue #315: the bounty heat a card or the agent row quotes — the posted
 * price on the living quarry the row binds plus #272's danger tier, read off
 * the same record the board and settlement read. Derived at render: no
 * coordinate, no live handle, no persisted field. Null when the row binds no
 * living quarry (the plain row keeps only its posted reward).
 */
function bountyHeatOf(ctx, job) {
  try {
    const rec = resolveBountyQuarry(ctx, job);
    if (!rec || !Number.isFinite(rec.bounty)) return null;
    return { bounty: Math.round(rec.bounty), tier: huntTierOf(rec) };
  } catch {
    return null;
  }
}

/**
 * Issue #292/#301: the last-seen phrase a pirate-bounty row quotes — accepted
 * (#292) or offered on the board (#301) — while its target is off scanner,
 * the same #271 vocabulary hunts quote, sourced from the record's OWN durable
 * evidence in the same honesty boundary: a tagged wakeSite (the #68 escape
 * stamp: where the runner actually went) speaks the shelter/gate it chose;
 * otherwise the quarry's authored lane (huntHauntPhrase) answers, exactly as
 * a hunt card would. Derived at render from record data — no coordinate, no
 * live position, no handle, no new persisted field. Null keeps the plain row.
 */
function bountyLastSeenPhrase(ctx, job) {
  try {
    // Pirate rows only: the ace row keeps its plain accepted line (#292), even
    // though the shared resolver also binds a live ace for the #315 heat read.
    if (!job || typeof job.id !== 'string' || !job.id.startsWith('bounty-pirate-')) return null;
    const rec = resolveBountyQuarry(ctx, job);
    if (!rec) return null;
    const sysId = bountyQuarrySystem(ctx, job);
    const def = SYSTEMS[sysId];
    if (!def) return null;
    // a) The escape stamp wins: it names where the hull actually went.
    const site = rec.wakeSite;
    if (site && !site.found && Array.isArray(site.position)) {
      if (site.kind === 'station') {
        const stationName = def.station?.name ?? def.name;
        if (typeof stationName === 'string' && stationName) {
          return `sheltering in the holding lane off ${stationName}`;
        }
        return 'sheltering in the station holding lane';
      }
      if (site.kind === 'gate') {
        const to = typeof site.to === 'string' && Object.hasOwn(SYSTEMS, site.to)
          ? SYSTEMS[site.to].name : null;
        return to ? `seen at the gate to ${to}` : 'seen at the system gate';
      }
      if (site.kind === 'evade') return 'last seen running open space';
    }
    // b) No wake trail: the quarry's authored lane answers, as hunts quote it.
    return huntHauntPhrase(ctx, sysId, rec);
  } catch {
    return null;
  }
}

/**
 * Issue #301: the lane line an offered pirate-bounty card and the patrol row
 * quote before any acceptance. ONE honest sentence per card, derived the same
 * way the #292 accepted read is: the living record's durable evidence (the
 * tagged #68 wakeSite) first, else its authored lane through #271's
 * huntHauntPhrase; the oldest living local reaver answers for the whole lane
 * so every board read names the same place. Null keeps the plain card.
 */
function pirateLanePhrase(ctx, sysId) {
  try {
    if (!Object.hasOwn(SYSTEMS, sysId)) return null;
    const recs = ctx.world?.records;
    const bank = Array.isArray(recs) ? recs : ctx.world?.recordBanks?.[sysId];
    if (!Array.isArray(bank)) return null;
    let picked = null;
    for (let i = bank.length - 1; i >= 0; i--) {
      const r = bank[i];
      if (r && r.role === 'pirate' && r.system === sysId
        && r.state !== 'dead' && r.state !== 'captured' && r.state !== 'derelict') {
        picked = r; // keep scanning: the oldest living record is bank[0]-ward
      }
    }
    if (!picked) return null;
    const phrase = bountyLastSeenPhrase(ctx, {
      kind: 'bounty', state: 'accepted', id: `bounty-pirate-`, target: picked.name,
    });
    return typeof phrase === 'string' && phrase ? phrase : null;
  } catch {
    return null;
  }
}

function makeHuntJob(ctx, sysId, slot, rec) {
  if (!Object.hasOwn(SYSTEMS, sysId) || !rec) return null;
  const id = nextHuntId(ctx.world.jobs, sysId);
  if (!id) return null;
  const name = huntDisplayName(rec.name) || HUNT_FALLBACK_NAME;
  const stationName = SYSTEMS[sysId].station?.name ?? SYSTEMS[sysId].name;
  const bounty = Math.round(rec.bounty);
  const tier = huntTierOf(rec);
  // Issue #271: the card names the quarry's static haunt — a place, not a
  // coordinate. Derived fresh from the record's route each time the board
  // renders a card, so a replenished lane change is never stale copy.
  const haunt = huntHauntPhrase(ctx, sysId, rec);
  const hauntLine = haunt ? `Last seen: ${haunt}.` : '';
  return {
    id,
    kind: 'hunt',
    slot,
    originSystem: sysId,
    recordId: rec.id,
    target: name,
    title: `Hunt ${name}`,
    detail: huntTierBase(name, stationName, tier)
      + (hauntLine ? ` ${hauntLine}` : '')
      + ` ${HUNT_LAWFUL_LINE}`,
    reward: bounty,
    need: 1,
    progress: 0,
    state: 'offered',
    // Issue #359: the hunt's own window (HUNT_DEADLINE), not the mining
    // window — one patrol cycle from the posting station must fit inside it.
    deadline: ctx.world.time + HUNT_DEADLINE,
  };
}

/**
 * Issue #68: did the contracted quarry cross a gate OUT of the contract
 * system? Local hunt contracts resolve only in their origin bank, so an
 * escapee must fail the contract with a clear reason instead of silently
 * vanishing off the board. Checks the origin bank first (a hull mid-crossing
 * still rides its source bank), then the other existing banks for a record
 * that already arrived elsewhere. Never generates a bank, and reads only the
 * durable departure stamp — never a record's current whereabouts.
 */
function huntQuarryEscapedSystem(ctx, job, origin) {
  if (!origin || typeof job?.recordId !== 'string' || !job.recordId) return false;
  // The verdict rides ONE durable private field: world.js stamps
  // rec.escapedFrom at the validated departure. It travels with the record,
  // survives a reload, and says only "this hull crossed out of that system" —
  // nothing about where it is now, so the board learns no galaxy position the
  // player never witnessed.
  const escapedOut = (rec) => rec.state !== 'dead' && rec.state !== 'captured'
    && rec.escapedFrom === origin;
  const local = huntRecordInBank(huntBank(ctx, origin), job.recordId);
  if (local) return escapedOut(local);
  const banks = ctx.world.recordBanks;
  if (!banks || typeof banks !== 'object' || Array.isArray(banks)) return false;
  for (const sysId in banks) {
    if (!Object.hasOwn(banks, sysId)) continue;
    const rec = huntRecordInBank(banks[sysId], job.recordId);
    if (!rec) continue;
    return escapedOut(rec);
  }
  return false;
}

function huntQuarryGone(rec, origin, ctx) {
  if (!rec) return true;
  if (isRecordSurrenderedOrYielded(rec, ctx)) return true;
  if (rec.role !== 'pirate' || rec.system !== origin) return true;
  if (rec.role === 'ace' || rec.classKey === 'ace') return true;
  return false;
}

function syncHuntJobs(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  const bank = huntBank(ctx, sysId);
  const bound = huntBoundRecordIds(jobs, sysId, null, bank);
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (j.kind !== 'hunt' || j.originSystem !== sysId || j.state !== 'offered') continue;
    const rec = resolveHuntRecord(ctx, j);
    const otherBound = huntBoundRecordIds(jobs, sysId, j, bank);
    if (!rec || huntQuarryGone(rec, sysId, ctx) || !isEligibleHuntQuarry(rec, sysId, otherBound, ctx)) {
      jobs.splice(i, 1);
    }
  }
  const used = new Set();
  let count = 0;
  const activeBound = huntBoundRecordIds(jobs, sysId, null, bank);
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'hunt' || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    count += 1;
    if (j.slot === 0 || j.slot === 1) used.add(j.slot);
  }
  while (count < HUNT_SLOTS_PER_SYSTEM) {
    const rec = pickHuntQuarry(bank, sysId, activeBound, ctx);
    if (!rec) break;
    const slot = used.has(0) ? 1 : 0;
    const job = makeHuntJob(ctx, sysId, slot, rec);
    if (!job) break;
    jobs.push(job);
    used.add(slot);
    activeBound.add(rec.id);
    count += 1;
  }
}





/**
 * Issue #272: does THIS system's board currently carry hunt work of any kind?
 * Any hunt job row (offered, accepted, even the transient failed row about to
 * be replaced) counts; with no rows at all, a living eligible quarry counts
 * because the next render posts it. Empty means truly empty — and the empty
 * board copy tells the player why it will not stay that way.
 */
function huntBoardHasWork(ctx, sysId) {
  const jobs = ctx.world.jobs;
  if (Array.isArray(jobs)) {
    for (const j of jobs) {
      if (j && j.kind === 'hunt' && j.originSystem === sysId) return true;
    }
  }
  const bank = huntBank(ctx, sysId);
  if (!Array.isArray(bank)) return false;
  const bound = huntBoundRecordIds(Array.isArray(jobs) ? jobs : [], sysId, null, bank);
  for (const rec of bank) {
    if (isEligibleHuntQuarry(rec, sysId, bound, ctx)) return true;
  }
  return false;
}

function replaceHuntJob(ctx, job) {
  const slot = detachJobSlot(ctx, job, 'hunt');
  if (slot == null) return;
  const jobs = ctx.world.jobs;
  const origin = job.originSystem;
  const bank = huntBank(ctx, origin);
  const bound = huntBoundRecordIds(jobs, origin, null, bank);
  const rec = pickHuntQuarry(bank, origin, bound, ctx);
  if (!rec) return;
  const next = makeHuntJob(ctx, origin, slot, rec);
  if (next) jobs.push(next);
}

function passengerDestId(ctx, origin) {
  if (!Object.hasOwn(SYSTEMS, origin)) return null;
  const primary = otherSystemId(ctx, origin);
  if (primary && primary !== origin && Object.hasOwn(SYSTEMS, primary)) return primary;
  const near = nearRunDests(origin);
  return near.length ? near[0] : null;
}

function passengerStationName(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  return formatStationSystem(sysId, SYSTEMS[sysId].station?.name ?? SYSTEMS[sysId].name);
}

/**
 * Passenger cabin profile from the mounted hull's fitted Passenger Cabins
 * (Phase 3 #443). Returns exact stock defaults (0 seats, 1.0× fare, 0 extra
 * board slots) when no cabin is fitted.
 */
function passengerCabinProfile(ctx) {
  const fit = resolveMountedFit(ctx);
  const seats = fit && Number.isFinite(fit.passengerSeats) && fit.passengerSeats > 0
    ? Math.floor(fit.passengerSeats)
    : 0;
  const fareBonus = fit && Number.isFinite(fit.passengerBonus) && fit.passengerBonus > 0
    ? fit.passengerBonus
    : 0;
  const seatFareBonus = seats > 0 ? Math.min(1.0, (seats / 4) * 0.10) : 0;
  const fareMult = 1 + fareBonus + seatFareBonus;
  const extraSlots = seats > 0 ? Math.min(3, Math.floor(seats / 4)) : 0;
  return { seats, fareBonus, fareMult, extraSlots };
}

/**
 * Issue #472: single derived fare evaluator for passenger postings and
 * accepted contracts. Offered rows quote the origin dock's live fare
 * (distance × fitted cabin × origin epic/faction-service jobPayFor);
 * accepted rows keep their stamped payQuoted, with legacy unstamped saves
 * deriving the exact fallback tickDeliveryJobs settles.
 */
export function passengerPayQuote(ctx, job, fallbackOrigin = ctx?.world?.currentSystem) {
  if (!ctx || !job || typeof job !== 'object') return 0;
  const state = Object.hasOwn(job, 'state') ? job.state : undefined;
  const rawQuoted = Object.hasOwn(job, 'payQuoted') ? job.payQuoted : undefined;
  if (state === 'accepted' && typeof rawQuoted === 'number' && Number.isFinite(rawQuoted)) {
    return clampJobPay(rawQuoted);
  }
  const rawOrigin = Object.hasOwn(job, 'originSystem') ? job.originSystem : undefined;
  const originId = typeof rawOrigin === 'string' && Object.hasOwn(SYSTEMS, rawOrigin)
    ? rawOrigin
    : fallbackOrigin;
  if (typeof originId !== 'string' || !Object.hasOwn(SYSTEMS, originId)) return 0;
  const rawDest = Object.hasOwn(job, 'destSystem') ? job.destSystem : undefined;
  const destId = typeof rawDest === 'string' && postingHopsOk(originId, rawDest)
    ? rawDest
    : otherSystemId(ctx, originId);
  const hops = postingHops(originId, destId);
  const cabin = passengerCabinProfile(ctx);
  const base = Math.round(FERRY_REWARD * hopPayMult(hops) * cabin.fareMult);
  return clampJobPay(jobPayFor(ctx, originId, base));
}

function passengerPayLine(ctx, job, estOverride) {
  const rawOrigin = Object.hasOwn(job, 'originSystem') ? job.originSystem : undefined;
  const originId = typeof rawOrigin === 'string' && Object.hasOwn(SYSTEMS, rawOrigin)
    ? rawOrigin
    : ctx.world.currentSystem;
  // Issue 176: the posted destination and its distance, not the primary gate.
  const rawDest = Object.hasOwn(job, 'destSystem') ? job.destSystem : undefined;
  const destId = typeof rawDest === 'string' && postingHopsOk(originId, rawDest)
    ? rawDest
    : otherSystemId(ctx, originId);
  const destName = passengerStationName(destId) ?? 'the far station';
  const hops = postingHops(originId, destId);
  const cabin = passengerCabinProfile(ctx);
  const est = typeof estOverride === 'number' && Number.isFinite(estOverride)
    ? clampJobPay(estOverride)
    : passengerPayQuote(ctx, job, originId);
  const cabinNote = cabin.seats > 0
    ? ` (${cabin.seats} berths, +${Math.round((cabin.fareMult - 1) * 100)}% cabin fare)`
    : '';
  return `Escort to ${destName} (${hopsLabel(hops)}) — pays ${est} UU${cabinNote}`;
}

function nextPassengerId(jobs, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const prefix = `passenger-${sysId}-`;
  let n = passengerSeq;
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^(0|[1-9][0-9]*)$/.test(rest)) continue;
    const k = Number(rest);
    if (k >= n) n = k + 1;
  }
  let id = `${prefix}${n}`;
  while (jobs.some((j) => j.id === id)) {
    n += 1;
    id = `${prefix}${n}`;
  }
  passengerSeq = n + 1;
  return id;
}

function makePassengerJob(ctx, sysId, slot) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const dest = pickNearRunDest(ctx, sysId, {
    preferHub: hubRunDests(sysId).length > 0 && !boardHasHubNear(ctx, sysId),
    exclude: usedNearDests(ctx, sysId, 'passenger'),
  });
  if (!dest) return null;
  const id = nextPassengerId(ctx.world.jobs, sysId);
  if (!id) return null;
  const destName = passengerStationName(dest) ?? 'the far station';
  const hops = postingHops(sysId, dest);
  const cabin = passengerCabinProfile(ctx);
  return {
    id,
    kind: 'passenger',
    slot,
    originSystem: sysId,
    destSystem: dest,
    title: 'Escort passengers',
    detail: passengerRunDetail(destName, hops),
    reward: Math.round(FERRY_REWARD * hopPayMult(hops) * cabin.fareMult),
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + MINING_DEADLINE * hopSpanMult(hops),
  };
}

function syncPassengerJobs(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId) || !passengerDestId(ctx, sysId)) return;
  const slots = PASSENGER_SLOTS_PER_SYSTEM + passengerCabinProfile(ctx).extraSlots;
  syncJobSlots(ctx, sysId, 'passenger', slots, makePassengerJob);
}





function replacePassengerJob(ctx, job) {
  const slot = detachJobSlot(ctx, job, 'passenger');
  if (slot == null) return;
  const jobs = ctx.world.jobs;
  const origin = job.originSystem;
  if (!passengerDestId(ctx, origin)) return;
  const next = makePassengerJob(ctx, origin, slot);
  if (next) jobs.push(next);
}

// ------------------------------------------------- two-gate long runs ----
/**
 * Issue 176: an eligible authored charted board posts exactly ONE destination
 * two gates out, shared across the haul/trade, ferry and passenger families,
 * and never more than one. Every other posting keeps its one-gate destination.
 *
 * Distance is DERIVED from the posting's own originSystem + destSystem pair
 * (job-distance.js), never persisted: a job already carries both ids, so no
 * new save field exists. The BFS that resolves the pair walks only the charted
 * authored ring, so a posting can never name a procedural or unseen detour.
 *
 * Family order when the seat is free is trade -> passenger -> the unique
 * consignment. The unique ferry is the LAST candidate on purpose: it is the
 * first cross-system contract a new pilot sees, so it stays a one-gate run
 * whenever an ordinary renewable slot can carry the long run instead.
 *
 * An ACCEPTED posting is an agreement (wave 26 law) and is never rewritten.
 * It holds the board's single long-run seat until it settles, so a long run
 * cannot be farmed two at a time from one dock.
 */

/** Jump count a live trade/passenger posting represents; 1 when underivable. */
function jobHops(job) {
  if (!job || typeof job !== 'object') return 1;
  return postingHops(job.originSystem, job.destSystem);
}

/** Jump count for the unique consignment, whose origin is stamped on accept. */
function ferryHops(ctx, job, boardId) {
  if (!job || typeof job !== 'object') return 1;
  const origin = job.state === 'offered' ? boardId : job.originSystem;
  return postingHops(origin, job.destSystem);
}

/** Distance-scaled trade base pay: HAUL_MARGIN at one gate, 175% at two. */
function tradeRunBase(ctx, job) {
  if (!isTradeCommodity(job?.commodity)) return 0;
  const need = Number.isInteger(job.need) && job.need >= 1 ? job.need : HAUL_UNITS;
  return Math.round(tradePayBase(ctx, job.commodity, need) * hopPayMult(jobHops(job)));
}

/** Distance-scaled passenger fare (modulated by fitted Passenger Cabins). Derived, so a stuffed reward cannot pay. */
function passengerRunBase(job, ctx = null) {
  const mult = ctx ? passengerCabinProfile(ctx).fareMult : 1;
  return Math.round(FERRY_REWARD * hopPayMult(jobHops(job)) * mult);
}

/** Trade card copy. Every card names its destination AND its distance. */
function tradeRunDetail(need, name, destName, hops) {
  return `Buy at another station or hold ${need} ${name} before the jump; deliver to ${destName} — ${hopsLabel(hops)} out.`;
}

/** The posted jump count a passenger card should print. */
function passengerCardHops(ctx, job, boardId) {
  const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : boardId;
  const destId = postingHopsOk(originId, job.destSystem)
    ? job.destSystem
    : otherSystemId(ctx, originId);
  return postingHops(originId, destId);
}

/** Passenger terms, whose delivery window scales with the posted distance. */
function passengerTermsFor(hops) {
  const minutes = Math.round((MINING_DEADLINE * hopSpanMult(hops)) / 60);
  return `${PASSENGER_TERMS_HEAD} ${hopsLabel(hops)} out; dock within ${minutes} min of acceptance; fare locks then. Expiry pays nothing.`;
}

/** Passenger card copy, same distance rule as trade. */
function passengerRunDetail(destName, hops) {
  return `Carry a booked party to ${destName} — ${hopsLabel(hops)} out. Paid on docking there.`;
}

/** Distance-scaled consignment fee. Derived from the origin/dest pair. */
function ferryRunBase(ctx, job, boardId) {
  return Math.round(FERRY_REWARD * hopPayMult(ferryHops(ctx, job, boardId)));
}

/** The fronted-consignment card copy, which names the distance it crosses. */
function ferryRunDetail(reward, hops) {
  const crossing = hops === 1 ? 'the gate' : `${hops} gates`;
  return `A dockside factor fronts you ${FERRY_UNITS} Provisions — no buy-in, no questions — and pays ${reward} UU when the consignment crosses ${crossing} and lands intact at the far station. The manifest is watched: deliver short and the deal is off.`;
}

/** Re-point an OFFERED trade card at `dest` and restate pay, copy and window. */
function applyTradeRunDest(ctx, job, dest) {
  if (!job || job.state !== 'offered' || job.destSystem === dest) return false;
  if (!Object.hasOwn(SYSTEMS, dest) || !postingHopsOk(job.originSystem, dest)) return false;
  job.destSystem = dest;
  const hops = jobHops(job);
  const need = Number.isInteger(job.need) && job.need >= 1 ? job.need : HAUL_UNITS;
  const name = tradeCommodityName(job.commodity);
  const destName = tradeStationName(dest) ?? 'the far station';
  job.detail = tradeRunDetail(need, name, destName, hops);
  job.reward = tradeRunBase(ctx, job);
  job.deadline = ctx.world.time + MINING_DEADLINE * hopSpanMult(hops);
  return true;
}

/** Re-point an OFFERED passenger card at `dest`. Same rules as trade. */
function applyPassengerRunDest(ctx, job, dest) {
  if (!job || job.state !== 'offered' || job.destSystem === dest) return false;
  if (!Object.hasOwn(SYSTEMS, dest) || !postingHopsOk(job.originSystem, dest)) return false;
  job.destSystem = dest;
  const hops = jobHops(job);
  const destName = passengerStationName(dest) ?? 'the far station';
  job.detail = passengerRunDetail(destName, hops);
  job.reward = passengerRunBase(job, ctx);
  job.deadline = ctx.world.time + MINING_DEADLINE * hopSpanMult(hops);
  return true;
}

/**
 * Re-point the OFFERED unique consignment. `dest` null restores the wave-26
 * shape (unstamped until accept), which is what every board sees while an
 * ordinary slot carries the long run.
 */
function applyFerryRunDest(ctx, job, boardId, dest) {
  if (!job || job.state !== 'offered') return false;
  const next = dest && Object.hasOwn(SYSTEMS, dest) && postingHopsOk(boardId, dest) ? dest : null;
  if ((job.destSystem ?? null) === next) return false;
  job.destSystem = next;
  const hops = ferryHops(ctx, job, boardId);
  const reward = Math.round(FERRY_REWARD * hopPayMult(hops));
  job.reward = reward;
  job.detail = ferryRunDetail(reward, hops);
  // Issue 176: a two-gate consignment carries a window, one generous window
  // per gate, like every other distance-scaled posting. The one-gate
  // consignment stays timeless, exactly as it was before this wave, so
  // demotion deletes the field rather than leaving a stale clock behind.
  if (next) job.deadline = ctx.world.time + MINING_DEADLINE * hopSpanMult(hops);
  else delete job.deadline;
  return true;
}

/**
 * Issue 176: the window on a TWO-GATE consignment closed. The factor pays
 * nothing and reclaims the units it fronted, and the repeatable unique returns
 * to its one-gate offered shape so the contract is never stranded.
 *
 * A pre-176 agreement carries no `deadline` at all, so the caller's
 * `Number.isFinite(job.deadline)` gate means this never touches a legacy save.
 * The reclaim is read BEFORE the state flips, because the consigned count is
 * derived from the live contract (issue 177) — the player's own stock stays.
 */
function expireFarConsignment(ctx, job) {
  const reclaim = Math.min(consignedHoldUnits(ctx), holdUnits(ctx, 'provisions'));
  if (reclaim > 0) removeCargo(ctx, 'provisions', reclaim);
  job.state = 'offered';
  job.originSystem = null;
  job.destSystem = null;
  job.reward = FERRY_REWARD;
  job.detail = ferryRunDetail(FERRY_REWARD, 1);
  delete job.payQuoted;
  delete job.deadline;
  return reclaim;
}

/** Live postings of the three long-run families for one board, in seat order. */
function longRunCandidates(ctx, sysId) {
  const jobs = ctx.world.jobs;
  const trade = [];
  const passenger = [];
  let ferry = null;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!j || (j.state !== 'offered' && j.state !== 'accepted')) continue;
    if (j.kind === 'trade' && j.originSystem === sysId) trade.push(j);
    else if (j.kind === 'passenger' && j.originSystem === sysId) passenger.push(j);
    else if (j.id === 'ferry-consignment' && j.kind === 'ferry'
      && (j.state === 'offered' || j.originSystem === sysId)) ferry = j;
  }
  const bySlot = (a, b) => (jobSlotOf(a) ?? 9) - (jobSlotOf(b) ?? 9);
  trade.sort(bySlot);
  passenger.sort(bySlot);
  const ordered = trade.concat(passenger);
  if (ferry) ordered.push(ferry);
  return ordered;
}

/** Pick one multi-hop destination across the galaxy. Stable once written onto the posting. */
function pickLongRunDest(ctx, sysId, exclude = null) {
  return pickWeightedLongRunDest(sysId, {
    filter: (id) => canOfferDest(ctx, id),
    exclude,
  });
}

/**
 * Board refresh pass (Issues #176 & #474):
 * Every charted, stationed dock across the 101-system galaxy maintains:
 *  - one live multi-hop `trade` run (an accepted multi-hop `ferry-consignment`
 *    from this origin counts toward the cargo long-run seat, preserving #223),
 *  - one live multi-hop `passenger` run,
 *  - direct 1-jump near runs across `gates[]` + `hub.routes[]` on remaining
 *    slots (ensuring hub docks always showcase at least one `hub.routes[]`
 *    destination), and
 *  - `ferry-consignment` as the fallback multi-hop seat only when every
 *    renewable trade/passenger slot is already occupied by 1-hop work.
 *
 * Accepted contracts are agreements and are never rewritten. Offered postings
 * stay stable across periodic board redraws once seated.
 */
function syncLongRunPostings(ctx, sysId) {
  if (!Array.isArray(ctx.world?.jobs) || !chartedSystem(sysId)) return;
  if (!tradeDestId(ctx, sysId)) return;
  const ordered = longRunCandidates(ctx, sysId);
  const trades = [];
  const passengers = [];
  let ferry = null;
  for (let i = 0; i < ordered.length; i++) {
    const j = ordered[i];
    if (j.kind === 'trade') trades.push(j);
    else if (j.kind === 'passenger') passengers.push(j);
    else if (j.kind === 'ferry') ferry = j;
  }
  const isLong = (job) => (job.kind === 'ferry' ? ferryHops(ctx, job, sysId) : jobHops(job)) >= LONG_RUN_MIN_HOPS;
  const usedLongDests = new Set();

  // 1. Trade multi-hop seat (accepted multi-hop ferry from this dock shares it).
  const ferryAcceptedLong = !!(ferry && ferry.state === 'accepted' && ferry.originSystem === sysId && isLong(ferry));
  const longTrades = trades.filter(isLong);
  const tradeHolder = ferryAcceptedLong
    ? ferry
    : (longTrades.find((j) => j.state === 'accepted') ?? longTrades[0] ?? null);
  for (let i = 0; i < longTrades.length; i++) {
    const job = longTrades[i];
    if (job === tradeHolder || job.state !== 'offered') continue;
    const near = pickNearRunDest(ctx, sysId, { exclude: usedNearDests(ctx, sysId, 'trade', job) });
    if (near) applyTradeRunDest(ctx, job, near);
  }
  if (tradeHolder?.destSystem) usedLongDests.add(tradeHolder.destSystem);

  // Record any already-held passenger long-run dest before choosing a trade dest.
  const longPassengersBefore = passengers.filter(isLong);
  const passHolder = longPassengersBefore.find((j) => j.state === 'accepted') ?? longPassengersBefore[0] ?? null;
  if (passHolder?.destSystem) usedLongDests.add(passHolder.destSystem);

  if (!tradeHolder) {
    const target = trades.find((j) => j.state === 'offered');
    if (target) {
      const dest = pickLongRunDest(ctx, sysId, usedLongDests);
      if (dest && applyTradeRunDest(ctx, target, dest)) usedLongDests.add(dest);
    }
  }

  // 2. Passenger multi-hop seat.
  for (let i = 0; i < longPassengersBefore.length; i++) {
    const job = longPassengersBefore[i];
    if (job === passHolder || job.state !== 'offered') continue;
    const near = pickNearRunDest(ctx, sysId, {
      preferHub: hubRunDests(sysId).length > 0 && !boardHasHubNear(ctx, sysId, job),
      exclude: usedNearDests(ctx, sysId, 'passenger', job),
    });
    if (near) applyPassengerRunDest(ctx, job, near);
  }
  if (!passHolder) {
    const target = passengers.find((j) => j.state === 'offered');
    if (target) {
      const dest = pickLongRunDest(ctx, sysId, usedLongDests);
      if (dest && applyPassengerRunDest(ctx, target, dest)) usedLongDests.add(dest);
    }
  }

  // 3. On hub docks, ensure at least one 1-hop slot points into `hub.routes[]`
  //    (once seated, boardHasHubNear() is true so periodic redraws stay idle).
  if (hubRunDests(sysId).length > 0 && !boardHasHubNear(ctx, sysId)) {
    const nearPass = passengers.find((j) => j.state === 'offered' && !isLong(j));
    const nearTrade = trades.find((j) => j.state === 'offered' && !isLong(j));
    const hubSlot = nearPass || nearTrade;
    if (hubSlot) {
      const hubDest = pickNearRunDest(ctx, sysId, { preferHub: true });
      if (hubDest) {
        if (hubSlot.kind === 'passenger') applyPassengerRunDest(ctx, hubSlot, hubDest);
        else applyTradeRunDest(ctx, hubSlot, hubDest);
      }
    }
  }

  // 4. Unique consignment fallback seat: stays a 1-hop timeless tutorial run
  //    whenever any renewable slot carries a multi-hop run.
  if (ferry && ferry.state === 'offered') {
    const hasRenewableLong = trades.some(isLong) || passengers.some(isLong);
    if (hasRenewableLong) {
      applyFerryRunDest(ctx, ferry, sysId, null);
    } else if (!(ferry.destSystem && postingHopsOk(sysId, ferry.destSystem) && isLong(ferry))) {
      const dest = pickLongRunDest(ctx, sysId, usedLongDests);
      if (dest) applyFerryRunDest(ctx, ferry, sysId, dest);
    }
  }
}

function exploreSiteName(site) {
  if (!site || !exploreLandmarkOk(site.landmark)) return 'the landmark';
  return site.landmark.name.trim();
}

function exploreSystemName(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return 'the system';
  const name = SYSTEMS[sysId].name;
  return typeof name === 'string' && name.trim() ? name.trim() : 'the system';
}

function exploreStationName(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return 'the dock';
  return SYSTEMS[sysId].station?.name ?? SYSTEMS[sysId].name ?? 'the dock';
}

function explorePayBase() {
  return Math.round(RECOVERY_REWARD * HAUL_MARGIN);
}

// Issue #377 / #475: explorer-tuned survey quote base (decoupled from
// espionage's explorePayBase pod-haul formula), derived from BANDS[band]
// and cross-system fallback hop distance via survey-nav.js.
function surveyPayBase(ctx, origin, slot) {
  return exploreSurveyBasePay(ctx, origin, slot);
}

function exploreDeadlineSpan(ctx, origin, slot) {
  const hops = exploreSiteHops(ctx, origin, slot);
  return EXPLORE_DEADLINE * (1 + hops);
}

// Issue #375: hazard-aware recovery pay. Recovery is single-system — the job
// carries no destSystem, so the job-distance.js hop ladder (postingHops /
// hopPayMult, src/game/job-distance.js:149-159) does not apply; hazard — the
// origin system's pirate stock — is the correct distance axis. Per the
// job-distance.js:15-17 derived-not-persisted doctrine the multiplier is
// DERIVED here, never saved; only the clamped payQuoted agreement is stamped.
function recoveryHazardMult(ctx, sysId) {
  const cast = SYSTEMS[sysId]?.cast;
  const pirates = Number.isFinite(cast?.pirates) ? cast.pirates : 0;
  const n = Math.max(0, Math.floor(pirates));
  for (const tier of RECOVERY_HAZARD_TIERS) {
    if (Number.isFinite(tier?.minPirates) && n >= tier.minPirates) {
      return Number.isFinite(tier?.mult) && tier.mult > 0 ? tier.mult : 1;
    }
  }
  return 1;
}

function recoveryPayBase(ctx, sysId) {
  return Math.round(RECOVERY_REWARD * recoveryHazardMult(ctx, sysId));
}

function nextExploreId(jobs, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const prefix = `explore-${sysId}-`;
  let n = exploreSeq;
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^(0|[1-9][0-9]*)$/.test(rest)) continue;
    const k = Number(rest);
    if (k >= n) n = k + 1;
  }
  let id = `${prefix}${n}`;
  while (jobs.some((j) => j.id === id)) {
    n += 1;
    id = `${prefix}${n}`;
  }
  exploreSeq = n + 1;
  return id;
}

function exploreTwin(ctx, origin, slot, skip) {
  const site = resolveExploreSite(ctx, origin, slot);
  if (!site) return false;
  const pay = jobPayFor(ctx, origin, surveyPayBase(ctx, origin, slot));
  return ctx.world.jobs.some(j => {
    if (j === skip || j.kind !== 'explore' || j.originSystem !== origin || j.need !== 1
      || (j.state !== 'offered' && !(j.state === 'accepted' && j.payQuoted === pay))) return false;
    const other = resolveExploreSite(ctx, origin, j.slot);
    return other && other.siteSystem === site.siteSystem && other.landmark.id === site.landmark.id;
  });
}

function makeExploreJob(ctx, sysId, slot) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const site = resolveExploreSite(ctx, sysId, slot);
  if (!site) return null;
  // Issue #327: a witnessed landmark is not offered again at this dock. A
  // completed survey therefore retires its slot instead of re-posting the same
  // site for a berth-side instant payout; the explorer takes a gate for a fresh
  // landmark in another system. mystery.visited is the same read the delivery
  // tick uses for progress, so no visit-time world key is invented.
  if (exploreVisitedHas(ctx, site.landmark.id)) return null;
  if (exploreTwin(ctx, sysId, slot)) return null;
  const id = nextExploreId(ctx.world.jobs, sysId);
  if (!id) return null;
  const lmName = exploreSiteName(site);
  const sysName = exploreSystemName(site.siteSystem);
  return {
    id,
    kind: 'explore',
    slot,
    originSystem: sysId,
    title: `Survey ${lmName}`,
    detail: `Fly to ${lmName} in ${sysName}. Redock here to file.`,
    reward: RECOVERY_REWARD,
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + exploreDeadlineSpan(ctx, sysId, slot),
  };
}

function syncExploreJobs(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  // Issue #327: withdraw an offered card whose site is already witnessed (a
  // shared dest-fallback site can be witnessed by another origin's contract) or
  // whose site is covered by a twin. ACCEPTED rows stay: filing that witnessed
  // survey is the one payment the work has earned.
  for (const j of jobs.slice()) {
    if (j.kind !== 'explore' || j.originSystem !== sysId || j.state !== 'offered') continue;
    const slot = jobSlotOf(j);
    const site = slot == null ? null : resolveExploreSite(ctx, sysId, slot);
    if (!site || exploreVisitedHas(ctx, site.landmark.id) || exploreTwin(ctx, sysId, slot, j)) {
      detachJobSlot(ctx, j, 'explore');
    }
  }
  // Issue #473: fill up to EXPLORE_SLOTS_PER_SYSTEM (2) concurrent live
  // surveys by scanning every surveyable landmark index (0..siteCount-1) in
  // order. Witnessed landmarks are skipped (#327), so systems with > 2
  // landmarks (e.g. `hush` -> `th_veil`) advance into open board seats once
  // earlier sites are witnessed without increasing the 2-card concurrent cap.
  let liveCount = 0;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j && j.kind === 'explore' && j.originSystem === sysId
      && (j.state === 'offered' || j.state === 'accepted')) {
      liveCount++;
    }
  }
  if (liveCount > EXPLORE_SLOTS_PER_SYSTEM) {
    for (let i = jobs.length - 1; i >= 0 && liveCount > EXPLORE_SLOTS_PER_SYSTEM; i--) {
      const j = jobs[i];
      if (j && j.kind === 'explore' && j.originSystem === sysId && j.state === 'offered') {
        jobs.splice(i, 1);
        liveCount--;
      }
    }
  }
  const siteCap = Math.max(EXPLORE_SLOTS_PER_SYSTEM, exploreSiteCount(ctx, sysId));
  for (let slot = 0; slot < siteCap && liveCount < EXPLORE_SLOTS_PER_SYSTEM; slot++) {
    if (jobSlotTaken(jobs, sysId, slot, 'explore')) continue;
    if (!resolveExploreSite(ctx, sysId, slot)) continue;
    const next = makeExploreJob(ctx, sysId, slot);
    if (next) {
      jobs.push(next);
      liveCount++;
    }
  }
}





/** Issue #327: true when every survey site this dock can post is already
 * witnessed and no live explore row remains. The board says why the section is
 * empty instead of letting the career silently vanish at the berth. */
function exploreBoardExhausted(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return false;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return false;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind === 'explore' && j.originSystem === sysId
      && (j.state === 'offered' || j.state === 'accepted')) return false;
  }
  let seen = false;
  const siteCap = Math.max(EXPLORE_SLOTS_PER_SYSTEM, exploreSiteCount(ctx, sysId));
  for (let slot = 0; slot < siteCap; slot++) {
    const site = resolveExploreSite(ctx, sysId, slot);
    if (!site) continue;
    seen = true;
    if (!exploreVisitedHas(ctx, site.landmark.id)) return false;
  }
  return seen;
}

function replaceExploreJob(ctx, job) {
  const slot = detachJobSlot(ctx, job, 'explore');
  if (slot == null) return;
  const jobs = ctx.world.jobs;
  const origin = job.originSystem;
  // Refill the same slot first (preserves same-slot replacement on offered or
  // accepted expiry for an unwitnessed site, e.g. Wave 78e & #327).
  if (resolveExploreSite(ctx, origin, slot)) {
    const next = makeExploreJob(ctx, origin, slot);
    if (next) {
      jobs.push(next);
      return;
    }
  }
  // Issue #473: when the retired slot is now witnessed (#327), advance the
  // freed board seat to the next unwitnessed landmark (e.g. `hush` -> `th_veil`)
  // without exceeding EXPLORE_SLOTS_PER_SYSTEM concurrent live surveys.
  let liveCount = 0;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j && j.kind === 'explore' && j.originSystem === origin
      && (j.state === 'offered' || j.state === 'accepted')) {
      liveCount++;
    }
  }
  if (liveCount >= EXPLORE_SLOTS_PER_SYSTEM) return;
  const siteCap = Math.max(EXPLORE_SLOTS_PER_SYSTEM, exploreSiteCount(ctx, origin));
  for (let s = 0; s < siteCap; s++) {
    if (s === slot || jobSlotTaken(jobs, origin, s, 'explore')) continue;
    const next = makeExploreJob(ctx, origin, s);
    if (next) {
      jobs.push(next);
      return;
    }
  }
}

function spyStationName(sysId, fallback) {
  const label = fallback ?? 'the far dock';
  if (!Object.hasOwn(SYSTEMS, sysId)) return label;
  const raw = SYSTEMS[sysId].station?.name ?? SYSTEMS[sysId].name;
  if (typeof raw !== 'string') return label;
  const cleaned = stripControlChars(raw).trim().slice(0, NAME_MAX);
  return cleaned || label;
}

function spyEmployerName(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return '';
  return factionDisplayName(SYSTEMS[sysId].faction);
}

function spyDestFaction(origin, destId) {
  if (!destId || !Object.hasOwn(SYSTEMS, destId) || !Object.hasOwn(SYSTEMS, origin)) return null;
  const destFac = SYSTEMS[destId].faction;
  if (typeof destFac !== 'string' || !Object.hasOwn(FACTIONS, destFac)) return null;
  const employer = SYSTEMS[origin].faction;
  if (typeof employer === 'string' && destFac === employer) return null;
  return destFac;
}

function applySpyExpose(ctx, origin, destId) {
  const destFac = spyDestFaction(origin, destId);
  if (!destFac) return;
  writeFactionStanding(ctx, destFac, SPY_EXPOSE_DELTA);
}

function espionageDestEligible(origin, dest) {
  if (!origin || !dest || origin === dest) return false;
  if (!Object.hasOwn(SYSTEMS, origin) || !Object.hasOwn(SYSTEMS, dest)) return false;
  const home = SYSTEMS[origin];
  const far = SYSTEMS[dest];
  if (!home || !far || !home.station || !far.station) return false;
  const employer = home.faction;
  const targetFac = far.faction;
  if (typeof employer !== 'string' || !Object.hasOwn(FACTIONS, employer) || employer === 'unknowables') {
    return false;
  }
  if (typeof targetFac !== 'string' || !Object.hasOwn(FACTIONS, targetFac) || targetFac === 'unknowables') {
    return false;
  }
  return targetFac !== employer;
}

function originCanPostEspionage(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return false;
  const home = SYSTEMS[sysId];
  if (!home || !home.station) return false;
  const employer = home.faction;
  return typeof employer === 'string' && Object.hasOwn(FACTIONS, employer) && employer !== 'unknowables';
}

function espionageRivalList(origin) {
  if (!originCanPostEspionage(origin)) return [];
  const gateRivals = [];
  const seen = new Set();
  const gates = SYSTEMS[origin].gates;
  if (Array.isArray(gates)) {
    for (let i = 0; i < gates.length; i++) {
      const gate = gates[i];
      const to = gate && typeof gate.to === 'string' ? gate.to : null;
      if (!to || seen.has(to)) continue;
      if (!Object.hasOwn(SYSTEMS, to)) continue;
      if (!espionageDestEligible(origin, to)) continue;
      seen.add(to);
      gateRivals.push(to);
    }
  }
  if (gateRivals.length > 0) return gateRivals;
  const allRivals = [];
  const keys = Object.keys(SYSTEMS);
  for (let i = 0; i < keys.length; i++) {
    const to = keys[i];
    if (!Object.hasOwn(SYSTEMS, to)) continue;
    if (!espionageDestEligible(origin, to)) continue;
    allRivals.push(to);
  }
  return allRivals;
}

function resolveEspionageDest(ctx, origin, slot) {
  if (!Object.hasOwn(SYSTEMS, origin)) return null;
  // Issue #236: slot 2 resolves EXPLICITLY to the same first eligible rival as
  // introductory slot 0 — it must never reach the non-1 fallback by accident.
  // Offer and acceptance both come through here, so they cannot disagree.
  const n = slot === COURIER_SHADOW.slot ? 0 : (slot === 1 ? 1 : 0);
  const list = espionageRivalList(origin);
  if (n >= list.length) return null;
  const dest = list[n];
  return dest && espionageDestEligible(origin, dest) ? dest : null;
}

function spyCardDestName(ctx, job, origin, slot) {
  const dest = resolveEspionageDest(ctx, origin, slot);
  if (dest) return formatStationSystem(dest, 'the far dock');
  const fallback = job && typeof job.destSystem === 'string' ? job.destSystem : null;
  if (fallback && Object.hasOwn(SYSTEMS, fallback)) return formatStationSystem(fallback, 'the far dock');
  return 'the far dock';
}

function nextEspionageId(jobs, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const prefix = `spy-${sysId}-`;
  let n = spySeq;
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^(0|[1-9][0-9]*)$/.test(rest)) continue;
    const k = Number(rest);
    if (k >= n) n = k + 1;
  }
  let id = `${prefix}${n}`;
  while (jobs.some((j) => j.id === id)) {
    n += 1;
    id = `${prefix}${n}`;
  }
  spySeq = n + 1;
  return id;
}

function makeEspionageJob(ctx, sysId, slot) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const dest = resolveEspionageDest(ctx, sysId, slot);
  if (!dest) return null;
  const id = nextEspionageId(ctx.world.jobs, sysId);
  if (!id) return null;
  const destName = formatStationSystem(dest, 'the far dock');
  const homeName = spyStationName(sysId, 'the home dock');
  const employerName = spyEmployerName(sysId);
  const employerLine = employerName ? ` for ${employerName}` : '';
  return {
    id,
    kind: 'espionage',
    slot,
    originSystem: sysId,
    destSystem: dest,
    title: `Spy at ${destName}`,
    detail: `Gather at ${destName}. File at ${homeName}${employerLine}.`,
    reward: explorePayBase(),
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + MINING_DEADLINE,
  };
}

// ---------- Courier shadowing (#236/#237) ----------
// One extra, clearly titled posting at the SAME Jobs desk, in its own slot and
// its own capacity. Every shared espionage path is gated on the exact
// `mission` value, never on the slot number, so the two introductory postings
// behave exactly as they did before this subtype existed.

/** The courier hull's collision extent; the motion corridor must contain it. */
function shadowHullRadius() {
  // ONE definition, shared with the materialization recertificate in world.js.
  return shadowHullExtent();
}

/**
 * The posted destination for a shadow offer: the SAME first eligible rival the
 * introductory slot 0 uses, and only when its one deterministic route passes
 * the full clearance certificate. A missing gate, a zero direction or unsafe
 * geometry simply omits the offer — this is a certificate, not a route search.
 */
function resolveShadowDest(ctx, origin) {
  const dest = resolveEspionageDest(ctx, origin, COURIER_SHADOW.slot);
  if (!dest) return null;
  return certifyShadowSystem(dest, { hullRadius: shadowHullRadius() }).ok ? dest : null;
}

function shadowSystemName(sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return 'the far system';
  return SYSTEMS[sysId].name || sysId;
}

/** The human briefing. Same station/gate reference and numbers the API gives. */
function shadowBriefing(ctx, sysId, dest, name, pay) {
  const route = shadowRoute(SYSTEMS[dest]);
  const destSys = shadowSystemName(dest);
  const destDock = spyStationName(dest, 'the far dock');
  const homeName = spyStationName(sysId, 'the home dock');
  const employerName = spyEmployerName(sysId);
  const employerLine = employerName ? ` for ${employerName}` : '';
  const gateName = route.ok && route.gateTo ? shadowSystemName(route.gateTo) : 'the first';
  const mins = Math.round(COURIER_SHADOW.deadlineSeconds / 60);
  // Finding 5: there are two opposite perpendicular positions, and the wrong
  // one is 1800 units from the courier. Name the side the way a pilot can fly
  // it — and say which way up, because "your right" only means one place once
  // the frame is fixed: upright, world up, facing the first gate from the
  // dock. That is the same reference the API's rendezvous prose states, and
  // the word comes from shadowRendezvousSide(), which a focused pin checks
  // against the numeric T the route and the API both publish.
  const side = shadowRendezvousSide();
  return `${name} runs a quiet local errand out of ${destDock} in ${destSys}. `
    + `Hold off that dock upright, world up, and face the ${gateName} gate: the rendezvous is `
    + `${COURIER_SHADOW.rendezvousRange} units out to your ${side}, square across that `
    + `gate lane. Find the name with ordinary targeting, hold `
    + `${COURIER_SHADOW.minRange}–${COURIER_SHADOW.maxRange} units with clear sight for `
    + `${COURIER_SHADOW.requiredSeconds} accumulated seconds, then file at ${homeName}${employerLine} `
    + `for ${pay} UU within ${mins} minutes of accepting. Docking does not gather this report. `
    + `Crowding inside ${COURIER_SHADOW.minRange} units attracts attention.`;
}

/**
 * Insert one INTRODUCTORY espionage row.
 *
 * The espionage family is now two kinds of row in one list, and several shared
 * readers (and the boot suite) take "the first live espionage row for this
 * system" as the introductory one. A replaced introductory posting is pushed
 * at the end of world.jobs, which would land it AFTER a shadow row created
 * earlier. Keep introductory rows ahead of this employer's shadow row so the
 * family's existing order is exactly what it was before the subtype existed.
 * Ordering only: no state, capacity or penalty behaviour changes here.
 */
function pushIntroEspionageJob(jobs, job) {
  for (let i = 0; i < jobs.length; i++) {
    const row = jobs[i];
    if (isShadowJob(row) && row.originSystem === job.originSystem) {
      jobs.splice(i, 0, job);
      return;
    }
  }
  jobs.push(job);
}

/**
 * Issue #239: may THIS dock brief THIS assignment right now? Read-only.
 *
 * The employer dock can brief before the pilot ever flies; the destination
 * dock helps reacquisition. Everything else must hold: a valid accepted
 * contract with a live future deadline, real origin/destination systems, a
 * named target and record, a contract that still passes the existing strict
 * state/quote validation, and a destination whose static route resolves. The
 * brief speaks real route geometry, so a contract it cannot verify refuses.
 */
function shadowBriefable(ctx, job, sysId) {
  if (!isShadowJob(job) || job.state !== 'accepted') return false;
  if (typeof sysId !== 'string' || !sysId) return false;
  if (job.originSystem !== sysId && job.destSystem !== sysId) return false;
  if (!Number.isFinite(job.deadline) || ctx.world.time >= job.deadline) return false;
  const { originSystem: origin, destSystem: dest } = job;
  if (typeof origin !== 'string' || !Object.hasOwn(SYSTEMS, origin)) return false;
  if (typeof dest !== 'string' || !Object.hasOwn(SYSTEMS, dest)) return false;
  if (typeof job.target !== 'string' || !job.target) return false;
  if (typeof job.recordId !== 'string' || !job.recordId) return false;
  if (!sanitizeShadowState(job.shadow, job)) return false;
  return shadowRoute(SYSTEMS[dest]).ok === true;
}

/** Every assignment this dock can brief, in the job list's own order. */
function shadowBriefableJobs(ctx, sysId) {
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return [];
  return jobs.filter((job) => shadowBriefable(ctx, job, sysId));
}

/**
 * The flight plan a local face can read off an assignment sheet: the three
 * route facts the posted briefing lacks — far turnaround distance, the
 * out-and-back shuttle, the endpoint pivot — plus the tactic they imply.
 *
 * All STATIC route geometry, never a sighting. No current position, live
 * handle, arrival estimate, occluder, NPC intent or record id, so
 * `peekShadow`'s non-disclosure contract is untouched.
 */
function shadowFlightPlanBrief(job) {
  const dock = spyStationName(job.destSystem, 'the far dock');
  const name = typeof job.target === 'string' && job.target ? job.target : 'the courier';
  return `Flight-plan brief for ${name} (${job.id}) at ${dock}: the courier shuttles out and back between `
    + `the rendezvous and a turnaround ${COURIER_SHADOW.farRange} units from that dock along the same line. `
    + 'It stops to pivot at either end. Match its speed on the straight; ease off when it turns so you do '
    + 'not crowd it.';
}

/** Live shadow rows for one employer (offered or accepted). */
function shadowRowsFor(jobs, sysId) {
  let n = 0;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (!isShadowJob(j) || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    n += 1;
  }
  return n;
}

/** One fresh shadow offer, or null when this employer cannot safely post one. */
function makeShadowJob(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  if (!originCanPostEspionage(sysId)) return null;
  const dest = resolveShadowDest(ctx, sysId);
  if (!dest) return null;
  const id = nextEspionageId(ctx.world.jobs, sysId);
  if (!id) return null;
  const recordId = shadowRecordId(id);
  if (!recordId) return null; // the prefixed id would exceed the persisted bound
  const name = shadowCourierName(id);
  if (!name) return null;
  const pay = clampJobPay(jobPayFor(ctx, sysId, explorePayBase()));
  if (!Number.isFinite(pay) || pay <= 0) return null;
  const premium = clampJobPay(pay + Math.round(pay * COURIER_SHADOW.deepPremium));
  const deepPay = premium > pay ? premium : 0;
  const shadow = freshShadowState(deepPay);
  // Issue #240: exactly one authored pairing acquires the exclusive conflict,
  // and only on a FRESH offer with a real optional dossier. Every way this can
  // fall short — the wrong pairing, no dossier premium, no headroom under the
  // existing pay bound, or no cryptographic UUID source in this context —
  // simply posts the ordinary v2 job below, with no conflict, no exclusivity
  // copy, no partial v3 row and no exception.
  const conflict = makeShadowConflict(sysId, dest, deepPay);
  return {
    id,
    kind: 'espionage',
    mission: COURIER_SHADOW.mission,
    slot: COURIER_SHADOW.slot,
    originSystem: sysId,
    destSystem: dest,
    target: name,
    recordId,
    // The exclusivity is named in the TITLE and stated in full in the derived
    // term lines beside the reward. It is deliberately NOT appended to
    // `detail`: the existing briefing already runs close to the persisted
    // detail bound, and an appended paragraph would be silently truncated on
    // the first save round-trip. The derived terms cannot truncate.
    title: conflict ? 'Shadow courier — exclusive Ledger dossier' : 'Shadow courier',
    detail: shadowBriefing(ctx, sysId, dest, name, pay),
    reward: pay,
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + COURIER_SHADOW.deadlineSeconds,
    shadow: conflict ? { ...shadow, v: 3, conflict } : shadow,
  };
}

/**
 * The fresh conflict for one candidate posting, or null for an ordinary v2.
 *
 * C = D + round(D x 0.50), clamped to the existing job-pay bound, and C must
 * be strictly greater than D — at D = the bound there is no higher valid
 * amount, so the scenario declines rather than quoting a premium it cannot
 * pay. The token is generated ONCE here, from the platform's cryptographic
 * UUID source; it is never derived from a job or record id, never regenerated
 * on load, and a repost gets a new one.
 */
function makeShadowConflict(origin, dest, deepPay) {
  if (origin !== DOSSIER_CONFLICT.originSystem || dest !== DOSSIER_CONFLICT.destSystem) return null;
  if (!Object.hasOwn(FACTIONS, DOSSIER_CONFLICT.employerFaction)) return null;
  if (!Object.hasOwn(FACTIONS, DOSSIER_CONFLICT.buyerFaction)) return null;
  if (SYSTEMS[origin]?.faction !== DOSSIER_CONFLICT.employerFaction) return null;
  if (SYSTEMS[dest]?.faction !== DOSSIER_CONFLICT.buyerFaction) return null;
  // ONE bounded arithmetic, shared with the strict validator: C = D + 50%,
  // clamped to the persisted pay bound and strictly greater than D. At the
  // bound there is no higher valid amount, so this returns null and the
  // caller posts an ordinary v2 job.
  const buyerPay = conflictBuyerPay(deepPay);
  if (buyerPay === null || buyerPay !== clampJobPay(buyerPay)) return null;
  const evidenceId = newEvidenceId();
  if (!evidenceId) return null; // no secure UUID source: post an ordinary v2
  return freshConflictState(evidenceId, buyerPay);
}

/**
 * Replace a finished shadow row. An expired UNACCEPTED offer never creates a
 * courier and never writes standing; the repost carries a new job id, a new
 * record id and a freshly displayed quote. Slot 2 never receives an
 * introductory offer.
 */
/**
 * Session-only presentation latch. Keyed on the JOB OBJECT, so a reload or a
 * save restore — both of which rebuild the row — drops the latch and the
 * warning renders again before any further grace is consumed. It never
 * restores spent grace, and nothing here is serialized.
 */
const shadowPresented = new WeakSet();

/**
 * Last frame's shared projection, by job id. The Jobs card, the HUD status
 * line and the read-only API all read THIS, never a second rule set.
 */
const shadowProjection = new Map();

/** The live hull instantiated for `rec`, or null. Never a nearest-ship guess. */
function shadowLiveShip(ctx, rec) {
  const ships = Array.isArray(ctx.ships) ? ctx.ships : null;
  if (!ships || !rec) return null;
  for (let i = 0; i < ships.length; i++) {
    const live = ships[i];
    if (live && live.record === rec && live.object) return live;
  }
  return null;
}

/** The only runtime obstruction classes this slice tests. */
function shadowBodies(ctx) {
  const sysId = ctx.world.currentSystem;
  const pos = ctx.systems?.[sysId]?.station?.position;
  const station = Array.isArray(pos) && pos.length >= 3
    ? { x: pos[0], y: pos[1], z: pos[2] }
    : null;
  const rocks = ctx.asteroids && Array.isArray(ctx.asteroids.list) ? ctx.asteroids.list : null;
  return { station, asteroids: rocks };
}

/** Everything one mission frame needs, read once. No world writes. */
function shadowFrameInputs(ctx, job) {
  const dest = job.destSystem;
  const sameSystem = ctx.world.currentSystem === dest;
  const rec = findShadowCourier(ctx, job);
  const shipObj = ctx.ship?.object;
  const hull = ctx.player && Number.isFinite(ctx.player.hull) ? ctx.player.hull : 1;
  const out = {
    accepted: job.state === 'accepted',
    expired: Number.isFinite(job.deadline) && ctx.world.time >= job.deadline,
    playerAlive: hull > 0,
    docked: ctx.flags.docked === true,
    berthHold: ctx.flags.berthHold === true,
    paused: ctx.flags.paused === true,
    jumping: ctx.gate?.jumping === true,
    sameSystem,
    courierAlive: !!rec && rec.state !== 'dead' && rec.state !== 'captured'
      && rec.state !== 'derelict' && rec.state !== 'inTransit',
    courierPresent: false,
    certified: false,
    inCorridor: false,
    selected: false,
    distance: null,
    sightClear: false,
    acquired: Number.isFinite(job.progress) && job.progress >= 1,
    warningPresented: shadowPresented.has(job),
    courierName: job.target,
    destName: shadowSystemName(dest),
    employerStation: spyStationName(job.originSystem, 'the home dock'),
    payQuoted: job.payQuoted,
    secondsLeft: job.deadline - ctx.world.time,
    chartBinding: shadowChartBinding(ctx),
    // Issue #239 / Phase 3 (#443): the CURRENTLY mounted eye & stealth rig,
    // read raw every frame. The pure evaluator owns strictness.
    scannerTier: ctx.world.scanner,
    ...shadowStealthInputs(ctx),
    liveId: null,
  };
  if (!sameSystem || !out.courierAlive || !shipObj || !Object.hasOwn(SYSTEMS, dest)) return out;
  const live = shadowLiveShip(ctx, rec);
  if (!live || (live.state && live.state.destroyed)) return out;
  out.courierPresent = true;
  const route = shadowRoute(SYSTEMS[dest]);
  const hullR = shadowHullRadius();
  // The certificate is re-read every frame: the static bounds AND the planets,
  // which are the one solid body that moves. Losing it pauses every timer
  // BEFORE any line-of-sight claim is made.
  out.certified = certifyShadowSystem(dest, { hullRadius: hullR }).ok
    && shadowPlanetsClear(route, ctx.planetBodies);
  const cp = live.object.position;
  out.inCorridor = pointInCorridor(route, cp.x, cp.y, cp.z, hullR);
  out.selected = !!(ctx.targets && ctx.targets.current === live);
  const pp = shipObj.position;
  out.distance = Math.hypot(cp.x - pp.x, cp.y - pp.y, cp.z - pp.z);
  out.sightClear = shadowSightClear(pp.x, pp.y, pp.z, cp.x, cp.y, cp.z, shadowBodies(ctx));
  out.liveId = live.id ?? null;
  return out;
}

/**
 * Compute extra courier-shadow suspicion and lock-range modifiers from the
 * mounted fit's Cold-Running Stealth Rig / Wolfeye T3–T4 / hull affinity
 * (Phase 3 #443). Leaves stock, Wolfeye Mk I, and Wolfeye Mk II without stealth
 * gear bit-identical (suspicionMult === 1, stealthCloseMult === 1).
 */
function shadowStealthInputs(ctx) {
  const fit = resolveMountedFit(ctx);
  if (!fit) return { suspicionMult: 1, stealthCloseMult: 1, lockRange: U.TARGET_RANGE };
  // `deepSuspicionGainFor(ctx.world.scanner)` already accounts for stock (0),
  // Wolfeye Mk I (1), and Wolfeye Mk II (2). Only apply extra sensor reduction
  // for T3/T4 sensors (`fit.scannerTier >= 3`) when `ctx.world.scanner >= 2`,
  // plus any Cold-Running / Stealth Rig multiplier (`fit.stealthSuspMult < 1`).
  let sensorExtra = 1;
  if (fit.scannerTier >= 3 && ctx.world?.scanner >= 2
    && Number.isFinite(fit.sensorSuspMult) && fit.sensorSuspMult > 0 && fit.sensorSuspMult < 0.75) {
    sensorExtra = fit.sensorSuspMult / 0.75;
  }
  const stealthRigMult = Number.isFinite(fit.stealthSuspMult) && fit.stealthSuspMult > 0 && fit.stealthSuspMult < 0.999
    ? Math.max(0.35, fit.stealthSuspMult)
    : 1;
  const combined = sensorExtra * stealthRigMult;
  const suspicionMult = combined < 0.999 ? Math.max(0.25, combined) : 1;
  const stealthCloseMult = stealthRigMult;
  const lockRange = effectiveTargetRange(ctx);
  return { suspicionMult, stealthCloseMult, lockRange };
}

function shadowChartBinding(ctx) {
  const code = codeOf(ctx, 'chart');
  return typeof code === 'string' && code ? shortLabel(code) : 'M';
}

/**
 * End one shadow assignment. No faction standing is ever written here: the
 * subtype is explicitly excluded from applySpyExpose, and mission failure adds
 * no second penalty on top of ordinary combat or law.
 */
function endShadowJob(ctx, job, text, wasAccepted) {
  job.state = 'failed';
  if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
  ctx.emit('commLine', { text });
  shadowProjection.delete(job.id);
  replaceShadowJob(ctx, job);
  requestAutosave(ctx);
}

/**
 * Per-frame mission integration for every accepted shadow assignment.
 *
 * Mission time is capped at COURIER_SHADOW.frameSeconds per VISIBLE rendered
 * frame and never exceeds elapsed simulation or presentation time; a delayed
 * or resumed frame drops its backlog instead of replaying it as substeps.
 * Returns true when the Jobs board must redraw.
 */
function tickShadowFrame(ctx, dt) {
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return false;
  const hidden = typeof document !== 'undefined' && document.hidden === true;
  const gapMs = Number.isFinite(ctx.frameGapMs) ? ctx.frameGapMs : 0;
  const stalled = gapMs > SUSPEND_AFTER_MS;
  const presentedDt = gapMs > 0 ? gapMs / 1000 : dt;
  const step = stalled ? 0 : shadowFrameSeconds(dt, presentedDt, !hidden);
  let dirty = false;
  for (let i = jobs.length - 1; i >= 0; i--) {
    const job = jobs[i];
    if (!isShadowJob(job) || job.state !== 'accepted') continue;
    // Issue #240: a row CLAIMING v3 must satisfy the complete contract before
    // this frame reconstructs anything from it. The pure integrator cannot
    // refuse, so refusing here is what keeps a malformed conflict from being
    // rebuilt frame after frame and eventually settled. The slow tick below
    // ends the assignment; nothing is integrated or written in the meantime.
    if (job.shadow?.v === 3 && !shadowConflictJobValid(job)) continue;
    const input = shadowFrameInputs(ctx, job);
    const out = stepShadow(job.shadow, input, step);
    job.shadow = out.shadow;
    // The public id is a HANDLE TO A DETECTABLE CONTACT, not proof the hull
    // exists somewhere. It is published only when the exact bound courier
    // meets the same eligibility ordinary nearby targeting uses — instantiated,
    // undestroyed and inside the inclusive targeting range — whatever the
    // player's retained selection says.
    out.currentTargetId = out.detectable ? input.liveId : null;
    shadowProjection.set(job.id, out);
    // Present a latched warning — a new crossing, or one restored from a save
    // — on a real visible frame, and only then may grace resume.
    if (step > 0 && job.shadow.warned && !shadowPresented.has(job)) {
      ctx.emit('commLine', { text: input.acquired && job.shadow.deep?.state === 'pursuing'
        ? SHADOW_COPY.deepWarning(input.courierName) : SHADOW_COPY.warning(input.courierName) });
      shadowPresented.add(job);
      requestAutosave(ctx);
    }
    if (out.exposed) {
      endShadowJob(ctx, job, SHADOW_COPY.exposed, true);
      dirty = true;
      continue;
    }
    if (out.completed && !input.acquired) {
      // One operation: the exact save invariant is progress 1 WITH 30 s.
      job.progress = 1;
      job.shadow.observedSeconds = COURIER_SHADOW.requiredSeconds;
      ctx.emit('commLine', { text: out.instruction });
      requestAutosave(ctx);
      dirty = true;
    }
    if (out.deepCompleted || out.deepClosed) {
      ctx.emit('commLine', { text: out.instruction });
      requestAutosave(ctx);
      dirty = true;
    }
  }
  return dirty;
}

/**
 * Slow-tick lifecycle for one shadow row: deadline, destination validity,
 * the single deferred creation attempt, target loss and employer settlement.
 * Returns `{ settled, dirty }`; the caller owns the board refresh.
 */
function tickShadowJob(ctx, job) {
  const origin = job.originSystem;
  const dest = job.destSystem;
  const live = job.state === 'offered' || job.state === 'accepted';
  if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
    const wasAccepted = job.state === 'accepted';
    // Check expiry BEFORE settlement: an acquired report filed late is late.
    endShadowJob(ctx, job, wasAccepted ? SHADOW_COPY.expired + '.' : SHADOW_COPY.postingWithdrawn + '.', wasAccepted);
    return { settled: false, dirty: true };
  }
  if (job.state !== 'accepted') return { settled: false, dirty: false };
  // The subtype is EXCLUDED from the legacy invalid-destination path: an
  // accepted assignment is bound to the destination it was posted with, and
  // its own validity is the route certificate, re-checked at materialization
  // and on every mission frame.
  if (!Object.hasOwn(SYSTEMS, origin) || !Object.hasOwn(SYSTEMS, dest) || job.need !== 1) {
    endShadowJob(ctx, job, SHADOW_COPY.lost + '.', true);
    return { settled: false, dirty: true };
  }
  const shadow = job.shadow;
  if (!shadow || typeof shadow !== 'object') {
    endShadowJob(ctx, job, SHADOW_COPY.lost + '.', true);
    return { settled: false, dirty: true };
  }
  // Issue #240: a malformed v3 fails closed BEFORE any original payout, not
  // just before a buyer payout. It ends as an ordinary lost assignment — it is
  // never downgraded into a payable v2/basic row, and the employer never pays
  // on evidence the game cannot validate.
  if (shadow.v === 3 && !shadowConflictJobValid(job)) {
    endShadowJob(ctx, job, SHADOW_COPY.lost + '.', true);
    return { settled: false, dirty: true };
  }
  const acquired = Number.isFinite(job.progress) && job.progress >= 1;
  if (shadow.courierCreated !== true) {
    // ONE attempt, and only once the destination bank exists. A false marker
    // is permission to create; it is never permission to replace a lost hull.
    if (!shadowBankReady(ctx, dest)) return { settled: false, dirty: false };
    const rec = createShadowCourier(ctx, job, dest);
    if (!rec) {
      endShadowJob(ctx, job, SHADOW_COPY.lost + '.', true);
      return { settled: false, dirty: true };
    }
    shadow.courierCreated = true; // same synchronous operation as the insert
    requestAutosave(ctx);
  } else if (shadowBankReady(ctx, dest)) {
    // Once created, a missing or ended bound record is target LOSS, never a
    // respawn. After the report is acquired, losing the courier cannot revoke it.
    const rec = findShadowCourier(ctx, job);
    const gone = !rec || rec.state === 'dead' || rec.state === 'captured'
      || rec.state === 'derelict' || rec.state === 'inTransit';
    if (gone) {
      if (!acquired) {
        endShadowJob(ctx, job, SHADOW_COPY.lost + '.', true);
        return { settled: false, dirty: true };
      }
      if (['available', 'pursuing'].includes(shadow.deep?.state)) {
        job.shadow = closeShadowDossier(shadow, 'target-lost');
        ctx.emit('commLine', { text: 'Courier lost; dossier opportunity ended. Basic report still files before the deadline.' });
        shadowProjection.delete(job.id);
        requestAutosave(ctx);
      }
    }
  }
  if (!acquired) return { settled: false, dirty: false };
  if (!ctx.flags.docked || ctx.world.currentSystem !== origin) return { settled: false, dirty: false };
  // Terminal BEFORE the reward effects, so a repeated tick or a reload of the
  // resulting save cannot pay the same report twice.
  job.state = 'failed';
  // Issue #240: honouring is decided by the physical dock. Close the conflict
  // as `honored` in the SAME synchronous step, before any credit, standing,
  // contact or comm effect, so a re-entrant tick sees a terminal row and the
  // rival can never be paid afterwards. Ordinary settlement is never suspended
  // waiting for an extra dialogue.
  job.shadow = setShadowConflict(job.shadow, 'honored');
  const pay = shadowEarnedPay(job);
  noteJobOutcome(ctx, job, 'delivered', pay);
  if (pay > 0) ctx.world.credits += pay;
  const employer = SYSTEMS[origin].faction;
  if (typeof employer === 'string' && Object.hasOwn(FACTIONS, employer)) {
    writeFactionStanding(ctx, employer, MINING_REP);
  }
  rewardJobContacts(ctx, job);
  const employerName = factionDisplayName(employer);
  const repLine = employerName ? ' ' + employerName + ' standing +' + MINING_REP + '.' : '';
  const homeName = spyStationName(origin, 'the home dock');
  recordJobHistory(ctx, job, {
    title: job.title,
    summary: `Shadow report on ${job.target} filed at ${homeName}.`,
    pay,
    originSystem: origin,
    destSystem: dest,
    target: job.target,
    outcome: 'delivered',
  });
  // Issue #240: an exclusive assignment names the tier, the employer, the real
  // total and the ordinary reward it just earned, and says the rival closed.
  const honourLine = job.shadow?.conflict?.state === 'honored'
    ? ' ' + shadowHonourReceipt(job, pay, MINING_REP) : '';
  ctx.emit('commLine', {
    text: 'Shadow report on ' + job.target + ' filed at ' + homeName + ' — ' + pay + ' UU posted.' + repLine + honourLine,
  });
  shadowProjection.delete(job.id);
  replaceShadowJob(ctx, job);
  return { settled: true, dirty: true };
}

function replaceShadowJob(ctx, job) {
  // Issue #240: this is the single terminal funnel — settlement, expiry,
  // contact loss, exposure, posting withdrawal and Jobs-desk abandonment all
  // arrive here. A still-live conflict closes as `void` so no stale buyer row
  // survives the replacement. An already `honored` or `betrayed` conflict is
  // left exactly as its own branch wrote it.
  if (job && job.shadow) job.shadow = voidShadowConflict(job.shadow);
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  const idx = jobs.indexOf(job);
  if (idx >= 0) jobs.splice(idx, 1);
  shadowProjection.delete(job.id);
  // Release ownership ONCE, through the single terminal funnel every path
  // uses — settlement, expiry, contact loss, exposure and Jobs-desk
  // abandonment all arrive here. The dedicated hull is retired; no unrelated
  // record is killed or modified, and no later job reuses its id.
  releaseShadowCourier(ctx, job);
  // The next ordinary Jobs sync reposts with a NEW job id, a new record id and
  // a freshly displayed quote. No cooldown and no saved timer is introduced.
}

function syncEspionageJobs(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return;
  if (!originCanPostEspionage(sysId)) return;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (j.kind !== 'espionage' || j.originSystem !== sysId) continue;
    if (j.state !== 'offered') continue;
    // Issue #236: a VALID shadow row survives this sweep on its own terms.
    // An unknown espionage subtype is rejected outright rather than being
    // read as an introductory posting.
    if (j.mission !== undefined) {
      if (!isShadowJob(j) || !resolveShadowDest(ctx, sysId)) jobs.splice(i, 1);
      continue;
    }
    const slot = j.slot === 1 ? 1 : (j.slot === 0 ? 0 : null);
    const dest = slot == null ? null : resolveEspionageDest(ctx, sysId, slot);
    if (!dest) jobs.splice(i, 1);
  }
  const used = new Set();
  const bound = new Set();
  let count = 0;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'espionage' || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    // The introductory cap counts introductory rows ONLY, so both old slots
    // keep refilling normally whatever the shadow posting is doing.
    if (j.mission !== undefined) continue;
    count += 1;
    if (j.slot === 0 || j.slot === 1) used.add(j.slot);
    const liveSlot = jobSlotOf(j);
    const liveDest = liveSlot == null ? null : resolveEspionageDest(ctx, sysId, liveSlot);
    if (liveDest) bound.add(liveDest);
  }
  while (count < ESPIONAGE_SLOTS_PER_SYSTEM) {
    const slot = used.has(0) ? 1 : 0;
    const dest = resolveEspionageDest(ctx, sysId, slot);
    if (!dest || bound.has(dest)) break;
    const job = makeEspionageJob(ctx, sysId, slot);
    if (!job) break;
    pushIntroEspionageJob(jobs, job);
    used.add(slot);
    bound.add(dest);
    count += 1;
  }
  // Separate capacity: at most one offered or accepted shadow job per employer.
  // It shares the rival destination with slot 0 by design, so `bound` is not
  // consulted here.
  if (shadowRowsFor(jobs, sysId) < COURIER_SHADOW.slotsPerSystem) {
    const shadow = makeShadowJob(ctx, sysId);
    if (shadow) jobs.push(shadow);
  }
  // Keep the subtype LAST among this employer's espionage rows. Introductory
  // postings are spliced and re-pushed as they refill, so without this the
  // extra posting could drift ahead of them; every consumer that walks the
  // family in array order must still meet the two old slots first.
  orderShadowLast(jobs, sysId);
}

function orderShadowLast(jobs, sysId) {
  let row = null;
  let rowAt = -1;
  let lastIntro = -1;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'espionage' || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    if (isShadowJob(j)) {
      if (!row) {
        row = j;
        rowAt = i;
      }
    } else if (j.mission === undefined) {
      lastIntro = i;
    }
  }
  if (!row || lastIntro < rowAt) return;
  jobs.splice(rowAt, 1);
  jobs.push(row);
}





function replaceEspionageJob(ctx, job) {
  // Issue #236: the subtype owns its own factory and its own capacity; it must
  // never hand slot 2 to the introductory maker.
  if (isShadowJob(job)) {
    replaceShadowJob(ctx, job);
    return;
  }
  const slot = detachJobSlot(ctx, job, 'espionage');
  if (slot == null) return;
  const jobs = ctx.world.jobs;
  const origin = job.originSystem;
  if (!resolveEspionageDest(ctx, origin, slot)) return;
  const next = makeEspionageJob(ctx, origin, slot);
  if (next) pushIntroEspionageJob(jobs, next);
}

/**
 * All patrol-backed different-faction docked gate neighbors of `origin`, in
 * deterministic gate order. Pure, prototype-safe, zero-RNG.
 */
export function warCandidateDests(origin) {
  const out = [];
  if (typeof origin !== 'string' || !Object.hasOwn(SYSTEMS, origin)) return out;
  const employer = SYSTEMS[origin].faction;
  if (typeof employer !== 'string' || !Object.hasOwn(FACTIONS, employer)) return out;
  const gates = SYSTEMS[origin].gates;
  if (!Array.isArray(gates)) return out;
  const seen = new Set();
  for (let i = 0; i < gates.length; i++) {
    const gate = Object.hasOwn(gates, i) ? gates[i] : null;
    const to = gate && typeof gate.to === 'string' ? gate.to : null;
    if (!to || seen.has(to)) continue;
    if (!Object.hasOwn(SYSTEMS, to)) continue;
    if (to === origin) continue;
    const far = SYSTEMS[to];
    if (!far || !far.station) continue;
    const target = far.faction;
    if (typeof target !== 'string') continue;
    if (!Object.hasOwn(FACTIONS, target)) continue;
    if (target === employer) continue;
    // Issue #503: skip 0-patrol neighbors (e.g. lastbeacon -> hollowreach) so
    // hubs resolve to a neighbor that actually fields war-quarry patrols
    // (e.g. lastbeacon -> cg_vigil) instead of permanently posting 0 war cards.
    const patrols = far.cast && typeof far.cast === 'object' ? far.cast.patrols : 0;
    if (!(Number.isFinite(patrols) && patrols > 0)) continue;
    seen.add(to);
    out.push(to);
  }
  return out;
}

/**
 * Primary war target neighbor of `origin`. When `reputation` is omitted/null,
 * returns the first patrol-backed rival neighbor (structural order). When
 * `reputation` is supplied (Issue #504), skips `#494` gate-locked (`< -25`)
 * neighbors and returns the first reachable patrol-backed neighbor, or `null`
 * when every war neighbor is gate-locked.
 */
export function warDestId(origin, reputation = null) {
  const candidates = warCandidateDests(origin);
  if (candidates.length === 0) return null;
  const checkRep = reputation != null && typeof reputation === 'object' && !Array.isArray(reputation);
  if (!checkRep) return candidates[0];
  for (let i = 0; i < candidates.length; i++) {
    if (!destJumpRefused(candidates[i], reputation)) return candidates[i];
  }
  return null;
}

/**
 * Patrol-backed rival neighbors of `origin` that currently refuse inbound
 * jumps (`standing < -25`). Pure, prototype-safe, zero-RNG.
 */
export function warLockedDests(origin, reputation) {
  const candidates = warCandidateDests(origin);
  if (candidates.length === 0) return [];
  if (!reputation || typeof reputation !== 'object' || Array.isArray(reputation)) return [];
  const locked = [];
  for (let i = 0; i < candidates.length; i++) {
    if (destJumpRefused(candidates[i], reputation)) locked.push(candidates[i]);
  }
  return locked;
}

function warDisplayName(raw) {
  if (typeof raw !== 'string') return '';
  return stripControlChars(raw).trim().slice(0, NAME_MAX);
}

function warIdOrigin(job) {
  if (typeof job?.id !== 'string') return null;
  const parts = job.id.split('-');
  if (parts.length !== 3 || parts[0] !== 'war') return null;
  const sysId = parts[1];
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  return sysId;
}

/**
 * Validated destination system for a specific war contract row. Accepts
 * `job.destSystem` only when it is a real patrol-backed rival neighbor in
 * `warCandidateDests(origin)` (supporting multi-neighbor hubs like `veridian`
 * switching between `freehold` and `redmarch` without losing accepted jobs
 * across lockout changes), otherwise falls back to `candidates[0]` so stuffed
 * `destSystem` values can never retarget faction validation or standing writes.
 */
export function warJobDest(job) {
  const origin = warIdOrigin(job);
  if (!origin || job.originSystem !== origin) return null;
  const candidates = warCandidateDests(origin);
  if (candidates.length === 0) return null;
  const rawDest = typeof job.destSystem === 'string' ? job.destSystem : '';
  if (rawDest && candidates.includes(rawDest)) return rawDest;
  return candidates[0];
}

function warBank(ctx, sysId) {
  if (typeof sysId !== 'string' || !Object.hasOwn(SYSTEMS, sysId)) return null;
  const banks = ctx.world.recordBanks;
  if (banks && typeof banks === 'object' && !Array.isArray(banks)
    && Object.hasOwn(banks, sysId) && Array.isArray(banks[sysId])) {
    return banks[sysId];
  }
  if (ctx.world.currentSystem === sysId && Array.isArray(ctx.world.records)) {
    return ctx.world.records;
  }
  return null;
}

function warBankExists(ctx, sysId) {
  if (typeof sysId !== 'string' || !Object.hasOwn(SYSTEMS, sysId)) return false;
  const banks = ctx.world.recordBanks;
  if (banks && typeof banks === 'object' && !Array.isArray(banks)
    && Object.hasOwn(banks, sysId) && Array.isArray(banks[sysId])) {
    return true;
  }
  return ctx.world.currentSystem === sysId && Array.isArray(ctx.world.records);
}

function warRecordInBank(bank, recordId) {
  if (!Array.isArray(bank) || typeof recordId !== 'string') return null;
  for (let i = 0; i < bank.length; i++) {
    const rec = bank[i];
    if (rec && rec.id === recordId) return rec;
  }
  return null;
}

export function isEligibleWarQuarry(rec, origin, dest, boundIds) {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
  if (typeof origin !== 'string' || typeof dest !== 'string' || !dest) return false;
  if (rec.role !== 'patrol') return false;
  if (rec.classKey === 'ace' || rec.role === 'ace') return false;
  if (!Object.hasOwn(SYSTEMS, origin) || !Object.hasOwn(SYSTEMS, dest)) return false;
  const employer = SYSTEMS[origin].faction;
  const targetFac = SYSTEMS[dest].faction;
  if (typeof employer !== 'string' || !Object.hasOwn(FACTIONS, employer)) return false;
  if (typeof targetFac !== 'string' || !Object.hasOwn(FACTIONS, targetFac)) return false;
  if (targetFac === employer) return false;
  if (typeof rec.faction !== 'string' || rec.faction !== targetFac) return false;
  if (rec.system !== origin && rec.system !== dest) return false;
  if (rec.state === 'dead' || rec.state === 'captured') return false;
  if (typeof rec.id !== 'string' || !HUNT_RECORD_ID.test(rec.id)) return false;
  const name = warDisplayName(rec.name);
  if (!name) return false;
  if (isNamedGunName(rec.name) || isNamedGunName(name)) return false;
  if (boundIds && boundIds.has(rec.id)) return false;
  return true;
}

function warRecordValid(rec, bankSysId, origin, dest, allowAnySystem) {
  if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
  if (rec.role !== 'patrol' || rec.role === 'ace' || rec.classKey === 'ace') return false;
  if (rec.faction !== SYSTEMS[dest].faction) return false;
  if (allowAnySystem) {
    if (typeof rec.system !== 'string' || !Object.hasOwn(SYSTEMS, rec.system)) return false;
    if (bankSysId && rec.system !== bankSysId) return false;
    return true;
  }
  return rec.system === origin || rec.system === dest;
}

export function resolveWarRecord(ctx, job) {
  if (!ctx || !ctx.world || !job || typeof job !== 'object') return null;
  const origin = warIdOrigin(job);
  if (!origin || job.originSystem !== origin) return null;
  const dest = warJobDest(job);
  if (!dest) return null;
  if (typeof job.recordId !== 'string' || !HUNT_RECORD_ID.test(job.recordId)) return null;
  const originHit = warRecordInBank(warBank(ctx, origin), job.recordId);
  if (originHit) return warRecordValid(originHit, null, origin, dest, false) ? originHit : null;
  const destHit = warRecordInBank(warBank(ctx, dest), job.recordId);
  if (destHit) return warRecordValid(destHit, null, origin, dest, false) ? destHit : null;
  if (job.state !== 'accepted') return null;
  // Issue #501: an accepted war contract remains trackable and completable
  // when its bound patrol escapes into a 3rd (or further) system or transits
  // out of it, instead of silently closing on arrival.
  const banks = ctx.world.recordBanks;
  if (banks && typeof banks === 'object' && !Array.isArray(banks)) {
    const keys = Object.keys(banks);
    for (let i = 0; i < keys.length; i++) {
      const sysId = keys[i];
      if (sysId === origin || sysId === dest) continue;
      if (!Object.hasOwn(SYSTEMS, sysId)) continue;
      const bank = Object.hasOwn(banks, sysId) ? banks[sysId] : null;
      if (!Array.isArray(bank)) continue;
      const hit = warRecordInBank(bank, job.recordId);
      if (hit) return warRecordValid(hit, sysId, origin, dest, true) ? hit : null;
    }
  }
  const curSys = ctx.world.currentSystem;
  if (typeof curSys === 'string' && Object.hasOwn(SYSTEMS, curSys)
    && curSys !== origin && curSys !== dest
    && Array.isArray(ctx.world.records)) {
    const curHit = warRecordInBank(ctx.world.records, job.recordId);
    if (curHit) return warRecordValid(curHit, curSys, origin, dest, true) ? curHit : null;
  }
  return null;
}

function warCardName(ctx, job) {
  const rec = resolveWarRecord(ctx, job);
  let name = warDisplayName(rec && rec.name);
  if (!name) name = warDisplayName(job.target);
  if (!name || HUNT_RECORD_ID.test(name)) return WAR_FALLBACK_NAME;
  return name;
}

function warBoundRecordIds(jobs, origin, skipJob) {
  const bound = new Set();
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j === skipJob) continue;
    if (j.kind !== 'war') continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    // Issue #506: any already-accepted war contract claims its quarry record
    // galaxy-wide so rival hubs cannot stack duplicate contracts on the exact
    // same patrol, while unaccepted offers stay scoped to their own origin.
    if (j.state === 'offered' && j.originSystem !== origin) continue;
    if (typeof j.recordId === 'string' && j.recordId) bound.add(j.recordId);
  }
  return bound;
}

/**
 * Single derived offered-quote evaluator for war contracts (Issue #506):
 * target hull class base x employer standing rank multiplier -> origin epic &
 * faction-service `jobPayFor`, clamped to `0..PAY_QUOTED_MAX`.
 */
function warOfferPay(ctx, job, fallbackOrigin = null) {
  const origin = (job && typeof job.originSystem === 'string' && Object.hasOwn(SYSTEMS, job.originSystem))
    ? job.originSystem
    : (typeof fallbackOrigin === 'string' && Object.hasOwn(SYSTEMS, fallbackOrigin) ? fallbackOrigin : null);
  if (!origin) return 0;
  const rec = job ? resolveWarRecord(ctx, job) : null;
  return clampJobPay(jobPayFor(ctx, origin, warPayBase(ctx, origin, rec)));
}

function pickWarQuarry(ctx, origin, dest, boundIds) {
  if (!dest) return null;
  const destBank = warBank(ctx, dest);
  if (Array.isArray(destBank)) {
    for (let i = 0; i < destBank.length; i++) {
      if (isEligibleWarQuarry(destBank[i], origin, dest, boundIds)) return destBank[i];
    }
  }
  const originBank = warBank(ctx, origin);
  if (Array.isArray(originBank)) {
    for (let i = 0; i < originBank.length; i++) {
      if (isEligibleWarQuarry(originBank[i], origin, dest, boundIds)) return originBank[i];
    }
  }
  return null;
}

function nextWarId(jobs, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return null;
  const prefix = `war-${sysId}-`;
  let n = warSeq;
  for (let i = 0; i < jobs.length; i++) {
    const id = jobs[i].id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) continue;
    const rest = id.slice(prefix.length);
    if (!/^(0|[1-9][0-9]*)$/.test(rest)) continue;
    const k = Number(rest);
    if (k >= n) n = k + 1;
  }
  let id = `${prefix}${n}`;
  while (jobs.some((j) => j.id === id)) {
    n += 1;
    id = `${prefix}${n}`;
  }
  warSeq = n + 1;
  return id;
}

function makeWarJob(ctx, sysId, slot, rec, destOverride = null) {
  if (!Object.hasOwn(SYSTEMS, sysId) || !rec) return null;
  const rep = ctx.world?.reputation;
  const dest = destOverride ?? warDestId(sysId, rep);
  if (!dest) return null;
  if (!warCandidateDests(sysId).includes(dest)) return null;
  if (destJumpRefused(dest, rep)) return null;
  if (!isEligibleWarQuarry(rec, sysId, dest, null)) return null;
  const id = nextWarId(ctx.world.jobs, sysId);
  if (!id) return null;
  const name = warDisplayName(rec.name) || WAR_FALLBACK_NAME;
  const destName = SYSTEMS[dest].station?.name ?? SYSTEMS[dest].name ?? 'the far dock';
  const employerName = factionDisplayName(SYSTEMS[sysId].faction);
  const targetName = factionDisplayName(SYSTEMS[dest].faction);
  const employerLine = employerName ? ` ${employerName} pays on a witnessed kill.` : ' The posting dock pays on a witnessed kill.';
  const flagLine = targetName ? ` for ${targetName}` : '';
  return {
    id,
    kind: 'war',
    slot,
    originSystem: sysId,
    destSystem: dest,
    recordId: rec.id,
    target: name,
    title: `Strike ${name}`,
    detail: `${name} patrols ${destName}${flagLine}.${employerLine}`,
    reward: warPayBase(ctx, sysId, rec),
    need: 1,
    progress: 0,
    state: 'offered',
    deadline: ctx.world.time + MINING_DEADLINE,
  };
}

function warQuarryGone(rec, origin, dest) {
  if (!rec) return true;
  if (rec.state === 'dead' || rec.state === 'captured') return true;
  if (rec.role !== 'patrol' || rec.role === 'ace' || rec.classKey === 'ace') return true;
  if (rec.system !== origin && rec.system !== dest) return true;
  return false;
}

function syncWarJobs(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  const rep = ctx.world?.reputation;
  const dest = warDestId(sysId, rep);
  if (!dest) {
    for (let i = jobs.length - 1; i >= 0; i--) {
      const j = jobs[i];
      if (j.kind !== 'war' || j.originSystem !== sysId || j.state !== 'offered') continue;
      jobs.splice(i, 1);
    }
    return;
  }
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (j.kind !== 'war' || j.originSystem !== sysId || j.state !== 'offered') continue;
    const jDest = warJobDest(j);
    if (!jDest || jDest !== dest || destJumpRefused(jDest, rep)
      || isWarRecordAlreadyAccepted(jobs, j.recordId, j)) {
      jobs.splice(i, 1);
      continue;
    }
    const rec = resolveWarRecord(ctx, j);
    const originBankOn = warBankExists(ctx, sysId);
    const destBankOn = warBankExists(ctx, dest);
    if ((originBankOn || destBankOn) && (!rec || warQuarryGone(rec, sysId, dest) || !isEligibleWarQuarry(rec, sysId, dest, null))) {
      jobs.splice(i, 1);
    }
  }
  const used = new Set();
  let count = 0;
  const bound = warBoundRecordIds(jobs, sysId, null);
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'war' || j.originSystem !== sysId) continue;
    if (j.state !== 'offered' && j.state !== 'accepted') continue;
    count += 1;
    if (j.slot === 0 || j.slot === 1) used.add(j.slot);
  }
  while (count < WAR_SLOTS_PER_SYSTEM) {
    const rec = pickWarQuarry(ctx, sysId, dest, bound);
    if (!rec) break;
    const slot = used.has(0) ? 1 : 0;
    const job = makeWarJob(ctx, sysId, slot, rec, dest);
    if (!job) break;
    jobs.push(job);
    used.add(slot);
    bound.add(rec.id);
    count += 1;
  }
}





function replaceWarJob(ctx, job) {
  const slot = detachJobSlot(ctx, job, 'war');
  if (slot == null) return;
  const jobs = ctx.world.jobs;
  const origin = job.originSystem;
  const dest = warDestId(origin, ctx.world?.reputation);
  if (!dest) return;
  const bound = warBoundRecordIds(jobs, origin, null);
  let rec = pickWarQuarry(ctx, origin, dest, bound);
  if (!rec) {
    // Issue #367 / #503: the banks can be genuinely dry — every authored patrol in
    // both war systems is dead after a few strikes. Ask world.js's war
    // replenish for ONE bounded pick targeted at `dest` (it owns the cadence,
    // the authored patrol-cast cap, name uniqueness and the never-generate rule;
    // it only ever ADDS, so a kill stays a kill) and validate eligibility before
    // binding the fresh hull, so a completed strike refills its card with a
    // true `dest` quarry inside the same dock cycle.
    // Null (dest bank unvisited or at cap, no pick) leaves the slot empty for
    // the world tick.
    rec = requestWarReplenish(ctx, dest);
  }
  if (!rec || !isEligibleWarQuarry(rec, origin, dest, bound)) return;
  const next = makeWarJob(ctx, origin, slot, rec, dest);
  if (next) jobs.push(next);
}

function syncChainJobs(ctx, sysId) {
  if (!Object.hasOwn(SYSTEMS, sysId)) return;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  const keys = chainEmployerKeys();
  for (let i = 0; i < keys.length; i++) {
    const employerKey = keys[i];
    const origin = Object.hasOwn(CHAIN_ORIGIN, employerKey) ? CHAIN_ORIGIN[employerKey] : null;
    if (origin !== sysId) continue;
    if (liveChainForEmployer(jobs, employerKey)) continue;
    const employerFac = chainEmployerFaction(origin);
    if (!chainStandingGate(ctx.world?.reputation, employerFac)) continue;
    const job = makeChainJob(employerKey, 1);
    if (job) jobs.push(job);
  }
}

function chainCompleteDock(ctx, parsed) {
  if (!parsed) return null;
  if (parsed.step === 2) return chainDestSystem(parsed.employerKey, 2);
  return Object.hasOwn(CHAIN_ORIGIN, parsed.employerKey) ? CHAIN_ORIGIN[parsed.employerKey] : null;
}

function grantChainSku(ctx, employerKey) {
  if (typeof employerKey !== 'string') return false;
  const spec = chainGrantSpec(employerKey);
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return false;
  if (!Object.isFrozen(spec)) return false;
  if (!Object.hasOwn(spec, 'id') || !Object.hasOwn(spec, 'seat') || !Object.hasOwn(spec, 'slot')) {
    return false;
  }
  if (typeof spec.id !== 'string' || typeof spec.seat !== 'string' || typeof spec.slot !== 'string') {
    return false;
  }
  const idOk = (spec.id === 'dart' && isLauncherId(spec.id))
    || (spec.id === 'auto' && isTurretId(spec.id));
  if (!idOk) return false;
  const classKey = mountedClassKey(ctx);
  if (!canSeat(classKey, spec.seat)) return false;
  let row = null;
  if (spec.slot === 'launcher') {
    row = writeMountedGear(ctx, { launcher: spec.id });
    if (!row || row.launcher !== spec.id) return false;
  } else if (spec.slot === 'turret') {
    row = writeMountedGear(ctx, { turret: spec.id });
    if (!row || row.turret !== spec.id) return false;
  } else {
    return false;
  }
  return true;
}

function finishChainStep(ctx, job, parsed) {
  const origin = job.originSystem;
  const employer = chainEmployerFaction(origin);
  writeFactionStanding(ctx, employer, MINING_REP);
  const employerName = factionDisplayName(employer);
  const repLine = employerName ? ` ${employerName} standing +${MINING_REP}.` : '';
  const jobs = ctx.world.jobs;
  if (parsed.step < 3) {
    const copy = chainCardCopy(parsed.employerKey, parsed.step);
    recordJobHistory(ctx, job, {
      title: copy.title,
      summary: 'Chain paper filed — next step issued.',
      pay: 0,
      originSystem: origin,
      destSystem: ctx.world.currentSystem,
      outcome: 'delivered',
    });
    const idx = Array.isArray(jobs) ? jobs.indexOf(job) : -1;
    if (idx >= 0) jobs.splice(idx, 1);
    const next = makeChainJob(parsed.employerKey, parsed.step + 1);
    if (next && Array.isArray(jobs)) jobs.push(next);
    ctx.emit('commLine', { text: `${copy.title} filed.${repLine}` });
    return;
  }
  const pay = Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : 0;
  if (pay > 0) ctx.world.credits += pay;
  const granted = grantChainSku(ctx, parsed.employerKey);
  if (!granted && Number.isFinite(ctx.world.credits)) ctx.world.credits += 2;
  const grantLine = granted ? ' Gear seated.' : ' Compact thanks +2 UU.';
  const finalCopy = chainCardCopy(parsed.employerKey, parsed.step);
  completeJob(ctx, job, `Chain sealed — ${pay} UU posted.${repLine}${grantLine}`, {
    title: finalCopy.title,
    summary: granted ? 'Chain sealed — gear seated.' : 'Chain sealed.',
    pay,
    originSystem: origin,
    destSystem: ctx.world.currentSystem,
    outcome: 'done',
  });
}

function warPayComplete(ctx, job, rec) {
  job.state = 'failed';
  const pay = Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : 0;
  noteJobOutcome(ctx, job, 'done', pay);
  if (pay > 0) ctx.world.credits += pay;
  const origin = job.originSystem;
  const faction = Object.hasOwn(SYSTEMS, origin) ? SYSTEMS[origin].faction : null;
  if (typeof faction === 'string' && Object.hasOwn(FACTIONS, faction)) {
    writeFactionStanding(ctx, faction, MINING_REP);
  }
  const destId = warJobDest(job);
  const destFac = destId && Object.hasOwn(SYSTEMS, destId) ? SYSTEMS[destId].faction : null;
  if (typeof destFac === 'string' && Object.hasOwn(FACTIONS, destFac) && destFac !== faction) {
    writeFactionStanding(ctx, destFac, WAR_TARGET_DELTA);
  }
  rewardJobContacts(ctx, job);
  const employerName = factionDisplayName(faction);
  const destName = factionDisplayName(destFac);
  const repLine = employerName ? ` ${employerName} standing +${MINING_REP}.` : '';
  const destLine = destName ? ` ${destName} standing ${WAR_TARGET_DELTA}.` : '';
  const name = warDisplayName(rec.name) || WAR_FALLBACK_NAME;
  recordJobHistory(ctx, job, {
    title: `Strike ${name}`,
    summary: `Strike confirmed on ${name}.`,
    pay,
    originSystem: origin,
    destSystem: destId || undefined,
    target: rec?.name,
    outcome: 'done',
  });
  ctx.emit('commLine', { text: `Strike confirmed: ${name} — ${pay} UU posted.${repLine}${destLine}` });
  replaceWarJob(ctx, job);
}

function exploreVisitedHas(ctx, landmarkId) {
  const mystery = ctx.world.mystery;
  if (!mystery || typeof mystery !== 'object' || Array.isArray(mystery)) return false;
  const visited = mystery.visited;
  if (!Array.isArray(visited) || typeof landmarkId !== 'string' || !landmarkId) return false;
  return visited.indexOf(landmarkId) !== -1;
}

function acceptedHuntClaimsName(ctx, name) {
  if (typeof name !== 'string' || !name) return false;
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return false;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'hunt' || j.state !== 'accepted') continue;
    const rec = resolveHuntRecord(ctx, j);
    if (rec && rec.name === name) return true;
  }
  return false;
}

function silenceOverlayForHunt(ctx, name) {
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs) || typeof name !== 'string' || !name) return;
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (j.kind !== 'bounty' || j.state !== 'accepted') continue;
    if (typeof j.id !== 'string' || !j.id.startsWith('bounty-pirate-')) continue;
    if (j.target !== name) continue;
    j.state = 'done';
  }
}

function playerDestroyedName(ctx, name) {
  const incidents = ctx.world.incidents || [];
  for (let i = 0; i < incidents.length; i++) {
    const inc = incidents[i];
    if (inc && inc.kind === 'destroyed' && inc.name === name && inc.causer === 'player') return true;
  }
  return false;
}

function huntPayComplete(ctx, job, rec, huntPaidNames) {
  job.state = 'failed';
  const pay = Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : 0;
  noteJobOutcome(ctx, job, 'done', pay);
  if (pay > 0) ctx.world.credits += pay;
  const origin = job.originSystem;
  const faction = Object.hasOwn(SYSTEMS, origin) ? SYSTEMS[origin].faction : null;
  if (typeof faction === 'string' && Object.hasOwn(FACTIONS, faction)) {
    ctx.world.reputation[faction] = (ctx.world.reputation[faction] ?? 0) + MINING_REP;
  }
  rewardJobContacts(ctx, job);
  const employerName = factionDisplayName(faction);
  const repLine = employerName ? ` ${employerName} standing +${MINING_REP}.` : '';
  const name = huntDisplayName(rec.name) || HUNT_FALLBACK_NAME;
  recordJobHistory(ctx, job, {
    title: `Hunt ${name}`,
    summary: `Hunt confirmed on ${name}.`,
    pay,
    originSystem: origin,
    target: rec?.name,
    outcome: 'done',
  });
  ctx.emit('commLine', { text: `Hunt confirmed: ${name} — ${pay} UU posted.${repLine}` });
  if (rec.name) {
    huntPaidNames.add(rec.name);
    silenceOverlayForHunt(ctx, rec.name);
  }
  replaceHuntJob(ctx, job);
}

const JOBS_TAB_BOARD = 'board';
const JOBS_TAB_HISTORY = 'history';
const JOB_KIND_LABELS = Object.freeze({
  bounty: 'BOUNTY',
  patrol: 'PATROL',
  haul: 'HAUL',
  ferry: 'CONSIGNMENT',
  recovery: 'RECOVERY',
  mining: 'MINING',
  trade: 'TRADE',
  hunt: 'HUNT',
  passenger: 'PASSENGER',
  explore: 'SURVEY',
  espionage: 'ESPIONAGE',
  war: 'WAR',
  chain: 'CHAIN',
});
const JOB_HISTORY_TITLE_MAX = 240;
const JOB_HISTORY_SUMMARY_MAX = 240;
const JOB_HISTORY_OUTCOMES = new Set(['done', 'delivered', 'betrayed']);

function sanitizeHistoryText(value, max) {
  if (typeof value !== 'string') return '';
  return stripControlChars(value).trim().slice(0, max);
}

function recordJobHistory(ctx, job, meta = {}) {
  try {
    if (!ctx?.world || !job || typeof job.id !== 'string' || !job.id) return;
    if (typeof job.kind !== 'string' || !Object.hasOwn(JOB_KIND_LABELS, job.kind)) return;
    if (!Array.isArray(ctx.world.jobHistory)) ctx.world.jobHistory = [];
    const title = sanitizeHistoryText(meta.title ?? job.title ?? '', JOB_HISTORY_TITLE_MAX)
      || (JOB_KIND_LABELS[job.kind] ?? 'Contract');
    const summary = sanitizeHistoryText(meta.summary ?? '', JOB_HISTORY_SUMMARY_MAX);
    const payRaw = Number.isFinite(meta.pay) ? meta.pay : 0;
    const pay = clampJobPay(payRaw);
    const completedAt = Number.isFinite(ctx.world.time) && ctx.world.time >= 0 ? ctx.world.time : 0;
    const outcome = JOB_HISTORY_OUTCOMES.has(meta.outcome) ? meta.outcome : 'done';
    const entry = {
      id: job.id,
      kind: job.kind,
      title,
      summary,
      pay,
      completedAt,
      outcome,
    };
    const originCand = meta.originSystem ?? job.originSystem ?? job.system ?? ctx.world.currentSystem;
    if (typeof originCand === 'string' && Object.hasOwn(SYSTEMS, originCand)) {
      entry.originSystem = originCand;
    }
    const destCand = meta.destSystem ?? job.destSystem;
    if (typeof destCand === 'string' && Object.hasOwn(SYSTEMS, destCand)) {
      entry.destSystem = destCand;
    }
    const targetCand = sanitizeHistoryText(meta.target ?? job.target ?? '', NAME_MAX);
    if (targetCand) entry.target = targetCand;
    ctx.world.jobHistory.push(entry);
    if (ctx.world.jobHistory.length > JOB_HISTORY_MAX) {
      ctx.world.jobHistory.splice(0, ctx.world.jobHistory.length - JOB_HISTORY_MAX);
    }
  } catch {
    /* history recording never blocks a settlement */
  }
}

function legacyHistoryEntryForJob(ctx, job) {
  let title = sanitizeHistoryText(job.title ?? '', JOB_HISTORY_TITLE_MAX);
  let summary = '';
  const kind = job.kind;
  if (kind === 'chain') {
    const parsed = parseChainId(job.id);
    if (parsed) title = chainCardCopy(parsed.employerKey, parsed.step).title;
    summary = 'Chain contract sealed.';
  } else if (kind === 'recovery') {
    const dockName = miningStationName(job.originSystem) ?? 'the issuing dock';
    summary = `Salvage accounted at ${dockName}.`;
  } else if (kind === 'bounty') {
    summary = job.target ? `Bounty confirmed on ${job.target}.` : 'Bounty confirmed.';
  } else if (kind === 'patrol') {
    summary = 'Patrol contract fulfilled.';
  } else if (kind === 'ferry') {
    summary = 'Fronted consignment landed.';
  } else if (kind === 'haul') {
    summary = 'Provisions consignment delivered.';
  } else {
    summary = sanitizeHistoryText(job.detail ?? '', JOB_HISTORY_SUMMARY_MAX);
  }
  const rawPay = Number.isFinite(job.payQuoted)
    ? job.payQuoted
    : (Number.isFinite(job.reward) ? jobPayFor(ctx, job.originSystem ?? job.system ?? ctx.world.currentSystem, job.reward) : 0);
  const entry = {
    id: job.id,
    kind: job.kind,
    title: title || (JOB_KIND_LABELS[job.kind] ?? 'Contract'),
    summary,
    pay: clampJobPay(rawPay),
    completedAt: null,
    outcome: 'done',
  };
  const originCand = job.originSystem ?? job.system;
  if (typeof originCand === 'string' && Object.hasOwn(SYSTEMS, originCand)) entry.originSystem = originCand;
  if (typeof job.destSystem === 'string' && Object.hasOwn(SYSTEMS, job.destSystem)) entry.destSystem = job.destSystem;
  if (typeof job.target === 'string' && job.target) entry.target = job.target;
  return entry;
}

/** Completed contracts newest-first, combining jobHistory with any legacy done rows in world.jobs. */
function completedJobsForDisplay(ctx) {
  const out = [];
  const seenIds = new Set();
  const huntedTargets = new Set();
  const hist = Array.isArray(ctx?.world?.jobHistory) ? ctx.world.jobHistory : [];
  for (let i = hist.length - 1; i >= 0; i--) {
    const entry = hist[i];
    if (!entry || typeof entry !== 'object') continue;
    out.push(entry);
    if (typeof entry.id === 'string' && entry.id) seenIds.add(entry.id);
    if (entry.kind === 'hunt' && typeof entry.target === 'string' && entry.target) {
      huntedTargets.add(entry.target);
    }
  }
  const jobs = Array.isArray(ctx?.world?.jobs) ? ctx.world.jobs : [];
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (!j || j.state !== 'done' || typeof j.id !== 'string' || !j.id) continue;
    if (seenIds.has(j.id)) continue;
    // A pirate bounty silenced because a Hunt contract already claimed the same
    // quarry is not a separate completed contract.
    if (j.kind === 'bounty' && j.id.startsWith('bounty-pirate-') && j.target && huntedTargets.has(j.target)) {
      continue;
    }
    seenIds.add(j.id);
    out.push(legacyHistoryEntryForJob(ctx, j));
  }
  return out;
}

/** Board-visible jobs: offered pirate bounties post only at their home system. */
function boardJobs(ctx, sysId) {
  // Issue #269: every board read names the LIVING ace first, so the DOM card
  // and the agent observation agree even when the Jobs pane was never opened.
  const liveAce = refreshBountyJob(ctx);
  const out = [];
  for (const j of ctx.world.jobs) {
    // Issue #269: no living Named Gun means there is no ace posting to take.
    // Hide the offered row (never splice it) so a successor can re-offer it.
    if (j.id === 'bounty-ace' && j.state === 'offered' && !liveAce) continue;
    // Issue 206: the retired consignment never posts again. An old save's
    // ACCEPTED agreement still shows its card, so the player can read the run
    // he is already committed to and fly it to the dock that pays.
    if (retiredHaulRow(j) && j.state !== 'accepted') continue;
    // Hide EVERY completed job on the main postings board; keep persisted rows
    // (hide ≠ splice) so recovery/bounty/chain/unique-four dedup invariants stay
    // intact while completed contracts move to the Completed tab.
    if (j.state === 'done') continue;
    if (j.kind === 'bounty' && j.id.startsWith('bounty-pirate-')
      && j.state === 'offered' && j.system !== sysId) continue;
    if ((j.state === 'offered' || (j.kind === 'recovery' && j.state === 'failed')) && j.originSystem !== sysId
      && ['recovery', 'mining', 'trade', 'hunt', 'passenger', 'explore', 'espionage', 'war'].includes(j.kind)) continue;
    // Issue #504 / #506: hide offered war cards targeting a #494 gate-locked
    // system or a quarry already bound by an active accepted war contract even
    // before Jobs render / delivery tick prunes them.
    if (j.kind === 'war' && j.state === 'offered') {
      const wDest = warJobDest(j);
      if (!wDest || destJumpRefused(wDest, ctx.world?.reputation)
        || isWarRecordAlreadyAccepted(ctx.world.jobs, j.recordId, j)) continue;
    }
    // Offered/accepted unique four stay on every dock (WAVE26 re-offer).
    if ((j.id === 'bounty-ace' || j.id === 'patrol-lane'
      || j.id === 'haul-provisions' || j.id === 'ferry-consignment')
      && (j.state === 'offered' || j.state === 'accepted')) {
      out.push(j);
      continue;
    }
    if (j.kind === 'chain' && j.state === 'offered' && j.originSystem !== sysId) continue;
    if (j.kind === 'chain' && j.state === 'offered') {
      const parsed = parseChainId(j.id);
      if (parsed && parsed.step === 1) {
        const employer = chainEmployerFaction(j.originSystem);
        if (!chainStandingGate(ctx.world?.reputation, employer)) continue;
      }
    }
    out.push(j);
  }
  return out;
}

/**
 * Epic standing (wave 6): job payouts scale by the current system faction's
 * achieved jobPayMult. Called only at payout/render time, never per frame.
 * Wave 26: jobPayFor takes the system id so ferry/haul quotes and snapshots
 * price the DESTINATION dock; jobPay keeps the current-system shorthand.
 */
function jobPayFor(ctx, sysId, base) {
  const b = Number.isFinite(base) ? base : 0;
  const faction = ctx.systems?.[sysId]?.faction;
  const fx = epicEffects(ctx, faction);
  const mult = Number.isFinite(fx?.jobPayMult) ? fx.jobPayMult : 1;
  // Wave 24: the faction service modifier composes multiplicatively AFTER the
  // epic multiplier (epic first, faction second); the authored six are guarded
  // by id — they hold no FACTION_SERVICES application.
  const svcRaw = AUTHORED_SYSTEMS[sysId] ? 1 : (FACTION_SERVICES[faction]?.jobPayMult ?? 1);
  const svcMult = Number.isFinite(svcRaw) ? svcRaw : 1;
  const n = Math.round(b * mult * svcMult);
  return Number.isFinite(n) ? n : 0;
}
function jobPay(ctx, base) {
  return jobPayFor(ctx, ctx.world.currentSystem, base);
}

/** Rank name for a ladder tier (epic requirement hints: 'Rank: Trusted'). */
function rankNameForTier(tier) {
  for (const rung of RANK_LADDER) if (rung.tier === tier) return rung.name;
  return `tier ${tier}`;
}

/** Signed percent from a multiplier: 1.15 → '+15%', 0.9 → '-10%'. */
function pctOf(mult) {
  const pct = Math.round((mult - 1) * 100);
  return `${pct >= 0 ? '+' : ''}${pct}%`;
}

/** Plain-terms line for one epic effect entry (Standing service). */
function epicEffectLine(key, value) {
  switch (key) {
    case 'sellMult': return `Sales ${pctOf(value)}`;
    case 'buyMult': return `Buy prices ${pctOf(value)}`;
    case 'repairMult': return `Repairs ${pctOf(value)}`;
    case 'jobPayMult': return `Jobs ${pctOf(value)}`;
    case 'restrictedSellMult': return `Patent stock sales ${pctOf(value)}`;
    case 'pirateResolveMod': return `Their pirates yield sooner (resolve ${value >= 0 ? '+' : ''}${value})`;
    default: return null;
  }
}

function rewardJobContacts(ctx, job) {
  // Dockmaster trust grows with every finished contract; a bounty claim also
  // earns the local fence's favor where one works the dock (§12.x). Issue
  // #124: the pirate path to the same marker is tickFenceMarker below.
  for (const c of contactsForSystem(ctx, ctx.world.currentSystem)) {
    if (c.role === 'dockmaster') bumpTrust(ctx, c, DOCKMASTER_TRUST_PER_JOB);
    // Wave 26: a generated-system dockmaster banks +1 favor per finished
    // contract once the post-bump trust reads known (GENERATED_KNOWN_TRUST);
    // the authored six fall through by id.
    if (c.role === 'dockmaster' && !AUTHORED_SYSTEMS[ctx.world.currentSystem] && c.trust >= GENERATED_KNOWN_TRUST) addFavor(ctx, c);
    if (job.kind === 'bounty' && c.role === 'fence') addFavor(ctx, c);
  }
}

const JOB_HANDLES = new Map();
function trackJobHandle(j) {
  if (!j || typeof j.id !== 'string' || !j.id) return;
  let set = JOB_HANDLES.get(j.id);
  if (!set) {
    set = new Set();
    JOB_HANDLES.set(j.id, set);
  }
  set.add(j);
}
function applyToJobHandles(id, fn) {
  if (typeof id !== 'string' || !id || typeof fn !== 'function') return;
  const set = JOB_HANDLES.get(id);
  if (!set) return;
  for (const row of set) {
    if (row && typeof row === 'object') fn(row);
  }
}
function writeJobState(id, state) {
  applyToJobHandles(id, (row) => { row.state = state; });
}
/**
 * Re-offer every tracked consignment handle. Issue 176: an OFFERED
 * consignment may carry a posted two-gate destination (the board's single
 * long run), so the re-offer mirrors the live row's posted dest, fee and copy.
 * Hardcoding the unstamped shape here wiped the promotion on the very next
 * board redraw. Called with no argument (the accept path's done -> offered
 * reset) it still restores the wave-26 unstamped shape.
 */
function reofferFerryHandles(posted = null) {
  const dest = posted && typeof posted.destSystem === 'string' && Object.hasOwn(SYSTEMS, posted.destSystem)
    ? posted.destSystem : null;
  const reward = posted && Number.isFinite(posted.reward) ? posted.reward : FERRY_REWARD;
  const detail = posted && typeof posted.detail === 'string' && posted.detail ? posted.detail : null;
  applyToJobHandles('ferry-consignment', (row) => {
    row.state = 'offered';
    row.originSystem = null;
    row.destSystem = dest;
    row.reward = reward;
    if (detail) row.detail = detail;
    delete row.payQuoted;
  });
}

function reofferPatrolHandles(list = null) {
  applyToJobHandles('patrol-lane', (row) => {
    row.state = 'offered';
    row.progress = 0;
  });
  if (Array.isArray(list)) {
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === 'patrol-lane') {
        list[i].state = 'offered';
        list[i].progress = 0;
      }
    }
  }
}

function keepUniqueJobRows(list) {
  if (!Array.isArray(list)) return;
  const ids = ['bounty-ace', 'patrol-lane', 'haul-provisions', 'ferry-consignment'];
  for (let u = 0; u < ids.length; u++) {
    const id = ids[u];
    const live = persistJobById(list, id);
    if (!live) continue;
    const set = JOB_HANDLES.get(id);
    if (set) {
      for (const row of set) {
        if (row && typeof row === 'object' && row !== live) Object.assign(row, live);
      }
    }
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].id === id) list[i] = live;
    }
  }
}

function syncJobHandles(ctx) {
  if (!Array.isArray(ctx.world.jobs)) return;
  keepUniqueJobRows(ctx.world.jobs);
  const live = new Set(ctx.world.jobs);
  for (const [id, set] of JOB_HANDLES) {
    if (uniqueFourId(id)) continue;
    for (const row of set) {
      if (!live.has(row)) set.delete(row);
    }
    if (set.size === 0) JOB_HANDLES.delete(id);
  }
  for (let ji = 0; ji < ctx.world.jobs.length; ji++) trackJobHandle(ctx.world.jobs[ji]);
}

/**
 * Agent API v2 outcome ring: record a terminal contract transition
 * (session-only; the save.js `recovered` precedent). Never blocks the board.
 * `jobNoted` lets agent-api's watcher skip ids the board already closed.
 */
function noteJobOutcome(ctx, job, outcome, pay) {
  try {
    if (!job || typeof job.id !== 'string' || !job.id) return;
    const raw = {
      type: 'jobState',
      id: job.id,
      kind: typeof job.kind === 'string' ? job.kind : '',
      outcome: typeof outcome === 'string' ? outcome : 'closed',
    };
    if (typeof pay === 'number' && Number.isFinite(pay)) raw.pay = Math.round(pay);
    const row = noteSessionEvent(ctx, raw);
    if (row) {
      const agent = ctx.agent;
      if (agent && typeof agent === 'object') {
        if (!agent.jobNoted || typeof agent.jobNoted !== 'object' || Array.isArray(agent.jobNoted)) {
          agent.jobNoted = {};
        }
        agent.jobNoted[job.id] = raw.outcome;
      }
    }
  } catch {
    /* the outcome note never blocks a terminal transition */
  }
}

export function resolveCompleteJobPay(job, historyMeta = null) {
  const hasMeta = !!(historyMeta && typeof historyMeta === 'object' && !Array.isArray(historyMeta));
  if (hasMeta) {
    if (!Object.hasOwn(historyMeta, 'pay')) return undefined;
    const raw = historyMeta.pay;
    return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : undefined;
  }
  if (!job || typeof job !== 'object') return undefined;
  if (Object.hasOwn(job, 'payQuoted') && typeof job.payQuoted === 'number' && Number.isFinite(job.payQuoted) && job.payQuoted >= 0) {
    return Math.round(job.payQuoted);
  }
  if (Object.hasOwn(job, 'reward') && typeof job.reward === 'number' && Number.isFinite(job.reward) && job.reward >= 0) {
    return Math.round(job.reward);
  }
  return undefined;
}

function completeJob(ctx, job, notice, historyMeta = null) {
  const list = ctx.world.jobs;
  if (job && typeof job.id === 'string' && uniqueFourId(job.id)) {
    const persist = persistJobById(list, job.id);
    if (persist) job = persist;
  }
  job.state = 'done';
  if (job && typeof job.id === 'string') {
    writeJobState(job.id, 'done');
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === job.id) list[i].state = 'done';
      }
    }
  }
  const hasMeta = !!(historyMeta && typeof historyMeta === 'object' && !Array.isArray(historyMeta));
  const settledPay = resolveCompleteJobPay(job, hasMeta ? historyMeta : null);
  recordJobHistory(ctx, job, hasMeta ? historyMeta : {
    title: job?.title,
    pay: settledPay ?? 0,
    outcome: 'done',
  });
  noteJobOutcome(ctx, job, 'done', settledPay);
  rewardJobContacts(ctx, job);
  if (notice) ctx.emit('commLine', { text: notice });
}

/**
 * Every-frame event scan for the patrol contract (cheap: few events).
 *
 * Issue #68: the escape receipts are deliberately NOT counted here. A pirate
 * that yields and then runs already scored its npcSurrendered (or npcDisabled)
 * tally the moment it stood down — crediting npcEscaped as well would pay the
 * same yielding hull twice for one encounter, and a hull that merely left the
 * system was never a patrol victory in the first place.
 *
 * Issue #99: a patrol contract pays the player for the player's own work. The
 * surrender receipt now names its causer, so a pirate broken by another NPC —
 * or by nothing anyone can attribute — no longer ticks the contract. The
 * verdict is read from the event, and anything that is not the explicit player
 * word fails closed. Destruction and disablement are unchanged.
 */
function tickPatrolJob(ctx) {
  for (const job of ctx.world.jobs) {
    if (job.kind !== 'patrol' || job.state !== 'accepted') continue;
    for (const ev of ctx.lastEvents) {
      if (ev.type !== 'npcDestroyed' && ev.type !== 'npcSurrendered' && ev.type !== 'npcDisabled') continue;
      if (ev.type === 'npcSurrendered' && ev.causer !== 'player') continue;
      const role = ev.ship?.role ?? ev.ship?.record?.role;
      if (role !== 'pirate') continue;
      job.progress += 1;
      if (job.progress >= job.need) {
        ctx.world.reputation.freehold += PATROL_REP;
        const pay = jobPay(ctx, PATROL_REWARD);
        ctx.world.credits += pay;
        const freeholdName = factionDisplayName('freehold') || 'Freehold';
        completeJob(ctx, job, `Patrol contract fulfilled — ${pay} UU posted. ${freeholdName} standing +${PATROL_REP}.`, {
          title: job.title,
          summary: 'Patrol contract fulfilled.',
          pay,
          originSystem: ctx.world.currentSystem,
          outcome: 'done',
        });
        break; // one payout per contract, even for a multi-kill frame
      }
    }
  }
}

/**
 * Issue #124 — the fence's marker grows from pirate outcomes too.
 *
 * Before this the fence (Quiet Hollis at Freehold) banked a favor only for a
 * bounty claim and Callow's vouch, so a working pirate could never open the
 * restricted locker through the contact the lore hangs on. Now every hull
 * the PLAYER breaks that pays — a ransom taken, or a hold spilled (jettison /
 * crewPods, from the surrender card or npc.js capitulate alike) — banks one
 * favor with the fence of the system it happened in, exactly as one bounty
 * claim does. Same scan as tickPatrolJob: the receipt is read from
 * ctx.lastEvents and the causer word fails closed (issue #99), so a hull two
 * NPCs broke between themselves, an unattributed receipt, a mere break-off
 * ('flee'), a cut-engines yield with nothing paid, and a stripped wreck (no
 * receipt at all) bank nothing. The bounty path is unchanged. A commLine
 * receipt names the contact so the marker is not invisible in space.
 */
const FENCE_MARKER_OUTCOMES = new Set(['ransom', 'jettison', 'crewPods']);
function tickFenceMarker(ctx) {
  let fence = null;
  for (const ev of ctx.lastEvents) {
    if (ev.type !== 'npcSurrendered' || ev.causer !== 'player') continue;
    if (!FENCE_MARKER_OUTCOMES.has(ev.outcome)) continue;
    if (fence === null) {
      fence = false;
      for (const c of contactsForSystem(ctx, ctx.world.currentSystem)) {
        if (c.role === 'fence') { fence = c; break; }
      }
    }
    if (!fence) return; // no fence works this system's dock: nothing to bank
    addFavor(ctx, fence);
    const took = ev.outcome === 'ransom' ? 'took a ransom' : 'emptied a hold';
    ctx.emit('commLine', { text: `Word travels. ${fence.name} hears you ${took} — one marker banked.` });
  }
}

/** Throttled checks: bounty claim + delivery + mining expire/replace. */
function rewardDeliveryStanding(ctx, job, faction, repDelta = MINING_REP) {
  const delta = Number.isFinite(repDelta) ? repDelta : MINING_REP;
  if (typeof faction === 'string' && Object.hasOwn(FACTIONS, faction)) {
    ctx.world.reputation[faction] = (ctx.world.reputation[faction] ?? 0) + delta;
  }
  rewardJobContacts(ctx, job);
  const employerName = factionDisplayName(faction);
  return employerName ? ` ${employerName} standing +${delta}.` : '';
}
function tickDeliveryJobs(ctx, ui, render) {
  const jobs = ctx.world.jobs;
  if (!Array.isArray(jobs)) return;
  let boardDirty = false;
  let settled = false;
  const huntPaidNames = new Set();
  const warPaidRecords = new Set();
  arrivalNoticePending = false;
  ensureArrivalHold(ctx);
  // Issue 181: the unique consignment settles BEFORE any ordinary delivery in
  // this pass, whatever its index. Its five Provisions leave the hold first, so
  // a trade row for the same commodity is measured against what is actually
  // free, and every eligible delivery for this dock pays in this same berth.
  const uniqueHaul = persistJobById(jobs, 'haul-provisions');
  if (ctx.flags.docked && uniqueHaul && uniqueHaul.kind === 'haul' && uniqueHaul.state === 'accepted'
    && settleHaulJob(ctx, ui, jobs, uniqueHaul)) {
    settled = true;
    boardDirty = true;
  }
  // Reverse so splice of mining rows does not skip an unvisited job.
  for (let i = jobs.length - 1; i >= 0; i--) {
    const job = jobs[i];
    if (job.kind === 'hunt') {
      if (job.state === 'failed') {
        replaceHuntJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const live = job.state === 'offered' || job.state === 'accepted';
      if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const wasAccepted = job.state === 'accepted';
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        const name = huntCardName(ctx, job);
        ctx.emit('commLine', {
          text: wasAccepted
            ? `Hunt contract lapsed — the window on ${name} closed.`
            : `Hunt posting withdrawn — the contract on ${name} is off the board.`,
        });
        replaceHuntJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const origin = huntIdOrigin(job);
      const rec = resolveHuntRecord(ctx, job);
      if (job.state === 'offered') {
        if (!origin) {
          job.state = 'failed';
          replaceHuntJob(ctx, job);
          boardDirty = true;
        } else if (huntBank(ctx, origin) && huntQuarryGone(rec, origin, ctx)) {
          job.state = 'failed';
          replaceHuntJob(ctx, job);
          boardDirty = true;
        }
        continue;
      }
      if (job.state !== 'accepted') continue;
      // Issue #68: the quarry ran for a gate and left the contract system.
      // That is a real, communicated outcome — a failed local contract with
      // NO bounty and NO reward — not a silent disappearance. Free pursuit
      // across the physical gate is still possible; the CONTRACT is what ends
      // at the system line. Runs before the generic missing-record branch so
      // the player is told why.
      if (origin && huntQuarryEscapedSystem(ctx, job, origin)) {
        job.state = 'failed';
        noteJobOutcome(ctx, job, 'escaped');
        const escapedName = huntCardName(ctx, job);
        const whereName = (Object.hasOwn(SYSTEMS, origin) && SYSTEMS[origin].name) || origin;
        ctx.emit('commLine', {
          text: `Hunt contract failed — ${escapedName} crossed the gate out of ${whereName}. No bounty posted.`,
        });
        replaceHuntJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (!origin || !rec) {
        job.state = 'failed';
        replaceHuntJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (job.need !== 1) {
        job.state = 'failed';
        replaceHuntJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const dead = rec.state === 'dead' || rec.state === 'captured';
      const witnessed = playerDestroyedName(ctx, rec.name);
      if (!dead) continue;
      if (!witnessed || huntPaidNames.has(rec.name)) {
        job.state = 'failed';
        replaceHuntJob(ctx, job);
        boardDirty = true;
        continue;
      }
      huntPayComplete(ctx, job, rec, huntPaidNames);
      settled = true;
      boardDirty = true;
      continue;
    }
    if (job.kind === 'mining') {
      if (job.state === 'failed') {
        replaceMiningJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const live = job.state === 'offered' || job.state === 'accepted';
      if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const wasAccepted = job.state === 'accepted';
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        const name = miningOreName(job);
        ctx.emit('commLine', {
          text: wasAccepted
            ? `Mining contract lapsed — the ${name} window closed.`
            : `Mining posting withdrawn — the ${name} contract is off the board.`,
        });
        replaceMiningJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (job.state !== 'accepted' || !ctx.flags.docked) continue;
      const origin = job.originSystem;
      if (!Object.hasOwn(SYSTEMS, origin) || ctx.world.currentSystem !== origin) continue;
      const commodity = job.commodity;
      if (!Object.hasOwn(ORE_TYPES, commodity) || !Object.hasOwn(COMMODITIES, commodity)) continue;
      const need = job.need;
      if (!Number.isFinite(need) || need < 1) continue;
      if (holdUnits(ctx, commodity) < need) continue;
      // failed first so a crash mid-replace cannot pay twice.
      job.state = 'failed';
      removeCargo(ctx, commodity, need);
      const base = miningPayBase(ctx, commodity, need);
      const pay = Number.isFinite(job.payQuoted)
        ? clampJobPay(job.payQuoted)
        : clampJobPay(jobPayFor(ctx, origin, base));
      noteJobOutcome(ctx, job, 'delivered', pay);
      recordJobHistory(ctx, job, {
        title: `Mine ${COMMODITIES[commodity].name}`,
        summary: `Delivered ${need} ${COMMODITIES[commodity].name} at ${miningStationName(origin) ?? 'the dock'}.`,
        pay,
        originSystem: origin,
        outcome: 'delivered',
      });
      ctx.world.credits += pay;
      const repLine = rewardDeliveryStanding(ctx, job, SYSTEMS[origin].faction);
      ctx.emit('commLine', { text: `${COMMODITIES[commodity].name} delivered — ${pay} UU posted at the dock.${repLine}` });
      replaceMiningJob(ctx, job);
      settled = true;
      boardDirty = true;
      continue;
    }
    if (job.kind === 'trade') {
      if (job.state === 'failed') {
        replaceTradeJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const live = job.state === 'offered' || job.state === 'accepted';
      if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const wasAccepted = job.state === 'accepted';
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        const name = tradeCommodityName(job.commodity);
        ctx.emit('commLine', {
          text: wasAccepted
            ? `Trade contract lapsed — the ${name} window closed.`
            : `Trade posting withdrawn — the ${name} contract is off the board.`,
        });
        replaceTradeJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (job.state !== 'accepted' || !ctx.flags.docked) continue;
      const origin = job.originSystem;
      if (!Object.hasOwn(SYSTEMS, origin)) continue;
      // Wave 35 dest bind, widened by issue 176: the NAMED destination pays,
      // and the name is the posted destSystem whenever it is a legal posting
      // distance (1..JOB_MAX_HOPS on the charted authored ring). Anything else
      // still falls back to otherSystemId(ctx, origin), so a stuffed dest can
      // never retarget a payout outside the posted range.
      const dest = postingHopsOk(origin, job.destSystem)
        ? job.destSystem
        : otherSystemId(ctx, origin);
      if (ctx.world.currentSystem !== dest || dest === origin) continue;
      const commodity = job.commodity;
      if (!isTradeCommodity(commodity)) continue;
      const need = job.need;
      if (!Number.isInteger(need) || need !== HAUL_UNITS) continue;
      // Issue 181: only the unique consignment's own five Provisions are held
      // back. Anything else aboard settles in this berth, in this pass.
      // Issue 182: and the units must have ARRIVED with the ship — stock bought
      // at this very market is in the hold but was never hauled anywhere.
      if (deliverableUnits(ctx, jobs, commodity) < need) {
        if (holdUnits(ctx, commodity) - uniqueHaulReserved(jobs, commodity) - recoveryReserved(ctx, commodity) >= need) {
          noteArrivalShort(ui, job, commodity);
        }
        continue;
      }
      job.state = 'failed';
      removeCargo(ctx, commodity, need);
      const base = tradeRunBase(ctx, job);
      const pay = Number.isFinite(job.payQuoted)
        ? clampJobPay(job.payQuoted)
        : clampJobPay(jobPayFor(ctx, origin, base));
      noteJobOutcome(ctx, job, 'delivered', pay);
      recordJobHistory(ctx, job, {
        title: `Haul ${COMMODITIES[commodity].name}`,
        summary: `Delivered ${need} ${COMMODITIES[commodity].name} to ${tradeStationName(dest) ?? 'the far station'}.`,
        pay,
        originSystem: origin,
        destSystem: dest,
        outcome: 'delivered',
      });
      ctx.world.credits += pay;
      const repLine = rewardDeliveryStanding(ctx, job, SYSTEMS[origin].faction);
      ctx.emit('commLine', { text: `${COMMODITIES[commodity].name} delivered — ${pay} UU posted at the dock.${repLine}` });
      replaceTradeJob(ctx, job);
      settled = true;
      boardDirty = true;
      continue;
    }
    if (job.kind === 'passenger') {
      if (job.state === 'failed') {
        replacePassengerJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const live = job.state === 'offered' || job.state === 'accepted';
      if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const wasAccepted = job.state === 'accepted';
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        ctx.emit('commLine', {
          text: wasAccepted
            ? 'Passenger contract lapsed — the escort window closed.'
            : 'Passenger posting withdrawn — the escort contract is off the board.',
        });
        replacePassengerJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (job.state !== 'accepted' || !ctx.flags.docked) continue;
      const origin = job.originSystem;
      if (!Object.hasOwn(SYSTEMS, origin)) continue;
      // Issue 176: same posted-destination bind as the trade tick above.
      const dest = postingHopsOk(origin, job.destSystem)
        ? job.destSystem
        : otherSystemId(ctx, origin);
      if (ctx.world.currentSystem !== dest || dest === origin) continue;
      // Issue 181: a party occupies no hold, so the unique consignment has no
      // claim on it. It disembarks in the same berth the haul settled in.
      if (job.need !== 1) {
        job.state = 'failed';
        replacePassengerJob(ctx, job);
        boardDirty = true;
        continue;
      }
      job.state = 'failed';
      const rawQuoted = Object.hasOwn(job, 'payQuoted') ? job.payQuoted : undefined;
      const pay = typeof rawQuoted === 'number' && Number.isFinite(rawQuoted)
        ? clampJobPay(rawQuoted)
        : passengerPayQuote(ctx, job, origin);
      noteJobOutcome(ctx, job, 'delivered', pay);
      recordJobHistory(ctx, job, {
        title: 'Escort passengers',
        summary: `Delivered passengers to ${passengerStationName(dest) ?? 'the far station'}.`,
        pay,
        originSystem: origin,
        destSystem: dest,
        outcome: 'delivered',
      });
      ctx.world.credits += pay;
      const repLine = rewardDeliveryStanding(ctx, job, SYSTEMS[origin].faction);
      ctx.emit('commLine', { text: `Party delivered — ${pay} UU posted at the dock.${repLine}` });
      replacePassengerJob(ctx, job);
      settled = true;
      boardDirty = true;
      continue;
    }
    if (job.kind === 'explore') {
      if (job.state === 'failed') {
        replaceExploreJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const live = job.state === 'offered' || job.state === 'accepted';
      if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const wasAccepted = job.state === 'accepted';
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        ctx.emit('commLine', {
          text: wasAccepted
            ? 'Survey contract lapsed — the window closed.'
            : 'Survey posting withdrawn — the contract is off the board.',
        });
        replaceExploreJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const origin = job.originSystem;
      const slot = jobSlotOf(job);
      const site = slot == null || !Object.hasOwn(SYSTEMS, origin)
        ? null
        : resolveExploreSite(ctx, origin, slot);
      if (live && !site) {
        const wasAccepted = job.state === 'accepted';
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        ctx.emit('commLine', {
          text: wasAccepted
            ? 'Survey contract lapsed — the window closed.'
            : 'Survey posting withdrawn — the contract is off the board.',
        });
        replaceExploreJob(ctx, job);
        boardDirty = true;
        continue;
      }
      // Issue #327: an offered posting whose landmark is already witnessed is
      // withdrawn without pay, independent of whether the Jobs pane is open.
      // This covers a restored save and a shared dest-fallback site witnessed
      // by another origin's contract, so witnessed work never pays twice.
      if (job.state === 'offered' && exploreVisitedHas(ctx, site.landmark.id)) {
        job.state = 'failed';
        ctx.emit('commLine', { text: 'Survey posting withdrawn — that landmark is already witnessed.' });
        replaceExploreJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (job.state !== 'accepted') continue;
      if (!site) continue;
      if (job.need !== 1) {
        job.state = 'failed';
        replaceExploreJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (exploreVisitedHas(ctx, site.landmark.id)) job.progress = 1;
      if (job.progress < 1 || !ctx.flags.docked) continue;
      if (ctx.world.currentSystem !== origin) continue;
      if (destPayHeldForUniqueHaul(ctx, ui, jobs)) continue;
      job.state = 'failed';
      const pay = Number.isFinite(job.payQuoted)
        ? clampJobPay(job.payQuoted)
        : clampJobPay(jobPayFor(ctx, origin, surveyPayBase(ctx, origin, slot)));
      noteJobOutcome(ctx, job, 'delivered', pay);
      ctx.world.credits += pay;
      const repLine = rewardDeliveryStanding(ctx, job, SYSTEMS[origin].faction, EXPLORE_REP);
      const lmName = exploreSiteName(site);
      const dockName = exploreStationName(origin);
      recordJobHistory(ctx, job, {
        title: `Survey ${lmName}`,
        summary: `Survey of ${lmName} filed at ${dockName}.`,
        pay,
        originSystem: origin,
        destSystem: site?.siteSystem || undefined,
        outcome: 'delivered',
      });
      ctx.emit('commLine', { text: `Survey of ${lmName} filed at ${dockName} — ${pay} UU posted.${repLine}` });
      replaceExploreJob(ctx, job);
      settled = true;
      boardDirty = true;
      continue;
    }
    if (job.kind === 'espionage') {
      if (job.state === 'failed') {
        replaceEspionageJob(ctx, job);
        boardDirty = true;
        continue;
      }
      // Issue #236: the EXACT subtype is dispatched and finished here, before
      // the legacy body — so it never reaches applySpyExpose, the legacy
      // invalid-destination path, or collection by docking at the destination.
      if (isShadowJob(job)) {
        const res = tickShadowJob(ctx, job);
        if (res.settled) settled = true;
        if (res.dirty) boardDirty = true;
        continue;
      }
      const live = job.state === 'offered' || job.state === 'accepted';
      const origin = job.originSystem;
      const slot = jobSlotOf(job);
      const dest = slot == null || !Object.hasOwn(SYSTEMS, origin)
        ? null
        : resolveEspionageDest(ctx, origin, slot);
      const stampedDest = typeof job.destSystem === 'string' && Object.hasOwn(SYSTEMS, job.destSystem)
        ? job.destSystem
        : null;
      const exposeDest = dest || stampedDest;
      const employer = dest && Object.hasOwn(SYSTEMS, origin) ? SYSTEMS[origin].faction : null;
      const targetFac = dest ? SYSTEMS[dest].faction : null;
      const destOk = !!(dest && typeof employer === 'string' && Object.hasOwn(FACTIONS, employer)
        && typeof targetFac === 'string' && Object.hasOwn(FACTIONS, targetFac)
        && employer !== targetFac);
      if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const wasAccepted = job.state === 'accepted';
        if (wasAccepted) applySpyExpose(ctx, origin, exposeDest);
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        ctx.emit('commLine', {
          text: wasAccepted
            ? 'Spy contract lapsed — the window closed.'
            : 'Spy posting withdrawn — the contract is off the board.',
        });
        replaceEspionageJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (live && !destOk) {
        const wasAccepted = job.state === 'accepted';
        if (wasAccepted) applySpyExpose(ctx, origin, exposeDest);
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        ctx.emit('commLine', {
          text: wasAccepted
            ? 'Spy contract lapsed — the window closed.'
            : 'Spy posting withdrawn — the contract is off the board.',
        });
        replaceEspionageJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (job.state !== 'accepted') continue;
      if (!destOk) continue;
      if (job.need !== 1) {
        job.state = 'failed';
        replaceEspionageJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (ctx.flags.docked && ctx.world.currentSystem === dest) job.progress = 1;
      if (job.progress < 1 || !ctx.flags.docked) continue;
      if (ctx.world.currentSystem !== origin) continue;
      job.state = 'failed';
      const pay = Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : 0;
      noteJobOutcome(ctx, job, 'delivered', pay);
      if (pay > 0) ctx.world.credits += pay;
      if (typeof employer === 'string' && Object.hasOwn(FACTIONS, employer)) {
        writeFactionStanding(ctx, employer, MINING_REP);
      }
      rewardJobContacts(ctx, job);
      const employerName = factionDisplayName(employer);
      const repLine = employerName ? ` ${employerName} standing +${MINING_REP}.` : '';
      const destName = spyStationName(dest, 'the far dock');
      const homeName = spyStationName(origin, 'the home dock');
      recordJobHistory(ctx, job, {
        title: `Spy at ${destName}`,
        summary: `Intel from ${destName} filed at ${homeName}.`,
        pay,
        originSystem: origin,
        destSystem: dest,
        outcome: 'delivered',
      });
      ctx.emit('commLine', {
        text: `Intel from ${destName} filed at ${homeName} — ${pay} UU posted.${repLine}`,
      });
      replaceEspionageJob(ctx, job);
      settled = true;
      boardDirty = true;
      continue;
    }
    if (job.kind === 'war') {
      if (job.state === 'failed') {
        replaceWarJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const live = job.state === 'offered' || job.state === 'accepted';
      if (live && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const wasAccepted = job.state === 'accepted';
        const name = warCardName(ctx, job);
        job.state = 'failed';
        if (wasAccepted) noteJobOutcome(ctx, job, 'lapsed');
        ctx.emit('commLine', {
          text: wasAccepted
            ? `War contract lapsed — the window on ${name} closed.`
            : `War posting withdrawn — the contract on ${name} is off the board.`,
        });
        replaceWarJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const origin = warIdOrigin(job);
      const dest = warJobDest(job);
      const rec = resolveWarRecord(ctx, job);
      if (job.state === 'offered') {
        const rep = ctx.world?.reputation;
        const activeDest = origin ? warDestId(origin, rep) : null;
        if (!origin || !dest || !activeDest || dest !== activeDest || destJumpRefused(dest, rep)
          || isWarRecordAlreadyAccepted(jobs, job.recordId, job)) {
          job.state = 'failed';
          replaceWarJob(ctx, job);
          boardDirty = true;
        } else if ((warBankExists(ctx, origin) || warBankExists(ctx, dest)) && warQuarryGone(rec, origin, dest)) {
          job.state = 'failed';
          replaceWarJob(ctx, job);
          boardDirty = true;
        }
        continue;
      }
      if (job.state !== 'accepted') continue;
      if (!origin || !dest || !rec) {
        job.state = 'failed';
        replaceWarJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (job.need !== 1) {
        job.state = 'failed';
        replaceWarJob(ctx, job);
        boardDirty = true;
        continue;
      }
      const dead = rec.state === 'dead' || rec.state === 'captured';
      const witnessed = playerDestroyedName(ctx, rec.name);
      if (!dead) continue;
      if (!witnessed) {
        job.state = 'failed';
        replaceWarJob(ctx, job);
        boardDirty = true;
        continue;
      }
      // Issue #506: belt-and-braces single-claim guard even for legacy pre-#506
      // saves carrying stacked accepted contracts on the exact same patrol record.
      if (typeof rec.id === 'string' && rec.id && warPaidRecords.has(rec.id)) {
        const dupName = warDisplayName(rec.name) || WAR_FALLBACK_NAME;
        job.state = 'failed';
        noteJobOutcome(ctx, job, 'closed');
        ctx.emit('commLine', { text: `War claim closed — another contract already settled ${dupName}.` });
        replaceWarJob(ctx, job);
        boardDirty = true;
        continue;
      }
      if (typeof rec.id === 'string' && rec.id) warPaidRecords.add(rec.id);
      warPayComplete(ctx, job, rec);
      settled = true;
      boardDirty = true;
      continue;
    }
    if (job.kind === 'chain') {
      const parsed = parseChainId(job.id);
      if (!parsed) {
        const idx = jobs.indexOf(job);
        if (idx >= 0) jobs.splice(idx, 1);
        boardDirty = true;
        continue;
      }
      if (job.state !== 'accepted') continue;
      const dockAt = chainCompleteDock(ctx, parsed);
      if (!dockAt || !Object.hasOwn(SYSTEMS, dockAt)) continue;
      if (job.need !== 1) continue;
      if (!ctx.flags.docked) continue;
      if (ctx.world.currentSystem !== dockAt) continue;
      if (destPayHeldForUniqueHaul(ctx, ui, jobs)) continue;
      finishChainStep(ctx, job, parsed);
      settled = true;
      boardDirty = true;
      continue;
    }
    // Issue 176: an OFFERED two-gate consignment posting runs its own window,
    // which must close BEFORE the accepted-only guard below — that guard used
    // to drop the offered row, leaving a stale far posting on the board. No
    // cargo is reclaimed because nothing was fronted yet: the posting is
    // withdrawn to its one-gate shape and the seat frees for a fresh posting.
    if (job.kind === 'ferry' && job.state === 'offered'
      && Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
      const staleRow = job.id === 'ferry-consignment'
        ? (persistJobById(jobs, 'ferry-consignment') || job)
        : job;
      applyFerryRunDest(ctx, staleRow, ctx.world.currentSystem, null);
      if (staleRow !== job) applyFerryRunDest(ctx, job, ctx.world.currentSystem, null);
      reofferFerryHandles(staleRow);
      ctx.emit('commLine', { text: 'Consignment posting withdrawn — the long run is off the board.' });
      boardDirty = true;
      continue;
    }
    if (job.state !== 'accepted') continue;
    if (job.kind !== 'haul' && job.kind !== 'ferry' && destPayHeldForUniqueHaul(ctx, ui, jobs)) continue;
    if (job.kind === 'bounty') {
      if (job.id === 'bounty-ace') {
        // Issue #269: settle against the record the board named, resolving the
        // CURRENT bearer of a reused lineage name — a living bearer blocks the
        // claim, so a stale kill of a dead predecessor cannot pay the living
        // successor's contract. Legacy saves whose ace row carried an ordinary
        // pirate's name still match that record by name.
        const ace = findClaimableRecord(ctx, job.target);
        // Issue #269: a crew-gone derelict is a defeat too — the player broke
        // the hull and the crew left. Dead, captured and derelict all settle;
        // a living bearer (a reused lineage name) blocks the claim.
        if (!ace || isLiveRecord(ace)) continue;
        // The claim is only yours if the LATEST word on that name says your guns
        // did it (§8.7): an older player kill cannot pay a successor that fell
        // to the world.
        if (latestIncidentFor(ctx, job.target)?.causer !== 'player') continue;
        const acePay = jobPay(ctx, job.reward);
        ctx.world.credits += acePay;
        completeJob(ctx, job, `Bounty confirmed: ${job.target} — ${acePay} UU posted.`, {
          title: job.title,
          summary: `Bounty confirmed on ${job.target}.`,
          pay: acePay,
          originSystem: ctx.world.currentSystem,
          target: job.target,
          outcome: 'done',
        });
        settled = true;
      } else {
        // Pirate bounty: a witnessed, player-caused kill of the named reaver.
        // Issue #291: "confirmation of the kill or capture" — the card's own
        // terms. The capture conversion (hail.js on a yielded hull the player
        // broke) records a surrendered incident with outcome 'captured' and
        // causer 'player'; world.js flips the record. That ends the quarry
        // exactly as a kill does, so the claim accepts it. A plain yield
        // (any other outcome, or a world-caused capture) still pays nothing.
        const claimed = (ctx.world.incidents || []).some(
          (i) => i.kind === 'destroyed' && i.name === job.target && i.causer === 'player',
        );
        const captured = (ctx.world.incidents || []).some((i) => {
          if (!i || i.kind !== 'surrendered' || i.name !== job.target || i.causer !== 'player') return false;
          return i.outcome === 'captured' || i.outcome === 'capture';
        });
        if (!claimed && !captured) continue;
        // Issue #394: on a kill, an accepted hunt claims the kill payout first
        // (and silences the bounty). On a capture (#291), a kill-only hunt
        // cannot pay, so the accepted pirate bounty settles the capture and
        // any duplicate hunt row on that target fails/replaces cleanly.
        if (huntPaidNames.has(job.target) || (!captured && acceptedHuntClaimsName(ctx, job.target))) continue;
        const bountyPay = jobPay(ctx, job.reward);
        ctx.world.credits += bountyPay;
        // Issue #393: a settled pirate bounty credits the issuing dock's
        // faction standing (+MINING_REP), matching hunt contracts.
        const bountySys = typeof job.system === 'string' && Object.hasOwn(SYSTEMS, job.system)
          ? job.system : ctx.world.currentSystem;
        const bountyFac = typeof bountySys === 'string' && Object.hasOwn(SYSTEMS, bountySys)
          ? SYSTEMS[bountySys].faction : null;
        writeFactionStanding(ctx, bountyFac, MINING_REP);
        const bountyFacName = factionDisplayName(bountyFac);
        const repLine = bountyFacName ? ` ${bountyFacName} standing +${MINING_REP}.` : '';
        completeJob(ctx, job, `Bounty confirmed: ${job.target} — ${bountyPay} UU posted.${repLine}`, {
          title: job.title,
          summary: captured ? `Captured ${job.target} for the Compact.` : `Bounty confirmed on ${job.target}.`,
          pay: bountyPay,
          originSystem: bountySys,
          target: job.target,
          outcome: 'done',
        });
        for (let k = jobs.length - 1; k >= 0; k--) {
          const hj = jobs[k];
          if (!hj || hj.kind !== 'hunt') continue;
          if (hj.state !== 'offered' && hj.state !== 'accepted') continue;
          const hrec = resolveHuntRecord(ctx, hj);
          if ((hrec && hrec.name === job.target) || hj.target === job.target) {
            hj.state = 'failed';
            replaceHuntJob(ctx, hj);
          }
        }
        settled = true;
      }
    } else if (job.kind === 'haul' && ctx.flags.docked) {
      if (settleHaulJob(ctx, ui, jobs, job)) settled = true;
    } else if (job.kind === 'ferry') {
      // Issue 176: the ACCEPTED two-gate window runs whether or not the hull
      // is docked. The offered posting expires above, before the accepted-only
      // guard. Both legs are gated on a finite deadline, which only a 176-era
      // two-gate consignment ever carries, so no legacy agreement expires.
      if (Number.isFinite(job.deadline) && ctx.world.time >= job.deadline) {
        const persistRow = job.id === 'ferry-consignment'
          ? (persistJobById(jobs, 'ferry-consignment') || job)
          : job;
        const reclaimed = expireFarConsignment(ctx, persistRow);
        if (persistRow !== job) expireFarConsignment(ctx, job);
        reofferFerryHandles(persistRow);
        ctx.emit('commLine', {
          text: reclaimed > 0
            ? `Consignment window closed — the factor reclaimed ${reclaimed} Provisions and the deal is off.`
            : 'Consignment window closed — the deal is off.',
        });
        boardDirty = true;
        continue;
      }
      if (!ctx.flags.docked) continue;
      if (!job.destSystem || ctx.world.currentSystem !== job.destSystem) continue; // only the named far station pays
      if (holdUnits(ctx, 'provisions') >= FERRY_UNITS) {
        removeCargo(ctx, 'provisions', FERRY_UNITS);
        // Issue 176: derived from the stamped origin/dest pair, so an old save
        // without payQuoted still pays the distance it actually crossed.
        const ferryBase = ferryRunBase(ctx, job, job.originSystem);
        const ferryPay = Number.isFinite(job.payQuoted)
          ? clampJobPay(job.payQuoted)
          : clampJobPay(jobPay(ctx, ferryBase));
        ctx.world.credits += ferryPay;
        const destName = ctx.systems?.[job.destSystem]?.station?.name ?? 'the far station';
        const persistFerry = job.id === 'ferry-consignment'
          ? (persistJobById(jobs, 'ferry-consignment') || job)
          : job;
        completeJob(ctx, persistFerry, `Consignment landed intact — ${ferryPay} UU from the factor at ${destName}.`, {
          title: persistFerry.title,
          summary: `Consignment landed at ${destName}.`,
          pay: ferryPay,
          originSystem: job.originSystem,
          destSystem: job.destSystem,
          outcome: 'delivered',
        });
        settled = true;
      } else if (ui) {
        // Fronted goods came up short: the contract stays open but unpaid.
        ui.notice = 'Consignment short — the manifest is watched.';
      }
    } else if (job.kind === 'recovery') {
      // job.collected is set per frame by tickRecoveryCollect (lastEvents is
      // single-frame; this throttled tick would miss it ~29 frames in 30).
      if (job.collected && ctx.flags.docked && ctx.world.currentSystem === job.originSystem) {
        // Issue #479: turn in the contracted recovery canister (up to
        // RECOVERY_UNITS = 2 refinedMetals) on settlement instead of double-
        // dipping full market resale on top of hazard pay. Clamped to held
        // stock so legacy saves and direct-collected fixtures never soft-lock;
        // any separately owned ambient salvage in the hold stays untouched.
        const turnIn = Math.min(RECOVERY_UNITS, holdUnits(ctx, RECOVERY_COMMODITY));
        if (turnIn > 0) removeCargo(ctx, RECOVERY_COMMODITY, turnIn);
        // Issue #375: the stamped hazard-derived agreement pays when present;
        // the old derived fallback keeps pre-#375 accepted rows payable.
        const salvagePay = Number.isFinite(job.payQuoted)
          ? clampJobPay(job.payQuoted)
          : jobPay(ctx, job.reward);
        ctx.world.credits += salvagePay;
        // Issue #481: a settled recovery contract credits modest dock-flag
        // faction standing (+RECOVERY_REP, matching Explore #377) to the
        // issuing dock's faction.
        const originSys = typeof job.originSystem === 'string' && Object.hasOwn(SYSTEMS, job.originSystem)
          ? job.originSystem : ctx.world.currentSystem;
        const recoveryFac = typeof originSys === 'string' && Object.hasOwn(SYSTEMS, originSys)
          ? SYSTEMS[originSys].faction : null;
        const repAwarded = writeFactionStanding(ctx, recoveryFac, RECOVERY_REP);
        const recoveryFacName = repAwarded ? factionDisplayName(recoveryFac) : '';
        const repLine = recoveryFacName ? ` ${recoveryFacName} standing +${RECOVERY_REP}.` : '';
        const dockName = miningStationName(job.originSystem) ?? 'the issuing dock';
        completeJob(ctx, job, `Salvage accounted — ${salvagePay} UU from the yard.${repLine}`, {
          title: job.title,
          summary: `Salvage accounted at ${dockName}.`,
          pay: salvagePay,
          originSystem: job.originSystem,
          outcome: 'done',
        });
        settled = true;
      }
    }
  }
  if (boardDirty || settled) maybeRefreshJobsBoard(ctx, ui, render);
  // Issue 182: a freshly latched arrival notice is drawn now rather than waiting
  // on the one-second berth refresh. It latches once per agreement per berth, so
  // this cannot turn into a per-frame render.
  else if (arrivalNoticePending && ui?.open && typeof render === 'function') render();
  arrivalNoticePending = false;
  // Persist after all payout, cargo, reputation, contact and replacement-row
  // mutations are complete (both on synchronous dock arrival and throttled ticks).
  if (settled && ctx.flags.docked) requestAutosave(ctx);
}

/** Settle ONE accepted haul agreement at the dock the player is standing in.
 * Issue 181 lifted this out of `tickDeliveryJobs` unchanged so the unique
 * `haul-provisions` consignment can be settled FIRST in a pass, before any
 * ordinary delivery is measured against the hold. Returns true when it paid.
 */
function settleHaulJob(ctx, ui, jobs, job) {
  // Wave 35: delivery binds the NAMED destination, closing the wave-26
  // review MEDIUM — a payQuoted-stamped chain paid at ANY non-origin
  // dock. otherSystemId names the primary-gate destination, the same id
  // the board UI and the accept-time quote resolve (the ferry precedent:
  // only the named far station pays). Side-gate arrivals in multi-gate
  // origins no longer pay. Old saves need no migration: originSystem +
  // payQuoted were stamped at accept, and this gate recomputes the same
  // destination at delivery time.
  const origin = job.originSystem ?? 'freehold';
  const dest = otherSystemId(ctx, origin);
  // Gates-less fallback (otherSystemId returns the origin itself): the
  // job stays undeliverable — it can never pay at origin.
  if (ctx.world.currentSystem !== dest || dest === origin) return false;
  if (holdUnits(ctx, 'provisions') < HAUL_UNITS) return false;
  // Issue 182: a consignment is a run, not an errand at the far market. The five
  // Provisions have to be the ones that arrived with the ship; buying the
  // destination's own stock after docking empty no longer pays the 140% margin.
  if (arrivedUnits(ctx, 'provisions') < HAUL_UNITS) {
    noteArrivalShort(ui, job, 'provisions');
    return false;
  }
  removeCargo(ctx, 'provisions', HAUL_UNITS);
  const unitCost = job.originPrice || priceOf(ctx, 'provisions');
  const reward = job.payQuoted ?? jobPay(ctx, Math.round(HAUL_UNITS * unitCost * HAUL_MARGIN));
  ctx.world.credits += reward;
  if (job.id === 'haul-provisions' && ui) ui.uniqueHaulPaid = true;
  // The gate above makes this dock the named destination, so the line's
  // station is always the one the quote was priced off.
  const destName = ctx.systems?.[ctx.world.currentSystem]?.station?.name ?? 'the far station';
  const persistHaul = job.id === 'haul-provisions'
    ? (persistJobById(jobs, 'haul-provisions') || job)
    : job;
  completeJob(ctx, persistHaul, `Provisions delivered — ${reward} UU paid at 140% of buy cost by ${destName}.`, {
    title: persistHaul.title,
    summary: `Provisions delivered to ${destName}.`,
    pay: reward,
    originSystem: origin,
    destSystem: dest,
    outcome: 'delivered',
  });
  return true;
}

// ---------------------------------------------------------------- main ----

export function initStation(ctx) {
  // Session-only displayed quotes; never persisted or allowed to drift behind a card.
  const displayedHaulQuotes = new Map();
  let currentId = ctx.world.currentSystem;
  let currentDef = ctx.systems[currentId];
  // Wave 24: this dock's faction service entry (FACTION_SERVICES, state.js),
  // resolved once per station like currentDef — never per frame. The authored
  // six are guarded by id, so authored-system pricing is byte-identical.
  let currentService = AUTHORED_SYSTEMS[currentId] ? null : (FACTION_SERVICES[currentDef.faction] ?? null);
  let mesh = buildStationMesh(ctx, currentId, currentDef);
  let glbSwapSeq = 0;
  function maybePrimeGlb(sysId, def) {
    if (!isStationGlbFaction(def?.faction) || isStationAssetReady(def.faction) || !canLoadStationAssets()) return;
    const seq = ++glbSwapSeq;
    primeStationAsset(def.faction).then(() => {
      if (seq !== glbSwapSeq || currentId !== sysId || mesh?.isGlbStation) return;
      teardownMesh(ctx, mesh);
      mesh = buildStationMesh(ctx, currentId, currentDef);
      if (ctx.station) ctx.station.collider = mesh?.collider || null;
    }).catch((err) => console.error(`Station GLB load failed for ${def.faction}`, err));
  }
  maybePrimeGlb(currentId, currentDef);
  // One stable Vector3 for the station's life — hud.js may hold the ref.
  const stationPos = new THREE.Vector3().fromArray(currentDef.station.position);

  // World fields this system owns.
  ensureJobs(ctx);
  ctx.world.scanner ??= 0;
  // Wave 51: legacy saves predate the head ladder — default to the stock Mk I.
  ctx.world.miningLaser ??= 0;

  // Exposed for hud.js every frame (dock prompt; we emit nothing for it).
  ctx.station = {
    position: stationPos,
    name: currentDef.station.name,
    systemName: currentDef.name,
    inZone: false,
    fenceUnlocked: false, // mirror of ui.fenceUnlocked for external readers/tests
    keeperComp: false, // mirror of ui.keeperComp (wave 11)
    collider: mesh?.collider || null,
  };

  /** Tear down and rebuild the station for a freshly loaded system. */
  function rebuild(newId) {
    if (!ctx.systems?.[newId]?.station) return; // unknown system id: keep current
    currentId = newId;
    currentDef = ctx.systems[newId];
    currentService = AUTHORED_SYSTEMS[newId] ? null : (FACTION_SERVICES[currentDef.faction] ?? null);
    glbSwapSeq++;
    teardownMesh(ctx, mesh);
    mesh = buildStationMesh(ctx, currentId, currentDef);
    maybePrimeGlb(currentId, currentDef);
    stationPos.fromArray(currentDef.station.position);
    ctx.station.name = currentDef.station.name;
    ctx.station.systemName = currentDef.name;
    ctx.station.collider = mesh?.collider || null;
    if (ui.open) render();
  }

  // ----------------------------------------------------------- overlay ----

  const overlay = document.createElement('div');
  overlay.className = 'screen-overlay station-overlay';
  overlay.style.display = 'none';
  document.body.appendChild(overlay);

  const ui = {
    open: false,
    level: 1, // 1 = services, 2 = service detail (never deeper, §12.1)
    service: null,
    marketSel: 0,
    bulk: null,
    barRound: 0,
    notice: '',
    fenceUnlocked: false, // session-scoped: a called-in favor opens the locker
    keeperComp: false, // session-scoped (wave 11): a keeper's marker comps the yard
    compNote: null, // session-scoped (wave 26): the repair screen note a comp speaks
    shipyardPane: SHIPYARD_PANE_HANGAR,
    jobsTab: JOBS_TAB_BOARD,
    trafficPending: null,
    trafficBusy: false,
    dataPending: null,
    dataBusy: false,
    launderPending: null,
    launderBusy: false,
    outfitPending: null,
    graftPending: null,
    trainPending: null,
    restitutionPending: false,
    restitutionBusy: false,
    remoteRestitutionPending: null,
    remoteRestitutionBusy: false,
    giftPending: false,
    giftBusy: false,
    seedPending: false,
    seedBusy: false,
    uniqueHaulPaid: false,
    // Issue 182: agreements already told, this berth, that their goods did not
    // arrive with the ship. Session-only; reset on every dock.
    arrivalNotices: new Set(),
    justDocked: false,
    // Issue #449: Dock Home Hold / Manifest view & two-step discard confirmation.
    // Session-only; DOCK_KEY_SERVICES stays frozen at 1-9, 0.
    holdOpen: false,
    holdPending: null,
  };

  // h/btn are the single source for everything the docked player sees and can
  // click. They are swappable so stationDesk.peekView() can run the exact same
  // view builders against a JSON capture harness (agent API v2 station parity)
  // — never a parallel view implementation, never DOM scraping.
  function hDom(tag, cls, parent, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    if (parent) parent.appendChild(node);
    return node;
  }
  function btnDom(parent, label, onClick, cls = 'screen-btn') {
    const b = h('button', cls, parent, label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }
  let h = hDom;
  let btn = btnDom;
  let renderedPanel = null;
  // This node survives panel replacement, so refreshes do not repeat receipts.
  const bulkStatus = hDom('div', 'market-bulk-status', overlay);
  bulkStatus.id = 'market-bulk-status';
  bulkStatus.setAttribute('role', 'status');
  bulkStatus.setAttribute('aria-live', 'polite');

  const COMMODITY_KEYS = Object.keys(COMMODITIES);

  // ---- shared actions (clicked buttons and hotkeys both land here) ----
  const act = {
    buyRound() {
      if (ctx.world.credits < ROUND_COST) { ui.notice = 'Not enough UU.'; render(); return; }
      ctx.world.credits -= ROUND_COST;
      ui.barRound += 1;
      ui.notice = 'The bar loosens up.';
      render();
    },
    feedBiomass() {
      if (!isLivingPlayerHull()) { ui.notice = 'Feed & tend applies only to a living ship.'; render(); return false; }
      if (ctx.bio.hunger <= 0) { ui.notice = 'She is sated; she noses the berth lights instead.'; render(); return false; }
      if (ctx.world.credits < FEED_COST) { ui.notice = 'Not enough UU.'; render(); return false; }
      ctx.world.credits -= FEED_COST;
      ctx.bio.hunger = 0;
      ctx.bio.bond = Math.min(1, ctx.bio.bond + 0.05);
      ui.notice = 'She feeds slowly, and the berth lights dim with contentment.';
      requestAutosave(ctx);
      render();
      return true;
    },
    feedRock() {
      if (!isLivingPlayerHull()) { ui.notice = 'Feed & tend applies only to a living ship.'; render(); return false; }
      if (holdUnits(ctx, 'livingRock') < 1) {
        const rawOreUnits = holdUnits(ctx, 'rawOre');
        ui.notice = rawOreUnits > 0
          ? `No living rock in the hold (${rawOreUnits} Raw ore aboard — she will not take unworked ore). Buy Living rock at the Market or mine a Living rock asteroid in the belt, or use 1 — Feed biomass (${FEED_COST} UU).`
          : `No living rock in the hold. Buy Living rock at the Market or mine a Living rock asteroid in the belt, or use 1 — Feed biomass (${FEED_COST} UU).`;
        render();
        return false;
      }
      removeCargo(ctx, 'livingRock', 1);
      ctx.bio.hunger = 0;
      ctx.bio.bond = Math.min(1, ctx.bio.bond + 0.2);
      ui.notice = 'She takes the living rock gently. The song through the hull runs warm for hours.';
      requestAutosave(ctx);
      render();
      return true;
    },
    tendWounds() {
      if (!isLivingPlayerHull()) { ui.notice = 'Feed & tend applies only to a living ship.'; render(); return false; }
      if (ctx.bio.wounds <= 0) { ui.notice = 'No wounds to tend.'; render(); return false; }
      if (ctx.world.credits < TEND_COST) { ui.notice = 'Not enough UU.'; render(); return false; }
      ctx.world.credits -= TEND_COST;
      ctx.bio.wounds = Math.max(0, ctx.bio.wounds - 0.4);
      ctx.bio.bond = Math.min(1, ctx.bio.bond + 0.03);
      ui.notice = 'You work the membrane seams by hand. She leans into it.';
      requestAutosave(ctx);
      render();
      return true;
    },
    repairAll() {
      const { missing, cost, parts, corrupt, repairMult, classMult } = repairCost();
      if (missing < 1 && !corrupt) {
        ui.notice = 'She reads whole on every channel.';
        render();
        return false;
      }
      const p = ctx.player;
      if (ctx.world.credits < cost) {
        // Issue #371: on a starter (light) hull, if the pilot cannot afford the
        // bundled multi-channel yard quote (e.g. hull + screen + shell + engine
        // after an ambush), spend available credits on affordable structural
        // repairs in priority order (hull, engine, shell, screen) rather than
        // hard-locking the career out of repairs. Refuses with 'Not enough UU
        // for the yard.' when credits cannot cover even 1 point of repair (or on
        // larger capital hulls where #208's all-or-nothing bill contract holds).
        const baseKey = Object.prototype.hasOwnProperty.call(SHIP_CLASSES, p?.classKey) ? p.classKey : 'light';
        if (p && baseKey === 'light') {
          const priority = ['hull', 'engine', 'weapons', 'shields', 'sensors', 'shell', 'screen'];
          let budget = Math.max(0, Math.floor(ctx.world.credits));
          let spent = 0;
          let restoredTotal = 0;
          for (const key of priority) {
            const part = parts.find((row) => row.key === key);
            if (!part || part.cost <= 0) continue;
            const max = p[key + 'Max'];
            const cur = p[key];
            if (!Number.isFinite(max) || !Number.isFinite(cur)) continue;
            const lack = Math.max(0, max - cur);
            if (lack < 1) continue;
            if (budget >= part.cost) {
              p[key] = max;
              budget -= part.cost;
              spent += part.cost;
              restoredTotal += Math.round(lack);
            } else {
              const rate = REPAIR_RATES[key] * repairMult * classMult;
              const unitCost = Math.max(1, Math.ceil(rate));
              if (budget >= unitCost && rate > 0) {
                const maxPts = Math.floor(lack);
                let pts = Math.min(maxPts, Math.floor(budget / rate));
                while (pts > 0 && Math.ceil(pts * rate) > budget) pts--;
                if (pts >= 1) {
                  const c = Math.ceil(pts * rate);
                  p[key] = Math.min(max, cur + pts);
                  budget -= c;
                  spent += c;
                  restoredTotal += pts;
                }
              }
            }
          }
          if (restoredTotal > 0 || corrupt) {
            ctx.world.credits -= spent;
            const fresh = createShipState(baseKey, { name: p.name, faction: p.faction });
            for (const key of Object.keys(REPAIR_RATES)) {
              const maxKey = key + 'Max';
              if (!Number.isFinite(p[maxKey])) {
                p[maxKey] = fresh[maxKey];
                p[key] = p[maxKey];
              } else if (!Number.isFinite(p[key])) {
                p[key] = p[maxKey];
              }
            }
            for (const ch of SUBSYSTEM_KEYS) {
              const maxKey = ch + 'Max';
              if (p[maxKey] > 0 && p[ch] / p[maxKey] > DEFENSE.engineOutAt) {
                p[ch + 'Out'] = false;
              }
            }
            if (p.hullMax > 0 && p.hull / p.hullMax > DEFENSE.disableAtHull) p.disabled = false;
            ui.notice = 'Yard crews patch what your purse covers (' + spent + ' UU).';
            requestAutosave(ctx);
            render();
            return true;
          }
        }
        ui.notice = 'Not enough UU for the yard.';
        render();
        return false;
      }
      ctx.world.credits -= cost;
      // Re-true scrambled channels against the class baseline, then make her
      // whole. Without this a NaN channel would be copied right back by the
      // repair that was meant to fix it.
      // Issue #208: the baseline lookup is own-property-safe, the same
      // discipline repairClassMultiplier uses on the price side. A truthiness
      // test read inherited keys ('constructor', 'toString'), and a hull
      // stamped with one of those would have been re-trued to NaN maxima by
      // the very refit that charged the light rate to fix it.
      const baseClass = Object.prototype.hasOwnProperty.call(SHIP_CLASSES, p.classKey) ? p.classKey : 'light';
      const fresh = createShipState(baseClass, { name: p.name, faction: p.faction });
      for (const key of Object.keys(REPAIR_RATES)) {
        const maxKey = key + 'Max';
        if (!Number.isFinite(p[maxKey])) p[maxKey] = fresh[maxKey];
        p[key] = p[maxKey];
      }
      p.engineOut = false;
      p.weaponsOut = false;
      p.shieldsOut = false;
      p.sensorsOut = false;
      p.disabled = false;
      ui.notice = 'Yard crews make her whole.';
      requestAutosave(ctx);
      render();
      return true;
    },
    buyCargoRack() {
      const used = Math.round((ctx.cargoCapacity - cargoHoldFor(ctx.player?.classKey)) / CARGO_UPGRADE_STEP);
      if (used >= CARGO_UPGRADE_MAX) { ui.notice = 'Hold racks are maxed out.'; render(); return; }
      if (ctx.world.credits < CARGO_UPGRADE_COST) { ui.notice = 'Not enough UU.'; render(); return; }
      ctx.world.credits -= CARGO_UPGRADE_COST;
      writeMountedGear(ctx, { cargoCapacity: ctx.cargoCapacity + CARGO_UPGRADE_STEP });
      ui.notice = `Hold racks extended — capacity ${ctx.cargoCapacity}.`;
      requestAutosave(ctx);
      render();
    },
    buyScanner() {
      if (ctx.world.scanner >= 1) { ui.notice = 'Wolfeye Mk I already installed.'; render(); return; }
      if (ctx.world.credits < SCANNER_COST) { ui.notice = 'Not enough UU.'; render(); return; }
      ctx.world.credits -= SCANNER_COST;
      writeMountedGear(ctx, { scanner: 1 });
      ui.notice = 'Wolfeye Mk I bolted in. Their nerve reads as numbers now.';
      requestAutosave(ctx);
      render();
    },
    buyScanner2() {
      if (ctx.world.scanner >= 2) { ui.notice = 'Wolfeye Mk II already installed.'; render(); return; }
      if (ctx.world.scanner < 1) { ui.notice = 'The Mk II lattice bolts onto a Mk I eye. Buy that first.'; render(); return; }
      if (ctx.world.credits < SCANNER2_COST) { ui.notice = 'Not enough UU.'; render(); return; }
      ctx.world.credits -= SCANNER2_COST;
      writeMountedGear(ctx, { scanner: 2 });
      ui.notice = 'Wolfeye Mk II bolted in. Their guns show through their skins.';
      requestAutosave(ctx);
      render();
    },
    // Wave 30: Q-ship path (§29) — guns that don't show on a manifest.
    buyConcealedMounts() {
      if (ctx.world.concealedMounts === true) { ui.notice = 'Concealed mounts already fitted.'; render(); return; }
      if (ctx.world.credits < HIDDEN_MOUNTS.cost) { ui.notice = 'Not enough UU.'; render(); return; }
      ctx.world.credits -= HIDDEN_MOUNTS.cost;
      writeMountedGear(ctx, { concealedMounts: true });
      ui.notice = 'The yard keeps it off the books. Her guns sleep where a manifest can\'t see them.';
      requestAutosave(ctx);
      render();
    },
    // Wave 51: mining-head ladder (§51) — four tiers in state.js MINING_LASERS,
    // bought strictly in order like the Wolfeye eyes above. The mounted hangar
    // row is the source of truth; ctx.world.miningLaser is the live mirror
    // (0 = stock Mk I, never sold here). Each head seats only on the previous
    // head's mount. Hardness gating lives in combat.js ('mineBlocked').
    buyMiningLaser(targetIndex) {
      const target = miningLaserFor(targetIndex);
      if (ctx.world.miningLaser >= targetIndex) { ui.notice = `${target.name} already fitted.`; render(); return; }
      if (ctx.world.miningLaser < targetIndex - 1) {
        ui.notice = `The ${target.name} seats on a ${miningLaserFor(targetIndex - 1).name} mount. Fit that first.`;
        render();
        return;
      }
      if (ctx.world.credits < target.cost) { ui.notice = 'Not enough UU.'; render(); return; }
      ctx.world.credits -= target.cost;
      writeMountedGear(ctx, { miningLaser: targetIndex });
      ui.notice = target.line;
      requestAutosave(ctx);
      render();
    },
  };

  // ---- market ----
  // Wave 11: deep-rim keepers (the two-column ledger family, contacts.js).
  function isKeeper(contact) {
    return contact.role === 'dockmaster'
      && (contact.system === 'hollowreach' || contact.system === 'hush' || contact.system === 'verge');
  }
  /** Trust of this dock's dockmaster (0 when nobody here knows you). */
  function keeperTrustHere() {
    const dm = contactsForSystem(ctx, currentId).find((c) => c.role === 'dockmaster');
    return dm ? dm.trust : 0;
  }
  function hermitBuyMult() {
    return currentDef.hermit && keeperTrustHere() < KEEPER_COMP_TRUST ? HERMIT.buyMult : 1;
  }
  /** Qty-1 BUY fill in UU, before the issue-53 cap (which never moves buys). */
  function tradeBuyUnit(key, stock = marketSupplyAt(ctx.world, currentId, key)) {
    const fx = epicEffects(ctx, currentDef.faction);
    return Math.round(priceOf(ctx, key)
      * (fx.buyMult ?? 1) * (currentService?.buyMult ?? 1) * hermitBuyMult()
      * marketSupplyMultiplier(stock, true, key));
  }
  /** Qty-1 SELL fill in UU with every modifier applied, BEFORE the cap. */
  function tradeSellUnitRaw(key) {
    const tier = rankFor(standingRead(ctx.world?.reputation, currentDef.faction)).tier;
    const fx = epicEffects(ctx, currentDef.faction);
    let unit = priceOf(ctx, key) * (fx.sellMult ?? 1) * (tier > 0 ? 1 + 0.02 * tier : 1);
    if (currentService) unit *= currentService.sellMult ?? 1;
    if (currentDef.hermit) unit *= HERMIT.sellMult;
    if (key === 'restrictedComponents') unit *= fx.restrictedSellMult ?? 1;
    if (key === 'restrictedComponents' && stationAlwaysTradesRestricted(ctx)) {
      const people = contactsForSystem(ctx, currentId);
      for (let i = 0; i < people.length; i++) {
        const c = people[i];
        if (c.role === 'fixer' && c.trust >= FIXER_CUT_TRUST) {
          unit *= FIXER_MARKUP;
          break;
        }
      }
    }
    return Math.round(unit);
  }
  /**
   * Qty-1 fill in UU. Shared by the market pane, tryTrade and the agent desk.
   * Invariant (issues #53, #175): with the market unchanged, a dock's SELL
   * fill is at most 95% of its rounded BUY fill for the same commodity.
   * Round the cap down to whole UU so even a 1 UU buy costs 1 UU to sell back.
   * The sell side still applies every modifier; only the result is capped.
   * The clamp compares quotes at the SAME dock, so a price difference
   * between markets still pays.
   */
  function tradeFillUnit(key, buying, stock = marketSupplyAt(ctx.world, currentId, key)) {
    if (buying) return tradeBuyUnit(key, stock);
    // Anchor bids to the neutral ask: draining stock must not pump resale value.
    const neutralBuy = tradeBuyUnit(key, { units: stock.capacity, capacity: stock.capacity });
    const sellCap = Math.floor(neutralBuy * ECON.counterSellPercent / 100);
    // Issue #496: at lawful docks under fear >= 50 (lawfulClosesAt), open-floor
    // buyers turn high-fear outlaws away — sales clear through back-channel
    // brokers at LAWFUL_FEAR_SELL_MULT (55%). Outlaw/Gilded/Hollow/Independent
    // docks stay exempt (#495).
    return Math.floor(Math.min(tradeSellUnitRaw(key), sellCap)
      * marketSupplyMultiplier(stock, false, key)
      * lawfulFearSellMult(ctx, currentDef?.faction));
  }
  function lockerAllowed() {
    if (ui.fenceUnlocked) return true;
    if (currentDef?.tradesRestricted === true) return true;
    return ctx.world.fear >= ECON.fear.tributeOpensAt
      || ctx.world.reputation.freehold < RESTRICTED_REP_GATE;
  }
  /** Issue #317: one gate read, so every refusal, row and note states the same reason. */
  function restrictedGateState() {
    return {
      openAt: ECON.fear.tributeOpensAt,
      fear: Number.isFinite(ctx.world?.fear) ? ctx.world.fear : 0,
      freeholdName: factionDisplayName('freehold') || 'Freehold',
    };
  }
  function restrictedGateClause() {
    const g = restrictedGateState();
    return `fear ${g.fear}/${g.openAt} (opens at ${g.openAt}); a burned ${g.freeholdName} name (standing below ${RESTRICTED_REP_GATE}) or a fence's favor at the People desk opens it too`;
  }
  function restrictedGateLine() {
    return `Restricted locker closed — ${restrictedGateClause()}.`;
  }
  function restrictedGateShort() {
    const g = restrictedGateState();
    return `fear ${g.fear}/${g.openAt}`;
  }
  function tryTrade(key, qty, buying, quoteStock) {
    if (!ctx.flags.docked || !ui.open || ctx.world.currentSystem !== currentId) {
      ui.notice = 'Dock first at the market.';
      return false;
    }
    if (tradeQty(ctx, qty) === null) {
      ui.notice = `Trade quantity must be a whole number from 1 to ${tradeOrderLimit(ctx)}.`;
      return false;
    }
    if (isDataCommodity(key)) {
      ui.notice = 'Data lots file at the archive desk.';
      return false;
    }
    if (!isMarketCommodity(key) || key === 'survivor') {
      ui.notice = 'This dock does not trade in people.';
      return false;
    }
    const com = COMMODITIES[key];
    if (!com.legal && !lockerAllowed()) {
      ui.notice = `“Not while the Compact watches,” the dockmaster says. “${restrictedGateLine()}”`;
      return false;
    }
    const stock = marketSupplyAt(ctx.world, currentId, key);
    const unit = tradeFillUnit(key, buying, quoteStock);
    const total = unit * qty;
    const after = ctx.world.credits + (buying ? -total : total);
    if (!Number.isSafeInteger(unit) || unit < 0 || !Number.isSafeInteger(total)
      || !Number.isFinite(after) || Math.abs(after) > Number.MAX_SAFE_INTEGER
      || !Number.isFinite(cargoUsed(ctx)) || !Number.isFinite(ctx.cargoCapacity)) {
      ui.notice = 'Cannot trade: invalid quote or resources.';
      return false;
    }
    if (buying) {
      const cost = unit * qty;
      if (qty > stock.available) { ui.notice = `Only ${stock.available} ${com.name} available.`; return false; }
      if (ctx.world.credits < cost) { ui.notice = 'Not enough UU.'; return false; }
      if (cargoUsed(ctx) + qty > ctx.cargoCapacity) { ui.notice = 'Hold is full.'; return false; }
      ctx.world.credits -= cost;
      addCargo(ctx, key, qty);
      commitMarketSupply(ctx.world, currentId, key, stock, -qty);
      ui.notice = `Bought ${qty} ${com.name} for ${cost} UU.`;
    } else {
      // Issue #177: fronted consignment units ride in the same row as the
      // player's own stock. They are not his to sell while the contract runs.
      const split = cargoSplit(ctx, key, holdUnits(ctx, key));
      if (split.held < qty) { ui.notice = `No ${com.name} in the hold.`; return false; }
      if (split.owned < qty) { ui.notice = consignedRefusal(com.name, split, key); return false; }
      const payout = unit * qty;
      let fixer = null;
      if (key === 'restrictedComponents' && stationAlwaysTradesRestricted(ctx)) {
        for (const c of contactsForSystem(ctx, currentId)) {
          if (c.role === 'fixer') { fixer = c; break; }
        }
      }
      removeCargo(ctx, key, qty);
      ctx.world.credits += payout;
      commitMarketSupply(ctx.world, currentId, key, stock, qty);
      if (fixer) bumpTrust(ctx, fixer, FIXER_TRUST_PER_SALE);
      ui.notice = `Sold ${qty} ${com.name} for ${payout} UU.`;
    }
    // Wave 9: first real trade at a hermit station is a milestone. Replicates
    // world.js fireMilestone semantics — world.milestones is the shared
    // persisted list, hud.js consumes the 'milestone' event. Early returns
    // above mean only a successful trade (credits moved) reaches this.
    if (currentDef.hermit && !ctx.world.milestones.includes('hermitMarket')) {
      ctx.world.milestones.push('hermitMarket');
      ctx.emit('milestone', { id: 'hermitMarket', line: HERMIT.line });
    }
    requestAutosave(ctx);
    return true;
  }

  /** A read-only quote, including every resource that a displayed intent used. */
  const BULK_ORDER_CAP = 1024; // Bound synchronous autosaves even for oversized imported cargo.
  function previewBulkTrade(key, qty, buying, quoteStock) {
    const allowed = isMarketCommodity(key) && (COMMODITIES[key].legal || lockerAllowed());
    const stock = marketSupplyAt(ctx.world, currentId, key);
    const held = holdUnits(ctx, key);
    // Issue #177: only the player's own units are for sale while a consignment runs.
    const split = cargoSplit(ctx, key, held);
    const owned = split.owned;
    const consigned = split.consigned;
    const used = cargoUsed(ctx);
    const capacity = ctx.cargoCapacity;
    const credits = ctx.world.credits;
    const unit = isMarketCommodity(key) ? tradeFillUnit(key, buying, quoteStock) : NaN;
    const buyUnit = isMarketCommodity(key) ? tradeFillUnit(key, true, quoteStock) : NaN;
    const room = Math.max(0, Math.floor(capacity - used));
    const cash = buyUnit === 0 ? room : Math.max(0, Math.floor(credits / buyUnit));
    const validUnit = Number.isSafeInteger(unit) && unit >= 0;
    const resources = Number.isFinite(credits) && credits >= 0 && credits <= Number.MAX_SAFE_INTEGER
      && Number.isSafeInteger(held) && held >= 0 && Number.isSafeInteger(used) && used >= 0
      && Number.isSafeInteger(capacity) && capacity >= 0;
    const buyMaxTotal = allowed && resources && Number.isSafeInteger(buyUnit) && buyUnit >= 0
      ? Math.min(stock.available, room, cash) : 0;
    const sellMaxTotal = allowed && resources && validUnit ? owned : 0;
    const total = qty * unit;
    const creditsAfter = credits + (buying ? -total : total);
    const cargoUsedAfter = used + (buying ? qty : -qty);
    let reason = '';
    if (!ctx.flags.docked || !ui.open || ui.service !== 'market' || ctx.world.currentSystem !== currentId) reason = 'Dock first at this market.';
    else if (!allowed) reason = restrictedGateLine();
    else if (!Number.isSafeInteger(qty) || qty < 1) reason = 'Enter a positive whole quantity using digits only.';
    else if (Math.ceil(qty / tradeOrderLimit(ctx)) > BULK_ORDER_CAP) reason = `Quantity exceeds the ${BULK_ORDER_CAP}-order safety limit; enter a smaller quantity.`;
    else if (!resources || !validUnit || !Number.isSafeInteger(total)
      || !Number.isFinite(creditsAfter) || Math.abs(creditsAfter) > Number.MAX_SAFE_INTEGER) reason = 'Invalid quote or resources.';
    else if (buying && qty > stock.available) reason = `Only ${stock.available} units available.`;
    else if (buying && qty > room) reason = `Only ${room} hold units free.`;
    else if (buying && total > credits) reason = `Not enough UU; affordable quantity ${cash}.`;
    else if (!buying && qty > held) reason = `Only ${held} units in the hold.`;
    else if (!buying && qty > owned) reason = `Only ${owned} of the ${held} units are yours; ${consigned} are consigned.`;
    return Object.freeze({
      ok: !reason, reason, key, qty, buying, unit, total: reason ? null : total,
      buyMaxTotal, sellMaxTotal, orderLimit: tradeOrderLimit(ctx),
      orderCount: Math.ceil(qty / tradeOrderLimit(ctx)), creditsAfter, cargoUsedAfter,
      station: currentId, service: currentService, allowed, available: stock.available,
      held, owned, consigned, used, capacity, credits,
    });
  }

  function editBulk(text = '1', key = COMMODITY_KEYS[ui.marketSel]) {
    const qty = /^\d+$/.test(text) ? Number(text) : NaN;
    ui.bulk = {
      key, text, ready: true, busy: false, receipt: '', remainder: 0, fills: [],
      buy: previewBulkTrade(key, qty, true), sell: previewBulkTrade(key, qty, false),
    };
  }

  function bulkNotice(line) {
    ui.notice = line;
    if (ui.bulk) ui.bulk.receipt = line;
    if (bulkStatus.textContent !== line) bulkStatus.textContent = line;
  }

  function bulkContext(intent) {
    return ctx.flags.docked && ui.open && ui.service === 'market'
      && ctx.world.currentSystem === intent.station && currentId === intent.station
      && currentService === intent.service && COMMODITY_KEYS[ui.marketSel] === intent.key;
  }

  function executeBulk(intent) {
    const order = ui.bulk;
    if (!order || !order.ready || order.busy || order[intent?.buying ? 'buy' : 'sell'] !== intent) {
      bulkNotice('Cannot trade: edit a quantity or choose a preset for a fresh confirmation.');
      render();
      return;
    }
    if (!intent.ok || !bulkContext(intent)) {
      order.ready = false;
      bulkNotice(`Cannot trade: ${intent.reason || 'market selection changed. Review a fresh quantity.'}`);
      render();
      return;
    }
    const live = previewBulkTrade(intent.key, intent.qty, intent.buying);
    const unchanged = ['unit', 'total', 'allowed', 'available', 'held', 'owned', 'used', 'capacity', 'credits', 'orderLimit']
      .every(key => live[key] === intent[key]);
    if (!live.ok || !unchanged) {
      editBulk(order.text, order.key);
      bulkNotice('Cannot trade: market state changed. Review the refreshed preview and confirm again.');
      render();
      return;
    }
    // Consume BOTH side confirmations before entering ordinary trade effects.
    order.ready = false;
    order.busy = true;
    // One confirmed bulk intent keeps its displayed supply quote across chunks.
    // Live availability and non-supply price modifiers are still checked per order.
    const quoteStock = marketSupplyAt(ctx.world, currentId, intent.key);
    let completed = 0;
    let paid = 0;
    let count = 0;
    let reason = '';
    try {
      while (completed < intent.qty) {
        if (!bulkContext(intent) || ui.bulk !== order) { reason = 'market context changed'; break; }
        const qty = Math.min(intent.qty - completed, intent.orderLimit);
        const next = previewBulkTrade(intent.key, qty, intent.buying, quoteStock);
        if (next.unit !== intent.unit) { reason = 'quote changed'; break; }
        if (!next.ok || next.orderLimit !== intent.orderLimit) { reason = next.reason || 'order limit changed'; break; }
        if (!tryTrade(intent.key, qty, intent.buying, quoteStock)) { reason = ui.notice || 'order refused'; break; }
        order.fills.push(Object.freeze({ qty, unit: next.unit, total: next.total }));
        completed += qty;
        paid += next.total;
        count += 1;
      }
    } finally {
      order.busy = false;
    }
    order.remainder = intent.qty - completed;
    order.side = intent.buying;
    const verb = intent.buying ? 'Bought' : 'Sold';
    const name = COMMODITIES[intent.key].name;
    const receipt = completed === intent.qty
      ? `${verb} ${completed} ${name} for ${paid} UU (${count} orders).`
      : completed > 0
        ? `${verb} ${completed} of ${intent.qty} ${name} for ${paid} UU. ${order.remainder} remain: ${reason}. Review the remainder.`
        : `Cannot trade: ${reason}. No units moved.`;
    bulkNotice(receipt);
    render();
  }

  function focusBulk(id) {
    if (h === hDom) document.getElementById(id)?.focus({ preventScroll: true });
  }

  // ---- native activation hold (issue #56 B10) ----------------------------
  // A browser only turns a press into a click when the pressed element still
  // exists at release. The docked 1 s refresh removes and rebuilds the whole
  // panel, so a press held across a tick was swallowed: focus landed on the
  // freshly built button, but no click, preset or trade ever ran. While a real
  // bulk control is physically held, defer ONLY the periodic refresh. Every
  // explicit render (action, preview refresh, cancel, navigation) and
  // captureView still run untouched, and an explicit render releases the hold
  // because it replaces the pressed node anyway.
  const bulkPress = new Set(); // live press tokens: pointer ids and key codes

  /** True only for the real native bulk controls (button/select/input). */
  function isBulkControl(node) {
    const id = node && typeof node.id === 'string' ? node.id : '';
    return id.startsWith('market-bulk-') && /^(BUTTON|SELECT|INPUT)$/.test(node.tagName || '');
  }
  function bulkHoldActive() { return bulkPress.size > 0; }
  function holdBulkPress(token, target) {
    if (!ui.open || !ctx.flags.docked || !isBulkControl(target)) return;
    bulkPress.add(token); // a repeat keydown re-adds the same token
  }
  function releaseBulkPress(token) { bulkPress.delete(token); }
  function releaseBulkHold() { bulkPress.clear(); }
  const pointerToken = e => `p:${e && e.pointerId !== undefined ? e.pointerId : 0}`;

  // Capture phase: see the press even if something downstream stops it.
  window.addEventListener('pointerdown', e => holdBulkPress(pointerToken(e), e?.target), true);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, e => releaseBulkPress(pointerToken(e)), true);
  }
  // Native Space activation spans keydown→keyup (Enter fires at keydown); the
  // keyup listener runs in capture phase, before the browser's own activation
  // default, and only clears the flag — it never renders.
  window.addEventListener('keydown', e => {
    const code = decodeKeyCode(e);
    if (code === 'Space' || code === 'Enter') holdBulkPress(`k:${code}`, e?.target ?? document.activeElement);
  }, true);
  window.addEventListener('keyup', e => releaseBulkPress(`k:${decodeKeyCode(e)}`), true);
  // A release outside the control, a dismissed native select popup or a window
  // blur must not wedge the refresh: click and blur are unconditional releases.
  window.addEventListener('click', releaseBulkHold, true);
  window.addEventListener('blur', releaseBulkHold);

  // ---- Jobs Board scroll & pointer hold ---------------------------------
  // While the player is actively scrolling or holding a pointer press inside
  // the Jobs Board (wheel, trackpad, scrollbar drag, or Accept/Plot/Abandon
  // press), defer periodic refreshes so the scroller is never disrupted mid-
  // gesture. Explicit actions (Accept, Plot route, Abandon, Back) still render
  // immediately and release any held pointer press.
  const jobsPress = new Set();
  let jobsScrollUntil = 0;
  const JOBS_SCROLL_HOLD_MS = 600;
  function stationNowMs() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  }
  function isInNode(ancestor, target) {
    if (!ancestor || !target) return false;
    if (target === ancestor) return true;
    if (typeof ancestor.contains === 'function' && ancestor.contains(target)) return true;
    for (let cur = target; cur; cur = cur.parentElement ?? cur.parent ?? null) {
      if (cur === ancestor) return true;
    }
    return false;
  }
  function inJobsPanel(target) {
    if (!ui.open || !ctx.flags.docked || ui.level !== 2 || ui.service !== 'jobs') return false;
    return isInNode(renderedPanel, target);
  }
  function jobsHoldActive() {
    if (!ui.open || !ctx.flags.docked || ui.level !== 2 || ui.service !== 'jobs') return false;
    return jobsPress.size > 0 || jobsScrollUntil > stationNowMs();
  }
  function releaseJobsPress() { jobsPress.clear(); }
  function resetJobsHold() {
    jobsPress.clear();
    jobsScrollUntil = 0;
  }
  window.addEventListener('pointerdown', (e) => {
    if (inJobsPanel(e?.target)) jobsPress.add(pointerToken(e));
  }, true);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, (e) => jobsPress.delete(pointerToken(e)), true);
  }
  window.addEventListener('mouseup', () => { jobsPress.clear(); }, true);
  window.addEventListener('pointermove', (e) => {
    if (jobsPress.size > 0 && e?.buttons === 0) jobsPress.clear();
  }, { capture: true, passive: true });
  window.addEventListener('click', releaseJobsPress, true);
  window.addEventListener('blur', resetJobsHold);
  window.addEventListener('wheel', (e) => {
    if (inJobsPanel(e?.target)) jobsScrollUntil = Math.max(jobsScrollUntil, stationNowMs() + JOBS_SCROLL_HOLD_MS);
  }, { capture: true, passive: true });
  window.addEventListener('scroll', (e) => {
    if (inJobsPanel(e?.target)) jobsScrollUntil = Math.max(jobsScrollUntil, stationNowMs() + JOBS_SCROLL_HOLD_MS);
  }, { capture: true, passive: true });

  function renderBulk(panel) {
    const order = ui.bulk;
    if (!order) return;
    const box = h('section', 'market-bulk', panel);
    const heading = h('h3', '', box, 'Bulk trade');
    heading.id = 'market-bulk-heading';
    heading.tabIndex = -1;
    const controls = h('div', 'market-bulk-controls', box);
    const commodityLabel = h('label', '', controls, 'Commodity');
    const select = h('select', '', commodityLabel);
    select.id = 'market-bulk-commodity';
    for (const key of COMMODITY_KEYS) {
      const option = h('option', '', select, COMMODITIES[key].name);
      option.value = key;
    }
    select.value = order.key;
    const quantityLabel = h('label', '', controls, 'Quantity (whole units)');
    const input = h('input', '', quantityLabel);
    input.id = 'market-bulk-quantity';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.value = order.text;
    if (!input.capture) {
      input.setAttribute('aria-describedby', 'market-bulk-preview');
      select.addEventListener('change', () => {
        const index = COMMODITY_KEYS.indexOf(select.value);
        if (index < 0) return;
        ui.marketSel = index;
        editBulk();
        render();
      });
      input.addEventListener('input', () => { editBulk(input.value); render(); });
    }
    const presets = h('div', 'market-bulk-actions', box);
    for (const buying of [true, false]) {
      const preset = btn(presets, buying ? 'Buy Max' : 'Sell All', () => {
        const live = previewBulkTrade(order.key, 1, buying);
        const qty = buying ? live.buyMaxTotal : live.sellMaxTotal;
        editBulk(String(qty), order.key);
        if (!qty) bulkNotice(`Cannot trade: ${live.reason || 'no units available.'}`);
        render();
        focusBulk(buying ? 'market-bulk-buy' : 'market-bulk-sell');
      });
      preset.commodity = order.key;
      preset.id = buying ? 'market-bulk-buy-max' : 'market-bulk-sell-all';
    }
    const preview = h('div', 'market-bulk-preview', box);
    preview.id = 'market-bulk-preview';
    const live = previewBulkTrade(order.key, 1, true);
    const heldText = live.consigned > 0
      ? `${live.held} (${live.owned} yours · ${live.consigned} consigned)`
      : String(live.held);
    h('div', '', preview, `${COMMODITIES[order.key].name} · ${live.allowed ? 'Trade open' : 'Trade refused'} · Stock ${live.available} · Held ${heldText} · Hold ${live.used}/${live.capacity}`);
    const confirms = h('div', 'market-bulk-actions', box);
    for (const buying of [true, false]) {
      const intent = order[buying ? 'buy' : 'sell'];
      const verb = buying ? 'Buy' : 'Sell';
      // Issue #56 B6/B9: a displayed OFFER is immutable. The quote, totals and
      // label of an ok intent are frozen at edit time and must not drift under
      // the player's press, so that path is untouched below.
      // Issue #179: a REFUSAL carries no offer to protect, and the frozen one
      // outlived its cause — the pane still read "Only 0 hold units free" after
      // the player emptied the hold and was refused for stock instead. A
      // refused side therefore re-states the live reason each render, and says
      // plainly what to do when the market has since opened back up.
      const refused = intent.ok ? null : previewBulkTrade(order.key, intent.qty, buying);
      h('div', '', preview, intent.ok
        ? `${verb}: ${intent.unit} UU/unit · ${intent.total} UU at displayed quote · Cash after ${intent.creditsAfter} UU · Hold after ${intent.cargoUsedAfter}/${intent.capacity}`
        : refused.ok
          ? `${verb}: ${refused.unit} UU/unit · open again at ${refused.total} UU — re-enter the quantity to confirm.`
          : `${verb}: ${Number.isSafeInteger(refused.unit) && refused.unit >= 0 ? `${refused.unit} UU/unit · ` : ''}${refused.reason}`);
      const label = intent.ok
        ? `${verb} ${intent.qty} ${COMMODITIES[order.key].name} · ${intent.total} UU`
        : refused.ok
          ? `${verb} ${COMMODITIES[order.key].name} — re-enter quantity`
          : `${verb} ${COMMODITIES[order.key].name} — unavailable`;
      const confirm = btn(confirms, label, event => {
        if (event?.detail > 1) return; // A double-click cannot confirm a refreshed stale quote.
        executeBulk(intent);
      });
      confirm.commodity = order.key;
      confirm.id = buying ? 'market-bulk-buy' : 'market-bulk-sell';
      confirm.disabled = !order.ready || !intent.ok || order.busy;
    }
    if (order.buy.orderCount > 1 && Number.isSafeInteger(order.buy.qty)) {
      h('div', 'screen-note', preview, `Processed in ${order.buy.orderCount} orders. If the quote changes, the remainder stops for review.`);
    }
    if (order.receipt) h('div', 'market-bulk-receipt', box, order.receipt);
    if (!order.ready && order.remainder > 0) {
      const review = btn(box, `Review remainder: ${order.remainder} ${COMMODITIES[order.key].name}`, () => {
        if (ui.bulk !== order || !bulkContext(order.buy)) return;
        const receipt = order.receipt;
        editBulk(String(order.remainder), order.key);
        ui.bulk.receipt = receipt;
        render();
        focusBulk(order.side ? 'market-bulk-buy' : 'market-bulk-sell');
      });
      review.commodity = order.key;
      review.id = 'market-bulk-review';
    }
    if (!order.ready && !order.remainder) h('div', 'screen-note', box, 'Edit quantity or choose a preset to prepare another trade.');
  }

  function cancelSeedPending() {
    if (!ui.seedPending) return false;
    ui.seedPending = false;
    ui.notice = '';
    return true;
  }

  function confirmSeedPapers() {
    if (ui.seedBusy) return;
    ui.seedBusy = true;
    try {
      ui.seedPending = false;
      const result = grantMarketSeed(ctx);
      ui.notice = seedNoticeFor(result);
    } finally {
      ui.seedBusy = false;
    }
  }

  function armSeedPapers() {
    if (!isMarketSeedVisible(ctx)) return false;
    ui.seedPending = true;
    ui.notice = SEED_ARM_LINE;
    return true;
  }

  function renderSeedPapers(panel) {
    if (currentDef.faction !== 'beautiful') {
      ui.seedPending = false;
      return false;
    }
    if (!isMarketSeedVisible(ctx)) {
      ui.seedPending = false;
      h('div', 'screen-note', panel, 'No sale.');
      return true;
    }
    if (ui.seedPending) {
      const box = h('div', 'shipyard-buy-row shipyard-confirm', panel);
      h('div', 'shipyard-buy-name', box, 'Living seed');
      h('div', 'shipyard-buy-meta', box, `${SEED_MARKET_UU} UU · ${SEED_ARM_LINE}`);
      btn(box, 'Confirm papers', () => {
        confirmSeedPapers();
        render();
      }, 'screen-btn screen-btn-warm');
      btn(box, 'Esc — Cancel', () => {
        cancelSeedPending();
        render();
      });
      return true;
    }
    const card = h('div', 'shipyard-buy-row', panel);
    h('div', 'shipyard-buy-name', card, 'Living seed');
    h('div', 'shipyard-buy-meta', card, `${SEED_MARKET_UU} UU`);
    btn(card, '1 — Papers', () => {
      armSeedPapers();
      render();
    });
    return true;
  }

  function renderMarket(panel) {
    try {
      const sellQuotes = {};
      for (const key of COMMODITY_KEYS) {
        try { sellQuotes[key] = tradeFillUnit(key, false); }
        catch { /* One unavailable quote must not hide the other market rows. */ }
      }
      if (!panel.capture) rememberMarket(ctx, sellQuotes);
      h('div', 'screen-sub', panel, 'MARKET — buy price and sell price');
      renderSeedPapers(panel);
      // Issue #373: surface held market goods at the top of the Market pane and
      // tag every market row with its commodity key + held state so neither a
      // human pilot nor an Agent API station.view reader can miss a buyer row
      // for cargo in the hold (e.g. rawOre).
      const heldSummaryParts = [];
      for (const key of COMMODITY_KEYS) {
        if (typeof key !== 'string' || !Object.hasOwn(COMMODITIES, key)) continue;
        const com = COMMODITIES[key];
        if (com == null || typeof com !== 'object' || !Object.hasOwn(sellQuotes, key)) continue;
        const split = cargoSplit(ctx, key, holdUnits(ctx, key));
        if (split.held < 1) continue;
        const nameText = typeof com.name === 'string' && com.name ? com.name : key;
        const allowed = com.legal || lockerAllowed();
        const quoteText = allowed && split.owned > 0
          ? `${sellQuotes[key]} UU/unit (${split.owned * sellQuotes[key]} UU)`
          : !allowed
            ? 'restricted locker closed'
            : 'consigned';
        const heldText = split.consigned > 0
          ? `${split.held} (${splitLabel(split)})`
          : String(split.held);
        heldSummaryParts.push({ key, text: `${nameText} ×${heldText} — ${quoteText}` });
      }
      if (heldSummaryParts.length > 0) {
        const heldBanner = h('div', 'screen-note market-hold-summary', panel,
          `YOUR HOLD: ${heldSummaryParts.map((p) => p.text).join(' · ')}`);
        if (heldSummaryParts.length === 1 && heldSummaryParts[0].key) heldBanner.commodity = heldSummaryParts[0].key;
      }
      // Issue #449: reconcile non-market cargo (people aboard, archive data) right
      // beside YOUR HOLD with desk pointers so HOLD used/cap never silently
      // disagrees with Market rows while keeping #373 pure-market banner pins intact.
      try {
        const extraHoldParts = nonMarketHoldSummaryParts(ctx, {
          docked: true,
          systemId: currentId,
          lockerAllowed: lockerAllowed(),
          fenceUnlocked: ui.fenceUnlocked === true,
        });
        if (extraHoldParts.length > 0) {
          const holdKey = holdKeyShortLabel(ctx);
          h(
            'div',
            'screen-note market-nonmarket-hold',
            panel,
            `NON-MARKET HOLD: ${extraHoldParts.map((p) => p.text).join(' · ')} · Inspect full Hold / Manifest (${holdKey})`
          );
        }
      } catch { /* Non-market summary must never block rendering the market table. */ }
      if (currentDef?.faction === 'gilded') {
        const transferUnits = trafficLots(ctx).reduce((sum, lot) => sum + lot.units, 0);
        if (transferUnits > 0) {
          h(
            'div',
            'screen-note market-gilded-transfer-note',
            panel,
            `People aboard (${transferUnits}) are handled under People (7) — the Chain's transfer desk does not trade on the commodity floor.`
          );
        }
      }
      const table = h('div', 'market-table', panel);
      h('div', 'market-head', table, 'COMMODITY');
      h('div', 'market-head', table, 'STATUS / STOCK');
      h('div', 'market-head', table, 'BUY');
      h('div', 'market-head', table, 'SELL');
      h('div', 'market-head', table, 'HOLD');
      h('div', 'market-head market-head-actions', table, 'TRADE');
      // Issue 179: an event-driven spike snaps back once the event ends, so the
      // row says which event is holding it there. Owner decision: label the
      // spike, do not slow the reversion.
      const priceEvent = marketEventAt(currentId);
      const tagRowCommodity = (node, key) => {
        node.commodity = key;
        if (!node.capture && node.dataset) node.dataset.commodity = key;
        return node;
      };
      COMMODITY_KEYS.forEach((key, i) => {
        if (typeof key !== 'string' || !Object.hasOwn(COMMODITIES, key)) return;
        const com = COMMODITIES[key];
        if (com == null || typeof com !== 'object' || !Object.hasOwn(sellQuotes, key)) return;
        try {
          const split = cargoSplit(ctx, key, holdUnits(ctx, key));
          const sel = (i === ui.marketSel ? ' market-row-sel' : '')
            + (split.held > 0 ? ' market-row-held' : '');
          const buyUnit = tradeFillUnit(key, true);
          const sellUnit = sellQuotes[key];
          const hold = split.consigned > 0
            ? `${split.held} (${splitLabel(split)})`
            : String(split.held);
          const nameText = typeof com.name === 'string' && com.name ? com.name : key;
          const nameCell = tagRowCommodity(h('div', 'market-cell' + sel, table, nameText), key);
          nameCell.hold = split.held;
          nameCell.holdOwned = split.owned;
          const locallyOpen = !com.legal && currentDef?.tradesRestricted === true;
          const statusClass = com.legal ? '' : (locallyOpen ? ' market-open-trade' : ' market-illegal');
          const statusLabel = com.legal ? 'Legal' : (locallyOpen ? 'Open trade' : 'RESTRICTED');
          const status = tagRowCommodity(h('div', 'market-cell' + statusClass + sel, table), key);
          tagRowCommodity(h('div', '', status, statusLabel), key);
          const stock = marketSupplyAt(ctx.world, currentId, key);
          tagRowCommodity(h('div', 'market-stock', status, `${stock.available}/${stock.capacity}`), key);
          const pull = priceEvent && Object.hasOwn(priceEvent.keys, key) ? priceEvent.keys[key] : 0;
          if (pull) {
            tagRowCommodity(h('div', 'market-event', status,
              `${priceEvent.label} ${pull > 0 ? 'up' : 'down'} — temporary`), key);
          }
          tagRowCommodity(h('div', 'market-cell market-fill' + sel, table, `${buyUnit} UU`), key);
          tagRowCommodity(h('div', 'market-cell market-fill' + sel, table, `${sellUnit} UU`), key);
          const holdCell = tagRowCommodity(h('div', 'market-cell' + (split.held > 0 ? ' market-hold-active' : '') + sel, table, hold), key);
          holdCell.hold = split.held;
          holdCell.holdOwned = split.owned;
          const actions = tagRowCommodity(h('div', 'market-cell market-actions' + sel, table), key);
          if (!com.legal && !lockerAllowed()) {
            // Issue #317: boot-test pins the exact 'trade refused' span, so it
            // stays; the reason is its own visible row text, and the full gate
            // line rides the status cell and span as titles.
            const gateLine = restrictedGateLine();
            status.title = gateLine;
            const refusal = tagRowCommodity(h('span', 'market-refusal', actions, 'trade refused'), key);
            refusal.title = gateLine;
            tagRowCommodity(h('div', 'market-refusal-reason', status, `closed — ${restrictedGateShort()}`), key);
          } else {
            btn(actions, '+1', () => { tryTrade(key, 1, true); render(); }).commodity = key;
            btn(actions, '+5', () => { tryTrade(key, 5, true); render(); }).commodity = key;
            // Issue #177: a sell the consignment forbids is never offered as
            // live. tryTrade still refuses it, so a stale click cannot pass.
            for (const qty of [1, 5]) {
              const sell = btn(actions, qty === 1 ? '−1' : '−5', () => {
                tryTrade(key, qty, false);
                render();
              });
              sell.commodity = key;
              if (split.owned < qty) sell.disabled = true;
            }
          }
        } catch {
          return;
        }
      });
      const memoryToggle = btn(panel, ui.priceMemoryOpen ? 'Hide remembered sell prices' : 'Show remembered sell prices', () => {
        ui.priceMemoryOpen = !ui.priceMemoryOpen;
        render();
      });
      memoryToggle.id = 'market-memory-toggle';
      memoryToggle.setAttribute?.('aria-expanded', String(!!ui.priceMemoryOpen));
      memoryToggle.setAttribute?.('aria-controls', 'market-memory');
      if (ui.priceMemoryOpen) {
        const memory = h('div', 'market-memory', panel);
        memory.id = 'market-memory';
        h('div', 'screen-note', memory, 'BEST REMEMBERED SELL ELSEWHERE — last seen, not guaranteed now.');
        const best = bestRememberedPrices(ctx.world);
        for (const key of COMMODITY_KEYS) {
          const row = best[key];
          h('div', 'market-memory-row', memory, `${COMMODITIES[key].name}: ${row ? `${row.sell} UU · ${row.station}, ${row.age}` : 'No remembered price elsewhere'}`);
        }
      }
      h('div', 'screen-legend', panel, '↑/↓ select · Q/W buy 1/5 · A/S sell 1/5');
      h('div', 'screen-note', panel,
        'Stock replenishes in simulation time; empty to full in 20 minutes. Sales accepted even when stock is full.');
      if (priceEvent) {
        h('div', 'screen-note', panel,
          `A ${priceEvent.label} is moving the marked rows. That price is temporary — it drifts back to this dock's baseline once the event passes, so do not count on it at your next visit.`);
      }
      if (currentDef?.tradesRestricted === true) {
        h('div', 'screen-note market-open-trade-note', panel, openTradeMarketNote(currentDef?.faction));
      } else if (!lockerAllowed()) {
        h('div', 'screen-note', panel,
          `The dockmaster keeps the restricted locker closed — ${restrictedGateClause()}.`);
      }
      if (isLawfulHighFear(ctx, currentDef?.faction)) {
        h(
          'div',
          'screen-note market-fear-customs-note',
          panel,
          `High-fear customs watch (fear ≥ ${ECON.fear.lawfulClosesAt}): lawful buyers turn you away — back-channel brokers pay ${Math.round(LAWFUL_FEAR_SELL_MULT * 100)}% on sales.`,
        );
      }
      // Wave 24: the faction's market line, surfaced the way keeper-comp notes
      // are — one note line, not a new service.
      if (currentService?.buyMult || currentService?.sellMult) {
        h('div', 'screen-note', panel, currentService.line);
      }
      renderArchiveDesk(h, btn, panel, ctx, ui, currentDef.faction, render);
      renderBulk(panel);
    } catch { /* fail-closed: keep the overlay */ }
  }

  // ---- jobs ----
  function acceptJob(job, opts = null) {
    if (!ctx.flags.docked) {
      ui.notice = 'Dock first.';
      render();
      return;
    }
    pinDockedSystem();
    const handle = job;
    const list = ctx.world.jobs;
    if (Array.isArray(list) && job && typeof job.id === 'string') {
      const live = list.find((j) => j && j.id === job.id);
      if (live) job = live;
    }
    // Issue 206: the retired consignment is never acceptable again, whatever
    // state an old save left it in. `boardJobs` already keeps it off every board
    // — and `acceptJobDesk` refuses anything the board is not showing — so this
    // fails the last path closed: the handle a caller hands in directly, before
    // anything below can front cargo or stamp an agreement.
    if (retiredHaulRow(job)) {
      ui.notice = 'That posting is no longer on the board — the dock lists its provisions runs under Haul Provisions.';
      render();
      return;
    }
    if (job.kind === 'ferry') {
      // An accepted consignment is already fronted: taking it again would grant
      // a second free stack and overwrite the live agreement. Refuse first, so
      // nothing below can mutate the job.
      const reoffer = job.id === 'ferry-consignment' && job.state === 'done';
      if (job.state !== 'offered' && !reoffer) {
        ui.notice = job.state === 'accepted'
          ? 'That consignment is already aboard — land it at the far station first.'
          : 'That posting is no longer open.';
        render();
        return;
      }
      // The consignment is fronted FREE on accept — but only if it fits. This
      // refusal leaves the whole job untouched, including a completed unique
      // consignment's previous agreement.
      if (cargoUsed(ctx) + FERRY_UNITS > ctx.cargoCapacity) {
        ui.notice = `No room for the consignment — free ${FERRY_UNITS} units of hold first.`;
        render();
        return;
      }
      // Every precondition passed: the repeatable unique consignment is reset
      // to a fresh offer before its new agreement is stamped below.
      if (job.id === 'ferry-consignment' && job.state === 'done') {
        job.state = 'offered';
        job.originSystem = null;
        job.destSystem = null;
        delete job.payQuoted;
        reofferFerryHandles();
      }
      // Issue 176: honour a posted two-gate consignment; anything unreadable
      // or out of range falls back to the wave-26 primary-gate destination.
      const postedFerryDest = job.destSystem;
      job.originSystem = ctx.world.currentSystem;
      job.destSystem = postingHopsOk(job.originSystem, postedFerryDest)
        ? postedFerryDest
        : otherSystemId(ctx, job.originSystem);
      // Wave 26: the quote becomes the agreement — stamped with the
      // destination dock's rates, JSON-plain on the job entry.
      const ferryBase = ferryRunBase(ctx, job, job.originSystem);
      job.reward = ferryBase;
      job.payQuoted = clampJobPay(jobPayFor(ctx, job.destSystem, ferryBase));
      // Issue #176 / #474: multi-hop consignments carry a distance-scaled window;
      // a one-gate consignment keeps its pre-176 timeless shape.
      const ferryRunHops = postingHops(job.originSystem, job.destSystem);
      if (ferryRunHops >= LONG_RUN_MIN_HOPS) {
        job.deadline = ctx.world.time + MINING_DEADLINE * hopSpanMult(ferryRunHops);
      } else {
        delete job.deadline;
      }
      addCargo(ctx, 'provisions', FERRY_UNITS);
    } else if (job.kind === 'recovery') {
      const entry = recoveryWreck(ctx, job);
      if (!list.includes(job) || job.state !== 'offered' || job.originSystem !== currentId || !entry) {
        ui.notice = RECOVERY_COLD; render(); return;
      }
      if (cargoUsed(ctx) + 2 > ctx.cargoCapacity) {
        ui.notice = 'Cannot accept recovery: free 2 hold units first.'; render(); return;
      }
      job.deadline = Math.min(ctx.world.time + 300, entry.expiresAt);
      // Issue #375: the hazard-derived quote IS the agreement — stamped like
      // the ferry/mining/explore quotes. Persisted reward stays RECOVERY_REWARD.
      job.payQuoted = clampJobPay(jobPayFor(ctx, job.originSystem, recoveryPayBase(ctx, job.originSystem)));
      job.collected = false;
    } else if (job.kind === 'mining') {
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) job.originSystem = ctx.world.currentSystem;
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      const need = Number.isFinite(job.need) && job.need >= 1 ? job.need : FERRY_UNITS;
      job.payQuoted = clampJobPay(jobPayFor(ctx, job.originSystem, miningPayBase(ctx, job.commodity, need)));
      job.deadline = ctx.world.time + MINING_DEADLINE;
    } else if (job.kind === 'trade') {
      if (job.state !== 'offered') {
        render();
        return;
      }
      if (ctx.world.currentSystem !== job.originSystem) {
        ui.notice = 'Take that contract at the posting dock.';
        render();
        return;
      }
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      // Issue 176: the POSTED destination becomes the agreement whenever it is
      // within JOB_MAX_HOPS of the origin on the charted authored ring. An
      // unreadable or out-of-range dest falls back to the primary gate, so a
      // stuffed save can only ever shorten the run, never retarget it.
      const dest = postingHopsOk(job.originSystem, job.destSystem)
        ? job.destSystem
        : otherSystemId(ctx, job.originSystem);
      if (!dest || dest === job.originSystem || !Object.hasOwn(SYSTEMS, dest)) {
        ui.notice = 'That posting has no far dock.';
        render();
        return;
      }
      if (!isTradeCommodity(job.commodity) || job.need !== HAUL_UNITS) {
        ui.notice = 'That posting is not valid.';
        render();
        return;
      }
      job.destSystem = dest;
      job.payQuoted = peekJobReward(job);
      job.deadline = ctx.world.time + MINING_DEADLINE * hopSpanMult(jobHops(job));
    } else if (job.kind === 'hunt') {
      if (job.state !== 'offered') {
        render();
        return;
      }
      if (ctx.world.currentSystem !== job.originSystem) {
        ui.notice = 'Take that contract at the posting dock.';
        render();
        return;
      }
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      const rec = resolveHuntRecord(ctx, job);
      const bank = huntBank(ctx, job.originSystem);
      const bound = huntBoundRecordIds(Array.isArray(list) ? list : [], job.originSystem, job, bank);
      if (!rec || !isEligibleHuntQuarry(rec, job.originSystem, bound, ctx)) {
        ui.notice = 'That quarry is no longer on the board.';
        render();
        return;
      }
      if (!(rec.bounty > 0) || !Number.isFinite(rec.bounty)) {
        ui.notice = 'That posting has no posted bounty.';
        render();
        return;
      }
      const pay = clampJobPay(jobPayFor(ctx, job.originSystem, Math.round(rec.bounty)));
      if (!Number.isFinite(pay) || pay <= 0) {
        ui.notice = 'That posting has no posted bounty.';
        render();
        return;
      }
      job.payQuoted = pay;
      // Issue #359: accept re-stamps the hunt's own window (HUNT_DEADLINE),
      // so the full patrol cycle always starts from acceptance.
      job.deadline = ctx.world.time + HUNT_DEADLINE;
      const name = huntDisplayName(rec.name);
      if (name) job.target = name;
    } else if (job.kind === 'passenger') {
      if (job.state !== 'offered') {
        ui.notice = 'That posting is not open.' + (job.state === 'accepted' ? ' Party already aboard.' : '');
        render();
        return;
      }
      if (ctx.world.currentSystem !== job.originSystem) {
        ui.notice = 'Take that contract at the posting dock.';
        render();
        return;
      }
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      // Issue 176: same posted-destination rule as trade above.
      const dest = postingHopsOk(job.originSystem, job.destSystem)
        ? job.destSystem
        : otherSystemId(ctx, job.originSystem);
      if (!dest || dest === job.originSystem || !Object.hasOwn(SYSTEMS, dest)) {
        ui.notice = 'That posting has no far dock.';
        render();
        return;
      }
      if (job.need !== 1) {
        ui.notice = 'That posting is not valid.';
        render();
        return;
      }
      job.destSystem = dest;
      // Issue #472: the accepted agreement is the exact origin fare quote
      // peekJobReward / the Jobs card / API offer displayed; one source of truth.
      job.payQuoted = peekJobReward(job);
      job.deadline = ctx.world.time + MINING_DEADLINE * hopSpanMult(jobHops(job));
    } else if (job.kind === 'explore') {
      if (job.state !== 'offered') {
        render();
        return;
      }
      if (ctx.world.currentSystem !== job.originSystem) {
        ui.notice = 'Take that contract at the posting dock.';
        render();
        return;
      }
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      const slot = jobSlotOf(job);
      if (slot == null || !resolveExploreSite(ctx, job.originSystem, slot)) {
        ui.notice = 'That posting has no survey site.';
        render();
        return;
      }
      if (job.need !== 1) {
        ui.notice = 'That posting is not valid.';
        render();
        return;
      }
      // Issue #326 / #475: the accepted agreement is the same band-scaled
      // origin quote the card and API offer displayed; one source of truth,
      // stamped as payQuoted. Cross-system fallbacks widen the deadline per hop.
      job.payQuoted = peekJobReward(job);
      job.deadline = ctx.world.time + exploreDeadlineSpan(ctx, job.originSystem, slot);
    } else if (job.kind === 'espionage') {
      if (job.state !== 'offered') {
        render();
        return;
      }
      if (ctx.world.currentSystem !== job.originSystem) {
        ui.notice = 'Take that contract at the posting dock.';
        render();
        return;
      }
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      // Issue #236: the EXACT subtype is dispatched before any legacy slot or
      // destination check, so introductory acceptance is untouched below.
      if (isShadowJob(job)) {
        const shadowDest = resolveShadowDest(ctx, job.originSystem);
        if (!shadowDest || shadowDest !== job.destSystem) {
          ui.notice = 'That posting has no far dock.';
          render();
          return;
        }
        if (job.need !== 1 || typeof job.recordId !== 'string'
          || job.recordId !== shadowRecordId(job.id)
          || typeof job.target !== 'string' || !job.target) {
          ui.notice = 'That posting is not valid.';
          render();
          return;
        }
        // The quote the card DISPLAYED is the agreement; nothing is requoted.
        const shadowPay = clampJobPay(job.reward);
        if (!Number.isFinite(shadowPay) || shadowPay <= 0) {
          ui.notice = 'That posting has no posted pay.';
          render();
          return;
        }
        const postedShadow = sanitizeShadowState(job.shadow, job);
        // Issue #240: a posted conflict must satisfy the COMPLETE contract —
        // the exact scenario pairing, identity and bounds — before it can be
        // accepted. A malformed one refuses rather than binding the pilot to
        // exclusivity terms the game cannot honour.
        if (!postedShadow || !shadowConflictJobValid(job)) {
          ui.notice = 'That posting has invalid dossier terms.';
          render();
          return;
        }
        // The same offered conflict token and amount carry across acceptance:
        // nothing is regenerated, requoted or retrofitted onto an older row.
        // Build and validate the accepted shape BEFORE writing any of it, so a
        // refusal cannot leave a half-accepted posting on the board.
        const accepting = {
          ...job,
          state: 'accepted',
          payQuoted: shadowPay,
          deadline: ctx.world.time + COURIER_SHADOW.deadlineSeconds,
          progress: 0,
        };
        const acceptedShadow = sanitizeShadowState(postedShadow, accepting);
        if (!acceptedShadow || !shadowConflictJobValid({ ...accepting, shadow: acceptedShadow })) {
          ui.notice = 'That posting has invalid dossier terms.';
          render();
          return;
        }
        job.payQuoted = accepting.payQuoted;
        job.deadline = accepting.deadline;
        job.progress = 0;
        job.shadow = acceptedShadow;
        // Create now when the destination bank already exists; otherwise the
        // false marker is permission for ONE attempt at that bank's first load.
        if (shadowBankReady(ctx, shadowDest)) {
          const rec = createShadowCourier(ctx, job, shadowDest);
          if (!rec) {
            ui.notice = SHADOW_COPY.lost + '.';
            replaceShadowJob(ctx, job);
            render();
            return;
          }
          job.shadow.courierCreated = true;
        }
      } else {
      const slot = jobSlotOf(job);
      const dest = slot == null ? null : resolveEspionageDest(ctx, job.originSystem, slot);
      if (!dest) {
        ui.notice = 'That posting has no far dock.';
        render();
        return;
      }
      if (job.need !== 1) {
        ui.notice = 'That posting is not valid.';
        render();
        return;
      }
      const pay = clampJobPay(jobPayFor(ctx, job.originSystem, explorePayBase()));
      if (!Number.isFinite(pay) || pay <= 0) {
        ui.notice = 'That posting has no posted pay.';
        render();
        return;
      }
      job.destSystem = dest;
      job.payQuoted = pay;
      job.deadline = ctx.world.time + MINING_DEADLINE;
      job.progress = 0;
      }
    } else if (job.kind === 'war') {
      if (job.state !== 'offered') {
        render();
        return;
      }
      if (ctx.world.currentSystem !== job.originSystem) {
        ui.notice = 'Take that contract at the posting dock.';
        render();
        return;
      }
      if (!Object.hasOwn(SYSTEMS, job.originSystem)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      const dest = warJobDest(job);
      if (!dest) {
        ui.notice = 'That posting has no far dock.';
        render();
        return;
      }
      if (destJumpRefused(dest, ctx.world?.reputation)) {
        const destName = formatStationSystem(dest, 'the far dock');
        ui.notice = `Gate passage to ${destName} is refused (standing below ${JUMP_REFUSE_STANDING}). Post brokered restitution under Standing (9) first.`;
        render();
        return;
      }
      const rec = resolveWarRecord(ctx, job);
      if (!rec || !isEligibleWarQuarry(rec, job.originSystem, dest, null)) {
        ui.notice = 'That quarry is no longer on the board.';
        render();
        return;
      }
      if (job.need !== 1) {
        ui.notice = 'That posting is not valid.';
        render();
        return;
      }
      if (isWarRecordAlreadyAccepted(list, job.recordId, job)) {
        ui.notice = 'Another war contract already binds that quarry.';
        render();
        return;
      }
      const pay = clampJobPay(jobPayFor(ctx, job.originSystem, warPayBase(ctx, job.originSystem, rec)));
      if (!Number.isFinite(pay) || pay <= 0) {
        ui.notice = 'That posting has no posted pay.';
        render();
        return;
      }
      job.destSystem = dest;
      job.payQuoted = pay;
      job.deadline = ctx.world.time + MINING_DEADLINE;
      job.progress = 0;
      const name = warDisplayName(rec.name);
      if (name) job.target = name;
    } else if (job.kind === 'chain') {
      if (job.state !== 'offered') {
        render();
        return;
      }
      const parsed = parseChainId(job.id);
      if (!parsed) {
        ui.notice = 'That posting is not valid.';
        render();
        return;
      }
      if (ctx.world.currentSystem !== job.originSystem) {
        ui.notice = 'Take that contract at the posting dock.';
        render();
        return;
      }
      const origin = Object.hasOwn(CHAIN_ORIGIN, parsed.employerKey)
        ? CHAIN_ORIGIN[parsed.employerKey]
        : null;
      if (!origin || job.originSystem !== origin || !Object.hasOwn(SYSTEMS, origin)) {
        ui.notice = 'That posting has no home dock.';
        render();
        return;
      }
      if (parsed.step === 1) {
        const employerFac = chainEmployerFaction(origin);
        if (!chainStandingGate(ctx.world?.reputation, employerFac)) {
          ui.notice = 'That posting is not open to you.';
          render();
          return;
        }
      }
      if (parsed.step === 2) {
        const dest = chainDestSystem(parsed.employerKey, 2);
        if (!dest || dest === origin) {
          ui.notice = 'That posting has no far dock.';
          render();
          return;
        }
        job.destSystem = dest;
      }
      if (job.need !== 1) {
        ui.notice = 'That posting is not valid.';
        render();
        return;
      }
      const pay = clampJobPay(jobPayFor(ctx, origin, PATROL_REWARD));
      if (!Number.isFinite(pay) || pay <= 0) {
        ui.notice = 'That posting has no posted pay.';
        render();
        return;
      }
      job.payQuoted = pay;
      job.progress = 0;
      const copy = chainCardCopy(parsed.employerKey, parsed.step);
      job.title = copy.title;
      job.detail = copy.detail;
    } else if (job.kind === 'patrol') {
      // Issue #393: a completed patrol contract re-offers with a fresh tally.
      if (job.id === 'patrol-lane' && job.state === 'done') {
        reofferPatrolHandles(list);
      }
      if (job.state !== 'offered') {
        ui.notice = job.state === 'accepted'
          ? 'That patrol is already underway — finish the lane first.'
          : 'That posting is no longer open.';
        render();
        return;
      }
      job.progress = 0;
    }
    const haulQuote = job.kind === 'haul' ? peekJobReward(job) : undefined;
    job.state = 'accepted';
    // Issue #394: accepting a pirate bounty withdraws any offered hunt on the
    // same pirate record (refilling the hunt slot with an unbound quarry), and
    // accepting a hunt withdraws any offered pirate bounty on that pirate.
    if (Array.isArray(list)) {
      if (job.kind === 'bounty' && typeof job.id === 'string' && job.id.startsWith('bounty-pirate-')) {
        for (let k = list.length - 1; k >= 0; k--) {
          const hj = list[k];
          if (!hj || hj.kind !== 'hunt' || hj.state !== 'offered') continue;
          const hrec = resolveHuntRecord(ctx, hj);
          if ((hrec && hrec.name === job.target) || hj.target === job.target) {
            hj.state = 'failed';
            replaceHuntJob(ctx, hj);
          }
        }
      } else if (job.kind === 'hunt') {
        const hrec = resolveHuntRecord(ctx, job);
        const tName = (hrec && hrec.name) || job.target;
        for (let k = list.length - 1; k >= 0; k--) {
          const bj = list[k];
          if (!bj || bj.kind !== 'bounty' || bj.state !== 'offered') continue;
          if (typeof bj.id !== 'string' || !bj.id.startsWith('bounty-pirate-')) continue;
          if (bj.target === tName) list.splice(k, 1);
        }
      } else if (job.kind === 'war' && typeof job.recordId === 'string' && job.recordId) {
        // Issue #506: accepting a war contract withdraws any other hub's
        // offered war card on the exact same patrol record and refills that
        // slot with an unbound quarry if one exists (mirroring #394).
        for (let k = list.length - 1; k >= 0; k--) {
          const wj = list[k];
          if (!wj || wj === job || wj.kind !== 'war' || wj.state !== 'offered') continue;
          if (wj.recordId === job.recordId) {
            wj.state = 'failed';
            replaceWarJob(ctx, wj);
          }
        }
      }
    }
    if (job.kind === 'recovery') tickRecovery(ctx);
    if (job.kind === 'haul') {
      // Cross-system contract: stamp where (and at what price) it was taken.
      job.originSystem = ctx.world.currentSystem;
      job.originPrice = priceOf(ctx, 'provisions');
      // Wave 26: the quote becomes the agreement — stamped with the
      // destination dock's rates, JSON-plain on the job entry.
      job.payQuoted = haulQuote;
    }
    trackJob(job);
    trackJob(handle);
    const stamped = {
      state: job.state,
      originSystem: job.originSystem,
      destSystem: job.destSystem,
      originPrice: job.originPrice,
    };
    if ('progress' in job) stamped.progress = job.progress;
    if ('payQuoted' in job) stamped.payQuoted = job.payQuoted;
    patchJob(job.id, stamped);
    ui.notice = `Accepted: ${job.title}`;
    if (job.kind === 'haul' || job.kind === 'trade' || job.kind === 'war') ui.notice += ` — pays ${job.payQuoted} UU.`;
    if (job.kind === 'passenger') {
      ui.notice = `${passengerPayLine(ctx, job, peekJobReward(job))}. ${passengerTermsFor(jobHops(job))}`;
    }
    if (!opts || opts.interactive !== false) {
      const obj = resolveJobObjective(ctx, job);
      if (obj && obj.canPlot) {
        const nav = ctx.world.nav;
        const activePlotted = !!(nav && typeof nav === 'object' && nav.status === 'plotted'
          && typeof nav.dest === 'string' && nav.dest && nav.dest !== ctx.world.currentSystem);
        const chartKey = shortLabel(codeOf(ctx, 'chart') || 'KeyM') || 'M';
        if (!activePlotted) {
          plotRoute(ctx, obj.targetSystemId);
          if (ctx.world.nav?.status === 'plotted' && ctx.world.nav.dest === obj.targetSystemId) {
            ui.notice += ` Route plotted to ${obj.destinationLabel} (${hopsLabel(ctx.world.nav.remaining)}) — launch and follow the cyan gate marker, or open Galaxy Chart (${chartKey}) → Autopilot.`;
          }
        } else if (nav.dest === obj.targetSystemId) {
          ui.notice += ` Route active to ${obj.destinationLabel} (${hopsLabel(nav.remaining)}) — launch and follow the cyan gate marker, or open Galaxy Chart (${chartKey}) → Autopilot.`;
        } else {
          ui.notice += ` Click Plot route on the card to switch navigation to ${obj.destinationLabel}, or open Galaxy Chart (${chartKey}).`;
        }
      }
    }
    requestAutosave(ctx);
    render();
    return true;
  }

  /**
   * Issue #179: what an offered haul actually costs the player at THIS dock,
   * and whether his purse covers it. Units he already owns cut the buy-in; a
   * stock or hold-room limit is named too, because either one stops the run
   * just as hard as an empty purse. Read-only; never throws into the board.
   */
  // Issue 179 wrote this for the OFFERED `haul-provisions` card: the haul is not
  // fronted, so the player was told the buy-in and whether he could cover it
  // before accepting. Issue 206 retired that posting, and an accepted agreement
  // is past its buy-in, so nothing on a board reaches this today. It is kept
  // intact — not deleted — because it is the working copy for that guidance and
  // the retirement is meant to be a removal, not a rewrite. Carrying the line
  // over to the generated trade rows, which are not fronted either, is separate
  // product work.
  function haulBuyInFor(job) {
    try {
      const need = Number.isInteger(job?.need) && job.need >= 1 ? job.need : HAUL_UNITS;
      const owned = cargoSplit(ctx, 'provisions', holdUnits(ctx, 'provisions')).owned;
      const short = Math.max(0, need - owned);
      if (short === 0) return `Buy-in: none — ${owned} Provisions already yours in the hold.`;
      const unit = tradeFillUnit('provisions', true);
      const cost = unit * short;
      const cash = ctx.world.credits;
      if (!Number.isSafeInteger(unit) || unit < 0 || !Number.isSafeInteger(cost)
        || !Number.isFinite(cash)) return '';
      let line = `Buy-in here: ${short} Provisions at ${unit} UU = ${cost} UU. You hold ${Math.floor(cash)} UU`;
      line += cash >= cost ? ' — covered.' : ` — ${cost - Math.floor(cash)} UU short.`;
      const stock = marketSupplyAt(ctx.world, currentId, 'provisions').available;
      if (stock < short) line += ` This dock has ${stock} in stock.`;
      const room = Math.max(0, Math.floor(ctx.cargoCapacity - cargoUsed(ctx)));
      if (room < short) line += ` Hold room is ${room} units.`;
      return line;
    } catch {
      return '';
    }
  }

  function currentJobsTabId() {
    return ui.jobsTab === JOBS_TAB_HISTORY ? JOBS_TAB_HISTORY : JOBS_TAB_BOARD;
  }

  function switchJobsTab(tabId, opts = {}) {
    if (!ctx.flags.docked) return;
    const next = tabId === JOBS_TAB_HISTORY ? JOBS_TAB_HISTORY : JOBS_TAB_BOARD;
    if (currentJobsTabId() === next && ui.level === 2 && ui.service === 'jobs') return;
    ui.jobsTab = next;
    ui.notice = '';
    renderedJobsKey = '';
    resetJobsHold();
    render();
    if (opts.focusTab && renderedPanel && typeof renderedPanel.querySelector === 'function') {
      renderedPanel.querySelector(`[data-jobs-tab="${next}"]`)?.focus({ preventScroll: true });
    }
  }

  function renderJobsTabs(panel, activeTab, boardCount, historyCount) {
    const bar = h('div', 'screen-btnrow jobs-tabs', panel);
    if (typeof bar?.setAttribute === 'function') {
      bar.setAttribute('role', 'tablist');
      bar.setAttribute('aria-label', 'Jobs Board views');
    }
    const tabs = [
      { id: JOBS_TAB_BOARD, label: `Postings (${boardCount})` },
      { id: JOBS_TAB_HISTORY, label: `Completed (${historyCount})` },
    ];
    tabs.forEach((t, idx) => {
      const isActive = activeTab === t.id;
      const b = btn(
        bar,
        t.label,
        () => switchJobsTab(t.id),
        isActive ? 'screen-btn screen-btn-warm jobs-tab is-active' : 'screen-btn jobs-tab',
      );
      if (typeof b?.setAttribute === 'function') {
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', isActive ? 'true' : 'false');
        b.setAttribute('data-jobs-tab', t.id);
      }
      if (typeof b?.addEventListener === 'function') {
        b.addEventListener('keydown', (ev) => {
          if (ev.code === 'ArrowRight' || ev.key === 'ArrowRight') {
            ev.preventDefault();
            switchJobsTab(tabs[(idx + 1) % tabs.length].id, { focusTab: true });
          } else if (ev.code === 'ArrowLeft' || ev.key === 'ArrowLeft') {
            ev.preventDefault();
            switchJobsTab(tabs[(idx + tabs.length - 1) % tabs.length].id, { focusTab: true });
          }
        });
      }
    });
    return bar;
  }

  function renderJobsHistory(panel, historyList) {
    if (historyList.length === 0) {
      h('div', 'screen-note jobs-history-empty', panel,
        'No completed contracts yet. Finished jobs from any dock will be logged here.');
      return;
    }
    let totalPay = 0;
    for (let i = 0; i < historyList.length; i++) {
      if (Number.isFinite(historyList[i]?.pay) && historyList[i].pay > 0) totalPay += historyList[i].pay;
    }
    const capNote = historyList.length >= JOB_HISTORY_MAX ? ` · Showing latest ${JOB_HISTORY_MAX}` : '';
    h('div', 'screen-note jobs-history-summary', panel,
      `Completed contracts: ${historyList.length} · Total paid: ${totalPay} UU${capNote}`);
    for (let i = 0; i < historyList.length; i++) {
      const entry = historyList[i];
      const card = h('div', 'job-card job-history-card', panel);
      if (typeof card.setAttribute === 'function') {
        if (typeof entry.kind === 'string' && entry.kind) card.setAttribute('data-kind', entry.kind);
        if (typeof entry.id === 'string' && entry.id) card.setAttribute('data-job-id', entry.id);
      }
      h('div', 'job-title', card, entry.title);
      const kindLabel = JOB_KIND_LABELS[entry.kind] || String(entry.kind || 'CONTRACT').toUpperCase();
      const originLabel = entry.originSystem && Object.hasOwn(SYSTEMS, entry.originSystem)
        ? formatStationSystem(entry.originSystem, SYSTEMS[entry.originSystem].station?.name ?? entry.originSystem)
        : '';
      const destLabel = entry.destSystem && entry.destSystem !== entry.originSystem && Object.hasOwn(SYSTEMS, entry.destSystem)
        ? formatStationSystem(entry.destSystem, SYSTEMS[entry.destSystem].station?.name ?? entry.destSystem)
        : '';
      const routeLabel = originLabel && destLabel
        ? `${originLabel} → ${destLabel}`
        : (originLabel || destLabel);
      h('div', 'job-history-meta', card, routeLabel ? `${kindLabel} · ${routeLabel}` : kindLabel);
      if (entry.summary) h('div', 'job-detail', card, entry.summary);
      h('div', 'job-reward', card, entry.pay > 0 ? `Paid: ${entry.pay} UU` : 'Standing awarded');
      const outcomeLabel = entry.outcome === 'betrayed'
        ? 'SOLD TO RIVAL'
        : (entry.outcome === 'delivered' ? 'DELIVERED' : 'COMPLETED');
      const outcomeCls = entry.outcome === 'betrayed' ? 'job-state job-accepted' : 'job-state job-done';
      h('div', outcomeCls, card, outcomeLabel);
    }
  }

  function renderJobs(panel) {
    syncRecoveryJob(ctx, currentId);
    syncPirateBounties(ctx, currentId);
    syncMiningJobs(ctx, currentId);
    syncTradeJobs(ctx, currentId);
    syncHuntJobs(ctx, currentId);
    syncPassengerJobs(ctx, currentId);
    syncExploreJobs(ctx, currentId);
    syncEspionageJobs(ctx, currentId);
    syncWarJobs(ctx, currentId);
    syncChainJobs(ctx, currentId);
    // Issue 176: one — and only one — two-gate run across trade/passenger/ferry.
    syncLongRunPostings(ctx, currentId);
    const liveFerry = (ctx.world.jobs ?? []).find((j) => j && j.id === 'ferry-consignment');
    if (liveFerry && liveFerry.state === 'offered') reofferFerryHandles(liveFerry);

    const activeTab = currentJobsTabId();
    const visibleJobs = boardJobs(ctx, currentId);
    const historyList = completedJobsForDisplay(ctx);

    h('div', 'screen-sub', panel, activeTab === JOBS_TAB_HISTORY
      ? 'JOBS BOARD — Completed contracts'
      : `JOBS BOARD — ${currentDef.station.name} postings`);
    renderJobsTabs(panel, activeTab, visibleJobs.length, historyList.length);

    if (activeTab === JOBS_TAB_HISTORY) {
      renderJobsHistory(panel, historyList);
      return;
    }

    const salvage = ctx.world.jobs.some(j => j.kind === 'recovery' && j.originSystem === currentId
      && (j.state === 'offered' || j.state === 'accepted'));
    // Collapse static salvage & rep policy copy into an expandable disclosure
    // so live contract postings sit above the fold while preserving every
    // .screen-note node in both DOM and peekView().rows.
    const policy = h('details', 'jobs-policy', panel);
    h('summary', 'jobs-policy-summary', policy, salvage
      ? 'Board & salvage rules · Recovery work posted below'
      : 'Board & salvage rules');
    h('div', 'screen-note', policy, salvage
      ? 'SALVAGE — Recovery work below: accept, follow the Recovery pod flight marker, scoop with 2 free hold units, return to the issuing dock.'
      : 'SALVAGE — No confirmed local recovery is posted. Recent real wrecks qualify; the board updates when one exists.');
    h('div', 'screen-note', policy, 'Search pods and traffic on a station-to-gate trip; check Jobs at the next dock. This is a search route, not a wreck report. If none appears, take other work.');
    h('div', 'screen-note', policy, 'Scoop slowly with room for the whole pod. Sell cargo at Market; eligible People desks take survivors. No salvage income or wait time is guaranteed.');
    // Wave 24: the faction's jobs line (same note-line precedent as the market).
    if (currentService?.jobPayMult) h('div', 'screen-note', policy, currentService.line);
    h('div', 'screen-note', policy,
      `Mining, hunt, passenger, spy, and war credit the dock flag (+${MINING_REP}); explore surveys credit +${EXPLORE_REP}; recovery contracts credit +${RECOVERY_REP}. Patrol credits ${factionDisplayName('freehold') || 'Freehold'} (+${PATROL_REP}).`);
    // Issue #327: a dock whose landmarks are all witnessed has no survey work
    // left; name the reason and point the explorer at the next gate.
    if (exploreBoardExhausted(ctx, currentId)) {
      h('div', 'screen-note', panel, 'EXPLORE — every survey site for this dock is already witnessed. Take a gate; fresh survey work waits at another dock.');
    }
    // Issue #272: an empty hunt board tells the player the work is cyclical —
    // new reavers drift in over time, so the board refills where they fly.
    if (!huntBoardHasWork(ctx, currentId)) {
      h('div', 'screen-note', panel, HUNT_BOARD_EMPTY_LINE);
    }
    // Issue #504: when one or more war-border neighbors currently refuse
    // inbound jumps (standing < -25), explain why those postings are withheld
    // and point directly to brokered restitution on Standing (9).
    const lockedWarDests = warLockedDests(currentId, ctx.world?.reputation);
    if (lockedWarDests.length > 0) {
      const facNames = [];
      for (let k = 0; k < lockedWarDests.length; k++) {
        const sid = lockedWarDests[k];
        const fName = factionDisplayName(SYSTEMS[sid]?.faction) || formatStationSystem(sid, sid);
        if (fName && !facNames.includes(fName)) facNames.push(fName);
      }
      const lockedLabel = facNames.join(', ');
      const activeWarDest = warDestId(currentId, ctx.world?.reputation);
      const warNote = activeWarDest
        ? `WAR — postings against ${lockedLabel} are withheld while gate passage is refused (standing below ${JUMP_REFUSE_STANDING}); board targets ${formatStationSystem(activeWarDest, 'the alternate border')} instead. Post brokered restitution under Standing (9) to restore access.`
        : `WAR — postings against ${lockedLabel} are withheld while gate passage is refused (standing below ${JUMP_REFUSE_STANDING}). Post brokered restitution under Standing (9) to restore access.`;
      h('div', 'screen-note', panel, warNote);
    }
    // Issue #240: the competing buyer is drawn FIRST. It is the one
    // consequential, irreversible choice on this board, and the station view
    // caps its published rows — a section appended after every ordinary card
    // could fall outside that cap and stop being observable at all.
    renderDossierBuyer(panel);
    if (visibleJobs.length === 0) {
      h('div', 'screen-note', panel, 'No open postings at this dock right now.');
    }
    visibleJobs.forEach((job, i) => {
      trackJob(job);
      const card = h('div', 'job-card', panel);
      if (typeof card.setAttribute === 'function' && typeof job.kind === 'string' && job.kind) {
        card.setAttribute('data-kind', job.kind);
      }
      const dossier = isShadowJob(job) ? peekShadow(job) : null;
      let title = job.title;
      let detail = job.detail;
      if (job.kind === 'mining') {
        const oreName = miningOreName(job);
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const stationName = miningStationName(originId) ?? 'the dock';
        const need = Number.isFinite(job.need) && job.need >= 1 ? job.need : FERRY_UNITS;
        title = `Mine ${oreName}`;
        detail = `Cut reachable ${oreName} in this system's field and deliver ${need} units at ${stationName}.`;
      } else if (job.kind === 'trade') {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        // Issue 176: the card redraws its own copy every frame, so it must
        // read the POSTED destination. Rebuilding from otherSystemId here
        // named the adjacent dock on a two-gate card whose reward line and
        // accept path both used the far one.
        const destId = postingHopsOk(originId, job.destSystem) ? job.destSystem : otherSystemId(ctx, originId);
        const destName = tradeStationName(destId) ?? 'the far station';
        const name = tradeCommodityName(job.commodity);
        title = `Haul ${name}`;
        detail = tradeRunDetail(HAUL_UNITS, name, destName, postingHops(originId, destId));
      } else if (job.kind === 'hunt') {
        const name = huntCardName(ctx, job);
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const stationName = miningStationName(originId) ?? 'the dock';
        title = `Hunt ${name}`;
        // Issue #271 / #489: the live card and observe().jobs share the same
        // read-only desk evaluators so both quote identical lane truth and tier.
        const haunt = huntLastSeenPhrase(ctx, job);
        const heat = huntHeatOf(ctx, job);
        const base = huntTierBase(name, stationName, heat ? heat.tier : 'standard');
        // Issue #265/#285: the board states the cost of mercy up front — the
        // contracted kill is lawful work, not an atrocity. Shared constant
        // with makeHuntJob, so the card and the persisted copy stay identical.
        detail = (haunt ? `${base} Last seen: ${haunt}.` : base) + ` ${HUNT_LAWFUL_LINE}`;
      } else if (job.kind === 'passenger') {
        title = 'Escort passengers';
        detail = passengerTermsFor(passengerCardHops(ctx, job, currentId));
      } else if (job.kind === 'explore') {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const slot = jobSlotOf(job);
        const site = slot == null ? null : resolveExploreSite(ctx, originId, slot);
        const lmName = exploreSiteName(site);
        const sysName = exploreSystemName(site ? site.siteSystem : originId);
        title = `Survey ${lmName}`;
        detail = `Fly to ${lmName} in ${sysName}. Redock here to file.`;
      } else if (job.kind === 'espionage' && isShadowJob(job)) {
        // Issue #236: the shadow posting keeps its own frozen briefing; the
        // accepted card adds the live shared instruction, never a second rule.
        title = job.title;
        detail = job.detail;
        if (job.state === 'accepted' && dossier?.instruction) {
          const instruction = dossier.instruction.replace(dossier.deep?.terms || '', '').trim();
          if (instruction) detail = `${detail} ${instruction}`;
        }
      } else if (job.kind === 'espionage') {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const slot = jobSlotOf(job);
        const destName = spyCardDestName(ctx, job, originId, slot);
        const homeName = spyStationName(originId, 'the home dock');
        const employerName = spyEmployerName(originId);
        const employerLine = employerName ? ` for ${employerName}` : '';
        title = `Spy at ${destName}`;
        detail = `Gather at ${destName}. File at ${homeName}${employerLine}.`;
      } else if (job.kind === 'war') {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const destId = warJobDest(job) ?? warDestId(originId);
        const name = warCardName(ctx, job);
        const destName = destId ? formatStationSystem(destId, 'the far dock') : 'the far dock';
        const employerName = factionDisplayName(Object.hasOwn(SYSTEMS, originId) ? SYSTEMS[originId].faction : '');
        const targetName = destId ? factionDisplayName(SYSTEMS[destId].faction) : '';
        const employerLine = employerName ? ` ${employerName} pays on a witnessed kill.` : ' The posting dock pays on a witnessed kill.';
        const flagLine = targetName ? ` for ${targetName}` : '';
        title = `Strike ${name}`;
        detail = `${name} patrols ${destName}${flagLine}.${employerLine}`;
      } else if (job.kind === 'chain') {
        const parsed = parseChainId(job.id);
        if (parsed) {
          const copy = chainCardCopy(parsed.employerKey, parsed.step);
          title = copy.title;
          detail = copy.detail;
        }
      } else if (job.kind === 'bounty' && job.id.startsWith('bounty-pirate-')
        && job.state === 'offered') {
        // Issue #301: the offered bounty card says where the quarry works —
        // the same derived lane read the accepted row quotes (#292) — so a
        // player can answer "where do I find this hull" before accepting.
        const phrase = bountyLastSeenPhrase(ctx, job);
        if (phrase) detail = `${detail} Last seen: ${phrase}.`;
      }
      h('div', 'job-title', card, `${i + 1}. ${title}`);
      h('div', 'job-detail', card, detail);
      // Issue #301: the patrol row names the lane the same way the pirate
      // bounties above it do — the offered card's own derived read — so one
      // board read answers "where are the pirates" before undocking.
      if (job.kind === 'patrol' && job.state === 'offered') {
        const lane = pirateLanePhrase(ctx, currentId);
        if (lane) h('div', 'job-state', card, `Lane read: ${lane}.`);
      }
      let rewardLine;
      let huntTierNote = null; // issue #272: hardened-quarry warning row
      let chainSkuHint = '';
      let haulBuyInLine = '';
      if (job.kind === 'haul') {
        const originId = job.state === 'accepted' ? (job.originSystem ?? currentId) : currentId;
        const destId = otherSystemId(ctx, originId);
        const destName = formatStationSystem(destId, ctx.systems?.[destId]?.station?.name ?? 'the far station');
        const est = peekJobReward(job, false, h === hDom);
        rewardLine = `Haul ${HAUL_UNITS} Provisions to ${destName} — pays ${est} UU (140% of buy cost)`;
        // Issue #179: the haul is not fronted — the player buys the cargo. Say
        // the buy-in and whether he can cover it BEFORE he accepts, instead of
        // leaving him to do the arithmetic at the market row.
        if (job.state !== 'accepted') haulBuyInLine = haulBuyInFor(job);
      } else if (job.kind === 'ferry') {
        // Issue 176: an offered consignment may carry a posted two-gate dest.
        const destId = job.state === 'accepted'
          ? job.destSystem
          : (postingHopsOk(currentId, job.destSystem) ? job.destSystem : otherSystemId(ctx, currentId));
        const destName = formatStationSystem(destId, ctx.systems?.[destId]?.station?.name ?? 'the far station');
        const ferryHopCount = job.state === 'accepted'
          ? ferryHops(ctx, job, currentId)
          : postingHops(currentId, destId);
        // Wave 26: same quote/snapshot split as the haul line above.
        const ferryBase = Math.round(FERRY_REWARD * hopPayMult(ferryHopCount));
        const ferryEst = job.state === 'accepted'
          ? (Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : clampJobPay(jobPay(ctx, ferryBase)))
          : clampJobPay(jobPayFor(ctx, destId, ferryBase));
        rewardLine = `Ferry ${FERRY_UNITS} fronted Provisions to ${destName} (${hopsLabel(ferryHopCount)}) — pays ${ferryEst} UU, no buy-in`;
      } else if (job.kind === 'recovery') {
        // Issue #375: one source of truth with the API row (peekJobReward) —
        // offered cards quote the hazard-derived origin pay, accepted cards
        // keep their stamped payQuoted (derived fallback matches settlement).
        const est = peekJobReward(job, false, h === hDom);
        rewardLine = `Scoop, then return to the issuing dock — pays ${est} UU`;
      } else if (job.kind === 'mining') {
        const commodity = Object.hasOwn(COMMODITIES, job.commodity) ? job.commodity : null;
        const oreName = commodity ? COMMODITIES[commodity].name : 'ore';
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const need = Number.isFinite(job.need) && job.need >= 1 ? job.need : FERRY_UNITS;
        const base = commodity ? miningPayBase(ctx, commodity, need) : 0;
        const est = job.state === 'accepted'
          ? (Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : jobPayFor(ctx, originId, base))
          : jobPayFor(ctx, originId, base);
        rewardLine = `Deliver ${need} ${oreName} here — pays ${est} UU`;
      } else if (job.kind === 'trade') {
        const commodity = isTradeCommodity(job.commodity) ? job.commodity : null;
        const name = commodity ? COMMODITIES[commodity].name : 'cargo';
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const destId = postingHopsOk(originId, job.destSystem) ? job.destSystem : otherSystemId(ctx, originId);
        const destName = tradeStationName(destId) ?? 'the far station';
        const est = peekJobReward(job, false, h === hDom);
        rewardLine = `Deliver ${HAUL_UNITS} ${name} to ${destName} (${hopsLabel(postingHops(originId, destId))}) — pays ${est} UU`;
      } else if (job.kind === 'hunt') {
        const name = huntCardName(ctx, job);
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const heat = huntHeatOf(ctx, job);
        const base = heat ? heat.bounty : (Number.isFinite(job.reward) ? job.reward : 0);
        const est = job.state === 'accepted'
          ? (Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : 0)
          : jobPayFor(ctx, originId, base);
        rewardLine = `Hunt ${name} in this system — pays ${est} UU`;
        huntTierNote = heat?.tier === 'hard' ? 'HARDENED QUARRY — a veteran crew. They hit back; repair before you dock.' : null;
      } else if (job.kind === 'passenger') {
        // Issue #472: one source of truth with the API row (peekJobReward) —
        // offered cards quote the live origin fare, accepted cards keep payQuoted.
        const est = peekJobReward(job, false, h === hDom);
        rewardLine = passengerPayLine(ctx, job, est);
      } else if (job.kind === 'explore') {
        // Issue #326: one source of truth with the API row (peekJobReward) —
        // offered cards quote the live origin pay, accepted cards keep payQuoted.
        const est = peekJobReward(job, false, h === hDom);
        rewardLine = `File the survey at this dock — pays ${est} UU`;
      } else if (job.kind === 'espionage' && isShadowJob(job)) {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const homeName = spyStationName(originId, 'the home dock');
        // The displayed offer quote IS the agreement; acceptance copies it.
        const est = job.state === 'accepted'
          ? shadowEarnedPay(job)
          : clampJobPay(job.reward);
        rewardLine = job.state === 'accepted'
          ? `File the shadow report at ${homeName} — pays ${est} UU`
          : `File the shadow report here — pays ${est} UU`;
        // Issue #240: the conflict tail is rendered as its own bounded rows
        // below, so the reward line keeps the ordinary dossier agreement and
        // the exclusive terms are not printed twice or clipped by the cap.
        if (dossier?.deep?.terms) {
          rewardLine += '. ' + (dossier.conflict?.terms
            ? dossier.deep.terms.replace(dossier.conflict.terms, '').trim()
            : dossier.deep.terms);
        }
      } else if (job.kind === 'espionage') {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const slot = jobSlotOf(job);
        const destName = spyCardDestName(ctx, job, originId, slot);
        const homeName = spyStationName(originId, 'the home dock');
        const est = job.state === 'accepted'
          ? (Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : jobPayFor(ctx, originId, explorePayBase()))
          : jobPayFor(ctx, originId, explorePayBase());
        rewardLine = job.state === 'accepted'
          ? `File intel from ${destName} at ${homeName} — pays ${est} UU`
          : `File intel from ${destName} here — pays ${est} UU`;
      } else if (job.kind === 'war') {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const name = warCardName(ctx, job);
        const destId = warJobDest(job) ?? warDestId(originId);
        const destName = destId ? formatStationSystem(destId, 'the far dock') : 'the far dock';
        const est = job.state === 'accepted'
          ? (Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : 0)
          : warOfferPay(ctx, job, originId);
        const empRep = warEmployerStanding(ctx, originId);
        const rankMult = warRankPayMult(empRep);
        const bonusTag = job.state === 'offered' && rankMult > 1
          ? ` · ${rankFor(empRep).name} +${Math.round((rankMult - 1) * 100)}%`
          : '';
        rewardLine = `Strike ${name} at ${destName} — pays ${est} UU${bonusTag}`;
      } else if (job.kind === 'chain') {
        const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        const est = job.state === 'accepted'
          ? (Number.isFinite(job.payQuoted) ? clampJobPay(job.payQuoted) : 0)
          : jobPayFor(ctx, originId, PATROL_REWARD);
        rewardLine = job.state === 'accepted'
          ? `Last paper pays ${est} UU at the home dock`
          : `Chain paper — last step pays ${est} UU`;
        const chainParsed = parseChainId(job.id);
        const grantSpec = chainParsed ? chainGrantSpec(chainParsed.employerKey) : null;
        if (grantSpec) {
          let skuName = '';
          if (grantSpec.id === 'dart' && isLauncherId(grantSpec.id)) {
            skuName = LAUNCHER_IDS.dart.name;
          } else if (grantSpec.id === 'auto' && isTurretId(grantSpec.id)) {
            skuName = TURRET_IDS.auto.name;
          }
          if (typeof skuName === 'string' && skuName) {
            chainSkuHint = `Last paper may seat a ${skuName} if this hull has a hardpoint.`;
          }
        }
      } else {
        rewardLine = `Reward: ${jobPay(ctx, job.reward)} UU${job.kind === 'patrol' ? ` · +${PATROL_REP} Freehold rep` : ''}`;
      }
      h('div', 'job-reward', card, rewardLine);
      // Issue #272: the tier row sits under the pay line, before any terms.
      if (huntTierNote) h('div', 'job-state', card, huntTierNote);
      // Issue #240: the whole exclusive agreement, one bounded row per line,
      // on the OFFER as well as the accepted card — so every consequence is
      // readable before acceptance and through the station view's text cap.
      if (dossier?.conflict) {
        for (const line of shadowTermLines(dossier.conflict.terms)) h('div', 'job-reward', card, line);
      }
      if (haulBuyInLine) h('div', 'job-reward job-buy-in', card, haulBuyInLine);
      if (chainSkuHint) h('div', 'job-reward', card, chainSkuHint);
      if (job.id === 'bounty-ace' && job.state !== 'done') {
        // Issue #269: the note names where the NAMED ace actually hunts — the
        // posted ace for an offered row, the agreement's own bearer for an
        // accepted one. A frozen legacy agreement gets no gate note because it
        // never named an ace.
        let noteHomeId = null;
        if (job.state === 'accepted') {
          const rec = liveAceRecord(ctx, job.target, job.reward) ?? findClaimableRecord(ctx, job.target);
          if (rec && isAceRecord(rec) && isLiveRecord(rec)) noteHomeId = rec.system ?? null;
        } else {
          noteHomeId = (liveAceRecord(ctx, job.target, job.reward) ?? liveAceRecord(ctx))?.system ?? null;
        }
        if (noteHomeId && currentId !== noteHomeId) {
          h('div', 'job-state', card,
            `Hunts in ${ctx.systems?.[noteHomeId]?.name ?? 'Freehold Drift'} — take the gate.`);
        }
      }
      // Issue 206: only the consignment ferry re-offers after it is paid. The
      // retired haul never draws an Accept button again (the board does not
      // list it at all, so this is belt-and-braces behind `boardJobs`).
      const uniqueRetry = job.state === 'done' && (job.id === 'ferry-consignment' || job.id === 'patrol-lane');
      if (job.state === 'offered' || uniqueRetry) {
        btn(card, `Accept (${i + 1})`, () => acceptJob(job));
        if (job.kind === 'mining' || job.kind === 'trade' || job.kind === 'hunt'
          || job.kind === 'passenger' || job.kind === 'explore' || job.kind === 'espionage'
          || job.kind === 'war' || job.kind === 'ferry') {
          // Issue 176: a two-gate consignment carries a window; the one-gate
          // consignment has no deadline, so the label stays empty for it.
          const left = miningTimeLeftLabel(ctx, job);
          if (left) h('div', 'job-state', card, left);
        }
      } else if (job.state === 'accepted') {
        let stateLine;
        if (job.kind === 'patrol') {
          // Issue #294: the row restates the counting rule the board card
          // promises, from the same constants the card prints — a player who
          // loses a disabled hull to an NPC can see why the tally stood still.
          const obj = patrolObjective(ctx, job);
          stateLine = `ACCEPTED — ${obj.progress}/${obj.need} · ${obj.rule}`;
          // Issue #301: the accepted row keeps the same lane read the offered
          // card printed, so the where-to-fly answer survives acceptance.
          const lane = pirateLanePhrase(ctx, currentId);
          if (lane) stateLine += ` · Lane read: ${lane}.`;
        } else if (job.kind === 'haul') {
          const destId = otherSystemId(ctx, job.originSystem ?? currentId);
          const destName = formatStationSystem(destId, ctx.systems?.[destId]?.station?.name ?? 'the far station');
          stateLine = `ACCEPTED — deliver to ${destName}`;
        } else if (job.kind === 'ferry') {
          const destName = formatStationSystem(job.destSystem, ctx.systems?.[job.destSystem]?.station?.name ?? 'the far station');
          stateLine = `ACCEPTED — consignment to ${destName} (${hopsLabel(ferryHops(ctx, job, currentId))}, ${holdUnits(ctx, 'provisions')}/${FERRY_UNITS} aboard)`;
          const ferryLeft = miningTimeLeftLabel(ctx, job);
          if (ferryLeft) stateLine += ` · ${ferryLeft}`;
        } else if (job.kind === 'recovery') {
          stateLine = recoveryObjective(ctx, job).reason;
          if (!job.collected && Number.isFinite(job.deadline)) stateLine += ` ${Math.max(0, Math.ceil(job.deadline - ctx.world.time))}s left.`;
        } else if (job.kind === 'mining') {
          const commodity = Object.hasOwn(COMMODITIES, job.commodity) ? job.commodity : null;
          const oreName = commodity ? COMMODITIES[commodity].name : 'ore';
          const need = Number.isFinite(job.need) && job.need >= 1 ? job.need : FERRY_UNITS;
          const have = commodity ? holdUnits(ctx, commodity) : 0;
          const left = miningTimeLeftLabel(ctx, job);
          stateLine = `ACCEPTED — deliver ${need} ${oreName} here (have ${have})`;
          if (left) stateLine += ` · ${left}`;
        } else if (job.kind === 'trade') {
          const commodity = isTradeCommodity(job.commodity) ? job.commodity : null;
          const name = commodity ? COMMODITIES[commodity].name : 'cargo';
          const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
          const destId = postingHopsOk(originId, job.destSystem) ? job.destSystem : otherSystemId(ctx, originId);
          const destName = tradeStationName(destId) ?? 'the far station';
          const have = commodity ? holdUnits(ctx, commodity) : 0;
          const atDestination = ctx.world.currentSystem === destId;
          const eligible = commodity ? Math.max(0, deliverableUnits(ctx, ctx.world.jobs, commodity)) : 0;
          const cargoLine = atDestination ? `eligible ${eligible} of ${have} aboard` : `have ${have} before the jump`;
          const left = miningTimeLeftLabel(ctx, job);
          stateLine = `ACCEPTED — deliver ${HAUL_UNITS} ${name} to ${destName} (${cargoLine})`;
          if (left) stateLine += ` · ${left}`;
          // Issue 181: the units are aboard but spoken for. Say so on the row,
          // instead of leaving an eligible-looking delivery silently unpaid.
          const held = tradeReserveHold(ctx, ctx.world.jobs, job);
          if (held) stateLine += ` · ${held}`;
        } else if (job.kind === 'hunt') {
          const name = huntCardName(ctx, job);
          const left = miningTimeLeftLabel(ctx, job);
          stateLine = `ACCEPTED — hunt ${name} in this system`;
          if (left) stateLine += ` · ${left}`;
        } else if (job.kind === 'passenger') {
          const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
          const destId = postingHopsOk(originId, job.destSystem) ? job.destSystem : otherSystemId(ctx, originId);
          const destName = passengerStationName(destId) ?? 'the far station';
          const left = miningTimeLeftLabel(ctx, job);
          stateLine = `ACCEPTED — dock at ${destName} (${hopsLabel(postingHops(originId, destId))})`;
          if (left) stateLine += ` · ${left}`;
        } else if (job.kind === 'explore') {
          const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
          const slot = jobSlotOf(job);
          const site = slot == null ? null : resolveExploreSite(ctx, originId, slot);
          const lmName = exploreSiteName(site);
          const sysName = exploreSystemName(site ? site.siteSystem : originId);
          const left = miningTimeLeftLabel(ctx, job);
          stateLine = `ACCEPTED — survey ${lmName} in ${sysName}`;
          stateLine += site && exploreVisitedHas(ctx, site.landmark.id)
            ? ` · Survey witnessed — return to ${exploreStationName(originId)} to file.`
            : ` · Follow its flight marker; fly within ${LANDMARK_RADIUS} u, then return to ${exploreStationName(originId)} to file.`;
          if (left) stateLine += ` · ${left}`;
        } else if (job.kind === 'espionage') {
          const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
          const slot = jobSlotOf(job);
          const destName = spyCardDestName(ctx, job, originId, slot);
          const homeName = spyStationName(originId, 'the home dock');
          const left = miningTimeLeftLabel(ctx, job);
          if (job.progress >= 1) {
            stateLine = `intel aboard — file at ${homeName}`;
          } else {
            stateLine = `ACCEPTED — gather at ${destName} then file at ${homeName}`;
          }
          if (left) stateLine += ` · ${left}`;
        } else if (job.kind === 'war') {
          const name = warCardName(ctx, job);
          const originId = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
          const destId = warJobDest(job) ?? warDestId(originId);
          const destName = destId ? formatStationSystem(destId, 'the far dock') : '';
          const left = miningTimeLeftLabel(ctx, job);
          stateLine = destName ? `ACCEPTED — strike ${name} at ${destName}` : `ACCEPTED — strike ${name}`;
          if (left) stateLine += ` · ${left}`;
          if (destId && destId !== currentId && destJumpRefused(destId, ctx.world?.reputation)) {
            stateLine += ` · Gate locked (standing below ${JUMP_REFUSE_STANDING}) — post brokered restitution under Standing (9).`;
          }
        } else if (job.kind === 'chain') {
          const parsed = parseChainId(job.id);
          if (parsed && parsed.step === 2) {
            const destId = chainDestSystem(parsed.employerKey, 2);
            const destName = destId ? formatStationSystem(destId, 'the far dock') : 'the far dock';
            stateLine = `ACCEPTED — dock at ${destName}`;
          } else {
            const homeName = spyStationName(job.originSystem, 'the home dock');
            stateLine = `ACCEPTED — file at ${homeName}`;
          }
        } else if (job.kind === 'bounty') {
          // Issue #292: an accepted pirate-bounty row carries the same
          // last-seen read a hunt card does, so a fled target can be
          // re-found without blind re-docking. Derived at render from the
          // record's own evidence; null keeps the plain row (the ace row).
          const phrase = bountyLastSeenPhrase(ctx, job);
          stateLine = phrase
            ? `ACCEPTED — bounty on ${job.target} · Last seen: ${phrase}.`
            : `ACCEPTED — bounty on ${job.target}`;
        } else {
          stateLine = 'ACCEPTED';
        }
        h('div', 'job-state job-accepted', card, stateLine);
        const trackedObj = resolveJobObjective(ctx, job);
        if (trackedObj && trackedObj.canPlot) {
          const plotBtn = btn(
            card,
            trackedObj.isPlotted ? 'Route plotted' : 'Plot route',
            () => {
              plotRoute(ctx, trackedObj.targetSystemId);
              if (ctx.world.nav?.status === 'plotted' && ctx.world.nav.dest === trackedObj.targetSystemId) {
                const chartKey = shortLabel(codeOf(ctx, 'chart') || 'KeyM') || 'M';
                ui.notice = `Route plotted to ${trackedObj.destinationLabel} (${hopsLabel(ctx.world.nav.remaining)}) — launch and follow the cyan gate marker, or open Galaxy Chart (${chartKey}) → Autopilot.`;
              } else if (isNavStandingBlocked(ctx)) {
                ui.notice = `No passage to ${trackedObj.destinationLabel} — gate standing refused.`;
              } else {
                ui.notice = `No route to ${trackedObj.destinationLabel} from here.`;
              }
              requestAutosave(ctx);
              render();
            },
          );
          if (plotBtn) {
            plotBtn.className = trackedObj.isPlotted ? 'screen-btn job-plot-btn is-plotted' : 'screen-btn job-plot-btn';
            plotBtn.setAttribute?.('data-job-plot', job.id);
            plotBtn.setAttribute?.('data-dest-system', trackedObj.targetSystemId);
            plotBtn.setAttribute?.('aria-label', `Plot route to ${trackedObj.destinationLabel}`);
          }
        }
        const abandonment = abandonPolicy(ctx, job);
        if (abandonment.faction) btn(card, abandonment.label, () => abandonJobDesk(job.id, job));
        else h('div', 'screen-note', card, abandonment.notice);
      } else {
        h('div', 'job-state job-done', card, job.kind === 'recovery' && job.state === 'failed' ? RECOVERY_COLD : 'DONE');
      }
    });
  }

  /**
   * Issue #240: the competing dossier buyer, at the DESTINATION Jobs desk.
   *
   * Its own section, because these originals were posted elsewhere and are not
   * this board's postings — `boardJobs` is untouched. Every string is written
   * through the shared text-safe `h`/`btn` builders, so the same nodes the
   * player clicks are the ones `stationAction` dispatches: one closure, one
   * label, one receipt. The buttons capture the live row object and the full
   * internal token, which the shared mutation re-checks.
   */
  function renderDossierBuyer(panel) {
    const rows = dossierBuyerJobs();
    if (rows.length === 0) return;
    const n = conflictNames();
    h('div', 'screen-sub', panel, `COMPETING DOSSIER BUYER — ${n.buyer} at ${n.buyerStation}`);
    h('div', 'screen-note', panel,
      `These contracts were posted at ${n.employerStation}. ${n.buyer} buys only a COMPLETE dossier, `
      + 'never a basic or partial report, and only before the original deadline. Ignoring this section, '
      + 'closing the panel or docking here sells nothing.');
    for (const job of rows) {
      const conflict = job.shadow.conflict;
      const card = h('div', 'job-card', panel);
      h('div', 'job-title', card, dossierReference(job));
      for (const line of shadowConflictTermLines(job.shadow, shadowFrameInputs(ctx, job))) {
        h('div', 'job-detail', card, line);
      }
      h('div', 'job-reward', card,
        `${n.buyer} pays ${conflict.buyerPayQuoted} UU total here for the completed dossier and its `
        + `exclusive ownership; ${n.employer} would pay ${job.shadow.deep.payQuoted} UU total at `
        + `${n.employerStation}.`);
      const blocked = dossierBuyerBlocked(job);
      if (blocked) {
        h('div', 'job-state', card, `Buyer choice unavailable: ${blocked}.`);
        continue;
      }
      const sell = `Sell dossier to ${n.buyer} — ${conflict.buyerPayQuoted} UU total; betray ${n.employer} `
        + `(${DOSSIER_CONFLICT.betrayEmployerStanding}) — ${job.target} · ${job.id} · ${evidenceRef(conflict.evidenceId)}`;
      const keep = `Decline ${n.buyer}; keep the ${n.employer} contract — ${job.target} · ${job.id} · `
        + `${evidenceRef(conflict.evidenceId)}`;
      btn(card, sell, () => chooseDossierBuyer(
        { id: job.id, evidenceId: conflict.evidenceId, choice: 'betray' }, job));
      h('div', 'screen-note', card,
        `One click is the decision. ${n.buyer} ${DOSSIER_CONFLICT.betrayBuyerStanding >= 0 ? '+' : ''}`
        + `${DOSSIER_CONFLICT.betrayBuyerStanding} standing; you lose the ${n.employer} `
        + `${job.shadow.deep.payQuoted} UU, its +${DOSSIER_CONFLICT.honorEmployerStanding} standing and the `
        + 'local dockmaster reward. No other contract changes.');
      btn(card, keep, () => chooseDossierBuyer(
        { id: job.id, evidenceId: conflict.evidenceId, choice: 'decline' }, job));
      h('div', 'screen-note', card,
        `Declining closes this buyer permanently for this assignment: 0 UU, no standing or contact change, `
        + 'all evidence, the original payment and the original deadline retained.');
    }
  }

  // ---- bar (rumors: real incidents only — Witness Rule §8.7) ----
  function rumorLines() {
    const lines = [];
    const incidents = ctx.world.incidents || [];
    for (let i = incidents.length - 1; i >= 0 && lines.length < 3 + ui.barRound; i--) {
      const inc = incidents[i];
      const who = inc.name || 'a ship';
      const fac = inc.faction && inc.faction !== 'independent' ? ` ${inc.faction}` : '';
      if (inc.kind === 'destroyed') {
        lines.push(inc.causer === 'player'
          ? `Word in the bar: ${who} came apart in the lanes. They say a local did it — your name is starting to carry weight.`
          : `${who}${fac} got torn open out there. Dock crews pulled the beacon records; nobody flies that stretch casual anymore.`);
      } else if (inc.kind === 'surrendered') {
        lines.push(inc.causer === 'player'
          ? `They say ${who} struck colors and paid rather than fight you. The bar noticed.`
          : `${who}${fac} struck colors in the lane — ${inc.outcome ?? 'paid to walk away'}. Cheaper than dying, the dockmaster says.`);
      }
    }
    const ev = ctx.world.activeEvent;
    if (ev) {
      if (ev.kind === 'pirateBlockade') lines.push('Red Ledger crews are choking the approach lane. Traffic is thin and insurance is up.');
      else if (ev.kind === 'strikeRush') lines.push('A strike rush — every hold in the belt is full of ore and the refineries can’t keep pace.');
      else if (ev.kind === 'laborStrike') lines.push('Dockhands are on strike. Cargo moves slow and nobody talks fast.');
      else if (ev.kind === 'commodityGlut') lines.push('Glut on the market floor — prices are soft everywhere you look.');
    }
    if (lines.length === 0) {
      lines.push('Quiet night. The dock crews say the lanes have been calm — too calm, maybe.');
    }
    return lines;
  }

  function renderBar(panel) {
    const barName = docksideBarName(currentId, currentDef?.faction);
    h('div', 'screen-sub', panel, `${barName} — dockside bar`);
    for (const line of rumorLines()) h('div', 'bar-rumor', panel, `“${line}”`);
    if (stationAlwaysTradesRestricted(ctx)) {
      h('div', 'bar-hint', panel, openTradeBarHint(currentDef?.faction));
    } else {
      h('div', 'bar-hint', panel,
        'A quiet word from the bartender: if the hold ever carries goods the Compact frowns on, ask for Mara at the repair bays. She knows a fence who pays 55–70% of book and asks nothing. Doors like that open when the right people notice you.');
    }
    btn(panel, `1 — Buy a round (${ROUND_COST} UU)`, act.buyRound);
  }

  function isLivingPlayerHull() {
    const p = ctx.player;
    return !p || p.faction === 'unknowables' || p.hullKind !== 'built';
  }

  // ---- feed & tend (bio.js agreed: station writes hunger/bond on purchase) ----
  function renderFeed(panel) {
    if (!isLivingPlayerHull()) {
      h('div', 'screen-sub', panel, 'FEED & TEND — living hulls only');
      h('div', 'screen-note', panel,
        'Your mounted ship is a mechanical hull. Feed & tend applies only to a living ship — switch to one in Shipyard or seek one from the Beautiful Ones.');
      return;
    }
    const rockHeld = holdUnits(ctx, 'livingRock');
    const rawOreHeld = holdUnits(ctx, 'rawOre');
    h('div', 'screen-sub', panel, 'FEED & TEND — the living ship');
    h('div', 'screen-note', panel,
      `Hunger ${Math.round(ctx.bio.hunger * 100)}% · Wounds ${Math.round(ctx.bio.wounds * 100)}% · Bond ${Math.round(ctx.bio.bond * 100)}%. She heals faster berthed here.`);
    const holdClause = rawOreHeld > 0 && rockHeld < 1
      ? `Living rock in hold: 0 (${rawOreHeld} Raw ore aboard — Raw ore cannot feed her).`
      : `Living rock in hold: ${rockHeld}.`;
    const supplyNote = h('div', 'screen-note feed-supply-note', panel,
      `${holdClause} Biomass costs ${FEED_COST} UU ( hunger → 0%, +5% bond ); Living rock consumes 1 Living rock from the hold ( hunger → 0%, +20% bond — buy at the Market or mine a Living rock bloom rock in the belt ); Tend wounds costs ${TEND_COST} UU ( −40% wounds, +3% bond ).`);
    supplyNote.commodity = 'livingRock';
    supplyNote.hold = rockHeld;
    const row = h('div', 'screen-btnrow', panel);
    btn(row, `1 — Feed biomass (${FEED_COST} UU)`, act.feedBiomass);
    const b2 = btn(row, `2 — Feed living rock (1 from hold · ${rockHeld} aboard)`, act.feedRock);
    b2.commodity = 'livingRock';
    b2.hold = rockHeld;
    btn(row, `3 — Tend wounds (${TEND_COST} UU)`, act.tendWounds);
  }

  // ---- repair ----
  function repairCost() {
    const p = ctx.player;
    // Wave 24: the faction yard rate composes multiplicatively AFTER the epic
    // multiplier (epic first, faction second); a keeper comp still zeroes the
    // itemized total below, and the authored six hold no faction entry.
    const repairMult = (epicEffects(ctx, currentDef.faction).repairMult ?? 1) // wave-6 epic standing
      * (currentService?.repairMult ?? 1)
      * lawfulFearRepairMult(ctx, currentDef?.faction);
    const parts = [];
    let missing = 0;
    let cost = 0;
    let corrupt = false;
    if (p) {
      // Issue #208: a bigger hull is dearer to make whole. The class factor
      // multiplies the missing-integrity bill BEFORE the per-channel ceil, so
      // the itemized lines and the total stay the same arithmetic. An unknown
      // or absent classKey falls back to light; hull kind never enters it.
      const classMult = repairClassMultiplier(p.classKey);
      for (const key of Object.keys(REPAIR_RATES)) {
        const max = p[key + 'Max'];
        const cur = p[key];
        // Non-finite reads mark a corrupt record (e.g. a save whose NaNs JSON
        // stored as null). Corruption is not billable — repairAll re-trues
        // those channels against the class baseline instead.
        if (!Number.isFinite(max) || !Number.isFinite(cur)) { corrupt = true; continue; }
        const lack = Math.max(0, max - cur);
        if (lack < 1) continue;
        const c = Math.ceil(lack * REPAIR_RATES[key] * repairMult * classMult);
        parts.push({ key, lack: Math.round(lack), cost: c });
        missing += lack;
        cost += c;
      }
    }
    // Wave 11: a keeper's called-in favor comps the yard for this berth
    // visit — the itemized lines zero out and repairAll deducts nothing.
    const comped = !!ctx.station.keeperComp;
    if (comped) {
      for (const part of parts) part.cost = 0;
      cost = 0;
    }
    const classMult = p ? repairClassMultiplier(p.classKey) : repairClassMultiplier('light');
    return { missing, cost, parts, corrupt, comped, repairMult, classMult };
  }
  function renderRepair(panel) {
    h('div', 'screen-sub', panel, 'REPAIR BAYS — hull & systems');
    // Wave 24: the faction's yard line (the 'Comped by the keepers' precedent).
    if (currentService?.repairMult) h('div', 'screen-note', panel, currentService.line);
    if (isLawfulHighFear(ctx, currentDef?.faction)) {
      h(
        'div',
        'screen-note repair-fear-watch-note',
        panel,
        `High-fear watch (fear ≥ ${ECON.fear.lawfulClosesAt}): lawful repair bays apply a +${Math.round((LAWFUL_FEAR_REPAIR_MULT - 1) * 100)}% outlaw surcharge.`,
      );
    }
    const { missing, cost, parts, corrupt, comped } = repairCost();
    if (missing < 1 && !corrupt) {
      h('div', 'screen-note', panel, 'She reads whole on every channel. Nothing to fix.');
      return;
    }
    for (const part of parts) {
      h('div', 'screen-note', panel, `${part.key} — ${part.lack} integrity down · ${part.cost} UU`);
    }
    if (comped) h('div', 'screen-note', panel, ui.compNote ?? 'Comped by the keepers');
    if (corrupt) {
      h('div', 'screen-note', panel, 'Yard diagnostic flags scrambled channels — the refit will re-true them, no charge.');
    }
    h('div', 'screen-note', panel, `Yard total: ${cost} UU.`);
    btn(panel, `1 — Repair all (${cost} UU)`, act.repairAll);
  }

  /**
   * Issue #239: what a Wolfeye tier is worth to courier-dossier work, stated
   * BEFORE the purchase — on the Mk I offer row, the Mk II offer row, and the
   * Mk II prerequisite row a scanner-0 pilot sees instead.
   *
   * Prices and rates come from the same constants and shared copy helpers the
   * evaluator integrates and the mission terms quote, so they cannot drift.
   * Each line stays inside the station view's text cap, so the docked panel
   * and `observe().station.view` read identically. The closing sentence scopes
   * the NEW benefit to dossier exposure; it does not deny the eye's own
   * established resolve, contact-duration or lock-closure capabilities.
   */
  function scannerDossierPitch(tier) {
    const cost = tier === 2 ? SCANNER2_COST : SCANNER_COST;
    const name = tier === 2 ? 'Wolfeye Mk II' : 'Wolfeye Mk I';
    const prereq = tier === 2 ? ', and it needs the Mk I eye in the socket first' : '';
    return [
      `${name} — ${cost} UU${prereq}. ${deepSuspicionRateLine(tier)}`,
      deepSuspicionCaveat(tier),
      'This mission benefit is lower dossier exposure only; it grants no extra '
        + "detection entitlement beyond the eye's own established capabilities.",
    ].filter((line) => line !== '');
  }

  // ---- outfitting & unified Drydock tabs ----
  function switchDrydockTab(tabId) {
    if (!ctx.flags.docked) return;
    pinDockedSystem();
    ui.level = 2;
    ui.notice = '';
    ui.outfitPending = null;
    ui.renamePendingId = null;
    if (tabId === 'hangar') {
      ui.service = 'shipyard';
      setShipyardPane(ui, SHIPYARD_PANE_HANGAR);
    } else if (tabId === 'yard') {
      ui.service = 'shipyard';
      setShipyardPane(ui, SHIPYARD_PANE_BUY);
    } else if (tabId === 'locker') {
      ui.service = 'outfitting';
      const d = ensureDrydockState(ctx, ui);
      if (d) d.tab = 'locker';
    } else {
      ui.service = 'outfitting';
      const d = ensureDrydockState(ctx, ui);
      if (d) d.tab = 'outfit';
    }
    render();
    flushDisconnectedPreviews();
  }

  function currentDrydockTabId() {
    if (ui.service === 'shipyard') {
      return ui.shipyardPane === SHIPYARD_PANE_BUY ? 'yard' : 'hangar';
    }
    if (ui.service === 'outfitting') {
      return ui.drydock?.tab === 'locker' ? 'locker' : 'outfit';
    }
    return null;
  }

  function renderLegacyOutfittingRows(panel) {
    const credits = Number.isFinite(ctx.world?.credits) ? ctx.world.credits : 0;
    const outfitBtnCls = (cost) => (credits < cost ? 'screen-btn outfit-btn-unaffordable' : 'screen-btn');
    const used = Math.round((ctx.cargoCapacity - cargoHoldFor(ctx.player?.classKey)) / CARGO_UPGRADE_STEP);
    const row1 = h('div', 'screen-btnrow outfit-card', panel);
    if (used >= CARGO_UPGRADE_MAX) {
      h('div', 'screen-note', row1, `Hold racks maxed out at ${ctx.cargoCapacity} units.`);
      // Issue #186: the racks are spent, but a larger hull already exists in
      // the yard catalog. Name the freighter's stock hold from the class data
      // and name the desk that sells it. Text only: no new SKU, no hull, no
      // navigation. A maxed freighter is already the big hold, so it gets
      // nothing — never imply a bigger one.
      const bigHold = cargoHoldFor('freighter');
      if (ctx.cargoCapacity < bigHold) {
        const stocked = yardStockFor(dockFactionOf(ctx)).includes('freighter');
        h('div', 'screen-note', row1, stocked
          ? `A freighter hull carries ${bigHold} units stock. This dock's yard has one: Shipyard, Yard pane.`
          : `A freighter hull carries ${bigHold} units stock. This yard does not stock one — look for a Shipyard Yard pane at another dock.`);
      }
    } else {
      btn(row1, `1 — Expand hold +${CARGO_UPGRADE_STEP} (${CARGO_UPGRADE_COST} UU) [${used}/${CARGO_UPGRADE_MAX}]`, act.buyCargoRack, outfitBtnCls(CARGO_UPGRADE_COST));
    }
    const row2 = h('div', 'screen-btnrow outfit-card', panel);
    if (ctx.world.scanner >= 1) {
      h('div', 'screen-note', row2, 'Wolfeye Mk I installed — target resolve reads numerically; nearby ships sit on a bottom arc.');
    } else {
      btn(row2, `2 — Wolfeye Mk I scanner (${SCANNER_COST} UU)`, act.buyScanner, outfitBtnCls(SCANNER_COST));
      for (const line of scannerDossierPitch(1)) {
        const spec = h('div', 'screen-note', row2, line);
        if (typeof spec.setAttribute === 'function') spec.setAttribute('data-outfit-role', 'spec');
      }
    }
    // Wave 30: concealed mounts (§29) — the Q-ship bluff enabler, bought once.
    const row3 = h('div', 'screen-btnrow outfit-card', panel);
    if (ctx.world.concealedMounts === true) {
      h('div', 'screen-note', row3, 'Concealed mounts fitted — her guns sleep where a manifest can\'t see them.');
    } else {
      btn(row3, `3 — Concealed mounts — guns that don't show on a manifest (${HIDDEN_MOUNTS.cost} UU)`, act.buyConcealedMounts, outfitBtnCls(HIDDEN_MOUNTS.cost));
    }
    // Wave 31: Mk II eye (§30) — reads the masks back, needs the Mk I socket.
    const row4 = h('div', 'screen-btnrow outfit-card', panel);
    if (ctx.world.scanner >= 2) {
      h('div', 'screen-note', row4, 'Wolfeye Mk II installed — hidden gunports read on the bracket. Longer contacts; lock shows closure.');
    } else if (ctx.world.scanner === 1) {
      btn(row4, `4 — Wolfeye Mk II scanner (${SCANNER2_COST} UU)`, act.buyScanner2, outfitBtnCls(SCANNER2_COST));
      for (const line of scannerDossierPitch(2)) {
        const spec = h('div', 'screen-note', row4, line);
        if (typeof spec.setAttribute === 'function') spec.setAttribute('data-outfit-role', 'spec');
      }
    } else {
      const lockNote = h('div', 'screen-note', row4, 'Wolfeye Mk II needs the Mk I eye in the socket first.');
      if (typeof lockNote.setAttribute === 'function') lockNote.setAttribute('data-slot', '4 · LOCKED');
      for (const line of scannerDossierPitch(2)) {
        const spec = h('div', 'screen-note', row4, line);
        if (typeof spec.setAttribute === 'function') spec.setAttribute('data-outfit-role', 'spec');
      }
    }
    // Wave 51: mining-head ladder (§51) — one row per purchasable head
    // (indices 1..3 of MINING_LASERS; 0 is the stock head). Bought in order:
    // installed rows read as notes, the next rung is a live button, further
    // rungs name the previous head they need. ctx.world.miningLaser is the
    // persisted ladder index; hardness gating lives in combat.js.
    for (let i = 1; i < MINING_LASERS.length; i++) {
      const head = MINING_LASERS[i];
      const row = h('div', 'screen-btnrow outfit-card', panel);
      if (i <= ctx.world.miningLaser) {
        h('div', 'screen-note', row, `${head.name} fitted — cuts hardness ${head.tier} rock at ${head.extractPerSec} units/s.`);
      } else if (i === ctx.world.miningLaser + 1) {
        btn(row, `${i + 4} — ${head.name} (${head.cost} UU)`, () => act.buyMiningLaser(i), outfitBtnCls(head.cost));
      } else {
        const lockNote = h('div', 'screen-note', row, `${head.name} needs the ${MINING_LASERS[i - 1].name} in the mount first.`);
        if (typeof lockNote.setAttribute === 'function') lockNote.setAttribute('data-slot', `${i + 4} · LOCKED`);
      }
    }
    const classKey = mountedClassKey(ctx);
    const launcher = liveLauncher(ctx);
    const ammo = liveMissileAmmo(ctx);
    const turret = liveTurret(ctx);
    const launchSt = outfitLauncherState(classKey, launcher, ammo);
    const turretSt = outfitTurretState(classKey, turret);
    const pending = ui.outfitPending;

    const row8 = h('div', 'screen-btnrow', panel);
    if (launchSt.kind === 'noseat') {
      h('div', 'screen-note', row8, 'This hull has no launcher hardpoint.');
    } else if (pending && pending.slot === 'launcher') {
      const sku = isLauncherId(pending.id) ? LAUNCHER_IDS[pending.id] : null;
      const name = sku ? sku.name : 'Launcher';
      h('div', 'screen-note', row8, `${name} · ${launchSt.cost} UU · Confirm papers`);
      btn(row8, 'Confirm papers', () => {
        confirmOutfitPapers(ctx, ui);
        render();
      }, 'screen-btn screen-btn-warm');
      btn(row8, 'Esc — Cancel', () => {
        cancelOutfitPending(ui);
        render();
      });
    } else if (launchSt.kind === 'offer') {
      const sku = LAUNCHER_IDS[launchSt.id];
      btn(row8, `8 — ${sku.name} (${launchSt.cost} UU)`, () => {
        armOutfitPapers(ctx, ui, 8);
        render();
      });
    } else {
      const sku = isLauncherId(launchSt.id) ? LAUNCHER_IDS[launchSt.id] : null;
      const name = sku ? sku.name : 'Launcher';
      const unit = sku && Number.isInteger(sku.restockUnit) ? sku.restockUnit : 0;
      h('div', 'screen-note', row8, `${name} — ${ammo} / ${launcherAmmoMax(launchSt.id)}`);
      btn(row8, `8 — Restock +${unit} (${launchSt.cost} UU)`, () => {
        armOutfitPapers(ctx, ui, 8);
        render();
      });
    }

    const row9 = h('div', 'screen-btnrow', panel);
    if (turretSt.kind === 'noseat') {
      h('div', 'screen-note', row9, 'This hull has no turret hardpoint.');
    } else if (pending && pending.slot === 'turret') {
      const sku = isTurretId(pending.id) ? TURRET_IDS[pending.id] : null;
      const name = pending.id === 'auto2' ? '2nd Auto turret' : (sku ? sku.name : 'Turret');
      h('div', 'screen-note', row9, `${name} · ${turretSt.cost} UU · Confirm papers`);
      btn(row9, 'Confirm papers', () => {
        confirmOutfitPapers(ctx, ui);
        render();
      }, 'screen-btn screen-btn-warm');
      btn(row9, 'Esc — Cancel', () => {
        cancelOutfitPending(ui);
        render();
      });
    } else if (turretSt.kind === 'offer') {
      const sku = TURRET_IDS[turretSt.id];
      if (turretSt.count === 1) {
        h('div', 'screen-note', row9, `Auto turret fitted (1 / ${turretSt.max}) — covers one hemisphere.`);
        btn(row9, `9 — Add 2nd auto turret (${turretSt.cost} UU)`, () => {
          armOutfitPapers(ctx, ui, 9);
          render();
        });
      } else {
        if (turretSt.max >= 2) {
          h('div', 'screen-note', row9, `Turret mounts: 0 / ${turretSt.max} — 1 covers one hemisphere, 2 cover 360°.`);
        }
        btn(row9, `9 — ${sku.name} (${turretSt.cost} UU)`, () => {
          armOutfitPapers(ctx, ui, 9);
          render();
        });
      }
    } else {
      const sku = isTurretId(turretSt.id) ? TURRET_IDS[turretSt.id] : null;
      const name = sku ? sku.name : 'Turret';
      const line = turretSt.max >= 2
        ? `${name} fitted (${turretSt.count} / ${turretSt.max}) — full 360° coverage.`
        : `${name} fitted (${turretSt.count} / ${turretSt.max}).`;
      h('div', 'screen-note', row9, line);
    }
  }

  function renderOutfitting(panel) {
    renderOutfittingDesk(h, btn, panel, ctx, ui, render, {
      switchTab: switchDrydockTab,
      renderQuickHullWork: renderLegacyOutfittingRows,
    });
  }

  // ---- people (contacts: dockmaster/fence/fixer of this dock, §12.x) ----
  function renderRescue(panel) {
    const faction = currentDef.faction;
    const n = survivorUnitsForFaction(ctx, faction);
    const elseNames = otherSurvivorFactionNames(ctx, faction);
    if (n > 0) {
      const fname = FACTIONS[faction]?.name ?? 'this dock';
      h('div', 'people-note', panel, `${n} aboard belong with the ${fname}.`);
      const row = h('div', 'screen-btnrow people-actions', panel);
      btn(row, 'Return survivors', () => {
        const result = applySurvivorRescue(ctx, faction);
        ui.notice = result?.line ?? 'They are home.';
        render();
      });
    }
    // Issue #273: the dock that posted the hunt takes the quarry's crew as
    // prisoners for a small fee and standing, so scooping is part of the hunt.
    // The tie is the quarry's own dead/captured record in this system's bank —
    // no persisted field, no new key, no new event. Player-killed crew only:
    // the hunt pays on a witnessed player kill.
    const prisoners = prisonerUnits(ctx, currentId);
    if (prisoners > 0) {
      const fname = FACTIONS[faction]?.name ?? 'this dock';
      const rates = prisonerHandoverRates(ctx);
      const brigTag = rates.brigCapacity > 0
        ? ` (Brig ${rates.brigCapacity} cells${rates.standingBonus > 0 ? `, +${rates.standingBonus} bonus standing` : ''})`
        : '';
      h('div', 'people-note', panel,
        `${prisoners} prisoner${prisoners === 1 ? '' : 's'} from your hunts. The ${fname} will take them at ${rates.uuPerHead} UU a head${brigTag}.`);
      const row = h('div', 'screen-btnrow people-actions', panel);
      btn(row, 'Hand over prisoners', () => {
        const result = applyPrisonerHandover(ctx, currentId, faction);
        ui.notice = result?.line ?? 'They are no longer in the hold.';
        if (result) requestAutosave(ctx);
        render();
      });
    }
    const gildedTransferLots = faction === 'gilded' ? trafficLots(ctx) : null;
    let pointedToGildedDesk = false;
    if (elseNames.length > 0) {
      const hasTransferableOther = trafficLots(ctx).some((lot) => lot.faction !== faction);
      let tail;
      if (!hasTransferableOther) {
        tail = 'Their own docks will take them home.';
      } else if (faction === 'gilded') {
        pointedToGildedDesk = true;
        tail = ui.level === 2 && ui.service === 'people'
          ? "Their own docks will take them home; the Chain's transfer desk is below."
          : "Their own docks will take them home; the Chain's transfer desk is under People (7).";
      } else {
        tail = "Their own docks will take them home; a Gilded Chain dock's People (7) transfer desk will take them.";
      }
      h('div', 'people-note', panel,
        `Some aboard belong with the ${elseNames.join(', ')}. ${tail}`);
    }
    if (!pointedToGildedDesk && faction === 'gilded' && ui.level === 1 && gildedTransferLots.length > 0) {
      h('div', 'people-note', panel,
        "The Chain's transfer desk is under People (7).");
    }
  }
  function cancelGiftPending() {
    if (!ui.giftPending) return false;
    ui.giftPending = false;
    ui.notice = '';
    return true;
  }

  function confirmGiftPapers() {
    if (ui.giftBusy) return;
    ui.giftBusy = true;
    try {
      ui.giftPending = false;
      const result = grantSwornGift(ctx);
      ui.notice = giftNoticeFor(result);
    } finally {
      ui.giftBusy = false;
    }
  }

  function armGiftPapers() {
    if (!isSwornGiftVisible(ctx)) return false;
    ui.giftPending = true;
    ui.notice = 'The berth answers. Confirm the sworn gift.';
    return true;
  }

  function renderGiftPapers(panel) {
    if (!isSwornGiftVisible(ctx)) {
      ui.giftPending = false;
      return false;
    }
    if (ui.giftPending) {
      const box = h('div', 'shipyard-buy-row shipyard-confirm', panel);
      h('div', 'shipyard-buy-name', box, 'Sworn gift');
      h('div', 'shipyard-buy-meta', box, 'The berth answers. Confirm the sworn gift.');
      btn(box, 'Confirm papers', () => {
        confirmGiftPapers();
        render();
      }, 'screen-btn screen-btn-warm');
      btn(box, 'Esc — Cancel', () => {
        cancelGiftPending();
        render();
      });
      return true;
    }
    const card = h('div', 'shipyard-buy-row', panel);
    h('div', 'shipyard-buy-name', card, 'Sworn gift');
    h('div', 'shipyard-buy-meta', card, 'The berth answers. Confirm the sworn gift.');
    btn(card, '1 — Papers', () => {
      armGiftPapers();
      render();
    });
    return true;
  }

  /**
   * Issue #239: resolve a captured briefing choice against LIVE state, or
   * refuse.
   *
   * The closure captures the face, the assignment and their identity at paint
   * time; none of it is trusted when it fires. A stale card, a face who has
   * left the roster, an ended/expired/filed/foreign or corrupt assignment, or
   * a panel that is no longer this dock's People desk all return null.
   *
   * The roster is read RAW from `ctx.world.contacts` rather than through
   * `contactsForSystem`, which restores banked favors onto replacement rows —
   * a refusal path must not write anything on its way to saying no. Reading
   * is all this does on either path, so refusing and repeating are free.
   */
  function resolveShadowBriefing(captured) {
    const hull = ctx.player && Number.isFinite(ctx.player.hull) ? ctx.player.hull : 1;
    if (hull <= 0) return null;
    if (ctx.flags.docked !== true || ui.service !== 'people') return null;
    if (ctx.world.currentSystem !== captured.system || currentId !== captured.system) return null;
    const roster = Array.isArray(ctx.world.contacts) ? ctx.world.contacts : [];
    const contact = roster.find((c) => c && c.id === captured.contactId
      && c.system === captured.system) || null;
    if (!contact || contact !== captured.contact) return null;
    const jobs = Array.isArray(ctx.world.jobs) ? ctx.world.jobs : [];
    const job = jobs.find((j) => j && j.id === captured.jobId) || null;
    if (!job || job !== captured.job) return null;
    if (job.target !== captured.target || job.recordId !== captured.recordId) return null;
    if (job.originSystem !== captured.origin || job.destSystem !== captured.dest) return null;
    if (!shadowBriefable(ctx, job, captured.system)) return null;
    return shadowFlightPlanBrief(job);
  }

  function renderPeople(panel) {
    h('div', 'screen-sub', panel, 'PEOPLE — who runs this dock');
    renderRescue(panel);
    renderGiftPapers(panel);
    renderTrafficDesk(h, btn, panel, ctx, ui, currentDef.faction, render);
    const people = contactsForSystem(ctx, currentId);
    if (people.length === 0) {
      h('div', 'screen-note', panel, 'Faces blur past the berth lights. Nobody here knows you yet.');
      return;
    }
    // Wave 16: the pilot's own recorded chart marks (wave 14), surfaced
    // once per dock on keeper cards only — computed once for the loop.
    const chartNotes = chartedMarkNotes(ctx);
    // Issue #239: the assignments any face at this dock can read a flight plan
    // off, resolved once for the roster loop.
    const briefable = shadowBriefableJobs(ctx, currentId);
    // Wave 41: two studies per faction, up to three contacts per dock — a
    // roster must never show one face twice. The first claim on a variant
    // keeps it; a collider takes the free study. Roster order is stable
    // (buildRoster), so each face stays put across sessions.
    const facesTaken = new Set();
    for (const contact of people) {
      const card = h('div', 'people-card', panel);
      // Wave 41: faction portrait in a shared head row (img + text).
      const head = h('div', 'people-head', card);
      let portrait = portraitFor(currentDef.faction, contact.id);
      if (portrait && facesTaken.has(portrait.variant)) {
        const free = portrait.variant === 'a' ? 'b' : 'a';
        if (!facesTaken.has(free)) portrait = portraitVariant(currentDef.faction, free);
      }
      if (portrait) facesTaken.add(portrait.variant);
      if (portrait) {
        const img = h('img', 'people-portrait', head);
        img.src = portrait.src;
        img.alt = `${contact.name}, ${contact.role}`;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.width = 64;
        img.height = 64;
      }
      const headtext = h('div', 'people-headtext', head);
      h('div', 'people-name', headtext, contact.name);
      h('div', 'people-meta', headtext,
        `${contact.role} · trust ${Math.round(contact.trust)} · favors ${contact.favors}`);
      const recognition = recognitionLine(ctx, contact);
      if (recognition) h('div', 'people-recognition', card, `“${recognition}”`);
      // Wave 11: at a hermit keep a trusted pilot sees the comp honored.
      if (currentDef.hermit && isKeeper(contact) && contact.trust >= KEEPER_COMP_TRUST) {
        h('div', 'people-note', card, 'The keepers comp a trusted pilot — no scarcity markup at this dock.');
      }
      // Wave 16: keeper cards only, regardless of trust — the pilot
      // reviewing their own recorded marks at dock, never a clue id/text.
      if (isKeeper(contact) && chartNotes.length > 0) {
        const chart = h('div', 'people-chart', card);
        h('div', 'people-chart-title', chart, 'CHART MARKS — pages still waiting');
        for (const note of chartNotes) {
          h('div', 'people-chart-line', chart, `◇ ${note.lmName} — ${note.systemName}`);
        }
      }
      // Issue #239: say the price before the button that charges it — there
      // is none. This never replaces Ask around or any favor service.
      if (briefable.length > 0) {
        h('div', 'people-note', card,
          "Read this assignment's shuttle route and turnaround advice. 0 UU; no favor spent.");
      }
      const row = h('div', 'screen-btnrow people-actions', card);
      btn(row, 'Ask around', () => {
        // Wave 11: a keeper reads the ledger first — a recorded reading of
        // what still waits, before any rumor.
        // Issue #271: a live local hunt buys a fresher quarry sighting before
        // the ordinary rumor — the same static lane phrase the card carries,
        // 0 UU, no favor spent.
        ui.notice = (isKeeper(contact) ? keeperLedgerLine(ctx, contact) : null)
          ?? huntSightingLine(ctx, currentId)
          ?? rumorFor(ctx, contact)
          ?? 'Nothing new reaches the bar.';
        render();
      });
      if (isKeeper(contact)) {
        // Wave 11: a keeper's marker comps the yard — same session lifecycle
        // as the fence's locker call (reset in undock()).
        btn(row, 'Call in a favor', () => {
          if (contact.favors <= 0) {
            ui.notice = `${contact.name} spreads their hands. “You hold no marker with me.”`;
          } else if (spendFavor(ctx, contact)) {
            ui.keeperComp = true;
            ctx.station.keeperComp = true;
            ui.compNote = 'Comped by the keepers';
            ui.notice = `${contact.name} waves the yard off. “The keepers comp this dock. Mend your ship.”`;
          }
          render();
        });
      }
      if (contact.role === 'fence') {
        btn(row, 'Call in a favor', () => {
          if (spendFavor(ctx, contact)) {
            ui.fenceUnlocked = true;
            ctx.station.fenceUnlocked = true;
            ui.notice = `${contact.name} makes one call. The restricted locker will be... open to you, this visit.`;
          } else {
            ui.notice = `${contact.name} spreads their hands. “You hold no marker with me.”`;
          }
          render();
        });
        // Issue #317: the fence is the sell verb for restricted cargo — an
        // ordinary market sale at this dock. Only the player's own units count
        // (issue #177 consignment), and the row is absent with none to sell.
        const restrictedOwned = cargoSplit(
          ctx, 'restrictedComponents', holdUnits(ctx, 'restrictedComponents')).owned;
        if (restrictedOwned > 0) {
          btn(row, `Sell restricted cargo (${restrictedOwned})`, () => {
            tryTrade('restrictedComponents', restrictedOwned, false);
            render();
          });
        }
      }
      // Wave 26: a generated-system dockmaster's marker comps the yard — the
      // same session lifecycle as the keeper comp (reset in undock()), spoken
      // in the faction's FACTION_COMP voice. Keepers keep their own branch
      // above; the authored six fall through by id.
      if (!isKeeper(contact) && contact.role === 'dockmaster' && !AUTHORED_SYSTEMS[currentId]) {
        btn(row, 'Call in a favor', () => {
          if (contact.favors <= 0) {
            ui.notice = `${contact.name} spreads their hands. “You hold no marker with me.”`;
          } else if (spendFavor(ctx, contact)) {
            ui.keeperComp = true;
            ctx.station.keeperComp = true;
            ui.compNote = FACTION_COMP[currentDef.faction];
            ui.notice = `${contact.name} waves the yard off. “${ui.compNote}”`;
          }
          render();
        });
      }
      // Issue #239: one free route briefing per accepted assignment this dock
      // can speak for. The job id rides the label so two same-name postings
      // stay distinguishable and the established stationAction `expect` guard
      // fails closed on a changed or reordered row.
      for (const job of briefable) {
        const captured = {
          contact, job, contactId: contact.id, jobId: job.id, system: currentId,
          target: job.target, recordId: job.recordId,
          origin: job.originSystem, dest: job.destSystem,
        };
        btn(row, `Ask about ${job.target} (${job.id}) — free route briefing`, () => {
          // Resolve FIRST. A live card repaints normally; a stale one is inert
          // except for its notice, so it never re-enters the People builder.
          const brief = resolveShadowBriefing(captured);
          if (brief) {
            ui.notice = brief;
            render();
            return;
          }
          ui.notice = 'Cannot read that flight plan now.';
          showNoticeInPlace(ui.notice);
        });
      }
      renderFixerLaunder(h, btn, card, ctx, ui, currentId, contact, render);
    }
  }

  // ---- standing (faction epic progress for this dock's flag, wave 6) ----
  function cancelRestitutionPending() {
    if (!ui.restitutionPending && !ui.remoteRestitutionPending) return false;
    ui.restitutionPending = false;
    ui.remoteRestitutionPending = null;
    ui.notice = '';
    return true;
  }

  function confirmRestitutionPay() {
    if (ui.restitutionBusy) return;
    ui.restitutionBusy = true;
    try {
      const sysId = ctx.world.currentSystem;
      const result = applyRestitution(ctx, sysId);
      ui.restitutionPending = false;
      if (result.ok) {
        ui.notice = result.line;
        requestAutosave(ctx);
      } else if (result.reason === 'short') {
        ui.notice = 'Not enough UU.';
      } else {
        ui.notice = 'Restitution is not on offer.';
      }
    } finally {
      ui.restitutionBusy = false;
    }
    render();
  }

  function confirmRemoteRestitutionPay(targetFaction) {
    if (ui.remoteRestitutionBusy) return;
    ui.remoteRestitutionBusy = true;
    try {
      const sysId = ctx.world.currentSystem;
      const result = applyRemoteRestitution(ctx, sysId, targetFaction);
      ui.remoteRestitutionPending = null;
      if (result.ok) {
        ui.notice = result.line;
        // Issue #504: heal a previously standing-blocked plotted route if
        // lifting the lockout now opens a legal path, and refresh the local
        // war board so newly unlocked border targets return cleanly.
        const nav = ctx.world.nav;
        if (nav && nav.status === 'blocked' && typeof nav.dest === 'string' && nav.dest
          && findRoutePath(sysId, nav.dest, ctx.world.reputation)) {
          recalcOnLoad(ctx, { to: sysId });
        }
        syncWarJobs(ctx, sysId);
        requestAutosave(ctx);
      } else if (result.reason === 'short') {
        ui.notice = 'Not enough UU.';
      } else {
        ui.notice = 'Restitution is not on offer.';
      }
    } finally {
      ui.remoteRestitutionBusy = false;
    }
    render();
  }

  function renderEpics(panel) {
    const factionKey = currentDef.faction;
    const epic = Object.hasOwn(EPICS, factionKey) ? EPICS[factionKey] : null;
    h('div', 'screen-sub', panel, epic ? `STANDING — ${epic.name}` : 'STANDING');
    const fname = factionDisplayName(factionKey) || (typeof factionKey === 'string' ? factionKey : 'this dock');
    const rep = standingRead(ctx.world?.reputation, factionKey);
    const rank = rankFor(rep);
    h('div', 'screen-note', panel,
      `${fname}: ${rank.name} (${rep >= 0 ? '+' : ''}${Math.round(rep)})`);
    const next = nextStandingRung(rep);
    if (next) h('div', 'screen-note', panel, `Next: ${next.name} (${next.min})`);
    h('div', 'screen-sub', panel, 'LADDER');
    const ladder = standingLadderLines();
    for (let i = 0; i < ladder.length; i++) h('div', 'screen-note', panel, ladder[i]);
    const sysId = ctx.world.currentSystem;
    const dockFac = offendedFaction(sysId);
    if (dockFac && standingRead(ctx.world?.reputation, dockFac) < 0) {
      h('div', 'screen-sub', panel, 'RESTITUTION');
      if (ui.restitutionPending) {
        const box = h('div', 'shipyard-buy-row shipyard-confirm', panel);
        h('div', 'shipyard-buy-name', box, 'Pay restitution');
        h('div', 'shipyard-buy-meta', box, `${RESTITUTION_UU} UU · Confirm restitution`);
        btn(box, 'Confirm restitution', () => confirmRestitutionPay(), 'screen-btn screen-btn-warm');
        btn(box, 'Esc — Cancel', () => {
          cancelRestitutionPending();
          render();
        });
      } else if (restitutionOffered(ctx, sysId)) {
        h('div', 'screen-note', panel,
          `Pay ${RESTITUTION_UU} UU to return this dock's standing to 0.`);
        btn(panel, 'Pay restitution', () => {
          ui.remoteRestitutionPending = null;
          ui.restitutionPending = true;
          ui.notice = '';
          render();
        });
      } else if (restitutionShort(ctx, sysId)) {
        h('div', 'screen-note', panel, `Restitution ${RESTITUTION_UU} UU. Not enough UU.`);
      }
    }
    const lockedFacs = remoteRestitutionFactions(ctx, sysId);
    if (lockedFacs.length > 0) {
      h('div', 'screen-sub', panel, 'GATE-LOCKED RESTITUTION');
      h('div', 'screen-note', panel,
        `Post brokered restitution (${REMOTE_RESTITUTION_UU} UU) from this dock to lift inbound gate lockout (standing below ${JUMP_REFUSE_STANDING}).`);
      for (let i = 0; i < lockedFacs.length; i++) {
        const fac = lockedFacs[i];
        const facName = factionDisplayName(fac) || fac;
        const facRep = Math.round(standingRead(ctx.world?.reputation, fac));
        if (ui.remoteRestitutionPending === fac) {
          const box = h('div', 'shipyard-buy-row shipyard-confirm', panel);
          h('div', 'shipyard-buy-name', box, `Brokered restitution — ${facName}`);
          h('div', 'shipyard-buy-meta', box, `${REMOTE_RESTITUTION_UU} UU · Clears ${facName} (${facRep}) gate lockout`);
          btn(box, `Confirm brokered restitution — ${facName}`, () => confirmRemoteRestitutionPay(fac), 'screen-btn screen-btn-warm');
          btn(box, 'Esc — Cancel', () => {
            cancelRestitutionPending();
            render();
          });
        } else if (remoteRestitutionOffered(ctx, sysId, fac)) {
          btn(panel, `Wire restitution — ${facName} (${REMOTE_RESTITUTION_UU} UU)`, () => {
            ui.restitutionPending = false;
            ui.remoteRestitutionPending = fac;
            ui.notice = '';
            render();
          });
        } else if (remoteRestitutionShort(ctx, sysId, fac)) {
          h('div', 'screen-note', panel, `${facName} (${facRep}): brokered restitution ${REMOTE_RESTITUTION_UU} UU. Not enough UU.`);
        }
      }
    }
    h('div', 'screen-sub', panel, 'HOW STANDING MOVES');
    const moves = standingMoveNotes();
    for (let i = 0; i < moves.length; i++) h('div', 'screen-note', panel, moves[i]);
    try {
      if (typeof standingRemedialNotes === 'function') {
        const climb = standingRemedialNotes();
        if (Array.isArray(climb)) {
          for (let i = 0; i < climb.length; i++) {
            if (typeof climb[i] === 'string' && climb[i]) {
              h('div', 'screen-note', panel, climb[i]);
            }
          }
        }
      }
    } catch {
      // fail closed: Pay restitution + move/live notes stay
    }
    h('div', 'screen-sub', panel, 'LIVE CONSEQUENCES');
    const lives = standingLiveNotes();
    for (let i = 0; i < lives.length; i++) h('div', 'screen-note', panel, lives[i]);
    if (!epic) {
      h('div', 'screen-note', panel, 'No epic stages here.');
      return;
    }
    const achieved = ctx.world.epics?.[factionKey] ?? 0;
    const clues = ctx.world.mystery?.found?.length ?? 0;
    epic.stages.forEach((stage, i) => {
      const n = i + 1;
      if (n <= achieved) {
        h('div', 'screen-note', panel, `✓ ${stage.line}`);
      } else if (n === achieved + 1) {
        // Hint names the first UNMET requirement — capstones (wave 7) gate on
        // landmarks, mystery flags, credits, or fear, not just rank/echoes.
        const req = stage.requires;
        const mystery = ctx.world.mystery;
        let hint = 'Within reach';
        if (req.rankTier != null && rankFor(rep).tier < req.rankTier) hint = `Rank: ${rankNameForTier(req.rankTier)}`;
        else if (req.cluesFound != null && clues < req.cluesFound) hint = `Echoes found: ${clues}/${req.cluesFound}`;
        else if (req.landmarkVisited != null && (mystery?.visited?.indexOf(req.landmarkVisited) ?? -1) < 0) hint = 'A landmark waits to be witnessed';
        else if (req.converged === true && mystery?.converged !== true) hint = 'The mystery still calls';
        else if (req.deepened === true && mystery?.deepened !== true) hint = 'The mystery has a further rung';
        else if (req.credits != null && (ctx.world.credits ?? 0) < req.credits) hint = `Holdings: ${Math.floor(ctx.world.credits ?? 0)}/${req.credits} UU`;
        else if (req.fear != null && (ctx.world.fear ?? 0) < req.fear) hint = `Fear: ${ctx.world.fear ?? 0}/${req.fear}`;
        h('div', 'screen-note', panel, `→ NEXT — ${hint}`);
      } else {
        h('div', 'screen-note', panel, '··· locked');
      }
    });
    const fx = epicEffects(ctx, factionKey);
    const keys = Object.keys(fx);
    if (keys.length === 0) {
      h('div', 'screen-note', panel, 'No standing yet. The first stage is closer than it looks.');
    } else {
      h('div', 'screen-sub', panel, 'ACTIVE STANDING');
      for (const key of keys) {
        const line = epicEffectLine(key, fx[key]);
        if (line) h('div', 'screen-note', panel, line);
      }
    }
  }

  function renderLaunch(panel) {
    h('div', 'screen-sub', panel, 'LAUNCH');
    h('div', 'screen-note', panel, 'Berth clamps release on your word. The lane is yours.');
    btn(panel, '1 — Launch', () => undock(), 'screen-btn screen-btn-warm');
  }

  const RENDERERS = {
    market: renderMarket,
    jobs: renderJobs,
    bar: renderBar,
    feed: renderFeed,
    repair: renderRepair,
    outfitting: renderOutfitting,
    people: renderPeople,
    launch: renderLaunch,
    epics: renderEpics,
    shipyard: renderShipyard,
  };

  function renderShipyard(panel) {
    renderShipyardDesk(h, btn, panel, ctx, ui, render, { switchTab: switchDrydockTab });
  }

  let renderedView = null; // 'level:service' of the last render
  let renderedDrydockKey = '';
  let renderedJobsKey = '';

  function findJobsPolicy(root) {
    const kids = root?.children;
    if (!kids || kids.length === 0) return null;
    for (let i = 0; i < kids.length; i++) {
      const node = kids[i];
      if (!node) continue;
      const tag = (node.tagName || node.tag || '').toLowerCase();
      const cls = typeof node.className === 'string' && node.className
        ? node.className
        : (typeof node.cls === 'string' ? node.cls : '');
      if (tag === 'details' && cls.split(/\s+/).includes('jobs-policy')) return node;
    }
    return null;
  }

  function serializePanelChildren(root) {
    const kids = root?.children;
    if (!kids || kids.length === 0) return '';
    const out = [];
    const walk = (node) => {
      if (!node) return;
      const tag = (node.tagName || node.tag || '').toLowerCase();
      const cls = typeof node.className === 'string' && node.className
        ? node.className
        : (typeof node.cls === 'string' ? node.cls : '');
      const childList = node.children;
      const hasChildren = !!(childList && childList.length > 0);
      const text = hasChildren ? '' : (node.capture ? (node.text || '') : (node.textContent || ''));
      out.push(`${tag}|${cls}|${text}`);
      if (hasChildren) {
        for (let i = 0; i < childList.length; i++) walk(childList[i]);
      }
    };
    for (let i = 0; i < kids.length; i++) walk(kids[i]);
    return out.join('\n');
  }

  function jobsRefreshSignature() {
    const cap = captureView();
    return cap ? serializePanelChildren(cap.root) : '';
  }

  function collectScrollPreservers(root) {
    const out = [];
    if (!root) return out;
    const stack = [];
    const rootKids = root.children;
    if (rootKids && rootKids.length > 0) {
      for (let i = 0; i < rootKids.length; i++) stack.push(rootKids[i]);
    }
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node) continue;
      if (typeof node.getAttribute === 'function' && node.getAttribute('data-scroll-preserve')) {
        out.push(node);
      }
      const kids = node.children;
      if (kids && kids.length > 0) {
        for (let i = 0; i < kids.length; i++) stack.push(kids[i]);
      }
    }
    return out;
  }

  function drydockRefreshKey() {
    const locker = Array.isArray(ctx.world?.locker) ? ctx.world.locker : [];
    let lockerQty = 0;
    for (let i = 0; i < locker.length; i++) {
      const q = locker[i]?.qty;
      if (Number.isInteger(q)) lockerQty += q;
    }
    return [
      currentId,
      ui.level,
      ui.service || '',
      currentDrydockTabId() || '',
      ctx.world?.credits ?? 0,
      cargoUsed(ctx),
      ctx.cargoCapacity ?? 0,
      consignedHoldUnits(ctx),
      ctx.world?.shipName || '',
      ctx.world?.hangar?.mountedId || '',
      ctx.world?.hangar?.hulls?.length ?? 0,
      locker.length,
      lockerQty,
      Math.round(standingRead(ctx.world?.reputation, currentDef?.faction || '')),
      Math.round(ctx.player?.hull ?? 0),
      Math.round((ctx.player?.engine ?? 0) * 100),
      ctx.player?.chaffCharges ?? 0,
      ctx.world?.scanner ?? 0,
      ctx.world?.miningLaser ?? 0,
      ctx.world?.concealedMounts ? 1 : 0,
      ui.notice || '',
    ].join('|');
  }

  // Everything the docked player sees, built through the current h/btn
  // bindings. render() calls this with the DOM pair; stationDesk.peekView()
  // calls it with a capture pair (agent API v2). One builder, one truth.
  function buildPanel(panel) {
    const factionName = factionDisplayName(currentDef.faction) || currentDef.faction;
    const head = h('div', 'station-head', panel);
    h('div', 'station-title', head, currentDef.station.name.toUpperCase());
    h('div', 'station-faction', head, `${factionName.toUpperCase()} · BERTH 7`);
    h('div', 'station-ship', head,
      ctx.world.shipName ? `“${ctx.world.shipName}” made fast` : 'ship made fast');
    h('div', 'station-credits', head,
      `CREDITS ${ctx.world.credits} UU · HOLD ${cargoUsed(ctx)}/${ctx.cargoCapacity}${consignedHoldNote(ctx)}`);

    if (ui.level === 1 && ui.holdOpen) {
      const holdKey = holdKeyShortLabel(ctx);
      const back = h('div', 'station-back', panel);
      btn(back, '← Back to Dock Home (Esc)', () => {
        ui.holdPending = null;
        ui.holdOpen = false;
        ui.notice = '';
        render();
      });
      h('div', 'screen-sub', panel, 'SHIP HOLD & MANIFEST');
      renderHoldManifestBody(h, btn, panel, ctx, {
        docked: true,
        systemId: currentId,
        lockerAllowed: lockerAllowed(),
        fenceUnlocked: ui.fenceUnlocked === true,
        getPending: () => ui.holdPending,
        setPending: (next) => { ui.holdPending = next; },
        setNotice: (text) => { ui.notice = typeof text === 'string' ? text : ''; },
        onRedraw: () => render(),
      });
      h('div', 'screen-legend', panel, `Esc back to Dock Home · ${holdKey} close · B launch`);
    } else if (ui.level === 1) {
      const menu = h('div', 'station-menu', panel);
      const labels = ['Market', 'Jobs board', 'Bar', 'Feed & tend', 'Repair', 'Outfitting', 'People', 'Launch', 'Standing', 'Shipyard'];
      // Compact right-aligned status pills rendered via data-badge CSS ::after
      // so button.textContent and peekView() action labels remain untouched.
      const usedHold = cargoUsed(ctx);
      const jobsList = Array.isArray(ctx.world?.jobs) ? ctx.world.jobs : [];
      const activeJobs = jobsList.filter(j => j && j.state === 'accepted').length;
      const hullMax = Math.max(1, ctx.player?.hullMax || 100);
      const hullPct = Math.round(((ctx.player?.hull ?? hullMax) / hullMax) * 100);
      const isLiving = isLivingPlayerHull();
      const needsRepair = hullPct < 100
        || (ctx.player?.engine ?? 1) < (ctx.player?.engineMax ?? 1)
        || (isLiving && (ctx.bio?.wounds ?? 0) > 0.05);
      const hunger = ctx.bio?.hunger ?? 0;
      const mood = typeof ctx.bio?.mood === 'string' && ctx.bio.mood ? ctx.bio.mood.toUpperCase() : 'SERENE';
      const hullCount = Array.isArray(ctx.world?.hangar?.hulls) ? ctx.world.hangar.hulls.length : 1;
      const rescueHere = survivorUnitsForFaction(ctx, currentDef.faction);
      const prisonersHere = prisonerUnits(ctx, currentId);
      const trafficHere = currentDef.faction === 'gilded'
        ? trafficLots(ctx).reduce((sum, lot) => sum + lot.units, 0)
        : 0;
      let peopleBadge = null;
      if (currentDef.faction === 'gilded' && trafficHere > 0) {
        peopleBadge = rescueHere > 0
          ? { text: `Return · Transfer (${trafficHere})`, tone: 'warn' }
          : { text: `Transfer desk · ${trafficHere} aboard`, tone: 'warn' };
      } else if (rescueHere > 0 && prisonersHere > 0) {
        peopleBadge = { text: `Return ${rescueHere} · Prisoners ${prisonersHere}`, tone: 'good' };
      } else if (rescueHere > 0) {
        peopleBadge = { text: `Return · ${rescueHere} aboard`, tone: 'good' };
      } else if (prisonersHere > 0) {
        peopleBadge = { text: `Prisoners · ${prisonersHere} aboard`, tone: 'accent' };
      }
      const badges = {
        market: { text: `Hold ${usedHold}/${ctx.cargoCapacity}`, tone: usedHold > 0 ? 'good' : '' },
        jobs: { text: activeJobs > 0 ? `${activeJobs} active` : 'Postings', tone: activeJobs > 0 ? 'accent' : '' },
        feed: isLiving
          ? { text: hunger > 0.45 ? `${mood} · hungry` : mood, tone: hunger > 0.45 ? 'warn' : '' }
          : { text: 'Living hull only', tone: '' },
        repair: { text: needsRepair ? `${hullPct}% · service needed` : `${hullPct}% hull`, tone: needsRepair ? 'warn' : '' },
        ...(peopleBadge ? { people: peopleBadge } : {}),
        shipyard: { text: `${hullCount} ${hullCount === 1 ? 'hull' : 'hulls'}`, tone: '' },
        launch: { text: 'Esc / B', tone: '' },
      };
      DOCK_KEY_SERVICES.forEach((key, i) => {
        const hot = i === DOCK_KEY_SERVICES.length - 1 ? 0 : i + 1;
        const b = btn(menu, `${hot} — ${labels[i]}`, () => selectService(key),
          key === 'launch' ? 'screen-btn screen-btn-warm station-launch-btn' : 'screen-btn');
        const tag = badges[key];
        if (tag && typeof b?.setAttribute === 'function') {
          b.setAttribute('data-badge', tag.text);
          if (tag.tone) b.setAttribute('data-badge-tone', tag.tone);
        }
      });
      // Issue #449: direct Ship Hold / Manifest access from Dock Home without
      // adding an 11th dock digit (DOCK_KEY_SERVICES stays frozen at 1-9, 0)
      // and placed after the 10 service buttons so cap.buttons[0..9] stay stable.
      const holdKey = holdKeyShortLabel(ctx);
      const holdBar = h('div', 'station-hold-bar', panel);
      const holdBtn = btn(holdBar, `Ship Hold / Manifest (${holdKey})`, () => {
        ui.justDocked = false;
        ui.holdOpen = true;
        ui.holdPending = null;
        ui.notice = '';
        render();
      }, 'screen-btn station-hold-btn');
      if (typeof holdBtn?.setAttribute === 'function') {
        const brigCap = prisonerHandoverRates(ctx).brigCapacity;
        const holdBadge = usedHold > 0
          ? (brigCap > 0 ? `${usedHold}/${ctx.cargoCapacity} · Brig ${brigCap}` : `${usedHold}/${ctx.cargoCapacity} aboard`)
          : 'Empty';
        holdBtn.setAttribute('data-badge', holdBadge);
        holdBtn.setAttribute('data-hold-trigger', '1');
        if (usedHold > 0) holdBtn.setAttribute('data-badge-tone', 'good');
      }
      // Rank surface: how this dock's faction reads you right now (§12.x).
      const rep = standingRead(ctx.world?.reputation, currentDef.faction);
      h('div', 'station-rank', panel,
        `${factionName}: ${rankFor(rep).name} (${rep >= 0 ? '+' : ''}${Math.round(rep)} rep)`);
      const next = nextStandingRung(rep);
      if (next) h('div', 'station-rank', panel, `Next: ${next.name} (${next.min})`);
      renderRescue(panel);
      h('div', 'screen-legend', panel, `1-9, 0 select service · ${holdKey} hold manifest · Esc/B launch`);
    } else {
      const back = h('div', 'station-back', panel);
      btn(back, '← Back (Esc)', () => {
        ui.trafficPending = null;
        ui.dataPending = null;
        ui.launderPending = null;
        ui.outfitPending = null;
        ui.graftPending = null;
        ui.trainPending = null;
        ui.renamePendingId = null;
        ui.restitutionPending = false;
        ui.remoteRestitutionPending = null;
        ui.giftPending = false;
        ui.seedPending = false;
        ui.level = 1; ui.service = null; ui.notice = ''; render();
        flushDisconnectedPreviews();
      });
      RENDERERS[ui.service](panel);
      h('div', 'screen-legend', panel, 'Esc back · Esc again / B launch');
    }

    if (ui.notice) {
      const note = h('div', 'station-notice', panel, ui.notice);
      if (typeof note.setAttribute === 'function' && ui.notice !== ui.bulk?.receipt) note.setAttribute('aria-live', 'polite');
    }
  }

  /**
   * Issue #239: show a refusal on the panel already on screen, WITHOUT a
   * rebuild.
   *
   * A stale briefing card must be inert except for its notice. The ordinary
   * path for that is `render()`, but a People rebuild re-resolves the roster
   * through `contactsForSystem`, which repairs a replacement row's banked
   * favors — an economy write on a path whose whole contract is that it
   * writes nothing. So the refusal updates only the footer notice node of the
   * panel this desk already owns, in place.
   *
   * Native DOM on purpose: the node belongs to the live rendered panel, not
   * to the `h`/`btn` capture harness. It therefore refuses to touch anything
   * while a capture is running, while undocked, while the overlay is closed,
   * or with no panel of its own — the API receipt still carries `ui.notice`
   * from `perform()` in every one of those cases. Global `contactsForSystem`
   * and ordinary `render()` semantics are untouched.
   */
  function showNoticeInPlace(text) {
    if (h !== hDom || btn !== btnDom) return; // a capture pass owns the builders
    if (!ctx.flags.docked || !ui.open) return;
    const panel = renderedPanel;
    if (!panel || typeof panel.appendChild !== 'function') return;
    const kids = panel.children;
    let note = null;
    for (let i = (kids?.length ?? 0) - 1; i >= 0; i--) {
      if (kids[i]?.className === 'station-notice') { note = kids[i]; break; }
    }
    if (!note) {
      note = document.createElement('div');
      note.className = 'station-notice';
      panel.appendChild(note); // the same footer position buildPanel uses
    }
    note.textContent = text;
    if (typeof note.setAttribute === 'function') note.setAttribute('aria-live', 'polite');
  }

  function render() {
    // The panel is the scroller (screens.css .screen-panel overflow-y:auto)
    // and the 1 s docked refresh rebuilds it from scratch — carry scrollTop
    // across the rebuild or the board snaps to the top mid-scroll. Only
    // same-view rebuilds restore: navigation (Back / service select / Drydock
    // sub-tab switch) resets to the top as expected.
    const subView = ui.level === 2
      ? (ui.service === 'jobs' ? currentJobsTabId() : (currentDrydockTabId() || ''))
      : '';
    const view = `${ui.level}:${ui.service}:${ui.holdOpen ? 'hold' : ''}:${subView}`;
    // This rebuild replaces any pressed node, so a held activation is already
    // over: drop the hold instead of letting it wedge the periodic refresh.
    releaseBulkHold();
    releaseDrydockHold();
    releaseJobsPress();
    if (ui.service !== 'market' || !ctx.flags.docked) ui.bulk = null;
    const focused = document.activeElement;
    const focusId = focused?.id?.startsWith('market-bulk-') || focused?.id === 'market-memory-toggle' ? focused.id : null;
    const range = focused?.id === 'market-bulk-quantity'
      ? [focused.selectionStart, focused.selectionEnd, focused.selectionDirection] : null;
    const oldPanel = renderedPanel;
    const sameView = !!oldPanel && renderedView === view;
    const scrollY = sameView && Number.isFinite(oldPanel.scrollTop) ? oldPanel.scrollTop : 0;
    const nestedScrolls = new Map();
    if (sameView) {
      for (const el of collectScrollPreservers(oldPanel)) {
        const key = el.getAttribute('data-scroll-preserve');
        nestedScrolls.set(key, {
          scrollTop: Number.isFinite(el.scrollTop) ? el.scrollTop : 0,
          context: el.getAttribute?.('data-scroll-context') || '',
        });
      }
    }
    const panelAttached = !!oldPanel && (oldPanel.parentNode === overlay || oldPanel.parent === overlay);
    const reuseJobsPanel = sameView && panelAttached && ui.level === 2 && ui.service === 'jobs';
    let panel;
    if (reuseJobsPanel) {
      // Keep the Jobs Board scroll container mounted in overlay on same-view
      // updates so Chromium never tears down its scroll node or scrollbar.
      const prevPolicyOpen = !!findJobsPolicy(oldPanel)?.open;
      const frag = document.createDocumentFragment();
      buildPanel(frag);
      if (prevPolicyOpen) {
        const nextPolicy = findJobsPolicy(frag);
        if (nextPolicy) {
          nextPolicy.open = true;
          nextPolicy.setAttribute?.('open', '');
        }
      }
      if (typeof oldPanel.replaceChildren === 'function') {
        oldPanel.replaceChildren(frag);
      } else {
        oldPanel.textContent = '';
        while (frag.children.length > 0) oldPanel.appendChild(frag.children.shift());
      }
      panel = oldPanel;
      renderedPanel = panel;
    } else {
      oldPanel?.remove();
      const wideDrydock = ui.level === 2 && ui.service === 'outfitting';
      panel = h('div', wideDrydock ? 'screen-panel station-panel drydock-panel-wide' : 'screen-panel station-panel', overlay);
      renderedPanel = panel;
      buildPanel(panel);
    }
    if (ui.level !== 2 || (ui.service !== 'shipyard' && ui.service !== 'outfitting')) {
      flushDisconnectedPreviews();
    }
    if (focusId && renderedView === view) {
      const target = document.getElementById(focusId);
      target?.focus({ preventScroll: true });
      if (range && typeof target?.setSelectionRange === 'function') target.setSelectionRange(...range);
    }
    if (panel.scrollTop !== scrollY) panel.scrollTop = scrollY; // after content: clamped against the new scrollHeight
    if (nestedScrolls.size > 0) {
      for (const el of collectScrollPreservers(panel)) {
        const key = el.getAttribute('data-scroll-preserve');
        const saved = nestedScrolls.get(key);
        if (!saved) continue;
        const nextCtx = el.getAttribute?.('data-scroll-context') || '';
        if (saved.context === nextCtx) el.scrollTop = saved.scrollTop;
      }
    }
    renderedView = view;
    renderedDrydockKey = (ui.level === 2 && (ui.service === 'outfitting' || ui.service === 'shipyard'))
      ? drydockRefreshKey()
      : '';
    renderedJobsKey = (ui.level === 2 && ui.service === 'jobs')
      ? serializePanelChildren(panel)
      : '';
  }

  // ---- Agent API v2: structured view capture + player-closure dispatch ----
  // Capture nodes are plain JSON-ish objects; onClick is the exact closure a
  // player click would run. Nothing here mutates state except what the real
  // view builders already mutate during an ordinary render().
  function makeCapture() {
    const buttons = [];
    const hCap = (tag, cls, parent, text) => {
      const node = {
        capture: true,
        tag: typeof tag === 'string' ? tag : '',
        cls: typeof cls === 'string' ? cls : '',
        text: text === undefined ? '' : String(text),
        children: [],
      };
      if (parent && Array.isArray(parent.children)) parent.children.push(node);
      return node;
    };
    const btnCap = (parent, label, onClick, cls = 'screen-btn') => {
      const node = hCap('button', cls, parent, label);
      node.onClick = onClick;
      node.actionIndex = buttons.length;
      buttons.push(node);
      return node;
    };
    const root = hCap('div', 'screen-panel station-panel', null);
    return { h: hCap, btn: btnCap, root, buttons };
  }

  /** Run buildPanel against the capture harness. null when not docked. */
  function captureView() {
    if (!ctx.flags.docked || !ui.open) return null;
    const cap = makeCapture();
    const savedH = h;
    const savedBtn = btn;
    h = cap.h;
    btn = cap.btn;
    try {
      buildPanel(cap.root);
    } catch {
      /* a view that cannot build captures as empty — never throw */
    } finally {
      h = savedH;
      btn = savedBtn;
    }
    return cap;
  }

  const VIEW_ROW_CAP = 120;
  const VIEW_TEXT_CAP = 240;

  function viewText(value) {
    const s = typeof value === 'string' ? value : '';
    return s.length > VIEW_TEXT_CAP ? s.slice(0, VIEW_TEXT_CAP) : s;
  }

  /** Flatten a capture tree into bounded JSON rows + the button table. */
  function viewRows(cap) {
    const rows = [];
    const walk = (node, depth) => {
      if (!node || rows.length >= VIEW_ROW_CAP) return;
      if (node.text) {
        rows.push({
          depth,
          tag: node.tag,
          cls: viewText(node.cls),
          text: viewText(node.text),
          action: Number.isInteger(node.actionIndex) ? node.actionIndex : null,
          ...(typeof node.commodity === 'string' && Object.hasOwn(COMMODITIES, node.commodity)
            ? { commodity: node.commodity } : {}),
          ...(Number.isInteger(node.hold) && node.hold >= 0
            ? { hold: node.hold, units: node.hold } : {}),
          ...(Number.isInteger(node.holdOwned) && node.holdOwned >= 0
            ? { holdOwned: node.holdOwned } : {}),
        });
      }
      const kids = node.children;
      for (let i = 0; i < kids.length && rows.length < VIEW_ROW_CAP; i++) {
        walk(kids[i], depth + 1);
      }
    };
    const kids = cap.root.children;
    for (let i = 0; i < kids.length && rows.length < VIEW_ROW_CAP; i++) walk(kids[i], 0);
    return rows;
  }

  /** Structured view of the current docked panel. Session-only; never throws. */
  function peekView() {
    try {
      const cap = captureView();
      if (!cap) return null;
      const actions = [];
      for (let i = 0; i < cap.buttons.length; i++) {
        const node = cap.buttons[i];
        actions.push({ n: i, label: viewText(node.text),
          ...(typeof node.commodity === 'string' && Object.hasOwn(COMMODITIES, node.commodity)
            ? { commodity: node.commodity } : {}),
          ...(Number.isInteger(node.hold) && node.hold >= 0
            ? { hold: node.hold } : {}),
        });
      }
      return {
        level: ui.level === 2 ? 2 : 1,
        service: typeof ui.service === 'string' && ui.service ? ui.service : null,
        notice: viewText(ui.notice),
        pending: !!(
          ui.seedPending || ui.giftPending || ui.restitutionPending || ui.remoteRestitutionPending
          || ui.outfitPending || ui.graftPending || ui.trainPending || ui.yardPending
          || ui.sellPending || ui.claimPending || ui.trafficPending || ui.dataPending || ui.launderPending
          || ui.holdPending
        ),
        rows: viewRows(cap),
        actions,
      };
    } catch {
      return null;
    }
  }

  // Notices that mean the click changed nothing. Everything else is reported
  // as accepted with the player-visible notice echoed back.
  const PERFORM_REFUSALS = Object.freeze([
    // Issue #317: the People-desk fence sell row is the only perform() path
    // that can reach tryTrade's gate refusal while the locker is closed (the
    // market row buttons are not rendered then). Classify it honestly instead
    // of reporting a refused sale as accepted; deskNoticeToken already maps
    // this prefix to 'restricted' for act('trade').
    { re: /^“Not while the Compact watches/, token: 'restricted' },
    { re: /^Trade quantity must/, token: 'bad-args' },
    { re: /^Not enough UU/, token: 'uu' },
    { re: /^Hold is full/, token: 'hold' },
    { re: /^Consigned ferry cargo cannot/, token: 'hold' },
    { re: /^No .+ in the hold/, token: 'hold' },
    { re: /^No room/, token: 'hold' },
    { re: /^That posting is not valid/, token: 'not-offered' },
    { re: /^Dock first/, token: 'no-service' },
    { re: /no longer on the board/, token: 'not-offered' },
    { re: /no longer in the hold/, token: 'not-offered' },
    { re: /^No sale/, token: 'not-offered' },
    { re: /already (installed|fitted|mounted|maxed)/, token: 'unavailable' },
    { re: /maxed out/, token: 'unavailable' },
    { re: /needs the .+ first/, token: 'unavailable' },
    { re: /no (launcher|turret) hardpoint/, token: 'unavailable' },
    { re: /^She is sated/, token: 'unavailable' },
    { re: /^No wounds to tend/, token: 'unavailable' },
    { re: /whole on every channel/, token: 'unavailable' },
    { re: /will not take them/, token: 'unavailable' },
    { re: /hold no marker/, token: 'unavailable' },
    { re: /^Restitution is not on offer/, token: 'not-offered' },
    { re: /^Gate passage to .+ is refused/, token: 'jumpRefused' },
    { re: /^That control is not on the panel/, token: 'not-offered' },
    { re: /^(Cannot|Can't) /, token: 'unavailable' },
    { re: /papers are already in flight/i, token: 'busy' },
    { re: /^Launch held/, token: 'blocked' },
    { re: /^Power overloaded|^Reactor MW exceeded/, token: 'over-power' },
    { re: /^Standing too low/, token: 'standing' },
    { re: /^All magazines are already full/, token: 'unavailable' },
    { re: /^Core sockets cannot be cleared/, token: 'bad-args' },
    { re: /^Preset \d* is empty/, token: 'not-offered' },
    { re: /^This dock has no yard buyer/, token: 'not-offered' },
  ]);

  function performResult(noticeBefore) {
    const notice = typeof ui.notice === 'string' ? ui.notice : '';
    for (let i = 0; i < PERFORM_REFUSALS.length; i++) {
      const rule = PERFORM_REFUSALS[i];
      if (rule.re.test(notice)) return { ok: false, notice, token: rule.token };
    }
    return { ok: true, notice, changed: notice !== noticeBefore };
  }

  /**
   * Click the n-th button of the CURRENT view through its own player closure.
   * Re-captures the view first (live state, like the 1 s refresh), and when
   * `expect` is given the captured label must match exactly — a stale plan
   * fails closed instead of clicking the wrong row.
   */
  function perform(spec) {
    const bag = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : {};
    const n = Object.hasOwn(bag, 'n') ? bag.n : undefined;
    if (!Number.isInteger(n) || n < 0) return { ok: false, notice: '', token: 'bad-args' };
    const cap = captureView();
    if (!cap) return { ok: false, notice: 'Dock first.', token: 'no-service' };
    const node = cap.buttons[n];
    if (!node || typeof node.onClick !== 'function') {
      return { ok: false, notice: 'That control is not on the panel.', token: 'not-offered' };
    }
    if (Object.hasOwn(bag, 'expect') && bag.expect !== undefined) {
      const want = typeof bag.expect === 'string' ? bag.expect : '';
      if (!want || node.text !== want) return { ok: false, notice: '', token: 'stale', label: node.text };
    }
    const before = typeof ui.notice === 'string' ? ui.notice : '';
    try {
      node.onClick();
    } catch {
      return { ok: false, notice: '', token: 'refuse' };
    }
    return performResult(before);
  }

  function pinDockedSystem() {
    if (!ctx.flags.docked || !currentId || !ctx.systems?.[currentId]) return;
    if (ctx.world.currentSystem !== currentId) ctx.world.currentSystem = currentId;
  }

  function selectService(key) {
    // Launch is a departure, not a pane. Hand the caller the berth's real
    // verdict: swallowing it let the agent API report a success while the
    // ship was still docked (issue #65 QA).
    if (key === 'launch') return undock();
    if (!ctx.flags.docked) return;
    pinDockedSystem();
    // A deliberate board visit posts fresh quotes; passive refreshes must keep
    // the offer the player read until it is accepted or they leave this view.
    if (key === 'jobs') displayedHaulQuotes.clear();
    ui.level = 2;
    ui.service = key;
    ui.holdOpen = false;
    ui.holdPending = null;
    ui.notice = '';
    ui.trafficPending = null;
    ui.dataPending = null;
    ui.launderPending = null;
    ui.outfitPending = null;
    ui.graftPending = null;
    ui.trainPending = null;
    ui.renamePendingId = null;
    ui.restitutionPending = false;
    ui.remoteRestitutionPending = null;
    ui.giftPending = false;
    ui.seedPending = false;
    if (key === 'market' && !ui.bulk) editBulk();
    if (key !== 'market') ui.bulk = null;
    if (key === 'shipyard') setShipyardPane(ui, SHIPYARD_PANE_HANGAR);
    if (key === 'outfitting') {
      const d = ensureDrydockState(ctx, ui);
      if (d) d.tab = 'outfit';
    }
    ui.jobsTab = JOBS_TAB_BOARD;
    renderedJobsKey = '';
    resetJobsHold();
    render();
  }

  function dock() {
    // Berth takes the ship NOW (issue #65): the flight owner kills velocity /
    // speed / drift / realign and the input owner drops every held key and
    // pending pulse, both synchronously, so the hull is parked without waiting
    // on the next ship.js update. Same-tick dock → undock is therefore safe.
    applyBerthFlight(ctx, null);
    applyBerthInput(ctx, 'dock');
    ctx.holdManifest?.close?.();
    ctx.flags.docked = true;
    // Issue #371: berth umbilical restores regenerating shield layers (screen
    // & shell) on dock so a ship berthing right after an ambush does not get
    // billed 97+ UU for unregenerated shields or see phantom station-to-station
    // quote disparities for identical hull/engine damage.
    if (ctx.player) {
      if (Number.isFinite(ctx.player.screenMax) && Number.isFinite(ctx.player.screen) && ctx.player.screen < ctx.player.screenMax) {
        ctx.player.screen = ctx.player.screenMax;
      }
      if (Number.isFinite(ctx.player.shellMax) && Number.isFinite(ctx.player.shell) && ctx.player.shell < ctx.player.shellMax) {
        ctx.player.shell = ctx.player.shellMax;
      }
      restockChaff(ctx);
    }
    ensureArrivalHold(ctx);
    displayedHaulQuotes.clear(); // no quote from an earlier berth visit
    ui.open = true;
    ui.bulk = null;
    if (!bulkStatus.parentNode) overlay.appendChild(bulkStatus);
    ui.level = 1;
    ui.service = null;
    ui.holdOpen = false;
    ui.holdPending = null;
    ui.notice = '';
    ui.trafficPending = null;
    ui.trafficBusy = false;
    ui.dataPending = null;
    ui.dataBusy = false;
    ui.launderPending = null;
    ui.launderBusy = false;
    ui.outfitPending = null;
    ui.graftPending = null;
    ui.trainPending = null;
    ui.restitutionPending = false;
    ui.remoteRestitutionPending = null;
    ui.remoteRestitutionBusy = false;
    ui.giftPending = false;
    ui.giftBusy = false;
    ui.seedPending = false;
    ui.seedBusy = false;
    ui.uniqueHaulPaid = false;
    ui.arrivalNotices = new Set(); // issue 182: one arrival line per row per berth
    ui.justDocked = true;
    // Issue #480: settle eligible contracts synchronously inside dock() and
    // reset the 0.5 s throttle so fast dock->undock cycles and immediate desk
    // opens (Market/Outfitting/Shipyard) always observe post-settlement credits,
    // cargo, standing, and autosave state without mid-transaction jumps.
    jobTick = 0;
    setShipyardPane(ui, SHIPYARD_PANE_HANGAR);
    ui.jobsTab = JOBS_TAB_BOARD;
    resetShipyardSale(ui);
    renderedDrydockKey = '';
    renderedJobsKey = '';
    releaseDrydockHold();
    resetJobsHold();
    resetDrydockState(ui);
    ui.renamePendingId = null;
    overlay.style.display = 'flex';
    // Issue #393: a finished patrol contract re-offers on the next dock visit
    // so a multi-hour mercenary career can keep patrolling the lanes.
    syncJobHandles(ctx);
    const donePatrol = persistJobById(ctx.world.jobs, 'patrol-lane');
    if (donePatrol && donePatrol.state === 'done') {
      reofferPatrolHandles(ctx.world.jobs);
    }
    ctx.emit('docked');
    tickDeliveryJobs(ctx, ui, null);
    // Issue #159: a claimed hull settles only by the player's choice. The
    // berth opens the shipyard desk on the Claimed hulls pane so the ledger
    // is in front of the pilot; nothing on it moves until a verb is confirmed.
    try {
      const claimed = claimedHullsOf(ctx.world).length;
      if (claimed > 0) {
        pinDockedSystem();
        ui.level = 2;
        ui.service = 'shipyard';
        setShipyardPane(ui, SHIPYARD_PANE_HANGAR);
        ui.notice = claimedDockNotice(claimed);
      }
    } catch { /* the berth never fails on the ledger */ }
    render();
  }

  /**
   * Launch (issue #65). One departure path for the panel, the keys, and the
   * agent API. Every refusal is atomic: the plan is computed and the release
   * pose is placed BEFORE any berth state moves, so a held launch leaves the
   * berth, the per-visit grants, the ship's motion, and the pilot's controls
   * exactly as they were — the only change is an actionable notice.
   *
   * Returns { ok, token, notice } for the agent API; the UI paths ignore it
   * and read ui.notice.
   */
  function hold(token, blocker, detail) {
    const notice = launchBlockedLine(token, blocker, detail);
    ui.notice = notice;
    render();
    ctx.emit('commLine', { text: notice });
    return { ok: false, token: token === 'no-service' ? 'no-service' : 'blocked', notice };
  }

  /**
   * Issue #105: a hull camped in the departure lane held the berth forever and
   * the notice would not even say whose hull it was. The refused plan carries
   * the live blocker's identity and its current range, and — for an active
   * pirate or ace — security asks the NPC owner to move it out of the lane with
   * ordinary flight. Nothing here launches, moves the player, or fires: the
   * retry still has to pass the whole clearance planner on its own merits.
   *
   * Returns the detail the hold line states. `security` is only true when the
   * owner really accepted, so the line never promises a physics outcome.
   */
  function laneHoldDetail(plan) {
    const detail = {
      name: typeof plan.blockerName === 'string' ? plan.blockerName : '',
      range: Number.isFinite(plan.blockerRange) ? plan.blockerRange : -1,
      security: false,
    };
    if (plan.blocker !== 'ship' || !detail.name || detail.range < 0) return detail;
    let answer = null;
    try {
      answer = requestLaneClearance(ctx, plan.blockerId, plan);
    } catch {
      answer = null;
    }
    if (!answer || answer.ok !== true) return detail;
    detail.security = true;
    if (answer.hail === true) {
      const dock = stripControlChars(
        (ctx.station && typeof ctx.station.name === 'string' && ctx.station.name) || 'Station',
      ).slice(0, NAME_MAX);
      ctx.emit('commLine', {
        text: `${detail.name}, you are fouling a berth departure lane. Clear it now.`,
        from: `${dock} security`,
      });
    }
    return detail;
  }

  function undock() {
    let plan = null;
    try {
      plan = planLaunch(ctx);
    } catch {
      return hold('no-service', '');
    }
    if (!plan || plan.ok !== true) {
      if (plan && plan.token !== 'no-service') return hold('blocked', plan.blocker, laneHoldDetail(plan));
      return hold(plan && plan.token === 'no-service' ? 'no-service' : 'blocked', plan && plan.blocker);
    }
    // Both owners must succeed. planLaunch already refused when either hook
    // was missing for this ctx; a late failure still holds the berth rather
    // than releasing a ship nobody placed.
    // Input first: neutralizing latches on a parked ship changes nothing the
    // player can observe from inside the berth, so a flight failure after it
    // still leaves a berth that behaves exactly as it did.
    if (!applyBerthInput(ctx, 'launch')) return hold('no-service', '');
    if (!applyBerthFlight(ctx, plan)) return hold('no-service', '');

    ctx.flags.docked = false;
    // Phase 3 (#443): refresh mass/drive flight envelope on departure so any
    // cargo bought/sold/jettisoned at berth takes effect immediately.
    if (ctx.player?.classKey) applyFlightEnvelope(ctx, ctx.player.classKey);
    // Issue 219: launching keeps the system-arrival manifest.
    displayedHaulQuotes.clear();
    ui.open = false;
    ui.service = null;
    ui.holdOpen = false;
    ui.holdPending = null;
    ui.bulk = null;
    bulkStatus.textContent = '';
    // Only a launch that actually happened clears the held line. A hold above
    // returns before this point and keeps its notice; leaving a stale hold here
    // made a successful retry read back as a refusal (issue #65 QA).
    ui.notice = '';
    ui.fenceUnlocked = false; // the fence's call only covers this berth visit
    ctx.station.fenceUnlocked = false;
    ui.keeperComp = false; // the keepers' comp only covers this berth visit
    ctx.station.keeperComp = false;
    ui.compNote = null; // the comp's voice only covers this berth visit (wave 26)
    ui.trafficPending = null;
    ui.trafficBusy = false;
    ui.dataPending = null;
    ui.dataBusy = false;
    ui.launderPending = null;
    ui.launderBusy = false;
    ui.outfitPending = null;
    ui.graftPending = null;
    ui.trainPending = null;
    ui.restitutionPending = false;
    ui.remoteRestitutionPending = null;
    ui.remoteRestitutionBusy = false;
    ui.giftPending = false;
    ui.giftBusy = false;
    ui.seedPending = false;
    ui.seedBusy = false;
    ui.renamePendingId = null;
    ui.jobsTab = JOBS_TAB_BOARD;
    renderedDrydockKey = '';
    renderedJobsKey = '';
    releaseDrydockHold();
    resetJobsHold();
    resetDrydockState(ui);
    overlay.style.display = 'none';
    overlay.textContent = '';
    renderedPanel = null;
    renderedView = null;
    flushDisconnectedPreviews();
    ctx.emit('undocked');
    return { ok: true, token: '', notice: '' };
  }

  // UI-level keyboard (menu chrome — never writes ctx.input).
  window.addEventListener('keydown', (e) => {
    if (!ui.open) return;
    if (guideOwnsScreen(ctx) || settingsOwnsScreen() || ctx.settingsApi?.isOpen?.() === true) return;
    const code = decodeKeyCode(e);
    const native = node => node && (/^(INPUT|SELECT|TEXTAREA)$/.test(node.tagName) || node.isContentEditable
      || (node.tagName === 'BUTTON' && node.id?.startsWith('market-bulk-')));
    const focused = document.activeElement;
    if (native(e.target) || native(focused)) {
      if (e.repeat && (code === 'Enter' || code === 'Space')
        && (focused?.id?.startsWith('market-bulk-') || e.target?.id?.startsWith('market-bulk-'))) e.preventDefault();
      if (code === 'Escape' && (focused?.id?.startsWith('market-bulk-') || e.target?.id?.startsWith('market-bulk-'))) {
        e.preventDefault();
        if (ui.bulk) ui.bulk.ready = false;
        bulkNotice('Bulk preview cancelled.');
        render();
        focusBulk('market-bulk-heading');
      }
      return;
    }
    const holdCode = codeOf(ctx, 'hold') || 'KeyI';
    if (!e.repeat && code === holdCode) {
      ui.justDocked = false;
      if (ui.level === 1 && ui.holdOpen) {
        ui.holdOpen = false;
        ui.holdPending = null;
        ui.notice = '';
        render();
        return;
      }
      ui.trafficPending = null;
      ui.dataPending = null;
      ui.launderPending = null;
      ui.outfitPending = null;
      ui.graftPending = null;
      ui.trainPending = null;
      ui.renamePendingId = null;
      ui.restitutionPending = false;
      ui.remoteRestitutionPending = null;
      ui.giftPending = false;
      ui.seedPending = false;
      ui.level = 1;
      ui.service = null;
      ui.holdOpen = true;
      ui.holdPending = null;
      ui.notice = '';
      render();
      flushDisconnectedPreviews();
      return;
    }
    if (ui.level === 1 && ui.holdOpen) {
      if (code === 'Escape') {
        if (ui.holdPending) {
          ui.holdPending = null;
          ui.notice = '';
          render();
          return;
        }
        ui.holdOpen = false;
        ui.notice = '';
        render();
        return;
      }
      if (code === 'KeyB') { undock(); return; }
      return;
    }
    if (ui.level === 1) {
      if (code === 'Escape') {
        if (ui.justDocked) { ui.justDocked = false; return; }
        undock();
        return;
      }
      if (code === 'KeyB') { undock(); return; }
      ui.justDocked = false;
      if (code === 'KeyY') { selectService('shipyard'); return; }
      if (code.startsWith('Digit')) {
        const d = Number(code.slice(5));
        if (d === 0) {
          selectService(DOCK_KEY_SERVICES[DOCK_KEY_SERVICES.length - 1]);
          return;
        }
        const i = d - 1;
        if (i >= 0 && i < DOCK_KEY_SERVICES.length) selectService(DOCK_KEY_SERVICES[i]);
      }
      return;
    }
    // level 2
    if (code === 'Escape') {
      if (ui.service === 'shipyard' && (cancelRenamePending(ui) || cancelGraftPending(ui) || cancelYardPending(ui) || cancelTrainPending(ui) || cancelSellPending(ui) || cancelClaimPending(ui))) { render(); return; }
      if (ui.service === 'people' && (cancelGiftPending() || cancelTrafficPending(ui) || cancelLaunderPending(ui))) { render(); return; }
      if (ui.service === 'market' && (cancelSeedPending() || cancelDataPending(ui))) { render(); return; }
      if (ui.service === 'outfitting' && (cancelOutfitPending(ui) || discardDrydockDraft(ctx, ui))) { render(); return; }
      if (ui.service === 'epics' && cancelRestitutionPending()) { render(); return; }
      ui.trafficPending = null;
      ui.dataPending = null;
      ui.launderPending = null;
      ui.outfitPending = null;
      ui.graftPending = null;
      ui.trainPending = null;
      ui.renamePendingId = null;
      ui.restitutionPending = false;
      ui.remoteRestitutionPending = null;
      ui.giftPending = false;
      ui.seedPending = false;
      ui.level = 1; ui.service = null; ui.notice = ''; render();
      flushDisconnectedPreviews();
      return;
    }
    if (code === 'KeyB') { undock(); return; }
    // Unified Drydock 4-tab keyboard navigation (Alt+1..4 or [ / ])
    if (ui.service === 'shipyard' || ui.service === 'outfitting') {
      if (e.altKey && code.startsWith('Digit')) {
        const dTab = Number(code.slice(5));
        if (dTab >= 1 && dTab <= DRYDOCK_TABS.length) {
          e.preventDefault();
          switchDrydockTab(DRYDOCK_TABS[dTab - 1].id);
          return;
        }
      }
      if (code === 'BracketLeft' || code === 'BracketRight') {
        const cur = currentDrydockTabId();
        const curIdx = DRYDOCK_TABS.findIndex((t) => t.id === cur);
        if (curIdx >= 0) {
          const step = code === 'BracketRight' ? 1 : -1;
          const next = DRYDOCK_TABS[(curIdx + step + DRYDOCK_TABS.length) % DRYDOCK_TABS.length];
          e.preventDefault();
          switchDrydockTab(next.id);
          return;
        }
      }
    }
    if (ui.service === 'market') {
      if (code === 'Digit1' && isMarketSeedVisible(ctx) && !ui.seedPending) {
        armSeedPapers();
        render();
        return;
      }
      if (code === 'ArrowUp') { ui.marketSel = (ui.marketSel + COMMODITY_KEYS.length - 1) % COMMODITY_KEYS.length; editBulk(); render(); return; }
      if (code === 'ArrowDown') { ui.marketSel = (ui.marketSel + 1) % COMMODITY_KEYS.length; editBulk(); render(); return; }
      if (code === 'KeyQ' || code === 'KeyW' || code === 'KeyA' || code === 'KeyS') {
        const qty = code === 'KeyQ' || code === 'KeyA' ? 1 : 5;
        tryTrade(COMMODITY_KEYS[ui.marketSel], qty, code === 'KeyQ' || code === 'KeyW');
        render();
        return;
      }
      // Census archive (and any market extra) can eat Esc. Digit 2-9/0 still pick a dock service.
      if (code.startsWith('Digit') && ctx.flags.docked) {
        const d = Number(code.slice(5));
        if (d === 0) {
          selectService(DOCK_KEY_SERVICES[DOCK_KEY_SERVICES.length - 1]);
          return;
        }
        if (d >= 2 && d <= 9) {
          const i = d - 1;
          if (i < DOCK_KEY_SERVICES.length) selectService(DOCK_KEY_SERVICES[i]);
          return;
        }
      }
      return;
    }
    if (!code.startsWith('Digit')) return;
    const n = Number(code.slice(5));
    if (ui.service === 'jobs') {
      if (currentJobsTabId() !== JOBS_TAB_BOARD) return;
      const job = boardJobs(ctx, ctx.world.currentSystem)[n - 1];
      if (job && job.state === 'offered') acceptJob(job);
    } else if (ui.service === 'bar') {
      if (n === 1) act.buyRound();
    } else if (ui.service === 'feed') {
      if (n === 1) act.feedBiomass();
      else if (n === 2) act.feedRock();
      else if (n === 3) act.tendWounds();
    } else if (ui.service === 'repair') {
      if (n === 1) act.repairAll();
    } else if (ui.service === 'outfitting') {
      if (ui.drydock?.tab === 'locker') {
        handleLockerDigit(n, switchDrydockTab);
      } else if (n === 1) act.buyCargoRack();
      else if (n === 2) act.buyScanner();
      else if (n === 3) act.buyConcealedMounts();
      else if (n === 4) act.buyScanner2();
      // Wave 51: head ladder rows continue the digit sequence (5/6/7).
      else if (n >= 5 && n <= 7) act.buyMiningLaser(n - 4);
      else if (n === 8 || n === 9) {
        armOutfitPapers(ctx, ui, n);
        render();
      }
    } else if (ui.service === 'launch') {
      if (n === 1) undock();
    } else if (ui.service === 'shipyard') {
      if (handleShipyardDigit(n, ctx, ui)) render();
    } else if (ui.service === 'people') {
      if (n === 1 && isSwornGiftVisible(ctx) && !ui.giftPending) {
        armGiftPapers();
        render();
      }
    }
  });

  // ------------------------------------------------------------ update ----

  function trackJob(j) {
    trackJobHandle(j);
  }
  function patchJob(id, patch) {
    if (typeof id !== 'string' || !id || !patch) return;
    const set = JOB_HANDLES.get(id);
    if (set) {
      for (const row of set) {
        if (row && typeof row === 'object') Object.assign(row, patch);
      }
    }
    const list = ctx.world.jobs;
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === id) Object.assign(list[i], patch);
      }
    }
  }

  let jobTick = 0;
  let refreshTick = 0;

  // The posted offer is the agreement available to accept. Periodic redraws
  // retain it despite price drift; a deliberate board visit posts fresh quotes.
  function peekJobReward(job, refresh = false, rememberDrawn = refresh) {
    if (isShadowJob(job)) return job.state === 'accepted' ? shadowEarnedPay(job) : clampJobPay(job.reward);
    if (!job) return undefined;
    // Issue #326: an explore posting quotes the origin dock's live pay — the
    // same line the Jobs card prints — and an accepted contract reads its
    // stamped payQuoted (fallback matches settlement). The persisted reward
    // stays RECOVERY_REWARD; no new saved field.
    if (job.kind === 'explore') {
      const origin = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
      if (job.state === 'accepted' && Number.isFinite(job.payQuoted)) return clampJobPay(job.payQuoted);
      return clampJobPay(jobPayFor(ctx, origin, surveyPayBase(ctx, origin, jobSlotOf(job))));
    }
    // Issue #375: a recovery posting quotes the origin dock's hazard-derived
    // pay — the same line the Jobs card prints — and an accepted contract
    // reads its stamped payQuoted. An accepted row without a stamp is a
    // pre-#375 agreement: it reports exactly what settlement would pay it,
    // the old jobPay(reward) fallback, so the card can never promise more
    // than the dock credits. The persisted reward stays RECOVERY_REWARD.
    if (job.kind === 'recovery') {
      if (job.state !== 'accepted') {
        const origin = Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId;
        return clampJobPay(jobPayFor(ctx, origin, recoveryPayBase(ctx, origin)));
      }
      if (Number.isFinite(job.payQuoted)) return clampJobPay(job.payQuoted);
      return clampJobPay(jobPay(ctx, job.reward));
    }
    // Issue #472: a passenger posting quotes the origin dock's live fare
    // (distance x fitted cabin x origin epic/faction-service jobPayFor) —
    // the same line the Jobs card prints — and an accepted contract reads its
    // stamped payQuoted (unstamped legacy rows derive the exact settlement
    // fallback). The persisted reward stays the unmultiplied base fare.
    if (job.kind === 'passenger') {
      return passengerPayQuote(ctx, job, currentId);
    }
    // Issue #506: war postings quote live class + employer-standing + origin
    // epic/service pay matching the Jobs card and acceptance stamp; accepted
    // rows read their locked payQuoted.
    if (job.kind === 'war') {
      if (job.state === 'accepted' && Number.isFinite(job.payQuoted)) return clampJobPay(job.payQuoted);
      return warOfferPay(ctx, job, currentId);
    }
    if (job.kind !== 'haul' && job.kind !== 'trade') return undefined;
    if (job.state === 'accepted' && Number.isFinite(job.payQuoted)) return clampJobPay(job.payQuoted);
    const shown = displayedHaulQuotes.get(job.id);
    // A retargeted posting is a different contract, even when its ID survives.
    // Economic drift alone is deliberately not part of this identity.
    const terms = [job.kind, job.originSystem, job.destSystem, job.commodity, job.need];
    if (!refresh && ui.open && ui.level === 2 && ui.service === 'jobs'
      && job.state === 'offered' && shown?.origin === currentId
      && terms.every((term, i) => term === shown.terms[i])) return shown.pay;
    const origin = job.kind === 'haul' && job.state !== 'accepted'
      ? currentId : (Object.hasOwn(SYSTEMS, job.originSystem) ? job.originSystem : currentId);
    let pay;
    if (job.kind === 'trade') {
      // Issue 176: distance-scaled base, derived from the posted origin/dest.
      const base = tradeRunBase(ctx, job);
      pay = clampJobPay(jobPayFor(ctx, origin, base));
    } else {
      const unit = job.state === 'accepted' && job.originPrice ? job.originPrice : priceOf(ctx, 'provisions');
      const base = Math.round(HAUL_UNITS * unit * HAUL_MARGIN);
      pay = job.state === 'accepted' ? jobPay(ctx, base) : jobPayFor(ctx, otherSystemId(ctx, origin), base);
    }
    if (rememberDrawn && job.state === 'offered') displayedHaulQuotes.set(job.id, { origin: currentId, terms, pay });
    return pay;
  }

  // Issue 205: display-only payment instructions, derived from settlement rules.
  // Hunts and war pay on the witnessed kill; deliveries pay at their destination.
  function peekJobReturn(job) {
    if (!job || job.state !== 'accepted') return null;
    let origin = null;
    if (['mining', 'explore', 'espionage', 'recovery'].includes(job.kind)) {
      origin = job.originSystem;
    } else if (job.kind === 'chain') {
      const parsed = parseChainId(job.id);
      if (parsed && (parsed.step === 1 || parsed.step === 3)) origin = chainCompleteDock(ctx, parsed);
    }
    if (typeof origin !== 'string' || !Object.hasOwn(SYSTEMS, origin)) return null;
    const name = SYSTEMS[origin].station?.name || SYSTEMS[origin].name;
    // Issue 235: once the spy objective is collected the instruction stops being
    // conditional. Derived from the same progress the desk card reads; nothing
    // is saved, and settlement still happens on docking at payAt.
    if (isShadowJob(job)) {
      // Issue #235's filing text and payAt behaviour, kept for the subtype.
      return Number.isFinite(job.progress) && job.progress >= 1
        ? { payAt: origin, status: `Basic report acquired—return to ${name} to file.` }
        : { payAt: origin, status: `Report at ${name} for payment after gathering the shadow report.` };
    }
    if (job.kind === 'espionage' && Number.isFinite(job.progress) && job.progress >= 1) {
      return { payAt: origin, status: `Intel acquired—return to ${name} to file.` };
    }
    return { payAt: origin, status: `Report at ${name} for payment after completing the objective.` };
  }

  /**
   * Issue #236/#237: the read-only `shadow` projection for one row.
   *
   * Offered rows carry the deterministic BRIEFING only — the same station,
   * gate reference, perpendicular side and ranges the human card states.
   * Accepted rows add the live fields from the shared evaluator plus the
   * exact selectable live-target id, when the courier is actually detectable.
   *
   * Never published: the hidden record position, the occluder identity,
   * offscreen health, or hidden NPC intent. `recordId` is not a navigation
   * handle and is not exposed.
   */
  function peekShadow(job) {
    if (!isShadowJob(job)) return null;
    const dest = job.destSystem;
    if (!Object.hasOwn(SYSTEMS, dest)) return null;
    const route = shadowRoute(SYSTEMS[dest]);
    if (!route.ok) return null;
    const out = {
      targetName: typeof job.target === 'string' ? job.target : '',
      targetSystem: dest,
      rendezvous: `${COURIER_SHADOW.rendezvousRange} u off ${spyStationName(dest, 'the far dock')}, `
        + `to the ${shadowRendezvousSide()} of the lane toward the ${shadowSystemName(route.gateTo)} gate `
        + '(facing that gate from the dock, world up)',
      rendezvousGateTo: route.gateTo ?? null,
      rendezvousRange: COURIER_SHADOW.rendezvousRange,
      rendezvousOffset: { x: route.offset.x, y: route.offset.y, z: route.offset.z },
      minRange: COURIER_SHADOW.minRange,
      maxRange: COURIER_SHADOW.maxRange,
      requiredSeconds: COURIER_SHADOW.requiredSeconds,
    };
    const input = job.state === 'accepted' ? shadowFrameInputs(ctx, job) : {
      accepted: false, payQuoted: job.reward, secondsLeft: job.deadline - ctx.world.time,
      employerStation: spyStationName(job.originSystem, 'the employer dock'), chartBinding: shadowChartBinding(ctx),
      // Issue #239 / Phase 3 (#443): an OFFER quotes the same mounted-eye &
      // stealth-rig rate an accepted row would charge, so terms match.
      scannerTier: ctx.world.scanner,
      ...shadowStealthInputs(ctx),
    };
    const state = job.shadow;
    const deep = state?.deep;
    const blocked = shadowDossierBlocked(state, input);
    out.deep = {
      state: deep?.state || 'legacy', observedSeconds: deep?.observedSeconds || 0,
      requiredSeconds: COURIER_SHADOW.deepSeconds, payQuoted: deep?.payQuoted || 0,
      premium: deep?.payQuoted ? deep.payQuoted - input.payQuoted : 0,
      canStart: blocked === '', startBlockedReason: blocked, closedReason: deep?.closedReason || '',
      riskRange: COURIER_SHADOW.maxRange, terms: shadowDossierTerms(state, input),
      // Issue #239: the mounted eye's EFFECT, published for offers and
      // accepted rows from the same input the terms were built from. The tier
      // itself stays out — `ctx.world.scanner` is already observable, and only
      // the rate actually being charged belongs on a mission projection.
      suspicionGain: deepSuspicionGainFor(input.scannerTier, input.suspicionMult),
      suspicionNote: deepSuspicionExplanation(input.scannerTier, input.suspicionMult),
    };
    // Issue #240: the derived conflict observation. `evidenceRef` is exactly
    // the first 8 characters of the internal token, matching the human dossier
    // reference; the full UUID and `recordId` are never published. Offered rows
    // publish every proposed term with canChoose false, and accepted rows stay
    // readable in flight even though the choice itself needs the buyer's Jobs
    // desk. UI and API read THIS, never a second rule set.
    if (state?.conflict) {
      const c = state.conflict;
      const blockedReason = dossierBuyerBlocked(job);
      out.conflict = {
        scenario: c.scenario,
        evidenceRef: evidenceRef(c.evidenceId),
        state: c.state,
        employerFaction: DOSSIER_CONFLICT.employerFaction,
        buyerFaction: DOSSIER_CONFLICT.buyerFaction,
        buyerSystem: DOSSIER_CONFLICT.destSystem,
        buyerStation: spyStationName(DOSSIER_CONFLICT.destSystem, 'the rival dock'),
        buyerPayQuoted: c.buyerPayQuoted,
        originalPay: job.state === 'accepted' ? shadowEarnedPay(job) : clampJobPay(job.reward),
        canChoose: blockedReason === '',
        blockedReason,
        terms: shadowConflictTerms(state, input),
      };
      // The observation field list is exactly the approved one. The view's own
      // line splitting is a RENDERING concern: the docked panel and
      // stationView build their rows from `terms` through the shared splitter,
      // so the whole agreement survives the per-row text cap without adding a
      // published field.
    }
    // An OFFER reports no live risk or progress before acceptance.
    if (job.state !== 'accepted') return out;
    const proj = stepShadow(state, input, 0);
    proj.currentTargetId = proj.detectable ? input.liveId : null;
    const shadow = job.shadow && typeof job.shadow === 'object' ? job.shadow : freshShadowState();
    out.phase = proj ? proj.phase : (job.progress >= 1 ? 'basic-ready' : 'seeking');
    out.observedSeconds = Number.isFinite(shadow.observedSeconds) ? shadow.observedSeconds : 0;
    out.risk = proj ? proj.risk : 'clear';
    out.warningGraceRemaining = Math.max(0,
      COURIER_SHADOW.graceSeconds - (Number.isFinite(shadow.warningSeconds) ? shadow.warningSeconds : 0));
    out.contactReason = proj ? proj.contactReason : 'target-unavailable';
    out.instruction = proj ? proj.instruction : '';
    out.currentTargetId = proj && proj.currentTargetId != null ? proj.currentTargetId : null;
    return out;
  }

  /**
   * Issue #236/#237 HUD arbitration: how urgent one shared projection's
   * existing instruction is on the single persistent status line.
   *
   * Display ordering ONLY. It reads the projection the evaluator already
   * published and never writes mission state, timers, suspicion or progress,
   * and it invents no risk rule of its own — the tiers simply mirror the
   * branch `stepShadow` already took to build `instruction`.
   *
   *   0 dangerous latched warning — the line the pilot can still act on
   *   1 local withdrawal after a warning, least remaining grace first
   *   2 local observation in progress
   *   3 local contact work (select / range / line of sight)
   *   4 docked at a station in the mission's own system
   *   5 remote travel, unavailable contact, and filed-report fallbacks
   *
   * Inside tier 0 the order is ACTUAL URGENCY, not the warning label.
   * `stepShadow` ends an assignment only when BOTH published thresholds are
   * met — suspicion at `suspicionMax` AND the grace fully spent — so the
   * soonest either can happen is
   *
   *   estimatedExposureSeconds =
   *     max((suspicionMax - suspicion) / suspicionGain, remainingGrace)
   *
   * read straight off the already-bounded projection. Smallest estimate
   * first, then least remaining grace. A `final-warning` label never jumps
   * the queue on its own: a job at full suspicion with the whole 8 s of grace
   * left is further from exposure than one at 99 suspicion with 0.1 s left.
   *
   * Ties keep the job's existing position in `ctx.world.jobs`.
   */
  const SHADOW_LOCAL_CONTACT = ['not-selected', 'out-of-range', 'occluded'];
  function shadowExposureEstimate(suspicion, grace, gain = COURIER_SHADOW.suspicionGain) {
    const toMax = gain > 0 ? Math.max(0, COURIER_SHADOW.suspicionMax - suspicion) / gain : Infinity;
    return Math.max(toMax, grace);
  }
  function shadowStatusRank(proj) {
    if (!proj || typeof proj.instruction !== 'string' || !proj.instruction) return null;
    const shadow = proj.shadow && typeof proj.shadow === 'object' ? proj.shadow : null;
    const warned = !!(shadow && shadow.warned === true);
    const suspicion = shadow && Number.isFinite(shadow.suspicion) ? shadow.suspicion : 0;
    const grace = Number.isFinite(proj.graceRemaining) ? proj.graceRemaining : Infinity;
    const reason = proj.contactReason;
    const local = reason === 'observing' || SHADOW_LOCAL_CONTACT.includes(reason);
    if (proj.phase === 'basic-ready' || proj.phase === 'deep-ready') return { tier: 5, exposure: Infinity, grace: Infinity };
    if (warned && proj.dangerous === true) {
      return { tier: 0, exposure: shadowExposureEstimate(suspicion, grace, proj.suspicionGain), grace };
    }
    if (warned && suspicion > 0 && local) return { tier: 1, exposure: Infinity, grace };
    if (reason === 'observing') return { tier: 2, exposure: Infinity, grace: Infinity };
    if (SHADOW_LOCAL_CONTACT.includes(reason)) return { tier: 3, exposure: Infinity, grace: Infinity };
    if (reason === 'docked') return { tier: 4, exposure: Infinity, grace: Infinity };
    return { tier: 5, exposure: Infinity, grace: Infinity };
  }

  /** The one persistent mission-status line the HUD shows. '' when idle. */
  function peekShadowStatus() {
    const jobs = ctx.world.jobs;
    if (!Array.isArray(jobs)) return '';
    let best = null;
    let bestRank = null;
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      if (!isShadowJob(job) || job.state !== 'accepted') continue;
      const proj = shadowProjection.get(job.id);
      const rank = shadowStatusRank(proj);
      if (!rank) continue;
      // Strictly better only: an equal rank keeps the earlier job, so the
      // displayed line is stable for the same set of assignments.
      if (bestRank === null
        || rank.tier < bestRank.tier
        || (rank.tier === bestRank.tier
          && (rank.exposure < bestRank.exposure
            || (rank.exposure === bestRank.exposure && rank.grace < bestRank.grace)))) {
        best = proj.instruction;
        bestRank = rank;
      }
    }
    return best === null ? '' : best;
  }

  function peekOffers() {
    return ctx.flags.docked ? boardJobs(ctx, currentId).filter(job => job.state === 'offered') : [];
  }

  function peekService() {
    const id = ui.service;
    if (typeof id !== 'string' || !id) return null;
    return id;
  }

  /** Read-only qty-1 fill. Calls live tradeFillUnit. Never tryTrade. */
  function peekFillUnit(key, buying) {
    try {
      return tradeFillUnit(key, buying);
    } catch {
      return undefined;
    }
  }

  function peekTradeAvailability(key) {
    if (!isMarketCommodity(key)) return undefined;
    const stock = marketSupplyAt(ctx.world, currentId, key);
    const localLegal = COMMODITIES[key].legal === true || currentDef?.tradesRestricted === true;
    const allowed = COMMODITIES[key].legal || lockerAllowed();
    const buyUnit = tradeFillUnit(key, true);
    const room = Math.max(0, Math.floor(ctx.cargoCapacity - cargoUsed(ctx)));
    const cash = buyUnit > 0 ? Math.max(0, Math.floor(ctx.world.credits / buyUnit)) : 99;
    return {
      available: stock.available, capacity: stock.capacity,
      buyMax: allowed ? Math.min(99, stock.available, room, cash) : 0,
      sellMax: allowed ? Math.min(99, cargoSplit(ctx, key, holdUnits(ctx, key)).owned) : 0,
      localLegal,
      tradeAllowed: !!allowed,
      tradeAllowedReason: allowed ? '' : restrictedGateLine(),
    };
  }

  function deskResult(ok) {
    return {
      ok: ok === true,
      notice: typeof ui.notice === 'string' ? ui.notice : '',
    };
  }

  function trade(spec) {
    const bag = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : {};
    const commodity = Object.hasOwn(bag, 'commodity') ? bag.commodity : '';
    const qty = Object.hasOwn(bag, 'qty') ? bag.qty : 0;
    const side = Object.hasOwn(bag, 'side') ? bag.side : '';
    if (side !== 'buy' && side !== 'sell') {
      ui.notice = 'Cannot trade: choose buy or sell.';
      return deskResult(false);
    }
    const ok = tryTrade(commodity, qty, side === 'buy') === true;
    render();
    return deskResult(ok);
  }

  function repairAll() {
    return deskResult(act.repairAll() === true);
  }

  function feed(spec) {
    const bag = spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : {};
    const kind = Object.hasOwn(bag, 'kind') ? bag.kind : '';
    if (kind === 'biomass') return deskResult(act.feedBiomass() === true);
    if (kind === 'rock') return deskResult(act.feedRock() === true);
    if (kind === 'tend') return deskResult(act.tendWounds() === true);
    return deskResult(false);
  }

  const ABANDON_STANDING = -1;
  const abandonReplacements = Object.freeze({
    mining: replaceMiningJob, trade: replaceTradeJob, hunt: replaceHuntJob,
    passenger: replacePassengerJob, explore: replaceExploreJob,
    espionage: replaceEspionageJob, war: replaceWarJob,
  });

  /**
   * Issue #358: the faction a bounty post answers to — the dock that posted
   * it. A pirate row names its home board (`system`, falling back to the
   * current dock the way #292/#301 read it); the ace contract answers to the
   * ace home's bounty office. Null fails the abandon closed.
   */
  function bountyPosterFaction(ctx, job) {
    const id = typeof job?.id === 'string' ? job.id : '';
    let sysId = null;
    if (id === 'bounty-ace') {
      const ace = liveAceRecord(ctx, job?.target, job?.reward) ?? liveAceRecord(ctx);
      sysId = ace?.system ?? aceHomeSystem(ctx);
    } else if (id.startsWith('bounty-pirate-')) {
      sysId = typeof job.system === 'string' && Object.hasOwn(SYSTEMS, job.system)
        ? job.system : ctx.world.currentSystem;
    }
    return sysId != null && Object.hasOwn(SYSTEMS, sysId) ? SYSTEMS[sysId].faction : null;
  }

  function abandonPolicy(ctx, job) {
    // Issue #358: a bounty row is escapable — walk away, eat the standing
    // hit, and the same posting goes back on the board. Anything that is
    // not a bounty-shaped row keeps the ordinary #207 rules below.
    if (job && job.kind === 'bounty') {
      const faction = bountyPosterFaction(ctx, job);
      if (typeof faction !== 'string' || !Object.hasOwn(FACTIONS, faction)) {
        return { notice: 'Abandon unavailable: this bounty names no valid posting faction to charge.' };
      }
      return { faction, label: `Abandon (${ABANDON_STANDING} ${factionDisplayName(faction)} standing)` };
    }
    if (!job || !Object.hasOwn(abandonReplacements, job.kind)) {
      return { notice: 'Abandon unavailable: this contract has special cargo, recovery, or progression obligations. Finish its existing terms.' };
    }
    const origin = job.originSystem;
    const faction = typeof origin === 'string' && Object.hasOwn(SYSTEMS, origin) ? SYSTEMS[origin].faction : null;
    if (typeof faction !== 'string' || !Object.hasOwn(FACTIONS, faction)) {
      return { notice: 'Abandon unavailable: this posting has no valid posting faction.' };
    }
    return { faction, label: `Abandon (${ABANDON_STANDING} ${factionDisplayName(faction)} standing)` };
  }

  function abandonJobDesk(handle, expectedRow = null) {
    const refuse = (token, notice) => {
      ui.notice = notice;
      return { ok: false, token, notice };
    };
    if (ctx.flags.docked !== true) return refuse('no-service', 'Dock first.');
    if (peekService() !== 'jobs') return refuse('no-service', 'Open the jobs service first.');
    const id = typeof handle === 'string' ? handle
      : handle && typeof handle === 'object' && !Array.isArray(handle) && Object.hasOwn(handle, 'id') ? handle.id : null;
    const jobs = ctx.world.jobs;
    const job = typeof id === 'string' && id && Array.isArray(jobs) ? jobs.find(row => row && row.id === id) : null;
    if (!job || job.state !== 'accepted' || (expectedRow && job !== expectedRow)) {
      return refuse('not-accepted', 'That accepted posting is no longer on the board.');
    }
    const policy = abandonPolicy(ctx, job);
    if (!policy.faction) return refuse('unavailable', policy.notice);
    if (!writeFactionStanding(ctx, policy.faction, ABANDON_STANDING)) {
      return refuse('unavailable', 'Cannot apply the posting faction standing cost.');
    }
    if (job.kind === 'bounty') {
      // Issue #358: an abandoned bounty is a forfeit, not a voided post — the
      // standing hit is the cost and the SAME row returns to the board as
      // offered (the ace contract keeps its unique persist row, so a
      // successor can still be taken; a pirate row re-lists on its home
      // board). No quarry state changes: nothing was collected.
      job.state = 'offered';
      job.progress = 0;
      noteJobOutcome(ctx, job, 'abandoned', 0);
      ui.notice = `Bounty abandoned — the posting returns to the board — ${ABANDON_STANDING} ${factionDisplayName(policy.faction)} standing.`;
    } else {
      job.state = 'failed';
      noteJobOutcome(ctx, job, 'abandoned', 0);
      abandonReplacements[job.kind](ctx, job);
      ui.notice = `Job abandoned — ${ABANDON_STANDING} ${factionDisplayName(policy.faction)} standing.`;
    }
    const notice = ui.notice;
    render();
    return { ok: true, notice };
  }

  function chooseShadowDossier(args, expectedRow = null) {
    const refuse = (token) => ({ ok: false, token, notice: `Dossier choice refused: ${token}.` });
    if (!args || typeof args !== 'object' || Array.isArray(args)
      || Object.keys(args).length !== 2 || !Object.hasOwn(args, 'id') || !Object.hasOwn(args, 'choice')
      || typeof args.id !== 'string' || !args.id || !['begin', 'end'].includes(args.choice)) return refuse('invalid-args');
    const job = ctx.world.jobs?.find((j) => j.id === args.id);
    if (!isShadowJob(job) || job.state !== 'accepted' || (expectedRow && expectedRow !== job)) return refuse('not-accepted');
    if (!sanitizeShadowState(job.shadow, job)) return refuse('invalid-contract');
    const input = shadowFrameInputs(ctx, job);
    if (input.expired) return refuse('expired');
    if (input.paused || input.jumping || input.docked || input.berthHold || !input.playerAlive) return refuse('flight-unavailable');
    if (args.choice === 'begin') {
      const blocked = shadowDossierBlocked(job.shadow, input);
      if (blocked) return refuse(blocked);
      job.shadow = { ...job.shadow, deep: { ...job.shadow.deep, state: 'pursuing' } };
      ctx.galaxyChart?.close();
    } else {
      if (job.shadow.deep?.state !== 'pursuing') return refuse('not-pursuing');
      job.shadow = closeShadowDossier(job.shadow, 'withdrawn');
    }
    const projection = stepShadow(job.shadow, input, 0);
    projection.currentTargetId = projection.detectable ? input.liveId : null;
    shadowProjection.set(job.id, projection);
    const notice = args.choice === 'begin' ? 'Complete dossier attempt started. Open beyond 400 or break sight to cool off.'
      : `Dossier attempt ended; basic report still files for ${job.payQuoted} UU before the deadline.`;
    ctx.emit('commLine', { text: notice });
    requestAutosave(ctx);
    return { ok: true, notice };
  }

  /**
   * Issue #240: may the competing buyer be answered for THIS row right now?
   *
   * ONE read-only evaluator. The projection publishes it as
   * `canChoose`/`blockedReason`, the Jobs buttons enable from it, and the
   * mutation below re-runs it — so a human button, `stationAction` and the
   * read-only API can never disagree about availability. Order is the order
   * the player can act on: contract validity, then dossier progress, then the
   * deadline, then life and flight state, then the physical dock and service.
   */
  function dossierBuyerBlocked(job) {
    if (!isShadowJob(job) || job.state !== 'accepted') return 'not-accepted';
    if (!isConflictPairing(job)) return 'no-conflict';
    const shadow = job.shadow;
    if (!shadow || typeof shadow !== 'object' || shadow.v !== 3 || !shadow.conflict) return 'no-conflict';
    if (!shadowConflictJobValid(job)) return 'invalid-contract';
    if (shadow.conflict.state !== 'open') return 'offer-closed';
    if (job.progress !== 1 || shadow.deep?.state !== 'ready') return 'dossier-incomplete';
    if (!Number.isFinite(job.deadline) || ctx.world.time >= job.deadline) return 'expired';
    const hull = ctx.player && Number.isFinite(ctx.player.hull) ? ctx.player.hull : 1;
    if (!(hull > 0)) return 'dead';
    if (ctx.flags.paused === true) return 'paused';
    if (ctx.gate?.jumping === true) return 'jumping';
    if (ctx.flags.berthHold === true) return 'berth-hold';
    if (ctx.flags.docked !== true) return 'not-docked';
    if (ctx.world.currentSystem !== DOSSIER_CONFLICT.destSystem
      || currentId !== DOSSIER_CONFLICT.destSystem) return 'wrong-dock';
    if (peekService() !== 'jobs') return 'no-jobs-service';
    return '';
  }

  /** Every accepted conflict original this dock can show, in job-list order. */
  function dossierBuyerJobs() {
    const jobs = ctx.world.jobs;
    if (!Array.isArray(jobs)) return [];
    if (ctx.world.currentSystem !== DOSSIER_CONFLICT.destSystem
      || currentId !== DOSSIER_CONFLICT.destSystem) return [];
    return jobs.filter((job) => (
      isShadowJob(job) && job.state === 'accepted' && isConflictPairing(job)
      && job.shadow?.v === 3 && job.shadow.conflict && shadowConflictJobValid(job)
    ));
  }

  /**
   * The ONE shared mutation behind both buyer buttons and `stationAction`.
   *
   * Exact own primitive args `{ id, evidenceId, choice }` — no prototype, no
   * extra or missing key. `expectedRow` is the UI's extra internal guard: the
   * captured job OBJECT must still be the live row, so a stale card whose id
   * was reissued after a replacement or a restore refuses. The full token is an
   * internal stale-identity guard carried by the closure; no API client needs
   * it, and only its first 8 characters are ever published.
   *
   * Every refusal leaves credits, standing, jobs, evidence, quotes, the target
   * and the deadline exactly as they were, and never touches another contract.
   */
  function chooseDossierBuyer(args, expectedRow = null) {
    const refuse = (token) => {
      const notice = `Cannot complete that dossier choice now: ${token}.`;
      ui.notice = notice;
      return { ok: false, token, notice };
    };
    if (!args || typeof args !== 'object' || Array.isArray(args)) return refuse('invalid-args');
    if (![Object.prototype, null].includes(Object.getPrototypeOf(args))) return refuse('invalid-args');
    // Shape FIRST, values second. `Object.keys` alone hides symbol keys,
    // non-enumerable keys and accessors; a getter would run during validation
    // and could return a different value each read. Reflect.ownKeys plus a data
    // descriptor check closes all three BEFORE any value is read.
    const fields = ['id', 'evidenceId', 'choice'];
    const own = Reflect.ownKeys(args);
    if (own.length !== fields.length) return refuse('invalid-args');
    const taken = { __proto__: null };
    for (const k of own) {
      if (typeof k !== 'string' || !fields.includes(k)) return refuse('invalid-args');
      const d = Object.getOwnPropertyDescriptor(args, k);
      if (!d || !Object.hasOwn(d, 'value')) return refuse('invalid-args'); // an accessor is not data
      taken[k] = d.value; // captured ONCE, from the descriptor
    }
    for (const k of fields) {
      if (typeof taken[k] !== 'string' || !taken[k]) return refuse('invalid-args');
    }
    // Nothing below reads `args` again: a mutable or exotic bag cannot change
    // under the checks that already passed.
    const { id, evidenceId, choice } = taken;
    if (choice !== 'decline' && choice !== 'betray') return refuse('invalid-args');
    const jobs = ctx.world.jobs;
    const job = Array.isArray(jobs) ? jobs.find((row) => row && row.id === id) : null;
    if (!job || (expectedRow && expectedRow !== job)) return refuse('not-accepted');
    const blocked = dossierBuyerBlocked(job);
    if (blocked) return refuse(blocked);
    const conflict = job.shadow.conflict;
    if (conflict.evidenceId !== evidenceId) return refuse('wrong-evidence');
    const buyerPay = conflict.buyerPayQuoted;
    if (!Number.isInteger(buyerPay) || buyerPay <= 0 || buyerPay > PAY_QUOTED_MAX) return refuse('invalid-contract');
    if (buyerPay <= job.shadow.deep.payQuoted) return refuse('invalid-contract');

    if (choice === 'decline') {
      // The buyer closes permanently. No payment, standing, contact, evidence,
      // quote, target or deadline effect — the original contract is untouched.
      job.shadow = setShadowConflict(job.shadow, 'declined');
      const notice = shadowDeclineReceipt(job);
      ui.notice = notice;
      ctx.emit('commLine', { text: notice });
      requestAutosave(ctx);
      render();
      return { ok: true, notice };
    }

    const employer = DOSSIER_CONFLICT.employerFaction;
    const buyer = DOSSIER_CONFLICT.buyerFaction;
    if (!Object.hasOwn(FACTIONS, employer) || !Object.hasOwn(FACTIONS, buyer)) return refuse('invalid-contract');
    // Every effect is validated above. Now terminalize SYNCHRONOUSLY, before
    // any credit, standing, note or comm effect, so a re-entrant tick, a
    // repeated click or a reload of the resulting save sees a closed row.
    const receipt = shadowBetrayalReceipt(job, buyerPay);
    job.shadow = setShadowConflict(job.shadow, 'betrayed');
    job.state = 'failed'; // the existing internal terminal convention
    // Exactly ONE terminal receipt. The agent watcher skips ids already noted,
    // so no generic failed/closed duplicate follows this row.
    noteJobOutcome(ctx, job, 'betrayed', buyerPay);
    recordJobHistory(ctx, job, {
      title: job.title,
      summary: `Sold shadow dossier on ${job.target} to rival buyer.`,
      pay: buyerPay,
      originSystem: job.originSystem,
      destSystem: job.destSystem,
      target: job.target,
      outcome: 'betrayed',
    });
    ctx.world.credits += buyerPay;
    writeFactionStanding(ctx, employer, DOSSIER_CONFLICT.betrayEmployerStanding);
    writeFactionStanding(ctx, buyer, DOSSIER_CONFLICT.betrayBuyerStanding);
    // Deliberately NOT called here: completeJob, abandonJobDesk, applySpyExpose,
    // rewardJobContacts or the ordinary employer settlement. No dockmaster
    // favor or trust is earned at either dock for this outcome.
    ui.notice = receipt;
    ctx.emit('commLine', { text: receipt });
    shadowProjection.delete(job.id);
    replaceShadowJob(ctx, job);
    requestAutosave(ctx);
    render();
    return { ok: true, notice: receipt };
  }

  function acceptJobDesk(jobOrHandle) {
    let job = jobOrHandle;
    if (typeof jobOrHandle === 'string') job = { id: jobOrHandle };
    if (!job || typeof job !== 'object') {
      ui.notice = 'That posting is not valid.';
      render();
      return deskResult(false);
    }
    const list = ctx.world && Array.isArray(ctx.world.jobs) ? ctx.world.jobs : null;
    if (typeof job.id === 'string' && list) {
      const live = list.find((j) => j && j.id === job.id);
      // The unique ferry and patrol explicitly permit a completed reoffer.
      const returnFerry = live?.id === 'ferry-consignment' && live.state === 'done';
      const returnPatrol = live?.id === 'patrol-lane' && live.state === 'done';
      // These owners already refuse duplicate parties/consignments before any
      // mutation, and explain the existing obligation in the visible notice.
      const duplicateAboard = live?.state === 'accepted' && ['ferry', 'passenger'].includes(live.kind);
      if (live && (returnFerry || returnPatrol || duplicateAboard || (live.state === 'offered' && boardJobs(ctx, currentId).includes(live)))) {
        ui.notice = '';
        return deskResult(acceptJob(live, { interactive: false }) === true);
      }
      if (live) return { ok: false, token: 'not-offered', notice: 'That posting is not offered at this dock.' };
      if (!Object.hasOwn(job, 'kind')) {
        ui.notice = 'That posting is not valid.';
        render();
        return deskResult(false);
      }
    }
    return deskResult(acceptJob(job, { interactive: false }) === true);
  }

  ctx.stationDesk = {
    selectService,
    acceptJob: acceptJobDesk,
    abandonJob: abandonJobDesk,
    chooseShadowDossier,
    chooseDossierBuyer,
    trade,
    repairAll,
    feed,
    undock,
    peekService,
    peekOffers,
    peekJobReward,
    peekJobReturn,
    bountyLastSeenPhrase: (job) => bountyLastSeenPhrase(ctx, job),
    peekBountyHeat: (job) => bountyHeatOf(ctx, job),
    huntLastSeenPhrase: (job) => huntLastSeenPhrase(ctx, job),
    peekHuntHeat: (job) => huntHeatOf(ctx, job),
    peekPirateLanePhrase: (sysId = currentId) => pirateLanePhrase(ctx, sysId),
    peekShadow,
    peekShadowStatus,
    peekJobHold: (job) => tradeReserveHold(ctx, ctx.world.jobs, job),
    peekFillUnit,
    peekTradeAvailability,
    peekView,
    perform,
    noteCargoRemoved: (commodity, units) => spendArrivedUnits(ctx, commodity, units),
    peekDrydock: () => peekDrydockState(ctx, ui),
    switchDrydockTab,
    fitSlot: (args) => {
      const r = drydockFitSlot(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
    clearSlot: (args) => {
      const r = drydockClearSlot(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
    confirmRefit: (args) => {
      const r = drydockConfirmRefit(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
    sellModule: (args) => {
      const r = drydockSellModule(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
    applyPreset: (args) => {
      const r = drydockApplyPreset(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
    savePreset: (args) => {
      const r = drydockSavePreset(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
    restockAll: (args) => {
      const r = drydockRestockAll(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
    pullModule: (args) => {
      const r = drydockPullModule(ctx, ui, args);
      if (ctx.flags.docked) render();
      return r;
    },
  };

  return {
    update(dt) {
      // System swap: rebuild identity/mesh when a jump (or a save restore in
      // another system) lands. Consumed via lastEvents like every module.
      let loadedTo = null;
      for (const ev of ctx.lastEvents) {
        if (ev.type === 'systemLoaded' || ev.type === 'recovered' || ev.type === 'playerDestroyed') ui.bulk = null;
        if (ev.type === 'systemLoaded' && ev.to && ev.to !== currentId) loadedTo = ev.to;
      }
      if (!loadedTo && ctx.world.currentSystem !== currentId) loadedTo = ctx.world.currentSystem;
      if (loadedTo && !(ctx.flags.docked && loadedTo !== currentId)) rebuild(loadedTo);
      if (ctx.flags.docked && currentId && ctx.systems?.[currentId]
        && ctx.world.currentSystem !== currentId) {
        ctx.world.currentSystem = currentId;
      }

      if (ctx.lastEvents.some((ev) => ev.type === 'recovered')) captureArrivalHold(ctx);
      else ensureArrivalHold(ctx);

      // Dock before mesh animation so a sculpt throw cannot skip the berth.
      const liveSysId = ctx.world.currentSystem;
      const liveStation = ctx.systems?.[liveSysId]?.station?.position;
      if (liveStation) stationPos.fromArray(liveStation);
      const shipObj = ctx.ship.object;
      let dist = Infinity;
      let bayDist = Infinity;
      if (shipObj && liveStation && liveStation.length >= 3) {
        dist = Math.hypot(
          shipObj.position.x - liveStation[0],
          shipObj.position.y - liveStation[1],
          shipObj.position.z - liveStation[2],
        );
        bayDist = Math.hypot(
          shipObj.position.x - (liveStation[0] + PHY.STATION_BAY_OFFSET_X),
          shipObj.position.y - liveStation[1],
          shipObj.position.z - liveStation[2],
        );
      } else if (shipObj) {
        dist = shipObj.position.distanceTo(stationPos);
      }
      const inZone = dist <= U.DOCK_RANGE || bayDist <= PHY.STATION_BAY_RADIUS;
      ctx.station.inZone = inZone;

      if (ctx.input.dockPressed && shipObj && liveStation && liveStation.length >= 3) {
        if (liveSysId !== currentId) rebuild(liveSysId);
        if (!inZone && (dist <= U.DOCK_RANGE * 2.2 || bayDist <= PHY.STATION_BAY_RADIUS * 2.4)) {
          shipObj.position.set(
            liveStation[0] + PHY.STATION_BAY_OFFSET_X,
            liveStation[1],
            liveStation[2],
          );
          if (ctx.ship.velocity) ctx.ship.velocity.set(0, 0, 0);
          ctx.ship.speed = 0;
          bayDist = 0;
          dist = PHY.STATION_BAY_OFFSET_X;
        }
        if ((dist <= U.DOCK_RANGE || bayDist <= PHY.STATION_BAY_RADIUS) && !ctx.flags.docked) dock();
        if (dist <= U.DOCK_RANGE || bayDist <= PHY.STATION_BAY_RADIUS) ctx.input.dockPressed = false;
      }
      if (ctx.flags.docked) {
        // Periodic refresh so prices/jobs/credits stay live behind the panel.
        // A held bulk control or active Drydock/Jobs interaction keeps the
        // rebuild waiting; Drydock/Shipyard and Jobs Board also skip redundant
        // 1s teardowns when their visible state key is unchanged so scrolling
        // & 3D previews stay smooth.
        refreshTick += dt;
        if (refreshTick >= 1 && !bulkHoldActive() && !isDrydockHoldActive() && !jobsHoldActive()) {
          const inDrydock = ui.level === 2 && (ui.service === 'outfitting' || ui.service === 'shipyard');
          const inJobs = ui.level === 2 && ui.service === 'jobs';
          if (inDrydock && drydockRefreshKey() === renderedDrydockKey) {
            refreshTick = 0;
          } else if (inJobs && jobsRefreshSignature() === renderedJobsKey) {
            refreshTick = 0;
          } else {
            refreshTick = 0;
            render();
          }
        }
      }

      const reducedMotion = ctx.settings?.reducedMotion === true;
      updateStationShaderTime(ctx.elapsed, reducedMotion);
      if (mesh && mesh.ringGroup && mesh.lightMat && mesh.beaconMat) {
        if (!reducedMotion) {
          mesh.ringGroup.rotation.y += RING_SPIN * dt;
          _pulse.copy(mesh.lightColor).multiplyScalar(0.72 + 0.28 * Math.sin(ctx.elapsed * 2));
          mesh.lightMat.color.copy(_pulse);
          mesh.beaconMat.visible = (ctx.elapsed % 1.6) < 1.05;
          if (mesh.glowMat) mesh.glowMat.opacity = 0.3 + 0.12 * Math.sin(ctx.elapsed * 0.8);
          if (mesh.beaconGlowMat) mesh.beaconGlowMat.opacity = mesh.beaconMat.visible ? 0.85 : 0.1;
        } else {
          mesh.lightMat.color.copy(mesh.lightColor);
          mesh.beaconMat.visible = true;
          if (mesh.glowMat) mesh.glowMat.opacity = 0.3;
          if (mesh.beaconGlowMat) mesh.beaconGlowMat.opacity = 0.85;
        }
      }
      if (mesh?.megaComplex) mesh.megaComplex.update(dt, ctx.elapsed, reducedMotion);
      if (mesh?.organicParts) animateOrganic(mesh.organicParts, ctx.elapsed, ctx.settings.reducedMotion);
      if (mesh?.updateLod && ctx.camera) mesh.updateLod(ctx.camera);

      // Job tracking runs docked or not. Unique four keep the persist row
      // already in world.jobs (sanitize clones copy onto tracked handles).
      // Unique-four handles stay so prune cannot drop a pre-accept ref.
      syncJobHandles(ctx);
      tickPatrolJob(ctx);
      tickFenceMarker(ctx);
      if (tickRecovery(ctx)) requestAutosave(ctx);
      // Issue #236/#237: mission observation, suspicion and warning grace
      // integrate on the VISIBLE rendered frame, not on the half-second job
      // tick, so their caps are per-frame and a suspended tab advances none
      // of them. Nothing else moved in this update order.
      const renderJobsFromTick = () => {
        if (ui.level === 2 && ui.service === 'jobs' && jobsHoldActive()) {
          refreshTick = Math.max(refreshTick, 1);
          return;
        }
        render();
      };
      if (tickShadowFrame(ctx, dt) && ctx.flags.docked) renderJobsFromTick();
      jobTick += dt;
      if (jobTick >= 0.5) { jobTick = 0; tickDeliveryJobs(ctx, ui, renderJobsFromTick); }
    },
  };
}
