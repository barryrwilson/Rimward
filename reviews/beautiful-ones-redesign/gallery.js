import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SHIP_CLASSES, buildRedesignConcept } from './fleet.js';
import { loadOriginal } from './originals.js';

const STORAGE_KEY = 'beautiful-ones-redesign-review-v1';
const VALID_MODES = new Set(['a', 'b', 'compare', 'current']);
const VALID_VIEWS = new Set(['three-quarter', 'top', 'side', 'front']);
const VALID_PICKS = new Set(['undecided', 'a', 'b', 'changes']);
const reducedMotionPref = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

const byId = (id) => document.getElementById(id);
const shipListEl = byId('ship-list');
const progressBadge = byId('progress-badge');
const shipKicker = byId('ship-kicker');
const shipTitle = byId('ship-title');
const shipArchetype = byId('ship-archetype');
const replacesLine = byId('replaces-line');
const loadStateEl = byId('load-state');
const stageGrid = byId('stage-grid');
const wrapA = byId('viewport-wrap-a');
const wrapB = byId('viewport-wrap-b');
const viewA = byId('viewport-a');
const viewB = byId('viewport-b');
const badgeA = byId('badge-a');
const badgeB = byId('badge-b');
const viewportError = byId('viewport-error');
const singleNotesEl = byId('single-notes');
const compareNotesEl = byId('compare-notes');
const shipDescription = byId('ship-description');
const shipHighlights = byId('ship-highlights');
const compareNameA = byId('compare-name-a');
const compareArchA = byId('compare-arch-a');
const compareDescA = byId('compare-desc-a');
const compareNameB = byId('compare-name-b');
const compareArchB = byId('compare-arch-b');
const compareDescB = byId('compare-desc-b');
const pickLabelA = byId('pick-label-a');
const pickLabelB = byId('pick-label-b');
const feedbackForm = byId('feedback-form');
const notesInput = byId('review-notes');
const saveStateEl = byId('save-state');
const aliveToggle = byId('alive-motion');
const autoRotateToggle = byId('auto-rotate');

const classById = new Map(SHIP_CLASSES.map((c) => [c.id, c]));
const params = new URLSearchParams(window.location.search);
const initClass = classById.has(params.get('ship')) ? params.get('ship') : SHIP_CLASSES[0].id;
const initMode = VALID_MODES.has(params.get('mode')) ? params.get('mode') : 'a';

const state = {
  classId: initClass,
  mode: initMode,
  view: 'three-quarter',
  display: 'studio',
  alive: !reducedMotionPref,
  autoRotate: false,
};

let feedback = readFeedback();
let selectionToken = 0;
let syncingCameras = false;

// Two independent WebGL stages: primary (A / B / Current) and secondary (B in Compare mode)
let stageA = null;
let stageB = null;
let resizeObserver = null;

function readFeedback() {
  const result = {};
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const c of SHIP_CLASSES) {
        const entry = raw[c.id];
        if (!entry || typeof entry !== 'object') continue;
        result[c.id] = {
          pick: VALID_PICKS.has(entry.pick) ? entry.pick : 'undecided',
          notes: typeof entry.notes === 'string' ? entry.notes.slice(0, 2000) : '',
        };
      }
    }
  } catch (err) {
    console.warn('Could not load saved review draft.', err);
  }
  return result;
}

function writeFeedback() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(feedback));
    saveStateEl.textContent = 'Draft saved locally.';
  } catch (err) {
    saveStateEl.textContent = 'Could not persist draft; selections remain on screen.';
  }
  updateProgress();
  renderShipList();
}

function getDraft(id = state.classId) {
  return feedback[id] ?? { pick: 'undecided', notes: '' };
}

function updateProgress() {
  let picked = 0;
  for (const c of SHIP_CLASSES) {
    const p = getDraft(c.id).pick;
    if (p === 'a' || p === 'b') picked++;
  }
  progressBadge.textContent = `${picked} / ${SHIP_CLASSES.length} CLASSES PICKED`;
}

// ---------- Stage Creation & Management ----------

function createStage(containerEl, wrapEl) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  containerEl.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07131e');

  const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 600);
  camera.position.set(8, 5, -10);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.58;
  controls.zoomSpeed = 0.85;

  // Cinematic xenobiology studio lighting: sculpted warm-ivory key, cool cyan fill, deep violet rim
  scene.add(new THREE.HemisphereLight('#9ecfd6', '#0c0b22', 0.42));
  const keyLight = new THREE.DirectionalLight('#f8e4cf', 1.62);
  keyLight.position.set(-7, 8, -7);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight('#54d8e8', 0.72);
  fillLight.position.set(8, 1.5, -4);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight('#a974ff', 2.25);
  rimLight.position.set(3, 5, 9);
  scene.add(rimLight);

  const underLight = new THREE.DirectionalLight('#3a84a8', 0.58);
  underLight.position.set(0, -8, 2);
  scene.add(underLight);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envTex = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  scene.environment = envTex;
  scene.environmentIntensity = 0.34;

  const silhouetteMat = new THREE.MeshBasicMaterial({ color: '#dff5ee', side: THREE.DoubleSide });

  // Subtle deep-space backdrop stars
  const starPos = new Float32Array(220 * 3);
  for (let i = 0; i < 220; i++) {
    const r = 48 + Math.random() * 90;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: '#9cd2da', size: 0.14, transparent: true, opacity: 0.34, sizeAttenuation: true }),
  );
  scene.add(stars);

  return {
    wrapEl,
    renderer,
    scene,
    camera,
    controls,
    envTex,
    silhouetteMat,
    stars,
    activeObject: null,
    activeUpdater: null,
    activeIsOriginal: false,
    fitRadius: 2,
    fitDistance: 8,
  };
}

function disposeObject(obj) {
  obj.traverse((node) => {
    if (!node.isMesh) return;
    node.geometry?.dispose();
    if (Array.isArray(node.material)) node.material.forEach((m) => m.dispose());
    else node.material?.dispose();
  });
}

function clearStage(stage) {
  if (!stage?.activeObject) return;
  stage.scene.remove(stage.activeObject);
  if (!stage.activeIsOriginal) disposeObject(stage.activeObject);
  stage.activeObject = null;
  stage.activeUpdater = null;
  stage.activeIsOriginal = false;
}

function frameStage(stage, viewName = state.view) {
  if (!stage?.activeObject) return;
  stage.activeObject.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(stage.activeObject);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(sphere.radius, 0.5);
  const target = sphere.center.clone();

  const vectors = {
    'three-quarter': new THREE.Vector3(1.22, 0.72, -1.02).normalize(),
    top: new THREE.Vector3(0, 1, -0.002).normalize(),
    side: new THREE.Vector3(1, 0.06, 0).normalize(),
    front: new THREE.Vector3(0.08, 0.16, -1).normalize(),
  };
  const dir = vectors[viewName] ?? vectors['three-quarter'];
  const right = new THREE.Vector3().crossVectors(stage.camera.up, dir).normalize();
  const up = new THREE.Vector3().crossVectors(dir, right).normalize();
  const pt = new THREE.Vector3();
  const meshes = [];
  stage.activeObject.traverseVisible((node) => {
    if (node.isMesh && node.geometry?.attributes.position) meshes.push(node);
  });

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pt.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(target);
      const x = pt.dot(right);
      const y = pt.dot(up);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (Number.isFinite(minX)) {
    target.addScaledVector(right, (minX + maxX) * 0.5);
    target.addScaledVector(up, (minY + maxY) * 0.5);
  }

  const tanV = Math.tan(THREE.MathUtils.degToRad(stage.camera.fov * 0.5)) * 0.8;
  const tanH = tanV * Math.max(stage.camera.aspect, 0.1);
  let dist = radius * 1.25;
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pt.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).sub(target);
      const depth = pt.dot(dir);
      dist = Math.max(
        dist,
        Math.abs(pt.dot(right)) / tanH + depth,
        Math.abs(pt.dot(up)) / tanV + depth,
      );
    }
  }

  stage.fitRadius = radius;
  stage.fitDistance = dist;

  stage.controls.enableDamping = false;
  stage.controls.update();
  stage.camera.position.copy(target).addScaledVector(dir, dist);
  stage.camera.near = Math.max(0.01, radius * 0.005);
  stage.camera.far = Math.max(180, dist + radius * 24);
  stage.camera.updateProjectionMatrix();
  stage.controls.target.copy(target);
  stage.controls.minDistance = Math.max(radius * 0.45, 0.35);
  stage.controls.maxDistance = Math.max(dist * 3.2, radius * 7.5, 14);
  stage.controls.update();
  stage.controls.enableDamping = true;
}

function resizeStage(stage) {
  if (!stage || stage.wrapEl.hidden) return;
  const w = Math.max(stage.wrapEl.clientWidth, 1);
  const h = Math.max(stage.wrapEl.clientHeight, 1);
  stage.renderer.setSize(w, h, false);
  stage.camera.aspect = w / h;
  stage.camera.updateProjectionMatrix();
  if (stage.activeObject) frameStage(stage);
}

function applyPresentation(stage) {
  if (!stage) return;
  const sil = state.display === 'silhouette';
  stage.scene.background.set(sil ? '#02080d' : '#07131e');
  stage.scene.environment = sil ? null : stage.envTex;
  stage.scene.overrideMaterial = sil ? stage.silhouetteMat : null;
  stage.stars.visible = !sil;
}

function syncCameraPair(source, target) {
  if (syncingCameras || state.mode !== 'compare' || !source || !target) return;
  syncingCameras = true;
  const offset = source.camera.position.clone().sub(source.controls.target);
  const ratio = target.fitDistance / Math.max(source.fitDistance, 1e-4);
  target.camera.position.copy(target.controls.target).addScaledVector(offset, ratio);
  target.camera.quaternion.copy(source.camera.quaternion);
  target.controls.update();
  syncingCameras = false;
}

// ---------- UI Rendering ----------

function renderShipList() {
  shipListEl.replaceChildren();
  SHIP_CLASSES.forEach((cls, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ship-button';
    if (cls.id === state.classId) {
      btn.classList.add('is-active');
      btn.setAttribute('aria-current', 'page');
    }

    const num = document.createElement('span');
    num.className = 'ship-number';
    num.textContent = String(idx + 1).padStart(2, '0');

    const txt = document.createElement('span');
    txt.className = 'ship-button__text';
    const role = document.createElement('span');
    role.className = 'ship-button__role';
    role.textContent = cls.role;
    const pair = document.createElement('span');
    pair.className = 'ship-button__pair';
    pair.textContent = `${cls.options.a.name} / ${cls.options.b.name}`;
    txt.append(role, pair);

    btn.append(num, txt);

    const pick = getDraft(cls.id).pick;
    if (pick !== 'undecided') {
      const pill = document.createElement('span');
      pill.className = `ship-pick-pill ship-pick-pill--${pick}`;
      pill.textContent = pick === 'changes' ? 'Mix' : `Opt ${pick.toUpperCase()}`;
      btn.append(pill);
    }

    btn.addEventListener('click', () => selectClass(cls.id));
    shipListEl.append(btn);
  });
}

function renderDetails() {
  const cls = classById.get(state.classId);
  if (!cls) return;

  shipKicker.textContent = `${cls.role} · ${cls.id}`;
  replacesLine.textContent = cls.replaces;
  pickLabelA.textContent = `Pick Option A (${cls.options.a.name})`;
  pickLabelB.textContent = `Pick Option B (${cls.options.b.name})`;

  if (state.mode === 'compare') {
    shipTitle.textContent = `${cls.options.a.name} vs ${cls.options.b.name}`;
    shipArchetype.textContent = 'SIDE-BY-SIDE XENOBIOLOGY COMPARISON';
    singleNotesEl.hidden = true;
    compareNotesEl.hidden = false;

    compareNameA.textContent = cls.options.a.name;
    compareArchA.textContent = cls.options.a.archetype;
    compareDescA.textContent = cls.options.a.description;
    compareNameB.textContent = cls.options.b.name;
    compareArchB.textContent = cls.options.b.archetype;
    compareDescB.textContent = cls.options.b.description;
  } else if (state.mode === 'current') {
    shipTitle.textContent = `Current in-game · ${cls.id}`;
    shipArchetype.textContent = cls.replaces.toUpperCase();
    singleNotesEl.hidden = false;
    compareNotesEl.hidden = true;
    shipDescription.textContent = `Live production GLB currently shipped in Rimward (${cls.replaces.toLowerCase()}). Switch to Option A, Option B, or Compare A / B to judge the scratch xenobiology redesigns.`;
    shipHighlights.replaceChildren();
    [
      'Shown using the live game catalog mesh and material pipeline.',
      'Use Silhouette mode to compare overall readability against Options A and B.',
      'Your selection below picks which scratch direction to carry forward into Blender.',
    ].forEach((line) => {
      const li = document.createElement('li');
      li.textContent = line;
      shipHighlights.append(li);
    });
  } else {
    const opt = cls.options[state.mode];
    shipTitle.textContent = opt.name;
    shipArchetype.textContent = `OPTION ${opt.key.toUpperCase()} · ${opt.archetype}`;
    singleNotesEl.hidden = false;
    compareNotesEl.hidden = true;
    shipDescription.textContent = opt.description;
    shipHighlights.replaceChildren();
    opt.highlights.forEach((h) => {
      const li = document.createElement('li');
      li.textContent = h;
      shipHighlights.append(li);
    });
  }

  // Sync draft form
  const draft = getDraft(cls.id);
  const radio = feedbackForm.querySelector(`input[name="review-pick"][value="${draft.pick}"]`);
  if (radio) radio.checked = true;
  notesInput.value = draft.notes;
}

function updateButtons() {
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-display]').forEach((btn) => {
    const active = btn.dataset.display === state.display;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-view]').forEach((btn) => {
    const active = btn.dataset.view === state.view;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  aliveToggle.checked = state.alive;
  autoRotateToggle.checked = state.autoRotate;
}

function updateUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('ship', state.classId);
  url.searchParams.set('mode', state.mode);
  window.history.replaceState({}, '', url);
}

// ---------- Loading Selection ----------

async function loadSelection() {
  const cls = classById.get(state.classId);
  if (!cls) return;
  const token = ++selectionToken;
  viewportError.hidden = true;
  loadStateEl.classList.remove('is-error');
  loadStateEl.textContent = state.mode === 'current' ? 'Loading current GLB…' : 'Sculpting organism…';

  clearStage(stageA);
  clearStage(stageB);

  const isCompare = state.mode === 'compare';
  stageGrid.dataset.layout = isCompare ? 'compare' : 'single';
  wrapB.hidden = !isCompare;

  if (isCompare) {
    badgeA.textContent = `OPTION A · ${cls.options.a.name}`;
    badgeA.className = 'viewport-badge';
    badgeB.textContent = `OPTION B · ${cls.options.b.name}`;
  } else if (state.mode === 'a') {
    badgeA.textContent = `OPTION A · ${cls.options.a.name}`;
    badgeA.className = 'viewport-badge';
  } else if (state.mode === 'b') {
    badgeA.textContent = `OPTION B · ${cls.options.b.name}`;
    badgeA.className = 'viewport-badge viewport-badge--b';
  } else {
    badgeA.textContent = 'CURRENT IN-GAME MODEL';
    badgeA.className = 'viewport-badge viewport-badge--current';
  }

  try {
    if (state.mode === 'current') {
      const orig = await loadOriginal(cls.id, stageA.renderer);
      if (token !== selectionToken) return;
      stageA.activeObject = orig.object;
      stageA.activeUpdater = orig.update;
      stageA.activeIsOriginal = true;
      stageA.scene.add(stageA.activeObject);
    } else if (isCompare) {
      const objA = buildRedesignConcept(cls.id, 'a');
      const objB = buildRedesignConcept(cls.id, 'b');
      stageA.activeObject = objA;
      stageA.activeUpdater = objA.userData.update;
      stageA.scene.add(objA);

      stageB.activeObject = objB;
      stageB.activeUpdater = objB.userData.update;
      stageB.scene.add(objB);
    } else {
      const obj = buildRedesignConcept(cls.id, state.mode);
      stageA.activeObject = obj;
      stageA.activeUpdater = obj.userData.update;
      stageA.scene.add(obj);
    }

    applyPresentation(stageA);
    applyPresentation(stageB);
    resizeStage(stageA);
    if (isCompare) resizeStage(stageB);
    frameStage(stageA, state.view);
    if (isCompare) frameStage(stageB, state.view);

    loadStateEl.textContent = isCompare ? 'A & B ready' : 'Ready';
  } catch (err) {
    if (token !== selectionToken) return;
    console.error('Model load error:', err);
    loadStateEl.textContent = 'Load failed';
    loadStateEl.classList.add('is-error');
    viewportError.textContent = `Unable to load model: ${err?.message || 'unknown error'}`;
    viewportError.hidden = false;
  }
}

// ---------- Interactions ----------

function selectClass(id) {
  if (!classById.has(id) || id === state.classId) return;
  state.classId = id;
  updateUrl();
  renderShipList();
  renderDetails();
  loadSelection();
}

function setMode(mode) {
  if (!VALID_MODES.has(mode) || mode === state.mode) return;
  state.mode = mode;
  updateUrl();
  updateButtons();
  renderDetails();
  loadSelection();
}

function setView(view) {
  const resolved = view === 'reset' ? 'three-quarter' : view;
  if (!VALID_VIEWS.has(resolved)) return;
  state.view = resolved;
  updateButtons();
  frameStage(stageA, resolved);
  if (state.mode === 'compare') frameStage(stageB, resolved);
}

function buildReviewSummaryText() {
  const lines = ['Beautiful Ones Xenobiology Redesign Picks:'];
  for (const cls of SHIP_CLASSES) {
    const d = getDraft(cls.id);
    let choice = 'Undecided';
    if (d.pick === 'a') choice = `Option A (${cls.options.a.name})`;
    else if (d.pick === 'b') choice = `Option B (${cls.options.b.name})`;
    else if (d.pick === 'changes') choice = 'Mix / Request changes';
    lines.push(`- ${cls.id.toUpperCase()}: ${choice}${d.notes ? ` — ${d.notes}` : ''}`);
  }
  return lines.join('\n');
}

function bindEvents() {
  document.querySelectorAll('[data-mode]').forEach((btn) =>
    btn.addEventListener('click', () => setMode(btn.dataset.mode)));

  document.querySelectorAll('[data-display]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (!['studio', 'silhouette'].includes(btn.dataset.display)) return;
      state.display = btn.dataset.display;
      updateButtons();
      applyPresentation(stageA);
      applyPresentation(stageB);
    }));

  document.querySelectorAll('[data-view]').forEach((btn) =>
    btn.addEventListener('click', () => setView(btn.dataset.view)));

  aliveToggle.addEventListener('change', () => {
    state.alive = aliveToggle.checked;
  });

  autoRotateToggle.addEventListener('change', () => {
    state.autoRotate = autoRotateToggle.checked;
  });

  feedbackForm.addEventListener('change', (e) => {
    if (e.target.name !== 'review-pick') return;
    feedback[state.classId] = { ...getDraft(), pick: e.target.value };
    writeFeedback();
  });

  notesInput.addEventListener('input', () => {
    feedback[state.classId] = { ...getDraft(), notes: notesInput.value.slice(0, 2000) };
    writeFeedback();
  });

  byId('copy-review').addEventListener('click', async () => {
    const text = buildReviewSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      saveStateEl.textContent = 'Summary copied to clipboard.';
    } catch {
      saveStateEl.textContent = 'Clipboard unavailable; use Download JSON instead.';
    }
  });

  byId('export-review').addEventListener('click', () => {
    const payload = {
      format: 'rimward-beautiful-ones-redesign-v1',
      exportedAt: new Date().toISOString(),
      picks: SHIP_CLASSES.map((cls) => ({
        id: cls.id,
        role: cls.role,
        optionA: cls.options.a.name,
        optionB: cls.options.b.name,
        pick: getDraft(cls.id).pick,
        notes: getDraft(cls.id).notes,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'beautiful-ones-redesign-picks.json';
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
    saveStateEl.textContent = 'Downloaded JSON review file.';
  });

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const k = e.key.toLowerCase();
    if (k === 'a') setMode('a');
    else if (k === 'b') setMode('b');
    else if (k === 's') setMode('compare');
    else if (k === 'c') setMode('current');
    else if (k === '1') setView('three-quarter');
    else if (k === '2') setView('top');
    else if (k === '3') setView('side');
    else if (k === '4') setView('front');
    else if (k === 'r') setView('reset');
    else if (k === '[' || k === ']') {
      const idx = SHIP_CLASSES.findIndex((c) => c.id === state.classId);
      const next = (idx + (k === ']' ? 1 : -1) + SHIP_CLASSES.length) % SHIP_CLASSES.length;
      selectClass(SHIP_CLASSES[next].id);
    }
  });
}

function animate(ms) {
  const sec = ms * 0.001;
  const runMotion = state.alive;

  if (stageA) {
    stageA.controls.autoRotate = state.autoRotate;
    stageA.controls.autoRotateSpeed = 0.55;
    stageA.controls.update();
    if (stageA.activeUpdater) {
      stageA.activeUpdater(sec, !runMotion);
    }
    stageA.renderer.render(stageA.scene, stageA.camera);
  }

  if (stageB && !wrapB.hidden) {
    stageB.controls.autoRotate = state.autoRotate;
    stageB.controls.autoRotateSpeed = 0.55;
    stageB.controls.update();
    if (stageB.activeUpdater) {
      stageB.activeUpdater(sec, !runMotion);
    }
    stageB.renderer.render(stageB.scene, stageB.camera);
  }

  window.requestAnimationFrame(animate);
}

function start() {
  stageA = createStage(viewA, wrapA);
  stageB = createStage(viewB, wrapB);

  stageA.controls.addEventListener('change', () => syncCameraPair(stageA, stageB));
  stageB.controls.addEventListener('change', () => syncCameraPair(stageB, stageA));

  resizeObserver = new ResizeObserver(() => {
    resizeStage(stageA);
    resizeStage(stageB);
  });
  resizeObserver.observe(wrapA);
  resizeObserver.observe(wrapB);
  window.addEventListener('resize', () => {
    resizeStage(stageA);
    resizeStage(stageB);
  });

  renderShipList();
  updateProgress();
  renderDetails();
  updateButtons();
  bindEvents();
  loadSelection();

  window.__redesignReview = {
    get state() { return { ...state }; },
    selectClass,
    setMode,
    setView,
    setDisplay(display) {
      state.display = display;
      updateButtons();
      applyPresentation(stageA);
      applyPresentation(stageB);
    },
    ready: true,
  };

  window.requestAnimationFrame(animate);
}

start();
