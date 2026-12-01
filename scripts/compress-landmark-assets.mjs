import { access, readdir } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const assetsRoot = fileURLToPath(new URL('../public/assets/landmarks/', import.meta.url));
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
await MeshoptEncoder.ready;

async function exists(path) {
  try {
    await access(path, fsConstants.R_OK);
    return true;
  } catch {
    return false;
  }
}

async function files(path) {
  const entries = await readdir(path, { withFileTypes: true });
  const children = await Promise.all(entries.map((entry) => {
    const target = join(path, entry.name);
    return entry.isDirectory() ? files(target) : Promise.resolve(entry.name.endsWith('.glb') ? [target] : []);
  }));
  return children.flat();
}

const wanted = process.argv.slice(2).map((arg) => arg.replaceAll('\\', '/'));
if (!(await exists(assetsRoot))) {
  console.log('No landmark GLB directory yet at public/assets/landmarks/; nothing to compress.');
  process.exit(0);
}

const all = await files(assetsRoot);
const paths = wanted.length === 0
  ? all
  : all.filter((path) => {
    const key = relative(assetsRoot, path).replaceAll('\\', '/');
    return wanted.some((prefix) => key === prefix || key.startsWith(`${prefix}/`));
  });

if (paths.length === 0) {
  console.log('No landmark GLB files matched under public/assets/landmarks/; nothing to compress.');
  process.exit(0);
}

for (const path of paths) {
  const document = await io.read(path);
  await document.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await io.write(path, document);
}
console.log(`Meshopt-compressed ${paths.length} landmark LOD file(s).`);
