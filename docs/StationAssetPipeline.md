# Station Asset Pipeline — Repeatable Architecture & 12-Faction Charter

> **Authority:** Mirrors `docs/ShipAssetPipeline.md` (Pass A/B/C) for RIMWARD's
> orbital stations. Geometry is authored in Python, baked in Blender 5.2 with
> multi-segment bevels and angle-weighted normals, delivered as Meshopt GLB LODs,
> and rendered at runtime with PBR/IBL (`ship-lighting.js`) and selective HDR
> bloom (`postfx.js`).

## 1. File Layout

**Hollow Reach (#526).** Edit `assets-source/stations/hollow.blend`. The azimuth
ring scans independently of the four docks. Each system tunes the six outer
aerials. Keep the collector above −25 units. Flight and Models load both
detail levels from `public/assets/stations/hollow/array.glb`.
Follow the [Hollow Reach rebuild steps](LandmarkAssetPipeline.md#hollow-reach-526).

**Independent (#525).** Edit the service yard in `assets-source/stations/independent.blend`.
Flight and Models use `public/assets/stations/independent/yard.glb`.
Follow the [Independent rebuild steps](ShipAssetPipeline.md#independent-fleet-and-orbitals-525)
and run `npm run test:independent-places`.

**Lamplighter Guild.** The Last Beacon now uses the animated station in
`src/systems/lamplighter-sculpts.js` in both flight and Models. The Blender
scene and station GLBs below describe the earlier static design. Run
`npm run test:lamplighter-places` to check the current station.

```
scripts/station_kit.py                 Architectural Blender 5.2 primitive kit
scripts/station_builders/__init__.py   Registry of migrated GLB station builders
scripts/station_builders/<faction>.py  Per-faction hand-authored station sculpt
scripts/build-station-assets.py        Blender 5.2 driver (.blend + lod0/1/2.glb)
scripts/compress-station-assets.mjs    Meshopt encoder (in place, prefix-scoped)
scripts/validate-station-assets.mjs    Hard contract + envelope + island gates
assets-source/stations/<faction>.blend Authoritative Blender source
public/assets/stations/<faction>/      lod0.glb, lod1.glb, lod2.glb (Meshopt)
src/systems/station-assets.js          Runtime GLTF+Meshopt+PBR+HDR loader & LODs
```

## 2. Commands (in order)

```powershell
# 1. Bake .blend + LOD0/1/2 GLBs (omit faction args to bake all 12)
"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b `
  -P scripts/build-station-assets.py

# 2. Compress with Meshopt (required — validator enforces EXT_meshopt_compression)
node scripts/compress-station-assets.mjs

# 3. Validate hard gates (nodes, materials, tris, envelope, connected mass, UVs)
node scripts/validate-station-assets.mjs

# 4. Build, boot test, and live WebGL visual capture
npm run build
npm run test:boot
node scripts/capture-visuals.mjs --no-flight --out out/visuals/stations-check `
  --models "Veridian Combine Station,Freehold Compact Station"
```

## 3. Contract & Hard Gates

- **Envelope (docking/physics invariant):** All mesh vertices inside
  `|x|, |z| <= 32.0`, `y in [-26.0, 33.0]`, beacon anchor at `y = 31.0`
  (`U.DOCK_RANGE = 45`).
- **Node hierarchy:**
  - `RIMWARD_STATION_ROOT` (scale `(1, 1, 1)`)
  - `RIMWARD_HULL` (static opaque hull, `COLOR_0`, weighted normals)
  - `RIMWARD_EMISSIVE` (static HDR glowing windows/bays/strips, `COLOR_0`)
  - `RIMWARD_GLAZE` (optional reflective architectural/greenhouse glass, `COLOR_0`)
  - `RIMWARD_FIELD` (Unknowables additive energy field)
  - `RIMWARD_BEACON` (beacon anchor Empty)
  - `RIMWARD_RING_GROUP` (rotating subassembly spun around Y by `station.js`)
    - `RIMWARD_RING_HULL`, `RIMWARD_RING_EMISSIVE`, optional `RIMWARD_RING_GLAZE`
- **Budgets:** `lod0 <= 140,000` tris, `lod1 <= 60,000`, `lod2 <= 24,000`,
  `<= 4` material slots, `<= 7` draw calls, non-uniform `COLOR_0`, UVs in `[0, 1]`,
  `>= 97%` single connected hull mass (4u voxel check), `EXT_meshopt_compression`.

## 4. 12-Faction Rollout (Complete — 12/12 Baked, Meshopt-Compressed & Verified)

Reference concept art: `docs/FactionExamples/overview-stations.jpg` and
`docs/FactionExamples/<n>-<faction>-station.png` (+ Pass C `#412–#425` ship DNA).

| Batch | Status | Factions | Architectural Signature |
|---|---|---|---|
| **Pilot** | Done | `veridian`, `freehold` | Veridian: modular hexagonal extraction/survey complex, ore silos, assay spire, emerald glass bays, rotating survey carousel. Freehold: warm patchwork community hub, vaulted backlit greenhouses, donated farm drums, barn-red/cream/faded-blue plates, rotating farm ring. |
| **Batch 2** | Done | `ferrous`, `redledger`, `gilded` | Ferrous: monumental circular fortress-bastion, radial armored batteries, stepped citadel tower, crimson bands. Red Ledger: captured refinery core anchored to rock, asymmetric grappling booms, dried-red tally stripes, copper vents. Gilded: immaculate ribbed black-ceramic/ivory/gold auction rotunda dome, radial galleries, cold turquoise light. |
| **Batch 3** | Done | `assembly`, `congregation`, `lamplighter` | Assembly: ancient cracked central probe sphere surrounded by recursive copied foundry cells & antenna forests. Congregation: outward-facing gothic rimward sanctuary arc, spires, illuminated nave, candle amber & violet Wakeglass. Lamplighter: circular orbital gate-service drydock ring, yellow/black gantry cranes, spare ring segments, relay mast. |
| **Batch 4** | Done | `beautiful`, `unknowables`, `independent`, `hollow` | Beautiful Ones: xenobiology pearl-and-indigo living petal sanctuary cradling a glowing turquoise-gold lagoon (`#425` DNA) with smooth organic normals & living sway/breath. Unknowables: zero-hull coherent energy-field exchange locus with levitating obsidian vaults, toroidal plasma rings, lensing arcs (`#424` DNA). Independent & Hollow Reach: modular frontier hub / shrouded stealth listening outpost with deterministic per-system variant dressing. |
