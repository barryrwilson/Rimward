# Jump Gate Asset Pipeline — 12-Faction Blender 5.2 Charter (4× Megagate Scale)

> **Authority:** Mirrors `docs/StationAssetPipeline.md` and `docs/ShipAssetPipeline.md`
> (Pass A/B/C) for RIMWARD's jump gates. Geometry is authored in Python at canonical 1×
> bore scale (`BORE = 30`), baked in Blender 5.2 with bevels and angle-weighted normals,
> delivered as Meshopt GLB LODs, and scaled **4×** at runtime (`BORE_RADIUS = 120`,
> ~360–440 u colossal megagates) with PBR/IBL (`ship-lighting.js`) and selective HDR
> bloom (`postfx.js`).

## 1. File Layout

**Hollow Reach (#526).** Edit `assets-source/gates/hollow.blend`. The exporter
applies a 1.032 scale before the existing 4× visual multiplier to keep the
moving baffle edges outside the 120-unit transit bore. Flight and Models load
both levels from `public/assets/gates/hollow/track.glb`.
Follow the [Hollow Reach rebuild steps](LandmarkAssetPipeline.md#hollow-reach-526).

**Independent (#525).** Edit the gate in `assets-source/gates/independent.blend`. Keep the bore clear.
Flight and Models use `public/assets/gates/independent/track.glb`.
Follow the [Independent rebuild steps](ShipAssetPipeline.md#independent-fleet-and-orbitals-525)
and run `npm run test:independent-places`.

**Lamplighter Guild.** Flight and Models use the animated gate in
`src/systems/lamplighter-sculpts.js`. The Blender scene and gate GLBs below
describe the earlier static design. Hub junctions carry the Guild’s route
lamps on the host faction’s gate. Run `npm run test:lamplighter-places` to
check the current gate.

```
scripts/gate_kit.py                     Architectural & organic Blender 5.2 gate kit
scripts/gate_builders/__init__.py       Registry of all 12 faction gate builders
scripts/gate_builders/<faction>.py      Per-faction hand-authored jump gate sculpt
scripts/build-gate-assets.py            Blender 5.2 driver (.blend + lod0/1/2.glb)
scripts/compress-gate-assets.mjs        Meshopt encoder (in place, high level)
scripts/validate-gate-assets.mjs        Hard contract + bore-clear + envelope gates
assets-source/gates/<faction>.blend     Authoritative Blender 5.2 source (12 files)
public/assets/gates/<faction>/          lod0.glb, lod1.glb, lod2.glb (36 Meshopt GLBs)
src/systems/gate-assets.js              Runtime GLTF+Meshopt+PBR+HDR loader & LODs
```

## 2. Commands (in order)

```powershell
# 1. Bake .blend + LOD0/1/2 GLBs (omit faction args to bake all 12)
"C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b `
  -P scripts/build-gate-assets.py

# 2. Compress with Meshopt (required — validator enforces EXT_meshopt_compression)
node scripts/compress-gate-assets.mjs

# 3. Validate hard gates (nodes, materials, tris, bore clear, envelope, UVs)
node scripts/validate-gate-assets.mjs

# 4. Build, boot test, and live WebGL visual capture
npm run build
npm run test:boot
```

## 3. Contract & Hard Gates

- **4× Runtime Scale Contract:**
  - Blender canonical bore radius `30.0` → scaled `GATE_VISUAL_SCALE = 4` at runtime →
    `BORE_RADIUS = 120`, `PHY.GATE_BORE = 120`, `PHY.GATE_TUBE = 8.8`,
    `JUMP.zone = 200`, `JUMP.arrivalOffset = 160`.
  - Clear fly-through aperture `>= 208 u` diameter (comfortably passes even 78 u freighters).
  - Canonical 1× Z depth `|z| <= 16.5` → 4× half-depth `<= 66 u` (zero 3D overlap between
    adjacent gates and hubs separated by `>= 160 u` along Z across all 100 systems).
- **Node hierarchy:**
  - `RIMWARD_GATE_ROOT` (scale `(1, 1, 1)`)
  - `RIMWARD_HULL` (static opaque hull, `COLOR_0`, weighted normals)
  - `RIMWARD_EMISSIVE` (static HDR glowing windows/lamps/runways, `COLOR_0`)
  - `RIMWARD_GLAZE` (optional reflective glass/greenhouses/rose-windows, `COLOR_0`)
  - `RIMWARD_FIELD` (optional additive energy field / aperture rim)
  - `RIMWARD_BEACON` (beacon anchor Empty)
  - `RIMWARD_SHUTTER_GROUP` (rotating subassembly spun around Z by `gate.js`)
    - `RIMWARD_SHUTTER_HULL`, `RIMWARD_SHUTTER_EMISSIVE`, optional `RIMWARD_SHUTTER_FIELD`
- **Budgets:** `lod0 <= 140,000` tris, `lod1 <= 65,000`, `lod2 <= 28,000`,
  `<= 4` material slots, `<= 8` draw calls, non-uniform `COLOR_0`, UVs in `[0, 1]`,
  `EXT_meshopt_compression`, bore-clear `r_xy >= 25.0` (`>= 22.5` for Gilded's tall oval).
