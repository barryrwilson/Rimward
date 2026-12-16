# Beautiful Ones

The six JavaScript sculpts in this directory define the current hulls.
`motion.js` defines their strokes. In sculpt coordinates, the nose points
along negative X. The builder maps it to negative Z in the game.

| Game class | Sculpt | Source |
| --- | --- | --- |
| light | Nautilus Harp | harp.js |
| ace | Thorn-Cilia | thorn.js |
| cutter | Chalice-Kin | chalice.js |
| heavy | Ossuary Shell | shell.js |
| frigate | Coral Spire | spire.js |
| freighter | Spore-Ark | ark.js |

Run these commands from the repository root.

- `node scripts/build-beautiful-ships.mjs` rebuilds all 19 runtime GLBs.
  Append a class such as `heavy` to rebuild just that ship.
- `node scripts/build-beautiful-ships.mjs --check` compares a fresh build
  with the checked-in GLBs without writing them.
- `blender --background --python scripts/build-ship-assets.py -- beautiful`
  also refreshes the Blender scenes and faction texture inputs. Blender
  needs Node on its path. The scenes show the high-detail geometry and
  idle roll. The game shader supplies the deforming stroke.
- `npm run test:beautiful-ships`, `node scripts/measure-ships.mjs beautiful`
  and `npm run ships:validate` check animation, scale and asset integrity.

All detail levels sample the same five poses. Each mesh stores two
harmonics per axis in `_WAVE0` through `_WAVE2` for positions and
`_WAVE3` through `_WAVE5` for normals. `_LUMEN` stores emission and phase
lag. The game shares the stroke phase across detail levels for each ship.
Re-exporting a Blender scene or requantizing the compressed meshes would
lose this data or change its coordinate frame.
