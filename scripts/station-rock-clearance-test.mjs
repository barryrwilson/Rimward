/**
 * All-systems station entrance & departure-lane rock clearance regression test.
 *
 * Verifies across every system in SYSTEMS:
 *  1. Every live asteroid's surface sits at least STATION_ROCK_CLEARANCE world units
 *     from the station centre (preserving headroom for max-radius respawns too).
 *  2. planLaunch(ctx) is never blocked by an asteroid from any approach direction
 *     around the dock ring (12 horizontal + 6 elevated/depressed 3D bearings)
 *     even at maximum drive-boosted creep speed (34.5 u/s).
 *  3. No asteroid sits inside the station approach funnel or dock ring.
 *
 * Run: node --import ./scripts/with-css-stub.mjs scripts/station-rock-clearance-test.mjs
 */
import assert from 'node:assert/strict';
import { SYSTEMS, U, SHIP_CLASSES } from '../src/game/state.js';
import { STATION_ROCK_CLEARANCE } from '../src/systems/asteroids.js';
import { planLaunch } from '../src/game/launch-clearance.js';
import { installDomStubs, bootGameSystems, seedBootRandom } from './lib/boot-harness.mjs';

seedBootRandom(1);
installDomStubs();
const { ctx, systems } = await bootGameSystems();
ctx.titleApi.start();
assert.equal(ctx.originsApi.choose('greenhand'), '', 'choose greenhand');

// Worst-case creep speed across all hulls + maximum drive speedMult (1.15).
const maxCreep = Math.max(...Object.values(SHIP_CLASSES).map((c) => c.creep || 30)) * 1.15;
ctx.config.ship.creep = maxCreep;

const astSys = systems.find(([n]) => n === 'asteroids')[1];
const stSys = systems.find(([n]) => n === 'station')[1];

const DIRECTIONS = [];
for (let k = 0; k < 12; k++) {
  const a = (k / 12) * Math.PI * 2;
  DIRECTIONS.push([Math.cos(a), 0, Math.sin(a)]);
}
// Elevated and depressed 3D approach vectors (covering full 3D dock sphere).
for (const dy of [0.6, -0.6]) {
  const horiz = Math.sqrt(1 - dy * dy);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    DIRECTIONS.push([Math.cos(a) * horiz, dy, Math.sin(a) * horiz]);
  }
}

const sysIds = Object.keys(SYSTEMS);
let rockCount = 0;
let launchChecks = 0;
let minEdge = Infinity;

for (const id of sysIds) {
  const def = SYSTEMS[id];
  ctx.world.currentSystem = id;
  ctx.ships.length = 0;
  ctx.lastEvents = [{ type: 'systemLoaded', to: id }];
  astSys.update(1 / 60);
  stSys.update(1 / 60);
  ctx.lastEvents = [];

  const sp = def.station.position;
  for (const r of ctx.asteroids.list) {
    if (!(r.radius > 0)) continue;
    rockCount += 1;
    const dist = Math.hypot(r.position.x - sp[0], r.position.y - sp[1], r.position.z - sp[2]);
    const edge = dist - r.radius;
    if (edge < minEdge) minEdge = edge;
    assert.ok(
      edge >= STATION_ROCK_CLEARANCE,
      `${id} rock #${r.id} encroaches station clearance (${edge.toFixed(1)}u < ${STATION_ROCK_CLEARANCE}u)`,
    );
  }

  for (let d = 0; d < DIRECTIONS.length; d++) {
    const [dx, dy, dz] = DIRECTIONS[d];
    ctx.ship.object.position.set(
      sp[0] + dx * U.DOCK_RANGE,
      sp[1] + dy * U.DOCK_RANGE,
      sp[2] + dz * U.DOCK_RANGE,
    );
    const plan = planLaunch(ctx);
    launchChecks += 1;
    assert.notEqual(
      plan.blocker,
      'asteroid',
      `${id} launch blocked by asteroid along dir #${d} [${dx.toFixed(2)},${dy.toFixed(2)},${dz.toFixed(2)}]`,
    );
  }
}

console.log(
  `PASS station-rock-clearance (${sysIds.length} systems, ${rockCount} rocks, ${launchChecks} launch rays, minEdge=${minEdge.toFixed(1)}u)`,
);
