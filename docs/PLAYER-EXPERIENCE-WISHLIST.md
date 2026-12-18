# RIMWARD Player-Experience Wishlist

## Renaming owned ships

Implemented locally (#547). In **Drydock → Hangar**, choose **Rename** to select the current name and start typing. **Save name** changes only that ship. **Cancel** or **Esc** keeps its old name.

## In-flight frame rate

Implemented locally (#537). Turn on **Show FPS** in **Settings** to see your frame rate in a corner during play. The game remembers your choice.

Verified locally (#545). At native 1080p with 4× antialiasing, quiet flight on the reference laptop exceeded the 30 FPS goal on both Intel UHD and the RTX 3050. Combat and jumps can still stutter.

## Nearby combat sounds

Implemented locally (#531). Gunfire and explosions from other ships fade as you fly away. You still hear your own weapons, hits, mining laser and pod pickups.

## Hollow Reach ships and objects

Implemented locally (#526). Search **Hollow Reach** in **Models** to compare the six ships, then switch on **Pirate livery**. Look for the Ace’s low receiver between the vanes and the Freighter’s four shielded holds. In flight, approach the Quiet Beacon from below to see how its mast grips a broken asteroid. Reduced motion holds the receivers and gate shutters still.

## Independent ships and objects

Implemented locally (#525). Search **Independent** in **Models** to compare six civilian hulls and their secondhand repairs. Switch on **Pirate livery** to see the alternate paint. Look for the Cutter’s recessed salvage jaws, the Freighter’s cargo lift and the patched service yard. Reduced motion holds the machinery still.

## Lamplighter Guild ships and objects

Implemented. Search **Lamplighter** in **Models** to inspect all six service ships, the station, jump gate and four landmarks. Select **Pirate livery** to compare ship colors or **Hub junction** on the gate to see its route lamps. Watch the clamps work and the cable drums turn. Reduced motion holds the machinery still.

## The Assembly ships and objects

Implemented. Search **Assembly** in **Models** to inspect the six ships, station, jump gate, wreck, beacon, monument and anomaly. Watch the survey head sweep back and forth while the dish turns around the engines. At Census Registry, look for daughter probes riding the foundry’s rotating carousel. Reduced motion holds the mechanisms still.

## Congregation of the Further Shore ships and objects

Implemented. Search **Congregation** in **Models** to see the six ships, station, jump gate, wreck, beacon, monument and anomaly. Compare the Light’s paired sails with the Freighter’s fan of foils and rows of amber windows. At Vigil Chapel, look beneath the central sanctuary for eight shrines turning in procession. Reduced motion holds the mechanisms still.

## Gilded Chain ships and objects

Implemented. Search **Gilded Chain** in **Models** to inspect all six ships, the station, jump gate, wreck, beacon, monument and anomaly. Compare the Ace’s swept scales with the Freighter’s sealed vaults. At The Grand Auction, watch the rotunda turn above the docking galleries. Reduced motion holds the mechanisms still.

## Ferrous Hegemony ships and objects

Implemented. Search **Ferrous Hegemony** in **Models** to inspect all six ships, the station, jump gate, wreck, beacon, monument and anomaly. Compare the Frigate’s stepped command tower with the Freighter’s rows of cargo blocks. The ships hold their shape in flight. At Bastion Foundry, watch the station’s tracking array sweep the approaches and the jump gate’s inner ring turn.

## Red Ledger ships and objects

Implemented. Search **Red Ledger** in **Models** to inspect the six ships, station, jump gate, wreck, beacon, monument and anomaly. Try the Cutter to see its jaws open around a rotating transfer lock. Watch the Freighter move cargo along its spine and the monument weigh two ransom vaults. Select **Pirate livery** to compare ship finishes. Reduced motion holds the mechanisms still.

## Veridian Combine ships and objects

Implemented. Search **Veridian** in **Models** to inspect the six ship classes, station, jump gate, wreck, beacon, monument and anomaly. Watch the Ace pivot its twin drives, the Frigate launch its survey craft and the Freighter run its two refiners in opposite directions. At the station, two survey heads track the approaches as a pilot launch moves out. Reduced motion holds the moving parts still.

## Freehold Compact ships and objects

Implemented. In **Models**, search for **Freehold** to inspect the six ship classes, station, jump gate, wreck, beacon, monument and anomaly. Watch the Cutter lower its rescue hook, the Frigate slide out its rescue craft and the Freighter turn its inhabited wheel. The station's farm ring turns beneath seven berths. The jump gate's two rows of guide lights travel in opposite directions. Reduced motion holds the moving parts still.

## Beautiful Ones structures

Implemented. The Cradle opens its layered crown over five living berths. The jump gate frames the stars with curled shells and gold and turquoise pearls. In **Models**, search for **Beautiful Ones** to see the station, gate, broken rib cage, beacon, suspended pearl monument and spiral anomaly alongside the fleet.

## The Quiet and the Unknowables gate

Implemented. In The Veil, two streams of cells travel around The Quiet. A braided rim frames the jump to the Hush. In **Models**, search for **Unknowables** to inspect both structures and the wreck, beacon, monument and anomaly. Zoom in to watch the currents independently of the turntable.

## The Unknowables fleet

Implemented. Open **Models** and search for **Unknowables** to inspect all six classes. Follow the currents between the Frigate’s branches or watch the cells stream along the Freighter. Pirates have warmer highlights. Reduced motion holds the currents and cells still.

## A deliberate double-agent choice — #240

Implemented and verified on candidate `c0a20d32`: a new exclusive Red Ledger
courier dossier has one named Veridian buyer. The pilot sees both payouts,
forfeiture and standing effects before accepting, then can honor, decline free,
or knowingly sell the completed dossier. Merely working for multiple factions
is not punished. One evidence identity prevents double payment while unrelated
contracts remain whole. Natural play earned the dossier, sold it for 945 UU
once, reloaded and returned to the original employer without another payout;
controlled tests cover the other choices and lifecycle boundaries. See
[verification and limits](Issue240ImplementationReview.md). Merged in PR #247
(`7862dfc`); no deployment is claimed here.


## Asking the right face, and buying a quieter eye — #239

Merged in PR #246 (`b8b2b5f`). The playtest complaint was that
contacts only ever offered unrelated flavor and that bought scanners had no
mission-specific use. Both now pay off, optionally.

With a shadow assignment accepted, any face at the employer dock — before the
pilot has flown anywhere — or at the destination dock will read the assignment
flight plan for free: the courier shuttles out and back between the rendezvous
and a turnaround 1500 units from the destination dock along the same rendezvous
line, and it stops to pivot at each end, so match its speed on the straight and
ease off as it turns rather than crowding it. The card says plainly that it costs 0 UU and no favor. It is
route geometry off a sheet, not a sighting — no live position, no target
handle, no arrival time. Ask around and every favor service are untouched.

A Wolfeye eye now corroborates with less revealing work: dossier pursuit inside
the 150–400 unit band draws 3.5/s with the Mk I and 3/s with the Mk II instead
of the stock 4/s. Crowding inside 150 units still costs 10/s at every tier, and
a stock starter finishes and is paid the basic report exactly as before — no
purchase gate appears anywhere. Both tiers explain the benefit, the real price
and the prerequisite before you spend, and the Mk II states its own honest
limit: from clean risk it can just finish one uninterrupted attempt, but
suspicion you already carry, or one close approach, can still require a cooling
break. That is the interesting purchase — it buys one clean run, not immunity.

New focused coverage (16 groups / 32 checks) and the 52 courier, 9 dossier,
agent-desk and refusal-token suites all pass. Those are synthetic checks
against the real integrator and the real booted desk, not natural play. Build
and full unchanged boot, independent code/security review, interim docs review
and controlled browser fixtures pass on the pinned runtime. Natural play paid
stock basic plus introductory reports' 840 UU once, verified reload, and bought Mk I for 400 UU
(1190 → 790). Continuing that earned career after an unavailable courier,
Mk I demonstrated partial dossier progress and reload preservation, then
retained the basic payout after exposure. It did not complete a natural dossier.
The pilot earned and spent the additional 900 UU for Mk II, used the contact's
route facts and cooling bursts, and completed 30/30 for a single 630 UU payout;
1360 UU remained stable across reload with no active job. The clean
uninterrupted Mk II claim is deterministic-only. Final evidence review and merge
are complete (PR #246); no deployment occurred.
Tuning stays provisional. Concealed mounts found no supporting
inspection path and are explicitly parked, as is the #240 employer conflict.
See
[the implemented contract and limits](Issue239SpyBenefits.md).

## Predictable freighter docking — #221

Implemented on `codex/issue-221-freighter-docking`, pending independent QA.
Explicit and queued dock approaches share arrival-gate clearance. The freighter
uses its available class-limited steering and a bounded outer-stage speed;
transient stalls get one same-helm replan, while persistent obstruction stops
safely with a lasting HUD reason. Mounted-freighter corridor and arrival pins
cover real ship physics. See [acceptance and evidence](Issue221FreighterDocking.md).

## Purchased hull identity — #225

Implemented on the `codex/issues-223-225` candidate, pending independent QA:
Yard purchases receive a ship name of their own, and Hangar rows show name
and class separately. The mounted ship uses its name in station copy.
See [scope and builder evidence](Issue225YardHullNames.md). Merge and deployment
remain separate.

## Stable posted haul quotes — #223

Implemented on `codex/issues-223-225`, pending independent QA: periodic Jobs
board refreshes preserve the haul reward the player read. The board, accept
notice, accepted card and `observe().jobs` retain that number despite price
or time drift. Explicit fresh board visits can post a new quote; accepted pay
remains frozen. Builder focused and live Chromium checks pass. Merge and
deployment remain separate; see [scope and evidence](Issue223-StableHaulQuote.md).


## Repair cost scales with hull class — #208

Implemented on an isolated candidate, pending independent QA. The playtest
complaint was that piracy damage cost a trader almost nothing. Repair still
scales strictly with the integrity missing, but an authored hull-class factor
now multiplies that bill before rounding, so a scrape stays cheap and a stripped
hull is a real loss. The owner ruled the scale is hull class and damage taken,
not cargo value. A measured live leg on the starter purse cleared 59 UU net
against a 294 UU strip bill; a capitalised leg cleared 1,420 UU against the
same bill. Two legs on one seed is an order of magnitude, not a validated
economy. See [the decision, arithmetic and evidence](Issue208RepairBalanceRecommendations.md).

## Ordinary job abandonment — #207

Implemented on an isolated candidate, pending independent QA: accepted mining,
trade, hunt, passenger, explore, espionage and war jobs can be abandoned at any
Jobs desk for -1 standing with the posting faction. The visible button and
`abandonJob` API share the same policy. Ferry, legacy haul, recovery, chain,
bounty and patrol remain excluded. See [the acceptance contract and verification](Issue207JobAbandonDesign.md).


> Living backlog for improvements noticed through hands-on play.
> This is an idea and product-intent source for future Orchestrator waves, not
> an implementation plan and not a promise that every item ships unchanged.

Historical merge-status corrections for PRs #111, #165, #167, #180 and
#187–199 were reconciled on 2026-09-16 (local date) against master
`357d4987724b8bc6afb2afe22be2fdd8a1d81f6a`. This is not a current census
of open issues or pull requests.
Use [REMAINING-WORK.md](REMAINING-WORK.md) for current merge records and
unfiled candidates. Dated playtest observations below retain their original
product intent and evidence limits; they are not new defects inferred from
old prose. Merge status does not establish fresh release QA or deployment.

## Light-hull arrival recovery remains partial — 2026-09-16

Issue #234 had a diagnosis and a narrow recovery-guidance fix, now merged: after
an impact or blocked approach, the persistent receipt tells the pilot to wait
for clearance or steer clear, then retry. The desired outcome of dependable
light-hull arrivals remains open. The cruise turn-progress defect is fixed and
verified by a natural live run that docked 3 of 3 destinations with no blocked
or impact cancellation. The broader #234 arrival impacts and the remaining
blocked cases remain a separate limitation: no collision-avoidance or general
blocked-reliability fix is claimed, and safety cancellation still relinquishes
the helm. The merged recovery wording and related child fixes are in master;
#234 itself was closed by the owner as not planned, and no deployment is
claimed. See [diagnosis and evidence limits](Issue234LightDocking.md).

## Choosing whether to stay for a complete dossier — 2026-09-17

Issue #238 is merged (PR #245, `b8c40a5`); implementation and acceptance were
verified on the isolated candidate.
After earning basic courier intelligence, the pilot can return for the quoted
basic payment or deliberately choose one deeper attempt from the existing Galaxy
Chart. The terms name the premium and extra observation before commitment.
Lingering attracts readable mission-local suspicion; opening beyond 400 units
or breaking sight provides an escape. Exposure loses the optional opportunity,
not the banked basic report, while the original deadline still applies.

Final runtime `7838c9e2` passes independent code/security review, build, unchanged
boot, 9 dossier groups and 52 base courier groups. Natural deep play verified
warning, withdrawal, in-progress reload, reacquisition and a complete dossier
paying 630 UU once (350 → 980), unchanged after payment reload. Earlier basic
and interrupted-deep filing paid their 420 UU once. Console/network and final
deep cleanup were clean. The final native UI fixture also verifies held-key
release, separate job choices, action refusals, remapped binding and single-copy
Jobs terms. Merged; issue closure completed with that merge. Tuning remains
provisional and #234 stays separate. No deployment is claimed. See
[evidence and limits](Issue238ImplementationReview.md).
## Following a courier is its own kind of work — 2026-09-17

Issues #236/#237 are merged (PR #244, `a983981`); they were independently
verified on isolated runtime candidate `da1dc8cf`. A Jobs desk now carries one extra clearly titled
**Shadow courier** posting beside the introductory spy work. The briefing names
the courier, the rival system, a fixed off-lane rendezvous 900 units square
across the station-to-gate lane, the 150–400 unit observation band, thirty
accumulated seconds, the filing dock and the exact quote — and it says plainly
that docking does not gather this report and that crowding inside 150 units
attracts attention.

The pilot flies there, finds the name with ordinary targeting, and holds station
with normal throttle and match-speed. Getting greedy is the interesting part:
inside 150 units with clear sight the courier's patience runs down, it warns the
pilot by name, and only after that warning has actually been shown on screen does
the eight-second grace start to burn. Opening the range or breaking sight stops
it immediately and the attention falls away. Persisting loses the assignment and
nothing else — no police, no wanted state, no faction penalty, no forced fight
for a starter hull. Withdrawing is always a real option. Later courier loss
cannot revoke an acquired report; it must still be filed before the deadline.

Warnings now say out loud how much patience is left and whether this is the
final one, and the briefing names which hand the rendezvous is on — hold off the
dock upright, world up, facing the first gate, and it is 900 units out to your
right — rather than leaving two opposite answers 1800 units apart.

All 52 focused checks, build, unchanged boot and independent code/security reviews
pass. Natural starter-hull play completed observation, loss/reacquisition, a mixed
spy career and exactly-once payment; a separate successful session verified
warning, withdrawal, grace persistence across reload and exposure followed by
escape. Console checks were clean. The persistent status is readable at desktop
and narrow widths, and local danger takes priority over remote job instructions.
Provisional tuning is not a broad balance conclusion, and #234 docking reliability
remains separate. No deployment is claimed. See the
[final evidence and limits](Issue236237ImplementationReview.md),
[contract](Issue236237CourierShadowingDesign.md),
[design review](Issue236237DesignReview.md) and
[implementation mission](missions/issue-236-237.md).

## Collected spy intel reads as ready to file — 2026-09-16

Issue #235 is merged (PR #241, `83ec515`) after independent QA: once
an agent collects the intel, the accepted espionage row in `observe().jobs`
states `Intel acquired—return to <station> to file.` instead of the conditional
briefing, naming the same station as `payAt` and the desk card. Before
collection the destination and briefing are unchanged, and the other
return-for-payment families are untouched. This is wording derived from existing
state; no saved field, command, event, reward or deadline changes. No
deployment occurred; see [scope and evidence](Issue235SpyStatus.md).

## Trader API clarity — 2026-09-16

Issues #203, #205, and #209 are implemented and verified on an isolated candidate: identify the
commodity each market button trades, make return-to-origin payment requirements
visible in accepted job observations, and give restricted trade refusals a stable
token while preserving their explanation. Payout rules and balance are unchanged.
Build, boot, focused and live checks, and independent Claude review pass.
Merge and deployment remain separate; see [scope and evidence](Issues203205209TraderClarity.md).
## How to use this document

### Successful docking should sound successful — #185

Merged in [PR #196](https://github.com/barryrwilson/Rimward/pull/196): a completed approach shows its docking
receipt without contradictory range or already-docked errors. Explicit refused
commands still report their reason. Live browser verification passed in the existing evidence. See [evidence](Issue185DockReceiptsEvidence.md).

### A station kiss should not abort the dock — #184

Merged in [PR #193](https://github.com/barryrwilson/Rimward/pull/193): while staging or settling, a zero-damage
station touch under 1 u/s keeps the helm, so the approach no longer breaks off
and cruise back from a graze the hull never felt. A real impact, a damaging
scrape, and contact in any other phase still cancel under that historical rule.
Merged in PR #193; widened to every kind and phase by
#200 below.

### No zero-damage brush should abort the dock — #200

Implemented on the isolated candidate: the #184 touch rule now applies to any
body and any dock phase, so drifting into traffic or a rock during the long
cruise leg no longer abandons the approach and leaves the hull parked in open
space for a pirate to work. Damage, a contact at or above 1 u/s, and a malformed
physics row still cancel the approach as hull contact. Independent review and
live browser validation are pending.

### Dock cancellation follow-up — #173

Merged in [PR #188](https://github.com/barryrwilson/Rimward/pull/188): a failed approach stops the hull instead
of returning to creep or an old throttle setting, and the impact notice names
hull contact. Hail/combat helm ownership remains respected. See [evidence](Issue173DockCancelEvidence.md). Contact sensitivity
at creep speed was addressed by #184 / PR #193.

### Consignment cargo is visibly not yours — #177

Merged in [PR #189](https://github.com/barryrwilson/Rimward/pull/189): the ferry's fronted Provisions read as
`3 yours · 4 consigned` in the hold total, the market pane, the bulk preview
and `observe()`, and no sell path offers them while the contract runs. The
player can still sell his own units of the same commodity, and can still buy
more to make a short manifest whole. See
[evidence](../reviews/issue-177-consignment-evidence.md).

### Adding a quick idea

Put an unrefined thought in **Idea inbox**. A future grooming pass can move it
into a themed initiative without requiring the author to supply technical
details.

```md
- [ ] IDEA: What I noticed, what I wish happened instead, and why it matters.
```

### Mining work for an Orchestrator wave

1. Choose a related cluster that creates one coherent improvement to play.
2. Confirm the current code and behavior before treating "likely areas" as a
   write set. They are navigation hints only.
3. Turn the selected wishlist items into bounded tasks with disjoint write
   sets, explicit dependencies, acceptance criteria, and verification targets.
4. Call out possible regressions or weakened existing behavior before work
   starts. The owner specifically wants tradeoffs surfaced rather than hidden.
5. Prefer balanced groups of related improvements over only large projects or
   only quick wins.
6. Verify player-facing changes in the running game. A green harness alone is
   not sufficient for HUD, combat feel, graphics, motion, or traffic behavior.

### After an AI playtest or Orchestrator wave

Write remaining bugs, parked scope, and play-technique lessons into **Idea
inbox** in the same session. Do not leave them only in chat, session todos, or
`out/` scratch. Use INBOX or PARKED as the status. Cite the playtest agent and
the date. Owner lock (2026-08-27): AI play-testing is how this game improves;
durable next-wave capture is mandatory, not optional.

### Status labels

- **INBOX** — raw thought that has not been discussed.
- **CAPTURED** — desired player outcome is understood; design details may remain.
- **READY TO DESIGN** — suitable for turning into a focused design brief.
- **PLANNED** — assigned to a proposed wave with scope and dependencies.
- **DONE** — implemented and verified through play.
- **PARKED** — deliberately deferred, with the reason recorded.

## Idea inbox

- [x] DONE (P2, PIRACY/NPC): A pirate may take more than the cargo — the crew
  as captives, and the hull as a prize it sells.
  [Issue #147](https://github.com/barryrwilson/Rimward/issues/147): after a
  world-caused yield with the crew aboard, the NPC pirate rolls one choice from
  its persisted taste (a cargo raider, a slaver, or a prize-crew captain — rolled
  once per pirate) and greed: cargo only, crew and cargo, or crew, cargo and hull. The
  trader heaves to, the pirate boards (a hull the player can engage; any
  disturbance breaks it off and the trader runs), takes the crew as one
  survivor row, leaves the hull a derelict or takes it as a prize that sells
  at the fence with the captives. The player earns nothing for a break they
  did not cause. Implemented 2026-09-13; `npm run test:prize`.
  Owner follow-up (same day): a crewless hull is claimable by any passing
  ship — the player hails a locked derelict (H) and claims it; the hull's
  faction docks standing, pirates take more interest while the prize is
  unsettled, and the yard settles it by the player's choice at the shipyard
  desk ([Issue #159](https://github.com/barryrwilson/Rimward/issues/159),
  same day): keep her as an owned hot hull, sell her at the hot-hull rate, or
  return her at her own faction's yard.
- [x] DONE (P2, PIRACY/NPC): A working NPC pirate should have a visible loop:
  hunt, break, scoop, fence, hunt again.
  [Issue #151](https://github.com/barryrwilson/Rimward/issues/151): after its
  prize yields, the pirate scoops the pods it spilled into its own hold, and a
  half-full hold sends it to the local station to fence the haul at
  `ECON.fenceRate`; the sale credits the pirate record and moves the station
  market. Spilled cargo inside the player's own magnet reach stays the
  player's, a player-caused spill is never a pirate's to collect, and a pirate
  under fire drops the scoop. NPC scoops are `npcPodCollected` receipts, never
  a player `podCollected`. Implemented 2026-09-13; `npm run test:pirate-haul`.
- [x] DONE (P2, PIRACY/CONTACTS; merged [PR #136](https://github.com/barryrwilson/Rimward/pull/136)): The fence's marker should grow from pirate outcomes, not
  only from bounty claims.
  [Issue #124](https://github.com/barryrwilson/Rimward/issues/124): a hull the
  player breaks that pays — a ransom taken, or a hold spilled (`jettison`,
  `crewPods`) — now banks one favor with the fence of the system it happened
  in, as one bounty claim does, with a comm-line receipt that names the
  contact. Attribution fails closed as in issue #99; the bounty path and
  Callow's vouch are unchanged; no fenced-sale or fear-threshold rule (no
  fenced sale exists in code; fear already opens the locker). Merged 2026-09-11.
  Build, unchanged boot, the new focused suite, the #99/#122/#67 suites, the
  release-focused runner and the live browser check (ransom → `favors 1` →
  the People desk's favor call opened the restricted locker) pass with a
  clean console. See
  [Issue124FenceMarkerEvidence.md](Issue124FenceMarkerEvidence.md).
- [x] DONE (P1, HAIL/PIRACY; merged [PR #134](https://github.com/barryrwilson/Rimward/pull/134)): A feared pirate should be able to demand terms from a willing
  hull, not only from one it breaks in front of the card.
  [Issue #122](https://github.com/barryrwilson/Rimward/issues/122) lets a
  deliberate H press or `act({ name: 'hail' })` on a locked intact hull at the
  `bargaining` or `capitulate` band (not yet yielded, inside hail range) open
  the same surrender card the band transition draws, with the player as
  causer while that card is open; a ransom, cargo demand or tribute pays as
  before, and the fear economy is untouched. The claim dies with the card and
  lapses if an NPC lands a hit during the parley (`stale`), so issue #99
  attribution outside a player-demanded card is unchanged. The shared
  classifier now offers `willing` as an action, range and calm gate it like
  a wreck, and the bracket prompt reads `H — Hail — demand terms`. Design
  pass in [Hail03PlayerTermsDesign.md](Hail03PlayerTermsDesign.md). Merged
  2026-09-11. Build, unchanged boot, the new focused suite, the updated #67
  suite, the hail/agent regressions, the release-focused runner (18/18) and
  the live browser check pass with a clean console. See
  [Issue122PlayerTermsEvidence.md](Issue122PlayerTermsEvidence.md).
- [x] DONE (P1, HAIL/COMBAT; merged [PR #109](https://github.com/barryrwilson/Rimward/pull/109)): A hull that has just surrendered should be able to hand
  over its holds, not only a ransom.
  [Issue #98](https://github.com/barryrwilson/Rimward/issues/98) offers
  `demandCargo` on a player-owned surrender card whenever the hull still holds a
  unit — the same nonempty gate the salvage card uses — and publishes it through
  `observe().hail`. An empty hold omits the verb. Resolution reuses the existing
  branch: an ordinary manifest (`rawOre`, `refinedMetals`) spills as scoopable
  pods unit for unit, the manifest clears, fear rises **+2**, **no credits**
  move (a ransom is a different verb), the hull yields to the player and runs.
  Issue #99 attribution, issue #100 dock refusal, disabled-hull salvage (no
  fear, no receipt) and the wave-30 pirate demand are unchanged;
  `spillShipCargo`'s separate special-data handling is out of scope and is not
  redesigned. No new schema, API version, key or persistent field. Merged
  2026-09-10. 57 focused checks pass, with `npm run build`, root
  `npm run test:boot` and the #99/#100/#66/agent regressions; the live browser
  probe passes **6/6 pins** with a clean console. An earlier live run failed
  only because the loaded fixture's resolve fell to 19 and capitulated past the
  card — corrected in the fixture, with no runtime change — and a superseded
  dock pin failed on an unrelated dock approach and was replaced by a real
  rendered-button payout pin. Independent QA and review are outstanding. See
  [Issue98SurrenderCargoEvidence.md](Issue98SurrenderCargoEvidence.md).
- [x] DONE (P1, HAIL/COMBAT; merged [PR #108](https://github.com/barryrwilson/Rimward/pull/108)): Being nearby when someone else breaks a
  pirate should not make it your prize.
  [Issue #99](https://github.com/barryrwilson/Rimward/issues/99) attributes a
  surrender to whoever landed the last *effective* damage: a break the player
  did not cause opens no bargaining card, still yields the hull through the
  ordinary NPC loop, and pays no credits, fear, `firstCapitulation` or patrol
  progress — the receipt and the lane incident say `world`. A player-caused
  break, salvage, demand hails, the public API version and the persistent save
  schema are unchanged (the internal surrender receipt gains a bounded causer),
  and a card whose claim lapses refuses payout with `stale`. Merged 2026-09-10.
  Independent core QA, the root production build and the full boot all pass at
  the runtime commit; the live browser probe passes **5/5 pins** and the
  existing #100 probe still passes **7/7**, both with a clean console. The final
  docs/test delta still gets independent review. Branch is stacked on
  PR #107. See
  [Issue99SurrenderAttributionEvidence.md](Issue99SurrenderAttributionEvidence.md).
- [x] DONE (P1, HAIL/DOCK; merged [PR #106](https://github.com/barryrwilson/Rimward/pull/106)): A hail must not reach a pilot standing at a
  station desk. [Issue #100](https://github.com/barryrwilson/Rimward/issues/100)
  keeps the berth in charge: no incoming surrender or bargaining card opens
  while docked, an open card and the deferred slot close on the docking frame
  so nothing returns at launch, the human button and number-key handlers are
  ignored while docked, and the public `hailResolve` returns the stable
  `docked` token; none of them grants hail effects. Demand close semantics and undocked behaviour, including issue #66
  conversation identity, are unchanged. Merged 2026-09-10. The runtime change and
  37 focused checks pass locally with `test:boot`, `test:hail-identity` and
  `test:agent-hardening`, the live browser probe passes 7/7 pins on 2026-09-10
  with a clean console, and independent behaviour and source QA passes at
  `1f9035c2`. The production build passes through an exact owner-approved
  byte exception for this artifact only, with the raw byte limits still
  exceeded, and independent QA of that activation returned **PASS** at
  `17edf7eb`. Implementation and verification are complete; review and the
  current CI record sit on
  [PR #106](https://github.com/barryrwilson/Rimward/pull/106). NPC hail attribution (#99) and the
  persisted throttle and control-expiry work (#103) are out of scope. See
  [Issue100DockedHailsEvidence.md](Issue100DockedHailsEvidence.md) and the
  [measured decision](releases/issue-100-measured-decision.md).
- [x] DONE (P2, TRADE-004; merged [PR #96](https://github.com/barryrwilson/Rimward/pull/96)): Fill and empty a freighter hold without repeated
  five-unit input. [Issue #56](https://github.com/barryrwilson/Rimward/issues/56)
  has an [approved bulk trading design](Trade004BulkTradingDesign.md): explicit
  quantity, Buy Max, selected-commodity Sell All, visible totals and ordinary
  orders of at most 99 units. [Local verification](Issue56BulkTradingEvidence.md)
  passes 57 live checks, including 160-unit 99+61 trades, native keyboard/pointer
  use and readable controls at 200% zoom. Independent feature review passes. The
  owner approved the [exact byte and separately the measured startup exceptions](releases/issue-56-measured-decision.md)
  on 2026-09-10; only the exact byte descriptor is activated, the raw byte and
  startup results stay FAIL, and global limits are unchanged. Ordinary
  build/report and exact 447-file equivalence pass. PR #96 records final
  independent QA on `7cb7e7951afe670b2b14fc6701f6e6f667706fb2` and supersedes
  the historical pending-review label. No new release or deployment is claimed.

- [x] DONE (P2, SALVAGE; merged [PR #88](https://github.com/barryrwilson/Rimward/pull/88)):
  Give a new Greenhand a discoverable first salvage path through Jobs.
  Issue [#74](https://github.com/barryrwilson/Rimward/issues/74) adds shared
  UI/API availability guidance, a bounded search suggestion when no confirmed
  local wreck exists, and accepted recovery markers with ordinary flight
  guidance. Collection credits only the assigned pod; capacity, expiry,
  uncollected restore and collected/payment state are guarded. Foreign cards
  point to the issuing dock and quote its rate; failed records stay local and
  are reclaimable at the restore cap without discarding accepted work.
  Three fresh profiles were observed over bounded attempts; later navigation
  interruptions are retained. All three observed Freehold guidance and the
  bounded watch. One completed the natural collection-and-sale loop: 10
  Provisions sold at Freehold, earning 1,000 UU with an empty hold after sale. This was incidental cargo, not a naturally offered recovery contract.
  No guaranteed wreck frequency, income or first upgrade is claimed.
  The original commit passed all three hosted validation gates. Initial
  Claude review required the failed-record cap correction and complete natural
  evidence. The correction build and 27 focused recovery pins pass; final
  verification and independent review are recorded in merged PR #88. No deployment
  is claimed. Injected destruction-event
  fixtures remain separate lifecycle evidence, with interrupted attempts
  labelled accurately. Source: [playtest summarized in issue #74](https://github.com/barryrwilson/Rimward/issues/74);
  implementation/validation contract: [SalvageOnboardingDesign.md](SalvageOnboardingDesign.md).
- [x] DONE (P0, NAV): Autopilot can reach the plotted gate's activation zone
  and then cancel with "next gate is missing" instead of jumping; make the
  gate handoff reliable, retain enough reason detail to diagnose lookup/path/
  hub failures separately, and verify a live plotted route through
  `systemLoaded` rather than only checking steering commands.
  Wave 117 PR1 `docs/Nav05HandoffDesign.md`.
- [x] DONE (P0, CONTROLS): `D` currently means both lateral strafe-right and
  dock/jump, so using the displayed gate or dock prompt can move the ship out
  of interaction range; give dock/jump a dedicated non-movement interaction
  binding so movement and contextual actions cannot fire from the same key.
  Wave 117 PR1 `docs/Ctl01DockBindDesign.md`. KeyJ dock/jump. KeyD strafe.
- [x] DONE (P1, OVERLAYS): Hail, Galaxy Chart, and Berth Records can stack while
  the simulation continues, and a resolved "Let them go" hail can return;
  establish one overlay-priority/pause policy, defer incompatible cards, and
  ensure a resolved hail cannot reopen during its calm period.
  Wave 118 PR1 `docs/Ctl02OverlayDesign.md`. Mutex hail/chart/berth.
- [x] DONE (P1, FEEDBACK): Repeated autosave refusals and encounter lines can
  flood the notification stack and obscure new information; deduplicate or
  update identical messages within a short window and distinguish manual-save
  failures from background autosave retries.
  Wave 120 PR1 `docs/Hud04ToastFloodDesign.md`.
- [x] DONE (P2, NAV/A11Y): Galaxy-chart labels are not clickable and route
  plotting depends on small invisible mouse-only SVG hit discs; make labels
  activate their systems, enlarge the effective targets, add accessible names
  and keyboard focus, and provide keyboard navigation or a searchable
  destination list.
  Wave 121 PR1 `docs/Nav07ChartLabelDesign.md`. Labels plot. Dest
  `<select id="rw-galaxy-dest">`. KeyM typeahead skip.
- [x] DONE (P2, NAV): Starting Autopilot from the Galaxy Chart begins moving the
  ship behind the still-open full-screen map; close the chart automatically on
  successful engagement, or present an explicit state that requires closing
  the chart before flight resumes.
  Wave 120 PR1 `docs/Nav06ChartCloseDesign.md`.

### Playtest capture — 2026-08-25 (latest `67fb1a0` build)

- [x] DONE (P0, RECORDS/OVERLAYS): Opening Berth Records during an active
  routed flight allowed the ship to enter a gate and arrive in another system
  behind the modal. Suspend flight, autopilot, hazards, and gate activation
  while save/load UI is open; on close, require an explicit resume when a
  transition or autopilot leg was interrupted. A save/load screen must be a
  safe place to stop and understand the current state.
  Wave 125 PR1 `docs/Ctl03BerthFreezeDesign.md`. Session `berthHold`.
  CTL-03 PR2 stills captured, wave 143 OPT-001.
- [x] DONE (P2, ONBOARDING): Replace the first-minute information dump with a
  short contextual flight lesson. Immediately after the permanent origin pick,
  the expanded controls encyclopedia and several simultaneous narrative lines
  compete with the ship, station, targets, and reticle. Teach look/turn,
  throttle, target, hail, dock, and chart one at a time, then leave the full
  control reference available on demand.
  Wave 142 PR1 `docs/Onb01FlightLessonDesign.md`.
  Collapse CONTROLS by default; six hint steps on the live rail.
- [x] DONE (P1, HAIL/CONTEXT): Make contextual actions name their subject,
  eligibility, and outcome. Pressing H while a friendly ship was selected did
  not open a visible hail or explain why, while encounter state and Fear
  changed. Hail, dock, jump, salvage, and similar actions should never appear
  to affect an unseen or unselected contact; show concise feedback such as
  `Cinder Halvard — hail out of range (732 u)` or the actual resolved result.
  Wave 129 PR1 `docs/Hail02MissFeedbackDesign.md`. Named HUD-04 toast.
  KeyH and KeyJ miss. Hail02 PR2 stills captured, wave 143 OPT-001.
- [x] DONE (P1, HUD): Add dynamic deconfliction and a quieter exploration
  layout for the central HUD. In live targeting, player and target cards,
  duplicated target labels, range/lead cues, bright suns, stations/gates, and
  narrative banners can stack across the same central sight picture. Protect
  the reticle, ship silhouette, selected target, and projectile path; collapse
  or relocate lower-priority data when those regions collide.
  Wave 129 PR1 `docs/Hud07DeconflictionDesign.md`. `hud.js` + `hud.css`.
  80 px hub stays empty. HUD-07 PR2 stills captured, wave 143 OPT-001.
- [x] DONE (P1, NAV): Make the 101-system chart readable as an exploration and
  decision tool, not only a route picker. Add zoom/pan, search and faction/
  standing filters, clearer labels at the active zoom, and a route itinerary
  listing every hop with faction, standing, gate type, and known risk. The
  current full-network view and very long destination list make individual
  systems and route consequences hard to inspect.
  Wave 129 PR1 `docs/Nav09ChartReadabilityDesign.md`. Zoom/pan + filter.
  Dest select stays. Itinerary as leg rows. NAV-09 PR2 stills captured,
  wave 143 OPT-001.
- [x] DONE (P2, ORIGINS): Preview the gameplay consequences of each permanent
  origin before confirmation: starting hull and equipment, money/debt, faction
  standings, immediate danger, and recommended experience level. The current
  prose establishes flavor well but does not support an informed permanent
  choice.
  Wave 142 PR1 `docs/Org01OriginPreviewDesign.md`.
  Derive preview rows from live ORIGINS. Compact sublines first.
- [x] DONE (P2, CONTROLS/SETTINGS): Expand Settings with mouse sensitivity,
  invert-X/invert-Y, complete key rebinding with conflict detection, and
  separate music/effects/voice/UI volume. The current accessibility toggles and
  text sizes are a strong base, but flight comfort still depends on fixed input
  behavior and one master-volume control.
  Ctl06 `docs/Ctl06ExpandedSettingsDesign.md`. RW-002 PR1–PR5
  on master (#29). Live Playwright CLEAN: PR3 bind map, PR4 KEYS UI
  and conflict, PR5 overlay copy.
- [ ] PARKED remainder (P2, MODEL VIEWER): Turn Models into a browsable ship reference.
  Group the long flat list by faction and class, hide pirate duplicates behind
  a variant toggle, add role/scale/lore summaries, and make loading progress
  visually unambiguous. This records the original player-facing goal; the
  grouping, variants and summary card now ship.
  RW-003 design `docs/Mdl01ShipReferenceDesign.md` (accepted 2026-08-29).
  PR1 hygiene/shell, PR2 grouping/livery and PR3 role/scale/lore card are on
  master ([#25](https://github.com/barryrwilson/Rimward/pull/25),
  [#27](https://github.com/barryrwilson/Rimward/pull/27),
  [#46](https://github.com/barryrwilson/Rimward/pull/46)); issue #28 is closed.
  Optional PR4 loading/retry/disposal remains unfiled. Narrow-phone layout and
  side-by-side scale comparison remain separately parked in PR #46.
  Group by faction or type; pirate rows become one livery toggle.

### Playtest capture — 2026-08-25, second pass (agent playtest, `67fb1a0` build)

Fresh Freehold Greenhand run: two pirate fights, one ship loss and respawn,
docking, market trade, job accept, repair, feed, a mining attempt, a plotted
route, an autopilot gate jump, save slots, and pause. Each item below was
checked against the current initiative text before capture.

- [x] DONE (P0, ONBOARDING/AI): Give the starter system a new-player grace
  period. A pirate ace attacked ~1 minute after the origin pick and destroyed
  the ship; after respawn a new demand arrived within another minute; four
  attacks landed in ~10 minutes. Mining and trade are not playable under this
  pressure. Add a spawn-area grace window, a pirate interest cooldown after a
  player death, or a patrolled safe bubble near the home berth. AI-04 defines
  who is hostile; nothing covers hostility pacing or starter difficulty.
  Wave 125 PR1 `docs/Ai05StarterGraceDesign.md`. Hop 60 s + extra 180 s
  Greenhand/Beautiful + death calm 90 s. AI-05 PR2 home-berth bubble optional.
  Issue #10 fresh reassessment on master `383b0878`: 32 seeded runs, both
  rendered starter origins and controlled pursuit/return/re-entry support
  retaining current protection without another bubble. No gameplay change;
  reassessment merged in [PR #94](https://github.com/barryrwilson/Rimward/pull/94).
  The separate fresh-start sun-loss fix merged in
  [PR #95](https://github.com/barryrwilson/Rimward/pull/95). It faces fresh
  ships outward while preserving valid saved headings and Drifter's pose.
  PR #95 records final policy QA on `6f32b2e8b51d5037f5ea857c24847786361679c1`;
  exact byte and separate measured startup acceptances retain their raw failures.
  The death-respawn heading parked by PR #95 was closed by issue #307: fresh
  starts and death rewinds face the restored hull away from the live sun, and a
  berth parked on the sunward side releases along a sun-clear axis
  (`scripts/issue-307-respawn-heading-test.mjs`). No new release readiness is
  claimed.
  See [StarterSunDriftEvidence.md](StarterSunDriftEvidence.md).
  See [Issue10StarterPacingEvidence.md](Issue10StarterPacingEvidence.md).
- [x] DONE (P1, HAIL/ENCOUNTERS): Give pirate demands a full lifecycle. The
  "HEAVE TO. CARGO OR HULL." toast names no ship, range, deadline, or way to
  comply; it persisted while docked, reappeared after a gate jump, and expired
  silently. One demand (Ninth Tooth) opened a proper pay-or-fight card; the
  Carver Illyx demands never did, and a gate jump closed an open card
  mid-choice with no resolution. Every demand needs a source, a timer, a
  compliance path, and a visible outcome. Extends the captured hail-feedback
  item, which covers player-initiated actions only.
  Wave 127 PR1 `docs/Hail01DemandLifecycleDesign.md`. Named 20 s
  card. Dock/jump/expire/void outcomes. Illyx stays duel. Hail02 later.
- [x] DONE (P1, CONTROLS): Scope keyboard input while station menus are open.
  Digit keys inside the landing menus also fire the weapon-group binding:
  pressing 5 for Repair set WPN to "5 · Psionic bolt"; pressing 4 for Feed &
  tend set WPN to "4 · —", an empty group that cannot fire. Wave 117 fixed
  only the D/J dock conflict. Menu input must not reach flight or weapon
  handlers.
  Wave 125 PR1 `docs/Ctl04MenuInputDesign.md`. Digit1–5 skip WPN while
  docked / overlay owns digits. CTL-04 `fireHeld` cleanup merged in
  [PR #92](https://github.com/barryrwilson/Rimward/pull/92), closing #11;
  owner-approved exact byte exception
  passes build/report, with final independent artifact QA PASS on `a0d42082`.
  See `docs/Issue11FireHeldEvidence.md` for reproduction and verification.
- [x] DONE (P1, HUD/NAV): Add a persistent home-station marker with distance.
  Nothing on the HUD points to the station once it leaves the screen; a drift
  to 8,900 u out left only raw POS coordinates as a navigation aid. Threats
  get an edge arrow; the station does not. Mark the home station (or a
  selected point of interest) with bearing and distance.
  Wave 127 PR1 `docs/Hud06HomeMarkerDesign.md`. POS HOME + pip +
  chevron 108. Selected POI omit.
- [x] DONE (P2, NAV/DOCKING): Add docking approach assistance. Issue #172
  follow-up scans every planner keep-out body; five authored-gate solar
  approach regressions merged in [PR #187](https://github.com/barryrwilson/Rimward/pull/187).
  The J prompt
  appears, but there is no approach-speed cue or brake assist, so a cruise-
  speed approach ends in a bounce off the station hull. A "SLOW — approach
  under 20 u/s" cue or an approach governor on J would close the loop. NAV-03
  covers system-to-system autopilot only.
  Wave 136 PR1 `docs/Nav10DockApproachDesign.md`. HUD cue + self
  `.rw-slow-lamp`. KeyJ tap. MATCH stays MATCH. OPT-002 PR2 human pad
  speed envelope after 2026-08-28 playtest (cruise ram without J still
  hit).
- [x] DONE (P2, NAV/DOCKING): Make Launch leave the berth cleanly. Launch and
  the agent `undock` kept the inbound approach heading, and the creep resumed
  on release, so the ship drifted back into the hull it had just left.
  Docking now parks the ship immediately at zero velocity and speed and clears
  the stale movement input; both paths then share one outward, collision-clear
  departure, and a fouled lane holds the berth with an actionable line and a
  working retry.
  Issue #65 `src/game/launch-clearance.js`. Implemented; focused tests, build,
  full boot and live verification complete.
  Issue #105 extends the hold, without changing the #65 clearance contract: a
  held launch now names the blocking hull and its current range in both the
  panel notice and the agent `undock`/`launch` receipt, and a pirate or ace
  camping the departure lane draws a throttled station-security hail that
  physically steers it out of the lane. A retry still has to pass the complete
  clearance planner — security never authorizes a launch through an
  obstruction. `docs/Issue105LaunchHoldEvidence.md`. Implemented; focused
  checks, build, full boot and all five live browser checks pass with a clean
  console. Independent Codex QA passed `b0e68ddc`; awaiting PR review and merge.
- [x] DONE (P2, TGT): Sort the T target cycle hostiles-first during combat,
  or add a "target my attacker" key. While an ace fired from 59 u, T selected
  a friendly hauler, then a neutral freighter, and reached the attacker on
  the third press. TGT-03 lists attacker warnings but not selection priority.
  Wave 136 PR1 `docs/Tgt07CombatCycleDesign.md`. KeyT hostiles-first
  then range. `ai.intent`. No new key.
- [x] DONE (P2, MSN): Deduplicate procedural job postings. The Freehold board
  showed two identical "Mine Raw ore, 784 UU" postings as jobs 8 and 9.
  MSN-01 covers replacement of completed jobs, not duplicate generation.
  Wave 136 PR1 `docs/Msn04JobDedupDesign.md`. Mining-only identity.
  Digit 2 stays Jobs. Issue #12's follow-up census found trade and survey
  twins; its family-specific correction merged in
  [PR #93](https://github.com/barryrwilson/Rimward/pull/93). Distinct objectives,
  accepted agreements, and #73's independent passenger parties remain.
  See [Issue12MissionDuplicateCensus.md](Issue12MissionDuplicateCensus.md).
  Independent source/security/behavior review, full boot, census, and live
  checks pass. Build/report use the owner's exact byte exception; the measured
  startup overrun has a separate approved exception. Global limits remain.
- [x] DONE (P2, MSN/AST): Give mining contracts ore-type guidance. The
  contract asks for Raw ore, but a rock reveals its type only after a lock,
  one rock at a time (nearest rock was brine ice; next lock slag iron at
  434 u). The refusal toast and lock card are good. Add an ore filter to the
  scanner or attach a field marker to the contract. AST-02 covers finding
  rich regions, not matching a rock to a contract.
  Wave 138 PR1 `docs/Msn05OreGuidanceDesign.md`. Group-3 T-filter +
  named cue `Mine · {ore} Nu`. MATCH stays MATCH. Digit 2 stays Jobs.
  Field-marker mesh omit. KeyV still free.
- [x] DONE (P2, NAV): Keep a plotted route when the chart closes. A plotted
  "Veridian Reach · 1 jump" route was gone after closing and reopening the
  chart without engaging, and the Autopilot button read "plot a destination
  first". A plotted route should persist until cleared or replaced.
  Wave 137 leftover CONSUME `docs/Nav11RoutePersistDesign.md`.
  Census: `setOpen(false)` does not `clearRoute`. `world.nav` stays.
  AP plot-first is idle-only. Playtest dest-drop is stale vs live code.
- [x] DONE (P2, CONTROLS/SETTINGS): Add a real pause menu. P shows only
  "PAUSED — P to resume"; there is no path to Settings, save, or the title
  screen from inside a run — Settings exist only on the title menu. The
  captured Settings item covers new options, not in-game access.
  Wave 142 PR1 `docs/Ctl05PauseMenuDesign.md`.
  ACCESS: RESUME / SETTINGS / BERTH RECORDS / TITLE. KeyP stays.
- [x] DONE (P3, RELIABILITY): Soften the runtime-error screen. An uncaught
  error mid-flight showed "WebSim failed to start" with no reload control and
  no word about the autosave. (The trigger in this playtest was injected test
  code, not game code; the handler behavior is the game's.) Say "something
  broke", confirm the last save time, and offer a reload.
  RW-004: startup vs runtime copy, trustworthy `savedAt` line, Reload,
  inert background, Tab trap. Harness `npm run test:runtime-error-ux`.
- [x] DONE (P3, DEATH): Confirm the death penalty is intended. Ship loss kept
  all 350 UU and restored the hull free at the last berth; loss currently has
  no cost.
  Owner choice 1 on 2026-08-28: keep zero-cost recovery and honest copy.
  `docs/DeathLossPolicyDesign.md`. No UU charge. Overlay says so.
  Landed in #29.
- [x] DONE (P2, AGENT API): Add an AI-agent play API so agents can play the
  game on a user's behalf. This playtest needed injected synthetic
  key/mouse events, a hand-rolled steering loop against `window.__ctx`, and
  screen-scraping to act at all — and stock agent keyboard events (empty
  `e.code`) never reached the game. Desired: a stable, documented interface
  (for example a versioned `window.rimward` handle or local endpoint) with
  read access to game state (ship, HUD, targets, station services, jobs,
  chart) and command access to intents (steer to, approach and dock, select
  target, accept job, trade, plot route, engage autopilot), plus an
  accessibility fallback so keys with `key` but empty `code` still work.
  Owner note: users may want their agents to play for them; this also makes
  future playtests and verification passes far cheaper.
  Wave 127 PR1 `docs/AgentApiDesign.md`. `window.rimward` observe +
  `ping`/`disable`. Later PR2–PR6 commands / pulse / key fallback /
  badge / loopback. Pad approach is a v1 non-goal.
  2026-08-27 Claude Fable playtest: observe/act bugs below landed in-repo.
  Owner choice 2B and `docs/AgentApiPadApproachDesign.md` were approved on
  2026-08-27. RW-001 implements the bounded `approachDock` intent.
  **Wave 141 (2026-09-05, mission 43b34db25ae32972): v2 closes the remaining
  parity gaps** — the versioned handle now carries a controls-owned expiring
  control lease (the "hand-rolled steering loop" is a first-class legal
  input), HUD-derived aim/lead geometry, full station-desk parity through the
  exact player closures, in-flight job tracking with terminal outcomes, and
  machine-readable scenario ledgers. All roles playable screenshot-free.

Working well and needing no capture: the standing screen, the lock card with
hardness and required laser, the automine refusal toast, the Ninth Tooth
demand card, and the autopilot NAV panel with its cancel bar.

### Survey navigation follow-up — issue #69, 2026-09-08

- [x] Implemented: accepted survey contracts provide the same named landmark
  flight marker to human pilots and public API controllers. The accepted job
  exposes identity/system, availability guidance, local bearing/range and the
  discovery radius. Real proximity still witnesses the site; ordinary redock
  pays the accepted quote. Hidden clues/sites and unaccepted objectives remain
  outside this path. Focused public flight and save/restore tests, build,
  full boot, API schema and hardening pass. Live browser verification confirms
  accepted-survey reload, marker/API parity, discovery and the quoted dock
  payment with no console errors.
- [x] Issue #327 (2026-11-18): a witnessed landmark pays once and is not
  offered again at the same dock; the witnessed dock shows no explore card and
  names the gate, while another system's dock still posts fresh survey work.
- [x] Issue #326 (2026-11-18): the explore offer's `jobs.offers[].reward`
  reports the same live origin quote the Jobs card prints (420 at baseline,
  483 with Freehold epic stage 2), and an accepted survey's active row
  reports its stamped `payQuoted`; the persisted raw reward stays 300.

### Agent API playtest corrections — 2026-09-14

Merged in [PR #180](https://github.com/barryrwilson/Rimward/pull/180). The
[mission record](AgentApiFixes20260914.md) retains historical builder evidence;
the final PR record supersedes its pending labels.

- [#168](https://github.com/barryrwilson/Rimward/issues/168): `approachDock`
  cruises to a distant local station with body/sun avoidance, brakes into the
  existing corridor, and reports its phases. The public Veridian arrival run
  reached berth in 38.3846 simulation seconds without heat or impact events.
- [#183](https://github.com/barryrwilson/Rimward/issues/183): the pilot can ask
  for the station in one step. `approachDock` behind an engaged route is
  queued against that route's destination and answers `status: 'queued'`; the
  route helm keeps the ship to the final arrival and the same dock controller
  then takes the berth, so no second command is needed at the arrival gate.
  The wish is session-only and ends on any cancellation, replot or clear.
  Merged in [PR #194](https://github.com/barryrwilson/Rimward/pull/194); see the PR for recorded scope and evidence.
- [#169](https://github.com/barryrwilson/Rimward/issues/169): raw pitch is
  explicitly mouse-style positive-down; real hull tests cover pitch, yaw and
  roll in both directions. The original no-turn symptom did not reproduce
  in standalone Chrome; the sign correction and regression coverage are
  supported outcomes, not proof of a repaired browser-pane-specific drop.
- [#170](https://github.com/barryrwilson/Rimward/issues/170): service refusals
  carry a token and reason, launch works from service panes when clearance is
  available, and observed offers match the current desk's board.
- [#171](https://github.com/barryrwilson/Rimward/issues/171): raw afterburner
  is a pulse without flee ownership, so an immediate dock handoff survives.
  Directed combat retreat keeps its existing burner authorization.
- [#178](https://github.com/barryrwilson/Rimward/issues/178): the desk's visible
  haul reward, offer observation and accepted agreement share one quote;
  later price drift cannot change accepted pay.
- [#206](https://github.com/barryrwilson/Rimward/issues/206): a duplicate legacy
  provisions haul posted beside the generated trade row — the Freehold and
  Veridian playtest found the two at the same pay and the same destination — and
  the legacy row carried none of the fields an agent filters offers by. The
  legacy posting is retired; the generated trade row is the one Provisions run
  on the board. An old save's accepted agreement still
  delivers for its locked quote.

These updates add no keys, ship tuning, or persistent schema fields. Existing
raw bearing controllers negate their outgoing pitch under the documented
sign contract. [API contract](AgentApiDesign.md)
and [focused evidence](AgentApiFixes20260914.md) retain test boundaries.

### Agent API origin discovery — 2026-09-15

- [#204](https://github.com/barryrwilson/Rimward/issues/204): the origin choice
  is readable before it is made. The 2026-09-15 trader playtest started a run,
  saw `session: { phase: 'origin' }`, and had to guess an id because the five
  rows the overlay paints existed only on screen; a wrong guess answered a bare
  `unknown`. Now `observe().session.origins` lists `{ id, title, digit }` for
  the live rows while the overlay is open, an `unknown` refusal names those ids,
  and the `chooseOrigin` argument spec says where to read them. The overlay,
  the Digit keys, the choices themselves and every effect are unchanged — this
  only lets a player without eyes read the same menu. Implementation is
  pending review; independent QA and a live browser pass are still outstanding.

### Playtest capture — 2026-08-27 (Claude Fable Agent API live play)

External agent play on the live `window.rimward` handle (`?agent=1`). Fear 5
Greenhand run: pirates killed the hull twice; death restored a dock autosave;
market and jobs desks were used; a station ram and a far-pad dock attempt
failed. An orchestrate pass landed the observe/act bugs marked DONE. Remaining
items stay INBOX for a later wave. Scratch nits: `out/orch-fable/`.

- [x] DONE (P0, AGENT API): Death was invisible to the agent. `session.phase`
  stayed `playing` while the game reloaded a dock autosave; cargo and clock
  were the only clues. Ring now harvests `playerDestroyed` and `recovered`
  (`source` `autosave`|`fresh`). Phase is `dead` while the overlay is open.
- [x] DONE (P0, AGENT API): The 16-slot event ring flooded with the same pirate
  line (“Heave to. Cargo or hull.”) and pushed out death and impact. Ring now
  collapses repeat `commLine` text+from, caps comm occupancy, and keeps
  death/hit/impact types.
- [x] DONE (P0, AGENT API): `input.fullStop` silently killed AP/AM. Observe now
  exposes `flags.fullStop`. `engageAutopilot` / `engageAutomine` clear the
  latch through `controls.js`.
- [x] DONE (P1, AGENT API): Job rows hid the contract (id/kind/state/reward
  only). Observe now copies commodity, count/units, dest, deadline, mining
  `need`, and `progress` when present.
- [x] DONE (P1, AGENT API): No market block in observe while the desk was open.
  Observe now lists commodity keys, names, posted table prices, hold, and
  legal when `service === 'market'`. Fill vs posted is a leftover below.
- [x] DONE (P1, AGENT API): `dock` returned `ok` / `queued` from ~2.8 k u.
  Out of zone now refuses with token `range` and does not pulse.
- [x] DONE (P1, AGENT API): Stale hail and docked target used `no-service`.
  Closed hail now returns `closed`. `selectTarget` while docked returns
  `docked`.
- [x] DONE (P1, AGENT API): Station ram dropped shields with no ring event.
  Agent ring now sanitizes `bodyHit` (`kind`, `speed`, `damage`).
- [x] DONE (P2, HUD/AGENT): Agent play badge covered PWR, the station range
  marker, and bottom market rows. Badge pin moved to top-right (`src/style.css`).
  Manifest/toast overlap remains INBOX.
- [x] DONE (P2, MARKET): Pane said “posted prices, no spread” while fills
  differed. BUY/SELL cells now share `tradeFillUnit` with `tryTrade`. Boot-test
  TRADE offset is 5. Issue #175's merged Option B adds a 5% counter spread:
  sell fills cap at 95% of buy, rounded down; lower sell offers stay lower.
  Merged in [PR #195](https://github.com/barryrwilson/Rimward/pull/195); see `docs/Issue175CounterSpreadEvidence.md`.
- [x] DONE (P1, AGENT API/NAV): Add a playable outer **pad approach** intent
  with a brake profile. Fable had to hand-roll a steering loop against
  `window.__ctx` with synthetic mouse and key events, then rammed the station.
  Autopilot still flies **system** dests to gates. `dock` is in-zone KeyJ
  (45 u; 90 u snap). v1 locked this as a non-goal (owner 2A). Owner **2B** was
  approved on 2026-08-27 for a **new** wave; it is not Agent API PR7/PR8.
  Focused design: `docs/AgentApiPadApproachDesign.md`. NAV-10 PR1 remains a
  human HUD SLOW cue only (`docs/Nav10DockApproachDesign.md`). Do not teleport
  or add a third helm; reuse the existing Autopilot channel.
  RW-001: additive `approachDock`; fixed `+X` stage/corridor; live braking;
  ordinary KeyJ-equivalent dock pulse; range/closing-speed/phase/progress
  observation; deterministic cancellation and fail-closed exits.
- [x] DONE (P1, AGENT API/AI): A Fear 5 starter drifter cannot flee under
  agent control and dies a lot. Fable’s run was a pirate gauntlet; two hull
  losses. AI-05 starter grace is live, but this agent still could not break
  off, afterburner-flee, or reach a pad without a hand-rolled loop. Give the
  outer loop a usable evade/flee path (and/or pace Fear for agent playtests)
  without a cheat warp.
  Wave 138 PR1 `docs/AgentApiEvadeDesign.md`. Named
  originally coupled `act({ name: 'afterburner' })` to a session flee helm.
  Issue #171 supersedes that raw-command coupling with a Space-equivalent
  pulse; directed retreat remains under `setCombatIntent`. No teleport;
  `evade` stays unknown.
- [x] DONE (P2, AGENT API): Observe market rows expose **posted** table
  prices (`priceOf` / `world.prices`). Desk fill still applies rank, faction,
  epic, and hermit modifiers. An agent can still buy/sell on the wrong unit
  if it trusts JSON posted instead of the pane fill. Add fill buy/sell on the
  market block, or document that `trade` uses fill and show both.
  Wave 140 PR1 `docs/AgentApiMarketFillDesign.md`. Observe
  `fillBuy` / `fillSell` from live `peekFillUnit`. Keep `posted`.
  No desk rewrite. TRADE offset 5 stays.
- [x] DONE (P2, HUD/AGENT): After the badge move, `?agent=1` still covers
  Manifest (UU / FEAR / CARGO) and some toasts at top-right (`z-index` 40 over
  HUD 10). Offset the badge below Manifest, or narrow it. Do not cover PWR or
  the range marker again. Do not lower badge `z-index` below the station scrim
  (20). Cite `out/orch-fable/t2/ui-audit.md`.
  Wave 140 PR1 `docs/AgentBadgeLayoutDesign.md`. CSS-only
  `top: 140px`, max-width 148 px, z-index 40, body child.
- [x] DONE (P3, MARKET/UI): Six-column market TRADE buttons can overflow at
  the 560 px panel minimum. Wrap `.market-actions` or raise the TRADE min
  track. Keep Q/W/A/S. Cite `out/orch-fable/t3/ui-audit.md`.
  Wave 140 PR1 `docs/Mkt01DeskLayoutDesign.md`.
  One layout law: wrap `.market-actions`. Do not raise the TRADE min
  track.
- [x] DONE (P3, MARKET/UI): Subtitle `MARKET — buy and sell fill units` is
  honest but uses helper jargon. Prefer player words such as buy price and
  sell price. Cite `out/orch-fable/t3/ui-audit.md`.
  Wave 140 same pack `docs/Mkt01DeskLayoutDesign.md`. Subtitle
  `MARKET — buy price and sell price`.
- [x] DONE (P3, HUD/AGENT): Colorblind and high-contrast body classes do not
  retint the Agent play badge tokens. Mirror HUD token overrides on
  `.rw-agent-badge` without moving it under `#hud`. Cite
  `out/orch-fable/t2/ui-audit.md`.
  Wave 140 same pack `docs/AgentBadgeLayoutDesign.md`. Okabe-Ito +
  contrast mirrors on `.rw-agent-badge`.

Play-technique lessons for the next agent run (not product bugs):

- Do not assume `dock` closes from cruise range until 2B exists. Place the
  hull in 45 u, or fly a human/inner-loop approach.
- Double-tap F latches `fullStop` and cancels AP/AM until throttle-up or
  `engageAutopilot` / `engageAutomine` / an accepted `setCombatIntent`
  ([issue #114](https://github.com/barryrwilson/Rimward/issues/114)); while a
  live combat lease is still held by the latch, `control.combat.movementBlocked`
  reads `full-stop`.
- The raw `afterburner` pulse answers `helm` under any combat lease. To break
  contact with a faster hull, pass `burner: true` on a `retreat` / `break-off`
  intent ([issue #120](https://github.com/barryrwilson/Rimward/issues/120));
  `control.combat.burner.blocked` names why no burn is held.
- In the desktop app a hidden Browser pane stops the render loop: `t` freezes
  and `flags.paused` stays false. Since
  [issue #121](https://github.com/barryrwilson/Rimward/issues/121) read
  `observe().frameAgeMs` / `flags.suspended` to tell a stall from a crash; a
  combat lease whose wall deadline passed during the stall ends with reason
  `suspended`. Batch a `computer.screenshot` before each long poll so frames
  keep running.
- The raw `setControl` throttle is a **persistent ship setpoint**, not a lease
  value. Letting the lease expire, or calling `clearControl`, stops steering
  and fire but leaves the ship under thrust. To stop, request
  `setControl { throttle: 0 }`, confirm `observe().ship.throttle === 0` **and**
  `observe().flags.fullStop === true` across real frames, and only then clear —
  zero throttle alone can be a lease that never applied. `fullStop` means no
  thrust is commanded, not that the ship has stopped; watch `ship.speed` for
  that. A combat lease is the exception: its release is already a full stop.
  Tracked as
  [issue #103](https://github.com/barryrwilson/Rimward/issues/103): implemented,
  verified and independently QA-approved at `f7593a08`; publication awaits
  owner authorization. See
  [Issue103ThrottleEvidence.md](Issue103ThrottleEvidence.md).
- Read `session.phase` and the ring for `playerDestroyed` / `recovered`
  after combat. Clock running backwards is a recover clue, not a sim bug.
- Job `kind` is not the cargo key. Read `commodity`, `need`/`units`, and
  `destSystem` before `trade`.
- Pirate `commLine` repeats are collapsed; look for `playerHit` / `bodyHit`
  / `shieldDown` rather than a full hail log.

---

## Priority and product direction

### Current first priority

**Combat HUD and targeting (HUD-01 / TGT-01 / TGT-02 / TGT-03 arc) landed
2026-08-17.** **FLT turn law and combat envelope landed 2026-08-17.**
**PHY-01 / PHY-02 / PHY-03 first pass landed 2026-08-17 (Wave 53).**
**FX-01 / FX-02 / FX-03 first pass landed 2026-08-17 (Wave 54).**
**AI-01 / AI-02 / AI-03 / AI-04 first pass landed 2026-08-17 (Wave 56).**
**Wave 57 leftovers landed 2026-08-18:** ship-vs-ship bolts, dest-bank
ticks, miners. **Wave 58 PHY leftovers landed 2026-08-18:** gate
torus collision, station hold routes, live station/gate avoid.
**Wave 59 FX leftovers landed 2026-08-18:** visible fire recoil,
pooled hull scorches, pad-home route heal. **Wave 60 POD first
pass landed 2026-08-18:** scoop survivors, spawn on surrender/
destroy, matching-faction rescue, save provenance. Market sale
did not ship in Wave 60. **Wave 61 HUD-02 design
brief landed 2026-08-18:** `docs/Hud02IdentitiesDesign.md`.
**Wave 62 HUD-02 skins landed 2026-08-18:** hook + mech + bio.
Family audio landed Wave 65. **Wave 63 SHP design brief landed
2026-08-18:** `docs/ShpDesign.md`. **Wave 64 SHP first slice
landed 2026-08-18:** hangar persist, remount, Digit 0 shipyard
desk, buy-adds-row, outfitter mirrors. Mech HUD now follows a
mounted `hullKind: 'built'` hull. **Wave 65 leftovers landed
2026-08-19:** HUD-02 family audio; plated cutter+ace catalogs
(frigate still omitted); POD-02 trafficking brief
(`docs/Pod02TraffickingDesign.md`). **Wave 66 POD-02 impl
landed 2026-08-19:** Gilded People Digit 7, Confirm transfer,
160/240 UU, warn toast. Missiles and turrets did not ship.
Frigate buy did not ship. **Wave 67 leftovers + briefs
landed 2026-08-19:** plated frigate buy (80000 UU, Trusted 25);
SHP-03 weapons brief (`docs/Shp03WeaponsDesign.md`); AST
orbits brief (`docs/AstOrbitsDesign.md`). **Wave 68 SHP-03
first impl landed 2026-08-19:** dart rack, auto turret,
Outfitting 8/9 Confirm papers, group 4, HUD WPN ammo.
**Wave 69 AST first impl landed 2026-08-19:** closed-form belts,
work sector, sparse `fieldOre`, group-3 mine cue. Beautiful /
Unknowables still omit frigate. **Wave 70 leftovers + briefs
landed 2026-08-20:** MATCH on a locked rock (rest-frame hold);
BIO brief (`docs/BioLivingShipsDesign.md`); MSN brief
(`docs/MsnMissionsDesign.md`). Beautiful / Unknowables still
omit frigate. **Wave 71 MATCH lamp leftover + MSN first impl
landed 2026-08-20:** HUD MATCH lights on a rock lock; mining
Jobs cards (two slots, accept, deliver, 600 s expire,
one-in-one-out). BIO first impl later. Beautiful /
Unknowables still omit frigate. **Wave 72 BIO first impl
landed 2026-08-20:** hangar `grafted` allowlist; Gilded
two-step graft; Beautiful standing `min(current, -10)` while
any grafted row exists; no debit until an owner UU. Gift,
pirate seed, living frigate, BIO-03 fleet art, and BIO-04
psionics stay later. **Wave 73 design briefs landed
2026-08-20:** TGT-05 reticle-lock (`docs/Tgt05ReticleLockDesign.md`);
REP standing (`docs/RepStandingDesign.md`); EXP data trade
(`docs/ExpDataTradeDesign.md`). No `src/` that wave.
**Wave 74 first impl landed 2026-08-20:** KeyV reticle-lock
(ships + rocks, direct-hit); Digit 9 Standing explain;
data cargo persist + Assembly Archive desk (no UU).
**Wave 75 design briefs landed 2026-08-20:** MSN-02
renewable trade (`docs/Msn02TradeDesign.md`); BIO-03
Beautiful NPC fleet (`docs/Bio03FleetDesign.md`); NPC
missiles + incoming warning (`docs/NpcMissilesDesign.md`).
No `src/` that wave. NPC missiles stay off until owner
Q1/Q2. No aim-glass gauge.
**Wave 76 first impl landed 2026-08-20:** MSN-02
renewable trade (two slots, dest `otherSystemId`, origin
quote, 600 s expire, cap 420); BIO-03 per-instance GPU
swim from NPC speed. Player CPU swim stays unique. NPC
missiles still off until owner Q1/Q2. No aim-glass gauge.
**Wave 77 design briefs landed 2026-08-20:** MSN-02 hunt
(`docs/Msn02HuntDesign.md`); passenger
(`docs/Msn02PassengerDesign.md`); explore
(`docs/Msn02ExploreDesign.md`). No `src/` that wave.
NPC missiles still off until owner Q1/Q2. No aim-glass
gauge. Espionage and faction-war still wait on REP-04.
**Wave 78 first impl landed 2026-08-21:** MSN-02 hunt,
passenger, and explore (two slots each, one-in-one-out,
600 s fail-closed). Cap `4+10*N+16`. Unique four stay.
NPC missiles still off until owner Q1/Q2. No aim-glass
gauge. Espionage and faction-war still wait on REP-04.
**Wave 79 design briefs landed 2026-08-21:** REP-04 kill
attribution (`docs/Rep04AttributionDesign.md`); MSN-02
espionage (`docs/Msn02EspionageDesign.md`); faction-war
(`docs/Msn02FactionWarDesign.md`). No `src/` that wave.
Kill delta, spy expose, and war target-rep stay
fail-closed until owner numbers. NPC missiles still off
until owner Q1/Q2. No aim-glass gauge.
**Wave 80 first impl landed 2026-08-21:** REP-04 kill
attribution helper (`docs/Rep04AttributionDesign.md`).
Victim-faction only; `KILL_STANDING_DELTA` still null
(no bag write). Digit 9 does not claim kills move
standing. MSN-02 renewable espionage first impl
(`docs/Msn02EspionageDesign.md`): two slots, rival dest,
secret success employer +2 / target 0. MSN-02 renewable
faction-war first impl (`docs/Msn02FactionWarDesign.md`):
two slots, rival-gate dest, dest-faction patrol quarry,
space-side witness, employer +2 / target 0. NPC missiles
still off until owner Q1/Q2. No aim-glass gauge.
**Wave 81 design briefs landed 2026-08-21:** TGT-05
remaining lock categories
(`docs/Tgt05LockCatsDesign.md`); MSN-03 authored
chains (`docs/Msn03ChainsDesign.md`); BIO-03
per-class look and bake
(`docs/Bio03ClassLookDesign.md`). No `src/` that wave.
Cone pixel cap, unique-equipment SKUs, and NPC missiles
Q1/Q2 stay owner-open. No aim-glass gauge.
**Wave 82 owner calls + first impl landed 2026-08-21:**
`docs/OwnerDecisionsWave82.md`. Cone **12 px**. Kill
delta **−5**. Graft **4000 UU**. EXP drop **0.20**, own
**400**, rival **900**, launder **250**. TGT-05 station /
gate / pod / landmark KeyV locks. NPC missiles Q1/Q2
closed (pirate+ace, toast+song) but darts not shipped.
MSN-03 SKUs named; chains not shipped. Spy expose −2 and
war target −2 named; writes not shipped. Restitution
**1200** named; desk not shipped. No aim-glass gauge.
**Wave 83 impl landed 2026-08-21:** NPC missiles vs player
(pirate+ace, toast `Incoming dart.` + song, pool 4). Spy
expose dest −2 on accepted lapse. War success dest −2.
Restitution desk 1200 UU on Digit 9. MSN-03 chains with
owner SKUs. Police leave still deferred. No aim-glass gauge.
**Wave 84 design briefs landed 2026-08-21:** NAV-01 plot
(`docs/Nav01RouteDesign.md`); NAV-02 guidance
(`docs/Nav02GuidanceDesign.md`); NAV-03 autopilot
(`docs/Nav03AutopilotDesign.md`). No `src/` that wave.
One persist key `nav`. Next hop `path[1]`. Restore does
not resume flying Autopilot. No aim-glass gauge.
**Wave 85 first impl landed 2026-08-21:** NAV-01 plot
persist + chart click; NAV-02 next-gate readout / cue /
ring; NAV-03 Autopilot (MATCH refuse, cancel keeps dest,
restore never resumes flying). Police leave still
deferred. No aim-glass gauge.
**Wave 86 design briefs landed 2026-08-21:** BIO-01
remaining obtain (`docs/Bio01ObtainDesign.md`); BIO-02
training (`docs/Bio02EvolutionDesign.md`); BIO-04
psionics (`docs/Bio04PsionicsDesign.md`). No `src/`
that wave. Gift id `hull_seed_gift`, Sworn ≥ 50, living
`light`, cap 8 fail-closed. Train living `light`/`cutter`
→ `heavy` at Beautiful Hangar papers. Digit 5 `psionic`,
living + grafted only, Unknowables miss. Police leave
still deferred. No aim-glass gauge.
**Wave 92 first impl landed 2026-08-22:** BIO-01 gift
`hull_seed_gift` + pirate rate 0.05; BIO-02 Hangar train
to `heavy` (`yardPrice('heavy')`); BIO-04 Digit 5
Psionic bolt. Unknowables dock brief
(`docs/UnknowablesDockDesign.md`): hush presence, no
station. Police leave still deferred. No aim-glass
gauge.

**Wave 93 owner calls landed 2026-08-23:**
`docs/OwnerDecisionsWave93.md`. Markdown only. Police
leave named (hostile band `< 0` and `> −10`; impl later).
Power ledger / aim-glass **out**. Living frigate buy
**omit**. Seed commodity **omit**. Owned living `heavy`
→ `frigate` train named (`yardPrice('frigate')`).
Unknowables presence unblocked (`th_veil`). Dock **Wait**.
BIO-03 bake serial open (GLB + GPU). No aim-glass gauge.

**Wave 94 first impl landed 2026-08-23:**
`docs/OwnerDecisionsWave94.md`. Living yards sell six
classes. Hangar trains to any other living class.
Beautiful Market seed **40000 UU**. POWER pool 100 with
side-column PWR. Unknowables dock `veil` / The Quiet
(Archive 400/900). Aim-glass gauges stay off. Police
leave still later. BIO-03 bake still later.

**Wave 95 first impl + NAV-04 brief landed 2026-08-23:**
police leave (`Leave this space.` once per visit in the
hostile band `< 0` and `> −10`, 300 u law zone). BIO-03
look/bake: six Beautiful NPC GLBs rebaked (keep GLB +
GPU). NAV-04 hover brief (`docs/Nav04HoverDesign.md`);
impl later. Aim-glass gauges stay off.

**Wave 96 first impl + BIO-05 brief landed 2026-08-23:**
NAV-04 hover (`docs/Nav04HoverDesign.md`): reserved strip
under the KeyM SVG; Digit 9 standing; click still plots.
Boot harness treats authored `veil` (101 systems). BIO-05
remaining brief (`docs/Bio05AbominationsDesign.md`):
player graft loop frozen DONE; NPC/visual later. Aim-glass
gauges stay off.

**Wave 97 design briefs + BIO-05 owner close landed
2026-08-23:** TGT-03 remaining awareness
(`docs/Tgt03AwarenessDesign.md`): lock off-screen reuses
`.rw-edge-arrow`; later `Incoming fire.` toast. NPC
turrets brief (`docs/NpcTurretsDesign.md`): later serial,
default-off who. BIO-05 remaining closed
(`docs/OwnerDecisionsWave97.md`): NPC grafts off, plated
overlay omit, badge omit, ungraft forbidden. Aim-glass
gauges stay off.

**Wave 98 first impl + owner + radar brief landed
2026-08-23:** TGT-03 `Incoming fire.` toast + lock
park/aria (`docs/Tgt03AwarenessDesign.md`). NPC
turret Q1/Q2 closed (`docs/OwnerDecisionsWave98.md`):
heavy/ace/frigate + already-hostile, vsPlayer only;
impl later. Radar brief (`docs/Tgt03RadarDesign.md`):
reuse `.rw-contacts`; no hub PPI. Aim-glass gauges
stay off.

**Wave 99 first impl + subsystem brief landed
2026-08-23:** NPC turret vsPlayer
(`docs/NpcTurretsDesign.md`): heavy/ace/frigate +
already-hostile; missing target drops; NPC cap 4;
`Incoming fire.` reuse. Radar jump-park
(`docs/Tgt03RadarDesign.md`): hide `.rw-contacts`
while jumping. Subsystem targeting brief
(`docs/Tgt03SubsystemDesign.md`); impl later.
Aim-glass gauges stay off.

**Wave 100 owner deputize + engine-select landed
2026-08-23:** `docs/OwnerDecisionsWave100.md`.
Standing rule: pick, note, keep going. KeyK engine
on a ship lock after shields; ENGINE bar on the tgt
rail; no SKU; no extra Digit; no hub gauge.

**Wave 101 leftover + briefs landed 2026-08-23:**
NPC turret vs already-hostile NPC
(`docs/OwnerDecisionsWave101.md`). TGT-03 remaining
CLOS brief (`docs/Tgt03ClosureDesign.md`); impl
later. BIO-02 remaining career brief
(`docs/Bio02CareerDesign.md`); no new class keys.
Aim-glass gauges stay off.

**Wave 102 first impl + HUD-03 brief landed
2026-08-23:** TGT-03 CLOS (`+N`/`-N`/`0 u/s` next
to DIST). BIO-02 Hangar Offer career words.
HUD-03 remaining brief (`docs/Hud03AlertsDesign.md`).
Kit mutate omit. Aim-glass gauges stay off.

**Wave 103 leftover + briefs landed 2026-08-23:**
HUD-03 KeyO `hudAlerts` default off
(`docs/Hud03AlertsDesign.md`). Mute fail-closed.
Family ticks reuse. Incoming copy stays.
REP-05 remaining brief
(`docs/Rep05ConsequencesDesign.md`): covering +
inbound jump refuse; police leave stays live.
MSN-03 unique DONE brief
(`docs/Msn03UniqueDoneDesign.md`): hide on Digit 2;
persist keep. Kit mutate omit. Aim-glass gauges
stay off.

**Wave 104 leftover + brief landed 2026-08-24:**
REP-05 covering + inbound jump
(`docs/Rep05ConsequencesDesign.md`): Known+ patrol
cover; Marked dest refuse `No passage.`; dock open.
MSN-03 unique DONE hide on Digit 2; persist keep.
BIO-06 remaining brief (`docs/Bio06CadenceDesign.md`).
Digit 9 covering copy later. Kit mutate omit.
Aim-glass gauges stay off.

**Wave 105 BIO-07 freeze + light/heavy slices
landed 2026-08-24:** NPC Beautiful must read as
sea creatures, not creature+machine fusions
(`docs/Bio07BodiesDesign.md`). Light and heavy
NPC GLBs rebaked. Player CPU hull stays the bar.
Ace / cutter / frigate / freighter later. Kit
mutate omit. Aim-glass gauges stay off.

**Wave 106 BIO-07 remaining four classes landed
2026-08-24:** Ace squid, cutter shark, frigate
octopus travel pose, freighter gardenback. Shared
foundation rewrite. Six GLBs rebaked. Player CPU
hull stays the bar. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 107 leftover + brief landed 2026-08-24:**
BIO-06 cadence (`docs/Bio06CadenceDesign.md`):
per-class Hz/sweep; light 0.5→2.3 honor; NPC
class-cruise + `uSwimSweep`. REP-05 Digit 9 copy
of leave / covering / jump refuse. BIO-08 gait
brief (`docs/Bio08LocomotionDesign.md`); impl
later. Kit mutate omit. Aim-glass gauges stay off.

**Wave 108 leftover + briefs landed 2026-08-24:**
BIO-08 gait first impl (`docs/Bio08LocomotionDesign.md`):
per-class axis mix; light CPU honor; one GPU
shader. MSN-03 remaining unique SKU brief
(`docs/Msn03UniqueSkuDesign.md`): Veridian `auto`,
Hollow `dart`. PHY-04 remaining NPC avoid brief
(`docs/Phy04AvoidDesign.md`); impl later. Kit
mutate omit. Aim-glass gauges stay off.

**Wave 109 leftover + brief landed 2026-08-24:**
MSN-03 unique SKU first impl
(`docs/Msn03UniqueSkuDesign.md`): Veridian `auto`,
Hollow empty `dart`, light +2 UU. PHY-04
two-sample avoid (`docs/Phy04AvoidDesign.md`):
20 u mid probe + frame hold; no navmesh.
PHY-05 remaining pad-home brief
(`docs/Phy05PadHomeDesign.md`); impl later.
Kit mutate omit. Aim-glass gauges stay off.

**Wave 110 leftover + briefs landed 2026-08-24:**
PHY-05 pad-home first impl
(`docs/Phy05PadHomeDesign.md`): patrol
heavy hold outside D5; persist heal on
existing `record.route`. REP-03 remaining
remedial brief (`docs/Rep03RemedialDesign.md`):
Digit 9 copy of live +2 climb after
restitution-to-0; impl later. FX-01
remaining punch brief
(`docs/Fx01RemainingDesign.md`): hull-local
shield ripple; recoil/marks consume;
impl later. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 111 leftover + brief landed 2026-08-24:**
REP-03 Digit 9 climb copy first impl
(`docs/Rep03RemedialDesign.md`): live +2
families after restitution-to-0. FX-01
hull-local shield ripple first impl
(`docs/Fx01RemainingDesign.md`): ring
parents to host; FP world-space; recoil
/ marks consume. HUD-02 remaining
class-silhouette brief
(`docs/Hud02RemainingSilhouettesDesign.md`);
impl later. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 112 owner deputize landed 2026-08-24:**
`docs/OwnerDecisionsWave112.md`. Live knobs
consume. HUD-02 class silhouettes later.

**Wave 113 leftover + briefs landed 2026-08-24:**
HUD-02 living class tokens first impl
(`docs/Hud02RemainingSilhouettesDesign.md`):
`data-class-key` on bio facing chrome.
HUD-02 remaining plated silhouette brief
(`docs/Hud02RemainingMechSilhouettesDesign.md`);
impl later. FX remaining scrape punch brief
(`docs/Fx01RemainingScrapeDesign.md`);
impl later. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 114 leftover + briefs landed 2026-08-24:**
HUD-02 plated class tokens first impl
(`docs/Hud02RemainingMechSilhouettesDesign.md`):
`data-class-key` on mech facing chrome.
FX scrape punch first impl
(`docs/Fx01RemainingScrapeDesign.md`):
`spawnHitFx` on damaging ram. FX muzzle
leftover CONSUME
(`docs/Fx01RemainingMuzzleDesign.md`).
Kit mutate omit. Aim-glass gauges stay
off.

**Wave 115 leftover census landed 2026-08-24:**
HUD-02 remaining TARGET class tokens
brief (`docs/Hud02RemainingTargetSilhouettesDesign.md`);
impl later. HUD-03 visual leftover
CONSUME (`docs/Hud03RemainingVisualDesign.md`).
SHP remaining catalog leftover CONSUME
(`docs/ShpRemainingCatalogDesign.md`).
No `src/`. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 116 leftover + inbox briefs landed
2026-08-24:** HUD-02 TARGET class tokens
first impl (`docs/Hud02RemainingTargetSilhouettesDesign.md`):
lock class on `.rw-combat-target`;
player CSS scoped to `.rw-combat-self`.
NAV-05 AP handoff brief
(`docs/Nav05HandoffDesign.md`); impl later.
CTL-01 dock/jump KeyJ brief
(`docs/Ctl01DockBindDesign.md`); impl later.
Kit mutate omit. Aim-glass gauges stay
off.

**Wave 117 leftover + inbox census landed
2026-08-24:** NAV-05 AP handoff first impl
(`docs/Nav05HandoffDesign.md`): ring hop
keeps flying; split cancel English; live
`systemLoaded` pin; chart-open
`showApLive`. CTL-01 KeyJ first impl
(`docs/Ctl01DockBindDesign.md`): dock/jump
J; D strafe only. Overlay leftover brief
(`docs/Ctl02OverlayDesign.md`); impl later.
Toast flood, chart-label a11y, and
close-chart-on-AP stay inbox. Kit mutate
omit. Aim-glass gauges stay off.

**Wave 118 leftover + inbox census landed
2026-08-25:** CTL-02 overlay-priority
first impl (`docs/Ctl02OverlayDesign.md`):
mutex hail/chart/berth; defer hail;
salvage calm; Digit skip under pause.
Toast leftover brief
(`docs/Hud04ToastFloodDesign.md`); impl
later. Chart-close leftover brief
(`docs/Nav06ChartCloseDesign.md`); impl
later. Chart-label a11y stays inbox.
Kit mutate omit. Aim-glass gauges stay
off.

**Wave 119 boot-fail closeout landed
2026-08-25:** WAVE26 unique ferry/haul
keep; NPC UPDATE ERR fail-closed;
WAVE83 dart toast capture. `npm run
test:boot` PASS. Toast PR1 and
chart-close PR1 stayed OPEN.

**Wave 120 leftover + inbox census landed
2026-08-25:** HUD-04 toast-flood first
impl (`docs/Hud04ToastFloodDesign.md`):
8 s linger; AUTOSAVE HELD vs SAVE
BLOCKED. NAV-06 chart-close-on-AP first
impl (`docs/Nav06ChartCloseDesign.md`):
Autopilot button success closes the
chart. Chart-label leftover brief
(`docs/Nav07ChartLabelDesign.md`); impl
later. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 121 leftover + leftover census
landed 2026-08-25:** NAV-07 chart-label
first impl (`docs/Nav07ChartLabelDesign.md`):
labels share plot path; dest
`<select id="rw-galaxy-dest">`; existing
KeyM close skips `isTypingFocus()`.
EXP Unknowables dock leftover CONSUME
(`docs/Exp04RemainingDockDesign.md`):
live `veil` / The Quiet / Archive
400/900. HUD remaining feedback leftover
CONSUME (`docs/Hud05RemainingFeedbackDesign.md`).
Named serial none on both CONSUME packs.
Kit mutate omit. Aim-glass gauges stay
off.

**Wave 122 leftover census landed
2026-08-25:** remaining NAV leftover
CONSUME (`docs/Nav08RemainingNavDesign.md`).
Remaining TGT leftover CONSUME
(`docs/Tgt06RemainingTgtDesign.md`).
Remaining REP leftover CONSUME
(`docs/Rep06RemainingRepDesign.md`).
Named serial none on all three packs.
No `src/`. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 123 leftover census landed
2026-08-25:** remaining PHY leftover
CONSUME (`docs/Phy06RemainingPhyDesign.md`).
Remaining AST leftover CONSUME
(`docs/Ast03RemainingAstDesign.md`).
Remaining FX leftover CONSUME
(`docs/Fx02RemainingFxDesign.md`).
Named serial none on all three packs.
No `src/`. Kit mutate omit. Aim-glass
gauges stay off.

**Wave 124 playtest inbox briefs landed
2026-08-25:** CTL-03 Berth freeze
(`docs/Ctl03BerthFreezeDesign.md`):
leftover REAL; later PR1 session hold
not KeyP; LOAD stays; interrupt desk
keeps SAVE/LOAD. AI-05 starter grace
(`docs/Ai05StarterGraceDesign.md`):
leftover REAL; later PR1 extra 180 s
Greenhand/Beautiful; death calm 90 s;
Dresk not cancelled. CTL-04 menu digits
(`docs/Ctl04MenuInputDesign.md`):
leftover REAL; later PR1 skip Digit1–5
→ WPN while docked. No `src/`. Kit
mutate omit. Aim-glass gauges stay off.

**Wave 125 first impl landed 2026-08-25:**
CTL-03 berth hold, AI-05 starter grace,
CTL-04 menu digits. PR2 stills optional.

**Wave 126 playtest inbox briefs landed
2026-08-26:** Agent API, Hail01 demand,
HUD-06 home marker. Markdown only. No
`src/`. Named serial PR1 on each.

**Wave 127 first impl landed 2026-08-26:**
Agent API PR1 observe handle
(`docs/AgentApiDesign.md`):
`window.rimward` observe + ping/disable.
Hail01 PR1 demand lifecycle
(`docs/Hail01DemandLifecycleDesign.md`):
named 20 s card; dock/jump/expire/void.
HUD-06 PR1 home marker
(`docs/Hud06HomeMarkerDesign.md`):
POS HOME + pip + chevron 108.
Kit mutate omit. Aim-glass gauges stay
off.

**Wave 128 playtest inbox briefs landed
2026-08-26:** Hail02 miss-feedback,
HUD-07 deconfliction, NAV-09 chart
readability. Markdown only. No `src/`.
Named serial PR1 on each. Optional
PR2s not stolen.

**Wave 136 first impl landed 2026-08-26:**
NAV-10 PR1 HUD SLOW cue
(`docs/Nav10DockApproachDesign.md`).
TGT-07 PR1 KeyT hostiles-first
(`docs/Tgt07CombatCycleDesign.md`).
MSN-04 PR1 mining identity
(`docs/Msn04JobDedupDesign.md`).
Kit mutate omit. Aim-glass gauges stay
off. Optional PR2s not stolen.

**OPT-002 playtest 2026-08-28:** NAV-10 SLOW lamp
shows near 127 u at 120 u/s. Full-stop at the lamp
can stop short. Cruise with no J still rams the
station (~42 screen). In-zone SLOW verb often
misses at cruise. PR2 pad speed envelope landed.

**Wave 137 playtest inbox briefs landed
2026-08-27:** NAV-11 dest keep leftover
CONSUME (`docs/Nav11RoutePersistDesign.md`).
MSN-05 ore guidance leftover REAL PR1
(`docs/Msn05OreGuidanceDesign.md`).
Agent evade leftover REAL PR1
(`docs/AgentApiEvadeDesign.md`).
Markdown only. No `src/`. Pad 2B not
stolen. Optional PR2s not stolen.

**Wave 139 playtest inbox briefs landed
2026-08-27:** Agent market fill leftover
REAL PR1 (`docs/AgentApiMarketFillDesign.md`).
Agent badge layout leftover REAL PR1
(`docs/AgentBadgeLayoutDesign.md`).
Market desk layout leftover REAL PR1
(`docs/Mkt01DeskLayoutDesign.md`).
Markdown only. No `src/`. Pad 2B not
stolen. Optional PR2s not stolen.

**Wave 140 first impl landed 2026-08-27:**
Agent market fill PR1
(`docs/AgentApiMarketFillDesign.md`).
Agent badge layout PR1
(`docs/AgentBadgeLayoutDesign.md`).
Market desk layout PR1
(`docs/Mkt01DeskLayoutDesign.md`).
Kit mutate omit. Aim-glass gauges stay
off. Optional PR2s not stolen. Pad 2B
not stolen.

**Wave 141 playtest inbox briefs landed
2026-08-27:** Onb01 flight lesson leftover
REAL PR1 (`docs/Onb01FlightLessonDesign.md`).
Org01 origin preview leftover REAL PR1
(`docs/Org01OriginPreviewDesign.md`).
Ctl05 pause menu leftover REAL PR1
(`docs/Ctl05PauseMenuDesign.md`).
Markdown only. No `src/`. Pad 2B not
stolen. Optional PR2s not stolen.
Settings expansion not stolen.

**Wave 142 first impl landed 2026-08-27:**
Onb01 flight lesson PR1
(`docs/Onb01FlightLessonDesign.md`).
Org01 origin preview PR1
(`docs/Org01OriginPreviewDesign.md`).
Ctl05 pause menu PR1
(`docs/Ctl05PauseMenuDesign.md`).
Kit mutate omit. Aim-glass gauges stay
off. Optional PR2s not stolen. Pad 2B
not stolen. Settings expansion not stolen.

### Experience references

Use these as experiential references rather than cloning their interfaces:

- *FreeSpace* (original): combat feel and HUD clarity; `out/hud-research/fs1-asteroids.jpg` is the strongest layout reference. Training stills `out/hud-research/fs1-energy.jpg`, `out/hud-research/fs1-shields.png`, and `out/hud-research/fs1-training-reticle.jpg` are evidence only (see the HUD research stills addendum).
- *Galaxy on Fire*: combat feel, clarity, and atmosphere.
- *Elite / Frontier*: atmosphere and the feeling of inhabiting a space career.
- *Star Commander*: combat feel, clarity, and atmosphere.

### Careers the game should support

The player should have viable choices rather than being forced into one loop:

- mining;
- trading;
- mercenary work;
- faction-targeted piracy;
- espionage;
- exploration;
- and future careers that fit the sandbox.

Progression should come primarily through money used to buy ships and equipment.
Exceptional equipment can instead be earned through authored, faction-specific
mission chains.

---

## Initiative HUD — Action-centered combat HUD

**Status:** HUD-01 DONE (implemented + play-verified 2026-08-17). HUD-02
skins DONE (Wave 62, 2026-08-18; brief Wave 61). Family audio DONE
(Wave 65 PR4). HUD-03 visual leftover CONSUME (Wave 115;
`docs/Hud03RemainingVisualDesign.md`). Optional audio
alerts DONE (Wave 103; brief Wave 102). Wave 113 living
class-token first impl
(`docs/Hud02RemainingSilhouettesDesign.md`).
Wave 114 plated class-token first impl
(`docs/Hud02RemainingMechSilhouettesDesign.md`).
Wave 115 remaining TARGET class-token brief
(`docs/Hud02RemainingTargetSilhouettesDesign.md`).
Wave 116 TARGET class-token first impl.
Wave 121 HUD remaining feedback leftover
CONSUME (`docs/Hud05RemainingFeedbackDesign.md`).  
**Player problem:** The current HUD pulls the player's eyes to screen corners,
away from the target and projectile path. Essential combat state is difficult
to read quickly.  
**Primary reference:** Original *FreeSpace* HUD.  
**Likely areas:** `src/systems/hud.js`, `src/ui/hud.css`, combat/target state,
settings and accessibility surfaces.

### HUD-01 — Mirrored central combat status

**Status:** DONE (HUD utility waves A–C / E, 2026-08-17). Thin rails, empty
80 px hub, combat-collapse Controls, toasts/banner off the aim column, Bio/POS
`.rw-fade`, Hail lower-left, hints top-left, FORE/AFT, three cameras one overlay.

Keep the action visible while placing essential status near the center:

- player's status grouped on the left of center;
- selected target's status mirrored on the right;
- target name;
- graphical shield and hull bars and/or ship silhouettes, not a primarily
  numeric presentation;
- player shield, hull, and speed;
- target shield, hull, and speed;
- current weapon;
- target distance as a standard core readout.

The core readouts are standard equipment on every ship. They must not depend on
a targeting-computer upgrade.

**Acceptance direction**

- During a duel, the player can monitor both ships and the selected weapon
  without looking into a screen corner.
- The HUD does not obscure the ship, target, lead point, or projectile path.
- Shield and hull states remain distinguishable without relying on color alone.
- Target identity and lost/destroyed-target transitions are unambiguous.

### HUD-02 — Conventional and living HUD identities

**Status:** DONE for hook + mech + first-wave bio (Wave 62) and
family audio (Wave 65 PR4). Brief: `docs/Hud02IdentitiesDesign.md`.
Mech follows a mounted `hullKind: 'built'` hull after Wave 64 SHP.
Wave 113 living class tokens first impl
(`docs/Hud02RemainingSilhouettesDesign.md`):
allowlisted `data-class-key` on bio facing
chrome. Wave 114 plated class tokens
first impl
(`docs/Hud02RemainingMechSilhouettesDesign.md`):
allowlisted `data-class-key` under mech
only; light keeps generic plate.
Wave 115 remaining TARGET class tokens
brief (`docs/Hud02RemainingTargetSilhouettesDesign.md`):
player-only `classKeyToken` still restyles
both rails. Wave 116 PR1 scopes player CSS
to `.rw-combat-self` and writes lock class
on `.rw-combat-target`.

- Conventional ships use one consistent mechanical HUD family.
- Living ships use an organic HUD family with animated tendrils, pulsing
  biological signs, organic ship silhouettes, responsive color, and creature-
  like audio cues.
- Both variants communicate the same essential information and neither receives
  a competitive readability disadvantage.
- Owner 2026-08-18: ship skins before SHP (mech is debug-only until `hullKind: 'built'`); Unknowables purchased hulls are living (`hullKind: 'living'`); no HUD-03 free skin override.

### HUD-03 — Accessibility and customization

**Status:** Existing settings remain (scale, contrast, color-blind, reduced
motion in `settings.js` / `body.rw-*`). Wave 102 remaining
brief (`docs/Hud03AlertsDesign.md`). Wave 103 first impl:
KeyO `hudAlerts` default off; reuse family ticks; mute
fail-closed; Incoming copy stays. Wave 115 visual leftover
CONSUME (`docs/Hud03RemainingVisualDesign.md`): named
serial none.

Both HUD families should support:

- scalable HUD elements;
- high-contrast presentation;
- color-blind-safe state cues;
- reduced motion;
- optional audio alerts.

**Regression risks to call out:** obscuring the center view; reduced readability
on bright backgrounds; living HUD animation becoming distracting; breaking
existing reduced-motion behavior; moving information without removing obsolete
duplicates.

---

## Initiative TGT — Targeting, aiming, and awareness

**Status:** TGT-01 and TGT-02 DONE (core ship). TGT-03 DONE for the
scanner-gated bearing arc; remaining awareness first impl
Wave 98 (`docs/Tgt03AwarenessDesign.md`). Radar jump-park
Wave 99 (`docs/Tgt03RadarDesign.md`). Engine-select Wave 100
(`docs/OwnerDecisionsWave100.md`). TGT-03 remaining CLOS
brief Wave 101 (`docs/Tgt03ClosureDesign.md`); first impl
Wave 102 (`+N`/`-N`/`0 u/s` next to DIST).
TGT-04 player `auto` DONE (Wave 68); NPC turret vsPlayer
Wave 99; vsNPC Wave 101 (`docs/OwnerDecisionsWave101.md`;
brief Wave 97). Remaining TGT leftover CONSUME Wave 122
(`docs/Tgt06RemainingTgtDesign.md`): named serial none.
PPI / aim-glass gauges / incoming gauge stay omit.  
**Player problem:** Hitting a moving target is too difficult, range state is not
clear, and the player lacks enough nearby situational information.  
**Likely areas:** combat targeting/projectile logic, controls, HUD, ship
equipment/state, save migration.

### TGT-01 — Lead indicator and weapon-range feedback

**Status:** DONE (core ship, Wave D, 2026-08-17). Relative lead + RANGE pop
on the hub. The proposal overrode the earlier “upgrade gates the pip” clause;
scanner does not gate lead or RANGE.

- Show where the player should aim to hit the selected moving target with the
  currently selected weapon.
- Compute the lead from actual weapon projectile behavior and relative motion,
  not a decorative offset.
- Change or "pop" the lead/reticle state when the target is within the selected
  weapon's effective range.
- Handle weapons with materially different projectile speeds and ranges.

The base HUD readouts in HUD-01 remain standard.

### TGT-02 — Match target speed

**Status:** DONE (core ship, Wave D, 2026-08-17). MATCH lamp + `X`. `ship.js`
does not write `ctx.input.throttle`. Wave 70: X on a locked rock
holds in the rock rest frame (sampled world velocity). Ship MATCH
still uses scalar speed along the nose. Wave 71: the MATCH lamp
lights on a rock lock as well as a live ship.

Add a control that continuously matches the selected target's speed until
cancelled, invalidated, or the target is lost. The interface must clearly show
when matching is active.

### TGT-03 — Upgradeable situational awareness

**Status:** DONE for the scanner-gated thin bottom bearing arc only (Wave F,
2026-08-17). Tier 0: no arc. Mk I: ENCOUNTER_BUBBLE. Mk II: 2× bubble + lock
closure glyph. Shape = friend/foe. Not a reticle ring. Wave 97 remaining
awareness brief (`docs/Tgt03AwarenessDesign.md`). Wave 98 first impl:
toast `Incoming fire.` for cannon-vs-player; keep `Incoming dart.`;
lock `.rw-edge-arrow` parks docked/jumping. Radar jump-park
Wave 99 (`docs/Tgt03RadarDesign.md`): reuse `.rw-contacts`;
hide while jumping. Subsystem targeting Wave 100 (`docs/OwnerDecisionsWave100.md`;
brief `docs/Tgt03SubsystemDesign.md`): KeyK engine after
shields; ENGINE tgt-rail bar. Remaining CLOS brief Wave 101
(`docs/Tgt03ClosureDesign.md`): core rail next to DIST;
`+N`/`-N`/`0 u/s`; first impl Wave 102. Outfitting Phase 4 (#444):
expanded KeyK to 4 grouped subsystem channels (`engine`, `weapons`,
`shields`, `sensors`), Plant aux `ENG / WPN / SHD / SNS` readout,
Target rail `SUBSYS` bar & T4 Omniscient tags, directional routing,
NPC obedience, Agent API parity, and 4-channel yard repairs.

Candidate sensor/targeting-computer capabilities include:

- radar;
- off-screen target arrows;
- attacker warnings;
- target distance and closure rate;
- missile warnings;
- subsystem targeting;
- improved target lead and weapon-range assistance.

The design pass should define tiers and decide which aids belong to sensors,
targeting computers, or specialized equipment. Core target distance remains a
standard readout even if richer radar information is upgraded.

### TGT-04 — Automated weapons

**Status:** first impl DONE (Wave 68). Forward auto-turret
SKU `auto`. No incoming gauge. NPC missiles shipped Wave 83
(pirate+ace; toast `Incoming dart.` + song). NPC turrets
brief Wave 97 (`docs/NpcTurretsDesign.md`). Wave 98 owner
Q1/Q2 (`docs/OwnerDecisionsWave98.md`): heavy/ace/frigate
+ already-hostile, vsPlayer only. Wave 99 first impl
vsPlayer. Wave 101 vsNPC (`docs/OwnerDecisionsWave101.md`).
No aim glass.

Turrets and automatic guns should be equipment upgrades with appropriate hull,
mount, power, and balance restrictions.

### TGT-05 — Target under reticle

**Status:** first impl DONE (Wave 74; brief Wave 73:
`docs/Tgt05ReticleLockDesign.md`). Wave 82 remaining
categories: station / gate / pod / landmark `lockKind`
(`docs/Tgt05LockCatsDesign.md`). Cone **12 px**. KeyT
cycle stays ships (rocks in group 3).

Add a targeting control that locks the targetable object currently under, or
closest to, the center reticle. This is needed because a populated system can
contain too many ships and objects for repeated next/previous-target cycling to
remain practical.

- Support every appropriate target category: ships, asteroids, stations, gates,
  salvage, cargo, escape pods, landmarks, anomalies, and other interactable
  world objects.
- Prefer the visible object whose on-screen target area actually contains the
  reticle; use a small, forgiving selection cone only when there is no direct
  intersection.
- When multiple objects overlap, prefer the visually nearest unobscured object
  rather than selecting something hidden behind it.
- Preserve existing target filters and eligibility rules; decorative geometry
  must not steal the lock from its owning targetable object.
- Give immediate visual and audio confirmation of the new lock, and clear
  feedback when nothing targetable is under the reticle.
- Keep the function useful with both mouse/gamepad aiming and keyboard flight
  controls.

**Acceptance direction**

- Pointing the reticle at a visible ship or asteroid and pressing the command
  consistently selects that object in a dense representative system.
- A station, gate, salvage item, cargo pod, escape pod, landmark, or anomaly can
  be selected the same way when it is targetable through other controls.
- Foreground targets win over objects hidden behind them.
- Near misses receive modest aim forgiveness without causing surprising locks
  on distant or unrelated objects.
- The selected object feeds the existing target card, range, bearing, MATCH,
  scanning, mining, and interaction systems according to its capabilities.

**Regression risks to call out:** selection through occluding geometry;
small/distant objects becoming impossible to acquire; large station or gate
proxies stealing nearby ship locks; disagreement between the visible reticle
and the camera ray; input conflicts with firing or existing target commands.

**Acceptance direction**

- A new player can land deliberate hits on a maneuvering target with the core
  lead + RANGE + MATCH instruments (TGT-01 / TGT-02 shipped without an upgrade
  gate).
- The range cue always reflects the currently selected weapon.
- Match-speed behavior remains stable as the target accelerates and turns.
- Alerts name or clearly point toward the threat that caused them.

**Regression risks to call out:** aim assist becoming auto-aim; inaccurate lead
for inherited shooter velocity; information overload; keyboard conflicts;
making combat trivial instead of legible.

### Recommended first wave sequence

These pieces are related but likely overlap in HUD and targeting files, so they
should not be assumed parallel-safe:

1. **HUD foundation:** HUD-01 plus essential accessibility behavior. **DONE**
   (waves A–C / E, 2026-08-17).
2. **Aiming foundation:** TGT-01 and TGT-02 using the new central HUD anchors.
   **DONE** (Wave D, core ship).
3. **Equipment progression:** targeting/sensor tiers from TGT-03. **DONE** for
   the scanner-gated awareness arc only (Wave F).
4. **Presentation pass:** HUD-02 brief landed Wave 61
   (`docs/Hud02IdentitiesDesign.md`). Skins landed Wave 62 (hook,
   mech, bio). Broader HUD-03 options and family audio stay later.

Each wave should be useful on its own rather than withholding all value until
the entire sequence is complete.

---

## Initiative FLT — Readable dogfight maneuvering

**Status:** DONE (FLT-01 + FLT-02 implemented + play-verified 2026-08-17).  
**Player problem:** Ships can fly extremely short arcs around one another and
the player. A target that slows to remain in view then whips past at close
range, making sustained pursuit and recognizable dogfighting unnecessarily
difficult.  
**Likely areas:** player and NPC steering, turn-rate/acceleration tuning, combat
AI pursuit geometry, match-speed behavior, ship-class flight characteristics.

### FLT-01 — Wider, class-sensitive turning loops

- Widen ship turning loops so close engagements produce readable pursuit arcs
  rather than near-pivots around the player or target.
- Tune turn radius by ship class, speed, and maneuverability; large ships should
  not rotate through fighter-like arcs.
- Preserve genuinely agile ships as a meaningful strength without allowing
  instantaneous direction changes.
- Keep NPC and player flight rules compatible enough that dogfights feel fair.

### FLT-02 — Combat AI that maintains a fightable envelope

- Pursuing ships should plan approaches, overshoots, extensions, and re-entry
  turns rather than repeatedly crossing through point-blank range.
- AI should avoid slowing so aggressively in front of the player that its next
  maneuver immediately carries it past the camera.
- The desired result is sustained visual contact and opportunities to maneuver
  for position, not targets that passively remain inside the reticle.

**Acceptance direction**

- Representative fighter-versus-fighter engagements produce recognizable
  attack runs and pursuit turns lasting long enough for the player to react.
- Targets no longer alternate rapidly across opposite sides of the screen due
  to implausibly small turn radii.
- Large ships visibly need more room and time to reverse course than small,
  agile ships.
- Widened loops do not cause routine collisions with stations, gates, asteroids,
  suns, or other traffic.
- Changes are playtested together with TGT-02 match-speed behavior.

**Regression risks to call out:** combat becoming slow or easy; agile hulls
losing their identity; AI leaving weapon range too often; wider turns causing
environmental collisions; player and NPC turn rules drifting apart.

---

## Initiative SHP — Ship ownership, shipyards, and loadouts

**Status:** first slice DONE (Wave 64, 2026-08-18; brief Wave 63:
`docs/ShpDesign.md`). Wave 65 added cutter + ace to authored
buy lists. Wave 67 added plated frigate buy. Missiles /
turrets first impl DONE (Wave 68;
`docs/Shp03WeaponsDesign.md`). Power ledger **out**
(Wave 93 close). Wave 115 remaining catalog leftover
CONSUME (`docs/ShpRemainingCatalogDesign.md`): named
serial none. Living and plated catalogs already include
`frigate`.  
**Player problem:** The player cannot build a collection of ships or meaningfully
configure a hull for a chosen career.  
**Likely areas:** station/shipyard UI, player state and saves, ship definitions,
equipment and combat systems.

### SHP-01 — Faction shipyards and purchasable ships

**Status:** first slice DONE (Wave 64). Authored faction catalogs,
reputation + price gate, Digit 0 desk. Cutter + ace buy lists
DONE (Wave 65). Plated frigate buy DONE (Wave 67; 80000 UU,
Trusted 25). Wave 94 living yards sell six keys including
frigate. Wave 115 CONSUME: SHP-01 omit-frigate copy is
stale. Independent and Hollow yards stay empty.
Issue #54 (2026-09-07): a purchased plated hull now keeps its
real model across a cold save reload. The rig wears the grey
fallback only while the GLB is in flight, then swaps the real
asset in under the same wrap without visiting the yard preview
or waiting for matching NPC traffic. Independent and Hollow
yards staying empty is unchanged.
Issue #186 (2026-09-15), merged in [PR #197](https://github.com/barryrwilson/Rimward/pull/197), owner decision 2: the hull that carries
more is now visible instead of hidden. A maxed-out hold rack note
in OUTFITTING names the freighter's stock hold from
`cargoHoldFor('freighter')` and sends the player to Shipyard,
Yard pane; a dock whose faction stocks no freighter says so and
points at another dock. A maxed freighter is told nothing, because
nothing larger is sold. Yard cards and the confirm box read
`cargoHoldFor` / `cargoHoldMax`, so the hold and the hold with
racks are known before the papers. No new hull, SKU, price,
stock or standing rule. This is a visibility outcome only; it
does not claim the trader's UU ceiling or market liquidity is
solved.

- Give each faction at least one shipyard where its ships can be purchased.
- Gate faction hulls by sufficient reputation as well as price.
- Make faction and class differences meaningful to careers and loadouts.

### SHP-02 — Magical multi-ship storage

**Status:** first slice DONE (Wave 64). Magical hangar cap 8.
Buy adds a row. Hangar pane mounts from any dock. Sell DONE
(issue #158, 2026-09-13): the yard buys any unmounted row
(`HULL_RESALE` home/foreign of list; hot prize at
`ECON.hotHullFence`); living hulls trade at living yards,
grafted at the Chain; the mounted hull is never sold.

- The player can own and store multiple ships rather than trading away the
  current hull.
- Stored ships can be switched from any station or shipyard regardless of where
  they were last used.
- Convenience is intentional; the fiction does not need to simulate physical
  delivery or remote transfer.

### SHP-03 — Broad but bounded customization

**Status:** first slice DONE (Wave 64) = existing equipment on flat
hangar fields; world keys stay mirrors. Missiles / turrets /
seat-count mass first impl DONE (Wave 68,
`docs/Shp03WeaponsDesign.md`). Wave 75 NPC-missile brief:
`docs/NpcMissilesDesign.md`. Power ledger stays out.

- Allow weapons and other reasonable ship systems to be upgraded or swapped.
- Mount availability depends on hull size and role.
- A starter/small ship might have only one or two general weapon mounts plus a
  mining-laser provision.
- A large combat hull can support every conventional weapon family, subject to
  mount counts and other balance restrictions.
- Add missiles as a weapon class with missile-launcher hardpoints.
- Turrets and automatic guns require compatible mounts/upgrades.
- Living ships can accept conventional components in addition to biological
  growth.

**Open design needs:** first-slice persist and desk law stay frozen in
`docs/ShpDesign.md`. Missile / turret / mass law for a later wave is frozen in
`docs/Shp03WeaponsDesign.md` (merge law `out/w67/shp03/shared-contract.md`).

---

## Initiative REP — Faction reputation and law

**Status:** first impl DONE (Wave 74; brief Wave 73:
`docs/RepStandingDesign.md`). Wave 82 kill delta **−5**
(`docs/Rep04AttributionDesign.md`). Restitution **1200**
stay. Police leave Wave 95 (`Leave this space.`).
Wave 103 remaining brief
(`docs/Rep05ConsequencesDesign.md`). Wave 104 first
impl: covering Known+; inbound Marked refuse.
Wave 107 Digit 9 copy of leave / covering /
jump refuse. Wave 110 remaining remedial
brief (`docs/Rep03RemedialDesign.md`).
Wave 111 first impl: Digit 9 climb copy
after restitution-to-0; live +2 families;
no new kind. War target −2 and
spy expose −2 shipped Wave 83. `RANK_LADDER` stays.
Remaining REP leftover CONSUME Wave 122
(`docs/Rep06RemainingRepDesign.md`): named
serial none. Patrol spawn is not
Freehold-only.  
**Player problem:** The game does not adequately explain how to improve faction
standing or show what the rating changes.  
**Likely areas:** reputation/epic state, station UI, mission outcomes, HUD
notices, contacts, policing/traffic behavior, saves.

### REP-01 — Explain reputation everywhere it matters

Use a combination of:

- a dedicated reputation screen;
- mission-board guidance;
- NPC dialogue;
- HUD notifications and clear change reasons.

### REP-02 — Reputation has broad consequences

Standing should affect:

- mission access;
- prices;
- restricted-system or station access;
- equipment and ship availability;
- allies and assistance;
- local police behavior.

### REP-03 — Escalating law response and redemption

- In hostile faction space, police can order the player to stop or leave before
  opening fire when circumstances permit.
- A deeply hostile player can still attempt a risky run to a station.
- Paying restitution can restore the player to neutral.
- Remedial missions can then rebuild genuine standing.
- Returning that faction's escape-pod survivors also improves standing.

### REP-04 — Faction-local consequences

- Piracy performed in controlled faction space is automatically attributed.
- The reputation penalty belongs to the victim's faction and does not become a
  universal crime rating.
- Overt faction-against-faction work raises standing with the employer and
  lowers it with the target.
- Successful espionage is secret and causes no target-faction reputation loss.
  Failure exposes the player and may cause the normal loss.

---

## Initiative MSN — Renewable missions and player careers

**Status:** first impl DONE (Wave 71; brief Wave 70:
`docs/MsnMissionsDesign.md`). Mining family: two slots per
system, sanitize on restore, accept, home delivery, 600 s
fail-closed expire, one-in-one-out. Wave 76 MSN-02 trade
first impl: `docs/Msn02TradeDesign.md` (two slots, dest
named other system, origin quote). Wave 78 MSN-02 hunt /
passenger / explore first impl: `docs/Msn02HuntDesign.md`,
`docs/Msn02PassengerDesign.md`, `docs/Msn02ExploreDesign.md`
(two slots each; cap `4+10*N+16`). Wave 79 briefs:
espionage `docs/Msn02EspionageDesign.md` and faction-war
`docs/Msn02FactionWarDesign.md`. Wave 80 MSN-02
espionage first impl (two slots; cap live+ESPIONAGE_ROOM;
secret success). Wave 80 MSN-02 faction-war first impl
(two slots; cap live+WAR_ROOM; dest-faction patrols;
employer +2 / target 0). Wave 81 MSN-03 brief:
`docs/Msn03ChainsDesign.md`. Wave 82 names last-step SKUs
(Freehold `dart`, Red Ledger `auto`). Wave 83 chains
shipped. Wave 103 unique DONE brief
(`docs/Msn03UniqueDoneDesign.md`). Wave 104 first
impl: hide unique four `done` on Digit 2; persist
keep. Wave 108 remaining unique SKU brief
(`docs/Msn03UniqueSkuDesign.md`): Veridian `auto`,
Hollow `dart`; `canSeat` fail-closed +2 UU.
Wave 109 first impl: remaining employers
seat dart/auto; light +2 UU. Issue 176 (2026-09-14) adds
two-gate transport work: each authored charted board posts
exactly one trade/ferry/passenger run two gates out, paid
175% of buy cost against 140% at one gate, with the window
and the card copy scaled to the jump count. Distance is
derived from the posting's own origin/dest pair, so multi-
system trade has job support without a new persisted field.

**Player problem:** Too few missions are available, completed missions do not
reliably disappear and get replaced, and the selection does not support enough
play styles.  
**Likely areas:** station mission generation and UI, world state, economy,
traffic, faction reputation, contacts, saves.

### MSN-01 — Procedural mission board

- Ordinary missions are procedurally generated from faction, station, economy,
  traffic, and conflict context.
- A completed mission is removed and replaced immediately.
- Missions have deadlines, but ordinary deadlines are deliberately generous.
- Mission state and outcomes are clear.

### MSN-02 — Broad mission families

**Passenger policy (#73, 2026-09-08):** Retain no-buy-in, capacity-free parties
with separately locked fares and 600-second delivery windows. Two same-route
parties and passengers alongside a full ordinary hold are intentional;
the two renewable slots belong to each origin, not to ship capacity.
[Policy and tradeoffs](PassengerCommitmentPolicyDesign.md) and shared UI/API
terms are implemented. Focused contracts, build/full boot and three rendered
browser fixture flows pass with save/reload preservation and clean consoles;
independent Claude QA passed the initial artifact `303fdc8` on 2026-09-08.
Final follow-up review is recorded with the pull request. These are not new
natural-flight benchmarks.

**Delivery cargo must cross a gate (#182 / #219, 2026-09-16):** One shared
system-arrival manifest measures trade deliveries and the legacy consignment.
Destination purchases remain ineligible across launch and redock; genuine
inter-system shipments still pay the locked quotes once. Selling arrived stock
spends its eligibility, so rebuying it cannot fund another agreement. The job
row shows eligible units at the destination and the posting says to acquire the
goods before the jump. Initial boot and restored sessions initialize from the
restored hold: save/reload and in-game death recovery can still qualify local
stock in that restored hold because the manifest is session-only. Implemented
on an isolated candidate, pending independent verification; these are not new
natural-flight benchmarks.

**Same-berth settlement (#181, 2026-09-15):** A delivered unique consignment
used to hold every other delivery for the dock the player was standing in until
they launched and re-docked, and neither the desk nor the Agent API said why.
Every eligible delivery for a dock now settles in that same berth. The unique
cargo still has first claim on the five Provisions it was quoted on; when that
is what is holding a row, the row says so. Merged as PR #191. These are not new
natural-flight benchmarks.

**Two-gate transport (#176, 2026-09-14):** Trade, ferry and passenger postings
used to name the adjacent authored system only, so multi-hop play existed only
as raw market arbitrage. Each authored charted board now posts exactly one
destination two gates out across those three families — never more than one,
and the seat counts accepted work per origin so it cannot be farmed. Pay and
deadline scale with the jump count and the posting states the distance. The
unique tutorial consignment stays a one-gate run unless every renewable slot is
taken. Merged in [PR #190](https://github.com/barryrwilson/Rimward/pull/190); see [design and evidence](Msn02TradeDesign.md).

Support at least:

- mining contracts;
- commodity trading and delivery;
- espionage;
- passenger ferrying across systems;
- hunting a local pirate;
- hunting a faction-level pirate threat;
- faction-against-faction operations;
- exploration and information recovery.

### MSN-03 — Authored faction reward chains

Rare or unique equipment comes from authored, faction-specific mission chains
rather than the ordinary procedural pool.

**Acceptance direction**

- Completing a board mission immediately produces a valid replacement.
- A player can repeatedly pursue one preferred career without exhausting its
  mission type.
- Generated missions have reachable origins/destinations and resolvable targets.
- Rewards, risks, time limits, and reputation effects are visible before
  acceptance.

---

## Initiative AI — A living, non-player-centered world

**Status:** AI-01 / AI-02 / AI-03 / AI-04 first pass DONE (Wave 56).
Wave 57 closed ship-vs-ship bolts, dest-bank ticks, and miners.
AI-05 (fleeing ships run somewhere) implemented and locally verified for issue #68.
AI-06 ambient distant traffic implemented for issue #341 (Phase 4 of the
system scale/population plan).
**Player problem:** Traffic intersects at the new ship scales, ships repeat
local paths through gates, and almost every ship attacks the player instead of
having believable work.  
**Likely areas:** `src/game/traffic.js`, `src/game/world.js`, NPC behavior,
station/gate routes, mining, economy records and persistence.

### AI-01 — Correct scaled traffic

**Status:** first pass DONE (Wave 56). Spawn clearance + pirate mix cap.
Wave 58: freighter/miner station holds + live cylinder keep-out.
PHY-02 still owns live avoid (lookahead, not full path planning).

- Separation distances and routes account for actual current ship dimensions.
- Ships do not touch or intersect each other during ordinary traffic.
- Freighters use routes and station approaches appropriate to their size.
  Wave 58: station-end trader/miner waypoints sit outside the D5
  cylinder (freighter hold on shared trader routes).
- Ships do not fly through stations. Wave 58: live avoid keeps hulls
  out of the cylinder; miners/traders home to a hold, not the pad
  center. Collision remains the safety net.

### AI-02 — Real inter-system movement

**Status:** first pass DONE (Wave 56). Dest-bank ticks + any-bank pick
landed Wave 57. One migrate per interval still holds.

- A ship entering a gate actually leaves the current system.
- It can persist or reappear as traffic in the destination system.
- Gate traffic does not merely pass through, turn around, and repeat the same
  local path.

### AI-03 — NPCs have jobs

**Status:** first pass DONE (Wave 56 jobs + Wave 57 miners and bolts).
Miners cut hardness-1 rock, cap 8 cargo, emit `mineHit`. NPC-NPC bolts
aim at the target and do not hit the player.

- Miners travel to rocks, visibly mine, acquire ore, and deliver it to a local
  station or another system.
- Traders perform multi-system trade routes.
- Ships can fight one another for systemic reasons independent of the player.
- Outcomes can create real wrecks, cargo, and escape pods.

### AI-04 — Sensible hostility

**Status:** first pass DONE (Wave 56). Traders never hunt the player. Patrols
need a scratch or standing ≤ −10. Pirates keep the wave-32 interest roll.

- Most lawful and civilian ships mind their own business.
- They respond when hailed or attacked rather than opening fire on sight.
- Pirates remain the primary source of unsolicited aggression.
- Faction law, mission context, and reputation can create justified exceptions.

### AI-05 — A fleeing ship runs somewhere

Issue #101 follow-up is implemented and independently QA-approved at
`800917d43a18ff6fa6d1b87b91f2e25d5079b315`, awaiting PR review and merge.
Completed surrendered station encounters yield contested live slots to ready
unfinished traffic and can return in spare capacity, keeping their records,
cargo and condition. Selection, active pursuit, salvage, named aces and current
job quarry remain available. Live verification passes 3/3 with a clean console. See
[the acceptance and evidence record](Issue101TrafficRetirementEvidence.md).

**Status:** first pass IMPLEMENTED on the issue #68 branch
(`codex/issue-68-gate-escape`); local verification and independent QA complete on `e179dfe5`. Build, full boot, focused escape and affected regressions pass; live browser 8/8 passes with zero console errors/exceptions. Owner-requested
during the visible pirate playtest, and widened by the owner to include the
station: "Maybe also give it the choice to head to the nearest gate or the
station."

- A ship that breaks off picks a real destination — the nearest viable
  physical gate or the station holding lane — weighed against where the
  pursuer actually is, and says which one it chose.
- The player can follow it. Crossing the rendering threshold does not cancel
  the escape, heal the hull, or swap the encounter for an unrelated abstract
  route: the same id comes back at the same damage on the same route.
- A gate escape ends in a readable departure — a visible charge at the gate,
  a stated destination and delay, and a lock released for a reason the player
  can read — and the same ship can be reacquired in the destination system.
- A station escape ends in a visible external hold. It is a refuge, not
  immunity: the ship is still there, still targetable, still damageable, and
  still owes whatever it owed.
- Engine-out and disabled ships obey the movement and jump rules they already
  had. Nothing about running repairs a hull or earns a jump.
- Contracts hear about it: a local hunt whose quarry crosses the system line
  fails with a clear reason and no payment.

**Regression risks to call out:** CPU cost from persistent simulation; traffic
deadlocks; new avoidance breaking authored encounters; off-screen simulation
creating impossible economic quantities; neutral AI failing to defend itself;
runners clustering on one gate; escape state outliving the encounter that
justified it.

### AI-06 — Ambient distant traffic speaks

**Status:** implemented for issue #341 (system scale/population Phase 4).
Focused pins and the full boot suite pass; live production evidence is recorded
in [REMAINING-WORK.md](REMAINING-WORK.md).

- Far and mid traffic speak short, rate-limited comms lines naming real distant
  places (station and gate-destination system). The cadence is band-scaled
  through the authored `BANDS[].chatterMult` pacing table, so the core feels
  inhabited while the Hush and Verge stay near-silent; chatter is suppressed
  while docked, in a berth overlay, on a hail card, reading the chart, or
  mid-jump, and it never floods the five-toast cap.
- The existing convoy surge event gains a far-lane variant whose start line
  names a distant system and the current station. The guaranteed first
  scheduled dynamic event of each newly loaded system is a far-lane convoy so
  the ambient outcome is observable; the persisted event object keeps its
  exact shape and the variant/line ride only the session-only event payload.
- Station approach lanes reuse the existing mid-traffic instanced proxy layer:
  uninstantiated non-terminal records inside the 900 u bubble (queued or docked
  station-hold traders, over-cap lane traffic) draw as proxies, so the lane
  reads as traffic without a new mesh, draw call, simulation or persistent
  field. A record promoted to a live hull hides its proxy on the next update.

**Regression risks to call out:** chatter noise or toast flooding; comms
dedupe interfering with player/station notices; the guaranteed first convoy
shifting the seeded boot stream; proxy/hull duplicates at the 900 u handoff;
the near-band proxies crowding out distant mid-band proxies under the shared
nearest-first cap.

---

## Initiative NAV — Galaxy route plotting and autopilot

**Status:** NAV-01 / NAV-02 / NAV-03 DONE (Wave 85 first impl; Wave 84 briefs
`docs/Nav01RouteDesign.md`, `docs/Nav02GuidanceDesign.md`,
`docs/Nav03AutopilotDesign.md`). NAV-04 DONE (Wave 96
first impl; brief Wave 95 `docs/Nav04HoverDesign.md`).
NAV-05 remaining AP handoff first impl
Wave 117 (`docs/Nav05HandoffDesign.md`).
NAV-06 chart-close-on-AP first impl Wave 120
(`docs/Nav06ChartCloseDesign.md`). NAV-07
chart-label first impl Wave 121
(`docs/Nav07ChartLabelDesign.md`).
Remaining NAV leftover CONSUME Wave 122
(`docs/Nav08RemainingNavDesign.md`):
named serial none.
**Player problem:** Selecting a destination on the galaxy map does not currently
turn that choice into useful in-flight navigation. The player must work out the
gate sequence manually, and there is no option to delegate routine travel.
**Desired experience:** Select a system once, see the route both on the galaxy
map and while flying, then either follow the indicated gates manually or click
Autopilot and let the ship fly the complete route.
**Likely areas:** galaxy chart, system/gate graph and jump state, HUD markers,
ship controls and steering, collision/hazard avoidance, save state.

### NAV-01 — Plot a multi-system route

**Status:** DONE (Wave 85).

- Selecting a reachable system on the galaxy map can create a route from the
  current system to that destination.
- The map visually highlights the selected destination, every connection in the
  planned path, the ordered systems/gates, and the number of remaining jumps.
- Route selection distinguishes unreachable destinations from destinations that
  are merely distant.
- The plotted route persists while the player closes the map, flies, docks, and
  passes through intermediate systems.
- The player can replace or clear the route at any time.
- If the player deviates through a different gate, the game recalculates from
  the new system when a valid route still exists and clearly reports when it
  does not.

### NAV-02 — In-flight next-gate guidance

**Status:** DONE (Wave 85).

- While a route is active, the HUD clearly identifies the gate for the next hop.
- Use an in-world marker and an off-screen directional indicator so the next
  gate remains findable regardless of camera direction.
- Show the next system name, final destination, distance to the next gate, and
  remaining jump count without requiring the galaxy map to stay open.
- The route indicator advances only after the corresponding jump completes.
- Guidance must distinguish the routed gate from the currently selected combat
  or interaction target; plotting a route must not unexpectedly replace a
  target lock.

### NAV-03 — Full-route autopilot

**Status:** DONE (Wave 85). Restore does not resume flying.
Remaining zone handoff leftover: Wave 117
PR1 (`docs/Nav05HandoffDesign.md`). Wave 122
remaining NAV leftover CONSUME.

- After selecting a destination system, the player can click **Autopilot** to
  have the ship fly there rather than manually steering through each gate.
- Autopilot steers to the routed gate, approaches and enters it correctly,
  completes the jump, reacquires the next routed gate, and repeats until the
  destination system is reached.
- Autopilot uses the same solid-object, station/gate approach, traffic, and sun
  avoidance rules expected of believable NPC navigation.
- Clearly display the active destination, current leg, and a prominent cancel
  control throughout the trip.
- Player cancellation or deliberate manual flight input returns control
  immediately and predictably without clearing the plotted route.
- Define and communicate safe interruption behavior for danger, damage, combat,
  a blocked approach, a missing gate, or another condition autopilot cannot
  resolve. It must never silently continue into a lethal hazard.
- Arrival means entering the selected destination system; autopilot should stop
  and return control there unless a later feature explicitly adds an in-system
  destination.

### NAV-04 — Galaxy-map system hover information

**Status:** DONE (Wave 96 first impl; brief Wave 95
`docs/Nav04HoverDesign.md`). Reserved strip under the SVG.
No persist key. Click still plots.

Hovering the mouse over a system on the galaxy map should display a compact
information panel containing:

- the system's name;
- its controlling faction or political status;
- the player's current standing with that faction;
- system-specific or local standing as well, if the game tracks it separately.

The hover panel should use both a readable standing label and its useful value
or rank, making clear whether the player is friendly, neutral, unwelcome, or
hostile. Neutral, independent, contested, unclaimed, and unknown systems need
explicit states rather than misleading faction information. The panel should
respect exploration knowledge: information the player has not discovered is
shown as unknown instead of being silently revealed.

**Acceptance direction**

- Moving the pointer across systems updates the panel immediately and reliably.
- The hovered system is visually highlighted so the panel's subject is clear.
- The panel remains readable without obscuring the hovered system, nearby route
  connections, or other important map controls.
- Standing matches the same canonical value and rank used by reputation screens,
  stations, law enforcement, missions, and shipyard access.
- Systems without a conventional controlling faction display an accurate local,
  contested, independent, unclaimed, or unknown state.
- Keyboard or gamepad focus can expose the same information if galaxy-map
  non-mouse navigation is supported.

**Regression risks to call out:** tooltips flickering near overlapping systems;
panels extending off-screen; stale standing after reputation changes; revealing
undiscovered faction ownership; hover interactions interfering with selecting
or plotting a route.

**Acceptance direction**

- From a galaxy-map selection several jumps away, the highlighted path and HUD
  indicators lead the player through the correct ordered gates.
- Manual route guidance remains accurate after every jump and recalculates after
  an intentional deviation.
- One Autopilot command can fly a representative multi-jump route to completion
  without player steering or collisions.
- The player can cancel during approach, gate transit, or an intermediate system
  and regain stable manual control.
- Autopilot never bypasses ordinary travel by teleporting, and it does not grant
  immunity from the living world's events or hazards.
- Save/load restores a plotted manual route safely; whether an actively flying
  autopilot resumes or returns paused/manual is decided explicitly during the
  design pass.

**Regression risks to call out:** pathfinding choosing nonexistent or unusable
connections; route markers competing with target HUD elements; control handoff
causing sudden acceleration or rotation; autopilot colliding with moving ships
or enlarged stations/gates; combat interruption becoming frustrating; saving
mid-route restoring unsafe steering state.

---

## Initiative PHY — Collisions and environmental danger

**Status:** PHY-01 / PHY-02 / PHY-03 first pass DONE (Wave 53, 2026-08-17).
Wave 58 closed gate torus collision, station hold waypoints, and
stronger station/gate avoid. PHY-04 remaining avoid brief Wave 108
(`docs/Phy04AvoidDesign.md`): live 40 u lookahead stays fail-closed;
two-sample steer first impl Wave 109 (mid 20 u +
frame hold; no navmesh). PHY-05 pad-home persist
brief Wave 109 (`docs/Phy05PadHomeDesign.md`);
first impl Wave 110 (patrol heavy hold +
heal; no new persist key). Remaining PHY
leftover CONSUME Wave 123
(`docs/Phy06RemainingPhyDesign.md`):
named serial none. PHY-04 80 u skippable.  
**Player problem:** The player and NPCs can fly through suns, stations,
asteroids, and ships, removing risk and breaking visual credibility.  
**Likely areas:** player ship movement, NPC steering, solar-system bodies,
stations, asteroids, collision proxies and combat damage.

### PHY-01 — Solid bodies and collision response

- Ships, stations, and asteroids have appropriate collision volumes.
- Colliding objects physically bounce or slide apart.
- Low-speed impacts begin with minor shield damage.
- Higher-speed damage can be tuned after the basic behavior feels fair.

### PHY-02 — Active NPC avoidance

NPC pilots steer around ships, stations, asteroids, and suns. Collision response
is a safety net, not the normal way traffic navigates.

### PHY-03 — Suns are lethal

- Approaching a sun enters an escalating heat zone that damages shields.
- Flying into the lethal inner region destroys the ship.
- Danger is telegraphed clearly enough to permit escape before the lethal core.

Agent visibility follow-up [#102](https://github.com/barryrwilson/Rimward/issues/102)
merged in [PR #111](https://github.com/barryrwilson/Rimward/pull/111): live sun boundaries and exposure are available through
`observe().hazards.sun`, and existing solar damage warnings reach the public
event history. Build, boot, focused, regression and live checks pass; independent
Claude Code QA returned PASS on `de3346a`.
See [the evidence record](Issue102SolarHazardsEvidence.md).
Authored layout and damage tuning are unchanged.

**Acceptance direction**

- The player cannot pass through major objects.
- Low-speed contact is survivable and physically legible.
- NPC traffic completes representative routes without routine collisions.
- Sun damage escalates predictably and the lethal boundary cannot be crossed
  without destruction.

---

## Initiative AST — Asteroid orbits and system-scale fields

**Status:** first impl DONE (Wave 69, 2026-08-19; brief Wave 67:
`docs/AstOrbitsDesign.md`). Closed-form Kepler-lite belts,
work sector, `fieldOre` persist, arrival line + group-3 cue.
Wave 70 leftover: MATCH on a locked rock holds in the rock
rest frame. Wave 71: MATCH lamp lights on that rock lock.
NPC miners already held relative. Remaining AST leftover
CONSUME Wave 123 (`docs/Ast03RemainingAstDesign.md`):
named serial none.
**Player problem:** Asteroids currently appear as a single local cluster in each
solar system. The cluster feels placed rather than like a natural part of the
system.
**Desired experience:** Give asteroids their own individual orbits around the
system's star, distributed through a broad belt or Oort-cloud-like region rather
than gathered into one stationary clump.
**Likely areas:** asteroid generation and updates, solar-system layout, authored
system data, mining targets, world persistence, collision/avoidance, map and
scanner presentation.

### AST-01 — Individual stellar orbits

- Each asteroid occupies a stable orbital path around the system's star.
- Asteroids are distributed across a broad orbital region instead of one local
  cluster.
- Orbital radius, inclination, phase, and speed vary enough to create a natural
  three-dimensional field while keeping the result readable and deterministic.
- More distant objects generally move around the star more slowly than nearer
  objects, even if the simulation uses simplified rather than physically exact
  orbital mechanics.
- Different systems may eventually use belts, sparse clouds, multiple bands, or
  other faction/system-specific distributions rather than sharing one pattern.

### AST-02 — Preserve mining as a practical career

- Players can locate asteroid-rich orbital regions through the chart, scanner,
  landmarks, or another clear navigation aid.
- Useful mining targets are not spread so thinly that travel overwhelms mining.
- Mission generation and NPC miners can select reachable asteroids on these
  orbits.
- Mined/depleted asteroid state remains attached to the correct asteroid as it
  moves and after save/load or leaving and revisiting the system.

**Acceptance direction**

- On entering a representative system, asteroids visibly occupy a large orbital
  region instead of one compact clump.
- Individual asteroids advance along stable paths around the star without
  teleporting, visibly drifting off-orbit, or changing identity.
- The same system seed produces the same asteroid population and starting
  orbital state.
- Save/load and system revisits preserve depletion and other persistent state.
- Asteroid motion does not cause routine collisions with stations, gates,
  planets, traffic lanes, NPC miners, or one another.
- The new distribution remains performant at the intended asteroid count and
  visual range.

**Regression risks to call out:** turning mining into excessive travel; orbital
updates increasing frame cost; moving targets breaking mining AI, collision
lookahead, save identity, or mission destinations; fields intersecting authored
stations/gates; an Oort-scale region becoming too distant to be useful in play.

---

## Initiative FX — Combat graphics and feedback

**Status:** FX-01 / FX-02 / FX-03 first pass DONE (Wave 54, 2026-08-17).
Recoil and pooled hull scorches landed Wave 59. Lasting wrecks / cargo /
pods already lived in `world.js`. Wave 110 remaining punch brief
(`docs/Fx01RemainingDesign.md`). Wave 111
first impl: hull-local shield ripple;
recoil/marks consume. Wave 114 scrape punch first impl
(`docs/Fx01RemainingScrapeDesign.md`).
Wave 114 muzzle leftover CONSUME
(`docs/Fx01RemainingMuzzleDesign.md`).
Remaining FX leftover CONSUME Wave 123
(`docs/Fx02RemainingFxDesign.md`):
named serial none.
**Player problem:** Weapon effects look weak and hits do not feel impactful.  
**Likely areas:** combat rendering, projectile and beam effects, shields, ship
damage, camera feedback, audio, teardown/performance tests.

### FX-01 — Impactful weapons

**Status:** First pass DONE (Wave 54). Recoil + pooled scorch marks
landed Wave 59. Marks park on a kill shot so wrecks stay clean.
Remaining hull-local shield ripple brief Wave 110
(`docs/Fx01RemainingDesign.md`); first impl
Wave 111. Remaining scrape punch first impl
Wave 114 (`docs/Fx01RemainingScrapeDesign.md`).
Muzzle leftover CONSUME Wave 114
(`docs/Fx01RemainingMuzzleDesign.md`).
Remaining FX leftover CONSUME Wave 123
(`docs/Fx02RemainingFxDesign.md`).

Use the full feedback stack where appropriate:

- stronger muzzle flashes;
- readable projectiles and beams;
- shield ripples;
- hull sparks and debris;
- restrained camera shake;
- strong weapon and impact sounds;
- visible recoil where the weapon/hull supports it;
- persistent damage marks where technically and visually practical.

### FX-02 — Prioritized audio

**Status:** First pass DONE (Wave 54). Cinematic pass adds varied discharges,
layered shield and hull impacts, delayed breakup, speed-sensitive drive rumble
and distinct mining, engine failure, docking and gate cues.

Prioritize weapon, impact, engine, and warning audio. Do **not** prioritize
music, radio chatter, or station ambience based on current play feedback.

### FX-03 — Destruction aftermath

**Status:** Visual burst DONE (Wave 54). Lasting salvage / cargo / pods
were already staged by `world.js`.

Destroyed ships can leave:

- salvageable debris;
- cargo;
- escape pods.

The aftermath should remain grounded in the ship that was actually destroyed.

**Regression risks to call out:** obscuring aim with particles; excessive camera
shake; frame-time spikes; lingering effects leaking resources; sound fatigue;
damage decals undermining faction materials or living-ship skin.

---

## Initiative POD — Survivors, provenance, rescue, and trafficking

**Status:** POD-01 first pass DONE (Wave 60). POD-02 provenance
fields + no-sale first pass DONE. Trafficking / Gilded sale brief
landed Wave 65 (`docs/Pod02TraffickingDesign.md`). Trafficking
Gilded sale first slice DONE (Wave 66 POD-02).  
**Player opportunity:** Escape pods connect combat aftermath to reputation,
rescue, piracy, and Gilded Chain trade.  
**Likely areas:** pods/cargo records, combat aftermath, station services,
reputation, legality, save data.

### POD-01 — Rescue

**Status:** first pass DONE (Wave 60). Scoop + matching-faction
Return on dock home / People. `other` +4 standing, `playerKill` +1.
Issue #273 adds the employer-dock prisoner outlet: the dock that posted a
local hunt takes the player-killed crew of its dead or captured pirate quarry
at 60 UU and +1 employer standing a head through a click-only People action
(no new digit), and the People line now names the own-dock, employer and
Gilded-fence outlets.

- Scoop escape-pod survivors.
- Return them to a station belonging to their faction to gain reputation.

### POD-02 — Provenance-aware sale

**Status:** DONE (Wave 66). Provenance fields persist. Gilded
People Digit 7 sells eligible lots after Confirm transfer
(160 UU recovered / 240 UU playerKill). Market cannot sell
people. `priceOf('survivor')` stays 0. Return stays. Tone
frozen in `docs/Pod02TraffickingDesign.md` (Wave 65).

- Pods remember the survivors' faction and whether the player destroyed their
  ship or merely recovered them from an incident caused by someone else.
- Selling survivors from a ship the player destroyed harms standing with their
  faction.
- Selling survivors merely recovered from a pirate or other battle causes no
  victim-faction penalty.
- Recovered survivors can be sold through a black market or directly to the
  Gilded Chain as slaves.

This content needs clear tone and consequence design during grooming; the
wishlist records the requested systemic possibility without yet defining its
narrative presentation.

---

## Initiative EXP — Exploration, information, and data trade

**Status:** first impl DONE (Wave 74; brief Wave 73:
`docs/ExpDataTradeDesign.md`). Wave 82: drop **0.20**,
Archive own **400** / rival **900**, fixer launder **250**.
Unknowables dock leftover CONSUME Wave 121
(`docs/Exp04RemainingDockDesign.md`): live
`veil` / The Quiet / Archive 400/900.  
**Player goal:** Exploration should reveal valuable knowledge, not only places
or ordinary commodities.  
**Likely areas:** mystery, landmarks/anomalies, scanning, contacts, faction
markets, cargo provenance and legality.

### EXP-01 — Discoverable knowledge

Explorers can uncover:

- galactic lore and mysteries;
- faction-specific intelligence valuable to rivals;
- anomalies and derelicts;
- landmarks;
- information from conversations;
- intercepted signals;
- discoveries in distant systems.

The Unknowables and Assembly are especially hungry for information about the
galaxy and one another.

### EXP-02 — Data crystals and data cubes

- Unknowable ships can drop data crystals when destroyed or when jettisoning
  cargo.
- Assembly ships can similarly drop data cubes.
- Both factions sell their own data items legally at their stations.
- Each faction pays highly for the other faction's data, creating a profitable
  two-way trade route.

### EXP-03 — Provenance and laundering

- Legitimately purchased data is legal.
- Data captured from a destroyed ship or stolen is illegal in its faction of
  origin.
- Illegal data can be laundered through suitable contacts or stations for a
  price and become legitimate cargo.

---

## Initiative BIO — Living ships, growth, and Abominations

**Status:** first impl DONE (Wave 72; brief Wave 70:
`docs/BioLivingShipsDesign.md`). Wave 82 graft list
**4000 UU**. Destroy-Abomination Beautiful **+5** (recap
−10 while the player still wears tissue). Wave 86 briefs:
BIO-01 obtain (`docs/Bio01ObtainDesign.md`), BIO-02
training (`docs/Bio02EvolutionDesign.md`), BIO-04
psionics (`docs/Bio04PsionicsDesign.md`). Wave 92 impl:
gift + pirate, Hangar train to heavy, Digit 5 psionic.
BIO-03 motion slice Wave 76; look/bake brief Wave 81;
look/bake impl Wave 95 (keep GLB + GPU). Living yards
sell six classes (Wave 94). Wave 93 names owned-hull
`heavy` → `frigate` train. Seed commodity omitted.
Wave 96 BIO-05 remaining brief
(`docs/Bio05AbominationsDesign.md`). Wave 97 owner close
(`docs/OwnerDecisionsWave97.md`): NPC grafted traffic
**off**; plated overlay **omit**; hangar badge **omit**;
ungraft **forbidden**. Player graft loop stays closed.
Wave 101 BIO-02 remaining career brief
(`docs/Bio02CareerDesign.md`). Wave 104 BIO-06 remaining
brief (`docs/Bio06CadenceDesign.md`); Wave 107 first
impl. Wave 105 BIO-07 brief
(`docs/Bio07BodiesDesign.md`); light + heavy NPC
slices. Wave 106 remaining four classes + bake.
Wave 107 BIO-08 gait brief
(`docs/Bio08LocomotionDesign.md`); first impl
Wave 108.
**Preserve:** The current living player ship is the quality benchmark. Its
organic form, alien skin, and swimming motion that intensifies with speed are
exactly the desired living-ship experience. Future work must not weaken it.  
**Likely areas:** bio progression, origins, ship acquisition and equipment,
Beautiful Ones content, Gilded Chain services, models/animation, reputation.

### BIO-01 — Ways to obtain a living ship

**Status:** yards + origin DONE (Wave 72). Remaining
obtain DONE (Wave 92; brief Wave 86
`docs/Bio01ObtainDesign.md`). Gift `hull_seed_gift` at
Sworn ≥ 50. Pirate seed rate **0.05**. Commodity **omit**
(Wave 93).

A player can obtain a living ship or seed by:

- choosing a Beautiful Ones origin;
- reaching maximum Beautiful Ones standing and receiving a ship seed as a gift;
- rarely pirating a seed from a Beautiful Ones ship;
- purchasing a seed as an extremely expensive commodity.

### BIO-02 — Growth and specialized evolution

**Status:** `bio.growth` scale already ships. Class
training DONE (Wave 92; brief Wave 86
`docs/Bio02EvolutionDesign.md`). Living `light`/`cutter`
→ `heavy` at Beautiful Hangar papers. Debit
`yardPrice('heavy')`. Wave 93 names living `heavy` →
`frigate` (`yardPrice('frigate')`, Trusted 25). Live
Wave 94 yards sell six living keys including frigate
(Wave 86 buy-omit is stale). No new class keys. No new
Digit. Ace / freighter train is the live dest ladder.
Career remaining brief Wave 101
(`docs/Bio02CareerDesign.md`): careers = loadout +
existing keys; kit mutate omit. Wave 102 PR1 labels
on Hangar Offers; Confirm hop stays class keys.

- Living ships can use conventional components.
- Beautiful Ones growth-and-training centers evolve a living ship into larger
  classes for a price.
- Evolution branches into specialized forms rather than following only one
  linear sequence.
- Supported forms should cover combat, mining, trade, exploration, stealth,
  support, and other viable careers.

### BIO-03 — Redesign the Beautiful Ones fleet

**Status:** motion Wave 76. Look/bake Wave 95 (GLB + GPU). Wave 105
light + heavy organic NPC slices. Wave 106 remaining four
classes (ace squid, cutter shark, frigate octopus, freighter
gardenback). Player CPU `makeLivingHull` stays the quality
bar. Anatomy-native gait first impl Wave 108.
Reviewed fleet refresh applied: Glassfin Light, Needlewake Ace, Blue Pilgrim
Cutter, Velvet Bastion Heavy, Cathedral Frigate and Orchard Freighter now
use their authored production sculpts at every delivered LOD, with physical
tissue rendering and Cathedral's transmitting sanctuary bell. Player remains
unchanged. Replaces the earlier NPC body plans above; see
`reviews/beautiful-ones/` for the approved studies.

The present Beautiful Ones NPC ships are more organic than conventional ships
but do not capture the magic of the living player ship. Rebuild their visual and
motion language around the player ship benchmark:

- truly organic, alien-looking skins;
- swimming motion responsive to speed;
- class identity through shape and size;
- marine-life *vibes* such as squid, octopus, whale, shark, dolphin, and manta;
- inspiration rather than literal copies of Earth animals.

### BIO-06 — Class-scaled living fin cadence

**Status:** remaining brief Wave 104
(`docs/Bio06CadenceDesign.md`); first impl Wave 107
(`src/game/living-cadence.js`). Light idle 0.5 /
cruise 2.3 honor. Larger living remounts and
Beautiful NPC use class `hzScale` / `sweepScale`.
NPC speed-norm is class cruise. Mixer `timeScale`
untouched.

The larger Beautiful Ones ships currently flap their fins too quickly at high
speed. The result looks frantic and lightweight rather than like a massive
living creature moving with strength.

- Scale fin-stroke cadence progressively by ship class and physical size.
- Small living ships can use quicker, more agile strokes.
- Each larger class should move its fins more slowly and powerfully than the
  class below it, producing a clear gradient across the fleet.
- Large ships should communicate force through deliberate sweeps, stronger
  follow-through, and the movement of their greater mass rather than rapid
  flapping.
- Preserve speed responsiveness within every class: acceleration and high speed
  can intensify the animation, but a large ship's maximum cadence must still
  remain visibly slower than a small ship's.
- Avoid one universal animation-speed multiplier; cadence, sweep strength, and
  body response should be tuned together so the motion remains organic.

**Acceptance direction**

- A side-by-side review of all Beautiful Ones classes at idle, cruise, and high
  speed shows a smooth, monotonic cadence gradient from smallest to largest.
- The largest ships never display the current frantic high-speed flapping.
- Large-ship strokes feel heavier and more powerful without looking sluggish,
  frozen, or disconnected from propulsion.
- Small ships retain their agility and faster living motion.
- The player living ship remains the quality benchmark and is not weakened by
  fleet-wide tuning.
- Reduced-motion behavior and animation performance remain intact.

**Regression risks to call out:** large fins appearing frozen; lowering cadence
without adding enough sweep authority or follow-through; class transitions that
are abrupt instead of graduated; breaking the link between travel speed and
living motion; unintentionally changing the player ship's established feel.

### BIO-07 — Distinct species-inspired living ship bodies

**Status:** remaining brief Wave 105
(`docs/Bio07BodiesDesign.md`). First slices: light +
heavy NPC organic rebake. Wave 106 remaining four
classes + shared foundation + bake. Gait leftover
is BIO-08.

The current three Beautiful Ones ship sizes reuse the same basic model shape.
They should instead represent different ocean-life inspirations while remaining
recognizably part of the same Beautiful Ones lineage.

- Do not create the size range by scaling one shared body up and down.
- Give each class or major size tier a distinct primary silhouette, anatomy, and
  locomotion character inspired by different marine life.
- Draw from squid, octopus, whale, shark, dolphin, manta, and other ocean forms
  without producing literal replicas of Earth animals.
- Match motion to anatomy: fins can sweep, mantle-like bodies can pulse,
  tentacular forms can trail and contract, and massive bodies can undulate with
  slower whole-body force.
- Maintain a coherent shared style through alien skin, biological construction,
  color and bioluminescence language, surface detail, and the established player
  living ship quality bar.
- Shape and motion should communicate both class role and scale before the HUD
  identifies the ship.

**Acceptance direction**

- The three current size tiers are immediately distinguishable from black
  silhouettes alone and are not recognizable as resized copies of one mesh.
- A side-by-side fleet view shows several marine-life inspirations within one
  coherent alien species/culture rather than an unrelated collection of animals.
- Each body's animation feels native to its anatomy and follows BIO-06's size-
  based cadence gradient.
- Surface treatment and animation retain the magic of the current living player
  ship instead of merely adding organic textures to conventional hull shapes.
- Revised bodies preserve their intended class roles, readable scale, targeting
  bounds, collision behavior, LOD quality, and performance budgets.

**Regression risks to call out:** creating a visually incoherent "aquarium";
making Earth species references too literal; changing only appendages while
leaving the same underlying silhouette; losing class readability; mismatched
collision/targeting proxies; weakening the current living player ship to make
the NPC fleet uniform.

### BIO-08 — Anatomy-native living gait

**Status:** remaining brief Wave 107
(`docs/Bio08LocomotionDesign.md`); first impl
Wave 108 (`src/game/living-gait.js`). Light CPU
honor. Beautiful NPC one shader + gait floats.

BIO-06 scales Hz and sweep by class. BIO-07 bodies use four
plans. Live GPU swim is still one spine-and-flap shader.
Gait biases axes per class without retuning the cadence
table and without a universal mixer scale.

### BIO-04 — Psionic weapons

**Status:** DONE (Wave 92; brief Wave 86
`docs/Bio04PsionicsDesign.md`). Digit 5 `WEAPONS.psionic`.
Living, unset `hullKind`, and `grafted: true` only.
Conventional guns stay. Heat only. Unknowables miss.

Living and psionic weapon families remain to be designed. Psionic weapons are
restricted to living ships and Abominations.

### BIO-05 — Abominations

**Status:** player loop DONE (Wave 72 graft; Wave 82
4000 UU and destroy +5). Remaining brief Wave 96
(`docs/Bio05AbominationsDesign.md`). Wave 97 owner close
(`docs/OwnerDecisionsWave97.md`): NPC grafted traffic
**off**; plated overlay **omit**; hangar badge **omit**;
ungraft **forbidden**.

- Gilded Chain stations or shipyards sell grafted living parts.
- Grafts can transform any conventional hull into an Abomination.
- An Abomination is a conventional ship bearing living-ship tissue or parts.
- Owning/flying an Abomination produces immediate enemy standing with the
  Beautiful Ones.
- Destroying an Abomination grants immediate friend standing with the Beautiful
  Ones.

**Regression risks to call out:** weakening the current player-ship animation;
making marine inspiration too literal; conventional components visually
clashing with living tissue; irreversible faction hostility without warning;
growth invalidating installed equipment or cargo.

---

## Explicitly deferred or not currently requested

- General technical debt, architecture, tooling, and developer workflow are not
  wishlist priorities unless they directly block a selected player-experienced
  improvement.
- Music, radio chatter, and station ambience are not current audio priorities.
- Additional onboarding needs are unknown until the owner has more play time.

Necessary implementation support—tests, migrations, performance protection,
security review, and verification—still belongs inside a wave's definition of
done even though it is not itself mined as a player-facing wishlist item.

---

## Open questions for future grooming

**Closed Wave 112** (`docs/OwnerDecisionsWave112.md`).
Live knobs consume. No new family, Digit, SKU, or
persist key. Owner may override after playtest.

- Extra weapon families: **none** (live `WEAPONS` is the set).
- Mount / ammo / power / heat / mass: **four live laws**; no mount power ledger.
- Scanner tiers: **arc only**; core HUD stays ungated; no Mk III.
- Yard inventories: **six live classes**; no seventh class.
- Prices / ranks: **keep** `YARD_LIST_UU` / `MIN_REP` / `RANK_LADDER`.
- Collision curve: **keep** `IMPACT_MIN_SPEED` 8 and `0.35` / u/s.
- Ordinary deadlines: **600 s** for every renewable family.
- First mission family: **mining** (Wave 71 DONE).
- Seeds: hangar hulls (gift / pirate 0.05 / market 40000); not cargo.
- Abomination cleanse: **no**; ungraft forbidden; Confirm is the warning.
- Trafficking: Gilded Digit 7 only; 160 / 240 UU; Market never sells people.

## Interview provenance

This wishlist was initialized from a one-question-at-a-time owner interview on
2026-08-16 and 2026-08-17. It records desired outcomes expressed during that
conversation. When implementation evidence conflicts with an assumption in
this document, preserve the desired outcome and update the assumed mechanism.

- [x] DONE (#174): Plan trading runs using last-seen station SELL prices.
  Market memory, chart readouts and agent parity are implemented on the issue
  branch. [Contract and verification](Issue174PriceMemory.md); ten live checks pass;
  merged in [PR #198](https://github.com/barryrwilson/Rimward/pull/198). No deployment is claimed.

- [x] DONE (#179): Read a market's real costs, caps and temporary prices
  without arithmetic or a refusal. The haul buy-in, the cleared stale bulk
  refusal and the transient event label are implemented on the issue branch;
  finite stock caps were already shown on every row since #91.
  [Contract and verification](Issue179MarketPane.md); independent Codex QA and
  live checks passed. Merged in [PR #199](https://github.com/barryrwilson/Rimward/pull/199); no deployment is claimed.
  **Status 2026-09-15 (#206):** the buy-in line was drawn only on the offered
  `haul-provisions` card, and #206 retires that posting as a duplicate of the
  generated Provisions trade row. The stock caps, the bulk refusal and the event
  label are unaffected; the buy-in guidance is not. The generated trade rows are
  not fronted either and have never stated a buy-in, so the player outcome #179
  wanted here is currently unmet and needs its own issue. `haulBuyInFor` is kept
  intact in `station.js` as the working copy for it.

### Issue #218 — supply-sensitive market fills (implemented; pending independent QA)

Sales now retain surplus above the nominal stock target and lower the next sell
quote. Both surplus and depletion recover toward nominal stock at the existing
saved-simulation-time rate. A linear pressure curve raises buy quotes by up to
50% from full to empty, and lowers sell quotes by up to 50% from nominal to twice
nominal stock. Each side stays anchored at its neutral quote to prevent pumping
resale prices by first draining the dock. The same-dock spread remains intact.

Each confirmed order settles at its displayed unit quote; a human bulk intent
keeps that supply quote across its synchronous ordinary-order chunks. Separate
confirmations reprice, while bulk checks for changed external quotes and actual
stock remain active. No new save fields are required. Focused coverage:
`scripts/issue-218-market-pricing-test.mjs`, market liquidity, spread and bulk tests.

### Issue #220 — trader progression target (decision complete)

- [x] Decide the trader curve: **45–60 simulation minutes** from a fresh Freehold
  Greenhand to first freighter affordability. After purchase, use larger
  manifests and route diversification as markets saturate, with working capital
  and actual repairs remaining meaningful choices.
  [Decision and measurement contract](Issue220TraderIncomeCurve.md). Existing
  distance pay, player-funded haul cargo, #218 saturation and #219 arrival
  eligibility must inform any tuning. No new tax, hull, SKU or price increase.
  **The target is selected, not measured as achieved.** Current-baseline campaign
  validation and any resulting bounded tuning remain follow-up scope; this
  checkbox records the decision outcome only.
