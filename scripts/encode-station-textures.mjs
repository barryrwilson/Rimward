/**
 * Encode procedural station PNG texture atlases to supercompressed UASTC KTX2.
 *
 * Reads:  assets-source/stations/materials/<faction>/{hull_albedo,hull_normal,hull_orm,detail_normal,emissive,glaze}.png
 * Writes: public/assets/stations/materials/<faction>/*.ktx2
 *
 * Mirrors scripts/encode-ship-textures.mjs (`isUASTC: true`, `needSupercompression: true`,
 * `uastcLDRQualityLevel: 2`, `generateMipmap: true`, `isYFlip: false`), using bounded
 * worker_threads concurrency so all 72 maps encode quickly without WASM heap exhaustion.
 *
 * Usage:
 *   node scripts/encode-station-textures.mjs                     # all available factions
 *   node scripts/encode-station-textures.mjs veridian ferrous    # specific faction(s)
 *   node scripts/encode-station-textures.mjs --concurrency 4
 */
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import sharp from 'sharp';
import { encodeToKTX2 } from 'ktx2-encoder';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SOURCE_ROOT = join(ROOT, 'assets-source', 'stations', 'materials');
const TARGET_ROOT = join(ROOT, 'public', 'assets', 'stations', 'materials');

const MAP_CONFIG = [
  { name: 'hull_albedo',   size: 1024, srgb: true,  normal: false },
  { name: 'hull_normal',   size: 1024, srgb: false, normal: true  },
  { name: 'hull_orm',      size: 1024, srgb: false, normal: false },
  { name: 'detail_normal', size: 512,  srgb: false, normal: true  },
  { name: 'emissive',      size: 512,  srgb: true,  normal: false },
  { name: 'glaze',         size: 512,  srgb: true,  normal: false },
];

async function decodePng(buffer) {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

async function encodeOne({ faction, cfg }) {
  const srcPath = join(SOURCE_ROOT, faction, `${cfg.name}.png`);
  const outDir = join(TARGET_ROOT, faction);
  const dstPath = join(outDir, `${cfg.name}.ktx2`);
  await mkdir(outDir, { recursive: true });

  const pngBytes = new Uint8Array(await readFile(srcPath));
  const encoded = await encodeToKTX2(pngBytes, {
    imageDecoder: decodePng,
    isKTX2File: true,
    isUASTC: true,
    needSupercompression: true,
    uastcLDRQualityLevel: 2,
    generateMipmap: true,
    isYFlip: false,
    isNormalMap: cfg.normal,
    isPerceptual: cfg.srgb,
    isSetKTX2SRGBTransferFunc: cfg.srgb,
  });

  const tmpPath = `${dstPath}.tmp.${process.pid}`;
  await writeFile(tmpPath, encoded);
  await rename(tmpPath, dstPath);
  const st = await stat(dstPath);
  return { faction, name: cfg.name, bytes: st.size };
}

if (!isMainThread) {
  // Worker thread: pull jobs via message passing, keeping one Basis WASM heap per thread.
  parentPort.on('message', async (job) => {
    if (!job) {
      parentPort.close();
      return;
    }
    try {
      const res = await encodeOne(job);
      parentPort.postMessage({ ok: true, res });
    } catch (err) {
      parentPort.postMessage({ ok: false, error: err?.stack || String(err), job });
    }
  });
} else {
  const argv = process.argv.slice(2);
  let concurrency = Math.min(4, Math.max(1, availableParallelism?.() ?? 4));
  const cliFactions = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--concurrency' && argv[i + 1]) {
      concurrency = Math.max(1, Number.parseInt(argv[++i], 10) || 4);
    } else if (!argv[i].startsWith('-')) {
      cliFactions.push(argv[i]);
    }
  }

  let factions = cliFactions;
  if (factions.length === 0) {
    const entries = await readdir(SOURCE_ROOT, { withFileTypes: true });
    factions = entries.filter((e) => e.isDirectory()).map((e) => e.name).sort();
  }
  if (factions.length === 0) {
    console.error(`No faction PNG directories found under ${SOURCE_ROOT}`);
    process.exit(1);
  }

  const jobs = [];
  for (const faction of factions) {
    for (const cfg of MAP_CONFIG) {
      jobs.push({ faction, cfg });
    }
  }

  const t0 = Date.now();
  const workerCount = Math.min(concurrency, jobs.length);
  const results = [];
  let nextIdx = 0;
  let failed = null;

  const selfUrl = new URL(import.meta.url);
  await new Promise((resolve, reject) => {
    let active = 0;
    const workers = [];
    const shutdown = () => {
      for (const w of workers) w.postMessage(null);
    };
    const dispatch = (worker) => {
      if (failed || nextIdx >= jobs.length) {
        worker.postMessage(null);
        return;
      }
      const job = jobs[nextIdx++];
      active++;
      worker.postMessage(job);
    };

    for (let i = 0; i < workerCount; i++) {
      const w = new Worker(selfUrl, { workerData: { id: i } });
      workers.push(w);
      w.on('message', (msg) => {
        active--;
        if (!msg.ok) {
          failed = new Error(`Encode failed for ${msg.job?.faction}/${msg.job?.cfg?.name}: ${msg.error}`);
          shutdown();
          reject(failed);
          return;
        }
        results.push(msg.res);
        dispatch(w);
        if (active === 0 && nextIdx >= jobs.length && !failed) {
          resolve();
        }
      });
      w.on('error', (err) => {
        if (!failed) {
          failed = err;
          shutdown();
          reject(err);
        }
      });
      dispatch(w);
    }
  });

  const byFaction = new Map();
  let totalBytes = 0;
  for (const r of results) {
    totalBytes += r.bytes;
    byFaction.set(r.faction, (byFaction.get(r.faction) ?? 0) + r.bytes);
  }
  for (const faction of factions) {
    const kb = ((byFaction.get(faction) ?? 0) / 1024).toFixed(1);
    console.log(`  ${faction.padEnd(13)} 6 KTX2 maps (${kb} KB total)`);
  }
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `Encoded ${results.length} station KTX2 maps across ${factions.length} faction(s) ` +
    `(${(totalBytes / (1024 * 1024)).toFixed(2)} MB total) in ${elapsed}s using ${workerCount} workers.`,
  );
}
