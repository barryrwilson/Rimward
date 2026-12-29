import * as THREE from 'three';
import { DEFAULT_BINDINGS } from '../systems/bindings.js';
import {
  DEFAULT_MOUSE_CURVE,
  DEFAULT_MOUSE_DEADZONE,
  DEFAULT_SCROLL_THROTTLE,
  DEFAULT_STEERING_MODE,
} from '../systems/flight-input.js';
import { copyDefaultJoystick } from '../systems/gamepad.js';
import { COMM_REPEAT_SECONDS } from '../game/state.js';

/**
 * Courier shadow contract: shadow.v2 adds bounded deep evidence/quoted terms.
 * stationDesk.peekShadow(job) projects those terms without mutation;
 * stationDesk.chooseShadowDossier({id, choice:'begin'|'end'}, expectedRow?)
 * rechecks the exact live assignment for chart/API parity. Uses commLine only.
 * galaxyChart.close() invokes the existing close path after dossier opt-in.
 *
 * Issue #240 dossier conflict: shadow.v3 is that same row plus ONE plain
 * `shadow.conflict` {scenario, evidenceId, state, buyerPayQuoted}, on exactly
 * one authored employer/buyer pairing (game/state.js DOSSIER_CONFLICT). No
 * global save-version change, no new job family or slot, no new top-level
 * world field and NO new ctx event: the choice reuses commLine plus the
 * existing bounded jobState outcome row. stationDesk.peekShadow(job).conflict
 * publishes the derived observation (evidenceRef is the first 8 token
 * characters only; the full UUID and recordId stay internal), and
 * stationDesk.chooseDossierBuyer({id, evidenceId, choice:'decline'|'betray'},
 * expectedRow?) is the one shared mutation behind the destination Jobs
 * buttons and stationAction alike. Older builds cannot read a v3 row.
 *
 * RIMWARD web — shared context, THE cross-system contract. v2.
 *
 * Every system receives this object. Systems are src/systems/*.js (presentation
 * + input) and src/game/*.js (pure simulation state). Each exports
 * init<Name>(ctx) → { update(dt, ctx) } unless documented otherwise.
 *
 * Units: abstract world units. Player cruise = 120 u/s (design-doc light
 * fighter 80 m/s × 1.5). All ranges/speeds in src/game/state.js constants.
 *
 * Ownership rules (violating these breaks parallel-safety):
 * - scene/camera/renderer: created in main.js. camera positioned by ship.js.
 * - input: written ONLY by controls.js; read-only for everyone else.
 * - autopilot: written ONLY by autopilot.js (live command channel; not persist).
 * - automine: written ONLY by automine.js (live command channel; not persist).
 * - flee: written ONLY by agent-flee.js (session; not persist). Short
 *   burn-avoid helm toward a sun-clear station ring. Not pad auto-dock.
 *   Not WORLD_FIELDS. Afterburner does not steal this channel.
 * - agent: written ONLY by agent-api.js (session; not persist; not a helm),
 *   except save.js recover() may append a sanitized `recovered` ring row and
 *   station.js may append a sanitized `jobState` ring row at a terminal
 *   contract transition. Restore must not set optIn or empty the ring.
 *   Observe copies HUD-visible JSON only. The agent control lease is
 *   module state inside controls.js (the sole ctx.input writer); agent-api
 *   calls controls exports and never writes ctx.input itself.
 * - ship (flight transform): written ONLY by ship.js.
 * - player (ship state record): created by ship.js via createShipState;
 *   mutated by combat.js (damage) and state.js helpers only.
 *   SHP / save.js own player.hullKind ('living'|'built'); HUD reads only.
 * - bio: written ONLY by bio.js; ship.js/song.js/hud.js read it.
 * - world/market: written by world.js + market.js; station.js reads/trades.
 *   SHP hangar persist: world.hangar ({ mountedId, hulls }) rides WORLD_FIELDS.
 *   Do not persist config.ship. No new persist event for hull swaps.
 *   world.fieldOre is sparse remaining units; asteroids.js writes on extract; save.js sanitizes.
 *   world.fieldRespawn is the sparse mined-out slot ledger { at, due, ore, seed, grown }
 *   (issue #149); asteroids.js is the only writer; save.js sanitizes.
 * - ships (live NPC list): written by traffic.js (spawn/despawn) and npc.js
 *   (AI state); combat.js may damage their state records.
 * - perf: written ONLY by systems/perf.js when ?perf=1 (session-only dev
 *   instrumentation; never persisted and absent by default). asteroids.js
 *   writes perf.metrics.asteroidMatrixWrites once per frame when present.
 * - targets: written by controls.js (selection) + npc.js (availability).
 *   targets.part is controls.js / agent-api.js only, live `'engine'|'weapons'|'shields'|'sensors'|null`, not WORLD_FIELDS.
 *   targets.aim is hud.js only: the player-visible selected-target aim digest
 *   (bracket/lead projection + ship-local bearings), refreshed per HUD frame,
 *   JSON-plain, session-only; identity/time stamped for controls' combat owner
 *   and agent-observe.js readers. Nobody else writes it.
 * - controls.js owns one session-only manual lease OR bounded combat intent.
 *   agent-combat.js computes normalized commands; no competing helm channel.
 * - flags.docked: written by station.js only. flags.combat: written by npc.js.
 * - flags.camera / flags.firstPerson: written by controls.js only.
 * - flags.matchSpeed: written by ship.js only (toggle). npc.js does not write it.
 * - input.matchSpeedPressed / input.throttleHeld: controls.js only.
 * - ship.js must not write ctx.input.throttle.
 * - events: any system may ctx.emit(); main.js clears the queue AFTER the
 *   last consumer (hud.js) each frame. Event types are frozen — see EVENTS.
 * - ship.js may emit bodyHit; combat.js applies impact/sun damage via applyHit.
 * - combat.js emits playerFire { weapon } when a player cannon/disruptor/missile/turret/psionic shot actually spawns.
 */
export function createCtx({ scene, camera, renderer }) {
  // Session-only: filter before either HUD or agent consumers see the queue.
  // Expire from the last accepted line, so a noisy sender cannot slide the
  // cooldown forever. A restored clock/system starts a fresh conversation.
  const recentComms = new Map();
  let commClock = -Infinity;
  const ctx = {
    // --- three.js core ---
    scene,
    camera,
    renderer,

    // --- tuning / static data (see src/game/state.js for gameplay data) ---
    config: {
      ship: {
        // X4 two-gear flight prototype: weighty local cruise/burn + Travel Drive.
        maxSpeed: 95, // local cruise u/s (~345 m/s)
        travelSpeed: 1600, // Travel Drive cruise u/s (~5.8 km/s)
        creep: 14, // gentle local drift when throttle ~ 0
        acceleration: 110,
        damping: 0.5,
        rotationSpeed: 1.05, // light TURN_MAX; live rate is turnRateFor() in flight-feel.js
        afterburner: { multiplier: 2, burnTime: 6, cooldown: 8 }, // §5.2
        drift: { duration: 4, cooldown: 6, realign: 0.8 }, // vector-hold §5.2
        strafeSpeed: 38, // lateral/vertical strafe u/s §5.1
        fovKick: 10, // afterburner FOV degrees §5.4
      },
      world: {
        sunPosition: new THREE.Vector3(0, 0, 0),
        sunRadius: 0, // solarsystem.js writes the live star; 0 = no heat
        // X4 Freehold Drift proving ground: spawn straight down the center of
        // Freehold Landing's illuminated +X docking avenue (980 u out from center,
        // clear of all orbital highways), facing right into the 4.66 km station.
        shipSpawn: new THREE.Vector3(2180, 48, 2400),
        stationPosition: new THREE.Vector3(1200, 20, 2400),
        asteroidField: { center: new THREE.Vector3(-9500, -180, -6800), radius: 1800, count: 160 },
      },
      controls: [], // filled by controls.js, read by hud.js
    },

    // --- live input (controls.js only). Axes -1..1, buttons bool, _pressed = edge ---
    input: {
      steerX: 0, // reticle offset from center, >0 = right
      steerY: 0, // >0 = up (ship pitches toward reticle)
      strafeX: 0, // >0 = strafe right (D held; KeyD is not dock)
      strafeY: 0, // >0 = strafe up (W)
      roll: 0, // >0 = roll right (E), <0 = roll left (Q)
      throttle: 0, // persistent setpoint 0..1 (R/F); double-tap F = 0
      fullStop: false, // double-tap F sets, R (throttle up) or afterburner clears.
      // While true the ship holds station at 0 speed, overriding creep (§5.1).
      agentBurnerHeld: false, // controls-only transient hold; ship owns burner cancellation
      afterburnerPressed: false, // edge: Space or API pulse (burn if ready)
      agentAfterburnerPressed: false, // one-frame raw API provenance; a human Space edge takes precedence
      travelDrivePressed: false, // edge: Z or Shift+1 (X4 Travel Drive toggle)
      driftHeld: false, // Shift held = vector-hold
      fireHeld: false, // LMB
      weaponGroup: 1, // 1=cannon 2=disruptor 3=mining 4=missiles 5=psionic (keys 1/2/3/4/5)
      targetPressed: false, // edge: T (cycle; hostiles first when one is in envelope)
      hailPressed: false, // edge: H
      dockPressed: false, // edge: J (not D)
      cameraPressed: false, // edge: C (chase / third / first)
      matchSpeedPressed: false, // edge: X (ship.js toggles flags.matchSpeed)
      reticleLockPressed: false, // edge: V (lock under reticle)
      throttleHeld: false, // R or F held — ship.js cancels MATCH
      pausePressed: false, // edge: P
    },

    // --- live command channel (autopilot.js only). Not WORLD_FIELDS. ---
    autopilot: {
      engaged: false,
      mode: '',
      phase: '',
      yaw: 0,
      pitch: 0,
      throttle: 0,
      idle: false,
      wantJump: false,
      wantDock: false,
      cycleHub: false,
      reason: '',
      startSystem: '',
      startRange: 0,
      range: 0,
      progress: 0,
    },

    // --- live command channel (automine.js only). Not WORLD_FIELDS. ---
    automine: {
      engaged: false,
      yaw: 0,
      pitch: 0,
      throttle: 0,
      wantMine: false,
      wantTravel: false,
      reason: '',
    },

    // --- live flee helm (agent-flee.js only). Not WORLD_FIELDS. ---
    flee: {
      engaged: false,
      yaw: 0,
      pitch: 0,
      throttle: 0,
      until: 0,
      reason: '',
    },

    // --- live session channel (agent-api.js only). Not WORLD_FIELDS. ---
    agent: {
      optIn: false,
      lastIntent: { name: '', ok: true, error: '', token: '', t: 0 },
      events: [],
    },

    // --- session-only in-system map waypoint (systemchart / hud / autopilot). Not WORLD_FIELDS. ---
    waypoint: null,

    // --- flight transform channel (ship.js only) ---
    ship: {
      object: null,
      velocity: new THREE.Vector3(),
      speed: 0,
      driftActive: false, // vector-hold currently decoupling facing/velocity
      burnerActive: false,
      burnerReadyAt: 0, // ctx.world.time when afterburner next ready
      driftReadyAt: 0,
      travelState: 'off', // 'off' | 'spooling' | 'engaged' (X4 Travel Drive)
      travelSpool: 0, // 0..1 spool charge progress
      travelFactor: 0, // 0..1 smoothed travel envelope
      travelCooldownUntil: 0, // combat damage interrupt lockout
      highwayActive: false, // true while riding an orbital highway lane
      // Jump arrival hold (#255, transient, never saved): jump.js sets it at
      // the midpoint swap; ship.js zeroes the idle creep floor until the
      // player throttles/burns or a helm takes over, so an idle arrival
      // neither slides back into the gate bore nor creeps into the sun.
      postJumpHold: false,
    },

    // --- player ship state record (game/state.js shape; ship.js creates) ---
    player: null,

    // --- player cargo manifest: [{ commodity, units }] (pods.js/station.js) ---
    cargo: [],
    cargoCapacity: 20,

    // --- bio companion state (bio.js only writes; defaults = serene/healthy) ---
    bio: {
      mood: 'serene', // serene|keen|anxious|pained|feral  (doc §14.6)
      hunger: 0.15, // 0..1, fed at station
      wounds: 0, // 0..1, from hull damage, heals out of combat
      bond: 0.1, // 0..1 grows with care/time
      growth: 0, // 0..1 visible growth from bond + feedings (bio.js, wave 5)
      fedCount: 0, // lifetime real feedings (bio.js, wave 5)
      speedFactor: 1, // mood-driven multipliers ship.js applies
      turnFactor: 1,
      songEvent: null, // set by bio.js on mood change, consumed by song.js
    },

    // --- persistent world (world.js/market.js write; see game/state.js) ---
    world: {
      time: 0, // seconds of world time
      credits: 350, // UU
      fear: 0, // fear rating §7.7
      reputation: { freehold: 0, redledger: 0, veridian: 0, hollow: 0 }, // §11.1
      currentSystem: 'freehold', // key into SYSTEMS (state.js); jump.js swaps
      shipName: null, // player-set later; hails use it when present §12.5
      records: [], // persistent NPC identities §8.2 (current system's cast)
      incidents: [], // recorded things-that-happened (Witness Rule §8.7)
      aftermath: [], // staged evidence derived from incidents
      prices: {}, // commodity → current UU, CURRENT system (market.js maintains)
      markets: {}, // systemId → price table (persisted across jumps)
      activeEvent: null, // current dynamic world event §8.5
      milestones: [], // first-time beats already fired §8.8
      contacts: [], // named station NPCs §12.9 (contacts.js maintains)
      // Wave 51: installed mining head, an index into MINING_LASERS (0..3).
      // station.js's outfitter is the only writer; combat.js/hud.js read it.
      // Same ladder discipline as `scanner` — persisted, sanitized on restore.
      miningLaser: 0,
      // Hangar row is source of truth; these are write-through mirrors
      // (SHP / save heal). Combat may decrement ammo later.
      launcher: '',
      missileAmmo: 0,
      turret: '',
    },

    // --- star system data + gate/jump surface ---
    systems: null, // set to SYSTEMS at boot (main.js); read-only thereafter
    gate: {
      inZone: false, // gate.js owns: player within JUMP.zone of any current-system gate
      inBore: false, // gate.js owns: player inside the physical gate bore aperture
      nearTo: null, // gate.js owns: system id of the in-range gate, else null
      nearHub: false, // gate.js owns: in-range destination is a hub junction route
      nearRouteIndex: -1, // gate.js owns: selected hub route (0-based), else -1
      nearRouteCount: 0, // gate.js owns: hub route count at the in-range junction
      jumping: false, // jump.js owns: sequence running (blocks save/combat/AI)
      selecting: false, // gate.js/jump.js: multi-destination slipstream picker active
      selectRoutes: null, // gate.js owns: destination system ids offered while selecting
      progress: 0, // 0..1 charge progress for HUD
      destination: null, // system id while jumping
    },

    // --- live NPC ships: { id, record, object, state, role, ai } ---
    // traffic.js adds/removes; npc.js drives; combat.js damages state.
    ships: [],

    // --- targeting (controls.js writes selection; combat/hud read) ---
    targets: {
      current: null, // live ship object from ctx.ships, or asteroid ref
      part: null, // Wave 100: 'engine' | null. controls.js only. Not persist.
      reticleScreen: { x: 0, y: 0 }, // reticle position in pixels (controls.js)
    },

    // --- global flags ---
    flags: {
      docked: false, // station.js owns
      combat: false, // npc.js owns (hostile intent within bubble)
      paused: false,
      firstPerson: false, // derived: camera === 'first' (HUD reticle center)
      camera: 'chase', // 'chase' | 'third' | 'first' — C cycles; ship.js reads
      matchSpeed: false, // ship.js: hold lock speed; HUD shows MATCH
      saveRestored: false, // save.js sets true when a snapshot is restored
      chartOpen: false, // galaxychart.js owns; session only, not WORLD_FIELDS
      hailOpen: false, // hail.js owns; session only, not WORLD_FIELDS
      berthOpen: false, // save.js berth overlay owns; session only, not WORLD_FIELDS
      berthHold: false, // save.js is the writer (optional overlay-policy helper); session only, not WORLD_FIELDS. Not flags.paused.
      holdOpen: false, // hold-manifest.js owns; session only, not WORLD_FIELDS
    },

    // --- client settings (settings.js ONLY writes; song/hud/gate/ship read) ---
    // Persisted by settings.js under its own localStorage key — client-level,
    // NOT world state, so it never rides save.js WORLD_FIELDS.
    settings: {
      colorblind: false, // colorblind-safe HUD palette (body.rw-colorblind)
      highContrast: false, // high-contrast HUD (body.rw-contrast)
      reducedMotion: false, // no shakes/pulses/trails (ship/gate/hud read)
      textScale: 1, // 0.85|1|1.2|1.5 → --rw-text-scale on #hud
      masterVolume: 1, // 0..1 multiplier song.js applies to every cue
      muted: false, // song.js runs silent when true
      hudAlerts: false, // optional HUD ticks + reticleLock; mute still zeros master
      hints: true, // onboarding.js one-time hint overlays on/off
      showFps: false, // corner readout of completed gameplay renders
      mouseSensitivity: 1, // helm gain after reticle clamp; 1 = live feel
      mouseDeadzone: DEFAULT_MOUSE_DEADZONE, // 0..0.20 radial center deadzone
      mouseCurve: DEFAULT_MOUSE_CURVE, // 1.0..2.5 power curve past deadzone
      steeringMode: DEFAULT_STEERING_MODE, // 'virtualStick' | 'relative' | 'holdToSteer'
      scrollThrottle: DEFAULT_SCROLL_THROTTLE, // open-flight wheel / two-finger throttle
      invertX: false, // invert helm yaw only; reticle stays under the cursor
      invertY: false, // invert helm pitch only; reticle stays under the cursor
      musicVolume: 1, // 0..1 music bus (pad/bed/hum/clank) before dry/wet
      effectsVolume: 1, // 0..1 combat/world FX bus before dry/wet
      voiceVolume: 1, // 0..1 whalesong bus before dry/wet
      uiVolume: 1, // 0..1 UI/HUD cue bus before dry/wet
      bindings: Object.assign({}, DEFAULT_BINDINGS), // command id → KeyboardEvent.code; fire may be MouseN
      joystick: copyDefaultJoystick('pxn10'), // Web Gamepad / flight stick config (gamepad.js)
    },

    // --- event queue. Frozen event types (payload documented at emit sites):
    // 'playerHit' {damage,family,fromAft,attackerId?,attackerName?}   'npcHit' {ship,damage,attackerId?,attackerName?,attackerUnknown?}
    //   Issue #117: attacker primitives from the NPC shooter (cover name held)
    //   Issue #360: npcHit names its shooter too ('player' for the player's
    //   own shots); no known shooter publishes attackerUnknown. Milestones
    //   carry cause 'player'|'ambient'.
    // 'npcDisabled' {ship}   'npcDestroyed' {ship}
    // 'npcSurrendered' { ship, outcome, causer:'player'|'world' }
    //   Issue #99: `causer` is decided by the EMITTER at the instant the hull
    //   yields — npc.js capitulate reads the live damage trail through
    //   surrenderCauserOf, and hail.js states 'player' outright for a
    //   resolution the player just made past the payout guard. Only those two
    //   words are ever published, so no NPC identity leaks. Consumers must
    //   fail closed: treat anything that is not exactly 'player' as 'world'
    //   and withhold fear, milestones, standing and contract credit. The yield
    //   itself (state.surrendered, the drift/flee outcome, the incident row)
    //   is unconditional — attribution gates the REWARD, never the outcome.
    // 'npcEscaped' { targetId, targetName, from, to, kind:'gate', reason:'gate', eta }
    //   world.js beginEscapeTransit ONLY (issue #68): one terminal receipt per
    //   validated gate departure — physical arrival, then a completed charge,
    //   then a real beginTransit. Primitives only; a masked Q-ship publishes
    //   its cover name. `eta` is the existing migration delay in seconds.
    //   Range culling never emits this.
    // 'npcSheltered' { targetId, targetName, system, kind:'station', reason:'station' }
    //   npc.js / world.js (issue #68): once per arrival in the station holding
    //   lane. The hull stays live, lockable, damageable and hostile-capable —
    //   this is NOT immunity, docking, a bounty, or a lock release.
    // 'shieldDown' {layer:'screen'|'shell'}      'engineOut' {ship|player}
    // 'subsysOut' {ship|player, part:'weapons'|'shields'|'sensors'}  // Phase 4 (#444): grouped subsystem offline
    // 'podSpawned' {pod}     'podCollected' {pod, units, commodity?}
    // 'podBlocked' {pod, units, free}   // pods.js (issue #115): scoop refused,
    //   the hold cannot take `units`; `free` is the spare capacity now. One
    //   emit per pod per free-space value, never per frame.
    // 'npcPodCollected' {ship, pod, units, commodity?}   // npc.js (issue #151): an
    //   NPC pirate scooped a pod it spilled. NEVER a podCollected — the player's
    //   scoop receipts, HUD chime and agent ring stay player-only.
    // 'npcFenced' {ship, units, credits, system, captives, hull?}   // npc.js (issue
    //   #151): a pirate sold its haul at the local station; the market took the
    //   units. Issue #147 adds `captives` (heads sold) and `hull` ({id, name,
    //   classKey} of a prize hull sold, else null); `credits` is the total.
    // 'derelictClaimed' {targetId, targetName, classKey, faction, repHit, system}
    //   derelict.js (issue #147 follow-up): the player claimed a derelict by hail
    //   (verb claimHull). The hull leaves the lane and rides world.claimedHulls.
    // 'hullSettled' {targetId, targetName, classKey, faction, outcome:'kept'|'sold'|'returned', credits, repBack, hullId, system, line}
    //   derelict.js settleClaimedHull via the shipyard desk (issue #159): the
    //   player settled ONE claimed hull by choice — kept (hullId names the new
    //   hot hangar row), sold (the hot-hull rate) or returned (own faction:
    //   repBack). Nothing settles on dock. Off the agent ring.
    // 'hullSold' {hullId, name, classKey, faction, hullKind, grafted, hot, kind:'home'|'foreign'|'hot', credits, system, line}
    //   shipyard.js (issue #158): the player sold an unmounted hangar hull to
    //   this yard. Off the agent ring. Never the mounted hull.
    // 'npcPrizeTaken' {ship, prize, targetId, targetName, choice:'crew'|'hull'|'cargo', captives, causer:'world'}
    //   npc.js (issue #147): a boarding pirate took the crew (and the hull) of
    //   a yielded trader. Never a player receipt; pays no fear, bounty or
    //   standing (issue #99: the player did not cause it). Off the agent ring.
    // 'hailOpened' {ship,intents[]}              'hailClosed' {ship?}
    // 'hailMiss' { name, verb, reason, dist }    // hail.js KeyH/KeyJ miss; primitives only; no ship
    // 'docked' {}            'undocked' {}       'saveBlocked' {reason}
    // 'worldEvent' {kind, phase?, variant?, line?}  // issue #341: convoy start carries
    //   a session-only far-lane variant + place line; activeEvent stays persisted-shape.
    // 'milestone' {id, line, cause?, targetId?, targetName?}
    // firstScare: cause='player-damage', visible target identity; no resolve/AI.
    // 'marketShift' {}
    // 'moodChanged' {mood}   'fearChanged' {fear}     'commLine' {text, from}
    // 'atrocity' {}          'jumpRequested' {to}     'systemLoaded' {to}
    // 'playerDestroyed' {attackerId?,attackerName?}   'recovered' { source:'autosave'|'berth'|'fresh',
    //   rewindSeconds, lostCargo:['<units> <commodityKey>'], lostUnits }  (save.js death; issue #125:
    //   'berth' is the docked/launch checkpoint a death inside an encounter returns to)
    // 'clueFound' {id,line}  'landmarkFound' {id,name,line}   (mystery.js, wave 5)
    // 'epicStage' {id,faction,stage,line}      'originChosen' {id,line}  (wave 6)
    // 'convergence' {id,line} (mystery.js)     'songShift' {reason} (mystery→song)
    // 'deepening' {id,line} (mystery.js, wave 7)   'lineagePassed' {name,generation,line}
    // 'gunRisen' {name,line} (world.js, wave 10 — aspirant cycle)
    // 'creditorCall' {stage,line}  'originPayoff' {id,line}  'originBeat' {id,line}  (world.js origin arcs)
    // 'mineHit' {asteroidId, actor:'player'|'npc', point, laserTier, extractPerSec}
    //   (combat.js player beam / npc.js miner; asteroids.js extracts from either;
    //   issue #119: only actor 'player' reaches the agent ring)
    // 'mineBlocked' {asteroidId, oreKey, hardness, needs, line} (combat.js, wave 51 —
    //   the beam scattered off rock harder than the installed head's tier)
    // 'bodyHit' { kind, speed, damage }   // ship.js bounce; combat.js may fill damage
    // 'sunHeat' { reason: 'sun', intensity, dps } // combat.js, throttled; t is event time
    // 'sunKill' { reason: 'sun' }         // combat.js lethal core
    // 'playerFire' { weapon }             // combat.js: real spawn only (cannon/disruptor/'missile'/turret/'psionic')
    // 'npcFire' { ship, weapon:'cannon'|'missile'|'turret', target }  // missiles always set target ('player' this slice); turret always sets target ('player' or a live NPC); missing turret target drops
    // 'survivorRescued' { faction, source, count, repDelta }  (station.js, wave 60)
    // 'survivorSold' { faction, source, count, credits, repDelta }  (trafficking.js / station.js, wave 66)
    // 'hudMechRange' {}           // hud.js: rising .in-range (mech)
    // 'hudMechMatch' {}           // hud.js: rising MATCH lamp (mech)
    // 'hudMechContact' { id }     // hud.js: first seenHostiles add (mech)
    // 'hostileEnter' { id }       // hud.js: first hostile in scanner arc (bio, ≤1/0.5s)
    // 'hullBand' { band }         // hud.js: self hull warn|crit (bio, ≤1/2s)
    // 'reticleLock' { hit }       // controls.js: V pick; payload is { hit: boolean } only
    // 'navRoute' { dest, hops, status }  // nav.js plot/clear/recalc; fresh literal only
    // 'autopilotEngaged' { dest }         // dest = SYSTEMS key string; primitives only
    // 'autopilotDisengaged' { reason }    // reason = interrupt token; primitives only
    // 'automineEngaged' { asteroidId }    // primitives only
    // 'automineDisengaged' { reason }     // primitives only
    // flags.chartOpen: galaxychart.js setOpen is the only writer (session boolean)
    // flags.hailOpen: hail.js openCard/closeCard is the only writer (session boolean)
    // flags.berthOpen: save.js setBerthOpen is the only writer (session boolean)
    // flags.berthHold: save.js is the writer (optional overlay-policy helper); session only
    // flags.holdOpen: hold-manifest.js setOpen is the only writer (session boolean)
    events: [],
    lastEvents: [], // previous frame's queue (main.js rotates at frame end)
    emit(type, data = {}) {
      const now = ctx.world.time;
      if (type === 'systemLoaded' || now < commClock) recentComms.clear();
      commClock = now;
      if (type === 'commLine' && typeof data.text === 'string') {
        for (const [key, at] of recentComms) {
          if (now - at >= COMM_REPEAT_SECONDS) recentComms.delete(key);
        }
        const key = JSON.stringify([data.from ?? '', data.text]);
        if (recentComms.has(key)) return;
        recentComms.set(key, now);
      }
      ctx.events.push({ type, t: ctx.world.time, ...data,
        ...(['playerHit', 'npcFire', 'hostileEnter'].includes(type) ? { wallMs: performance.now() } : {}) });
    },

    elapsed: 0, // real seconds since boot (visual animation only)
    // Issue #121: wall clock (performance.now() ms) of the latest render-loop
    // frame and the wall gap it closed. main.js is the only writer; the agent
    // API reads them to publish observe().frameAgeMs / flags.suspended and to
    // name a wall-deadline expiry crossed while no frame ran `suspended`.
    frameWallMs: 0,
    frameGapMs: 0,
  };
  return ctx;
}
