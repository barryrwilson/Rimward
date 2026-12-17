# Landmark Asset Pipeline — Hybrid Blender GLB + Runtime FX Charter

> **Authority:** Mirrors `docs/StationAssetPipeline.md` and `docs/ShipAssetPipeline.md`
> for RIMWARD's authored hero landmarks and upgraded procedural/shader FX layer
> (Issue `#433`). Authored hero meshes are sculpted in Python, baked in Blender 5.2
> with beveled geometry and weighted normals, delivered as Meshopt GLB LODs, and
> paired at runtime with custom volumetric/lensing shader FX overlays and seamless
> procedural fallbacks.

## 1. File Layout

**Independent (#525).** Edit `assets-source/landmarks/independent_{wreck,beacon,monument,anomaly}.blend`. Keep the crystal together with its warning frame.
Flight and Models use the four GLBs in `public/assets/landmarks/independent/`.
Follow the [Independent rebuild steps](ShipAssetPipeline.md#independent-fleet-and-orbitals-525)
and run `npm run test:independent-places`.

```
scripts/landmark_kit.py                 Blender 5.2 architectural/monolith/dish/truss kit
scripts/landmark_builders/__init__.py   Registry of authored hero GLB builders (LANDMARK_BUILDERS)
scripts/landmark_builders/<id>.py       Per-hero hand-authored Blender sculpt (#439, #440)
scripts/build-landmark-assets.py        Blender 5.2 CLI baker (.blend + lod0/1/2.glb)
scripts/compress-landmark-assets.mjs    Meshopt encoder (in place, prefix-scoped)
scripts/validate-landmark-assets.mjs    Hard contract + LOD budget + UV/COLOR_0 validator
assets-source/landmarks/<id>.blend      Authoritative Blender source file
public/assets/landmarks/<id>/           lod0.glb, lod1.glb, lod2.glb (Meshopt)
src/systems/landmark-assets.js          Runtime GLTF+Meshopt+PBR+HDR loader, LODs & dimming
src/systems/landmarks/kit.js            Upgraded procedural architectural & custom shader FX kit
src/systems/landmarks.js                Hybrid GLB + FX dispatch, lifecycle & Models Browser hook
```

## 2. Commands (in order)

```powershell
# 1. Bake .blend + LOD0/1/2 GLBs (omit IDs to bake all registered heroes)
"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b `
  -P scripts/build-landmark-assets.py -- [ids...]

# 2. Compress with Meshopt (required — validator enforces EXT_meshopt_compression)
node scripts/compress-landmark-assets.mjs [ids...]

# 3. Validate hard contract gates (nodes, materials, tri budgets, COLOR_0, UVs, Meshopt)
node scripts/validate-landmark-assets.mjs [ids...]

# 4. Build, boot test, and live WebGL visual verification
npm run build
npm run test:boot
```

## 3. Node Hierarchy & Hard Gates

- **Node hierarchy (Y-up glTF export):**
  - `RIMWARD_LANDMARK_ROOT` — root Empty at origin, scale `(1, 1, 1)`
  - `RIMWARD_HULL` — static opaque hull/stone/alloy mesh (`COLOR_0`, weighted normals)
  - `RIMWARD_EMISSIVE` — static HDR glowing accents/runes/lamps (`COLOR_0`)
  - `RIMWARD_GLAZE` *(optional)* — reflective glass/ice/crystal/membrane (`COLOR_0`)
  - `RIMWARD_FIELD` *(optional)* — additive energy/lensing geometry (may replace `RIMWARD_HULL` on pure-energy anomalies)
  - `RIMWARD_SPIN_GROUP` *(optional)* — rotating subassembly spun at runtime (`RIMWARD_SPIN_HULL`, `RIMWARD_SPIN_EMISSIVE`, `RIMWARD_SPIN_GLAZE`, `RIMWARD_SPIN_FIELD`)
  - `RIMWARD_FX_ANCHOR_*` *(optional)* — Empty markers for runtime volumetric beams, halos, and lensing cores
- **Hard validation gates:**
  - Triangle budgets: `lod0 <= 120,000`, `lod1 <= 55,000`, `lod2 <= 22,000`
  - Materials: `<= 4` material slots, `<= 8` draw calls
  - Attributes: `POSITION`, non-uniform `COLOR_0` on primary hull/field, UVs in `[0, 1]`
  - Delivery: `EXT_meshopt_compression` required on every LOD GLB; matching `.blend` source in `assets-source/landmarks/<id>.blend`

## 4. Hybrid Runtime Architecture

- **GLB Hero Mount (`src/systems/landmark-assets.js`):**
  - `HERO_GLB_IDS` tracks every hero with baked GLB assets ready for runtime loading.
  - `createLandmarkGlbGroup(id, opts)` loads Meshopt `lod0.glb` and attaches `lod1.glb` (`260u`) and `lod2.glb` (`680u`) into `THREE.LOD` with PBR/IBL upgrades, selective HDR bloom emissives, translucent glaze, additive energy fields, `spinGroups`, and `fxAnchors`.
  - While `lod0` streams in, an invisible unit-box bounding placeholder sized to `boundingRadius` guarantees `reticle-aim.js` computes an accurate lock sphere on frame 0 without visual pop-in.
  - Discovery dimming routes through `applyGlbDim(materials, discovered)` cleanly, and `dispose()` releases per-instance materials while preserving shared cached template geometries (0-leak under `boot-test`).
  - **Headless safety:** In Node headless runs (`!canLoadLandmarkAssets()`), `createLandmarkGlbGroup` returns `null` so `landmarks.js` falls back synchronously to procedural `AUTHORED[id]`.
- **Upgraded Procedural & Shader FX Kit (`src/systems/landmarks/kit.js`):**
  - Procedural builders (`addChamferBox`, `addRibbedRing`, `addTrussTower`, `addParabolicDish`, `addCarvedMonolith`, `addDebrisCloud`) upgrade all generated landmarks & headless fallbacks (`#437`, `#438`).
  - Custom GLSL shader FX (`makeBeaconBeam`, `makeAnomalyField`, `makeCrystalMat`) mount as runtime overlays on both GLB heroes and procedural landmarks, dimming on discovery and freezing cleanly under `reducedMotion`.

## 5. 12 Authored Hero Roster

| ID | Name | System | Kind | Rollout | Architectural Signature |
|---|---|---|---|---|---|
| `fh_shepherd` | The Shepherd | Freehold Drift | `beacon` | Batch 1 (`#439`) | Tall weathered Freehold lattice relay mast, stacked parabolic lane dishes, warm amber lighthouse beam & commemorative plaque. |
| `vd_hulk_row` | Hulk Row | Veridian Reach | `wreck` | Batch 1 (`#439`) | Five aligned Combine refinery hulks with exposed structural ribs, sheared hull plating, industrial gantries & quiet cold running lamps. |
| `rm_tithe_stone` | The Tithe Stone | The Redmarch | `monument` | Batch 1 (`#439`) | Ten-deck carved dark-basalt ledger monolith, stepped plinth, chiseled inscription columns & crimson tally relief bands. |
| `hr_quiet_beacon` | The Quiet Beacon | Hollow Reach | `beacon` | Batch 1 (`#439`) | Frost-rimmed derelict Hollow cipher tower, asymmetric transceiver array, slow pulsing violet-white cipher lamp & volumetric sweep. |
| `hr_first_wreck` | The First Wreck | Hollow Reach | `wreck` | Batch 1 (`#439`) | Pre-colonial alien-alloy keel ribs and fractured ceramic-metal spine amidst drifting angular hull debris. |
| `th_lanes_end` | The Lane's End | The Hush | `beacon` | Batch 1 (`#439`) | Twin Freehold-frame / Hollow-frosted answering relay masts facing rimward across the lane, paired with counter-sweeping cool beams. |
| `th_first_garden` | The First Garden | The Hush | `monument` | Batch 2 (`#440`) | Concentric ring of tall carved standing stones cradling a luminescent inner sanctuary basin and faceted wakeglass shards. |
| `th_veil` | The Veil | The Hush | `anomaly` | Batch 2 (`#440`) | Non-gate gravitational lensing aperture framed by suspended dark-alloy arcs and an animated Fresnel lensing field shell. |
| `vg_choir_stones` | The Choir Stones | The Verge | `monument` | Batch 2 (`#440`) | Acoustic arc of resonant fluted monolith pillars with crystal tuning ribs that answer the ship's song in layered harmonics. |
| `vg_unfinished` | The Unfinished | The Verge | `anomaly` | Batch 2 (`#440`) | Half-coalesced non-Euclidean frame caught between station truss, shattered vessel ribs, and suspended energy filaments. |
| `convergence` | Convergence Site | The Hush | `anomaly` | Batch 2 (`#440`) | Interlocking counter-rotating ritual rings around a suspended incandescent mystery core (`CONVERGENCE.site`). |
| `deepening` | The Answer | The Verge | `anomaly` | Batch 2 (`#440`) | Paired open-ended resonant bronze-and-slate celestial arcs framing a quiet harmonic lens (`DEEPENING.site`). |
