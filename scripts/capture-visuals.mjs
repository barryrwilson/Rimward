/**
 * Live WebGL visual capture harness for Rimward.
 *
 * Launches Vite + headless Chrome over loopback CDP (zero external npm deps),
 * captures live in-flight scenes and Models Browser close-ups to PNG, and dumps
 * WebGL/Three.js diagnostics (GPU renderer, draw calls, camera near/far, lights,
 * console errors/warnings) to report.json.
 *
 * Usage:
 *   node scripts/capture-visuals.mjs
 *   node scripts/capture-visuals.mjs --out out/visuals/pass1 --models "Freehold Compact — Cutter,Ferrous Hegemony — Heavy"
 *   node scripts/capture-visuals.mjs --no-flight --models "Veridian Combine — Frigate" --orbit 0,55,-55
 *   node scripts/capture-visuals.mjs --swiftshader
 *
 * Output defaults to out/visuals/ (gitignored).
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const WIN = process.platform === 'win32';

const DEFAULT_MODELS = [
  'Freehold Compact — Light',
  'Freehold Compact — Cutter',
  'Freehold Compact — Freighter',
  'Ferrous Hegemony — Heavy',
  'Veridian Combine — Frigate',
  'The Assembly — Light',
  'Beautiful Ones — Light',
  'Freehold Compact Station',
];

function parseArgs(argv) {
  const opts = {
    outDir: join(REPO, 'out', 'visuals'),
    width: 1440,
    height: 900,
    flight: true,
    models: DEFAULT_MODELS,
    swiftshader: false,
    orbitDragPx: 0,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--out' && argv[i + 1]) opts.outDir = resolve(REPO, argv[++i]);
    else if (a === '--width' && argv[i + 1]) opts.width = Number(argv[++i]) || 1440;
    else if (a === '--height' && argv[i + 1]) opts.height = Number(argv[++i]) || 900;
    else if (a === '--no-flight') opts.flight = false;
    else if (a === '--no-models') opts.models = [];
    else if (a === '--models' && argv[i + 1]) {
      opts.models = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '--swiftshader') opts.swiftshader = true;
    else if (a === '--orbit' && argv[i + 1]) opts.orbitDragPx = Number(argv[++i]) || 0;
  }
  return opts;
}

function findChrome() {
  const named = process.env.CHROME_PATH;
  if (named && existsSync(named)) return named;
  const candidates = WIN
    ? [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    ]
    : [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium-browser',
      '/usr/bin/chromium',
    ];
  for (const c of candidates) if (existsSync(c)) return c;
  return WIN ? 'chrome.exe' : 'google-chrome';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function availablePort() {
  const server = createServer();
  await new Promise((res, rej) => {
    server.once('error', rej);
    server.listen(0, '127.0.0.1', res);
  });
  const port = server.address().port;
  await new Promise((res, rej) => server.close((err) => (err ? rej(err) : res())));
  return port;
}

async function killTree(child) {
  if (!child?.pid) return;
  if (WIN) {
    await new Promise((resolve) => {
      try {
        const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        killer.once('error', () => resolve());
        killer.once('exit', () => resolve());
      } catch { resolve(); }
    });
    return;
  }
  try { process.kill(-child.pid, 'SIGKILL'); } catch { /* gone */ }
  try { child.kill('SIGKILL'); } catch { /* gone */ }
}

class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.console = [];
    this.exceptions = [];
  }
  ready() {
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.method === 'Runtime.consoleAPICalled') {
        const type = msg.params?.type || 'log';
        const text = (msg.params?.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        this.console.push({ type, text });
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails;
        this.exceptions.push(String(d?.exception?.description || d?.text || 'exception'));
      }
      if (msg.id == null) return;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
      else p.resolve(msg.result);
    });
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((res, rej) => {
      this.ws.addEventListener('open', () => res(), { once: true });
      this.ws.addEventListener('error', (e) => rej(e), { once: true });
    });
  }
  send(method, params = {}, timeoutMs = 45000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, timeoutMs);
      this.pending.get(id).timer = timer;
      this.ws.send(JSON.stringify({ id, method, params }));
    }).finally(() => {
      // timer cleaned up when resolved/rejected
    });
  }
  async eval(expression, timeoutMs = 45000) {
    const r = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    }, timeoutMs);
    if (r?.exceptionDetails) {
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || 'eval error');
    }
    return r?.result?.value;
  }
  async waitFrames(count = 4) {
    await this.eval(`new Promise((resolve) => {
      let n = ${count};
      function step() { if (--n <= 0) resolve(true); else requestAnimationFrame(step); }
      requestAnimationFrame(step);
    })`);
  }
  async shot(outPath) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' }, 30000);
    await writeFile(outPath, Buffer.from(r.data, 'base64'));
    console.log('SHOT', outPath);
  }
  close() { try { this.ws.close(); } catch { /* closed */ } }
}

function slug(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function launchChrome(chromePath, profile, opts, useSwiftShader) {
  const args = [
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--disable-extensions',
    `--window-size=${opts.width},${opts.height}`,
    '--headless=new',
    '--hide-crash-restore-bubble',
    '--disable-session-crashed-bubble',
    ...(useSwiftShader
      ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : []),
    ...(WIN ? [] : ['--no-sandbox', '--disable-dev-shm-usage']),
    'about:blank',
  ];
  const child = spawn(chromePath, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: !WIN });
  const stderr = [];
  child.stderr.on('data', (b) => stderr.push(String(b).trim().slice(0, 400)));

  let browserWs = null;
  let cdpPort = null;
  for (let i = 0; i < 80; i++) {
    try {
      const active = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
      const parsed = Number(active.split(/\r?\n/, 1)[0]);
      if (Number.isInteger(parsed) && parsed > 0) {
        cdpPort = parsed;
        const ver = await fetch(`http://127.0.0.1:${cdpPort}/json/version`);
        if (ver.ok) {
          browserWs = (await ver.json()).webSocketDebuggerUrl;
          if (browserWs) break;
        }
      }
    } catch { /* waiting */ }
    if (child.exitCode != null) break;
    await sleep(200);
  }
  if (!browserWs) {
    await killTree(child);
    throw new Error(`Chrome CDP failed to start (exit=${child.exitCode}): ${stderr.slice(-5).join(' | ')}`);
  }
  return { child, browserWs, cdpPort };
}

async function waitUntil(cdp, expr, pred, ms = 20000, step = 200) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    try {
      last = await cdp.eval(expr);
      if (pred(last)) return last;
    } catch (err) {
      last = { evalError: String(err?.message || err) };
    }
    await sleep(step);
  }
  return last;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`Usage: node scripts/capture-visuals.mjs [options]
  --out <dir>        Output directory (default: out/visuals)
  --width <px>       Viewport width (default: 1440)
  --height <px>      Viewport height (default: 900)
  --no-flight        Skip in-flight captures
  --no-models        Skip Models Browser captures
  --models <list>    Comma-separated model labels to capture
  --orbit <px>       Horizontal mouse drag in px on Models Browser canvas
  --swiftshader      Force SwiftShader software WebGL instead of hardware GPU`);
    return;
  }

  await mkdir(opts.outDir, { recursive: true });
  const port = await availablePort();
  const appUrl = `http://127.0.0.1:${port}/`;
  const chromePath = findChrome();
  const profile = await mkdtemp(join(tmpdir(), 'rimward-visuals-'));

  let vite = null;
  let chrome = null;
  let cdp = null;

  const report = {
    timestamp: new Date().toISOString(),
    backend: opts.swiftshader ? 'swiftshader' : 'auto-gpu',
    viewport: { width: opts.width, height: opts.height },
    webgl: null,
    renderer: null,
    camera: null,
    shots: [],
    flightInfo: null,
    consoleErrors: [],
    consoleWarnings: [],
    exceptions: [],
  };

  try {
    // 1. Start Vite dev server on ephemeral loopback port
    vite = spawn(
      process.execPath,
      [join(REPO, 'node_modules', 'vite', 'bin', 'vite.js'),
        '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
      { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], detached: !WIN },
    );
    let viteUp = false;
    for (let i = 0; i < 80; i++) {
      viteUp = await fetch(appUrl).then((r) => r.ok).catch(() => false);
      if (viteUp || vite.exitCode != null) break;
      await sleep(250);
    }
    if (!viteUp) throw new Error('Vite failed to start');
    console.log(`Vite listening at ${appUrl}`);

    // 2. Launch Chrome (hardware GPU first unless --swiftshader; fallback to swiftshader if WebGL fails)
    let launch = await launchChrome(chromePath, profile, opts, opts.swiftshader);
    chrome = launch.child;

    const connectAndBoot = async (browserWs, cdpPort) => {
      const bcdp = new Cdp(browserWs);
      await bcdp.ready();
      const created = await bcdp.send('Target.createTarget', { url: 'about:blank' });
      bcdp.close();
      let pageWs = null;
      for (let i = 0; i < 40; i++) {
        const list = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((r) => r.json()).catch(() => []);
        const page = list.find((t) => t.type === 'page' && t.id === created.targetId);
        if (page?.webSocketDebuggerUrl) { pageWs = page.webSocketDebuggerUrl; break; }
        await sleep(150);
      }
      if (!pageWs) throw new Error('Failed to find page WebSocket');
      const pcdp = new Cdp(pageWs);
      await pcdp.ready();
      await pcdp.send('Runtime.enable');
      await pcdp.send('Page.enable');
      await pcdp.send('Emulation.setDeviceMetricsOverride', {
        width: opts.width,
        height: opts.height,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await pcdp.send('Page.navigate', { url: appUrl });
      const boot = await waitUntil(
        pcdp,
        `(() => {
          const f = document.getElementById('fatal');
          const fatal = !!(f && !f.hidden);
          return {
            ready: !!(window.__rimwardBooted && window.__ctx && document.getElementById('rw-title-models')),
            fatal,
            fatalText: fatal ? (f.textContent || '').slice(0, 400) : null,
            hasRenderer: !!window.__ctx?.renderer,
          };
        })()`,
        (v) => v && (v.ready || v.fatal),
        30000,
      );
      return { pcdp, boot };
    };

    let { pcdp, boot } = await connectAndBoot(launch.browserWs, launch.cdpPort);
    if (!boot?.ready && !opts.swiftshader) {
      console.log('Auto GPU WebGL failed; retrying with SwiftShader...');
      pcdp.close();
      await killTree(chrome);
      report.backend = 'swiftshader-fallback';
      const profile2 = await mkdtemp(join(tmpdir(), 'rimward-visuals-sw-'));
      launch = await launchChrome(chromePath, profile2, opts, true);
      chrome = launch.child;
      ({ pcdp, boot } = await connectAndBoot(launch.browserWs, launch.cdpPort));
      // Best-effort cleanup of fallback profile on exit
      process.once('exit', () => { rm(profile2, { recursive: true, force: true }).catch(() => {}); });
    }
    cdp = pcdp;
    if (!boot?.ready) throw new Error(`App did not boot cleanly: ${JSON.stringify(boot)}`);

    await cdp.waitFrames(6);

    // 3. Collect WebGL + Three.js renderer diagnostics
    const diag = await cdp.eval(`(() => {
      const ctx = window.__ctx;
      const r = ctx?.renderer;
      const gl = r?.getContext?.();
      const dbg = gl?.getExtension?.('WEBGL_debug_renderer_info');
      const c = ctx?.camera;
      return {
        webgl: gl ? {
          version: gl.getParameter(gl.VERSION),
          shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
          vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
          renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
          depthBits: gl.getParameter(gl.DEPTH_BITS),
          samples: gl.getParameter(gl.SAMPLES),
          maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
        } : null,
        renderer: r ? {
          pixelRatio: r.getPixelRatio(),
          outputColorSpace: r.outputColorSpace,
          toneMapping: r.toneMapping,
          toneMappingExposure: r.toneMappingExposure,
          shadowMapEnabled: r.shadowMap?.enabled,
          logarithmicDepthBuffer: r.capabilities?.logarithmicDepthBuffer,
          isWebGL2: r.capabilities?.isWebGL2,
          info: {
            calls: r.info?.render?.calls,
            triangles: r.info?.render?.triangles,
            geometries: r.info?.memory?.geometries,
            textures: r.info?.memory?.textures,
            programs: r.info?.programs?.length,
          },
        } : null,
        camera: c ? {
          fov: c.fov,
          near: c.near,
          far: c.far,
          farNearRatio: c.far / c.near,
          aspect: c.aspect,
        } : null,
      };
    })()`);
    report.webgl = diag.webgl;
    report.renderer = diag.renderer;
    report.camera = diag.camera;
    console.log('WebGL:', diag.webgl?.renderer, '| depthBits:', diag.webgl?.depthBits, '| samples:', diag.webgl?.samples);

    // 4. Models Browser captures
    if (opts.models.length > 0) {
      await cdp.eval(`(() => {
        // Freeze turntable motion via reducedMotion so angles are reproducible
        if (window.__ctx?.settings) window.__ctx.settings.reducedMotion = true;
        document.getElementById('rw-title-models')?.click();
        return !!window.__ctx?.models?.isOpen?.();
      })()`);
      await waitUntil(cdp, `!!document.querySelector('.rw-models canvas')`, Boolean, 15000);
      await cdp.waitFrames(6);

      // Expand all faction groups so every model label is clickable in the DOM
      await cdp.eval(`(() => {
        document.querySelectorAll('button.rw-models-group[aria-expanded="false"]').forEach((b) => b.click());
        return document.querySelectorAll('button.rw-models-entry').length;
      })()`);
      await cdp.waitFrames(3);

      for (let i = 0; i < opts.models.length; i++) {
        const label = opts.models[i];
        const clicked = await cdp.eval(`(() => {
          const target = ${JSON.stringify(label)};
          const btns = [...document.querySelectorAll('button.rw-models-entry')];
          let btn = btns.find((b) => b.textContent.trim() === target);
          if (!btn) btn = btns.find((b) => b.textContent.toLowerCase().includes(target.toLowerCase()));
          if (!btn) return { found: false, sample: btns.slice(0, 6).map((b) => b.textContent.trim()) };
          btn.scrollIntoView({ block: 'center' });
          btn.click();
          return { found: true, text: btn.textContent.trim() };
        })()`);
        if (!clicked?.found) {
          console.warn('Model not found:', label);
          continue;
        }
        // Wait for async GLB/KTX2 load to settle
        await waitUntil(
          cdp,
          `(() => {
            const info = document.querySelector('.rw-models-info')?.textContent || '';
            return !/loading/i.test(info) && info.length > 0;
          })()`,
          Boolean,
          15000,
          150,
        );
        await sleep(350);
        await cdp.waitFrames(8);

        if (opts.orbitDragPx) {
          const rect = await cdp.eval(`(() => {
            const c = document.querySelector('.rw-models canvas');
            const r = c.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
          })()`);
          await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x + opts.orbitDragPx, y: rect.y - 40, button: 'left', buttons: 1 });
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x + opts.orbitDragPx, y: rect.y - 40, button: 'left', clickCount: 1 });
          await cdp.waitFrames(6);
        }

        const fileName = `model-${String(i + 1).padStart(2, '0')}-${slug(clicked.text)}.png`;
        await cdp.shot(join(opts.outDir, fileName));
        report.shots.push({ kind: 'model', label: clicked.text, file: fileName });
      }

      // Close Models Browser cleanly
      await cdp.eval(`(() => {
        if (window.__ctx?.settings) window.__ctx.settings.reducedMotion = false;
        window.__ctx?.models?.close?.();
        return !window.__ctx?.models?.isOpen?.();
      })()`);
      await cdp.waitFrames(4);
    }

    // 5. In-flight captures
    if (opts.flight) {
      // Dismiss title -> pick first origin -> enter live space
      await cdp.eval(`(() => {
        const btn = document.getElementById('rw-title-new') || document.getElementById('rw-title-continue');
        btn?.click();
        return !!btn;
      })()`);
      await sleep(400);

      // If origin chooser is mounted, pick origin 1
      await cdp.eval(`(() => {
        const row = document.querySelector('.rw-origin-row');
        if (row) { row.click(); return 'picked-origin'; }
        return 'no-origin-screen';
      })()`);

      await waitUntil(
        cdp,
        `(() => {
          const ctx = window.__ctx;
          return !!(ctx && !ctx.flags?.paused && ctx.ship?.object);
        })()`,
        Boolean,
        15000,
      );

      // Let traffic, GLB ships, and shaders settle
      await sleep(1800);
      await cdp.waitFrames(10);

      const flightMeta = await cdp.eval(`(() => {
        const ctx = window.__ctx;
        const p = ctx.ship.object.position;
        const st = ctx.station?.object?.position || ctx.config?.world?.stationPosition;
        const ships = (ctx.ships || []).map((s) => ({
          name: s.record?.name || s.id,
          faction: s.record?.faction || s.state?.faction || null,
          classKey: s.record?.classKey || s.state?.classKey || null,
          role: s.role,
          dist: s.object ? Math.round(s.object.position.distanceTo(p)) : null,
          hasObject: !!s.object,
          pos: s.object ? [s.object.position.x, s.object.position.y, s.object.position.z] : null,
        })).sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9));
        const r = ctx.renderer;
        return {
          system: ctx.world?.currentSystem,
          playerPos: [p.x, p.y, p.z],
          stationPos: st ? [st.x, st.y, st.z] : null,
          stationDist: st ? Math.round(st.distanceTo(p)) : null,
          shipCount: ships.length,
          nearestShips: ships.slice(0, 6),
          renderInfo: {
            calls: r.info.render.calls,
            triangles: r.info.render.triangles,
            geometries: r.info.memory.geometries,
            textures: r.info.memory.textures,
          },
        };
      })()`);
      report.flightInfo = flightMeta;
      console.log('In-flight:', flightMeta.system, '| stationDist:', flightMeta.stationDist, '| ships:', flightMeta.shipCount, '| calls:', flightMeta.renderInfo.calls, '| tris:', flightMeta.renderInfo.triangles);

      // Shot A: Default live cockpit/chase view
      await cdp.shot(join(opts.outDir, 'flight-01-initial.png'));
      report.shots.push({ kind: 'flight', label: 'Initial spawn view', file: 'flight-01-initial.png' });

      // Shot B: Pause simulation and place camera looking directly at the station from ~220u
      await cdp.eval(`(() => {
        const ctx = window.__ctx;
        ctx.flags.paused = true;
        const pos = ctx.station?.object?.position || ctx.config?.world?.stationPosition;
        if (!pos) return false;
        ctx.camera.position.set(pos.x + 150, pos.y + 75, pos.z + 190);
        ctx.camera.lookAt(pos.x, pos.y, pos.z);
        ctx.camera.updateMatrixWorld(true);
        ctx.renderer.render(ctx.scene, ctx.camera);
        return true;
      })()`);
      await cdp.waitFrames(3);
      await cdp.shot(join(opts.outDir, 'flight-02-station-closeup.png'));
      report.shots.push({ kind: 'flight', label: 'Station close-up in live scene', file: 'flight-02-station-closeup.png' });

      // Shot C: Frame the player ship from outside in live scene
      await cdp.eval(`(() => {
        const ctx = window.__ctx;
        const pm = ctx.ship?.object;
        if (!pm) return false;
        const p = pm.position;
        ctx.camera.position.set(p.x + 8, p.y + 4, p.z + 10);
        ctx.camera.lookAt(p.x, p.y, p.z);
        ctx.camera.updateMatrixWorld(true);
        ctx.renderer.render(ctx.scene, ctx.camera);
        return true;
      })()`);
      await cdp.waitFrames(3);
      await cdp.shot(join(opts.outDir, 'flight-03-player-ship.png'));
      report.shots.push({ kind: 'flight', label: 'Player ship close-up in live scene', file: 'flight-03-player-ship.png' });

      // Shot D: Frame the nearest live NPC ship up close in the live game scene
      const npcFramed = await cdp.eval(`(() => {
        const ctx = window.__ctx;
        const p = ctx.ship.object.position;
        const live = (ctx.ships || []).filter((s) => s.object && s.object.visible);
        live.sort((a, b) => a.object.position.distanceTo(p) - b.object.position.distanceTo(p));
        const target = live[0];
        if (!target) return null;
        const pos = target.object.position;
        const r = Math.max(12, (target.state?.radius || target.radius || 8) * 2.6);
        ctx.camera.position.set(pos.x + r * 0.8, pos.y + r * 0.45, pos.z + r * 0.9);
        ctx.camera.lookAt(pos.x, pos.y, pos.z);
        ctx.camera.updateMatrixWorld(true);
        ctx.renderer.render(ctx.scene, ctx.camera);
        return {
          name: target.record?.name || target.id,
          faction: target.record?.faction || target.state?.faction || null,
          classKey: target.record?.classKey || target.state?.classKey || null,
        };
      })()`);
      if (npcFramed) {
        await cdp.waitFrames(3);
        await cdp.shot(join(opts.outDir, 'flight-04-npc-closeup.png'));
        report.shots.push({ kind: 'flight', label: `NPC close-up (${npcFramed.faction} ${npcFramed.classKey})`, file: 'flight-04-npc-closeup.png', meta: npcFramed });
      }

      // Shot E: Wide mid/far-range system view (tests depth buffer / background / planets / asteroids)
      await cdp.eval(`(() => {
        const ctx = window.__ctx;
        const base = ctx.station?.object?.position || ctx.config?.world?.stationPosition || ctx.ship.object.position;
        ctx.camera.position.set(base.x + 650, base.y + 280, base.z + 820);
        ctx.camera.lookAt(base.x, base.y, base.z);
        ctx.camera.updateMatrixWorld(true);
        ctx.renderer.render(ctx.scene, ctx.camera);
        return true;
      })()`);
      await cdp.waitFrames(3);
      await cdp.shot(join(opts.outDir, 'flight-05-system-wide.png'));
      report.shots.push({ kind: 'flight', label: 'Wide system view', file: 'flight-05-system-wide.png' });
    }

    report.consoleErrors = cdp.console.filter((c) => c.type === 'error').map((c) => c.text);
    report.consoleWarnings = cdp.console.filter((c) => c.type === 'warning').map((c) => c.text);
    report.exceptions = cdp.exceptions;

    await writeFile(join(opts.outDir, 'report.json'), JSON.stringify(report, null, 2));
    console.log(`\nSaved ${report.shots.length} screenshots + report.json to ${opts.outDir}`);
    console.log(`Console errors: ${report.consoleErrors.length}, warnings: ${report.consoleWarnings.length}, exceptions: ${report.exceptions.length}`);
  } finally {
    if (cdp) cdp.close();
    if (chrome) await killTree(chrome);
    if (vite) await killTree(vite);
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  }
}

main().catch((err) => {
  console.error('CAPTURE FAILED:', err);
  process.exit(1);
});
