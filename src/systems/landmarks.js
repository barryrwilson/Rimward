import * as THREE from 'three';
import { CONVERGENCE, DEEPENING } from '../game/state.js';
import { isBeautiful } from './organic.js';
import {
  EMPTY, createSession, helpersFor, disposeSession, applyDim, tickSession,
  tagPiece, markAuthored,
} from './landmarks/kit.js';
import { buildKind, glazeKind } from './landmarks/kinds.js';
import { AUTHORED } from './landmarks/authored.js';
import {
  hasLandmarkGlb, canLoadLandmarkAssets, createLandmarkGlbGroup, applyGlbDim,
  independentLandmarkTemplate, primeIndependentLandmark,
} from './landmark-assets.js';

/**
 * Authored landmarks + clue motes — per-system points of interest from
 * SYSTEMS[id].landmarks / SYSTEMS[id].clues (§15.3 system identity, §25
 * mystery). Wrecks, beacons, monuments, and anomalies give each system a
 * silhouette worth travelling toward; clue motes are small dim shards
 * found by proximity, not by UI.
 *
 * Wave 5: per-system rebuild, mirroring solarsystem.js. On ctx.lastEvents
 * 'systemLoaded' { to } the previous group is removed, its per-build
 * materials disposed, and a new group is constructed from SYSTEMS[to].
 *
 * Wave 27: beautiful-faction systems glaze the four kinds. Mystery sites
 * stay unglazed.
 *
 * Issue #433 hybrid pipeline: authored hero landmarks with baked GLBs mount
 * via landmark-assets.js (with optional runtime shader FX overlays and
 * immediate bounding envelope placeholders), falling back seamlessly to
 * procedural AUTHORED[id] in headless runs or prior to hero GLB bake.
 */

function mountGlbLandmark(def, kind, h, authoredBuilder) {
  const rawOpts = authoredBuilder?.glbOpts;
  const glbOpts = typeof rawOpts === 'function' ? (rawOpts(def) || {}) : (rawOpts || {});
  const glb = createLandmarkGlbGroup(def.id, glbOpts);
  if (!glb) return null;

  const root = markAuthored(glb.group, def, kind);
  let alive = true;
  h.addCleanup(() => {
    alive = false;
    glb.dispose();
  });
  h.addLod(glb.updateLod);
  if (glb.animate) h.addAnimation(glb.animate);

  const d = h.registerDimmable(def.id, 'visited', [], []);
  d.onDim.push((discovered) => applyGlbDim(glb.materials, discovered));

  glb.readyPromise.then((res) => {
    if (!alive || !res) return;
    applyGlbDim(glb.materials, d.dim < 1);
    for (let i = 0; i < glb.spinGroups.length; i++) {
      const sg = glb.spinGroups[i];
      h.addSpin(sg.object, sg.axis, sg.speed);
    }
    root.traverse((obj) => {
      if (obj.isMesh) tagPiece(obj, def, kind);
    });
  });

  if (typeof authoredBuilder?.fx === 'function') {
    const fxObj = authoredBuilder.fx(def, h, glb, d);
    if (fxObj && fxObj !== root && fxObj.isObject3D) {
      tagPiece(fxObj, def, kind);
      root.add(fxObj);
    }
  }

  return root;
}

function dispatchLandmark(def, h, { faction, beautiful, forceKind } = {}) {
  const kind = forceKind || def.kind;
  const fac = faction ?? def.faction ?? 'independent';
  const authoredBuilder = AUTHORED[def.id];
  if (hasLandmarkGlb(def.id) && canLoadLandmarkAssets()) {
    const glbRoot = mountGlbLandmark(def, kind, h, authoredBuilder);
    if (glbRoot) return glbRoot;
  }
  if (authoredBuilder) return authoredBuilder(def, h);
  if (beautiful && kind !== 'clue') {
    const glazed = glazeKind(kind, def, h);
    if (glazed) return glazed;
  }
  return buildKind(kind, def, h, fac);
}

function finalizeDimmables(session, startIdx, discovered, listOverride = null) {
  for (let i = startIdx; i < session.dimmables.length; i++) {
    const d = session.dimmables[i];
    if (listOverride) d.list = listOverride;
    applyDim(d, discovered);
  }
}

export function initLandmarks(ctx) {
  let group = null;
  let session = null;
  let lastFound = -1;
  let lastVisited = -1;
  let lastMystery = null;
  let lastHinted = false;
  let lastConverged = false;
  let lastDeepHinted = false;
  let lastDeepened = false;

  function build(systemId) {
    const def = ctx.systems?.[systemId];
    group = new THREE.Group();
    group.name = 'landmarks';
    ctx.scene.add(group);
    session = createSession();
    const h = helpersFor(session);

    const mystery = ctx.world.mystery ?? null;
    const found = mystery?.found ?? EMPTY;
    const visited = mystery?.visited ?? EMPTY;
    lastFound = found.length;
    lastVisited = visited.length;
    lastMystery = mystery;
    lastHinted = !!mystery?.convergeHinted;
    lastConverged = !!mystery?.converged;
    lastDeepHinted = !!mystery?.deepHinted;
    lastDeepened = !!mystery?.deepened;
    if (!def) return;

    const landmarks = def.landmarks ?? EMPTY;
    const beautiful = isBeautiful(def.faction);
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      // Keep the existing procedural landmark visible on a cold load.
      // A late response must not rebuild a different system or session.
      if (def.faction === 'independent' && !AUTHORED[lm.id] && !independentLandmarkTemplate(lm.kind)) {
        const current = session;
        primeIndependentLandmark(lm.kind)?.then(() => {
          if (session === current && ctx.world.currentSystem === systemId) rebuild(systemId);
        }).catch(err => console.error(`Independent ${lm.kind} load failed`, err));
      }
      const dimStart = session.dimmables.length;
      const obj = dispatchLandmark(lm, h, { faction: def.faction, beautiful });
      if (!obj) continue;
      obj.position.fromArray(lm.position);
      group.add(obj);
      finalizeDimmables(session, dimStart, visited.includes(lm.id));
    }

    const clues = def.clues ?? EMPTY;
    for (let i = 0; i < clues.length; i++) {
      const cl = clues[i];
      const dimStart = session.dimmables.length;
      const mote = dispatchLandmark({ ...cl, kind: 'clue' }, h, { faction: def.faction, beautiful: false });
      mote.position.fromArray(cl.position);
      group.add(mote);
      finalizeDimmables(session, dimStart, found.includes(cl.id));
    }

    if (systemId === CONVERGENCE.site.system && lastHinted) {
      const dimStart = session.dimmables.length;
      const site = dispatchLandmark(CONVERGENCE.site, h, { faction: def.faction, beautiful: false });
      site.position.fromArray(CONVERGENCE.site.position);
      group.add(site);
      finalizeDimmables(session, dimStart, lastConverged, 'converged');
    }

    if (systemId === DEEPENING.site.system && lastDeepHinted) {
      const dimStart = session.dimmables.length;
      const site = dispatchLandmark(DEEPENING.site, h, { faction: def.faction, beautiful: false });
      site.position.fromArray(DEEPENING.site.position);
      group.add(site);
      finalizeDimmables(session, dimStart, lastDeepened, 'deepened');
    }
  }

  function dispose() {
    if (!group) return;
    ctx.scene.remove(group);
    disposeSession(session);
    session = null;
    group = null;
  }

  function rebuild(to) {
    dispose();
    build(to);
  }

  function update(_dt) {
    for (let i = 0; i < ctx.lastEvents.length; i++) {
      const ev = ctx.lastEvents[i];
      if (ev.type === 'systemLoaded') {
        rebuild(ev.to);
        break;
      }
    }

    const mystery = ctx.world.mystery ?? null;
    if (mystery && session) {
      const found = mystery.found ?? EMPTY;
      const visited = mystery.visited ?? EMPTY;
      const hinted = !!mystery.convergeHinted;
      const converged = !!mystery.converged;
      const deepHinted = !!mystery.deepHinted;
      const deepened = !!mystery.deepened;
      if (hinted !== lastHinted || deepHinted !== lastDeepHinted) {
        rebuild(ctx.world.currentSystem);
      } else if (mystery !== lastMystery || found.length !== lastFound
        || visited.length !== lastVisited || converged !== lastConverged
        || deepened !== lastDeepened) {
        lastMystery = mystery;
        lastFound = found.length;
        lastVisited = visited.length;
        lastConverged = converged;
        lastDeepened = deepened;
        for (let i = 0; i < session.dimmables.length; i++) {
          const d = session.dimmables[i];
          if (d.list === 'converged') { applyDim(d, converged); continue; }
          if (d.list === 'deepened') { applyDim(d, deepened); continue; }
          const list = d.list === 'found' ? found : visited;
          applyDim(d, list.includes(d.id));
        }
      }
    }

    if (session) {
      tickSession(session, ctx.elapsed, ctx.settings.reducedMotion, ctx.camera);
    }
  }

  build(ctx.world.currentSystem);

  return { update };
}

/**
 * Standalone landmark model builder for the models browser.
 *
 * @param {string} kind
 * @param {string} [faction]
 * @param {string} [authoredId]
 */
export function buildLandmarkModel(kind, faction = 'independent', authoredId = null) {
  const id = authoredId || `model-${kind}-${faction}`;
  const def = { id, position: [0, 0, 0], faction, kind };
  const beautiful = isBeautiful(faction) && !authoredId;
  const session = createSession();
  const h = helpersFor(session);
  const object = dispatchLandmark(def, h, { faction, beautiful, forceKind: kind });
  object.position.set(0, 0, 0);

  const labels = {
    wreck: 'Wreck', beacon: 'Beacon', monument: 'Monument',
    anomaly: 'Anomaly', clue: 'Clue mote',
  };

  function update(elapsed, reducedMotion, camera = null) {
    tickSession(session, elapsed, reducedMotion, camera);
  }

  function dispose() {
    disposeSession(session);
  }

  return { object, update, dispose, label: labels[kind] || 'Landmark' };
}
