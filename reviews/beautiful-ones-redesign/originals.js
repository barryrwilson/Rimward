import { MODEL_BY_ID } from '../../src/game/model-catalog.js';
import { configureShipAssets } from '../../src/systems/ship-assets.js';

const VALID_CLASSES = new Set(['light', 'ace', 'cutter', 'heavy', 'frigate', 'freighter']);
const cachedModels = new Map();

async function buildOriginal(id, renderer) {
  if (!VALID_CLASSES.has(id)) throw new Error(`Unknown Beautiful Ones ship class: ${id}`);
  configureShipAssets(renderer);
  const entry = MODEL_BY_ID.get(`ship:beautiful:${id}`);
  if (!entry) throw new Error(`Catalog entry missing for ship:beautiful:${id}`);
  const model = entry.load ? await entry.load() : entry.build();
  if (model.object.userData.lod) model.object.userData.lod.autoUpdate = false;
  return {
    object: model.object,
    update: (elapsed, reducedMotion) => model.update?.(elapsed, reducedMotion, undefined),
  };
}

export function loadOriginal(id, renderer) {
  if (!cachedModels.has(id)) {
    const pending = buildOriginal(id, renderer).catch((error) => {
      cachedModels.delete(id);
      throw error;
    });
    cachedModels.set(id, pending);
  }
  return cachedModels.get(id);
}
