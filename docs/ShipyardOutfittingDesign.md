# RIMWARD Shipyard, Flexible Outfitting, T1–T4 Catalog, Subsystem Damage & Curated Placement Design

| Field | Value |
|---|---|
| **Title** | RIMWARD Expanded Shipyard, Flexible Outfitting & Curated Placement |
| **Date** | 2026-12-04 |
| **Status** | Proposed design blueprint (no `src/` changes in this document) |
| **Scope** | Unified Drydock UI, curated 3D/2D hardpoint placement, Magical Module Locker, complete T1–T4 weapon & equipment matrix across all 10 factions, lightweight Power/Mass/Heat budgets, configurable fire groups, and simple 4-channel subsystem damage |
| **Supersedes (for this expansion)** | Wave 63/67/115 catalog freezes (`docs/ShpDesign.md`, `docs/Shp03WeaponsDesign.md`, `docs/ShpRemainingCatalogDesign.md`) — historical docs remain unedited; this brief is the successor owner spec for the new outfitting wave |

---

## 1. Owner-Locked Design Decisions

These five pillars anchor the entire design and bound implementation complexity cleanly:

1. **Placement Style — Curated Hardpoint Sockets:** Each hull class defines authored 3D socket anchors snapped onto the actual hull mesh via `sampleSurfacePoint` (`src/systems/turret-rig.js`). No free-form drag-anywhere skin placement in this wave. Guarantees clean silhouettes across all faction GLBs and living hulls, accurate firing-arc visuals, keyboard accessibility, and `window.rimward` Agent API parity.
2. **Engineering Budgets — Lightweight:** Build constraints use **Slot Size (`S / M / L`) + Power (`MW`) + Mass (`t` → flight envelope) + Thermal (`Heat Cap / Cooling`)**. No per-module flight power-priority switching or reactor pip micromanagement.
3. **Damage & Functionality — Simple Grouped Subsystems (Round 1):** Extend today's single `engine` channel into **4 grouped channels** (`engine`, `weapons`, `shields`, `sensors`) with 3 clear states (`Nominal / Degraded / Offline`) and out-of-combat reboot. Socket records still carry physical `facing` so per-socket damage can be layered later without schema breaks.
4. **Shipyard & Module Economy — Magical Global Locker + Faction Yards:** Matching RIMWARD's magical hangar philosophy (`SHP-02`), owned modules live in a dock-global **Magical Module Locker** and can be swapped freely across owned hulls at any station. Every dock stocks T1–T2 baseline gear; **T3 (`Known`/`Trusted`) and T4 (`Sworn`) faction-pattern gear** is stocked by faction yards to reward standing and exploration across the 101-system rim.
5. **Living Ships — Unified Interface (For Now):** `hullKind: 'living'` hulls (Beautiful Ones, Unknowables, and starter living `light`) share the exact same socket counts, budgets, and outfitting interface as plated hulls without flipping `hullKind` or requiring a separate organ-growth UI yet.
6. **Starter Ship Feel:** A fresh New Game starts with a living `light` hull pre-fitted with **lowest-tier (T1) weapons, T1 Mining Laser Mk I, T1 core modules, and 1× T1 Small Cargo Rack**, preserving early-game onboarding while opening a full T1 → T4 upgrade curve.
7. **Catalog Scope:** Author the full **T1–T4 Weapons & Equipment Matrix** up front so progression, faction identity, and save schemas are coherent from Phase 1.

---

## 2. Current Codebase Baseline (Verified Inventory)

| Surface | Live State Today | Source |
|---|---|---|
| Hull classes | 6 classes: `light`, `cutter`, `heavy`, `freighter`, `ace`, `frigate` (`cargo`: 20 / 32 / 48 / 160 / 20 / 80) | `src/game/state.js:L41-L52` |
| Hull prices & rep | `YARD_LIST_UU` (8k / 11k / 20k / 24k / 28k / 80k), `MIN_REP` (0 / 0 / 0 / 0 / 10 / 25), rank discounts 5/10/15% | `src/game/shipyard.js:L18-L122` |
| Mount limits | `MOUNT_TABLE` (only gates `missile` and `turret` on `heavy`, `ace`, `frigate`) | `src/game/state.js:L101-L108` |
| Weapons | 6 fixed keys: `cannon`, `disruptor`, `mining` (Mk I–IV ladder), `missile` (`dart`), `turret` (`auto`/`auto2`), `psionic` | `src/game/state.js:L118-L183`, `src/game/weapon-fit.js:L42-L72` |
| Heat & Power | `HEAT { max: 100, coolPerSec: 12, overheatUnlockAt: 40 }`; `POWER { max: 100, regenPerSec: 8, afterburnerPerSec: 16 }` | `src/game/state.js:L184-L185` |
| Defense & Damage | `screen` (40%) → `shell` (60%) → `hull`; `aft` or `KeyK` (`preferEngine`) damages `engine` (`engineOut` ≤ 30%) | `src/game/state.js:L196-L334`, `src/game/subsys-aim.js:L1-L42` |
| Repair pricing | `REPAIR_RATES { hull: 0.9, screen: 0.3, shell: 0.5, engine: 0.6 }` × `REPAIR_CLASS_MULT` (3–8) | `src/game/state.js:L77-L97` |
| Flight envelope | `applyFlightEnvelope` copies `SHIP_CLASSES[k]` onto `ctx.config.ship`; turn rate in `flight-feel.js` (`TURN_MAX`, `TURN_MIN_RADIUS`, `HOVER_RCS`) | `src/game/hangar.js:L568-L583`, `src/game/flight-feel.js:L10-L66` |
| Dock services | 10 frozen keys (`1–9`, `0`): `Digit 6 = outfitting`, `Digit 0 = shipyard` | `src/game/agent-schema.js:L24-L26`, `src/systems/station.js:L8694-L8849` |
| Shipyard desk | Hangar + Yard panes, 3D turntable previews (`mountYardPreview`) | `src/systems/shipyard-desk.js:L573-L785`, `src/systems/yard-preview.js:L439-L474` |
| 3D Hull mounting | `turret-rig.js` raycasts hull skin (`sampleSurfacePoint`), aligns normal basis, animates slew/recoil, checks hemispheres | `src/systems/turret-rig.js:L176-L532` |
| Persistence | `rimward-save-v1` envelope `v:2`, `WORLD_FIELDS`, flat allowlisted hangar rows (`cap 8`), `save-migrate.js` | `src/game/save.js:L126-L187`, `src/game/hangar.js:L227-L336`, `src/game/save-migrate.js` |
| HUD invariants | Empty 80 px aim hub (`HUD-01`); `hudFamily` reads `hullKind` (`HUD-02`); WPN text shows active group `1–5` | `src/systems/hud.js:L288-L307` |

### Hard Invariants Preserved

- **Dock Root Hotkeys:** `DOCK_KEY_SERVICES` keeps all 10 keys in exact order (`Digit 6 = outfitting`, `Digit 8 = launch`, `Digit 9 = epics`, `Digit 0 = shipyard`).
- **HUD-01 Empty Hub:** Never add gauges, pips, or subsystem boxes inside the 80 px `.rw-reticle` hub.
- **HUD-02 Living Identity:** Fitting any weapon or equipment never mutates `hullKind`. Unknowables hulls remain `'living'` on every path.
- **Zero Per-Frame Combat Allocations & Shared 3D Caches:** New mounted weapon/turret visuals follow `turret-rig.js`'s `userData.shared = true` geometry/material cache and module-scope scratch vectors.
- **Text-Safe DOM:** All UI nodes built with `h()` / `textContent`; zero `innerHTML` with world/catalog/save strings.
- **JSON-Safe Allowlisted Persistence:** Prototype-safe `Object.hasOwn`, fresh literal builds, unknown keys dropped, catalog stats never read from saves.
- **No Arbitrage:** Module resale is fixed at `60%` of authored list price (below the `85%` minimum Sworn purchase price).

---

## 3. Curated Hull Socket Blueprint (All 6 Classes)

Every ship class defines three slot layers:
1. **External Hardpoints** — visible 3D anchors snapped to hull surfaces, each with a `size` (`S | M | L`), `mountType` (`fixed | flex | ordnance | turret | utility`), `facing` (`fore | aft | dorsal | ventral | port | starboard`), and 3D `anchorHint` (`{ normal, zFrac, xFrac }` consumed by `sampleSurfacePoint`).
2. **Internal Bays** — universal compartments (`size: S | M | L`) that hold **any** internal equipment (cargo racks, armor, shield boosters, heat sinks, smuggler holds, refineries, cabins, brigs, field repair, stealth rigs).
3. **Core Sockets** — 4 dedicated architecture sockets (`reactor`, `drives`, `shields`, `sensors`) matched to the hull's core size (`S` for light/cutter/ace, `M` for heavy/freighter, `L` for frigate).

### Size Compatibility Rule
- **Down-fitting allowed:** `S` fits in `S / M / L`; `M` fits in `M / L`; `L` fits in `L` only.
- **Mount-type compatibility:**
  - `fixed`: Direct-fire guns (Energy, Kinetic, Disruptor/EMP) + Mining/Beam tools.
  - `flex`: Everything `fixed` accepts **plus** Light Utility tools (Tractor/Scoop, Chaff/Flare Pod, Sensor/ECM Pod) and Small Ordnance Pods.
  - `ordnance`: Launchers (Dart Rack, Torpedo Tube, Swarm Pod) or `fixed` weapons one size down.
  - `turret`: Auto Turrets (Point-Defense, Pulse, Autocannon, Flak, Mining/Tractor Turret) with full hemisphere arc centered on the socket's outward normal.
  - `utility`: Aft/dorsal utility gear (Mine/Decoy Dispenser, Chaff/Flare Pod, Tractor/Salvage Boom, Mining Head, Point-Defense Turret).

### Class Socket & Baseline Table

| Class | Core Size | Dry Mass (t) | Base Hull Hold | External Hardpoints (Curated IDs) | Internal Bays | Stock Yard Fit (Matches Live Baseline) |
|---|---|---|---|---|---|---|
| **light** | `S` | 45 | 10 | `hp_fore_l` (S fixed, fore)<br>`hp_fore_r` (S fixed, fore)<br>`hp_chin` (S flex, fore) | `int_s1` (S)<br>`int_s2` (S) | Fore-L: Pulse Cannon S1<br>Fore-R: Ion Disruptor S1<br>Chin: Mining Laser S1 (Mk I)<br>`int_s1`: Cargo Rack S1 (+10 = **20 hold**)<br>Core: T1 S Reactor/Drives/Shields/Sensors |
| **cutter** | `S` | 58 | 12 | `hp_fore_l` (S fixed, fore)<br>`hp_fore_r` (S fixed, fore)<br>`hp_nose` (M ordnance/flex, fore)<br>`hp_aft` (S utility, aft) | `int_s1` (S)<br>`int_s2` (S)<br>`int_m1` (M) | Fore-L/R: Pulse Cannon S1, Ion Disruptor S1<br>Nose: empty (ready for M gun/darts/mining)<br>Aft: empty<br>`int_m1`: Cargo Rack M1 (+20 = **32 hold**)<br>Core: T1 S |
| **heavy** | `M` | 115 | 18 | `hp_fore_l` (M fixed, fore)<br>`hp_fore_r` (M fixed, fore)<br>`hp_belly` (M ordnance/flex, fore)<br>`hp_dorsal` (S turret, dorsal)<br>`hp_ventral` (S turret, ventral) | `int_s1` (S)<br>`int_s2` (S)<br>`int_m1` (M)<br>`int_m2` (M) | Fore-L: Pulse Cannon M1<br>Fore-R: Ion Disruptor M1<br>Belly: Mining Laser S1 (Mk I)<br>Dorsal/Ventral: empty (open turret seats)<br>`int_m1` + `int_s1`: Cargo M1+S1 (+30 = **48 hold**)<br>Core: T1 M |
| **ace** | `S` | 64 | 10 | `hp_fore_l` (M fixed, fore)<br>`hp_fore_r` (M fixed, fore)<br>`hp_wing_l` (S ordnance/flex, fore)<br>`hp_wing_r` (S ordnance/flex, fore)<br>`hp_dorsal` (S turret, dorsal) | `int_s1` (S)<br>`int_s2` (S)<br>`int_m1` (M) | Fore-L/R: Pulse Cannon M1, Ion Disruptor M1<br>Wing-L: Mining Laser S1; Wing-R/Dorsal: empty<br>`int_s1`: Cargo Rack S1 (+10 = **20 hold**)<br>Core: T1 S (High-Output tune) |
| **freighter** | `M` | 180 | 40 | `hp_fore_l` (S flex, fore)<br>`hp_fore_r` (S flex, fore)<br>`hp_dorsal` (M turret, dorsal)<br>`hp_ventral` (M turret, ventral)<br>`hp_aft` (M utility, aft) | `int_s1`, `int_s2` (S)<br>`int_m1`, `int_m2` (M)<br>`int_l1`, `int_l2`, `int_l3` (L) | Fore-L/R: Pulse Cannon S1, Mining Laser S1<br>Dorsal/Ventral/Aft: empty<br>`int_l1–l3`: 3× Cargo Rack L1 (+120 = **160 hold**)<br>Core: T1 M |
| **frigate** | `L` | 480 | 40 | `hp_bow_l` (L fixed, fore)<br>`hp_bow_r` (L fixed, fore)<br>`hp_ord_l` (M ordnance, port-fore)<br>`hp_ord_r` (M ordnance, stbd-fore)<br>`hp_tur_d1` (M turret, dorsal)<br>`hp_tur_v1` (M turret, ventral)<br>`hp_tur_p1` (M turret, port)<br>`hp_tur_s1` (M turret, starboard) | `int_s1`, `int_s2` (S)<br>`int_m1`, `int_m2`, `int_m3` (M)<br>`int_l1`, `int_l2`, `int_l3` (L) | Bow-L/R: Pulse Cannon L1, Ion Disruptor L1<br>`int_l1`: Cargo Rack L1 (+40 = **80 hold**)<br>All other bays/turrets open<br>Core: T1 L |

> **Stock Parity Check:** Every class leaves the yard with its **exact existing `SHIP_CLASSES[k].cargo`** (`20 / 32 / 48 / 20 / 160 / 80`), **exact flight envelope** (`massRatio === 1.0`), and **exact starter weapon availability** — while immediately allowing role specialization or blending by swapping modules in any slot.

### Example Blended Builds Enabled by This Layout
- **Armed Rim Miner (`heavy`):** Fore-L Autocannon M3, Fore-R Pulse Cannon M2, Belly Deepcore Lance Mk IV (`S4`), Dorsal+Ventral Point-Defense/Auto Turrets, Internals: Cargo M3 (+32) + Refinery Hopper M3 + Armor Bulkhead S2 + Heat Sink S2.
- **Q-Ship Blockade Runner (`freighter`):** Fore-L/R EMP Pulse S3 + Ion Disruptor S3, Dorsal+Ventral Flak/Auto Turrets M3, Aft Mine/Decoy Dispenser M2, Internals: Shielded Smuggler Hold L3 (+40 hidden) + Heavy Armor L3 + Shield Capacitor L2 + 2× Heat Sink M2 + Cold-Running Rig S3.
- **Bounty Interceptor (`cutter`):** Fore-L Railgun S3, Fore-R Ion Disruptor S3, Nose Heavy Dart Rack M2, Aft Chaff Pod S2, Internals: Reinforced Brig M2 + Shield Booster S2 + Overdrive Capacitor S2.
- **Deep-Rim Surveyor / Spy (`light`):** Fore-L Beam Laser S3 (handles Unknowables!), Fore-R Pulse Cannon S2, Chin Deep-Survey / Mining S3, Internals: Cold-Running Rig S3 + Field Repair Rig S2, Core: Lamplighter Cruise Drive S3 + Wolfeye Mk III (`S3`).

### Subtle Faction Hull Perks (Zero Extra Classes)
Buying a hull at a faction yard stamps `row.faction` (already live). Without adding a 7th class, faction hulls grant one small built-in **chassis affinity** (surfaced in Yard preview & Drydock spec):
- **Freehold Compact:** `+10%` internal bay mass efficiency (all-rounder cargo/flex hulls).
- **Ferrous Hegemony:** `+12%` base hull & armor integrity.
- **Veridian Combine:** `+10%` reactor MW output & precision sensor stability.
- **Red Ledger:** Built-in low-profile baffles (`-15%` suspicion / manifest signature).
- **Gilded Chain:** `+15%` base hull hold capacity (merchant prestige).
- **Congregation:** `+12%` shield shell capacity & faster out-of-combat shield reboot.
- **The Assembly:** `+12%` base thermal cooling rate.
- **Lamplighter Guild:** `+8%` cruise & afterburner efficiency.
- **Beautiful Ones:** `+10%` turn agility & `+15%` psionic/power regen.
- **Unknowables:** `+12%` shield screen regen & beam heat efficiency.

---

## 4. Lightweight Engineering Budgets

All ship stats are computed deterministically at refit/mount time by a pure helper (`src/game/ship-fit.js`) from `SHIP_CLASSES[classKey]` + faction perk + installed catalog modules. **Never persist computed flight/combat stats on the save blob.**

### 4.1 Power Budget (`MW`)
- `reactorMW`: supplied by Core Reactor (`core_reactor`).
- `usedMW`: sum of `mod.powerMW` across all fitted hardpoints, internals, and other core modules.
- **Refit Gate (Hard Cap):** Confirming a refit fails closed if `usedMW > reactorMW`.
- **Spare Power Bonus:**
  ```js
  const spareFrac = Math.min(0.40, Math.max(0, (reactorMW - usedMW) / reactorMW));
  effectivePowerRegen = basePowerRegen * (1 + spareFrac * 0.65); // up to +26%
  ```
  Excess reactor margin directly rewards lean builds with faster afterburner and psionic recovery.

### 4.2 Mass & Flight Envelope (`t`)
- `totalMass = hullDryMass + sum(mod.mass)` (cargo in hold adds a gentle capped penalty: `cargoUnits * 0.12 t`, capped at `0.15 * hullDryMass`, so a laden freighter feels heavier without stalling autopilot!).
- `optMass`: supplied by Core Drives (`core_drives`), calibrated so a stock T1 fit has `massRatio = totalMass / optMass ≈ 1.0`.
- **Bounded Modulation (Safe for Docking & Autopilot):**
  ```js
  const r = Math.max(0.55, Math.min(1.65, totalMass / optMass));
  const speedMult = clamp(1 / (0.65 + 0.35 * r), 0.78, 1.22) * driveCruiseMult;
  const turnMult  = clamp(1 / (0.60 + 0.40 * r), 0.75, 1.25) * driveTurnMult;
  const stopMult  = clamp(0.65 + 0.35 * r, 0.80, 1.30);
  ```
  - Applied onto `ctx.config.ship` (cruise, burn, creep, accel/damping) and passed as an optional multiplier to `hoverTurnRateFor` / `turnRateFor` (default `1.0`).
  - Keeping bounds within `0.78–1.25×` ensures `approachDock` corridors and `TURN_MIN_RADIUS` never break.

### 4.3 Thermal Budget (`Heat Cap & Cooling`)
- Base values: `heatMax = 100`, `coolPerSec = 12`, `overheatUnlockAt = 0.40 * heatMax` (exact live `HEAT`).
- Internal **Heat Sink / Radiator** modules add flat `+heatMax` and `+coolPerSec`.
- Weapons still fire into one shared `player.heat` pool; overheating still locks weapons + turrets until cooled to `overheatUnlockAt`.

---

## 5. Complete T1–T4 Weapons & Equipment Matrix

### 5.1 Tier Law, Pricing & Standing Gates

| Tier | Label | Standing Gate | Where Sold | Size Multipliers (`S / M / L`) | Philosophy |
|---|---|---|---|---|---|
| **T1** | Rim-Standard | `0` (Stranger) | Every dock | Cost `1× / 2.2× / 4.8×`<br>Power/Mass `1× / 1.7× / 2.8×`<br>Output `1× / 1.65× / 2.6×` | Stock starter baseline; cheap, dependable, zero quirks |
| **T2** | Commercial / Militia | `0` (Stranger) | Every yard | Same size scaling | First meaningful upgrade; introduces specialized sub-roles |
| **T3** | Faction-Pattern | `10` (Known) for S/M<br>`25` (Trusted) for L | Matching faction yards | Same size scaling | Strong faction identity & secondary perks; drives travel |
| **T4** | Rim-Grade / Experimental | `50` (Sworn) | Faction capitals / rare salvage | Same size scaling | Build-defining apex gear with explicit thermal/ammo/mass personality |

**Resale Law:** Uninstalled modules in the Magical Locker sell at any dock with a yard for **`60%` of authored list price** (rounded down). Swapping between hulls via the Locker is **free (0 UU)**.

---

### 5.2 Weapons Matrix (T1–T4)

All stats below show the **Small (`S`) baseline** (except inherently `M`-only launchers/weapons, noted explicitly). Medium (`M`) and Large (`L`) variants are generated deterministically from the same family template using the size multipliers above (with `M` / `L` suffix IDs, e.g., `pulse_cannon_s1`, `pulse_cannon_m1`, `pulse_cannon_l1`).

#### Direct-Fire Energy & Beam Weapons (`fixed` / `flex`)

| Family | T1 (Stock / Any) | T2 (Commercial / Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) | Role & Mechanics |
|---|---|---|---|---|---|
| **Pulse Cannon** (`energy`) | **Rim Pulse S1** — `8 dmg`, `6/s`, `1000 r`, `4 heat`, `4 MW`, `3 t`, **350 UU** *(starter)* | **Militia Pulse S2** — `10 dmg`, `6.2/s`, `1080 r`, `4.2 heat`, `5 MW`, `3.5 t`, **1,100 UU** | **Freehold Repeater S3** *(Freehold)* — `12 dmg`, `6.8/s`, `1150 r`, `4.0 heat`, `6 MW`, `4 t`, **3,800 UU** | **Assembly Sun-Pulse S4** *(Assembly)* — `15 dmg`, `7.2/s`, `1220 r`, `4.6 heat`, `8 MW`, `4.5 t`, **10,500 UU** | Balanced all-rounder; crisp bolt velocity (`1800 u/s`), reliable heat curve |
| **Beam Laser** (`beam`) | **Cutter Beam S1** — `5 dmg`, `5/s` tick, `620 r`, `5 heat`, `5 MW`, `3.5 t`, **500 UU** | **Tracking Beam S2** — `6.5 dmg`, `5/s`, `720 r`, `5.8 heat`, `6 MW`, `4 t`, **1,500 UU** | **Assembly Coherent Beam S3** *(Assembly)* — `8 dmg`, `5/s`, `840 r`, `5.5 heat`, `7 MW`, `4.5 t`, **4,600 UU** | **Unknowable Resonance Lance S4** *(Unknowables / Beautiful)* — `10.5 dmg`, `5/s`, `960 r`, `6.5 heat` + `3 pwr/s`, `9 MW`, `4 t`, **12,800 UU** | Continuous beam (`beam: true`); **couples with Unknowables**, zero lead needed, high sustained heat |
| **Plasma Lance** (`plasma`) | **Torch Bolt S1** — `18 dmg`, `1.8/s`, `760 r`, `10 heat`, `6 MW`, `4.5 t`, **650 UU** | **Slag Lance S2** — `23 dmg`, `1.9/s`, `820 r`, `11 heat`, `7 MW`, `5 t`, **1,900 UU** | **Gilded Thermal Lance S3** *(Gilded)* — `29 dmg`, `2.0/s`, `880 r`, `12.5 heat`, `9 MW`, `5.5 t`, **5,400 UU** | **Solar Crucible S4** *(Congregation)* — `38 dmg`, `2.1/s`, `940 r`, `15 heat` (`1.3× shell/hull`), `11 MW`, `6 t`, **13,500 UU** | Slow heavy bolt (`1050 u/s`), devastating vs. shell & hull, punishing heat |

#### Direct-Fire Kinetic Weapons (`fixed` / `flex` — Low Heat, Ammo-Fed)

| Family | T1 (Stock / Any) | T2 (Commercial / Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) | Role & Mechanics |
|---|---|---|---|---|---|
| **Autocannon** (`kinetic`) | **Rivet Gun S1** — `7 dmg`, `7.5/s`, `860 r`, `1.4 heat`, `180 ammo`, `2 MW`, `5 t`, **450 UU** | **Rotary Repeater S2** — `9 dmg`, `8.0/s`, `920 r`, `1.6 heat`, `220 ammo`, `2.5 MW`, `5.5 t`, **1,400 UU** | **Ferrous Shredder S3** *(Ferrous)* — `11 dmg` (`1.35× hull`), `8.5/s`, `980 r`, `1.8 heat`, `260 ammo`, `3 MW`, `6.5 t`, **4,400 UU** | **Bastion Vulcan S4** *(Ferrous)* — `14 dmg` (`1.5× hull/subsys`), `9.0/s`, `1040 r`, `2.2 heat`, `320 ammo`, `4 MW`, `7.5 t`, **11,800 UU** | Very low heat & power; weaker vs. screen (`0.75×`), shreds exposed hull & subsystems; cheap dock restock |
| **Railgun** (`rail`) | **Slug Driver S1** — `24 dmg`, `0.9/s`, `1350 r`, `8 heat`, `30 ammo`, `7 MW`, `5.5 t`, **750 UU** | **Gauss Rifle S2** — `31 dmg`, `0.95/s`, `1500 r`, `9 heat`, `36 ammo`, `8.5 MW`, `6 t`, **2,100 UU** | **Veridian Precision Rail S3** *(Veridian)* — `39 dmg` (`20%` shell pierce to subsys), `1.0/s`, `1680 r`, `10 heat`, `42 ammo`, `10 MW`, `6.5 t`, **5,800 UU** | **Audit Needle S4** *(Veridian)* — `50 dmg` (`30%` shell pierce), `1.05/s`, `1850 r`, `12 heat`, `48 ammo`, `12 MW`, `7 t`, **14,000 UU** | Ultra-fast sniper (`3200 u/s`), high power draw, excels with `KeyK` subsystem targeting |
| **Flak Cannon** (`flak`) | **Shrapnel Gun S1** — `14 dmg` (24 u burst), `2.0/s`, `640 r`, `3.5 heat`, `60 ammo`, `3 MW`, `5 t`, **600 UU** | **Militia Flak S2** — `18 dmg` (28 u burst), `2.2/s`, `700 r`, `4 heat`, `72 ammo`, `3.5 MW`, `5.5 t`, **1,700 UU** | **Freehold Airburst S3** *(Freehold)* — `22 dmg` (34 u burst), `2.4/s`, `760 r`, `4.2 heat`, `84 ammo`, `4.5 MW`, `6 t`, **4,800 UU** | **Iron Curtain Flak S4** *(Ferrous)* — `28 dmg` (40 u burst), `2.6/s`, `820 r`, `5 heat`, `96 ammo`, `5.5 MW`, `7 t`, **12,200 UU** | Proximity-detonating burst; punishes fast cutters/aces and can clear incoming seeker darts in front of you |

#### Electronic & Control Weapons (`fixed` / `flex` — Piracy & Capture)

| Family | T1 (Stock / Any) | T2 (Commercial / Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) | Role & Mechanics |
|---|---|---|---|---|---|
| **Ion Disruptor** (`disruptor`) | **Disruptor S1** — `10 dmg` (`2× shd/eng`, `0.25× hull`), `2.5/s`, `700 r`, `6 heat`, `5 MW`, `3.5 t`, **400 UU** *(starter)* | **Surge Disruptor S2** — `13 dmg`, `2.7/s`, `780 r`, `6.5 heat`, `6 MW`, `4 t`, **1,350 UU** | **Red Ledger Leech S3** *(Red Ledger)* — `16 dmg` (+drains target power/weapons), `2.9/s`, `860 r`, `7 heat`, `7.5 MW`, `4.5 t`, **4,500 UU** | **Silence Emitter S4** *(Red Ledger)* — `20 dmg` (`2.4× shd/subsys`, `0.2× hull`), `3.1/s`, `940 r`, `8 heat`, `9 MW`, `5 t`, **11,500 UU** | Premier shield-stripper & non-lethal capture tool; keeps quarry hull intact for surrender/ransom/brig |
| **Arc / EMP Pulse** (`emp`) | **Static Arc S1** — `14 subsys/shd`, `1.2/s`, `460 r`, `9 heat`, `6 MW`, `4 t`, **650 UU** | **Breaker Arc S2** — `19 subsys/shd`, `1.3/s`, `520 r`, `10 heat`, `7 MW`, `4.5 t`, **1,800 UU** | **Ledger Lock-Breaker S3** *(Red Ledger)* — `25 subsys/shd` (briefly stalls target weapons/drives), `1.4/s`, `580 r`, `11 heat`, `8.5 MW`, `5 t`, **5,200 UU** | **Null-Wave Arc S4** *(Unknowables / Gilded)* — `33 subsys/shd` (bleeds `25%` past thin screen), `1.5/s`, `640 r`, `13 heat`, `10 MW`, `5.5 t`, **13,000 UU** | Close-range brawler & boarding disabler; pairs cleanly with Q-ships and bounty hunters |

#### Mining & Utility Beams (`fixed` / `flex` / `utility`)

| Family | T1 (Stock / Any) | T2 (Commercial / Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) | Role & Mechanics |
|---|---|---|---|---|---|
| **Mining Laser** (`mining`) | **Mining Laser Mk I (`S1`)** — Hard `1`, `1.2 u/s`, `90 r`, `4 dmg`, `2 heat`, `3 MW`, `3 t`, **250 UU** *(starter)* | **Bore Laser Mk II (`S2`)** — Hard `2`, `2.0 u/s`, `115 r`, `6 dmg`, `2.6 heat`, `4.5 MW`, `3.5 t`, **1,400 UU** | **Ferrous Cutting Head Mk III (`S3`)** *(Ferrous / Any)* — Hard `3`, `3.1 u/s`, `140 r`, `9 dmg`, `3.4 heat`, `6 MW`, `4.5 t`, **4,200 UU** | **Deepcore Lance Mk IV (`S4`)** *(Veridian / Ferrous / Capitals)* — Hard `4`, `4.4 u/s`, `165 r`, `13 dmg`, `4.2 heat`, `8 MW`, `5.5 t`, **11,000 UU** | Exact live `MINING_LASERS` ladder preserved! Plus **M** mining variants (`1.5×` extract speed for Heavy/Freighter/Frigate dedicated miners) |
| **Tractor / Salvage Beam** (`tractor`) | **Pull Clamp S1** — `+40%` scoop range (`14 u`), pulls pods at `18 u/s`, `2 MW`, `3 t`, **500 UU** | **Salvage Beam S2** — `+80%` scoop range (`18 u`), `28 u/s` pull, `3 MW`, `3.5 t`, **1,400 UU** | **Lamplighter Tether S3** *(Lamplighter)* — `+130%` scoop range (`23 u`), `40 u/s` pull, `4 MW`, `4 t`, **3,900 UU** | **Gilded Snare Beam S4** *(Gilded)* — `+180%` scoop range (`28 u`), `55 u/s` pull, grabs drifting pods in combat, `5 MW`, `4.5 t`, **9,800 UU** | Dedicated salvager/miner/pirate quality-of-life mount; passive boost + active pull in its fire group |

#### Ordnance Launchers (`ordnance` — Ammo-Fed; `S` Pod & `M` Rack sizes)

| Family | T1 (Stock / Any) | T2 (Commercial / Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) | Role & Mechanics |
|---|---|---|---|---|---|
| **Seeker Darts** (`missile`) | **Light Dart Pod S1** — `16 dmg`, `0.5/s`, `1250 r`, `6 ammo`, `12 heat`, `3 MW`, `4 t`, **1,800 UU** | **Dart Rack M2** *(live classic)* — `22 dmg`, `0.45/s`, `1440 r`, `8 ammo`, `14 heat`, `5 MW`, `6.5 t`, **6,500 UU** | **Freehold Hunter Rack M3** *(Freehold)* — `28 dmg`, faster lock turn (`1.05 rad/s`), `10 ammo`, `15 heat`, `6 MW`, `7 t`, **12,000 UU** | **Beautiful Needle-Pod M4** *(Beautiful)* — `34 dmg`, agile seeker (`1.20 rad/s`), `12 ammo`, low `11 heat`, `7 MW`, `6 t`, **24,000 UU** | Agile anti-fighter guided seekers; dodgeable & counterable by chaff/PD |
| **Heavy Torpedo** (`torpedo`) | **Siege Tube M1** — `55 dmg`, `0.22/s`, `1600 r`, `3 ammo`, `280 u/s`, `18 heat`, `5 MW`, `9 t`, **3,200 UU** | **Breaker Torpedo M2** — `75 dmg`, `0.22/s`, `1750 r`, `4 ammo`, `300 u/s`, `20 heat`, `6 MW`, `10 t`, **7,800 UU** | **Ferrous Hammer M3** *(Ferrous)* — `98 dmg` (`1.4× hull`), `0.24/s`, `1900 r`, `5 ammo`, `7.5 MW`, `11.5 t`, **15,500 UU** | **Congregation Leviathan M4** *(Congregation)* — `130 dmg` (heavy shield+hull impact), `0.25/s`, `2050 r`, `6 ammo`, `9 MW`, `12.5 t`, **29,000 UU** | Slow capital-killer (`turn 0.45 rad/s`); deadly against heavies/frigates/disabled ships |
| **Swarm Pod** (`swarm`) | **Wasp Pod S1** — `4× 5 dmg` salvo, `0.35/s`, `1100 r`, `5 salvos`, `14 heat`, `3.5 MW`, `4.5 t`, **2,200 UU** | **Hornet Rack M2** — `5× 6 dmg`, `0.38/s`, `1250 r`, `6 salvos`, `16 heat`, `5.5 MW`, `7 t`, **7,200 UU** | **Red Ledger Terror Pod M3** *(Red Ledger)* — `6× 7 dmg` (`+resolve shock` on hit), `0.40/s`, `1350 r`, `7 salvos`, `7 MW`, `7.5 t`, **13,500 UU** | **Gilded Locust M4** *(Gilded)* — `7× 8 dmg` (overwhelms PD), `0.42/s`, `1450 r`, `8 salvos`, `8.5 MW`, `8 t`, **25,500 UU** | Saturation salvo; rattles NPC resolve for piracy surrenders & saturates enemy PD |
| **Aft Mine / Decoy** (`mine`) | **Chaff-Mine Dropper S1** — drops proximity mine (`26 dmg`) + breaks seeker lock behind hull, `6 ammo`, `2 MW`, `4 t`, **1,100 UU** | **Freighter Mine Rack M2** — `38 dmg` proximity mine, `8 ammo`, `3 MW`, `6 t`, **3,400 UU** | **Red Ledger Snare Mine M3** *(Red Ledger)* — `30 dmg` + heavy EMP engine drag on pursuers, `10 ammo`, `4 MW`, `6.5 t`, **7,500 UU** | **Lamplighter Star-Snare M4** *(Lamplighter)* — `48 dmg` + flash-blinds pursuer sensors (`sensors` bleed), `12 ammo`, `5 MW`, `7 t`, **16,500 UU** | Aft-facing defensive survival tool for freighters, miners, and smugglers breaking pursuit |

#### Auto Turrets (`turret` — Hemisphere-Bound Automatic Tracking)

| Family | T1 (Stock / Any) | T2 (Commercial / Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) | Role & Mechanics |
|---|---|---|---|---|---|
| **Pulse Auto Turret** (`turret_energy`) | **Watch Turret S1** — `3.5 dmg`, `2.8/s`, `700 r`, `1.8 heat`, `4 MW`, `5 t`, **2,200 UU** | **Auto Turret S2** *(live classic)* — `4.5 dmg`, `3.0/s`, `760 r`, `2.0 heat`, `5 MW`, `5.5 t`, **4,200 UU** | **Assembly Sentinel S3** *(Assembly)* — `6 dmg`, `3.4/s`, `860 r`, `1.9 heat`, `6.5 MW`, `6 t`, **8,500 UU** | **Veridian Overwatch S4** *(Veridian)* — `8 dmg`, `3.8/s`, `980 r`, `2.2 heat`, `8 MW`, `6.5 t`, **17,500 UU** | Reliable hemisphere pressure; never replaces manual main-gun skill |
| **Point-Defense Turret** (`turret_pd`) | **PD Repeater S1** — `2 dmg`, `5/s`, `520 r`, prioritizes incoming darts (`65%` intercept), `1 heat`, `3 MW`, `4 t`, **1,600 UU** | **Aegis PD S2** — `2.5 dmg`, `6/s`, `600 r`, `78%` dart intercept, `1.1 heat`, `4 MW`, `4.5 t`, **3,600 UU** | **Assembly Aegis PD S3** *(Assembly)* — `3 dmg`, `7/s`, `680 r`, `88%` dart/torp intercept, `1.0 heat`, `5 MW`, `5 t`, **7,400 UU** | **Congregation Ward PD S4** *(Congregation)* — `4 dmg`, `8/s`, `760 r`, `94%` intercept + anti-swarm, `1.2 heat`, `6.5 MW`, `5.5 t`, **15,500 UU** | Active anti-missile defense for freighters, heavies, and frigates |
| **Autocannon Turret** (`turret_kinetic`) | **Ball Turret S1** — `4 dmg`, `3.5/s`, `640 r`, `0.8 heat`, `200 ammo`, `2.5 MW`, `6 t`, **1,900 UU** | **Escort Ball S2** — `5.5 dmg`, `4.0/s`, `700 r`, `0.9 heat`, `260 ammo`, `3 MW`, `6.5 t`, **3,900 UU** | **Ferrous Flak-Ball S3** *(Ferrous)* — `7 dmg` (`1.3× hull`), `4.5/s`, `760 r`, `1.0 heat`, `320 ammo`, `4 MW`, `7.5 t`, **8,200 UU** | **Bastion Twin-Ball S4** *(Ferrous)* — `9.5 dmg` (`1.4× hull`), `5.0/s`, `820 r`, `1.2 heat`, `400 ammo`, `5 MW`, `8.5 t`, **17,000 UU** | Low-heat hull-shredding turret; frees thermal headroom for hot forward energy guns |
| **Utility Mining / Tractor Turret** (`turret_util`) | **Deck Clamp Turret S1** — auto-pulls nearby pods within `32 u`, `2.5 MW`, `4.5 t`, **1,500 UU** | **Auto-Cutter Turret M2** — auto-mines locked hardness 1–2 rock (`1.4 u/s`) + scoops pods, `5 MW`, `8 t`, **5,400 UU** | **Veridian Survey Turret M3** *(Veridian)* — hardness 1–3 (`2.2 u/s`) + `45 u` pod pull, `6.5 MW`, `9 t`, **11,500 UU** | **Ferrous Quarry Rig M4** *(Ferrous)* — hardness 1–4 (`3.2 u/s`) + `60 u` pod pull, `8 MW`, `10.5 t`, **22,000 UU** | Lets Freighters & Frigates operate as industrial rigs while main guns watch for pirates |

---

### 5.3 Core Architecture Matrix (T1–T4, Sized `S / M / L`)

Stats shown for **`S` Core** (`M` = `1.8×` capacity/MW/mass, `L` = `3.6×` capacity/MW/mass).

| Core Socket | T1 (Stock / Any) | T2 (Commercial / Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) |
|---|---|---|---|---|
| **Reactor** (`core_reactor`) | **Stock Plant S1** — `28 MW`, `100 pwr`, `8/s`, `8 t`, **600 UU** | **Militia Plant S2** — `36 MW`, `115 pwr`, `9.2/s`, `9 t`, **2,200 UU** | **Veridian Grid S3** *(Veridian)* `45 MW`, `125 pwr`, `10.5/s`, `9.5 t`, **6,400 UU** *(or **Gilded Overclock S3**: `50 MW`, `+15%` heat)* | **Assembly Fusion Heart S4** *(Assembly)* — `58 MW`, `145 pwr`, `12.5/s`, `10 t`, **15,000 UU** *(or **Beautiful Living Core S4**: `52 MW`, `160 pwr`, `14/s`)* |
| **Drives** (`core_drives`) | **Stock Drives S1** — `opt 68 t`, `1.00×` cruise/turn, `4 MW`, `7 t`, **600 UU** | **Agile Thrusters S2** (`+10%` turn, `opt 74 t`) **OR** **Cruise Drives S2** (`+10%` cruise, `opt 78 t`), **2,100 UU** | **Lamplighter Wayfarer S3** *(Lamplighter)* — `+16%` cruise, `-15%` burn drain, `opt 88 t`, **6,200 UU** *(or **Freehold Vector S3**: `+16%` turn, `opt 86 t`)* | **Beautiful Slip-Gait S4** *(Beautiful)* — `+20%` turn, `+14%` cruise, `opt 98 t`, **14,500 UU** *(or **Ferrous Heavy-Haul S4**: `opt 125 t`, ignores heavy armor penalty)* |
| **Shield Gen** (`core_shields`) | **Stock Emitter S1** — `1.00×` shd (`40/60`), `3s/15s` delay, `4 MW`, `6 t`, **650 UU** | **Quick-Screen S2** (`+15%` shd, `2.2s` screen delay) **OR** **Deep-Shell S2** (`+25%` shd, `30/70` split), **2,300 UU** | **Congregation Aegis S3** *(Congregation)* — `+42%` shd, `-20%` reboot time, `6 MW`, `7.5 t`, **6,800 UU** | **Unknowable Field Loom S4** *(Unknowables / Veridian)* — `+60%` shd, `1.8s` screen delay, `+25%` regen, `7.5 MW`, `7 t`, **16,000 UU** |
| **Sensors** (`core_sensors`) | **Stock Array S1** — base range (`600 u`), `2 MW`, `3 t`, **300 UU** | **Wolfeye Mk I (`S2a`)** — numerical resolve + contact arc + `-12.5%` spy suspicion (**400 UU**, *live classic*)<br>**Wolfeye Mk II (`S2b`)** — Q-ship reveal + closure + `-25%` spy suspicion (**900 UU**, *live classic*) | **Lamplighter Deep-Eye S3** *(Lamplighter / Veridian)* — all Mk II + `+35%` lock/contact range + wreck/landmark ping + `-32%` spy suspicion, `3.5 MW`, `3.5 t`, **4,200 UU** | **Assembly Omniscient S4** *(Assembly / Veridian)* — all Mk III + `+55%` range + auto-reads enemy subsystem health + `-38%` spy suspicion, `4.5 MW`, `4 t`, **11,000 UU** |

---

### 5.4 Internal Bay Equipment Matrix (T1–T4, Sized `S / M / L`)

Stats shown for **`S` Bay** (`M` = `2×` capacity/effect, `L` = `4×` capacity/effect, matching `S=10 / M=20 / L=40` cargo hold cleanly!).

| Module Family | T1 (Any) | T2 (Any) | T3 (Faction / Known–Trusted) | T4 (Capital / Sworn) | Career / Role Effect |
|---|---|---|---|---|---|
| **Cargo Rack** (`int_cargo`) | **Rack S1** — `+10` hold, `0 MW`, `2 t`, **300 UU** | **Rack S2** — `+14` hold, `0 MW`, `2.5 t`, **600 UU** *(live step)* | **Gilded High-Density S3** *(Gilded)* — `+18` hold, `0 MW`, `3 t`, **2,400 UU** | **Gilded Vault Rack S4** *(Gilded)* — `+24` hold, `0 MW`, `3.5 t`, **6,800 UU** | Trade & mining bulk capacity; M/L variants scale `2×` / `4×` (`L4` = `+96` hold per bay!) |
| **Smuggler / Shielded Hold** (`int_smuggler`) | **False Bulkhead S1** — `+6` hold, hides guns (`concealedMounts` Q-ship bluff), `1 MW`, `3 t`, **900 UU** *(live classic)* | **Shielded Hold S2** — `+10` hold, hides guns + contraband scan mask, `1.5 MW`, `3.5 t`, **2,200 UU** | **Red Ledger Ghost Bay S3** *(Red Ledger)* — `+14` hold, `+15%` bluff odds, masks cargo manifest, `2 MW`, `4 t`, **5,200 UU** | **Gilded Phantom Vault S4** *(Gilded / Red Ledger)* — `+18` hold, `+25%` bluff odds, masks contraband & hot cargo, `2.5 MW`, `4.5 t`, **12,000 UU** | Evolves `concealedMounts` into real build craft for pirates, smugglers, and Q-ships |
| **Armor Bulkhead** (`int_armor`) | **Steel Plate S1** — `+30` hull, `-10%` subsys bleed, `0 MW`, `7 t`, **500 UU** | **Composite Plate S2** — `+50` hull, `-18%` subsys bleed, `0 MW`, `9 t`, **1,600 UU** | **Ferrous Reactive S3** *(Ferrous)* — `+75` hull, `-28%` subsys bleed, `+20%` subsys HP, `0 MW`, `11 t`, **4,600 UU** | **Bastion Monolith S4** *(Ferrous)* — `+110` hull, `-38%` subsys bleed, `+35%` subsys HP, `0 MW`, `13 t`, **11,500 UU** | Turns nimble hulls into brawlers or makes freighters/heavies shrug off subsystem focus |
| **Shield Booster** (`int_shield`) | **Cap Bank S1** — `+25` shield, `3 MW`, `3.5 t`, **550 UU** | **Cap Bank S2** — `+45` shield, `+10%` regen, `4 MW`, `4.5 t`, **1,750 UU** | **Veridian Barrier Bank S3** *(Veridian)* — `+70` shield, `+18%` regen, `5.5 MW`, `5 t`, **5,000 UU** | **Congregation Sanctuary S4** *(Congregation)* — `+105` shield, `+25%` regen, `-15%` delay, `7 MW`, `6 t`, **12,500 UU** | Scales shield durability on combat or escort rigs at a real MW cost |
| **Heat Sink / Radiator** (`int_heatsink`) | **Coolant Loop S1** — `+18` heat cap, `+2.5/s` cool, `1 MW`, `3 t`, **450 UU** | **Vane Radiator S2** — `+32` heat cap, `+4.5/s` cool, `1.5 MW`, `3.5 t`, **1,400 UU** | **Assembly Cryo-Bus S3** *(Assembly)* — `+50` heat cap, `+7/s` cool, `2 MW`, `4 t`, **4,200 UU** | **Assembly Zero-Sink S4** *(Assembly)* — `+75` heat cap, `+10.5/s` cool, lowers overheat unlock to `30%`, `2.5 MW`, `4.5 t`, **10,500 UU** | Unlocks sustained beam / plasma / multi-turret builds without constant lockout |
| **Field Repair Rig** (`int_repair`) | **Patch Kit S1** — out-of-combat repairs `1.5 hull/s` + `2.5 subsys/s` (after 10 s calm), `2 MW`, `4 t`, **800 UU** | **Auto-Patcher S2** — `2.8 hull/s` + `4.5 subsys/s`, `3 MW`, `4.5 t`, **2,400 UU** | **Congregation Mender S3** *(Congregation)* — `4.5 hull/s` + `7 subsys/s` (after 7 s calm), `4 MW`, `5 t`, **6,000 UU** | **Beautiful Symbiont S4** *(Beautiful / Congregation)* — `6.5 hull/s` + `10 subsys/s` (even slow trickle under fire), `5 MW`, `4.5 t`, **14,000 UU** | Deep-rim endurance & exploration; reduces forced yard returns |
| **Ore Refinery Hopper** (`int_refinery`) | **Sifter S1** — `+15%` mining yield/rate, `2 MW`, `4 t`, **700 UU** | **Crusher Hopper S2** — `+28%` mining yield/rate, `3 MW`, `5 t`, **2,100 UU** | **Veridian Assay Mill S3** *(Veridian)* — `+42%` mining rate + `+15%` bonus rare ore roll, `4 MW`, `5.5 t`, **5,500 UU** | **Ferrous Deep-Smelter S4** *(Ferrous)* — `+60%` mining rate + `+25%` bonus ore, `5 MW`, `6.5 t`, **13,000 UU** | Turns any hull with a mining laser into a serious industrial earner |
| **Cold-Running / Stealth Rig** (`int_stealth`) | **Baffle Vent S1** — `-18%` enemy lock range & spy suspicion rate, `2 MW`, `3 t`, **750 UU** | **Shadow Shroud S2** — `-30%` lock range & suspicion rate, `3 MW`, `3.5 t`, **2,200 UU** | **Red Ledger Veil S3** *(Red Ledger)* — `-42%` lock range, `-35%` suspicion, slower pirate aggro, `4 MW`, `4 t`, **5,800 UU** | **Unknowable Hush Rig S4** *(Unknowables / Red Ledger)* — `-55%` lock range, `-45%` suspicion, breaks seeker lock faster, `5 MW`, `4 t`, **13,500 UU** | Purpose-built for courier shadowing, espionage, and quiet smuggling |
| **Passenger Cabin** (`int_cabin`) | **Berth S1** — `+4` passenger seats, `1 MW`, `3.5 t`, **500 UU** | **Transit Cabin S2** — `+8` seats, `+10%` passenger fare, `1.5 MW`, `4.5 t`, **1,600 UU** | **Congregation Pilgrim Deck S3** *(Congregation)* — `+14` seats, `+20%` fare, `2 MW`, `5.5 t`, **4,400 UU** | **Gilded Stateroom S4** *(Gilded)* — `+20` seats, `+35%` VIP fare, `2.5 MW`, `6 t`, **11,000 UU** | Expands passenger careers on cutters, heavies, freighters, and frigates |
| **Reinforced Brig** (`int_brig`) | **Holding Cells S1** — `+4` prisoner capacity, `+10%` handover bonus, `1 MW`, `4 t`, **600 UU** | **Bounty Brig S2** — `+8` capacity, `+20%` handover bonus, `1.5 MW`, `5 t`, **1,800 UU** | **Freehold Marshal Brig S3** *(Freehold)* — `+12` capacity, `+30%` handover + `+1` standing bonus, `2 MW`, `6 t`, **4,800 UU** | **Veridian Detainer S4** *(Veridian)* — `+18` capacity, `+45%` handover + `+1` standing, `2.5 MW`, `7 t`, **11,500 UU** | Directly rewards RIMWARD's #273 prisoner-capture bounty loop |
| **Chaff / Countermeasure Bay** (`int_chaff`) | **Flare Tube S1** — auto-fires when incoming dart closes (`4 charges`, `60%` spoof), `1 MW`, `2.5 t`, **650 UU** | **Chaff Pod S2** — `6 charges`, `75%` spoof, `1.5 MW`, `3 t`, **1,800 UU** | **Freehold Decoy Bus S3** *(Freehold)* — `9 charges`, `85%` spoof, `2 MW`, `3.5 t`, **4,500 UU** | **Assembly Prism Array S4** *(Assembly)* — `12 charges`, `92%` spoof (works vs. torps/swarms), `2.5 MW`, `4 t`, **10,800 UU** | Automatic low-friction counterplay to NPC darts (`Incoming dart.`) without adding another flight hotkey |
| **Ammo Magazine** (`int_ammo`) | **Feed Drum S1** — `+35%` kinetic/ordnance ammo max, `0 MW`, `3.5 t`, **450 UU** | **Auto-Loader S2** — `+65%` ammo max, `+8%` kinetic ROF, `1 MW`, `4.5 t`, **1,400 UU** | **Ferrous Munitions Bay S3** *(Ferrous)* — `+100%` ammo max, `+14%` kinetic/ordnance ROF, `1.5 MW`, `5.5 t`, **4,200 UU** | **Bastion Arsenal S4** *(Ferrous)* — `+150%` ammo max, `+20%` ROF, `2 MW`, `6.5 t`, **10,500 UU** | Enables sustained ballistic/missile-boat builds on deep patrols |

---

## 6. Simple 4-Channel Subsystem Damage & Functionality (Round 1)

### 6.1 Channels & States
Every live ship state (`createShipState`) carries 4 grouped subsystem integrity channels (alongside `screen`, `shell`, `hull`). Max integrity starts from `SHIP_CLASSES[classKey].engine` (boosted by Armor Bulkheads):

| Channel | State Thresholds | Degraded (`30% < f < 50%`) | Offline (`f <= 30%`, `*Out = true`) | Out-of-Combat Reboot |
|---|---|---|---|---|
| **Engine** *(live)* | Nominal `≥50%` / Degraded / Out `≤30%` | `−25%` cruise & turn rate | `engineOut`: limp speed, no afterburner | After `30 s` calm, crawls past `35%` *(existing)* |
| **Weapons** | Nominal `≥50%` / Degraded / Out `≤30%` | `+35%` heat/shot, `−20%` turret slew | `weaponsOut`: guns & turrets offline | After `12 s` not hit, reboots to `35%` |
| **Shields** | Nominal `≥50%` / Degraded / Out `≤30%` | `+50%` recharge delay, `−30%` regen | `shieldsOut`: screen & shell stop recharging | After `15 s` calm, reboots to `35%` |
| **Sensors** | Nominal `≥50%` / Degraded / Out `≤30%` | `−40%` lock & contact-arc range | `sensorsOut`: no lead pip / contact arc (visual firing still works) | After `10 s` calm, reboots to `35%` |

### 6.2 Hit Routing in `applyHit`
1. **Shields always peel first** (`screen → shell`), except weapons with explicit `shieldPierce` (Railguns T3–T4 / EMP T4 bleed a small fraction onto subsystems).
2. **After shields drop:**
   - If player targeted a specific subsystem via `KeyK` (`preferSubsystem ∈ {'engine','weapons','shields','sensors'}` and that channel isn't already `*Out`): route remaining damage × `(w.subsysMult ?? 1)` into that subsystem (skipping hull on that hit until `*Out`, generalizing Wave 100's `preferEngine` law).
   - Otherwise, **directional bleed** (reduced by fitted Armor Bulkhead `subsysBleedResist`):
     - `facet === 'aft'` → **Engines** (`×2`, exact live law).
     - `facet === 'fore'` → `30%` bleed to **Weapons** (or **Sensors** when `hull < 50%`).
     - `facet === 'flank'` (port/stbd/dorsal/ventral) → `25%` bleed to **Shields** or **Weapons**.
   - Hull still takes `remaining * hullMult`; disabled (`15%`) and destroyed thresholds stay untouched.
3. **Expanded `KeyK` Targeting (`src/game/subsys-aim.js`):**
   - `KeyK` cycles `null (Hull)` → `'engine'` → `'weapons'` → `'shields'` → `'sensors'` → `null`.
   - Target HUD rail keeps one clean subsystem row (`SUBSYS: ENGINE` / `WEAPONS` / `SHIELDS` / `SENSORS`) with its bar — **zero changes to the 80 px aim hub**.
   - Player Plant aux panel displays compact status words (`ENG / WPN / SHD / SNS`: `OK / DMG / OUT`).
4. **Yard Repair Rates (`REPAIR_RATES`):**
   - `hull: 0.9`, `screen: 0.3`, `shell: 0.5`, `engine: 0.6`, `weapons: 0.55`, `shields: 0.5`, `sensors: 0.45` (multiplied by `REPAIR_CLASS_MULT` as today).
   - Dock contact (`dock()`) still recharges shields via umbilical; damaged subsystems repair cleanly via `act.repairAll()` (preserving #371 starter partial-repair accessibility).

---

## 7. Unified Drydock & Curated Placement Interface

### 7.1 Dock Entry & Tab Structure
- **No dock hotkey breaks:**
  - `Digit 0` (`Shipyard`) opens the Drydock on **Tab 1 — Hangar** (or **Tab 2 — Yard**).
  - `Digit 6` (`Outfitting`) opens the same Drydock directly on **Tab 3 — Outfit & Fit**.
- **Four Drydock Tabs (Level-2 tab keys `1–4` or click):**
  1. **Hangar** — Owned hulls (cap 8), active mount, sell, rename, Beautiful training, Gilded graft, **quick Role Summary** per stored ship.
  2. **Yard** — Buy hulls at this faction's dock with 3D turntable preview **plus** curated slot-layout badge (`2M Fore · 1M Ord · 2S Tur · 4 Bays`) and chassis affinity before confirming papers.
  3. **Outfit & Placement** — The 3-pane curated placement bay (below).
  4. **Locker** — Global Magical Module Locker: browse all owned spare modules, see which hull each installed item is on (with 1-click "Pull from parked hull"), buy/sell modules, restock ammo.

### 7.2 Three-Pane Curated Placement Layout (Tab 3)

```mermaid
flowchart LR
  subgraph L["Left Pane · Slots & Presets"]
    H["Hull Selector + 3 Role Presets"]
    HP["External Hardpoints (S/M/L + G1–G5)"]
    INT["Internal Bays (S/M/L)"]
    CORE["Core (Reactor / Drives / Shields / Sensors)"]
  end
  subgraph C["Center Pane · Interactive 3D Hull Bay"]
    CAM["Orbit 3D Hull · Fore / Top / Side / Aft · [2D Blueprint Toggle]"]
    PIN["Curated Socket Pins snapped via sampleSurfacePoint"]
    ARC["Live 3D Firing Cone / Turret Hemisphere + Mounted 3D Hardware"]
  end
  subgraph R["Right Pane · Catalog, Locker & Live Diff"]
    BUD["Budgets: Power MW · Mass/Handling · Heat/Cool"]
    DIFF["Before/After Spec Diff (DPS, Hold, Shd/Hull, Arcs)"]
    PICK["Compatible Modules: [Owned Locker (0 UU)] / [Yard Stock] · Filter by Role & T1–T4"]
    CART["Net Refit Quote · [Confirm Refit] / [Reset Draft]"]
  end
  L <--> C
  C <--> R
```

### 7.3 Placement UX & Visual Mechanics
- **Interactive 3D Bay (Upgrading `src/systems/yard-preview.js`):**
  - Pointer drag orbits yaw/pitch; wheel zooms gently; quick buttons snap to `Fore`, `Top`, `Side`, `Aft`.
  - **Curated Socket Pins:** Each external hardpoint renders a subtle glowing anchor marker on the hull skin (colored by state: empty, fitted, selected, size mismatch). Clicking a pin selects that slot in both Left and Right panes and smoothly frames it.
  - **Live Firing-Arc Visualization:** Selecting a `fixed`/`flex`/`ordnance` socket projects a crisp forward aim cone from the mount; selecting a `turret` socket projects its translucent **180° coverage hemisphere** (`HEMISPHERE_DOT = -0.08`) so blind spots across dorsal/ventral/flanks are immediately obvious.
  - **Live Mounted Hardware:** Fitted turrets reuse `turret-rig.js` meshes; fitted external guns/launchers/mining heads mount lightweight shared primitive pods (barrels, missile racks, emitter lenses — all `userData.shared = true`) directly on the socket both in Drydock preview **and** on the live player hull in space!
- **2D Schematic Toggle (Accessibility, Keyboard & Reduced-Motion):**
  - One toggle (`[2D Blueprint]`, auto-preferred if `reducedMotion` or WebGL unavailable) swaps the center canvas for a crisp SVG top+side ship diagram with the exact same clickable/Tab-focusable socket nodes and firing-arc wedges.
- **Draft & Batch Commit ("Confirm Refit"):**
  - Players experiment freely across all slots — swapping turrets, moving guns between fire groups `1–5`, swapping cargo racks for armor — without debiting credits per click.
  - **Auto-Locker Swap:** Replacing an already-owned module automatically moves the old one into the Magical Locker (0 UU loss).
  - **Confirm Refit** validates `usedMW <= reactorMW`, standing gates for any newly purchased T3/T4 modules, and live credits, then applies all changes atomically, debits net UU, mirrors compatibility fields onto `ctx.world`, remounts 3D hardware + flight envelope, and calls `requestAutosave(ctx)`.
- **Role Presets (3 per Hull):**
  - Save the current slot layout as Preset 1/2/3 (e.g., *Miner*, *Hunter*, *Blockade Runner*). Loading a preset pulls required owned modules automatically from the Magical Locker (or from unmounted hulls if not in use, with a clear note if a module was sold).

---

## 8. Persistence Schema & `v2 → v3` Save Migration

### 8.1 Save Additions (`src/game/save.js` & `src/game/hangar.js`)
1. Envelope bumps `v: 2 → v: 3` via `src/game/save-migrate.js` (`migrateSnapshotV2ToV3`). All existing `v:1` and `v:2` saves auto-migrate cleanly on load.
2. **`WORLD_FIELDS` adds `'locker'`:**
   ```js
   // ctx.world.locker — magical dock-global spare module inventory (cap 128)
   // Array of { id: '<moduleId>', qty: <int 1..32> } — fresh allowlisted literals only
   ```
3. **Each Hangar Row gains allowlisted `fit`, `presets`, and 3 subsystem fields:**
   ```js
   {
     // ...existing flat fields kept & mirrored for backward compatibility...
     weapons: 100, weaponsMax: 100,
     shields: 100, shieldsMax: 100,
     sensors: 100, sensorsMax: 100,
     fit: {
       // Only keys present in HULL_SOCKETS[classKey] survive sanitize!
       // Every entry validated against MODULE_CATALOG, mountType, and size <= slot.size.
       hp_fore_l: { mod: 'pulse_cannon_s1', group: 1 },
       hp_fore_r: { mod: 'ion_disruptor_s1', group: 2 },
       hp_chin:   { mod: 'mining_laser_s1', group: 3 },
       int_s1:    { mod: 'int_cargo_s1' },
       core_reactor: { mod: 'core_reactor_s1' },
       core_drives:  { mod: 'core_drives_s1' },
       core_shields: { mod: 'core_shields_s1' },
       core_sensors: { mod: 'core_sensors_s1' },
       // Ammo-fed slots carry integer ammo clamped to 0..effectiveAmmoMax
       // e.g. hp_belly: { mod: 'dart_rack_m2', group: 4, ammo: 8 }
     },
     presets: [
       // Up to 3 named presets (name ≤ 24 chars, plain map of slotId -> { mod, group })
     ],
   }
   ```
4. **Write-Through Legacy Mirrors (Zero Mid-Migration Breakage):**
   - Whenever a hull mounts or commits a refit, `hangar.js` automatically derives and mirrors `ctx.world.scanner`, `miningLaser`, `concealedMounts`, `launcher`, `missileAmmo`, `turret`, and `ctx.cargoCapacity` from `row.fit` so existing readers (`hail.js`, `npc.js`, `courier-shadow.js`, `asteroids.js`, `boot-test.mjs`) keep working smoothly throughout every phase!
5. **Legacy `v2 → v3` Migration Law:**
   - Build stock T1 `fit` for the row's `classKey`.
   - Upgrade `core_sensors` to Wolfeye Mk I/II if `row.scanner === 1 | 2`.
   - Upgrade mining slot to Mk II/III/IV if `row.miningLaser > 0`.
   - Seat `int_smuggler_s1` if `row.concealedMounts === true`.
   - Seat extra Cargo Rack(s) if `row.cargoCapacity > cargoHoldFor(classKey)`.
   - Seat `dart_rack_m2` (with parked `missileAmmo`) if `row.launcher === 'dart'`.
   - Seat 1–2 `turret_energy_s2` if `row.turret === 'auto' | 'auto2'`.

### 8.2 Security & Tamper Hardening
- **Strict Allowlists:** Every `slotId` must exist on `HULL_SOCKETS[classKey]`; every `mod` must pass `Object.hasOwn(MODULE_CATALOG, id)`, size check, and mountType check; unknown keys and prototype keys (`__proto__`, `constructor`, `prototype`) are dropped.
- **Overloaded Tampered Save:** If a hand-edited save exceeds `reactorMW`, sanitize strips lowest-priority non-core slots back into `locker` until `usedMW <= reactorMW`.
- **No Trusting Save Numbers:** Prices, standing floors, DPS, MW, mass, ammoMax, and subsystem maxes always come from authored catalog tables, never from JSON.
- **No XSS:** All module names, role tags, faction badges, preset names, and notices render exclusively via `textContent` / `h()`.

### 8.3 Agent API (`window.rimward`) Parity
Extend `src/game/agent-schema.js` & `src/game/agent-observe.js` cleanly without breaking existing `v2` callers:
- `observe().ship.fit` & `observe().ship.budgets` (`usedMW`, `reactorMW`, `mass`, `optMass`, `heatMax`, `coolPerSec`, `subsystems: { engine, weapons, shields, sensors }`).
- `observe().station.drydock` (when docked in `outfitting` or `shipyard`): lists sockets, fitted modules, Locker items, and this dock's purchasable stock (with prices & standing eligibility).
- `stationAction` / drydock verbs: `fitSlot { slotId, moduleId, fireGroup }`, `clearSlot { slotId }`, `confirmRefit {}`, `sellModule { moduleId, qty }`, `restockAll {}`, `applyPreset { index }`, `selectSubsystem { part }`.

---

## 9. Phased Implementation Plan

Each phase ships serially with its own focused test suite + `npm run build` + `npm run test:boot` + live browser verification:

```mermaid
flowchart LR
  P1["Phase 1<br/>Catalog, Sockets, Budgets,<br/>Locker & v2→v3 Save"] --> P2["Phase 2<br/>Unified Drydock &<br/>Curated 3D/2D Placement UI"]
  P2 --> P3["Phase 3<br/>Expanded Weapons, Fire Groups,<br/>Equipment Effects & Faction Stock"]
  P3 --> P4["Phase 4<br/>4-Channel Subsystem Damage,<br/>KeyK Cycle & Yard Repairs"]
```

### Phase 1 — Data Model, T1–T4 Catalog, Locker & `v2 → v3` Persistence ([#441](https://github.com/barryrwilson/Rimward/issues/441))
- **New pure modules (`src/game/`):**
  - `src/game/modules.js`: Complete frozen T1–T4 `MODULE_CATALOG`, size scaling, faction stock tables (`yardModulesFor(faction, rep)`), and resale helper.
  - `src/game/hull-sockets.js`: Curated socket layouts + 3D `anchorHint` tables + faction chassis affinities for all 6 classes.
  - `src/game/ship-fit.js`: Pure budget/stat resolver (`resolveShipFit(row)` → power, mass/flight multipliers, heat, defense, hold, fire groups, role tags, validation).
- **Updated modules:**
  - `src/game/hangar.js`, `src/game/save.js`, `src/game/save-migrate.js`, `src/game/shipyard.js`: Add `locker` to `WORLD_FIELDS`, allowlisted `fit` + `presets` on hangar rows, `v2 → v3` migration, write-through legacy mirrors, stock T1 starter row (`light` with T1 Cannon + T1 Disruptor + T1 Mining Mk I).
- **Acceptance:** Fresh start produces exact live baseline stats; legacy `v1/v2` saves migrate with zero lost equipment/cargo; tamper tests reject oversized/unknown/over-MW fits; `npm run build` & `npm run test:boot` pass.

### Phase 2 — Unified Drydock & Curated 3D/2D Placement Interface ([#442](https://github.com/barryrwilson/Rimward/issues/442))
- **New / updated UI & 3D modules:**
  - `src/systems/drydock-bay.js` (upgrading/wrapping `src/systems/yard-preview.js`): Interactive orbit camera, curated socket pin projection via `sampleSurfacePoint`, 3D firing-arc cones/hemispheres, shared mounted-hardware visual previews, and 2D SVG blueprint fallback.
  - `src/systems/outfitting-desk.js` + `src/systems/shipyard-desk.js` + `src/systems/station.js` + `src/ui/screens.css`: Unified 4-tab Drydock (`Hangar / Yard / Outfit / Locker`), 3-pane placement UI, Role Presets, live before/after spec diff, batch `Confirm Refit` papers, and `Digit 0` / `Digit 6` entry preservation.
  - `src/systems/ship.js` + `src/systems/turret-rig.js`: Mount curated external weapon/turret meshes onto the live player hull on remount/refit.
  - `src/game/agent-schema.js` + `src/game/agent-observe.js` + `src/systems/agent-api.js`: Drydock observe & refit parity.
- **Acceptance:** Live browser test orbits hull, clicks sockets in both 3D and 2D modes, previews turret hemisphere arcs, swaps gear via Magical Locker across two hulls, commits refit atomically, zero console errors, keyboard-only navigable.

### Phase 3 — Expanded Weapons, Fire Groups, Equipment Effects & Faction Stock ([#443](https://github.com/barryrwilson/Rimward/issues/443))
- **Updated sim modules:**
  - `src/game/state.js` (dedicated serial catalog update), `src/systems/combat.js`, `src/systems/controls.js`, `src/systems/hud.js`: Multi-weapon configurable fire groups (`1–5`), new projectile/beam behaviors (beams vs. Unknowables, kinetics + ammo pools + restock, railgun pierce, flak proximity burst, heavy torpedoes, swarm salvos, aft mines/decoys, point-defense intercept, utility mining/tractor turrets).
  - `src/systems/ship.js`, `src/game/flight-feel.js`, `src/systems/asteroids.js`, `src/systems/pods.js`, `src/systems/hail.js`, `src/game/courier-shadow.js`, `src/systems/station.js`: Wire Mass/Drive flight modulation, Reactor spare-power regen, Heat Sinks, Armor Bulkheads, Shield Gens/Boosters, Field Repair, Refinery Hoppers, Smuggler Holds, Stealth Rigs, Cabins, Brigs, Chaff auto-countermeasures, and Ammo Magazines.
- **Acceptance:** Every weapon family fires from its mounted 3D socket with distinct feel & zero per-frame allocations; faction yards stock T3/T4 exclusives behind standing; blended builds (armed miner, Q-ship freighter, spy cutter) play cleanly in live browser verification.

### Phase 4 — Simple 4-Channel Subsystem Damage & Functionality ([#444](https://github.com/barryrwilson/Rimward/issues/444))
- **Updated sim & HUD modules:**
  - `src/game/state.js` (`createShipState`, `applyHit`, `tickShipState`, `REPAIR_RATES`), `src/game/subsys-aim.js`, `src/systems/controls.js`, `src/systems/combat.js`, `src/systems/hud.js`, `src/systems/station.js`, `src/game/hangar.js`: Add `weapons`, `shields`, `sensors` channels alongside `engine`; directional bleed + `KeyK` 4-channel cycling; degraded/offline combat effects + out-of-combat auto-reboot; compact HUD Plant/Target subsystem readouts (empty 80 px aim hub preserved); yard repair billing & partial starter patching.
- **Acceptance:** Shooting out a pirate's weapons/shields/engines visibly degrades and disables them; player damaged subsystems degrade honestly and reboot cleanly out of combat; repair desk bills and restores all channels accurately; full `npm run build`, `npm run test:boot`, and live browser checks pass cleanly.

---

## 10. Regression Risks & Mitigations

| Risk | Mitigation |
|---|---|
| `boot-test.mjs` / existing issue probes break on outfitting digits or stock stats | Stock starter `light` preserves exact live stats (`20 hold`, `100 hull/shd/eng`, `cannon + disruptor + mining Mk I`, `massRatio = 1.0`); legacy world mirrors stay synchronized; `DOCK_KEY_SERVICES` order untouched. |
| Mass modulation breaks `approachDock` or freighter turning corridors | Clamp `speedMult` (`0.78–1.22`), `turnMult` (`0.75–1.25`), and `stopMult` (`0.80–1.30`) tightly around class baseline; run live docking regression pins on max-heavy freighter and stripped light. |
| 3D hardware clips on diverse faction GLBs or swims awkwardly on living hulls | Snap every socket via `turret-rig.js` `sampleSurfacePoint` raycast with slight inward embed; attach to `rig.flesh`; test across all 10 factions + living hull in live browser. |
| Save tamper / prototype smuggling / arbitrage | Allowlist-only sanitize in `hangar.js`, `Object.hasOwn` everywhere, 60% resale cap (<85% Sworn buy floor), auto-strip over-MW tampered fits into Locker. |
| Combat frame drops from multi-gun volleys / swarm salvos / PD | Expand fixed pre-allocated pools in `combat.js` (e.g., bolt pool 96, missile/swarm pool 24, mine pool 12) with zero per-frame allocations and shared geometries. |
| HUD clutter or broken `HUD-01` aim glass | Zero nodes added inside `.rw-reticle`; active fire group stays concise text in `WPN`; subsystem statuses live in existing Plant/Target side rails. |
