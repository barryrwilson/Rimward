# Changelog

## v0.3.0 — 2026-12-08

> **Note:** For my friend Luke, thanks for giving Rimward a spin.

Rimward v0.3.0 delivers 26 commits of outfitting, audio, onboarding, controls,
navigation, and visual upgrades since v0.2.0, distributed as a download-only
static `dist/` archive. Issue numbers link the GitHub issue; PR-only entries
link the pull request.

### Shipyard, Drydock, and Outfitting

- **Curated hull sockets, T1–T4 catalog, & save v3 migration:** added curated
  per-hull sockets, a T1–T4 weapon and equipment catalog, a shared module
  locker, and automatic v2→v3 save migration
  ([#441](https://github.com/barryrwilson/Rimward/issues/441),
  [#445](https://github.com/barryrwilson/Rimward/pull/445)).
- **Unified 4-tab Drydock & 3D/2D Placement Bay:** Hangar, Yard, Outfit &
  Placement, and Locker tabs with an interactive 3D orbit hull bay, 2D SVG
  blueprint fallback, live mounted 3D hardpoints and articulated turrets, Role
  Presets, live power/mass/heat budgets, smooth scroll-preserving sub-menus, a
  redesigned jitter-free 3-pane layout, and Agent API drydock parity
  ([#442](https://github.com/barryrwilson/Rimward/issues/442),
  [#446](https://github.com/barryrwilson/Rimward/pull/446),
  [#463](https://github.com/barryrwilson/Rimward/issues/463)).
- **T1–T4 weapons, configurable fire groups, & career equipment:** 16 weapon
  families and 4 turret classes across configurable fire groups 1–5, plus
  reactor, drive, shield, armor, field repair, chaff, refinery, smuggler hold,
  stealth/sensor, passenger cabin, and reinforced brig modules with faction
  yard stock ([#443](https://github.com/barryrwilson/Rimward/issues/443),
  [#448](https://github.com/barryrwilson/Rimward/pull/448)).
- **4-channel subsystem damage & yard repairs:** directional engine, weapons,
  shields, and sensors damage states (Nominal/Degraded/Offline), `K` subsystem
  targeting cycle, compact HUD plant/target subsystem rails, out-of-combat
  auto-reboot, and 7-channel yard repairs
  ([#444](https://github.com/barryrwilson/Rimward/issues/444),
  [#451](https://github.com/barryrwilson/Rimward/pull/451)).

### Onboarding, navigation, contracts, and cargo

- **Action-verified Flight Tutorial & Pilot's Guide:** interactive step-by-step
  flight tutorial verified against real player actions, paired with an in-game
  Pilot's Guide reference
  ([#465](https://github.com/barryrwilson/Rimward/issues/465),
  [#469](https://github.com/barryrwilson/Rimward/pull/469)).
- **Active Contract HUD Tracker & Galaxy Chart job markers:** live HUD tracker
  for active contracts with automatic and one-click route plotting plus Galaxy
  Chart markers for job destinations
  ([#466](https://github.com/barryrwilson/Rimward/issues/466),
  [#470](https://github.com/barryrwilson/Rimward/pull/470)).
- **Multi-hop autopilot continuity & recovery beacons:** route autopilot now
  persists across intermediate warp jumps and disengages immediately under
  hostile fire or Escape, alongside high-visibility 3D salvage distress
  beacons, edge-clamped directional arrows, and System Chart markers for
  recovery pods ([#456](https://github.com/barryrwilson/Rimward/issues/456)).
- **Ship Hold / Manifest overlay & cargo clarity:** dedicated Ship Hold overlay
  (`I` in flight or from Dock Home) with commodity legality/unload guidance,
  survivor and archive pod grouping, market hold reconciliation, and safe
  in-flight jettison or docked discard
  ([#449](https://github.com/barryrwilson/Rimward/issues/449),
  [#452](https://github.com/barryrwilson/Rimward/pull/452)), plus station-aware
  open-trade legality copy, Gilded transfer desk discoverability, and brig hold
  capacity fixes ([#450](https://github.com/barryrwilson/Rimward/issues/450),
  [#453](https://github.com/barryrwilson/Rimward/pull/453)).

### Audio, controls, and VFX

- **Per-faction music, adaptive combat score, & procedural SFX:** composed
  ambient themes across all 12 factions, multi-stage adaptive combat music,
  distinct procedural SFX across all 18 weapon families, mining resonance,
  shield/hull impact and explosion separation, and Living Ship cetacean voices
  ([#454](https://github.com/barryrwilson/Rimward/issues/454),
  [#455](https://github.com/barryrwilson/Rimward/issues/455),
  [#462](https://github.com/barryrwilson/Rimward/pull/462)).
- **Laptop trackpad, keyboard, & flight-stick controls:** improved laptop
  trackpad and keyboard flight with selectable steering modes and HUD click
  handling ([#467](https://github.com/barryrwilson/Rimward/issues/467),
  [#468](https://github.com/barryrwilson/Rimward/pull/468)), native Web Gamepad
  / PXN-2113 Pro flight-stick support with live Settings calibration, 3-tier
  enemy-fire joystick vibration via PXN WebHID auto-connect, and high-contrast
  Settings checkboxes.
- **Combat & propulsion VFX:** distinct twin-helix, phase-ring, and harmonic
  resonance VFX for Psionic bolts
  ([#447](https://github.com/barryrwilson/Rimward/pull/447)) and distinct
  volumetric 3D afterburner plumes for Mech vs. Living hulls.

### Mining, origins, world traffic, and stability

- **Equippable Automine Computer & mining fixes:** equippable Automine Computer
  module with ore selector and continuous in-system mining
  ([#457](https://github.com/barryrwilson/Rimward/issues/457),
  [#461](https://github.com/barryrwilson/Rimward/pull/461)), plus cleaned-up
  depleted mining particle pools
  ([#458](https://github.com/barryrwilson/Rimward/issues/458)).
- **Origin starter hulls & station clearance:** Beautiful Ones Initiate begins
  on the procedural Player Living Hull while other origins fly their starting
  faction's light mechanical hull; enforced 320u rock-free station clearance
  across all 101 systems, preloaded system traffic during warp emergence, and
  tuned NPC role AI and station clearance
  ([#459](https://github.com/barryrwilson/Rimward/issues/459),
  [#460](https://github.com/barryrwilson/Rimward/pull/460)).
- **Renderer resilience:** automatic WebGL context-loss recovery with PMREM
  lighting rebuild, invalid-resize guards, and idle/hidden title GPU render
  throttling.

### Distribution and verification

- Extract `rimward-v0.3.0-dist.zip` and serve its `dist/` directory over HTTP
  at the origin root (for example,
  `python -m http.server 8000 --bind 127.0.0.1 --directory dist`, then open
  `http://localhost:8000/`). Opening `dist/index.html` directly over `file://`
  or below a URL subpath is not supported because built assets use
  root-absolute `/assets/` URLs.
- Published assets (`rimward-v0.3.0-dist.zip`,
  `rimward-v0.3.0-dist.zip.sha256`, and `release-manifest.json`) are built and
  verified locally against the exact tagged commit with `npm run build`,
  `npm run test:boot`, and `npm run release:package`.

## v0.2.0 — 2026-12-04

Rimward v0.2.0 delivers 421 commits of visual, systemic, career, and Agent API
upgrades since v0.1.0, distributed as a download-only static `dist/` archive.
Issue numbers link the GitHub issue; PR-only entries link the pull request.

### Visuals, fleets, stations, gates, and celestials

- **Graphics Pass A & B:** fixed in-game visual artifacts, upgraded ship
  PBR/IBL lighting, added selective HDR bloom, removed stray cosmetic wireframe
  lines galaxy-wide, and replaced mid/far proxy polygons with distant drive
  lights ([#399](https://github.com/barryrwilson/Rimward/pull/399),
  [#426](https://github.com/barryrwilson/Rimward/issues/426),
  [#430](https://github.com/barryrwilson/Rimward/issues/430)).
- **Graphics Pass C (all 12 faction fleets):** full fleet geometry overhauls
  for Veridian Combine, Ferrous Hegemony, Freehold Compact, Red Ledger, Gilded
  Chain, The Assembly, Congregation of the Further Shore, Lamplighter Guild,
  Independent, Hollow Reach, The Beautiful Ones (including a 6-class
  xenobiology scratch redesign), and The Unknowables energy-field HDR bloom
  pass ([#400](https://github.com/barryrwilson/Rimward/issues/400)–[#411](https://github.com/barryrwilson/Rimward/issues/411),
  [#425](https://github.com/barryrwilson/Rimward/pull/425),
  [#58](https://github.com/barryrwilson/Rimward/pull/58),
  [#144](https://github.com/barryrwilson/Rimward/pull/144)).
- **Drive plumes:** built hulls trail velocity-driven thruster plumes behind
  their engine flares that heat up under afterburner and fade with distance;
  living hulls keep their bioluminescent surge
  ([#145](https://github.com/barryrwilson/Rimward/pull/145),
  [#351](https://github.com/barryrwilson/Rimward/pull/351)).
- **12-faction stations & scaled space:** new Blender station asset pipeline
  with Meshopt GLB LODs at 3× scale, dual-camera scaled space, tightened FOV,
  expanded playable system extents, connected in-system sub-regions with fast
  transit lanes, tiered traffic population with AI tick LOD, deep-field
  impostors, and an in-system chart
  ([#338](https://github.com/barryrwilson/Rimward/issues/338)–[#341](https://github.com/barryrwilson/Rimward/issues/341),
  [#355](https://github.com/barryrwilson/Rimward/issues/355),
  [#428](https://github.com/barryrwilson/Rimward/pull/428),
  [#429](https://github.com/barryrwilson/Rimward/pull/429)).
- **Jump gates & wormhole warp:** redesigned all 12 faction jump gates at 4×
  scale with slimmer proportions, switched gate travel to fly-through with a
  hub destination selector, and added a 3D curving HDR wormhole warp tunnel.
- **Celestial engine & hero landmarks:** per-system celestial composition with
  cosmic skyboxes, procedural nebulae, 7 star/exotic shaders, 9 3D-GLSL planet
  biome and ring shaders, 12 sculpted Blender GLB hero landmarks (including The
  Veil), 12-faction procedural landmark kits, upgraded clue motes, and an
  expanded Models Browser with role, scale, and lore summary cards
  ([#28](https://github.com/barryrwilson/Rimward/issues/28),
  [#432](https://github.com/barryrwilson/Rimward/pull/432)–[#440](https://github.com/barryrwilson/Rimward/pull/440)).

### Combat, HUD, camera, and controls

- **Distinct HUD identities & UI polish:** distinct organic bio and FreeSpace
  vector mech HUDs, combat-rail contrast scrim, de-conflicted HUD anchors,
  attenuated close gate glow, first-person canopy rim, legible galaxy/system
  charts with player beacon, dark settings controls, refined station screens,
  and a wide tactical third-person follow camera.
- **3D shields, auto-turrets, & combat VFX:** 3D volumetric shields, hull hit
  reactions, HDR weapon VFX, and visible 1–2 hemisphere auto-turrets with
  reactive targeting and golden VFX.
- **Input & pause hardening:** held fire clears when UI or pause owns input
  ([#11](https://github.com/barryrwilson/Rimward/issues/11)), gameplay keys are
  ignored during pause ([#47](https://github.com/barryrwilson/Rimward/issues/47)),
  and death recovery requested during pause defers cleanly until resume
  ([#51](https://github.com/barryrwilson/Rimward/issues/51)).

### Piracy, bounties, espionage, and careers

- **Piracy, prizes, and derelicts:** fleeing refuges
  ([#68](https://github.com/barryrwilson/Rimward/issues/68),
  [#146](https://github.com/barryrwilson/Rimward/issues/146)), NPC and player
  derelict claiming and fencing
  ([#147](https://github.com/barryrwilson/Rimward/issues/147),
  [#148](https://github.com/barryrwilson/Rimward/issues/148),
  [#151](https://github.com/barryrwilson/Rimward/issues/151),
  [#123](https://github.com/barryrwilson/Rimward/issues/123),
  [#124](https://github.com/barryrwilson/Rimward/issues/124)), accurate
  surrender attribution and cargo/terms hails
  ([#63](https://github.com/barryrwilson/Rimward/issues/63),
  [#66](https://github.com/barryrwilson/Rimward/issues/66),
  [#67](https://github.com/barryrwilson/Rimward/issues/67),
  [#98](https://github.com/barryrwilson/Rimward/issues/98),
  [#99](https://github.com/barryrwilson/Rimward/issues/99),
  [#122](https://github.com/barryrwilson/Rimward/issues/122),
  [#314](https://github.com/barryrwilson/Rimward/issues/314),
  [#380](https://github.com/barryrwilson/Rimward/issues/380),
  [#391](https://github.com/barryrwilson/Rimward/issues/391)), non-lethal
  extortion standing loss and high-fear patrol hostility
  ([#382](https://github.com/barryrwilson/Rimward/issues/382)), and clearer
  restricted locker / fence rules
  ([#317](https://github.com/barryrwilson/Rimward/issues/317)).
- **Spy & espionage career:** courier shadowing, deep dossiers, spy benefits,
  and dossier conflicts
  ([#233](https://github.com/barryrwilson/Rimward/issues/233),
  [#236](https://github.com/barryrwilson/Rimward/issues/236)–[#240](https://github.com/barryrwilson/Rimward/issues/240)).
- **Bounty hunting, mercenary, and war contracts:** hunt tracking phases with
  last-seen lanes and shelter leads
  ([#271](https://github.com/barryrwilson/Rimward/issues/271),
  [#292](https://github.com/barryrwilson/Rimward/issues/292),
  [#301](https://github.com/barryrwilson/Rimward/issues/301)), replenishing
  hunt and war-quarry supply
  ([#272](https://github.com/barryrwilson/Rimward/issues/272),
  [#359](https://github.com/barryrwilson/Rimward/issues/359),
  [#367](https://github.com/barryrwilson/Rimward/issues/367),
  [#368](https://github.com/barryrwilson/Rimward/pull/368)), surrender capture
  and employer prisoner turn-in
  ([#273](https://github.com/barryrwilson/Rimward/issues/273),
  [#291](https://github.com/barryrwilson/Rimward/issues/291)), lawful hunt
  kills ([#282](https://github.com/barryrwilson/Rimward/pull/282)), patrol-lane
  re-offering and pirate bounty faction standing
  ([#294](https://github.com/barryrwilson/Rimward/issues/294),
  [#393](https://github.com/barryrwilson/Rimward/issues/393)), non-overlapping
  hunt/bounty postings
  ([#394](https://github.com/barryrwilson/Rimward/issues/394)), and ordinary
  job/bounty abandonment
  ([#216](https://github.com/barryrwilson/Rimward/pull/216),
  [#358](https://github.com/barryrwilson/Rimward/issues/358)).
- **Explorer, salvager, and passenger careers:** witnessed survey settlements
  and tuned survey quotes
  ([#69](https://github.com/barryrwilson/Rimward/issues/69),
  [#326](https://github.com/barryrwilson/Rimward/issues/326),
  [#327](https://github.com/barryrwilson/Rimward/issues/327),
  [#377](https://github.com/barryrwilson/Rimward/issues/377)), discoverable
  first salvage path with hazard-aware recovery pay and replenished aftermath
  supply ([#74](https://github.com/barryrwilson/Rimward/issues/74),
  [#370](https://github.com/barryrwilson/Rimward/issues/370),
  [#375](https://github.com/barryrwilson/Rimward/issues/375)), clearer
  passenger commitments
  ([#70](https://github.com/barryrwilson/Rimward/issues/70),
  [#73](https://github.com/barryrwilson/Rimward/issues/73)), and clearer
  living-rock Feed & Tend guidance
  ([#374](https://github.com/barryrwilson/Rimward/issues/374),
  [#381](https://github.com/barryrwilson/Rimward/issues/381)).

### Mining, economy, shipyard, and stations

- **Mining overhaul:** 9 ore HDR surface shaders, molten breakup FX, plasma
  mining lance, emissive cargo pods, asteroid depletion and reseeding
  ([#149](https://github.com/barryrwilson/Rimward/issues/149)), bounded stock
  mining fallback ([#372](https://github.com/barryrwilson/Rimward/issues/372)),
  and fixed asteroid orbits and automine circling.
- **Economy & trading:** finite station stock replenishing on saved time
  ([#55](https://github.com/barryrwilson/Rimward/issues/55)), same-station
  buy/sell arbitrage removed
  ([#53](https://github.com/barryrwilson/Rimward/issues/53)), freighter-scale
  bulk trading ([#56](https://github.com/barryrwilson/Rimward/issues/56)),
  visited station sell-price memory
  ([#198](https://github.com/barryrwilson/Rimward/pull/198)), market buyer rows
  and hold summaries ([#373](https://github.com/barryrwilson/Rimward/issues/373)),
  and larger cargo hull discoverability
  ([#197](https://github.com/barryrwilson/Rimward/pull/197)).
- **Shipyard & station life:** keep/sell/return claimed derelicts
  ([#159](https://github.com/barryrwilson/Rimward/issues/159)), unmounted hull
  buyback ([#158](https://github.com/barryrwilson/Rimward/issues/158)), berth
  shield recharge, scaled and partial affordable repairs
  ([#217](https://github.com/barryrwilson/Rimward/pull/217),
  [#371](https://github.com/barryrwilson/Rimward/issues/371)), autosave and
  living faction GLB rendering on ship switch, cold-load hull restoration
  ([#54](https://github.com/barryrwilson/Rimward/issues/54)), persisted dock
  transactions ([#71](https://github.com/barryrwilson/Rimward/issues/71)),
  safe outward station launches and sun-clear departure/respawn headings
  ([#65](https://github.com/barryrwilson/Rimward/issues/65),
  [#95](https://github.com/barryrwilson/Rimward/pull/95),
  [#105](https://github.com/barryrwilson/Rimward/issues/105),
  [#125](https://github.com/barryrwilson/Rimward/issues/125),
  [#139](https://github.com/barryrwilson/Rimward/issues/139),
  [#307](https://github.com/barryrwilson/Rimward/issues/307)), and station
  traffic / docked hail cleanup
  ([#64](https://github.com/barryrwilson/Rimward/issues/64),
  [#100](https://github.com/barryrwilson/Rimward/issues/100),
  [#101](https://github.com/barryrwilson/Rimward/issues/101)).

### Agent API, tooling, and fixes

- **Combat & flight leases:** sustained dogfighting, bounded reactive defense,
  pursuit past the targeting ceiling, alignment dwell across reposition/defense
  passes, burner retreat holds, and lawful/broken contract quarry finishing
  ([#57](https://github.com/barryrwilson/Rimward/pull/57),
  [#61](https://github.com/barryrwilson/Rimward/issues/61),
  [#62](https://github.com/barryrwilson/Rimward/issues/62),
  [#114](https://github.com/barryrwilson/Rimward/issues/114),
  [#120](https://github.com/barryrwilson/Rimward/issues/120),
  [#299](https://github.com/barryrwilson/Rimward/issues/299),
  [#325](https://github.com/barryrwilson/Rimward/issues/325),
  [#357](https://github.com/barryrwilson/Rimward/issues/357),
  [#392](https://github.com/barryrwilson/Rimward/issues/392)).
- **Observability & docking reliability:** `observe()` now publishes faction
  standing, bounty heat, origin choices, solar hazards, suspended clock state,
  consistent target bearings, granular refusal tokens, attacker identities, and
  keep-class scoop/save/dock receipts
  ([#72](https://github.com/barryrwilson/Rimward/issues/72),
  [#102](https://github.com/barryrwilson/Rimward/issues/102),
  [#103](https://github.com/barryrwilson/Rimward/issues/103),
  [#115](https://github.com/barryrwilson/Rimward/issues/115)–[#121](https://github.com/barryrwilson/Rimward/issues/121),
  [#213](https://github.com/barryrwilson/Rimward/pull/213),
  [#266](https://github.com/barryrwilson/Rimward/issues/266),
  [#300](https://github.com/barryrwilson/Rimward/issues/300),
  [#315](https://github.com/barryrwilson/Rimward/issues/315),
  [#316](https://github.com/barryrwilson/Rimward/issues/316)), plus station
  approach, jump arrival, and bridge security/loopback hardening
  ([#48](https://github.com/barryrwilson/Rimward/issues/48)–[#50](https://github.com/barryrwilson/Rimward/issues/50),
  [#180](https://github.com/barryrwilson/Rimward/pull/180),
  [#210](https://github.com/barryrwilson/Rimward/pull/210)–[#212](https://github.com/barryrwilson/Rimward/pull/212),
  [#262](https://github.com/barryrwilson/Rimward/pull/262),
  [#263](https://github.com/barryrwilson/Rimward/pull/263),
  [#268](https://github.com/barryrwilson/Rimward/issues/268),
  [#302](https://github.com/barryrwilson/Rimward/issues/302),
  [#308](https://github.com/barryrwilson/Rimward/issues/308)).
- **Developer & verification tooling:** Node.js pinned to `24.14.1` via
  `.nvmrc`, production JS budget and runtime `three` module-boundary gate
  ([#107](https://github.com/barryrwilson/Rimward/pull/107)), and an expanded
  headless `test:boot` regression suite covering 70+ gameplay, visual,
  celestial, landmark, ship-switch, and gate fly-through checks.

### Distribution and verification

- Extract `rimward-v0.2.0-dist.zip` and serve its `dist/` directory over HTTP
  at the origin root (for example,
  `python -m http.server 8000 --bind 127.0.0.1 --directory dist`, then open
  `http://localhost:8000/`). Opening `dist/index.html` directly over `file://`
  or below a URL subpath is not supported because built assets use
  root-absolute `/assets/` URLs.
- Published assets (`rimward-v0.2.0-dist.zip`,
  `rimward-v0.2.0-dist.zip.sha256`, and `release-manifest.json`) are built and
  verified locally against the exact tagged commit with `npm run build`,
  `npm run test:boot`, and `npm run release:package`.

## v0.1.0 — 2026-08-29

Rimward v0.1.0 is the first versioned, downloadable release of the browser
space sandbox. It is distributed as a static `dist/` archive; no hosted
deployment is part of this release.

### Player-visible highlights

- Fly, fight, trade, mine, explore, complete missions, build faction
  reputation, and own ships in a persistent browser world.
- Browse the 245-entry Models reference by faction and ship class, including
  trader and pirate liveries and clearer loading progress.
- Configure mouse sensitivity, inverted axes, conflict-aware key bindings,
  and separate music, effects, voice, and UI volume.
- Use three manual Berth Records alongside autosave, recover from runtime
  errors, and retain the zero-cost death-recovery path.

### Developer and verification tooling

- The source repository's loopback-only agent bridge can observe and play the
  same game, including a live, ordinary-physics outer-pad approach, dock, and
  undock. The bridge requires a source checkout, Node.js, and a debug-enabled
  Chrome session; it is not bundled in the static `dist/` download.

### Known limitations

- RW-010, the Models summary card, is deferred until after v0.1.0. Enhanced
  Models loading retry and disposal work is also not included.
- Distribution is download-only. There is no hosted service or deployment to
  roll back for v0.1.0.
- The extracted `dist/` directory must be served over HTTP at an origin root.
  Direct `file://` use and subpath-only hosting are not supported because the
  generated build uses root-absolute `/assets/` URLs.
- Berth Records are overwrite-only: slots cannot be renamed, annotated, or
  deleted, and manual berths do not replace autosave or automatic recovery.

### Verification and security

The GitHub Release is published only from a full 40-character commit SHA that
passes the repository's `Release candidate` workflow. That workflow performs a
locked install, production build, full boot harness, seven focused regressions,
the agent bridge smoke, Models and OPT-001 live-browser probes with console
capture, and full plus production dependency audits. The attached
`release-manifest.json`, checksum, and `release-verdict.json` bind the archive
and evidence to the exact released SHA.

Both dependency audit trees must report zero high or critical findings. The
GLTF CLI's declared `sharp~0.34.5` range does not yet include the exact
`sharp@0.35.4` override used here. This deliberate development-tool exception
was compatibility-tested through clean install/build/boot, validation of all
228 ship GLBs, representative ship optimization, and PNG-to-WebP texture
compression. The deployable runtime dependency graph remains `three` only.
