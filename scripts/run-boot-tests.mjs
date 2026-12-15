/**
 * Runs the full ordered `test:boot` regression suite sequentially, failing
 * fast on the first non-zero exit code without hitting Windows cmd.exe's
 * 8,191-character command-line limit.
 *
 * Run: npm run test:boot
 */
import { spawnSync } from 'node:child_process';

const CSS_STUB = './scripts/with-css-stub.mjs';

const BOOT_TESTS = [
  ['--import', CSS_STUB, 'scripts/boot-test.mjs'],
  ['--import', CSS_STUB, 'scripts/starting-ships-test.mjs'],
  ['--import', CSS_STUB, 'scripts/afterburner-fx-test.mjs'],
  ['--import', CSS_STUB, 'scripts/station-rock-clearance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-291-surrender-capture-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-314-bounty-surrender-copy-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-204-origin-discovery-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-224-pirate-comms-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-223-haul-quote-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-225-yard-hull-names-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-270-npc-names-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-269-ace-bounty-row-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-272-hunt-supply-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-271-hunt-tracking-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-292-bounty-tracking-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-273-survivor-prisoners-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-268-arrival-handoff-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-267-defense-starvation-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-267-overlay-detail-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-265-hunt-lawful-kill-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-294-patrol-row-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-293-undock-receipt-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-299-pursuit-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-301-bounty-board-location-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-300-helm-heading-feedback-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-308-approach-dock-autopilot-detail-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-307-respawn-heading-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-317-restricted-fence-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-316-select-target-range-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-315-standing-heat-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-327-explore-witnessed-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-326-explore-quote-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-325-war-quarry-overkill-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-357-broken-quarry-kill-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-358-bounty-abandon-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-338-scale-layer-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-339-tier-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-339-tick-lod-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-339-abstract-tick-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-339-coupling-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-339-dock-escape-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-341-ambient-life-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-355-regions-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-341-approach-lane-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-340-extent-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-340-pacing-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-340-save-migration-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-340-chart-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-349-proxy-shape-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-360-npchat-attacker-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-359-hunt-deadline-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-367-war-supply-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-375-recovery-hazard-pay-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-373-market-hold-rows-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-374-feed-rock-clarity-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-380-illyx-nonlethal-surrender-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-381-piracy-cargo-balance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-382-fear-counter-pressure-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-371-repair-accessibility-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-372-mining-balance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-377-explorer-balance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-370-recovery-supply-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-391-yielded-bounty-restore-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-392-ace-alignment-dwell-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-393-mercenary-standing-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-394-hunt-bounty-overlap-test.mjs'],
  ['--import', CSS_STUB, 'scripts/celestial-profiles-test.mjs'],
  ['--import', CSS_STUB, 'scripts/landmarks-hybrid-test.mjs'],
  ['scripts/validate-landmark-assets.mjs'],
  ['--import', CSS_STUB, 'scripts/ship-switch-regression-test.mjs'],
  ['--import', CSS_STUB, 'scripts/gate-flythrough-test.mjs'],
  ['--import', CSS_STUB, 'scripts/outfitting-phase1-test.mjs'],
  ['--import', CSS_STUB, 'scripts/outfitting-phase2-test.mjs'],
  ['--import', CSS_STUB, 'scripts/outfitting-phase3-test.mjs'],
  ['--import', CSS_STUB, 'scripts/outfitting-phase4-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-449-hold-manifest-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-450-gilded-market-transfer-test.mjs'],
  ['--import', CSS_STUB, 'scripts/joystick-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-458-mining-particles-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-456-autopilot-continuity-test.mjs'],
  ['--import', CSS_STUB, 'scripts/recovery-marker-visibility-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-459-traffic-preload-role-ai-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-457-automine-module-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-454-faction-combat-music-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-455-weapon-sfx-bio-voices-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-463-outfitting-scroll-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-467-laptop-trackpad-flight-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-465-onboarding-pilots-guide-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-466-active-contract-tracker-test.mjs'],
  ['--import', CSS_STUB, 'scripts/jobs-board-scroll-test.mjs'],
  ['--import', CSS_STUB, 'scripts/jobs-board-completed-tab-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-474-multi-hop-job-routing-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-475-explore-band-scaling-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-476-arbitrage-balance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-471-completejob-pay-receipt-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-472-passenger-quote-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-473-third-landmark-explore-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-477-dockside-bar-names-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-478-dock-traffic-clearance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-479-salvager-balance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-480-sync-dock-settlement-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-481-recovery-standing-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-486-hub-selection-softlock-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-487-hunter-combat-balance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-488-lawful-capitulation-fear-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-489-hunt-observe-lastseen-heat-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-494-plotroute-autopilot-jump-refused-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-495-gilded-self-lock-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-496-piracy-balance-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-500-war-patrol-flee-reengage-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-501-war-quarry-third-system-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-502-defense-breakoff-latch-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-503-war-replenish-dest-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-504-war-lockout-restitution-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-505-war-quarry-traffic-markers-test.mjs'],
  ['--import', CSS_STUB, 'scripts/issue-506-war-economy-balance-test.mjs'],
];

for (let i = 0; i < BOOT_TESTS.length; i++) {
  const args = BOOT_TESTS[i];
  const res = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (res.error) {
    console.error(`test:boot failed launching ${args.join(' ')}:`, res.error);
    process.exit(1);
  }
  if (res.status !== 0) {
    console.error(`test:boot failed (${i + 1}/${BOOT_TESTS.length}): node ${args.join(' ')} (exit ${res.status ?? res.signal})`);
    process.exit(res.status ?? 1);
  }
}

console.log(`test:boot PASS (${BOOT_TESTS.length}/${BOOT_TESTS.length} suites)`);
