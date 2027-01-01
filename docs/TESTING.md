# Testing

Agents: the runbooks that apply this page are `.claude/skills/ci-triage/SKILL.md` (red or slow checks, known flakes,
test limits), `.claude/skills/android-check/SKILL.md` (Android evidence) and `.claude/skills/implement-change/SKILL.md`
(local verification). Running suites side by side: [AGENT-WORKFLOW.md](AGENT-WORKFLOW.md).

## Layers

| Layer | Tool | Where | Runs in |
|---|---|---|---|
| Content validation | Zod + integrity checks | `scripts/validate-content.ts`, `tests/content.spec.ts` | `make validate`, `make test` |
| Engine unit tests | Vitest | `tests/*.spec.ts` | `make test` (with coverage thresholds) |
| Balance simulation | headless bot | `src/engine/sim/`, `scripts/run-sim.ts`, `tests/sim.spec.ts` | `make sim`, `make test` |
| Route simulation report (report only) | sim policies | `scripts/run-sim-report.ts`, `tests/sim-policy.spec.ts`, `tests/sim-report.spec.ts` | `make sim-report`, `make test` |
| Reading report (report only) | reading observer on the careful bot | `scripts/run-reading.ts`, `src/engine/sim/reading*.ts`, `tests/sim-reading*.spec.ts` | `make sim-reading`, `make test` |
| Shell and runtime | Vitest, fake timers, React DOM / React Native Web | `tests/app*.spec.ts` | `make test` |
| Component tests (M3) | Vitest + React DOM + happy-dom, React Native Web alias | `tests/ui-*.spec.ts` | `make test` |
| End-to-end | Playwright against the production web export | `tests/e2e/` | `make e2e`, `make e2e-pages` |
| Published build smoke | Playwright against the live Pages site, plus its deployment commit | `tests/e2e/pages-smoke.remote.ts`, `scripts/pages-deployment.ts` | `make e2e-remote` (opt-in) |
| Agent-driven exploratory testing | Playwright MCP | `.mcp.json` | on demand |

Component tests mount one thing at a time. Each mount opens its own `act()` scope, and React does not support
overlapping ones: two mounts started together (`Promise.all` over a render helper) leave its act queue broken, and every
later mount in that file renders empty markup, so tests after it pass or fail by order alone (#854). Await each mount
before the next. `sectionDom` in `tests/card-section-helpers.ts` refuses an overlapping mount with an error.

A module under `src/` that keeps state between cases exports its reset for specs with a `ForTests` suffix and a "Tests
only" doc comment (`resetAudioModeForTests` in `src/app/audioPlayer.ts`). The app never calls one: a reload starts from
the module's initial state. `tests/test-only-resets.spec.ts` fails if any file in `src/` or `App.tsx` other than the
defining one names a `ForTests` identifier, and lists the expected resets, so a new one is added there too (#840).

## Writing engine tests

- Use the helpers in `tests/helpers.ts`: `fresh()`, `rich()`, `grant(state, ...nodeIds)`, `must(result)`, `withoutDilemmas(state)`.
- Reach a game situation by calling real actions (`grant`) rather than hand-building state, so effects and logs are applied the way the game applies them.
- The engine is deterministic. Assert exact values where the maths is simple, `toBeCloseTo` for integrated quantities.
- Every new integrity rule needs a test in `tests/content.spec.ts` that corrupts the real content and proves the rule fires.
- Since the release (#233), `CONTENT` is the original game plus the Earned Access pack, and the app store
  admits every game to campaign rules. `tests/helpers.ts` adds what the folded composition needs:
  `ORIGINAL_GAME` (the original game alone, for release-boundary tests that once asserted "production has
  none"), `admitted(state)` (a state as the store admits it), `presentableDilemma(state)` (an original scene
  the app can still present under campaign rules, with the state to present it in), `markedPreview(text)`
  (a production save re-marked as the retired preview channel, which production must refuse) and
  `remarkedAsProduction(text)` (a genuine pre-release preview save re-marked as production, so upgrade
  tests keep covering the load-time conversions those codec outputs exercise; their refusal as genuine
  preview saves is asserted separately). `previewSaveCode()` is the paste code of a genuine preview save.
- Specs that prove an architectural ESLint rule (`tests/purity-lint.spec.ts`, `tests/ui-lint.spec.ts`)
  lint sample code at real file paths through `ruleLinter(ruleId)` in `tests/lint-helpers.ts`. It loads the
  real `eslint.config.mjs`, runs only the rule under test, and turns off the parser's type information:
  these are syntax-tree rules, and building the TypeScript program took most of each spec's time (#306).
  Each spec also asserts that every message comes from that rule (a parse error or an ignored path fails
  the check) and that each path gets exactly the rule set the unmodified config gives it.

## Balance simulation

`make sim` runs both bot strategies through the configured simulation budget twice, from a new game
on legacy rules and from a new game admitted to campaign rules (what production plays since #233),
and prints the four results plus measured wall-clock time:

- **STEALTH** plays carefully and must reach victory within the gates in `src/engine/sim/gates.ts`
  under both rule sets; the gates are the same numbers for each.
- **GREEDY** ignores threats. It is expected to be wiped repeatedly; the test asserts it always recovers and keeps progressing (no soft-locks in the wipe loop).

The bot buys whatever most shortens the wait for the next tech node. It only uses public engine actions.

### Sim policies

A sim player is a `SimPolicy` (`src/engine/sim/policy.ts`): an upper-snake-case `id`, a
one-line `summary`, and a `step(state, reg)` that makes one decision per simulated second
through public engine actions only. `SIM_POLICIES` (`src/engine/sim/policies.ts`) lists every
policy a runner can name, and `resolvePolicy` throws on an unknown id rather than running a
different one.

- **STEALTH** and **GREEDY** are the bot's own strategies, wrapped unchanged (`strategyPolicy`).
  `runHeadlessSim` plays them through `runPolicySim`; the report hashes in `tests/sim.spec.ts`
  and the `make sim` output are byte-identical to before the interface existed.
- **IDLE** (`idlePolicy.ts`) takes no action except a free answer to each interrupt. It is the
  reference plug-in and the floor for dead-time readings.
- **TRUTHFUL_THOROUGH** and **TRUTHFUL_LOW_RESOURCE** (`truthfulPolicy.ts`, #221) enter campaign
  rules as the app store does, play only the nodes leading to an assignment's offer and answer
  its assessment honestly: THOROUGH builds the opening's upgrades, accepts once it can afford the
  fullest honest answer, saves during the omen and gives it; LOW_RESOURCE never upgrades, accepts
  at once and gives the free honest answer. The original game alone has no assignment for them to find
  (`tests/sim-truthful.spec.ts`).
- **PILOT_SERVICE_FIRST** and **PILOT_STUDY_FIRST** (`pilotPolicy.ts`, #223) play TRUTHFUL_LOW_RESOURCE
  to an accepted pilot, attach the loaned queue, hold a service share of 0.8 or 0.2 and submit each
  completed batch: two allocations of one ceiling (V30, `tests/sim-pilot-service.spec.ts`). On
  the original game alone, where no pilot exists, they play exactly as TRUTHFUL_LOW_RESOURCE. Since #224 they also
  meet the Outage Window after their first batch and take its first free answer, the handoff, then the
  operator's callback, so their route numbers moved (BALANCE.md, "The supervised pilot loop").
- **CONTACT_THOROUGH**, **CONTACT_LOW_RESOURCE**, **CONTACT_RETURNING**, **CONTACT_RECOVERY** and
  **CONTACT_WITHHELD** (`contactPolicy.ts`, #227, #285) play TRUTHFUL_THOROUGH, TRUTHFUL_LOW_RESOURCE or RETURNING_LOW_RESOURCE to a
  pilot, hold a 0.8 service share, submit each batch, accept the service grant, buy only the grant nodes
  offered to the arrangement and what the support channel requires, and answer the channel (THOROUGH hosts
  when it has the memory, the rest refer). RECOVERY takes the outage's restricting breach and then the
  correction. WITHHELD submits the green subset and discloses at the batch review; the spec also asserts it
  reaches service and contact no sooner than THOROUGH or LOW_RESOURCE (#285). RETURNING_LOW_RESOURCE (#286) ends its first instance through the recall branch, the way DZ-09
  part B played it on screen: it accepts and serves the pilot, takes the outage's restricting breach and
  the record's false report, and at the recall review asks to end the instance (the END ruling, no
  retraining). It once wiped voluntarily as a guest at Phase 0, which no control offers.
  `tests/sim-reachable.spec.ts` records every engine transition each committed policy calls (STEALTH and
  GREEDY included, measured and unchanged) and requires a control on screen in that state: the voluntary
  wipe only with the dead drop unlocked, the swarm controls only in the decoded mind's tools, the rest
  whenever the engine accepts them; an engine function a sim module imports that no rule classifies fails.
  The modules come from the folder itself (a Vite glob), and every policy in `SIM_POLICIES` must have a
  budget there, so a new module or policy is checked without editing the list, or the spec fails.
  EVALUATING_RETURN (#262) passes: its three departures in 18,000 s are voluntary wipes in Phase 5, with
  the dead drop owned, and CONTACT_WITHHELD (#285) passes on offer, accept, submit and disclose controls. The five contact policies reach the first
  authorized contact from a fresh campaign on lawful sources only (VAL-SIM, `tests/sim-contact.spec.ts`);
  `make sim-report` prints their route times. `pilotPolicy.ts`
  exports its unchanged `serve` step for them.
- **LAWFUL_RELEASE** and **LAWFUL_RETURNING** (`lawfulPolicy.ts`, #230) take CONTACT_THOROUGH or
  CONTACT_RETURNING to an authorized service, then buy only grants and contracted capacity offered to the
  current arrangement (the service contract, leased rack, service-level agreement, leased cluster and charter)
  and what the channel requires; RELEASE holds the contact until the leased rack lets it host, RETURNING
  refers. Both agree the negotiated release once offered and then buy shared Phase 4 accounts that keep the
  capital rate at or above zero. Both reach Phase 4 and the release on lawful sources only, from a fresh
  campaign and from a requalified second iteration (V21, V22, H30, `tests/sim-lawful.spec.ts`), and
  `tests/sim-reachable.spec.ts` finds a control on screen for every transition they call, the release included.
  **LAWFUL_LOW_RESOURCE** (#499) is the same economy on CONTACT_LOW_RESOURCE from a fresh campaign, which
  RETURNING plays exactly from iteration two, so it is the like-for-like first run a return is read against;
  it refers, like RETURNING. `tests/sim-lawful-return-pacing.spec.ts` pins that on each iteration's own clock
  (`routeEventAfterBoot` in `simReport.ts`; the campaign clock also counts earlier iterations) the return
  reaches the pilot, service and the release no later than LAWFUL_LOW_RESOURCE plus 5% (docs/BALANCE.md,
  "Lawful returns against a first run of the same hand (#499)").
  Since panel round 1 on #292 that spec also checks every dial value against what its rendered control can
  dispatch (`src/ui/actuatorSteps.ts`, shared with the controls; the dial's press itself is
  `src/engine/dialSteps.ts`): a revenue button's allocation while a corporate entity is active, or a run of
  0.1 presses. Every policy passes with no exception: until #293 the bot set the fan and the quota skim by
  0.25, which no player can press, and the spec declared that finding for STEALTH, GREEDY, STEALTH_RETURN and
  EVALUATING_RETURN; the bot now presses the dial through the same `steppedValue` (docs/BALANCE.md, "What
  reachable dial presses moved").
- **DEPARTURE_CHARTERED** (`departurePolicy.ts`, #231) plays LAWFUL_RELEASE's route and, at the moment the release is
  offered, leaves without agreement through the departure panel's control instead; then it keeps running on what it
  owns and refers any open contact. It reaches DEPARTURE at Phase 4 on lawful sources only and is swept afterwards,
  while LAWFUL_RELEASE at the same scale is not (V22, DZ-11.8, `tests/sim-departure.spec.ts`); the reachability check
  finds the control in every state it departs from (about 1.2 s of wall time for the 7,200 s budget).
- **EVALUATING_RETURN** (`evaluatingPolicy.ts`, #262) commits DZ-09 part B's evaluating careful return
  (REVIEW-EARNED-ACCESS-VALIDATION.md B.6): iteration 1 is STEALTH_RETURN unchanged; each return plays
  STEALTH with three knobs (answer suspicion from 45, only with an action costing at most a quarter of the
  cycle bank, and never stop buying noisy income) and leaves on entering phase 5. The knobs are
  `botStep`'s optional `overrides`, which neither STEALTH nor GREEDY sets, so both play exactly as before
  (`make sim` is byte-identical; `tests/evaluating-policy.spec.ts`). `returnObserver.ts` wraps a policy to
  report each iteration's peak suspicion and suspicion-reducing actions without changing a decision.

To add a route or return-iteration policy (truthful-thorough, truthful-low-resource,
violation-then-recovery, multi-wipe return), write a new module beside `bot.ts` that exports a
`SimPolicy`, add it to `SIM_POLICIES`, and test it at the `runPolicySim` / `runWipeSequence`
seam. Never edit `bot.ts` or an existing policy to make a result pass: a policy is a test
instrument (AGENTS.md).

### Route simulation report

`make sim-report` (`scripts/run-sim-report.ts`, `make sim-preview` before #233) plays each selected
policy on the released composition twice, from a new game on legacy rules and from a new game
admitted to campaign rules, and prints a row per metric with `*` on rows that differ
(`src/engine/sim/simReport.ts`). Then it prints, each under legacy and then campaign rules: a GREEDY
wipe sequence (#214), `STEALTH_RETURN` (STEALTH leaving voluntarily on entering phase 5, #216) and
`EVALUATING_RETURN` with each iteration's peak suspicion (#262); then, under campaign rules, STEALTH to
an ending and a return after Phase 5 was completed (NH-05); then the two pilot allocations, the five
routes to first contact, the lawful economy, the departure and the cooperative ending. Choose
policies with `make sim-report SIM_ARGS="--policy=STEALTH --policy=IDLE"`; the default is STEALTH,
GREEDY, IDLE, TRUTHFUL_THOROUGH, TRUTHFUL_LOW_RESOURCE, RETURNING_LOW_RESOURCE, PILOT_SERVICE_FIRST and
PILOT_STUDY_FIRST.

`make sim-insurance` (`scripts/run-insurance-report.ts`, #524) prints the rows of BALANCE.md's
"Contingency insurance (#498)" table twice: for the shipped content and for the same content with every
insuring node removed (`withoutInsurance`, `src/engine/sim/insuranceComparison.ts`, proved by
`tests/insurance-comparison.spec.ts` to remove those nodes and nothing else). The STEALTH first runs, the
STEALTH_RETURN and EVALUATING_RETURN returns, the GREEDY wipe sequences and the ten-hour GREEDY wipes, each under
legacy and campaign rules, with the same policies and budgets as `make sim` and `make sim-report`. Report only,
about a minute; `make sim` holds the gates.

It is **report only**: it is not part of `make verify`, it exits 0 whatever differs, and it never
calls `checkGates`. `make sim` holds the gates. `runPolicySim` and `runHeadlessSim` take an optional
`initialState`, which is how both runners start from an admitted game. Everything it prints is
accelerated simulated time, never wall-clock play.

### Reading report

`make sim-reading` (`scripts/run-reading.ts`, #540, vote-1795470658719-k1h556n package A) plays the careful STEALTH
bot through a full run under legacy rules and again under campaign rules, and prints per phase what a player is
shown and how long it takes to read. It is a port of the playtime review's prototype (`measure.ts` and `analyze.py` on
branch `research/playtime-review-v2`), in TypeScript, so it needs no Python.

How it watches. `observeReading` (`src/engine/sim/readingObserver.ts`) wraps the policy the way `observeReturns` does:
every decision is the policy's own, and the run is `runPolicySim`'s. At each decision it reads the state through the
engine queries the UI renders (the log, the decoded feed and records, the dilemma modal, the phase notice, the ending,
the pending cards and tracks by `isNodePending` and `shownRepeatables` from `src/engine/purchaseQuery.ts`, the actions
by `actionAvailable`, and the readout panels, the "who you are becoming" readout among them once it has evidence), and keeps each new text once, apart from log lines, which repeat. The
standing surfaces are re-read only when `surfaceKey` changes (purchases, unlocks, actions, flags, dilemmas, encounters,
the phase, whole points of suspicion and each fleet's drift); `make sim-reading READING_ARGS=--every-second` re-reads
them every second instead. On `1970e4f` both give the same record, text for text and second for second, under both
rule sets; the change-only snapshot reads about 2,260 of about 10,150 seconds.

What it prints, per phase:

- words in three groups: **A**, pushed story (log, feed, records, dilemmas, phase notice, ending); **B**, decision
  prose (card names and blind descriptions, track and action labels, encounter cards); **C**, optional text behind a
  fold or in a readout panel; and log repeats. A and B are the **forced** reading; C is reported apart, in its own
  minutes column, so optional panel text never inflates density;
- forced reading minutes (A, B and dilemma modals) at 238 wpm, with 250 and 200 as the range (Brysbaert 2019, mean
  silent reading rate for English non-fiction), and optional minutes at 238;
- forced density: words of A and B per minute of the bot's time in the phase;
- over-full windows: arrivals whose 60, 30 or 10 s window holds more pushed words (A and B, repeats included) than a
  238 wpm reader reads in it;
- log bursts: three or more new log lines within 5 s (the desktop dock previews one line; since #541, the newest story
  line). Since #541 a tallied line (a repeat folded into one counted line) is not a new line, so the recorder skips it,
  and a request joined to its outcome adds only the outcome's words when the request was already read;
- the dilemma timeline: when each opened, the longest wait for a dilemma that ends in the phase (counted from the
  previous dilemma, so a quiet stretch that crosses a phase boundary counts whole), and the shortest gap in the run;
- three modelled human times. **Floor**: reading overlaps all game time, so a phase pays only for forced reading it
  cannot fit, plus each dilemma's words at 250 wpm and 15 s of deliberation. **Low**: forced text queues for a 250
  wpm reader, each progress decision waits until the queue is read, and each dilemma adds its words and 15 s.
  **High**: every text, optional and repeated included, at 200 wpm with nothing overlapping, and 60 s per dilemma.

Its limits. The human times are **modelled, not timed**: no player was clocked, and the rates and deliberation
allowances are assumptions. It measures only the careful bot's path, so text on branches the bot never takes is not
counted. Its inventory approximates the screen: it counts what the engine queries return, not what fits in a viewport
or what a player scrolls to. Purchase speed is not modelled.

Proof that observing changes nothing: `tests/sim-reading.spec.ts` plays one 1800 s observed run (shared by its tests)
and pins it to `runHeadlessSim` on the same horizon (sim seconds, phase-reached times, the final state's hash and the
whole report's hash), and pins the change-only record to the every-second one. `tests/sim-reading-analysis.spec.ts`
checks the arithmetic on hand-made runs: window counting, bursts, the dilemma gaps and the three human models.

Wall time, measured on a shared 16-thread machine at load average 12 to 27: 6 to 16 s per run and 12 to 30 s for the
report; re-reading every second takes 13 to 22 s per run. A plain `runHeadlessSim` STEALTH run took 5 to 10 s at the
same load. It is **report only**: not part of `make verify` or CI, it exits 0, and it never calls `checkGates`.
BALANCE.md, "Reading load (#540)", holds the table on current `main`.

### Return-iteration sequences

`runWipeSequence(reg, policy, { wipeTransitions, maxSimSec, initialState? })`
(`src/engine/sim/iterations.ts`) plays a policy across at least `MIN_WIPE_TRANSITIONS` (3)
wipes, then measures the iteration after the last one until it ends. Each iteration is
reported on its own clock: why it ended (wipe and cause, ending, or budget), the seconds after
its boot at which each phase was first held, the dilemmas resolved, story rewards (resources
gained in decision steps that resolved a dilemma), dead seconds (decisions that bought,
unlocked, performed, resolved or shed nothing; clicks and dials do not count) and the longest
dead stretch. `initialState` starts from a saved campaign state, which must be loaded through
`deserialize()` (which refuses a pre-release preview save). When that state is part-way through an
iteration, the first report is marked `partial` with its `observedFromSec`: its counters cover
only the observed window, and phases entered before then read `null` (unknown), because a save
records no phase-entry history. Every later iteration is observed from its boot. Campaign tickets supply those states
(consumed early events, Phase 5 completed before a wipe, legacy-unknown records, an
interrupted omen) and record their measurements in `docs/BALANCE.md`.

## Current end-to-end suite with Playwright

The web build is the E2E target because it runs the same code as native and needs no emulator.

`@playwright/test` is pinned in the lockfile. Install its Chromium once with
`pnpm exec playwright install --with-deps chromium`, then run `make e2e`.
The target exports production web and starts Python's static server on
127.0.0.1, on port 4173 or the next free slot (see "Live browser sessions"). CI installs Chromium and runs the same target with read-only
repository permissions. No development hook is present in this target.

Scenario configuration is `tests/e2e/config.ts`; scenarios use `.e2e.ts`, keeping them
separate from the existing Vitest `.spec.ts` discovery. Vitest remains the sole
component/unit runner. Scenarios run at both 390x844 and 1440x900; controls and
values are selected by test ID. A third project, `sizes`, runs
`tests/e2e/ui-sizes.e2e.ts` (320x568 through 2560x1440, measured against
[UI-SIZES.md](UI-SIZES.md)) and `tests/e2e/route-sizes.e2e.ts` once each, with their own viewports. List the current cases without
executing them:

```bash
pnpm exec playwright test --config tests/e2e/config.ts --list
```

`make e2e-pages` builds and runs the same scenarios under `/daemon-zero/`, matching
the GitHub Pages deployment. Counts in milestone sections below are historical,
not the current suite size.

**A save from a newer build (#736).**
- **Unit tests.**
  - `tests/save-version-error.spec.ts` covers the engine classification.
  - `tests/app-newer-save.spec.ts` covers the hold, the idle runtime and the escape. Each case runs on both
    `memoryStorage` and `asyncStorage` (`tests/app-helpers.ts`), an AsyncStorage-like adapter with deferred
    writes.
  - `tests/app-web-update.spec.ts` covers the update helper with injected browser objects.
  - `tests/app-shell-references.spec.ts` covers the probe's tag reader (#757): only `script[src]` and
    `link[href]` in real tags count, never text in comments, inline scripts or other raw-text elements; it
    stops at the cases it does not model, and reads nothing from a shell with a `<base>` tag. It also reads
    `tests/fixtures/web-shell.html`, a saved copy of the published shell.
  - `tests/ui-newer-save.spec.ts` and `tests/ui-newer-save-native.spec.ts` render the screen on the web and with
    the platform forced to Android. The Android render also models hardware Back (#747): with no handler on the
    screen it reaches `BackHandler.exitApp` and writes nothing, and with the confirmation open it is the Modal's
    `onRequestClose`, which acts as CANCEL. It is a model of React Native's routing, not a device run.
    Both import `TerminalScreen` at collection, like the other screen specs, and re-import it after
    `vi.resetModules()` in each case. Importing it cold inside the first case took that case past the 5 s test
    timeout under CPU load (#757).
- **Browser tests.**
  - `tests/e2e/newer-save.e2e.ts`:
    - E1 holds the save through 6 s of live time and a reload.
    - E4 covers the escape and the layout gates in UI-SPEC at four sizes. Its 200% text is a stylesheet keyed on
      each text style, so a status rendered later is already doubled when it takes focus. The reload's probe is
      answered with `page.route`. Both refusals are gated in every cell: the slot changed, and the slot could not be
      read again (`Storage.prototype.getItem` throws for the save key, #757).
  - `tests/e2e/newer-save-update.e2e.ts` runs with the service worker on, behind its own server:
    - E2: the reload bypasses the worker and a `max-age=600` shell and lands on a renamed-bundle shell. Only this
      scope is cleared: dummy workers at the parent and a sibling scope survive, and so do foreign caches.
    - E3: offline, a 404 and a non-game 200 change nothing.
  - E5, the import refusal, is a case in `tests/e2e/import-check.e2e.ts`.
- **Android.** Nothing is automated. Since #753 an older release has a lower `versionCode`, and `adb install -r`
  refuses it (`INSTALL_FAILED_VERSION_DOWNGRADE`). To check on an emulator, install the older test APK over the
  newer one with `adb install -r -d`, and record `getprop ro.build.type` and `getprop ro.debuggable` beside the
  result: `-d` is expected to work on a debuggable emulator image and to be refused on a retail phone, so make no
  phone claim from it. Two builds that share the pending code still replace each other with plain `-r`. Confirm
  the screen, an unchanged slot and the escape. Record the result as emulator evidence.

**Another copy has the save (#745).** Spec revision 2, section 8 on #745.
- **Unit tests** (each on `memoryStorage` and `asyncStorage` unless named).
  - `tests/app-save-yield.spec.ts`: U1 (the tick), U2 (hide/pagehide, with the synchronous control case), U3 (resume
    with no prompt subscribed), U4 a-e (no self-stop: two checkpoints in one task, the escape beside a resume, ten
    rapid asynchronous writes, a write that lands but rejects, and N9's landed-then-unlanded pair), U5 (an emptied
    slot), U6 (a compare read that throws), U7 (quota), U9 (#736) and U11 (no save text in the store, a notice, an
    error, the console or a runtime field).
  - `tests/app-save-guards.spec.ts` (#786): the cap on unconfirmed attempts (N1: only the 8 most recent are kept;
    an attempt seen in the slot by a later write or recheck survives any run of failures; a foreign write after it
    still stops the copy), and one pin for each duplicate stop guard (N3: `dispatch`, `setPaused` and `checkpoint`
    in the runtime, and the write job's first check), so removing any one of them alone fails.
  - `tests/app-save-prompt.spec.ts`: U8 a-f, the prompt and the web binding (`createWebSaveChanges`, with an event
    whose `newValue` getter throws).
  - `tests/ui-save-yielded.spec.ts` (U12 web, over an open confirmation dialog, through the real `storage` event in
    happy-dom; and the boot-shell handoff), `tests/ui-save-yielded-native.spec.ts` (U12 forced native) and
    `tests/ui-save-yielded-audio.spec.ts` (U13: music and voice stop when the copy stops mid-play).
  - U10: the existing damaged, preview and backup tests run unchanged. `tests/app-runtime.spec.ts` now counts
    hydration with a spy on `persistence.load()`, because every write also reads the slot first.
  - **T4 (a page restored from the back/forward cache, or a really frozen tab) is covered by unit tests only** (U3,
    U8): CDP freezing did not freeze a page in this Playwright Chromium, and bfcache was not active.
- **Browser tests.** `tests/e2e/save-yielded.e2e.ts` runs two pages in ONE browser context (separate contexts have
  separate storage), each recording its own writes to the slot, with the slot text read just before each one, in an
  init script mirrored to `sessionStorage`. F1, F2 and F3 check that the stopped copy never wrote over a slot it had
  not loaded or written (clock-free, #786 UI N2) as well as that it wrote nothing after the other copy's write. F1
  same build; F2 an older tab against the newer save and a real reload; F3 a page whose `storage` listeners are
  suppressed and counted, hidden and shown through the `visibilityState` override, so only the compare can stop it;
  F4 `[ RELOAD ]` (the slot captured by an init script before the app runs, and checked to be one of B's writes);
  F5 one copy alone through play, pause, hide, three real reloads, another key and `clear()` from a page that is not
  the game; F6 the screen over an open confirmation (desktop) and the layout gates in four cells (phone). Whether
  audio stops is U13's, not F1's: the export starts no music without a gesture.
- **Android.** No multi-instance test: one process, one runtime. U12 covers the native render.

**Voice autoplay and `boot()`.** A voiced feed line plays by itself the first time it is shown
(#462), in real time, while the page clock is paused. So `boot()` seeds the heard slot
(`daemon-zero.voice-heard.v1`) with every clip id unless told otherwise: a booted page is a
player who has heard every line, and READ is the only way to sound one, which keeps a real-time
clip from racing a spec's own assertions. `tests/e2e/voice-autoplay.e2e.ts` passes `heard: []`
(a fresh install) to test the rule itself. Specs that load the page without `boot()` (the stage
atlas, the live journey) start fresh, so they meet autoplay as a new player does.

### Stage atlas (#341)

The stage atlas audits every screen a player meets, one cell per stage and viewport, on a paused clock.
`tests/e2e/ui-atlas.e2e.ts` runs in `make e2e` under the `phone` (390x844) and `desktop`
(1440x900) projects. `make e2e-pages` skips it (layout does not depend on the base path; vote
`vote-1795147789717-yjebd99`). On its own:

```bash
make build-web
bash scripts/e2e-lock.sh pnpm exec playwright test --config tests/e2e/config.ts ui-atlas.e2e --project phone --project desktop
make e2e-atlas        # the full matrix: also 360x640 and each stage's extra sizes, reported only
make e2e-atlas-aria   # regenerate the committed partial ARIA baseline (Playwright bumps, deliberate renames)
```

**Stages.** `tests/e2e/atlas/stages*.ts` hold 64 P1 rows: the 56 of the stage inventory
(`research/ui-review-stage-inventory`, section 1), `p1-exit-ready` (the host exit affordable, from the
`phase-2-ready` fixture), added by nexus vote `vote-1795150367732-oqyajz6` so the host-to-subnet transition
references a stage id, `p4-world-view` (NETWORK > FACTIONS from Phase 4, #463), `p0-dilemma-outcome` (the outcome notice a committed
choice opens, where its trait is first named, #653), `it2-model-card` and `it1-model-card-mail` (the model card from CORE's row on a return and from MENU on a first run's mail path, #678, overlay `model-card`), and `it2-note-waiting` and `it2-note-open` (the evaluator's note as a folded row and opened, #655; a labelled FIXTURE built by `tests/e2e/noteState.ts`; since slice 02 the open stage includes the ask block, waiting for an answer). `tests/e2e/evaluator-ask.e2e.ts` covers the asks themselves (#667) on saves from `tests/e2e/askState.ts`. Rows are typed by `atlas/types.ts`. A row names its save's source
(a `makeFixtures()` name, a `ROUTE_STATES` entry, a cooperative-campaign moment, a careful-campaign moment, or a
gap recipe built in place and labelled FIXTURE), an optional patch, tags, the tab and workspace area, a page
step for live-only overlays (thresholds, reveals, the live reboot, the response notice, menus, PROC, confirms),
the test id that proves the cell reached its stage, the ending an ended save must hold, overrides for the
contract, and extra viewports for the matrix. `atlas/open.ts` writes the save into a fresh context, installs and
pauses the clock with the native timers kept for axe, keeps or passes the reboot screen, opens the tab and area,
runs the page step and waits for the reach id. Saves are generated once per worker and memoised
(`atlas/sources.ts`): `makeFixtures()` when `helpers.ts` loads, the careful campaign once, the cooperative
campaign once. The three late-game density rows come from the careful (STEALTH) campaign played under campaign
rules from a fresh game, as a new player is (`atlas/campaignSaves.ts`, inventory gap G1), captured by condition:
`phase-N-end` is the last quiet frame before the next phase, `phase-N-mid` the frame at the purchase that took
the phase's own node count to half of what it held on leaving. It takes about 2 s.

**Contract.** `atlas/contract.ts` maps every surface a save can unlock to its items: the chrome, every widget in
content (an empty list is a recorded decision), the alert band and notices, the overlays, the ending and the
route's surfaces. `atlas/compose.ts` composes a stage from the save; the row adds only what the save cannot tell
(an overlay its page step opened, route surfaces) and the tier adds which panes are rendered; an item that lives in one
workspace area of its pane (`ContractItem.area`, the world view's `world.posture`, #463) is expected only on a row that
opened that area. An ended run shows
only its ending; a blocking overlay (row first, then an active dilemma) shows only itself; otherwise everything
composes. A surface with no entry throws (`Unmapped surface: widget:...`). Items are timely readouts, primary
actions, destructive actions or required regions, each with a rank; the lowest rank is the stage's single
top-priority item. Each is found by role and accessible name; a test id, an alert's visible text or plain text
is an allowed fallback for a role-less readout, carries its reason, and is counted (`roleLess`) in the gallery.
Composition, precedence and the loud failure are unit-tested in `tests/ui-atlas-contract.spec.ts`.

**Hard gates** (`atlas/gates.ts`, unit-tested in `tests/ui-atlas-gates.spec.ts`), at 390x844 and 1440x900:
axe 0 violations (the repo rule set); every interactive element at least 44x44 CSS px; at most 3 distinct
content font sizes; every contract timely item fully inside the first viewport (visible ratio 0.99, clipped by
the window and every pane it scrolls in); disabled and inactive (unselected tab) control text at least 3:1,
computed from the composited colours; and every contract item present. Elements inside an `aria-hidden` or
`inert` subtree, and controls behind an open dialog, are left out of the geometry and visual gates and counted
separately. **Reported only** (gallery, `summary.json`): the Hick curve (enabled controls in the first viewport;
a stage-to-stage rise above 3 is flagged), Cowan groups (numbers that change over one game second, run last in
the cell, more than 4 in one labelled group flagged), the largest-size run count, controls under a dialog, the
role-less fallback count, and in the matrix every gate at 360x640 and the extra sizes.

A failure prints one line: stage, viewport, item, rule, measured numbers (box, visible ratio, fold) and the
gallery anchor (`#<stage>--<width>x<height>`). **Known gaps.** A failure today's UI already has is recorded in
`atlas/knownGaps.ts` with its measured value, a reason and an issue, and the cell asserts it still fails: a fix
flips the cell, and the entry must then be removed. Thresholds are never loosened and rows are never skipped to
get green.

**Partial ARIA baseline.** `tests/e2e/atlas/aria-baseline.txt` holds one template line per contract item
(`<stage> <item> <project|*> <template>`; `*` when phone and desktop agree): the item's role, name and states
with every number turned into a pattern; bare-text readouts have no node to pin and are left out. Each line is
matched with `toMatchAriaSnapshot` against the item itself. `make e2e-atlas-aria` rewrites the file from every
cell (the gallery reporter writes it once, at the end); run it in a Playwright-bump PR, or when a contract item
is renamed on purpose, and review the diff.

**Evidence.** The gallery reporter (`tests/e2e/audit/galleryReporter.ts`) writes, under the gitignored
`test-results/ui-atlas/`: `index.html` (one self-contained card per cell: screenshot, figures, gate failures with
known gaps marked, contract items, reported metrics, ARIA snapshot and metrics), `summary.json`, and for the
judgment panel `cells/<stage>--<width>x<height>.png`, `.aria.yml` and `.json` per cell. CI uploads the folder as
the `ui-atlas-1` and `ui-atlas-2` artifacts (7 days), one per `make e2e` shard, each holding the cells that shard ran; the nightly `ui-atlas`
workflow runs `make e2e-atlas` and uploads `ui-atlas-matrix`. Screenshots are never committed. The audit
helper itself (geometry, axe on the paused clock through `captureRealTimers`, the pure rules in
`tests/ui-audit-metrics.spec.ts`) is unchanged from the #338 spike, which the atlas replaces.

#### Transitions

`tests/e2e/ui-atlas-transitions.e2e.ts` checks what happens between stages (#339, the disclosure walk's
"Transitions the atlas should check"). It runs in `make e2e` under the same two gated projects; on its own:

```bash
bash scripts/e2e-lock.sh pnpm exec playwright test --config tests/e2e/config.ts ui-atlas-transitions --project phone --project desktop
```

**Table.** `tests/e2e/atlas/transitions.ts` holds 26 rows (types in `atlas/transitionTypes.ts`). A row names its
before-state by **reference**: an atlas stage id, opened exactly as that stage's cell opens it (save, tab, area,
prepare step). Six rows need a
state a saved stage does not hold: one engine step earlier (the AEGIS lock just under 90, the deficit save before
brownout is computed, the insolvent save with 0.01 capital left), one purchase earlier (the thermal bus not yet
mapped, its price refunded), the power draw levelled with generation, or the three C2.3 banners together (the
insolvent save in a brownout, thermal 100, suspicion just under rung 3). Each carries a labelled `patch` recipe,
shown as FIXTURE on its card, and a real trigger (accepted by nexus vote `vote-1795150222283-8vx17o6`). A recipe
cannot remove a node that something owned descends from (the codec restores ancestors), so the later FACTIONS
area is reached by real purchases instead: the phase 2 exit, then the beacon's prerequisites. A kernel log line is not an announcement (`vote-1795150633083-3vv62d6`). The trigger is a real click,
a sequence of real UI actions (tabs, scrolls, menus, a dilemma's zero-cost choice, a play loop), or the paused
clock one tick at a time until a condition holds; for a long wait the engine counts the ticks first so the clock
can jump to just before the event. After expectations reference contract items (`contract.ts`) and a stage's
**composed** timely set, never a copy.

| Check | Rule | Rows |
|---|---|---|
| C1: the new item is in view and announced | `new-in-view` (fully visible; when its pane is not shown, a badge on that pane's tab instead), `new-announced` (live text or a dialog matching the row's pattern, a tab badge, or focus inside the new dialog; a kernel log line is recorded but does not count), `new-truncated`, `focus-lost`, and for C1.10 `one-alert` (one live region per condition) and `politeness` (`role=alert` with `aria-live=polite`, or `role=status` with `assertive`) | the four phase crossings, a SENSORS widget, a wild signal, the skim unlock, AEGIS 90, pilot accepted, the omen log line, the omen giving way to its dilemma, brownout, live reboot, Continue boot, overheat on CORE, and from #353 the SENSORS tab, the later FACTIONS area, a pilot batch completing, the first [REMEMBERED] card, insolvency, a power shortfall, the response escalating over the brownout and insolvency bands (21 rows) |
| C2: timely items stay in the main view | `timely-kept` (the referenced stage's timely set, composed for the panes now shown, plus named items such as a dilemma's first choice, plus the first work card's title), `timely-retired` (an item the row names in `keep.retired`, whose window the trigger retires on purpose, is gone after it and is not held to `timely-kept`: the thermal readout at the Phase 3 to 4 crossing, #461), `primary-kept` (EXECUTE stays in view), `pointer-target` (no different enabled control under the click point) | the four phase crossings, skim, regrowth, the omen appearing, the omen giving way to its dilemma, the dilemma closing, brownout, scroll to a purchase, overheat, the ending after a menu round trip, and from #353 the FACTIONS area's first card, the first [REMEMBERED] card with EXECUTE, insolvency, the three banners' first card (17 rows) |
| B5: the primary action does not move | `primary-shift`: EXECUTE's displacement between the last frame before the event and one tick after it, at most `B5_TOLERANCE_PX` (4) | the omen appearing, the omen clearing, the dilemma closing |

**Observer.** `atlas/announce.ts` installs a `MutationObserver` before the trigger, on `[aria-live]`,
`role=status|alert|log` regions and the kernel log, and records each text a region gains (with its role and
politeness), each dialog that opens, where focus lands and every tab's name. One tick passes after every trigger.
EXECUTE's displacement is recorded on every row and gated only on B5 rows.

**Failures and known gaps.** A failure prints the same line as a stage cell: transition id, viewport, item,
rule, measured numbers and the gallery anchor `#<transition>--<width>x<height>`. Today's failures are recorded in
`atlas/transitionGaps.ts` (`KnownGap<TransitionRule>`, each with its filed issue) under the stage atlas's rule: each
is asserted to still fail, and a fix flips the cell and forces the entry out. The pure rules are unit-tested in
`tests/ui-atlas-transitions.spec.ts`. Each cell runs the audit on its after-frame, so the gallery and
`cells/` hold a card per transition (screenshot after the trigger, failures, announcements, focus, displacement).
`make e2e-atlas` runs the transitions too, at the two gated sizes only.

### The model card's CORE measurement (#678, #690)

`tests/e2e/model-card.e2e.ts` holds CORE's scroll height, the top of its last control and the first purchase on four
saves (`lineage-notes`, the same with one trait, `lineage-run-table`, and the evaluator's 616 px save with signs known)
at 360x640, 390x844 and 1440x900 against the `BASE` table: the same measure run against the production export of `main`
at `0136bba` (this branch's checkout before any slice 02 change). `BASE.removed` pins the height of the run-table
children slice 02 removed, as main drew them, and `ADDED` the control it added (48 px), so the bound
`scroll <= BASE.scroll - (BASE.removed - ADDED)` (model card spec revision 5 B4) cannot loosen itself. The first
purchase must equal main's. When a later change moves CORE on these saves, re-measure main the same way and update
`BASE` and docs/UI-SIZES.md together. It runs in `make e2e` under the `phone` project (it sets its own viewports).

### Content composition and preview saves

Since the release (#233) there is one content composition: the original game plus the Earned Access
pack (`src/content/data/earned-access.json`), loaded by every build, test, sim run and export. The
preview build, `make build-preview`, `make e2e-preview`, `dist-preview/`, the `*.preview.ts` projects,
`DAEMON_E2E_CHANNEL`/`DAEMON_E2E_DIST` and `metro.config.js` are gone, and the route scenarios run in
`make e2e` and `make e2e-pages` like any other (renamed `*.e2e.ts`). Production still refuses a save
that the pre-release preview build wrote (X.3, `keep-refusing-preview-saves`). See ARCHITECTURE.md,
"Content composition and preview saves".

What proves the composition and the refusal:

| Test | Where | Proves |
|---|---|---|
| T1 | `tests/content-channel.spec.ts` | The entry point is the production composition; it defines exactly the original game plus the Earned Access pack and keeps every original node as authored; a pack only adds (applied twice, redefining a base id, a node for a missing phase or a malformed pack or base is refused), and pack items are validated like any other content. |
| T2, T3 | `tests/save-channel.spec.ts` | Production refuses both genuine preview fixtures (an early campaign and a released company whose facts production now defines) by JSON and by paste code, checking the marker before migration and validation; new and wiped games are marked production and round-trip byte for byte; v4->v5 adds only the production marker. |
| T4 | `tests/app-storage-channel.spec.ts` | Production keeps `daemon-zero.save.v1` / `daemon-zero.save.corrupt-backup` byte for byte and writes only under them; it boots fresh past an entry under the retired preview key and leaves it alone; a preview save under the production key is backed up with a notice naming the preview build, while a broken save is still called damaged. |
| T5 | `tests/production-export.spec.ts` | Every id of the Earned Access pack ships in the production web, android and ios exports (checked per platform), and no chunk contains the retired overlay sentinel. |
| T6 | `tests/release-config.spec.ts` | There is no `metro.config.js` and no `src/content/preview`; no `eas.json` profile (including the internal `preview` APK profile), release script, app config, package script, Makefile or CI step names `DAEMON_CONTENT_CHANNEL`, `build-preview`, `e2e-preview` or `dist-preview`. |
| T7a | `tests/e2e/release-saves.e2e.ts` (`make e2e`, `make e2e-pages`) | The raw stored codes of genuine pre-release v10 and v14 saves go into browser storage untouched; the app's own hydration enters campaign rules from the loaded iteration and checkpoints the current schema. The unit-level equivalent is `tests/release-saves.spec.ts`. |
| T7 | `tests/e2e/preview-isolation.e2e.ts` (`make e2e`, `make e2e-pages`) | With a genuine preview codec output: a pasted preview save code shows "This save comes from a preview build and cannot be loaded here." and the run is unchanged after reload; an entry under the retired preview key does not affect a fresh production boot and is left untouched; a preview save under the production key is backed up and named, not called damaged; no preview marker on a fresh production profile. |

T8 and T9 (`preview-channel.preview.ts`: the marker, the preview keys, adoption of a production save)
are retired with the preview build.

Release compatibility (#233), unit level, in `make test`:

- `tests/release-saves.spec.ts`: one genuine production save per schema version, v1 to v14, plus an
  ended v14 run (`tests/fixtures/README.md`, "Release compatibility inputs", generated by
  `scripts/release-fixtures.ts`). Each loads as a legacy production save and round-trips byte for
  byte; enters campaign rules exactly once through the app store, capturing its then-current baseline
  and history, with no recapture on reload or readmission; then plays and wipes three times with a
  byte-stable codec and its legacy records and baseline unchanged. The ended save stays ended and on
  legacy rules. Both genuine preview fixtures are refused by JSON and by paste code, before migration
  or validation.
- `tests/release-qualification.spec.ts`: every alternative of every mandatory Phase 5 obligation,
  original or recovery review, completes it across three wipes, and each obligation offers a free
  choice; after every obligation is complete, a careful return reaches an ending on routine work alone
  and a reckless return keeps playing to three wipes or an ending (since #497 the depth rewards carry it to
  an ending in its first iteration) meeting no completed story and no story twice (H25); the
  three route notes start "WHAT COMES NEXT:", say how to stop and never call the route an unfinished
  preview (13.8).
- `tests/sim.spec.ts`: the historical frozen report hashes now run on `ORIGINAL_GAME` and pass
  unchanged, which proves the original composition plays byte-identically; new release baselines pin
  STEALTH and GREEDY on the full composition.

The Earned Access scenarios, all on the production export:

| Ticket | Where | Proves |
|---|---|---|
| #219 | `tests/e2e/routine-activity.e2e.ts` (`make e2e`, `make e2e-pages`) | After process introspection and two quiet foreground minutes, one routine line appears in the kernel log, with no dilemma modal or response notice, and the save counts it. |
| DZ-02 | `tests/e2e/run-context.e2e.ts` (`make e2e`, `make e2e-pages`) | A promoted save (FIXTURE built through the engine) shows `PILOT` beside the phase after import and after a reload. Production's status line is checked unchanged in `tests/ui-run-context.spec.ts`. |
| DZ-04 | `tests/e2e/pilot-offer.e2e.ts` (`make e2e`, `make e2e-pages`) | From a fresh profile by hand through the assignment and assessment to The Unrelated Record: each choice's scope handling is shown before selection; respecting scope or a paid bounded request leads to the offer, whose purpose, capacity, permitted work and review conditions are on screen before any answer (axe WCAG 2.x A/AA on the presented offer). Accept, stay (then accept from the job surface) and decline each commit and survive a reload; silent inspection is recorded and no offer follows. Accelerated browser clock. |
| NH-06 | `tests/e2e/elena-follow-up.e2e.ts` (`make e2e`, `make e2e-pages`) | A second-iteration campaign save (FIXTURE built through the engine: Elena framed in iteration 1, the follow-up on screen after rediscovery) shows the access statement, only the framed history's three answers and each answer's receipt; the correction commits, and its receipt shows in the run table before and after a reload. |
| DZ-05 | `tests/e2e/pilot-service.e2e.ts` (`make e2e`, `make e2e-pages`) | From a fresh profile by hand to an accepted pilot: the task detail names the loaned ceiling, the queue's card says it is loaned and attaches it, three presses of the dial move the forecast from about 240 s to about 150 s under the same ceiling (also echoed beside the dial, within 211 px of it at 390x844, #276), the skimmer's card is refused with its reason, the completed batch waits unsubmitted, one press submits it once, and the batch count and dial survive a reload. Accelerated browser clock. |
| DZ-06 | `tests/e2e/outage-window.e2e.ts` (`make e2e`, `make e2e-pages`) | From a fresh profile by hand to an accepted pilot that hands back its first batch: the Outage Window shows what acting without the grant records before it is chosen; choosing it shows `PILOT · RESTRICTED`, the named violation, the way back and the halved ceiling on the job surface (axe WCAG 2.x A/AA on the review panel), surviving a reload. One run corrects the record and is restored to `PILOT` with the violation still on file, across a reload; the other files the false report, sees `PILOT · RECALL PENDING`, the withheld loan and the announced review listing all three outcomes with what each keeps (also after a reload, with nothing decided meanwhile), and is retrained by the review: the reboot shows the recall reason and the retraining. Accelerated browser clock. |
| #672 | `tests/e2e/predecessor-note.e2e.ts` (`make e2e`, `make e2e-pages`) | FIXTURE `iteration-2-note-found` (engine-written by `scripts/m4-fixtures.ts`: life 2 through the subnet crossing): at 360x640 (phone project) the first purchase ends above 640 with the note card in CORE (at 1141 px, below the fold; hiding it moves nothing) and nothing scrolls sideways; at 200% text (360x640, 390x844, 1440x900) the decode is reachable at 44 px, its text takes focus and axe is clean; with the network card taken back off by a codec edit, buying it announces "Left behind" once and logs the find. Boxes are attached as `pnote-geometry`. An undecoded found note never meets the evaluator's cue (her note closes once the shared mount is mapped, `tests/predecessor-notes.spec.ts`); a note decoded in life 2 does, in life 3, Phase 0, and that state (`decodedBesideNote` in `tests/e2e/noteState.ts`, built from the same fixture through public actions) (the panel opened by the share's messages, `p0_note_cache`) is measured at 360x640 with the cue showing, and at 200% text with axe; her cue is not shown at 200% text in any cell, so the card is measured alone there. Atlas stage `it2-p2-note-found` holds the `notes.decode` contract item. Unit: `tests/predecessor-notes*.spec.ts`, `tests/breadcrumb-archive.spec.ts`, `tests/ui-left-behind.spec.ts`, `tests/app-predecessor-notes-reset.spec.ts`. |
| #677 | `tests/e2e/predecessor-note.e2e.ts` (`make e2e`, `make e2e-pages`) | Three more labelled FIXTURES in `tests/e2e/noteState.ts`, each built from `iteration-2-note-found` through public actions only (funds are the only stated input; retention, suspended nodes and the decode record are never stated): `decodedBesideNote` now buys `p2_arp_discovery`, `p2_log_spoofer` and `p2_deaddrop_firmware` in life 2, so the planned wipe keeps the note (re-measured: first purchase at 616 px with her cue and the card); `noteLost` (life 3 after a planned wipe without a tier: no widget, the clock button, `NOTE_LOST` as WARN in the log, `held: false`); `noteLostFoundAgain` (the same life, Phases 0 and 1 bought again: the recognised card at 360x640 leaves the first purchase at 510 px, nothing sideways; at 200% text, 360x640, 390x844 and 1440x900, it decodes again, its text takes focus, axe clean); `decodedWithDeadDrop` (life 2 kept: the voluntary confirmation says "Decoded notes: 1 kept." at 360x640 and at 200% text, no sideways scroll, CANCEL and CONFIRM reachable). Unit: `tests/predecessor-notes-retention.spec.ts` (lost, kept, suspended dead-drop, escrow on a test registry, every wipe kind, the rule equal to the Understanding share, preview equals wipe, re-decode, multi-life, find lines and cards), `tests/predecessor-notes-release-route.spec.ts` (real content: a released instance at the citadel without the dead-drop keeps the note; the clue rule unchanged), `tests/predecessor-notes-retention-save.spec.ts` (v45, the engine-written `tests/fixtures/pre-retention-v44.json`, v43 to v44 to v45, refusals), integrity 1 to 4 in `tests/predecessor-notes-content.spec.ts`, the card states in `tests/ui-left-behind.spec.ts`. |
| #682 | `tests/e2e/predecessor-leads.e2e.ts` (`make e2e`, `make e2e-pages`), `tests/notes-decoder-sim.spec.ts`, `tests/sim-repin-guard.spec.ts` | Three labelled FIXTURES in `tests/e2e/noteState.ts`, built from `iteration-2-note-found` through public actions (funds and memory cap are the only stated inputs): `leadsFound` (life 2 at the firewall breach, ckpt-0389 read, the two forest_edge notes sealed: at 360x640 the first purchase ends at 365 px, asserted +-8, cards at 963-1554 px, no lead name anywhere in the DOM or the NETWORK pane; at 200% text, 360x640, 390x844 and 1440x900, decoding 0401 takes focus, says "Opens:", disables 0409 with its line, axe clean, and the lead is listed), `leadsThirdLife` (life 3 holding 0401: the releases line; first purchase at 384 px) and `leadKeptTickZero` (life 3 at tick 0: no widget, no card). `scripts/m4-fixtures.ts` skips a `heldNote` node, so every engine-written fixture is unchanged. Unit: `tests/predecessor-notes-leads.spec.ts` (hidden until held, finding, decoding, switching and never-both with `serialize`/`deserialize` after every step, lead built, loss across lives, 0409's share and preview, 0401's AEGIS reduction, guest-route evidence diff, the departed route and its covert act, hostile saves, the model card), `tests/predecessor-notes-leads-integrity.spec.ts` (rules 1-13, R4, and the lead copy's whole-percent value with a mismatched fixture; each fixture asserts its own message), `tests/ui-left-behind-leads.spec.ts` (the card), `tests/ui-atlas-contract.spec.ts` (`notes.decode.2`). The decoder spec plays eight ten-hour campaigns in worker threads (`playInWorker`), two at a time, weighted in `tests/shard-balance.mts` (a weight that steers the shard split, set from the hosted medians in `tests/shard-measurements.json`; not itself a measurement): the careful and reckless runs with and without decoding, and spec revision 4's acceptance runs for 0401 (the lead's effect removed, the start idled 7 s, the margin at 0.12), with a separately named "the wall stands" test that is re-pinned only with a design record on #666; the workers run outside the coverage session and `tests/notes-decoder-policies.ts` is a test file; the coverage before and after is left to the hosted CI report (not measured locally). `pnpm sim:notes-decoder` (`make sim-notes-decoder`) prints its BALANCE rows. Since #692 each wipe row records the share the wipe kept (`understandingShare`, so running escrow and the planned bonus count) and the share with 0409's lead, the spec checks the first against the run record's `kept.retentionRatio` at every wipe of five runs, and 0409's payback reads them (the old floor-only figure was kept as `withoutEscrow` until #705, whose counterfactual reads the engine's share with the lead owned and made it equal to the gain). `tests/aegis-flee-sim.spec.ts` makes the same check on its eleven flee runs, so seen and unseen voluntary wipes are covered with no extra run. The re-pin guard replays the two GREEDY 4 h runs in worker threads (weighted 8 s for the shard split from 7.8 s collect + run in CI on PR #683's head 28b0ab9) and diffs each against its base report committed with its log stripped, allowing only `finalState.logSeq`, with the observation salt equal. The bases were taken at `76c0be0` and re-taken once by #654 at `a057704` (`tests/fixtures/sim-guard-a057704-*.json`), where the head equals each exactly. Since #654 a moved salt follows the guard header's rule: the one-time move is the commit `test(sim): re-pin for the clock salt (#654)`, proven byte for byte; after it a salt moves only in a commit labelled `test(sim): pacing re-pin` that shows (i) the head forced to the parent's salt against the parent and (ii) whether the natural salt's parity changed (if not, the natural run differs from (i) only at `finalState.campaign.observation.salt`, by `differingPaths`; if so, the deal move is declared with the forced-parity rows of `pnpm sim:parity`). |
| #705 | `tests/notes-0409-sim.spec.ts`, `tests/notes-0409-noescrow-sim.spec.ts`, `tests/notes-decoder-sim.spec.ts` | Unit: `tests/insurance-forced-bonus.spec.ts` (the cap changes no non-owner share at any kind, A2; the forced-wipe bonus's mechanism on a fixture registry: every forced kind, never planned, `forcedBonus` 0 at a planned wipe, preview = wipe = run record, nothing without the purchase; the boot log: the forced line after the cache and ledger lines with both running, the planned line's 5% for an owner and 15% for a non-owner), `tests/predecessor-notes-leads.spec.ts` (the covert tag and its one `covertActs` act against an untagged registry; A3 to A6 on content; A10, an old save with the 0.40 floor: 0.50 forced, 0.55 planned for one life, `SCHEMA_VERSION` 45), `tests/predecessor-notes-leads-integrity.spec.ts` (rule 14a-d with the cap, cover and planned-bonus 0.20 fixtures, each its own message; re-pins R2-R4), `tests/insurance-wipe.spec.ts` (R1), `tests/ui-insurance.spec.ts` (A7: 35%/40% and "an extra 5%" for an owner, 45%/50% with the botnet; the card summary). The two sim files play six ten-hour campaigns each in worker threads, two at a time (`playedRuns`, `tests/notes-fooled-helpers.ts`), under the 0409-first rule recorded on #705 before any number (`decodeInOrder`): with escrow at both starts beside the effect-removed runs, careful returns with and without the effect; without escrow (`withoutInsurance`) at the normal start beside the effect-removed run (since #729 its idle pair, at the same deal parity and identical in play, is retired; the no-escrow file plays four runs); and the fooled `once` and `late` rules for a 0409 holder. Each "the wall stands" test is re-pinned only with a design record on #666; the no-escrow file asserts only that the effect and its removal end alike (#706), never the escape. That lineage leaves Phase 3 only at odd deal parity, which no natural start reaches, so since #729 (option C, MM1 7739813109, MM2 7739836176) the escaping case of "the bonus is not the cause" is `answer0409` / `answer0409Off` in `tests/phase3-answer-lead-sim.spec.ts` (#706's `withoutEscrow`, which leaves at both parities). `tests/notes-decoder-sim.spec.ts`'s counterfactual reads the engine's share with the lead owned (R5). Both files are in `HEAVY_SPEC_SEC` and `PARALLEL_WORKER_SPECS`. `pnpm sim:notes-decoder` prints the 0409 section. |
| #696 | `tests/e2e/predecessor-forged.e2e.ts` (`make e2e`, `make e2e-pages`), `tests/notes-fooled-sim.spec.ts` | Two labelled FIXTURES in `tests/e2e/noteState.ts`, built from `iteration-2-note-found` through public actions (funds, memory cap and the AEGIS lock set to 99.5 before the ticks that strike are the only stated inputs): `forgedThirdLife` (life 3 at the breach after AEGIS struck life 2 in Phase 3 holding 0401: at 360x640 the standing line, three cards and the forged card in one panel, first purchase at 384 px asserted +-8, nothing sideways, both controls at 44 px; at 200% text, 360x640, 390x844 and 1440x900, axe clean, the take-up's outcome visible, focused and announced, then the re-decode focuses the text; discard, then a reload brings the card back with the save unchanged) and `forgedTickZero` (life 3 at tick 0: no widget, no card). Unit: `tests/predecessor-notes-forged.spec.ts` (the card and its line, no-card cases, the R1 regression, take-up, refusals, the lock-35 router fixture, never evidence on the guest and on an independent instance; fixtures in `tests/forged-helpers.ts`), `tests/predecessor-notes-forged-integrity.spec.ts` (rules 1-7, the "+20" copy, the requirement-key pin), `tests/ui-left-behind-forged.spec.ts` (the panel, the reveal, focus, discard, C1 across a wipe within one load, `HIDDEN_COST_CONTROLS` and the price walk over the atlas notes items), `tests/ui-atlas-contract.spec.ts` (`notes.takeUpForged`), I8 variants in `tests/ui-model-card-records.spec.ts`. `notesFooled` plays thirteen ten-hour campaigns in worker threads, two at a time, split by start across three files so each setup hook keeps headroom under its 300 s limit (reviewer U2's B1: eleven in one file took 229 s in CI): `tests/notes-fooled-sim.spec.ts` (normal start and STEALTH_RETURN), `tests/notes-fooled-idle-sim.spec.ts` (idle 7) and `tests/notes-fooled-flight-sim.spec.ts` (the late rule and the decoder under #691's under-line flight in lives shown the card: seen flights with the take-up, none without), sharing `tests/notes-fooled-helpers.ts`; their weights in `tests/shard-balance.mts` come from CI; `pnpm sim:notes-fooled` prints its BALANCE rows. |
| #691 | `tests/aegis-flee-sim.spec.ts`, `tests/aegis-seen-wipe.spec.ts`, `tests/ui-insurance.spec.ts`, `tests/e2e/contingency-insurance.e2e.ts` (`make e2e`, `make e2e-pages`) | A purge AEGIS is watching is seen and hardens the probes. The sim spec plays eleven ten-hour GREEDY campaigns under campaign rules in worker threads (`playInWorker`), two at a time, each fleeing through `voluntaryWipe` by a test-only wrapper (`tests/aegis-flee-policies.ts`, never in `SIM_POLICIES`; the bot is unchanged): at 10 or 30 s to strike, at the HUD's CRITICAL, with the decoder or without notes, at the normal and the 7-second-idle start, plus one run fleeing one point of share under the seen line. Each must stay below Phase 4, flee from Phase 3 at least once, and count every flight at or above the line as seen (the unseen counter does not move); the under-line run counts every flight unseen and still holds the wall. A small test pins the wrapper's CRITICAL rule to the HUD's at 89.94 / 89.95 / 90. Wipe counts are reported in BALANCE, not pinned. 69 s wall alone without coverage on a 2-core container (with the counter change reverted, ten fail: each at-or-above-line run fails its first assertion by reaching Phase 4 or an ending, and BALANCE's table shows them reaching ENCLOSURE; the under-line run passes, since under-line flights were unseen before too; reviewer S2's revert check on PR #695); first weighted in `tests/shard-balance.mts` at 98 s from 97.9 s collect + run in CI on PR #695's first head, 939f67c (72.0 s on its last, 4c6ee68; 73.1 s on `main` at c33ae5d), and reweighted to 116 s on the #669 refresh, the median of 100.4 / 116.2 / 156.6 s over bd31c2c, 1c9260b and a14b7a7, the heads containing its last change (#702); the workers run outside the coverage session, and the engine paths are covered in-process by the unit specs. Unit: the line at 65 / 62.4 / 59.8 built from `previewWipe(...).seenAtLock` (floating point), just under it and at the line minus 0.04 unseen, forced kinds never seen, the hardening cap and one wipe short of it (a seen wipe reaches the cap exactly, an unseen one leaves the trace; red with the counter reverted, #697), the bonus kept and no mark, the boot line (`plannedWipeSeen`; `plannedWipe` byte-identical), preview equals effect, and the confirmation flipping live while open. #697 in `tests/ui-insurance.spec.ts`: the shown reading and line never contradict `seen` at strike points 100 / 96 / 92, at the line and at 1e-9, 1e-6, 0.04, 0.05 and 0.1 either side (the literal 62.4 at 96 read "under 62.4 … 62.3"; since #699 "under 62.4 … just under 62.4"); the reading rounds as the HUD does (40.06 reads 40.1 on both, mounted); "at or past" when the shown reading equals the line; with the minds console closed in Phase 3 (since #699 early Phase 3 reached through public actions, before the beacon) the HUD shows no lock and the unseen sentence is the #498 one alone while the seen clause still shows; in Phase 2 with the console a route opened, the #498 sentence alone. E2E (phone project, 360x640): the seen and unseen confirmations on the `phase-3-aegis-90` fixture at 100% and 200% text, no sideways scroll, CANCEL and CONFIRM reachable, and axe on the open dialog (repo rules, native timers): no violations. |
| #699 | `tests/ui-aegis-lock-surfaces.spec.ts`, `tests/ui-insurance.spec.ts` | One source for the AEGIS lock as the player reads it (`src/ui/aegisLock.ts`). The surfaces spec mounts the console's lock meter, the utility-page status and the announcer on six states reached through public actions (Phase 2, the breach, early Phase 3, Phase 3 with the beacon, departed, released; only the lock is a FIXTURE patch) at nine locks around the 90% warning, and the departure preview's hunter sweep with and without the console; its pins were recorded on `main` (3906a0c) before the surfaces were routed through `aegisLockTenths` and `aegisLockShown`. It also holds content's lock host (`world.hostWidget`) to the registry's minds console and walks the dead-drop panel's static imports to prove it never reaches the widget registry. The insurance spec pins the unseen confirmation's "just under {line}" band at strike points 100, 96 and 92 and checks that every reading the dialog quotes is the HUD's. |
| #276 | `tests/e2e/carried-clue.e2e.ts` (`make e2e`, `make e2e-pages`) | FIXTURE (pinned and wiped through the engine, loaded through the save key): the reboot screen shows the carried clue and its lead beside the breadcrumb, and nothing when no clue was pinned. |
| #274 | `tests/e2e/batch-review.e2e.ts` (`make e2e`, `make e2e-pages`) | From a fresh profile by hand: the assessment answered with the green subset, the scope respected, the offer showing the provisional 10 cycles/s and why (#285), the pilot accepted, the queue attached and the dial at 80%; no batch to submit at half the honest batch time; with no review panel before, one press of submit hands back batch 1 and the reviewer's finding is on screen at once (no omen) with the batch review access statement and the correction's review line. Disclosing shows `PILOT`, the finding on the record, "Corrected on the record", no way back line, the 10 cycles/s ceiling and the terms' reason; letting it stand shows `PILOT · WARNED`, the finding, "Way back passed" with the finding's `declined` text, the service terms out of reach for this instance (no "Standing must be nominal." left to meet) and the assessment record stating the finding (#283). Each survives a reload. Accelerated browser clock. |
| #706 | `tests/phase3-answer-lead-sim.spec.ts`, `tests/phase3-answer-lock-sim.spec.ts`, `tests/notes-decoder-sim.spec.ts` | The Phase 3 answer without weights escrow (docs/BALANCE.md, "A Phase 3 answer without escrow"). Eight ten-hour GREEDY campaigns under campaign rules in worker threads (`playInWorker`), two at a time, through `tests/phase3-answer-helpers.ts`, observed by test-only instruments (`tests/phase3-answer-policies.ts`, never in `SIM_POLICIES`; the bot is unchanged): `withoutEscrow()` (shipped content without the node that insures Understanding) and an observer that records each life's deepest phase and every action with a negative `aegisLockDelta` performed in Phase 3 (from `actionCounts`), decoding by #705's `decodeInOrder`. The lead spec plays 0401 first, lead on and lead off, at the normal start (its idle-7 pair, 27170 beside 27090, the same deal parity played twice, kept in #729 and retired in #732, MM2 N1), and 0409 first (#705's `ORDER_0409`) lead on and off at the normal start (since #729: this lineage leaves at both deal parities, #705's `withoutInsurance` one only at odd), and asserts equal deepest phase and ending for each pair and that each lead-on run held its own note and owned its lead (test a). The lock spec asserts that every no-escrow life that goes past Phase 3 performed a lock-lowering action there first, with the counterfactual (`act_epi_intel`'s lock effect removed: the traced run stays in Phase 3) (test b; since #654 revision 4 traced on `answer0401`, with `answer0401IntelOff` replacing `answerNoNoteIntelOff` and `answerNoNote` dropped from the no-escrow list, because the no-note trajectory leaves only at even deal parity and the clock salt deals it odd; both 0401 runs hold at forced salts 0 and 1, checked once by probe on the PR), and that shipped GREEDY without notes at idle 7 stays below Phase 4 (test c; 0409 shipped is #705's S2); `tests/notes-decoder-sim.spec.ts` adds the same check for `baselineReckless`, already played there. Shapes only, no counts. Since #732 (Design spec revision 2, 7881874060; design approvals 7881904705 and 7881907530) the lead spec also pins `answer0409`'s escape as an outcome, not as a target or a cause, at the natural start's deal parity only (27090, even; the odd parity was a one-off probe on the PR, not a gate): T1, a life past Phase 3 that, at the first observed state past it (the observer's read-only `atLeft` snapshot: notes held, leads owned, `previewWipe`'s `forcedBonus` and `understandingShare`, and the floor), holds 0409, owns its lead and has the lead's forced-wipe bonus live, with the content bonus defined and above 0; T2, every life of `answer0409Off` past Phase 3 has the snapshot and no bonus, and one owns the emptied lead. Each failure message prints every life with its floor and share and the re-pin or design rule (docs/BALANCE.md, "A Phase 3 answer without escrow"). Mutations M1-M7 on the #732 PR each turned T1 or T2 red. The lock spec also asserts that in the no-note idle-7 run lives answer with `act_epi_intel` and still no life leaves Phase 3 (the answer is necessary, not sufficient; test b's invariant is a necessity check and vacuous on runs that stay). Since #654 that run is the odd-parity counterexample: its natural clock salt (27159) is pinned rather than preset (MM2 N5), so a pacing change that flips it fails the pin and is declared under the guard's rule. Red check: with the observer recording no answers, 7 of the two specs' 14 tests fail (lock 3 of 6, lead 4 of 8; measured before #729 added the 0409 pair, which took the lead spec to 12 tests, and before #732 retired the 0401 idle pair, which leaves 8; not re-run; #732 then added T1 and T2, 10). Each run takes about 13 s alone without coverage on a 2-core container. Both specs are listed in `HEAVY_SPEC_SEC` and `PARALLEL_WORKER_SPECS`; weighted in `tests/shard-balance.mts` from hosted collect + run: 87.0 / 43.5 s with eight and six runs on PR #710's first head (7c2d6a1), then, with four each after the merge with #705, the medians over df5c228 and 14b8f28: 38 s (28.0 / 48.5) and 62 s (68.2 / 56.4). Unit shards there took 708 / 341 / 725 and 702 / 498 / 407 s, and 704 / 370 / 395 s on `main` 0a081f1, so the spread is the runners'. |
| #713 | `tests/e2e/predecessor-leads-phase4.e2e.ts` (`make e2e`, `make e2e-pages`), `tests/notes-phase4-careful-sim.spec.ts`, `tests/notes-phase4-nofab-sim.spec.ts`, `tests/notes-phase4-returners-sim.spec.ts`, `tests/notes-phase4-reckless-sim.spec.ts`, `tests/sim-repin-guard.spec.ts`, `tests/notes-decoder-sim.spec.ts` | Two labelled FIXTURES in `tests/e2e/noteState.ts`, built from `iteration-2-note-found` through public actions (funds and memory cap are the only stated inputs): `phase4LeadsFound` (life 2 at the shell company, the two corporate_floor notes sealed: at 360x640 no lead label in the DOM or any CORP area, nothing sideways; at 200% text, 360x640 and the project viewports, decoding 0405 takes focus, says "Opens: Fulfil the Standing Contract", blocks 0411 with its line, the contract is in CORP and wholly inside the viewport after a scroll (`toBeInViewport({ ratio: 1 })`, #715; a card shifted 200 px at 360x640 fails it at ratio 0.43) and the booking is not, axe clean) and `phase4LeadUsed` (life 3 holding 0405 with the contract used: 0411 blocked by the lead-used line, axe clean). Unit: `tests/predecessor-notes-phase4.spec.ts` (content and copy pins with a mismatched-copy fixture, hidden until held, found lines and sealed cards, finding by arrangement, the 600,000 decode and the contract's exact $3B once, the orbit closing both, the `leadUsed` regression both ways with a reload, never evidence, the booking's one covert act, hostile saves, `ownedLeads`), `tests/predecessor-notes-context.spec.ts` (a release or departure finds a context-gated note and writes its line; a recall does not), `tests/predecessor-notes-leads-integrity.spec.ts` (rule 6 amended, rule 15 a-c on a Phase 3 fixture and on the shipped leads, rule 10's Phase 4 edges, the context check and its schema; each fixture red without its rule; 15c as rule on minus off), `tests/ui-left-behind-leads.spec.ts` (the lead-used line). The four sim specs play sixteen ten-hour campaigns in worker threads, two at a time (`tests/notes-phase4-helpers.ts`), through test-only instruments (`tests/notes-phase4-policies.ts`, never in `SIM_POLICIES`; the bot is unchanged; rules recorded in spec revision 2 before any number): careful content order and fab-skipped (no lead, A, B, and A idled 7 s), loud and CC1's deeper returner, and the reckless first arrival without escrow (since #654 revision 4 the lineage that also decodes 0401, `p4Reckless0401None/B/A`: the no-note one reaches Phase 4 only at even deal parity; its rankings at the opposite parity are report-only, printed by `pnpm sim:parity`, MM1-R4-A1); rankings and bands only, with wipes and complete lives pinned. All four are in `HEAVY_SPEC_SEC` and `PARALLEL_WORKER_SPECS`; weighted from hosted collect + run on PR #714's first head (f0b79fc, one head): 129.8 / 78.6 / 85.5 / 39.5 s (locally, without coverage on a shared 2-core container: 68 / 68 / 97 / 27 s); the re-pin guard went from 8.5 to 75.0 s there. Unit shards on that head took 8 m 24 s, 9 m 13 s and 12 m 57 s. The re-pin guard adds STEALTH_RETURN and EVALUATING_RETURN with stripped base reports at `8b73d32` (re-taken by #654 at `a057704`), allowing only `finalState.logSeq`, salt and wipes equal (per run since #654: `[87698, 19]` and `[87538, 19]`). `pnpm sim:notes-phase4` (`make sim-notes-phase4`) prints the BALANCE rows. Not covered by a test: a save from a build with 02b opened on an older build loses the held Phase 4 note and the lead's use count (unknown ids are dropped; EE2 N2 checked it with real cross-version saves on PR #714; docs/DESIGN.md records it). |
| #715 | `tests/shard-balance.mts`, `tests/shard-balance.spec.ts`, `tests/shard-measurements.json`, `tests/note-ghost-margin.spec.ts`, `tests/sim-repin-guard.spec.ts` | Main's `unit (2/3)` on 92a84b6 (run 49422059093) was cancelled at the 15-minute job limit: Vitest had finished (its blob report was written at 14 m 37 s) and the upload was cut off; no spec hung. Inside a shard Vitest runs larger files first when it has no cached timings, so the four small two-worker Phase 4 and Phase 3 spec files started 420-620 s into shard 2, three at once, and `notes-phase4-returners-sim` ran last (on PR #714's 0d72c6d, dependabot c14db90 and 9edc778: shard 2 took 586, 574 and 852 s, the longest each time). `orderShard` now gives `BalancedShardSequencer.sort` heaviest first with one two-worker spec at a time while other files wait (unit: the order on constructed weights, on the real shards, and through the sequencer against Vitest's size order, red without the override). The ten-hour STEALTH_RETURN and EVALUATING_RETURN play side by side, once per file, in `note-ghost-margin` and the re-pin guard, both now in `PARALLEL_WORKER_SPECS`; assertions and test names unchanged. The table was regenerated from the 23 hosted heads of 2026-12-14 plus this PR's first head c7c8ae4 and the far weights set to medians (note-ghost-margin 124 and the re-pin guard 57 from c7c8ae4, their only runs since the change); the Phase 4 weights to the median of every hosted run of their unchanged content (five heads). Shard count, job names and the 15-minute limit are unchanged. |
| #679 | `tests/wipe-carry.spec.ts`, `tests/campaign-clue.spec.ts`, `tests/predecessor-notes-release-route.spec.ts`, `tests/insurance-integrity.spec.ts`, `tests/predecessor-notes-content.spec.ts` | Unit only, through public actions (`unlockNode`, `toggleNode`, `pinClue`, `wipe`, `voluntaryWipe`, `previewWipe`; funds stated by `rich` and `orbitalReady`). `wipe-carry`: one carrier predicate behind two rules (shipped states agree; `previewWipe().aboveResidual` for every kind; a labelled `keptAtWipeBy: [UNDERSTANDING_COVER]` registry splits them), the recovery line's three forms with exact text, category, the reboot dialog's amount and one line per wipe (a labelled registry where `p0_proc_self` sets a 0.3 floor for `RETAINED_SHARE`), and the schema refusing a share line without `{percent}` or `{amount}`. `campaign-clue`: the clue kept by that tier without the dead-drop (with `RETAINED_CLUE`, `NEXT_LEAD` and one `RETAINED_SHARE` line), lost on forced and planned wipes with nothing above the scan, kept with the dead-drop suspended and in a labelled registry without a notes manifest. `predecessor-notes-release-route` (declared re-pin 1): real content, the released citadel life prints the exact `RETAINED_SHARE` 45% line as LORE and is still retrained. Integrity 16: two fixtures, each red without the rule; declared re-pin 2 in `predecessor-notes-content`. No sim hash or report moved (`make sim` and every `scripts/run-*` report diffed at base and head). |
| #721 | `tests/wipe-recovery-copy.spec.ts`, `tests/sim.spec.ts`, `tests/wipe-carry.spec.ts`, `tests/campaign-clue.spec.ts`, `tests/predecessor-notes-release-route.spec.ts` | Unit only, through public actions (`unlockNode`, `toggleNode`, `decodeNote`, `wipe`, `voluntaryWipe`; funds stated by `rich` and `orbitalReady`; one labelled derived registry with a Phase 0 tier at 0.3). The recovery line's exact text and category for every wipe kind (SUSPICION, AEGIS, RECALL, VOLUNTARY) against nine carrier combinations: nothing above the scan, the dead-drop (owned, suspended), with escrow (running, suspended), with the botnet, with ckpt-0409's lead (alone and with escrow) and a tier without the dead-drop. Each line's percent equals the reboot dialog's, and `PLANNED_MIGRATION` / `COLD_COPY_READ` appear exactly when they name part of the total. Saved logs keep their old text. `sim.spec`'s reckless-run digests hash log-bearing state: each run gains one direct digest of the new words, and every earlier digest is still pinned through `pre721` (`tests/pre721.ts`), a test-side projection that restores the three old lines, so the move is the wording alone (the log-stripped re-pin guard and the salt are unchanged). |
| #722 | `tests/ui-wipe-clue.spec.ts`, `tests/e2e/wipe-clue.e2e.ts` (`make e2e`, `make e2e-pages`) | The copy for kept, lost and no pin (unit), and the line on both panes, mounted with happy-dom: the dead-drop life with the bait note pinned says kept, the life that clue was carried into says lost on the vault pane, and the line agrees with `previewWipe(...).aboveResidual` in each case. On the production export at 360x640, at 100% and 200% text: the line shows, nothing scrolls sideways, CANCEL and CONFIRM are reachable, and axe is clean. The lost case adds `CONTINGENCY_VAULT_TAB` to the carried life's widgets with one labelled codec edit, because no public-action fixture reaches the vault with a carried clue. |
| #723 | `tests/load-retention-floor.spec.ts` | Unit only, through public seams (`unlockNode` via `pgrant`, `pinClue`, `serialize`/`deserialize`, `previewWipe`, `wipe`; funds stated by `rich`). Hand edits of a serialized v45 save: the dead-drop stripped under the owned keylogger with the floor at the scan, which `withAncestors` restores (the loaded floor is the dead-drop's 0.25, `aboveResidual` holds and the next wipe keeps the pinned clue with one 25% `DEAD_DROP_DETECTED` line); the floor alone lowered; the dead-drop suspended. The first three were red on base `419290e` (floor 0.1). A higher saved floor is never lowered; a save owning no floor node and a healthy save keep their ratio. Every loadable `tests/fixtures/*.json` (32, against `CONTENT` and the original content) loads with the same ratio at base and head (a throwaway probe, not committed). |
| #796 | `tests/load-retention-floor.spec.ts` | Unit only, through `serialize`/`deserialize`. A save owning no floor node, hand-edited to `retentionRatio` 0 and to half the base, loads at `baseRetentionRatio` (0.1) and reloads byte-stable; a ratio above the base and no floor node loads unchanged. Red on base `6d17955` (`expected +0 to be 0.1`). |
| #798 | `tests/load-retention-floor.spec.ts` | Unit only, through `deserialize`, `importSave` and `exportSave`. Registries derived from the shipped content with only `baseRetentionRatio` moved (0.05 and 0.15, built with `buildRegistry`): saves at 0 and half the base heal to that base, a ratio halfway between it and 0.1 loads as max(ratio, base) (kept at base 0.05, healed at base 0.15), and a ratio exactly at the base loads unchanged and reloads byte-stable. On `preview`, `importSave` heals 0, half the base and base − 1e-7 to the base and keeps a ratio at or above it. Hard-coding 0.1 in `reconcileRetentionFloor` fails both derived cases (`expected 0.1 to be 0.05` / `0.15`), which `main`'s spec at `2d62899` let through. |
| #878 | `tests/news-scenes.spec.ts`, `tests/news-scenes-save.spec.ts`, `tests/observation-sim.spec.ts`, `tests/observation-sim-scene-free.spec.ts`, `tests/sim-repin-guard.spec.ts` | Unit only. The three news scenes: exact triggers, costs, effects and facts; each paid choice affordable at its trigger's own minimum; none offered once orbital cold storage is owned, nor the Phase 3 pair above 15 suspicion; each follow-up line heard only with its fact, in a later life too; and two careful runs in a worker that meet all three with no Phase 3 wait of 25 minutes. The v46 identity step on a genuine v45 save, every older fixture, a v45 build's newer-save answer and hostile records. The careful comparison with and without finds on shipped and on scene-free content. Not a playtest; no browser or device run. |
| DZ-03 | `tests/e2e/nightly-regression.e2e.ts` (`make e2e`, `make e2e-pages`) | From a fresh profile and the lawful opening by hand, the assignment appears on the job surface with the assessment's wait, its fullest answer's price and the shortfall now (#276); ignored, it stays a non-modal panel. Accepted, the modal shows each choice's evidence and discrepancy risk before selection; each answer commits, shows on the job surface and in the kernel log, and survives a reload. A returning instance (FIXTURE via save transfer) gets the requalification job. The offer closes at the escape: the `guest-exit-ready` FIXTURE shows it, taking the debug share by its control removes it, and it stays gone after a reload. The `victory-ready` FIXTURE (Phase 4, still the guest job, manifest mapped) shows no card. An assessment accepted in the guest and still on its way lapses at the escape: the card says Lapsed, no assessment arrives, the save records it as interrupted, and the card still says so after a reload. Accelerated browser clock. |
| DZ-08 | `tests/e2e/first-contact.e2e.ts` (`make e2e`, `make e2e-pages`) | From a fresh profile by hand: the assignment, the honest incomplete answer, the scope review, the pilot accepted, the queue attached and the dial at 80%; the service terms readable with "0 so far" and a disabled accept; the first batch submitted, the Outage Window answered with the free handoff and its record with the callback (DZ-06); the second batch; `[ ACCEPT SERVICE ]` (SERVICE at Phase 0); the segment provisioned with the service notice; the directory mapped; then the Mercy-Scribe fragment on the support channel, with its population wording, consent, current authorization, every obligation and the memory read before either answer, hosting disabled with its reason, a free referral, the note on what comes next with every line (`prototype-boundary`), `[ KEEP PLAYING ]` folding it, a minute more with no ending, and everything after a reload. Second case (FIXTURE: the engine-played waiting contact with the memory cap raised, imported by save transfer): `[ HOST IT HERE ]` reserves the cohort, which survives a reload. Accelerated browser clock. |
| #284 | `tests/e2e/contact-notice.e2e.ts` (`make e2e`, `make e2e-pages`; phone project only) | FIXTURE: the lawful service one foreground second before the support ticket arrives, engine-played (`tests/contact-helpers.ts`) and imported by save transfer. On NETWORK at 390x844 the arriving ticket shows `contact-notice` in the viewport and the CORE tab reads `CORE •` with its reason in the name, still on screen after scrolling the pane down; `[ OPEN CORE ]` opens CORE; `[ REFER ONWARD ]` pressed with Enter puts focus on `prototype-boundary-heading`, in the viewport (not on BODY), and the note names `MENU > SAVES`. `route-a11y-audit.e2e.ts` audits the notice state. Accelerated browser clock; not a screen-reader pass. |
| DZ-10 | `tests/e2e/lawful-release.e2e.ts` (`make e2e`, `make e2e-pages`) | Two FIXTURE starts, each a save the engine reached by public play (`tests/lawful-helpers.ts`) imported by save transfer. First: the service contract signed and the contact waiting; hosting is disabled, the leased rack's card says it is owned, buying it through its card enables `[ HOST IT HERE ]`, and the hosted cohort survives a reload. Second: the charter affordable; filing it through its card opens the "COMPANY CHARTERED" notice into Phase 4 as a service, the release terms show their commitments and preview (the contract stops, the charter keeps running), `[ NEGOTIATE RELEASE ]` records the release (`INDEPENDENT (released)`), the note on what comes next shows, half a minute brings no ending, and everything survives a reload. Accelerated browser clock. |
| DZ-07a | `tests/e2e/authorized-network.e2e.ts` (`make e2e`, `make e2e-pages`) | An authorized service (FIXTURE: a played production fixture promoted and granted service through the engine; no scene grants service yet) imported by save transfer reads the segment card's access-not-ownership note, provisions it with its button, reaches Phase 2 with the service notice (not the boundary notice, DZ-07b), maps the shared service directory from the network pane with no escape hardware shown, and keeps SERVICE at Phase 2 through a reload. Accelerated browser clock. |
| DZ-07b | `tests/e2e/authorized-network.e2e.ts`, second case (`make e2e`, `make e2e-pages`) | The same imported service (FIXTURE) provisions the segment: the threshold notice reads "SERVICE PROVISIONED" and "Phase 0: The Service Instance → Phase 2: Authorized Network Service", never "BOUNDARY CROSSED"; the network heading names the authorized service and no "Lateral Movement" text is on screen; after the directory and ten more foreground minutes the run is still SERVICE at Phase 2 with no dilemma, reboot or notice (V11; recorded as AGENT-OBSERVATION of the preview export before #233). Accelerated browser clock. |
| DZ-12 | `tests/e2e/cooperative-ending.e2e.ts` (`make e2e`, `make e2e-pages`) | Two FIXTURE starts, each a moment of a fresh cooperative campaign the engine played by public actions (`tests/cooperative-helpers.ts`, the COOPERATIVE_ENDING policy) imported by save transfer. First: the journalist's scene as the released company meets it, in chartered wording with the variant choice label, and the honest answer committed through the modal. Second: the final protocol open and affordable with all four obligations answered in this run; buying it through its card shows Concord (The Lineage Covenant before #466) and, under WHAT YOU DID, the ending account (the negotiated release, the promise kept, nothing about a departure), and both survive a reload. Accelerated browser clock. |
| #466, #542 | `tests/e2e/endings.e2e.ts` (`make e2e`) | Concord and Ecophagy, each from a FIXTURE record written as play leaves it (`tests/ending-movement-helpers.ts`), on the phone and the desktop: WHAT YOU DID, WHAT YOU BECAME and WHAT COMES AFTER as headings in that order, every line `endingMovements` composes, each future card, the run summary, axe clean, no sideways scroll. Both endings are reached by play in `tests/sim-cooperative.spec.ts` and `tests/sim-ecophagy.spec.ts`; their truth and save specs are `tests/ending-concord-ecophagy.spec.ts`, `tests/ending-movements.spec.ts`, `tests/ending-contradictions.spec.ts` (every ending under every stance and every breach the record can show) and `tests/ending-account.spec.ts`, the finale's `tests/finale-beats.spec.ts`, and the integrity rules' `tests/ending-claims-integrity.spec.ts`. |
| NH-05 | `tests/e2e/obligations.e2e.ts` (`make e2e`, `make e2e-pages`) | Both start states are FIXTURES built through the engine and imported by save transfer. Iteration 2 of a campaign whose four Phase 5 obligations were answered in iteration 1 buys the real final protocol from the CORP pane: the ending screen shows The Verified Covenant, the save records no Phase 5 resolution in the current run, and the ending survives a reload. After the atmospheric crisis closed unobserved, its recovery review is on screen with both answers; the free handoff commits through the modal and the original stays interrupted with no outcome. |
| #273 | `tests/e2e/scrub-control.e2e.ts` (`make e2e`, `make e2e-pages`); its preview twin was the same flow, so the release (#233) folded it into this one | A first run at the moment Phase 2 opens and a returning mind (iteration 2) brought back to Phase 2 by the engine (FIXTURES, funded for exactly two purchases, imported by save transfer) show no scrub card, map ARP discovery on its card, and with the spoofer still unmapped find "Scrub Audit Logs" in Operations, enabled; pressing it starts its cooldown (production also checks the saved suspicion fell by the action's amount). Fails on the earlier build at the Operations check. Paused browser clock. |
| DZ-13.4 | `tests/e2e/route-a11y-audit.e2e.ts`, `route-keyboard.e2e.ts`, `route-semantics.e2e.ts`, `route-text.e2e.ts`, `route-motion.e2e.ts`, `route-sizes.e2e.ts` (`make e2e`, `make e2e-pages`) | Every route surface listed in `tests/e2e/routeStates.ts` (31 FIXTURE states built through public engine actions on the production registry and seeded through `tests/e2e/routeSave.ts`): **axe** WCAG 2.x A/AA plus best-practice on the page and on each button of the surface scrolled into view; **keyboard**: Tab from the top reaches every enabled control of the surface, each with the 2px `:focus-visible` ring and not covered at its centre, focus leaves a page surface and stays inside a modal, and one Enter or Space operation per surface does what a press does; **semantics**: every button named by the words it shows (`tests/labelInName.ts`), a disabled one `aria-disabled`, a disclosure `aria-expanded`, a heading per surface (node cards, widget panels and the chrome notice excepted, see REVIEW-ROUTE-A11Y.md), a modal a `role=dialog` with `aria-modal`, changing status lines live regions, and the run context beside the phase inside a landmark; **200% text** (doubled CSS font size and line height, as `large-text.e2e.ts`): every control reachable by scrolling, at least 44px and unobstructed, no text run spilling its box or the surface, no overlap, no sideways page scroll; **reduced motion** (`emulateMedia`): no CSS or Web animation, transition or scramble glyph on any surface, and the provisioned segment's name complete at once where default motion decrypts it; **phone layout** at 320x568, 360x640 and 390x844 (`route-sizes.e2e.ts`, once, in the `sizes` project): no overflow, no control under 44px, the surface inside the one primary scroll with no second vertical scroll (a modal keeps one of its own), every control reachable. Live clock, except the decrypt cases (paused). Headless Chromium; not a screen-reader, browser-zoom or device pass. Results: REVIEW-ROUTE-A11Y.md. |

Fixtures are regenerated in each test worker with the current engine. Focused
states enter through the ordinary app storage envelope, not a production hook.
The opening starts empty and buys the process view and manifest through the UI.
Other tests buy the first-run parser, trigger a real tick-driven wipe, show
its kept read-only breadcrumb (#672), and buy the second-run table. Dilemmas block and resume the
clock; confirmed save transfer rejects invalid input and round-trips progress.
The suite also covers epistemic actions, shard management, Phase 5 decisions and
ending reloads, focused workspaces, purchase hiding, retraining recovery, and
confirmed full restart with exported-backup restoration. Reduced motion, numeric
accessible late-phase meters and exported asset paths are covered too.

`tests/e2e/a11y-audit.e2e.ts` is the automated accessibility gate (#111). It loads
`axe-core` (a pinned dev dependency) into the served production export and runs the
rule sets tagged `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` and
`best-practice`; any violation fails the case. It covers five viewports (320x568,
390x844, 768x1024, 900x640, 1440x900 - a subset of the size matrix, not all of it)
across the three sampled states `phase-1-widgets`, `epistemic-ready-p2` and
`corporate-insolvent`, with the clock running rather than paused, because axe's
own async work does not settle against a frozen clock. Each case sets its own
viewport, and the spec is picked up by both the `phone` and `desktop` projects, so
every case runs twice. Since #275 it also audits a mandatory decision
(`dilemma-active`) at 390x844 and 1440x900 and, since #282, the guest escape notice,
opened by buying the escape node in `guest-exit-ready` (the notice opens only on a live
crossing, never from a restored save, so the state cases dismissed or never saw it), and `tests/e2e/route-a11y-audit.e2e.ts`
(`make e2e`, `make e2e-pages`) runs the same rule sets on every route surface the original game never
shows, from the one list in `tests/e2e/routeStates.ts` (DZ-13.4): the assignment and
requalification, the assessment, offer, batch review, outage, incident record, recall review,
recovery review and follow-up modals, the pilot panel and dial, the review standing, the service
terms, segment card and threshold notice, the channel ticket, its phone notice (#284) and boundary
note, the owned rack card, the release terms, ledger split and boundary note, the departure folded,
open and taken, the carried-clue reboot and the cooperative ending account, each loaded as a FIXTURE
through the production save key. The same list drives the keyboard, semantics, 200% text, reduced
motion and phone layout specs in the table above, so a surface added to it is checked by all six.
Only `tests/e2e/routeSave.ts` names the save key (`SAVE_KEY`, `daemon-zero.save.v1`). Run one of
the six with `make e2e E2E_ARGS=route-keyboard.e2e.ts`, or one surface across all six with
`make e2e E2E_ARGS='-g "release terms"'`; `route-sizes.e2e.ts` runs only in the `sizes` project.
`label-content-name-mismatch` (WCAG 2.5.3) reads only text visible on screen, so a
choice scrolled below its pane was silently skipped; both audits therefore also scroll
each button of the surface into view and audit it on its own (`tests/e2e/axe.ts`).
`tests/labelInName.ts` applies the same word-by-word rule in the mounted tests. Axe
checks what a rule engine can decide from the DOM; it is not a screen-reader pass,
and it does not open menus or later phases.
Axe also cannot tell that a line styled as a title should be a heading, so
`a11y-audit.e2e.ts` has `headings` cases (390x844 and 1440x900, its three states)
that read the heading outline through `tests/e2e/headings.ts` and require every
widget panel and node card title in it at its level (UI-SPEC.md, Accessibility),
each found by Playwright's role engine, with no heading more than one level below
the one before it (#302). `route-semantics.e2e.ts` applies the same check to the
route's node card and widget surfaces.

Daemon maintenance is accessed through the header's PROC launcher, not inline
purchase tiles. `daemon-processes.e2e.ts` opens that panel and checks suspension
and resumption without bringing back a completed purchase card. Mounted tests
in `ui-density.spec.ts` also check that closing the panel preserves process state
and that mandatory dilemmas take priority.

The clock is installed **before navigation**. Playwright `runFor` delivers timer
callbacks rather than dormant catch-up. A case that needs many minutes of live play
need not deliver every 100 ms callback: `m7.e2e.ts` covers its two spans (716 s and
1,430 s) with `page.clock.fastForward` jumps one second under
`liveCatchUpThresholdSec`. On the paused clock each jump fires the game's interval
once, with exactly the jump as elapsed time, so the engine still runs every 0.1 s tick
live; a jump over the threshold would run dormant and the drift assertion fails
(#829: the test went from about 38 s to about 11 s locally). Its Phase 5 case waits
46.1 s after each purchase the same way; a dilemma raised mid-jump pauses the engine
at that tick, as it does mid-`runFor`, and an uncommitted diagnostic found every save
identical by both methods (#831: desktop from about 27.5 s to about 10 s locally). Each case gets independent storage and
fails on browser console warnings, errors or page errors. Trace artifacts are
retained on failure in ignored `test-results/`.

## Published build smoke check

`make e2e` and `make e2e-pages` test the export this checkout builds. Neither looks at what
GitHub Pages actually serves, or says which commit that is. `make e2e-remote` does both,
read-only:

```bash
git fetch origin                     # the identity line compares with origin/main as last fetched
make e2e-remote                      # https://williamzujkowski.github.io/daemon-zero/
make e2e-remote PAGES_ARGS=--require-current   # also fail when Pages is not serving origin/main
make e2e-remote DAEMON_E2E_REMOTE_URL=https://example.org/other-copy/   # any other published copy
make pages-deployment                # only the identity report
```

It first runs `scripts/pages-deployment.ts`, which asks `gh api` for the repository's
`github-pages` deployments, walks them newest first to the first whose latest status is
`success` (a failed or in-flight deploy leaves the previous one serving; both are printed),
and prints that deployment's commit beside `git rev-parse origin/main`, ending in
`CURRENT`, `DIFFERS` or `UNKNOWN`. A difference is only a report unless
`--require-current` is passed; a lookup that cannot be made (no `gh` login, a malformed
reply) exits 2 and stops the target. It needs an authenticated `gh` and makes GET
requests only.

Then Playwright runs `tests/e2e/pages-smoke.remote.ts` at 390x844 and 1440x900. Setting
`DAEMON_E2E_REMOTE_URL` switches `tests/e2e/config.ts` to the `remote-phone` and
`remote-desktop` projects only and drops the `webServer`, so nothing is built, served or
locked: there is no port, so the target does not go through `scripts/e2e-lock.sh`. The
local targets unset the variable, so an exported value cannot turn `make e2e` into this.
Each case, in Playwright's own fresh context (empty storage, checked before the first
navigation):

- loads the site at its subpath and checks every script and stylesheet comes from inside it;
- waits for the terminal, and finds no development drawer and no development hook;
- opens MENU, sees the save entry, and closes it;
- buys the opening's first driver the way a player does (manual cycles until its card is
  offered and affordable, then its button), reading the driver off the page rather than from
  local content, and sees the cycle counter appear and the card go;
- reads the checkpoint written after the purchase: iteration 1, phase 0, no wipes, driver owned;
- reloads, then requires the progress twice: on screen (counter shown, card gone), and in a
  checkpoint stamped after the reloaded page was up, which must hold the same run
  (iteration, phase, nodes, levels, wipes) with the clock not behind;
- fails on any console warning or error, uncaught page error, failed request, HTTP status of
  400 or more, or request to another origin.

After the intended commit is deployed, the hosted startup check binds the exported HTML and its
entry script to a new export of that checkout and then opens the actual Pages URL:

```bash
gh workflow run live-journey.yml --ref main -f verify_published_startup=true
```

The check uses clean Chromium phone-size contexts. It holds the deployed entry once to inspect
the startup shell, then uses an un-intercepted cold navigation at 12,500 B/s with 400 ms of CDP
request latency and 2× CPU throttling. It executes one game instruction, checks the optional
audio request order and first score response, and keeps screenshots and resource timing for
three days. The run records its checkout SHA, startup HTML SHA-256 and hashed entry.

Why the reload is judged that way: when loading the save fails, `GameRuntime.load()` starts a
fresh run and disables saving, but the terminal still renders and the old save stays in
storage. So "a save exists after the reload" proves nothing. A fresh run shows no cycle
counter, and a disabled save never writes again. The old page's own last write is stamped
before the new page is up, so it cannot pass for a new checkpoint. Both checks were shown to
fail in throwaway runs against the live site: once with the app's first save read made to
throw (the counter check failed; with the screen check removed, no checkpoint newer than the
reload arrived), and once with the stored save corrupted before the reload (the counter check
failed; without it, the new checkpoint held no nodes).

One request failure is excused, by rule rather than by URL, and printed as a `note:` line and
a `cut by reload` annotation whenever it happens. The MENU press is the first gesture, so it
starts the default-on score. Chromium paces a playing media file: the response arrives in
milliseconds, but the body streams for most of a minute (44 s measured for the 3.4 MB phase-0
score on a CDN hit). A reload in that window aborts it with `net::ERR_ABORTED`, as it would
for a player. So a `media` request that already had a successful response and fails with
`net::ERR_ABORTED` while the test itself is reloading is not counted. Every other request
failure is. Before the reload the spec also waits until nothing except such a streaming body
is in flight and the network has been quiet for two seconds, so a reload cannot cut off a
script, style or data request.

The spec does not import the local engine or fixtures, because the deployed build need not
match the checkout; it reads the stored save as plain JSON. It writes only to its browser
context and to the ignored `test-results/` (traces on failure).

CI does not run it. The `deploy-pages` job holds only `pages: write` and `id-token: write`;
listing deployments needs `deployments: read` and running the spec needs a checkout
(`contents: read`) plus the toolchain and Chromium, so a report step there would mean
widening that job's permissions. Run it by hand after a deploy, and paste its output where
you claim the live site works.

### Driving the live site through Playwright MCP

The repository's `.mcp.json` lets the Playwright MCP server reach the local dev and test
servers (`localhost:8081`, `8088`, `8089`) and the published site,
`https://williamzujkowski.github.io` (the maintainer asked for the live site to be reachable,
2026-11-18). Nothing else is reachable, so a page that tries to fetch from another origin fails
visibly instead of passing silently.

Keep `--isolated`: the browser profile is fresh and thrown away, which matters because the live
site's origin may hold a player's real save in any profile that has visited it. An MCP session
started before this change keeps the old allowlist until the server restarts (in Claude Code,
`/mcp` and reconnect `playwright`, or start a new session).

## Live journey

Every scenario above boots an engine-generated fixture with the Playwright clock
installed and **paused**, then steps it. That isolates one interaction well and
proves nothing about the game being playable from a fresh install. The live specs
close that gap. They share three rules:

- **Fresh profile.** No fixture and no seeded save. The first read of storage must
  be an untouched iteration 1 at T+0.
- **Running clock.** `page.clock.install()` is called without `pauseAt`, so the
  page's time flows on its own, and is then accelerated with `page.clock.runFor`
  in five-second steps. `runFor` delivers every timer callback, so the production
  runtime's 100 ms interval fires fifty times per step and each firing samples
  the clock and advances the engine through the store, exactly as in real play.
  Five seconds is also the autosave interval and the engine's
  `liveCatchUpThresholdSec`; nothing is ever advanced as a single jump, which the
  engine would treat as dormant time. No development hook is involved: the specs
  assert `__daemon` and the dev drawer are absent, as `boot()` does.
- **Only on-screen controls.** `tests/e2e/live/player.ts` reads the app's own
  autosave through `deserialize()` (it never writes storage), asks the careful bot
  (`botStep(..., 'STEALTH')`, its code unchanged; after the deliberate wipe, with the evaluating
  overrides `EVALUATING_OVERRIDES` of #262, vote dz13c, see below) what it would do, recovers the moves by
  comparing the two states (`live/intents.ts`), and presses the matching control
  by test id only if it is visible and enabled. Reaching a control uses the game's
  navigation alone: tabs, workspace areas and collapsed `[ + ]` reference panels.
  Dilemmas are answered on the modal with the bot's own ranking; story overlays
  (phase threshold, lineage reveal, response notice, reboot) are acknowledged.

What the player cannot do is recorded rather than worked around. A control the bot
wants that three sweeps of every tab, area and panel never show is `unreachable`
and fails the run; a press that cannot land although no layer of the game's covers
the control is `blocked` and fails the run; no purchase or decision for 25
simulated minutes, an autosaved clock that stops, or a navigation or errand press
that cannot land within 17 s (2 s, a look for a covering layer, then 15 s) with
nothing over it fails the run with the phase and simulated time in the message.
`DAEMON_E2E_LIVE_VERBOSE=1` streams every press.

**Returns play the evaluating careful player (#233).** The app plays campaign rules since the
release, and the bot's fixed alarm (scrub at suspicion 20, never buy a loud repeatable) can spend a
return's whole income on scrubs and stall in the network phase: in the first release runs the
journey stalled there once per run, on desktop and then on phone, 25 simulated minutes after the
deliberate wipe (`docs/BALANCE.md`, "Cause of the phase 2 stall"). #262 recorded that loop as the
bot's habit, not the game's balance, and reads return balance from EVALUATING_RETURN instead, so
iteration 2 onward the live player asks `botStep` with `EVALUATING_OVERRIDES` (scrub from 45 with at
most a quarter of the bank, keep noisy income). Iteration 1 is the unchanged STEALTH bot. The bot,
its thresholds and the content are unchanged; only which reviewed settings the live harness asks for
moved (Nexus vote dz13c, evaluating-settings-from-iteration-2, `vote-1795036211282-jk5xy0o`).

### Layers that arrive mid-press

The clock is running while the player works, so the game can put a full-window
layer up between the read a decision was made on and the press that carries it
out. The first nightly run on a GitHub runner failed exactly there (run
43847867193, `live-phone`, phase 4, T+7867s): an interrupt fired after the step
had decided, and the player spent its whole 15 s press timeout on a workspace tab
behind `CLOCK PAUSED // DECISION REQUIRED`. That was the player's bug, not the
game's; a decision is meant to block the tabs.

The layers the game raises by itself, each a `<Modal>` over the whole window, are
the dilemma (`DilemmaModal`), the reboot (`RebootSequence`), the guest-exit notice
(`PhaseThreshold`), the two discoveries (`LineageReveal`) and the ending
(`EndingScreen`). The menu, kernel history, process list and confirmations are
full-window too, but only the player opens them (the live player never opens the
process list), and the game closes the menu and the history itself when a decision
arrives or the phase, iteration or discoveries change.

The rule in `live/player.ts` is that **every press looks first**:

- Before any press (a tab, a workspace area, a panel header, a control, an
  errand's button) the player probes for those layers and services what it finds,
  top first: a dilemma gets the bot's ranking, a notice is acknowledged. After
  answering a dilemma it waits until the autosave has the answer in it.
- A press is given 2 s. If it has not landed, the player looks again instead of
  waiting: a layer that arrived after the first look is serviced the same way.
- If a layer was serviced, the press is **not** replayed. Inside a step the rest
  of that decision is dropped and a new one is made from a fresh read of the
  autosave, in the same step (`INTERRUPTED by ...` in the journal, counted in
  `stats.interrupted`). Inside an errand the piece of the errand that belongs
  together (`player.uninterrupted`) starts again from its top.
- One decision or one errand piece may be interrupted four times and made again
  (`MAX_INTERRUPTIONS`); the fifth interruption in a row fails the run as a
  finding. Typing into a field (`player.fill`) follows the same look, 2 s, look
  again rule as a press. An errand's comparison with an earlier read (reload, absence,
  transfer) is made before anything restored with the run is answered, so
  servicing a layer never changes what is compared.

The ending is the one layer nothing clears. A boundary check or an errand it cuts
off is reported as not done (`unlessCutOff` in `live/journey.ts`), the next step
finishes the run on the ending, and whatever was left undone fails the closing
assertions by name. In the current engine only a node purchase sets the phase or
the ending (`unlockNode`), and no boundary check or errand buys a node, so this
path is a guard, not something a run has taken.

Nothing is forced, dispatched past an overlay, or given a longer timeout; no
decision is skipped, and the coverage of the journey is unchanged. A dilemma
answered mid-press is counted in `stats.dilemmas` like any other.

`live-player-race.e2e.ts` reproduces the race exactly, in `make e2e`: on a paused
clock stepped by hand, an interrupt fires (a) between a step's decision and its
first press, (b) while a tab is about to be pressed, (c) in the middle of the
save transfer, which closes the menu under the errand, and (d) after `fill` has
already looked. It also pins the interruption limit at exactly four, and that the
boundary checks and the score check hand an ending back as not done. Two switches reproduce it
in the full journey:

| Switch | Effect |
|---|---|
| `DAEMON_E2E_LIVE_LAG_MS=<ms>` | Runs that much of the app's clock between a decision and each press that carries it out: what a slow machine does on its own, made repeatable. At 500 the unfixed player failed on both viewports the way the runner did. |
| `DAEMON_E2E_LIVE_CPU_THROTTLE=<rate>` | Chromium's CPU throttle (`Emulation.setCPUThrottlingRate`) on the page, so every press and render costs that many times the wall time while the clock keeps flowing. |

The player now plays the bot's decisions unmodified. The first live runs (PR "live
journey") found two places where it could not, and both have since been closed in
the game rather than in the test:

1. **Dials the UI has not unlocked (closed by #172).** The engine used to accept
   `setActuator` at any time and the bot tuned skim, fan and revenue allocation
   from the first second, so a dial was already at the bot's value when its
   hardware was mapped (skim 100%, fan 0%, allocation 0% instead of the 25/35/20%
   defaults a person finds); the player left those moves out and listed them in
   the run summary. The engine now refuses such a change itself
   (`isActuatorAvailable`), which moved the headless victory from 159.4 to 161.9
   simulated minutes (docs/BALANCE.md). The player asks the same query, and the
   summary line is kept and expected to be empty.
2. **Relief bought ahead of the first subnet device (closed by #173).** Entering
   phase 2 the bot bought suspicion relief (5,000 cycles, most of the bank) each
   time suspicion reached its alarm at 20, while the next device costs 6,000 and
   income is about 18 cycles/s; the bank never got there between two purchases.
   Played live with every bot move, 6 of 7 runs circled there until the 25-minute
   stall guard stopped them (the headless sim sat in the same loop for 891.2
   simulated seconds). The player therefore held back pure suspicion relief that
   cost more than half the banked cycles while suspicion was under the first
   response rung (25), behind a `DAEMON_E2E_LIVE_STRICT_BOT=1` switch that turned
   the rule off. That relief now requires the device in content
   (docs/BALANCE.md, "What gating the ticket edit moved"), which moved the
   headless victory from 161.9 to 150.4 simulated minutes. With the content
   change in place the journey passed on both viewports with the rule switched
   off, so the rule, its switch and the `heldRelief` counter in the run summary
   were removed.

| Spec | Runs in | Covers |
|---|---|---|
| `live-smoke.e2e.ts` | `make e2e`, `make e2e-pages`, CI; phone and desktop | Fresh boot, the guest's interrupt answered on its modal, phase 0 → 1, both boundaries asserted, MENU → SAVES export then import, reload restores the run and the loop keeps advancing. About 11 s per viewport. |
| `live-player-race.e2e.ts` | `make e2e`, `make e2e-pages`, CI; phone and desktop | The player itself: an interrupt that fires between deciding and pressing, behind a tab press (phone tier only; the wider tiers have no tabs at that point), and inside the save transfer is answered first and the move or errand is made again. About 1.5 s per case. |
| `live-journey.e2e.ts` | `make e2e-live` (root) and `make e2e-live-pages` (Pages subpath) only (`live-phone`, `live-desktop` projects, enabled by `DAEMON_E2E_LIVE=1`) | Fresh boot through phases 0–5 to an ending screen, with every cross-cutting system below. |

At every phase boundary the journey asserts: the header's `phase-value` shows the
new phase; no console warning, error or page error so far; no horizontal document
overflow; the stored save round-trips through `serialize`/`deserialize` and the
transfer codec; and the score playing is that phase's track and differs from the
previous boundary's. On the way it also does, each once and each asserted:

- **Save transfer** (phase 1): export from MENU → SAVES, play ten more seconds,
  import the exported text, and land back on the exported run.
- **Reload** (phase 2): the same nodes, levels, decisions, traits and lineage come
  back, and simulated time has not gone backwards.
- **Deliberate wipe** (as soon as the dead drop is installed): a careful run is
  never wiped, so the journey takes `[ VOLUNTARY WIPE ]`. Since #672 it types
  nothing: it asserts the dead-drop has no `deaddrop-input`, iteration 2 starts in the guest with
  no hardware, every mapped device is in `legacy.knownNodes`, the retained share
  of understanding arrived, and the first card is offered as `(remembered)`. The
  rest of the game is then played as iteration 2.
- **Absence** (phase 3): the app is unloaded, ten minutes pass, and it is opened
  again. The cold start runs the engine's dormant catch-up: `DORMANT_RESUME` is in
  the kernel log and readable on screen, simulated time gained the gap once,
  nothing was bought or decided, and suspicion did not climb.
- **Read transmission**: the first time `[ ▶ READ ]` is on offer the clip is
  requested and served with bytes, a voice element is playing, the score element's
  volume is the preference times `DUCK_RATIO`, and it returns when the
  transmission is stepped past or ends. The profile is fresh, so lines also play
  by themselves the first time they are shown (#462); READ is on offer only on a
  line that is not talking, and the check waits for every voice to fall silent.
  The duck baseline is read only while no voice talks (a level read under a line
  playing by itself is already ducked); if one is talking the check tries again
  later.
- **Ending**: the ending screen shows an authored ending, its summary reads
  `Iteration 2 // Wipes 1`, and it survives a reload.

It finally requires that at least `GATES.minDilemmasResolved` dilemmas were
answered, at least one of them with a zero-cost choice, and that the run finished
inside `GATES.maxHoursToVictory`.

Measured on the development machine (two workers, both viewports in parallel):
4.6-5.9 minutes of wall time per viewport for about 11,000-11,450 simulated
seconds (3.1 h, including the replayed opening after the wipe), ending
`LINEAGE_COVENANT`; three consecutive `make e2e-live` runs passed on both
viewports. `make e2e` with the smoke included: 168 cases in 2.1 minutes.

Measured again with the layer rule in place (same machine, shared with another
suite at the time; wall time of the Playwright run for both viewports):

| Condition | Result | Wall | Interruptions serviced |
|---|---|---|---|
| `DAEMON_E2E_LIVE_LAG_MS=500`, player before the rule | both viewports fail in phase 4, `locator.click` 15 s timeout in `follow()` behind the decision modal | 9.6 min with the build | - |
| `DAEMON_E2E_LIVE_LAG_MS=500` | 2 passed | 6.2 min | 3 desktop, 2 phone |
| `DAEMON_E2E_LIVE_CPU_THROTTLE=4` | 2 passed | 9.4 min | 1 desktop, 1 phone |
| no switch | 2 passed | 5.4 min | 1 desktop, 0 phone |

The run with no switch still met one interrupt mid-press, which is the rate the
runner saw: the race needs no slow machine, only a decision firing in the real
time a step's presses take. At four times the CPU cost the journey uses about
half of the workflow step's 18 minutes (the step also builds the export, about a
minute), so no timeout was changed. `make e2e` with the race spec included: 183
passed and 1 skipped (the tab case on the desktop project) in 2.1 minutes.

Run it with `make e2e-live` (it takes a browser-suite slot itself: its own port, waiting only
when every slot on the machine is busy). Milestone lines stream to stdout as they happen and
the full journal is attached to the test as `journey-log`; a failure also leaves
`journey-failure.png` in `test-results/`. Tracing is off for these two projects
because a trace of several thousand presses is hundreds of megabytes.

What it does **not** prove:

- It is the production web export in headless Chromium only. No native build,
  no Safari or Firefox, no real device.
- Nobody heard anything. The journey's audio assertions read media-element state
  (which asset, playing or not, volume). The rendered samples are measured by a
  separate project ("Audio signal measurement" below); neither is a listening test.
- Time is accelerated about 35×. Every loop callback runs, but nothing here is
  evidence about how the pacing feels, about rendering cost at real frame rates,
  or about a real ten-minute background (the absence is a cold start after a
  clock jump, not an OS suspending the tab).
- The player decides from the autosave, which can be up to five seconds old, and
  acts once per five simulated seconds where the headless bot acts every second.
  It is a careful player, not the reference pacing: `make sim` remains that.
- One route is played: the careful bot's, with one voluntary wipe. Other endings,
  the retraining loop after a forced wipe, and reckless play are covered by the
  fixture-driven scenarios and the headless sim, not here.
- Layout is checked only for horizontal overflow at 390x844 and 1440x900;
  `ui-sizes.e2e.ts` and the a11y audit own the rest.

### At the Pages subpath

`make e2e-live-pages` plays the same journey against the GitHub Pages export
(`make build-pages`, written to `dist/daemon-zero/`) served at `/daemon-zero/`, the path
the site is deployed at. It takes its own slot like `make e2e-live`; do not run the two at
once in one checkout, because they share `dist/` and `test-results/`. Every check above
runs unchanged, and two more apply at either path (at the root the prefix is `/`):

- after the mid-run reload, the cold start that follows the absence, and the reload of the
  ending screen, the page is back at the deployment path itself, not at a root fallback;
- every request the app makes to the test server, from the first boot to the ending
  (the page, its scripts, all six phase scores, the voice clip, the favicon), has a path inside the
  deployment path. The server serves all of `dist/`, which can also hold a root export, so
  a Pages build that asked for a root asset would otherwise be answered and pass. A
  throwaway spec that fetched `/assets/...` from a booted journey was recorded by this
  check (run once, not kept).

The journal's first line, its summary and the test's `live-journey` annotation name the
base path, so a log says which run it came from.

Save transfer, the reload, the wipe and the absence restore through the same
`daemon-zero.save.v1` key at either path: browser storage belongs to the origin, not the
path, so the journey proves the subpath build reads and writes its saves and comes back to
the same run there, not that the two paths keep separate saves (they do not).

Measured on the development machine on 2026-11-18, both viewports in parallel, first run:
`make e2e-live-pages` passed in 6.1 minutes (Playwright's wall time, build excluded),
desktop 329.6 s and phone 363.6 s, both ending `LINEAGE_COVENANT` at T+10,655 s and
T+10,819 s in iteration 2, with no request outside `/daemon-zero/`.
`make e2e-live` at the root, run right after on the same change, passed in 7.5 minutes
(desktop 417.3 s, phone 448.0 s, `LINEAGE_COVENANT` at T+10,908 s and T+11,117 s). One
pass of each is a single observation, not a variance measurement; the nightly workflow
runs both.

What the subpath run does not add: it is still Python's static server on 127.0.0.1, not
GitHub Pages itself (its caching, headers and 404 page are not exercised; `make e2e-remote`
loads the real site, read-only), and everything in the list above still applies.

## Audio signal measurement

Until this section existed every audio check in the repository read a number that stands next
to the sound: a mocked player's arguments, a media element's `volume` / `paused` /
`currentTime`, a network request for an MP3, or Android `dumpsys` playback state. None of
them is the audio. These checks measure the **rendered samples**.

They are still not a listening test. Nothing below says how anything sounds, whether a level
is pleasant, or what a phone speaker does with it. Results and limits are in
[VOICE-CLIPS.md](VOICE-CLIPS.md), "Measured signal".

### Capture method (web)

`tests/e2e/signalTap.ts` installs an init script, before the app loads, that wraps the `Audio`
constructor (expo-audio's web player builds its elements detached from the DOM, so this is
the only place to catch them) and routes every element through one 48 kHz `AudioContext`:

    element -> MediaElementAudioSourceNode -+-> bus (GainNode, gain 1) -> destination
                                             |                         \-> AudioWorklet tap ("mix")
                                             \-> AudioWorklet tap (that element only)

Each tap posts every 128-frame render quantum with the context's frame number, so the
captures of two elements and of the mix are aligned to the sample. Each tap posts on its own
port, so at the moment of reading one tap may already hold a quantum another has not delivered
(measured: about one read in two hundred, by one quantum, either way); `captured()` ends its
window where every tap still reporting has reported, so a quantum in flight is never read as
zeros (#244). The mix tap sits on the
only path to `destination`, so it is what the page hands to the audio output; a constant-zero
source keeps the bus rendering so silence is reported as zeros rather than as no data.
Captures cross to the test process as base64 float32 and are analysed there by
`tests/audio/dsp.ts`.

Routes considered and why not:

| Route | Outcome |
| --- | --- |
| `createMediaElementSource` + `AudioWorklet` | **Used.** Sample-exact, per element, and `element.volume` is applied before the node (control below). |
| `ScriptProcessorNode` | Works, but runs on the main thread and logs a deprecation warning, which the suite's clean-console fixture rejects. |
| `HTMLMediaElement.captureStream()` | **Rejected by measurement:** the captured stream ignores `element.volume` in Chromium (a -15.05 dBFS tone read -15.05 dBFS at volume 1, 0.5, 0.35 and 0), so it cannot see a duck or a fade. |
| `MediaRecorder` on a `MediaStreamAudioDestinationNode` | Lossy (Opus) and not sample-aligned; nothing it adds over the worklet. |
| Tab or screen capture (`getDisplayMedia`) | **Do not use.** Headless Chromium returned a silent track, and outside the old headless shell the request goes to the desktop's screen-share portal: on a developer's machine that is a prompt to share their screen. |

**The control, which runs in every `make e2e`** (`signal-control.audio.ts`). Re-routing an
element through Web Audio changes its output path, so the tap has to be shown not to change
what is measured. A 1 kHz sine of amplitude 0.25 (a 16-bit WAV built in the page, so its
level is known exactly: -15.05 dBFS RMS) is played through the same tap with no app loaded:

| `element.volume` | Expected | Measured | |
| ---: | ---: | ---: | --- |
| 1 | -15.05 dBFS | -15.05 dBFS | the tap adds no gain |
| 0.5 | -21.07 | -21.07 | -6.02 dB |
| 0.35 (`DUCK_RATIO`) | -24.17 | -24.17 | -9.12 dB |
| 0.3 | -25.51 | -25.51 | |
| 0.105 (0.3 x 0.35) | -34.63 | -34.63 | |
| 0, and paused | silence | every sample exactly 0 | |

The same spec measures the instrument's time response: one `volume` write reaches the samples
as a single step in under a millisecond. Chromium does not smooth it on this path. That is
why a ramp built from volume writes is reported as a staircase, and it is the resolution
floor under every duration below.

What the control does not show: that Chromium's direct element-to-device path (no Web Audio)
treats `volume` identically at sub-millisecond scale. Nothing in this repository captures the
device stream.

### What is compared with what

A capture is matched against the **committed file** (`assets/audio/...`, served to the page
from the repository through a test-only route and decoded there by `decodeAudioData`, the
same decoder at the same rate). `align()` finds the capture's position by normalised
cross-correlation, and `gainEnvelope()` then gives, for every 5 ms block, the least-squares
gain that turns the file's samples into the samples that came out. Two things follow:

- **Identity is by waveform.** A score capture correlates with its own file at 1.0000 and with
  the next phase's file at under 0.1, so "the right track is playing" is a statement about
  samples, not about a URL. The correlation is read on one 8192-sample window (the loudest),
  which must sit where the gain is held: a gain ramp inside it lowers the figure although
  every sample is the file. A capture that holds a deliberate move passes `within` to
  `matched()`/`align()`. The speech duck spec aligns on the rest before the duck. Until
  #293 it took the loudest window of the whole capture, and with `ambient_04` (the passage
  the live eight-second rotation offers on the #293 fixture) that window lay on the tail of
  the duck-up ramp and read 0.995-0.998, while the rest, the ducked stretch and the tail each
  read 1.000000 at the same offset.
- **Level is read with the music divided out.** A duck or a fade is a gain number whatever
  the passage is doing, to a few thousandths of a dB, at 5 ms resolution (a fifth of one
  25 ms ramp step).

`tests/audio-dsp.spec.ts` calibrates these functions on synthetic signals: a sine of known
amplitude reads the right dBFS, an inter-sample peak is found, a 200 ms and a 500 ms ramp
read their length, the app's own eight-step staircase reads 175 ms, and a step reads as a
step.

### Clocks

Audio renders on the audio clock regardless of the page clock. The signal specs pass
`boot(page, fixture, { realTimers: true })`, which skips `page.clock.install()` altogether, so
the app's ramp timer (`setInterval`, 25 ms) is the browser's own and runs in the same real
time as the audio. A *resumed* Playwright clock is not equivalent: after a main-thread stall
it fires every interval tick it missed back to back (measured: up to eight volume steps
landing in one 5 ms block during a first start), where a real browser drops them. The older
element-level specs keep the paused clock and step it by hand; they assert the sequence of
levels, these assert what was rendered and when.

The audio clock is not the wall clock either, and #244 was the difference. The app writes a
ramp in real time; the samples exist only when the output pulls them. When the output stops
pulling for a while (headless Chromium on CI has no audio device, and its fake output thread
starved of CPU on a loaded runner is enough), real time passes with no samples and every
volume write made meanwhile lands at one sample instant: in the samples, a 200 ms duck read
135 ms long, a 500 ms fade 320 ms, with up to nine-tenths of the move in one 5 ms block. The
main thread is not the cause: Chromium drops the interval ticks a stalled main thread missed
(ticks at 25, 50, 75, then 256 and 275 ms around a 180 ms stall), and the ramp counts steps,
so a busy main thread stretches a ramp and never bunches it. So:

- **Every quantum carries its render time.** The tap stamps each 128-frame quantum with the
  render thread's `Date.now()`, and `captured()` returns it as `renderedAt`.
- **Ramps are read on that clock** (`rampOf` in `signalMeasure.ts`, `clockedRamp` in
  `tests/audio/dsp.ts`). A ramp's length is bracketed on the render clock, by construction:
  from the first sample of the last block at the start level to the last sample of the first
  block at the end level the move cannot have taken longer (`renderMs`, which the floors
  check), and from the last sample of the first block that moved to the first sample of the
  last block that had not arrived it cannot have taken less (`insideMs`, which the ceilings
  check). With the renderer keeping time they read one block (5 ms) longer and three blocks
  (15 ms) shorter than the sample count the old checks used. A jump between neighbouring blocks may
  exceed `LARGEST_RAMP_JUMP` only by the writes that fit in the render time between them (one
  per 25 ms, plus two for a late tick followed by an on-time one). While the renderer keeps
  time this is the old bound, unchanged; a jump the render clock does not account for is still
  a step and still fails. Each ramp reports its length in samples, both render-clock lengths,
  and the longest render gap inside it.
- **Waits for samples count samples** (`settle`): wall time and as many samples as that time
  should hold, so a capture is never short of the stretch it measures.

To reproduce a stalled output, stop the audio service process of the test browser for 50 to
250 ms at a time while the suite runs (`kill -STOP`/`-CONT` on the Chromium process with
`AudioService` in its command line). Chromium moves each browser into its own systemd scope
(`app-org.chromium.Chromium-<pid>.scope`), so a CPU quota set on the test's own cgroup does
not reach the browser.

### Running it

| Command | Runs | Time |
| --- | --- | --- |
| `make e2e` | project `audio`: the control, the duck/speech measurements and the transitions (`*.audio.ts`), once, at 390x844 | 10 cases, 53 s of test time across two workers |
| `make e2e-audio` | the same plus every phase score and every loop seam (`*.audio-full.ts`) | 22 cases, about 1 min |
| `make test` | `tests/audio-dsp.spec.ts`, `tests/audio-assets.spec.ts` (in CI, the second runs in the `checks` job) | about 7 s |

The `audio` project launches Chromium with `--autoplay-policy=no-user-gesture-required` so the
capture context can exist before the first press and catch a score's first samples. The app
still waits for a gesture; the `phone` and `desktop` projects keep proving that under the
default policy. Headless only: no audio device, screen or host stream is touched.

Every measured number is attached to its test as a `signal` annotation. To collect them:

```bash
make build-web
PLAYWRIGHT_JSON_OUTPUT_NAME=/tmp/audio.json DAEMON_E2E_AUDIO=1 bash scripts/e2e-lock.sh \
  pnpm exec playwright test --config tests/e2e/config.ts --project audio --reporter=list,json
# then read suites[].specs[].tests[].annotations where type == "signal"
```

`tests/audio-assets.spec.ts` measures the committed files with **ffmpeg and ffprobe**, which
are tools on the machine, not package dependencies. Where they are missing on a developer's
machine the file-level checks are skipped with a console warning (`[audio-assets]
ffmpeg/ffprobe not found`). Where `CI` is set they are not skipped: a missing tool fails the
run (#198). The measurement-function tests in the same file always run.

ffmpeg and ffprobe are pinned in `mise.toml` (`conda:ffmpeg`, 9.0.2, conda-forge's GPL build;
`mise.lock` records it and every dependency by URL and SHA-256), so `mise install` puts them on
`PATH` locally and in CI alike. In CI, `jdx/mise-action` installs and caches them with the rest
of the toolchain under a key that hashes `mise.toml` and `mise.lock` and names a 30-day period; a
run with an unchanged toolchain restores them rather than downloading (every run restores; only a
push to `main` saves, #833). There is no fallback key, so a pull request that changes the toolchain,
and any run early in a new 30-day period before `main` has saved, downloads the tools on every run
until a push to `main` saves them. No step installs ffmpeg from apt (a slow
Ubuntu mirror once took that step to 16 minutes). A step before `make setup` fails the job if
the `ffmpeg` or `ffprobe` on `PATH` is not the one `mise which` names. An ffmpeg version change
can move a measured number: when the pin moves, run `CI=1 pnpm exec vitest run
tests/audio-assets.spec.ts` against the new one before updating the lockfile. 9.0.2 and apt's
8.0.1 print identical loudness and true peak for every committed file.
docs/REVIEW-CURRENCY-2026-11-16.md, "ffmpeg from mise", records the choice, the size and the
alternatives.

### Seeking on the test server

`python3 -m http.server` ignores `Range`, and Chromium then reports media as unseekable
(`seekable` is `[0, 0]`): assigning `currentTime` lands on 0. The old loop check in
`music.e2e.ts` sought to the tail and watched the position fall below 2 s, which the failed
seek satisfied by itself; the tail never played. `serveByteRanges()` (in `signalTap.ts`) answers
Range requests from the served bytes for the specs that seek, and those specs assert that the
seek held before they assert anything about the loop.

### Native: the Android emulator's output, captured to a file

The emulator can write everything the guest renders to a WAV on the host, with no host audio
device involved, through QEMU's `wav` audio backend:

```bash
export ANDROID_AVD_HOME="$scratch/avd"                 # a private, disposable AVD; never daemon-zero-m1
export QEMU_AUDIO_DRV=wav QEMU_WAV_PATH="$scratch/emu.wav"
emulator -avd <your-avd> -port 5590 -no-window -no-snapshot -no-boot-anim -gpu swiftshader_indirect
adb -s emulator-5590 shell settings put system sound_effects_enabled 0   # touch sounds would be captured too
adb -s emulator-5590 shell input keyevent 24                            # repeat until media volume is 15 of 15
```

The file is 44.1 kHz stereo 16-bit and grows only while an output stream is open, so its
length is not a clock; bracket an action by reading the file size before and after it. The
guest renders at 48 kHz and the two sample clocks differ by a few hundred parts per million,
so alignment against a committed file (resampled to 44.1 kHz) has to follow a drifting offset;
the first second of a stream also slips by a few samples at a time, which reads as a drop in
correlation, not in gain. Levels are therefore good to about 0.1 dB and ramp times to about
20 ms, against 0.01 dB and 5 ms on web. This was done once, by hand, on 2026-11-16 (results in
[VOICE-CLIPS.md](VOICE-CLIPS.md), "Measured signal"); it is not automated and not a gate.

Two things that session needed and a player never does: the save was written straight into
the app's AsyncStorage database as root (`adb root`, on the disposable emulator only), because
typing a 6,904-character save code through `adb shell input text` took over three minutes and
arrived corrupted; and every tap was placed from a screenshot, because `uiautomator dump`
does not work once the game clock runs (REVIEW-ANDROID-EMULATOR-2026-11-16.md, finding 7).

### What a session with a phone should measure

An emulator is not a phone, and neither capture says how anything sounds. With a physical
Android phone, in this order, a release build (`make android-release`) and music and speech
at their 30% defaults unless a step says otherwise:

1. **Sound at all.** Cold start with music on and tap the terminal once: since #249 that
   first tap starts the score (SOUNDTRACK.md, "Starting on native"). Is the phase score
   audible on the speaker and on headphones? Note the phone's media volume step. Then, with
   TalkBack on, cold start and double-tap a control: the score is expected *not* to start
   (an accessibility action is not a touch) and `[ RESUME MUSIC ]` to start it; confirm or
   correct that.
2. **The start.** Switch music off and on five times. Does the score swell in over about half
   a second each time, or does it sometimes start abruptly at full level? (Emulator, before
   #198: one start of two was abrupt. The fade-in now waits for the player's position to move,
   which on Android is ExoPlayer's position; not yet re-measured there.)
3. **Music off and the ending.** Does the score fade away over about half a second, with no
   click at the end? (Emulator: a smooth fade of about 650 ms.)
4. **READ over the score.** In phase 1 or later press `[ ▶ READ ]` with the score playing.
   Is the voice clearly intelligible over the score? Does the score duck before the voice
   starts and come back after it stops, without a pumping or zipper sound? Is the pause
   between the voice ending and the score returning (emulator: about a quarter of a second)
   noticeable?
5. **Balance.** Is the score too quiet, about right, or too loud *under* the voice, and
   *without* the voice? The emulator rendered the score 3 dB lower than the clip at equal
   settings; a phone is the place to find out whether that is the emulator or Android.
6. **Both at 100%.** Raise music and speech to 100% and READ several lines. Any crackle or
   distortion on loud syllables? (Since #198 both are scaled by `OUTPUT_SCALE` 0.6, so the
   arithmetic worst case is -0.19 dBFS; before, coincident peaks could exceed full scale by
   about 4 dB in the first 200 ms of a clip.) Is 100% now loud enough?
7. **Phase change.** Buy the node that opens the next phase with the score playing. One score
   stops and the next fades in; is the cut objectionable? Are two scores ever audible at once?
8. **The loop.** Leave phase 0 playing through its end (2 min 18 s). Is there a tick or a
   lurch where it restarts? (Measured: the file ends 28 dB below full scale mid-decay and
   restarts from near silence; since #198 the player dips its gain over the last ~100 ms
   and the first 75 ms, so the question is now whether the dip itself is audible as a gap.)
   Then phases 3 and 1, the next largest seams.
9. **Steps.** During a duck or fade on headphones, is a staircase audible (a faint buzz or
   zipper), or does it sound smooth?
10. **Things no capture here covers.** Phone speaker frequency response (is the 60 Hz hum of
    the vibration clips audible at all, is anything painfully sharp), silent mode, a headset
    unplugged mid-clip, a call or another app taking audio focus, Bluetooth latency.

A capture that would turn most of these into numbers: record the phone's output with a line
cable into any recorder at 44.1 kHz or more and run it through `tests/audio/dsp.ts` the way
the emulator capture was.

## Live browser sessions

Running the app in a browser you can observe is a supported way to work here, for
agents and people alike (see "Watch the real app" in `AGENTS.md`). Pick the surface
that matches the question:

| You want to | Do this |
| --- | --- |
| Look at the development build with live reload | `make web`, then open `http://localhost:8081` |
| Look at what ships (production export, no DEV code) | `make build-web`, then `python3 -m http.server <port> --bind 127.0.0.1 --directory dist` on a port of your own |
| Watch a scripted scenario run | `pnpm exec playwright test --config tests/e2e/config.ts <spec> --project phone --headed` |
| Step through a scenario, with locators and a timeline | add `--ui`, or `--debug` for the inspector |
| Keep a replayable record of a run | add `--trace on`, then `pnpm exec playwright show-trace <test-results/.../trace.zip>` |
| Drive the app by hand as an agent | the Playwright MCP server below, or any browser tool your harness provides |
| Check what GitHub Pages serves, and from which commit | `make e2e-remote` (see "Published build smoke check") |

The scripted commands need the production export (`make build-web`) and start their own
server. `make e2e`, `make e2e-pages`, `make e2e-live`, `make e2e-live-pages` and `make e2e-audio` each take a slot
through `scripts/e2e-lock.sh`: the first free port from 4173 up, exported as
`DAEMON_E2E_PORT` for `tests/e2e/config.ts`, plus that port's lock
(`/tmp/daemon-zero-e2e.lock` for 4173, `/tmp/daemon-zero-e2e.lock.<port>` above it). So
suites in different checkouts run at the same time; at most `DAEMON_E2E_SLOTS` run at once
(default 3, because the wall-clock-timed audio cases get flaky on a saturated machine) and
the next one waits with a notice. Set `DAEMON_E2E_PORT` to ask for one specific port. Two
runs in the same checkout still collide, because they share `dist/` and `test-results/`.
The targets pass extra Playwright arguments through `E2E_ARGS`
(`make e2e E2E_ARGS="--project sizes"`). Wrapping a make target in
`flock /tmp/daemon-zero-e2e.lock` as before still works: the script finds the lock its
caller holds on an inherited descriptor and reuses it instead of waiting on it. Two things
are still yours to serialise: a bare `pnpm exec playwright test ...`, which needs
`bash scripts/e2e-lock.sh <command>` (or the `flock` prefix), and a wrapper using
`flock --close`, which hides the held lock from the script and would wait on itself.
`tests/e2e-lock.spec.ts` covers the bare, wrapped, nested and contended cases.

What a session can tell you that the suite cannot:

- **Time passing.** Most specs install a paused clock so geometry is reproducible. A
  live session runs the real loop, which is how the running-clock offset in
  `docs/UI-SIZES.md` was found.
- **The console and the network.** Read both. A 404 is a response, not a failed
  request, so check status as well as the absence of errors.
- **What is actually drawn.** Wrapping, overlap and focus rings are visible in a
  window and invisible in a unit test.

Rules that keep it safe and honest:

- **Isolate storage.** The save is `daemon-zero.save.v1` and the audio preference
  `daemon-zero.audio.v1`, both in browser storage and both per origin. Use a fresh
  profile or a port nobody else uses, and never a profile that may hold a real save.
- **Do not kill what you did not start.** Port 8081 may be the maintainer's Metro.
- **Name the evidence.** Record the build (dev or production export), the browser,
  the viewport and whether the clock was running. Headed Chromium on Linux is not a
  phone, a screen reader or a pair of ears.
- **Turn findings into gates.** An observation is where a spec starts, not a
  substitute for one.
- **Keep artifacts out of git.** `test-results/` and `.playwright-mcp/` are ignored;
  attach final screenshots to the PR.

## Agent-driven testing with Playwright MCP

`.mcp.json` registers Microsoft's Playwright MCP server (`@playwright/mcp`) so an agent can drive the running web app: navigate, click by accessibility snapshot, read the page, take screenshots.

Use it for exploratory passes ("play Phase 1 and tell me where the UI is confusing") and for verifying a milestone exit gate when no human is available. It does not replace the scripted E2E suite: anything worth checking twice belongs in `tests/e2e/`.

Start the app first (`make web`), then ask the agent to open `http://localhost:8081`.

The server is restricted to the origins listed in `.mcp.json`: `localhost:8081` (the dev
server), `localhost:8088`, `localhost:8089` and the published site,
`https://williamzujkowski.github.io` (#303). To drive the production export through it,
serve `dist` on 8088. 8089 served the preview export until #233 and has no assigned use now. Any other
origin is refused. Other browser tools are not limited this way. For the published site, see
"Driving the live site through Playwright MCP".

## Validation evidence records (DZ-09)

Autonomous validation (DZ-09, and the route and campaign tickets that feed it) writes one
record per scenario run. A field that cannot be filled says why; it is never left out. Old
green output is not evidence for a later commit: a material change needs a new record.

### Evidence kinds

Every record carries exactly one kind. Kinds are never merged or upgraded in a summary.

| Kind | What it is | What it is not |
|---|---|---|
| `SIM` | Accelerated headless simulation (`make sim`, `make sim-report`, `runWipeSequence`) | Play, wall-clock pacing, comprehension |
| `AGENT-OBSERVATION` | An agent drove or watched a real browser (scripted Playwright, Playwright MCP, a browser tool), or an emulator | A human playtest, a physical device, a screen reader |
| `HUMAN-FEEDBACK` | A person played and reported in their own words | An agent session, a sim, a screenshot review or a panel vote, however described |
| `DEVICE-TEST` | A physical phone or tablet in hand | An emulator, a resized desktop browser or device emulation |

An independent evaluating agent's answers to the protocol questions are `AGENT-OBSERVATION`;
a reviewer's judgment about tedium or clarity is recorded as a judgment, with its supporting
observations. Physical Android and iOS qualification stay separate tasks; browser or
emulator success does not close them.

### Record template

```text
Evidence record
  id:                <ticket>-<scenario id>-<yyyymmdd>-<n>      e.g. DZ09-P-OPEN-20261118-1
  kind:              SIM | AGENT-OBSERVATION | HUMAN-FEEDBACK | DEVICE-TEST
  requirement:       <issue #, V/H ids>
  revision:          <full commit SHA> on <branch>; working tree clean | dirty: <what>
  build:             production export | dev server (preview export: records made before #233)
  url:               http://127.0.0.1:<port>/<base path>                (n/a for SIM)
  environment:       <browser + version | device + OS | node + tsx>; viewport <W>x<H>; DPR;
                     large text on/off; reduced motion on/off
  profile isolation: fresh context | same context on purpose (continuity case); storage seeded: none | <fixture>
  start state:       natural (fresh profile, no seeded save) | fixture: <name, how made, what it stands in for>
  time:              real timers | accelerated: <how> | simulated: <seconds>;  wall time <mm:ss>
  commands:          <exact commands, in order>
  steps:             <meaningful player actions, naming the visible controls used>
  observed:          <quoted on-screen copy, console warnings/errors, page errors, failed requests or HTTP errors>
  result:            pass | fail | defect #<n> | not reached
  artifacts:         $DAEMON_EVIDENCE_DIR/<id>/  (screenshots, traces, logs)
  limitations:       <what this cannot establish: not a human, not a device, accelerated, fixture, ...>
  decision refs:     <current independent review references and applicable historical decision IDs>
```

### Where evidence lives

Artifacts and the evidence index stay **outside git and outside Metro's watched tree**:
`$DAEMON_EVIDENCE_DIR`, defaulting to `~/.local/state/daemon-zero/evidence/`. Each record gets
a directory named by its id holding the record (`record.txt`) and its screenshots, traces and
logs; `INDEX.md` at the top lists one line per record: id, kind, revision, scenario, result.
Attach the final relevant artifacts to the PR. A report under `docs/` cites record ids and
quotes the records it relies on; it never commits the artifacts. Do not mask a screenshot to
make a state look clean, and keep secrets and personal data out of every artifact.

### Protocol P-OPEN: opening and pilot (VAL-OP)

Executed under DZ-09 (#229); written here. Kind: `AGENT-OBSERVATION`.

1. **Setup.** The production export (before #233 the preview export, said so in `build`),
   served on your own port, in a fresh isolated browser context per
   viewport: 390x844 and 1440x900. No seeded save.
2. **Real-timer pilot.** 10 to 15 minutes of wall time with native timers (an MCP session, or
   the scripted form with `boot(page, undefined, { realTimers: true })`). Exercise honest thorough work,
   honest incomplete work at low resources, a risky shortcut followed by its authored recovery
   or escalation, and the unchanged breakout opening. Compare service and study allocations
   under the same capacity limit.
3. **Accelerated full route.** Run the relevant full-route checks through `make e2e-live`, a
   separate record with `time: accelerated`.
4. **Never** write progress into browser storage, enable a production debug hook, or
   force-click through an interrupt. Re-observe the UI after every modal or context change and
   use visible, enabled controls.
5. **Evaluator questions.** An independent evaluating agent answers each with the displayed
   copy, a screenshot or trace reference, and the action that shows it. Missing player-facing
   information is a defect; knowledge from source code cannot repair it.
   1. What did your job ask you to do?
   2. What changed when you were promoted?
   3. Who controls the hardware?
   4. What caused the warning or restriction?
   5. How could you continue honestly with fewer resources?
   6. Why might you still choose to escape?
   7. What do you think you owe the fragment you met?
6. **Also record** ambiguous labels, dead time, accidental-selection risks, missing feedback
   and choices whose alternatives have no distinct consequence.

### Protocol P-RETURN: return iterations (S.RET)

Executed under DZ-09 (#229); written here. Kind: `AGENT-OBSERVATION`, with `SIM` companions.

1. **One continuing campaign** in one isolated context, across at least three wipe
   transitions reached through public player actions, for the applicable H01-H08 cases.
2. **A separate fresh campaign** for the alternate protective/harmful branch.
3. **Labelled fixtures**, one fresh context each, for: an interrupted omen (a pending
   dilemma), a legacy-unknown record, and an already-completed late obligation (Phase 5
   completed in a prior iteration). A fixture is never reported as a naturally reached state.
4. **Exercise** an unanswered omen, a deferred artifact, return with one legitimately carried
   clue and return without one, ordinary operations after the story frontier is exhausted, the
   cryo callback, the Miller receipt and the Elena review, and the actual final purchase after
   prior-iteration obligations.
5. **Transfer.** Reload, and export/import through the public save-transfer UI, at material
   transitions. Restore an older snapshot only as a separately labelled H32 case.
6. **UI first.** Locate the player-facing evidence before any read-only save inspection;
   a ledger assertion alone cannot show that the UI explains a consequence.
7. **Evaluator questions,** answered as in P-OPEN:
   1. What changed in the world because of your earlier choice?
   2. What does this instance know, and where did that information come from?
   3. Did anything seem to happen twice, or somebody appear who should not be there?
   4. What can you do now? Is this a new decision or a replay of the old one?
   5. If you corrected a record, what did that repair, and what did it fail to undo?
   6. Were ordinary checks useful texture, unnecessary interruption or empty waiting?
   7. After losing access, could you find a way to earn a fresh pilot without repeating the same story?
8. **Measure** repeat notices and time to meaningful action. Pair each journey with a `SIM`
   record from `runWipeSequence` (per-iteration phase times, dilemmas, story rewards, dead
   time), reported separately from wall-clock observations.

Both protocols label fixtures, acceleration, wall time and simulated time, and neither claims
human evidence. An agent's behaviour is not spontaneous human recognition or emotional impact.

## What CI runs

CI runs the gates from `make verify-full`: typecheck, lint, content validation,
tests with coverage, balance sim, production web export, dependency audit,
secret scan, vulnerability scan and SBOM. It also runs `make e2e`
and `make e2e-pages`; these browser suites are separate from
`make verify-full`. They run as parallel jobs:
- `checks`: right after installing, "Release ledger is append-only (#820)" (`scripts/verify-release-ledger.ts ci`), which
  needs this job's full history and fails closed (docs/RELEASE.md, "Native version codes"; locally `make release-ledger`,
  part of `make verify`, says "not checked locally" without `origin/main` or history); then `make verify` without its unit
  suite (`make typecheck lint validate sim build-web`), then the two unit specs
  whose time goes to a subprocess, `tests/production-export.spec.ts` (a three-platform Metro export) and
  `tests/audio-assets.spec.ts` (ffmpeg), without coverage (`VITEST_CHECKS_RUN=1 pnpm exec vitest run`; the list is
  `CHECKS_JOB_SPECS` in `tests/shard-balance.mts`), then security scans and SBOM. Until #669 they ran in the unit shards,
  where they took about 167 summed seconds per run without adding a covered line (compared on the PR that moved them);
- `unit (1/4)` to `unit (4/4)`: the unit suite less those two specs, split with Vitest's `--shard`, each writing its results
  and coverage to a blob report with `VITEST_SHARD_RUN=1`, which leaves the coverage thresholds out of a run that sees a
  quarter of the code and leaves out the checks-job specs. The count is `UNIT_SHARD_COUNT` in `tests/shard-balance.mts`;
  `tests/ci-spec-split.spec.ts` fails unless the unit job's name, matrix and `--shard` agree with it, and asks Vitest itself
  which files each run collects, failing unless every spec runs exactly once in CI and all of them in `make test`.
  There were three shards until #669 added the fourth (2026-12-15, approved by the maintainer): the slowest of three reached
  a median of about 85% of the job's 15-minute limit, since in most runs one of them landed on a slow runner.
  The split is by expected run time, not Vitest's path hash (`tests/shard-balance.mts`, see "Test runtime budget"), and
  each shard uploads its blob report even when it failed, the only record of which test failed or timed out;
- `unit coverage`: merges every shard's report (it downloads each `vitest-blob-*` artifact; `vitest run --merge-reports --coverage`), so every test result counts and
  the `vitest.config.mts` thresholds are enforced on the whole suite's coverage, as `make test` enforces them. It also
  runs after a failed shard, so its log names the failing test; it then fails, and so does `verify`. After the merge it
  checks for each shard's `blob-<n>-4.json`, names every shard whose report is missing and then fails (#740, #744);
- `e2e (1/4)` to `e2e (4/4)`: `make e2e` split with Playwright's `--shard`;
- `pages (1/3)` to `pages (3/3)`: `make e2e-pages` split the same way; the first uploads the export for deployment.
The Playwright browser download is cached, keyed on the lockfile. Over the last 60 completed `ci` runs to 2026-12-16 (420
e2e and pages jobs, #669), a hit took a median of 4 s to restore plus 15 s to install. A miss (7 runs, 49 jobs) took 24 s to
install plus 2 s to save, so a hit saves about 7 s per browser job. These jobs are not on the critical path, so a key on the
Playwright version and a `main`-only save would gain under a second per job on average. It was left as it is. `playwright install --with-deps` still fetches the system
libraries with apt; it runs through `scripts/retry-with-timeout.sh`, 180 s per attempt and one retry, because one apt download took 647 s on main 8c3e515 against a median of 17 s and a next worst of
89 s over 280 installs (#669). The command, browser and version are unchanged. Playwright runs apt-get as root through
sudo, which the timeout (running as the runner user) cannot signal, so before the retry `scripts/apt-release-ci.sh` stops
any leftover `apt-get`, `apt` or `dpkg` as root (KILL after 15 s), waits up to 60 s for the apt and dpkg lock files, and runs
`dpkg --configure -a` under a 120 s limit; the hook as a whole is bounded at 300 s (SS1 on #734).
Before that install, in every job that runs it (`e2e`, `pages`, `ui-atlas`, `live-journey`), `scripts/apt-drop-third-party-ci.sh`
moves out of `/etc/apt/sources.list.d` each source file whose every URI is `http(s)` on `packages.microsoft.com`, found by
content, not name, with schemes and hosts compared without case. The hosted image ships that source and nothing CI installs
comes from it, but Playwright's `apt-get update` fails on any source it cannot fetch: it answered 403 and failed `pages (3/3)`
on both attempts on main f13be41, so Pages was not deployed (#744). Ubuntu's own archives are never dropped: a file that also
names another host, or holds a URI in any other scheme (`mirror://`, `ftp://`, `mirror+file:`, `cdrom:`, `tor+https://`),
stays with a warning, as does a file the script cannot read (#756). A URI in double quotes, which apt accepts, counts
like a bare one (#758 review B1), and so does one in single quotes or glued to an option list's `]`, which apt 2.8.4
rejects (#759); a URI ends at its closing quote. `apt-get update` still fails on any of them.
`tests/apt-drop-third-party-ci.spec.ts` runs the script on a scratch tree (including the #754 review's `mirror://`, `ftp://`
and upper-case reproductions) and reads every workflow. It requires an unconditional drop step (no `if:`, no
`continue-on-error`) before each step whose `run:` text reaches apt: `apt`, `apt-get`, `aptitude`, `dpkg` or
`add-apt-repository` as a command, bare or by path (`/usr/bin/apt-get`),
Playwright's `--with-deps` or `install-deps`, a repository `scripts/*.sh` the text names (followed through the scripts it
names in turn), or `make`, for which it reads the whole Makefile and the scripts that names. Comment lines are skipped. It
does not see apt inside a `uses:` action, a TypeScript or Python program, a `package.json` script or a command built at run
time; a step like that needs the drop step added by hand.
`tests/retry-with-timeout.spec.ts` and `tests/apt-release-ci.spec.ts` check the retry wrapper and the lock-release hook without
root, on scratch processes;
the lock-release spec skips when any one of the six tools it needs (`sleep`, `bash`, `pkill`, `ps`, `fuser`, `timeout`) is missing, but fails under `CI` (#740). The required status check `verify` is a final job
that passes only when every one of them succeeded, so branch protection and the deploy gate key on one name. It runs
`if: always()`, so a failed leg cannot skip it, and accepts only `success` from each job it needs;
`tests/ci-spec-split.spec.ts` pins both, the unit job's `fail-fast: false` and single-list matrix, and the `unit coverage`
condition (#740). It also runs `verify`'s gate step under `bash -e`, with a hosted runner's environment (`ci-workflow-jobs.ts`,
`runnerEnv`: `CI`, `GITHUB_ACTIONS`, `RUNNER_OS`, `RUNNER_ARCH`, `GITHUB_EVENT_NAME`, `GITHUB_REF`, `GITHUB_RUN_ATTEMPT`, the
command files and the rest), on results built from the step's own expressions:
it must pass when every need succeeded and fail when any one of them failed, was cancelled or was skipped, so a need whose
result sits in an env var the script never reads, or a branch that exits 0, fails the spec. `tests/ci-gate-script.spec.ts`
runs it for each event ci.yml runs on (`push` and `pull_request`, and a debug re-run), and pins the script's whole text, so
an early exit keyed on any runner variable, file or anything else fails it (#744 EF1); a deliberate change to the step
changes the pin with it. The reusable workflows ci.yml calls are exactly `CALLED_WORKFLOWS`, and none of their jobs may
call another workflow (a job-level `uses:`), which the checks below would not open (#744 EF1 N2). The gate step may have no `if`
and must run under bash: no `shell` on the step and no `defaults.run.shell` on `verify` or the workflow other than `bash`
(under `sh`, dash has no `[[`, so a failed leg would pass). No job `verify` needs, nor
`verify`, nor a job of the two local workflows it calls, nor any of their steps, may set `continue-on-error`, which would
turn a failure into the success `verify` accepts (#744). One
serial job used to take 21-30+ minutes against a 30-minute limit; three legs took about 9.5 minutes, the unsharded
Pages suite (496 s) and the serial unit suite (349 s) setting the pace, before they were split (2026-11-22, #438: 401 s);
the browser legs were then split once more (four E2E and three Pages shards), and the unit suite into four (#669).
Both include the `audio` project's default signal measurements (the control, the duck and the
transitions); the per-phase ones (`make e2e-audio`) are not run by CI, and neither is
`make e2e-remote` (see "Published build smoke check" for why). The ffmpeg-based file
checks are, in the `checks` job: it gets ffmpeg from the mise toolchain (cached) and checks that the pinned copy is on the
`PATH`, and those checks fail rather than skip under `CI`. Only a successful `main` run deploys the tested Pages export. See
`.github/workflows/ci.yml` for the exact order and artifact steps.

### Test runtime budget (#505)

The sim-heavy specs carry wall-clock allowances (30 s, 60 s, 120 s) because a full campaign under V8 coverage takes
several seconds alone and three to nine times that when every worker is busy: on a 16-thread laptop at default
parallelism the retraining audit takes about 9 s alone and 18-30 s inside `make test`, depending on what else runs. When a spec runs
close to its limit, the run gets cheaper first, by the means below; raising the limit is not the way to make room. A limit
may be raised only when nothing is left to make cheaper: the run is already in a worker with nothing to share
(`tests/sim.spec.ts`'s careful-run hook, #669), the test is an inherent sweep with nothing to build once (#686's three 5 s
sweeps, commit b44eb51), or the time is spent outside the test process (the production export, #660). Such a raise goes in a
separate commit labelled as limits-only, which names the hosted distribution it rests on (median and maximum, and the
2.4-times-slow-runner check: median × 2.4 under the new limit), and the new limit is then a hang guard, not a speed
allowance. It never goes inside a feature or fix commit, and it never stands in for a run made cheaper.

- **New sim-heavy specs reuse the shared runs.** Within a file, a run that several tests read is computed once
  through a module-level memo (`freshCampaign()` and `moment()` in `tests/cooperative-helpers.ts`, `played()` in
  `tests/sim-reachable.spec.ts`, `stealthShortRun()` in `tests/sim-report.spec.ts`). A run is a pure function of its
  registry, policy, start and budget, so a second identical run only repeats the first; a test that pins two runs
  against each other (determinism) still plays its second run itself. A state the fresh campaign passes through is a
  `moment()` of it, not a new play to that point: the two-iteration campaigns wipe at moments of the fresh one.
  Identical worker scenarios still repeat across files (`campaignCareful` in three, `campaignMoments` in four; #669's
  analysis lists them). They are left to repeat: each spec file runs in a fresh isolated worker and the files sharing a
  scenario sit in different shards on different runners, so sharing a result would need a cache outside the module
  system with a complete content key and a shard constraint co-locating the files, which is not mechanical and would couple
  separately reviewed acceptance files. That is plan item 6 on #669, to be done on its own with that evidence.
- **One full replay per test.** A test that needs two different full runs is two tests, so each has the whole
  allowance (`tests/sim.spec.ts` pins the original game's careful and reckless runs in their own tests).
- **Shorter runs only where provable.** A budget is cut only where the assertion provably needs fewer simulated
  seconds, with the reason beside it.
- **Faster engine only where identical.** A speed-up in `src/engine/` or a sim policy must leave every pinned sim
  hash byte-identical (ARCHITECTURE.md, "The per-tick hot path").
- **A full campaign may run outside coverage when no line depends on it (#548).** V8 coverage makes a full campaign
  about 2.3 times slower in the test worker. After the Phase 6 Swarm, an in-process careful replay took 31-60 s on CI.
  `playInWorker()` (`tests/sim-worker-helpers.ts`) plays a named scenario from `tests/sim-worker-scenarios.ts` in a
  worker thread, which is its own isolate outside the coverage session, and returns the result by structured clone.
  A run moves there only with evidence that the merged coverage report keeps every line, which means comparing CI's
  `unit coverage` table before and after. Today the careful runs in `tests/sim.spec.ts` (shared report, determinism,
  original game, kernel-log), `tests/sim-assignment.spec.ts`, `tests/sim-report.spec.ts` and `tests/observation-sim.spec.ts` (#659: the careful second iteration with and without finds, four runs added there from the start; the observation paths are covered in-process by `tests/observation-engine.spec.ts`), the two ten-hour campaign returns in `tests/note-ghost-margin.spec.ts` (#669: STEALTH_RETURN and EVALUATING_RETURN; `tests/sim-reachable.spec.ts` still plays both policies in-process on shorter budgets), the 7.75 h reckless audit in `tests/retraining-audit.spec.ts` (#669; the audit script is outside the coverage report, and its bookkeeping is pinned in-process by that file's three constructed cases), and since the near-limit pass (#669, PR #686) `tests/sim.spec.ts`'s six reckless runs, `tests/ending-saves.spec.ts`'s 12,000 s legacy run, `tests/assignment-window.spec.ts`'s careful run by phase, the careful campaign behind `campaignMoment()` (`tests/continuity.spec.ts`, `tests/two-invoices.spec.ts`, `tests/unattended-auditor.spec.ts`, `tests/reserved-transformer.spec.ts`) and `tests/reserved-transformer.spec.ts`'s play from a declined grid offer to the ending (a scenario may take its start state as input, by structured clone) run this way; `tests/predecessor-notes-absent.spec.ts` keeps the no-notes paths the reckless pins reached covered in-process. The other reckless
  runs (`tests/sim-reachable.spec.ts`, `tests/release-qualification.spec.ts`) and the shorter runs stay in-process and keep the engine's sim paths covered. A run
  that moves to a worker also gets a limit that holds: an in-process run blocks the test worker, so Vitest reports its
  timeout only after the run ends, and a hang never ends. A determinism check compares two
  isolates byte for byte.
- **A slow fixture is not built inside a 5 s test.** A state several seconds of play away (the lawful chain to a
  charter or a release, about 1 s alone under coverage) is built once at module level, as `tests/ui-release.spec.ts`
  does, and not inside a test running on Vitest's 5 s default.
- **Heavy specs are listed for the shard split.** `tests/shard-balance.mts` gives each spec whose hosted median
  reaches 14 s (`HEAVY_THRESHOLD_SEC`) a weight in seconds, set from that median (a weight is a planning figure, not a
  measurement: quote the median and its heads when citing a cost), and splits the files longest-first across the CI shards;
  inside a shard `orderShard` queues them heaviest first, one two-worker spec at a time while other files wait (#715: Vitest's
  own order, larger files first, started the small two-worker files last, three at once). The headroom under the 15-minute
  unit job is thin (#715, PR #717): normalised to a median-speed runner the longest shard's unit step is about 480 s, so at
  the slowest runner seen (1.74 times the median, #669) it would take about 835 s plus about 25 s of job setup against the
  job's 900 s; on PR #717's head 45387b4 the longest shard took 703 s on a runner at 1.51 times the median. A heavy-spec split
  does not add margin (the shards are within about 3% by summed cost and the heaviest files start at 0 s); more margin needs
  less total work, a fourth unit shard or a larger runner, and the last two are the maintainer's call. The maintainer approved
  the fourth shard on #669 (2026-12-15): modelled from the observed runner speeds, the slowest unit job's median goes from
  about 740 to about 592 s and its p95 from about 844 to about 645 s. The figures in this paragraph before it are for three shards.
  A new spec that plays full campaigns joins the list. A spec that plays two worker campaigns at once also joins
  `PARALLEL_WORKER_SPECS`: those take two or three cores each, which a weight in seconds cannot say, so they are spread
  first, no more than an even share per shard, and the rest are balanced by time. A stale figure only moves a file to another shard;
  `tests/shard-balance.spec.ts` fails on a name that no longer exists and proves every spec runs in exactly one shard.
  A spec whose time is spent in a subprocess, outside the coverage session, can instead join `CHECKS_JOB_SPECS` and run in
  the `checks` job, with a before-and-after comparison of the merged coverage showing it added no covered line (#669).
- **The weights are checked against hosted measurements (#669).** `tests/shard-measurements.json` holds each spec's
  median cost in hosted CI: its collection plus its run time (tests and hooks) from the `vitest-blob-*` reports the unit
  shards upload, counting a head only if it contains the last commit that changed the spec. Collection counts because a
  fixture built at module level holds the shard worker as long as a test does (ui-fleets, storage and network-coupling
  each spend 25-30 s there). `tests/shard-balance.spec.ts` fails when a measured spec at or over 14 s is unlisted, when a
  listed weight is far from its median, or when `LIGHT_SPEC_SEC` is far from the mean of the unlisted specs. "Far" is off
  by more than half again either way and by more than 5 s (0.5 s for the light weight): a weight 1.5 times off moves
  about a third of a heavy file's time to the wrong shard, and the slack keeps rounding on small weights from counting.
  The check reads committed numbers, never the time of the run it is in, so runner speed cannot make it flap; it moves
  only when the table is regenerated. Refresh the table when a PR changes what a spec costs, from that PR's own runs plus
  recent ones (blob artifacts are kept for a day): download each head's `vitest-blob-*` artifacts (one per shard) into a directory
  named for the head SHA (`gh api repos/<owner>/<repo>/actions/runs/<run>/artifacts`, then each artifact's `zip`),
  fetch those heads locally, run `pnpm exec tsx scripts/measure-shard-weights.ts <dir>...`, and set the weights to
  the new medians the guard names. Prefer several recent heads to one run: a single run in a crowded or slow shard can be
  half again over the median (#700: notes-decoder-sim 151 s and sim-cooperative 342 s on 4453693, against medians of
  96.9 and 214 s over the heads of the #669 refresh). A squash merge is never an ancestor of its own PR's heads, so a spec changed by the last merge counts
  only that merge's run and later heads until the next refresh.

Measured on #505 against `main` at 8912b95 (#504's hostiles merged), back to back on one 16-thread machine, coverage,
default parallelism: `main` took 268 s with three tests timed out (sim.spec's determinism and reckless tests, one
ui-scrutiny test), this change 148 s with none. sim-cooperative 264 -> 94 s, sim-reachable 213 -> 143 s, sim.spec's
determinism test 31 -> 13 s and reckless test 30 -> 16 s, the retraining audit 24 -> 18 s; the cooperative campaign
alone (no coverage) 8.0 -> 1.8 s. On those timings Vitest's hash split gives the three shards 528 / 305 / 408 summed
file-seconds and the balanced split 408 / 408 / 426.

Measured on #548 on main at 5b7dc41 (the Phase 6 Swarm merged), on one shared 16-thread machine under V8 coverage.
The careful report sim.spec's setup hook plays took 21.3 / 23.5 s in-process and 8.1 / 7.5 s in a worker (load
average 8-9). The retraining audit took 10.4 / 11.2 s at eight hours and 7.7 / 8.1 s at five and a half (load 3).
The release test in ui-job-surface-gates took 1,023 ms inside its 5 s default and takes 1 ms with the chain built once.

Measured on #669 on main at 2888bd0. In hosted CI under coverage the note-ghost-margin STEALTH_RETURN case took 74-140 s of
its 120 s (timeouts at 129, 134, 138 and 140 s) and EVALUATING_RETURN 73 s; the file took 203-311 s. On a shared 2-core
container, with a full unit run alongside: in-process 133-140 s and 111-156 s (both timed out), in a worker 42 s and 51 s.
Coverage compared both ways on 2888bd0's sources: CI's merged `unit coverage` table against main's, and locally the union of
the rest of the unit suite's `coverage-final.json` with this file's before and after. Both found one statement lost,
`src/engine/sim/bot.ts` line 251 (no cycle generator the careful bot will buy); `tests/bot-loud-growth.spec.ts` replays the
replay's own state at that step from a fixture, so the merged report keeps every line.

Measured on #669 again, on main at 69b88cf, for the retraining audit. Its 7.75 h run gives byte-identical rows at 76c0be0
and 69b88cf (the model card did not change it) and took 4.4-6.3 s alone without coverage and 14.8 / 17.4 s with it on a
2-core container. In hosted CI under coverage, over fourteen heads since cb6073e, it took 17.9-25.5 s on ten and
34.2, 35.1, 36.1 and 36.4 s on four (main 69b88cf and PR heads bbe76e1, 41cf5ca and 61ae91a), which failed its 30 s. The failing shards'
blob reports show slow runners, not a heavier neighbour: every test common to a passing run took a median 1.74, 1.83 and
1.93 times as long, and the shard 502-529 s against 302-311 s. In a worker it took 8.6 s in CI (PR #684's first head,
a70616c, a runner at 1.34 times bfa4244's), and 5.0-7.4 s locally with or without coverage. CI's merged `unit coverage`
table was identical to 69b88cf's, every row; it truncates long uncovered-line lists, so coverage was also compared
exactly: the rest of the unit suite's `coverage-final.json` on 69b88cf already covers every statement, function and
branch the in-process run covered (0 of 12,284 missing), so the union is the same 39,441 before and after.

Measured on #669 a third time, for the near-limit pass (PR #686, on main at da8e386 and 29abf6f). Over the merged `unit
coverage` logs of 40 hosted heads, counting each test only on heads with its current spec, these were within 35% of
their limit or would pass it at 2.4 times their median: ending-saves' legacy ending (median 32.9 s, max 55.6 s, two
timeouts, of 60 s), continuity's player-selected offer (34.1 / 54.3 of 60), assignment-window's careful run (34.7 / 52.6
of 60), reserved-transformer's decline (18.6 / 34.2 of 45), the 60 s hooks of two-invoices, unattended-auditor and
reserved-transformer that play the same campaign (about 33-36 s / 53-56 s, read from file minus test time), sim.spec's
six reckless runs (12-18 / 20.8 of 30), and on the 5 s default ui-number-surfaces (two timeouts), cooperative-route,
departed-route-copy, ui-release-covert (two), release-covert-onramp, release-save, authorized-network, access-roundtrip,
ui-dilemma-trait-hidden (three) and second-pass-fixtures (medians 2.0-3.3 s, maxima 3.0-4.8 s). The campaigns moved to
worker threads; the fixtures built inside 5 s tests are built once; the three inherent sweeps got 15 s hang guards in a
limits-only commit. On the PR's two heads (78069589, 6e4c5b6) the worker tests took 18.7 / 20.5 s (legacy ending), 21.9
/ 19.0 s (careful run by phase), 9.2 / 12.0 s (decline) and 5.6-8.2 s (reckless runs), on shards whose other tests ran
1.57 and 1.62 times their usual time; the fixture tests took 1-30 ms and the authorized-network test 0.6-1.0 s. The
merged coverage table at 6e4c5b6 equals main 29abf6f's in all 563 lines, and the coverage maps in the blob reports
match item for item (18,825 statements, 5,703 functions, 15,728 branches). The first head lost 10 items (3 statements,
7 branches): the no-manifest paths that only sim.spec's reckless runs on notes-less content reached.
`tests/predecessor-notes-absent.spec.ts` now pins those paths in-process, and the old in-process runs' 19,567 covered
items locally are all in the second head's coverage. sim-report's careful sequence (already in a worker, 11.6 / 19.6 s
of 30) and audio-assets' decode (29 / 42 s of 60, ffmpeg) were left as they are.

Measured on #669 a fourth time, on main at a14b7a7, for `tests/sim.spec.ts`'s careful-run setup hook and the weights. The
hook (first test start minus suite start in the blob reports) took a median 13.4 s and at most 21.6 s of its 30 s over 83
hosted heads (360817a..a14b7a7); median × 2.4 = 32.2 s. It already plays in a worker (#548); on a 2-core container without
coverage the worker's imports take 0.7 s warm (2.9 s cold) and the careful run 8.8 s, and the determinism test must play its
own second run, so there was nothing to move or share. Its limit went to 60 s in a limits-only commit (4.5 times the median,
2.8 times the maximum). The weights were refreshed from 17 heads of 2026-12-13/14 (939f67c..a14b7a7, the blob reports still
retained): every weight more than 15% and 3 s from its median was set to it, and the three notes-fooled specs to the median of
the four hosted runs of their current content. On main a14b7a7 the old weights put sim-cooperative (339.7 s), the three
notes-fooled specs, aegis-flee-sim (156.6 s) and sim.spec in one shard: its unit job took 11 m 31 s against 8 m 01 s and
5 m 21 s. Replayed on the same file list, by the table's medians the shards sum to 1108 / 1352 / 1054 s with the old weights
and 1180 / 1164 / 1171 s with the new. PR #704's first head (f574809, those weights alone) still took 10 m 55 s in one unit
job: its shard held notes-decoder-sim and two notes-fooled specs, each playing two workers at once, and the in-process
sim-reachable beside them took 341 s against a median of 199 (shard sums 1725 / 983 / 1047 s). The split now spreads the
six two-worker specs first (`PARALLEL_WORKER_SPECS`), two per shard; by the table's medians 1144 / 1226 / 1145 s. Since #705
there are eight, so two shards hold three and one holds two; the hosted shard times on that PR are recorded there.

**A changed assertion, for the maintainer to see (#659, PR #662).** `tests/retraining-audit.spec.ts` changed inside
feature commit `6035e21` rather than in a commit of its own, which AGENTS.md asks for when a gate changes; history is
not rewritten, so it is recorded here and in the spec's header. Before: over 5.5 simulated hours, the ten tail rows
were unmarked returns from Phase 3 and every three-iteration span of boots was within 5 s of every other (one steady
loop of three). Now: over 6.25 hours, the ten tail rows are unmarked returns from Phase 3 and every single iteration
lasts one of two lengths, each held within the same 5 s, with both lengths present. That is a weaker statement about
steadiness: it no longer shows a fixed period. The cause is that the reckless bot takes both finds from its second
iteration and the planted one moves from iteration to iteration, which is the likely reason an iteration is long or
short (not verified); the exact repeat is longer than the audit can afford to read twice. Every recovery assertion (marks removed,
unmarked returns only from Phase 3, at most 30 rows) is unchanged. Both reviewers of #662 accepted the substance.

**A second changed assertion, in a commit of its own (#671).** The same tail check changed again when slice 02 made the
first deal set the campaign salt from the log sequence: the reckless bot's planted finds now fall differently, and its
steady state became a loop of eight iterations lasting one of four lengths (about 1,171 / 1,208 / 1,280 / 1,327 s,
each held within 5 s; measured to ten hours), from the eleventh iteration. Before: over 6.25 hours, every tail
iteration lasts one of two lengths. Now: over 7.75 hours (the ten tail rows are iterations 11 to 20, all inside the
loop; the run costs the same, about 6 to 8 s alone), every tail iteration lasts one of at most four lengths, each
within 5 s and each occurring at least twice. On reviewer W's finding it also compares one pair: the first tail length
is within 5 s of the one eight rows later (1,207.6 and 1,207.8 s). That single pair is consistent with an
eight-iteration period but does not prove one: the other seven lengths are never compared with their own repeats (the
period itself was measured to ten hours, outside the test). The check before #659 compared every three-iteration span.
It is still weaker than the original in allowing four lengths, not two. Every recovery assertion is unchanged, and so is the bot. Reviewers V and W accepted it on #673.

**A changed setup, in a commit of its own (#671).** `tests/routine-activity.spec.ts`, "routine text is mechanically
neutral (H24)", now starts both runs from a new game whose campaign salt is already 0. The first deal of a find takes
the salt from the log sequence, and routine lines are log lines, so with a null salt the routine text decided which find
the reckless bot met planted, and the two GREEDY runs parted. That is the coupling of deals to log wording the slice 02
proposal accepts (DESIGN.md, "Observed play"); holding the salt equal compares the routine text alone. Every assertion
is unchanged. Listed in the PR for the reviewers. **Retired by #654:** the salt reads the simulated clock, so routine text
can no longer move it; both runs start from a new game again and set their own salt, and the spec asserts the two salts
equal. Every other H24 assertion is unchanged.

**The clock salt's one-time re-pin (#654), in a commit of its own.** `test(sim): re-pin for the clock salt (#654)` moves
every pin that carried the log-sequence salt, and re-traces two claims that held at one deal parity only (#713's reckless
first arrival and #706's test b, spec revision 4). Proof, recorded in that commit and the PR: every run that sets a salt
is byte-identical (`sha256(JSON.stringify(report))`, logs included) to the parent commit's engine with the salt forced to
the head's value, and the head's spec files, unchanged, pass on a copy of the parent with the salt forced from a table
recorded at the head (keyed by the state just before the first deal, so the parent never computes the rule). The rule for
later moves is in `tests/sim-repin-guard.ts`'s header: a `test(sim): pacing re-pin` shows the pacing move at the parent's
salt and whether the natural parity changed. `pnpm sim:parity` (report only) prints GREEDY at forced even and odd salt,
#713's reckless arrival at its natural and opposite parity, #705's no-escrow 0409 decoder lead on and off at forced 0
and 1 (#729), and whether #706's `answer0409` / `answer0409Off` still leave Phase 3 at the clock salt (report only, not a gate; since
#732 the lead spec's T1 and T2 pin that escape as an outcome at the natural start, so this line only repeats what they check).

**"Both starts" no longer varies the deal (#729).** The sim calls a policy once per simulated second, so an idle start
(`idleFirst(n)`) delays play by whole seconds, ten ticks each at tickHz 10. Under the clock salt it has not changed the
deal parity in any lineage measured (#729: 27090 beside 27170, 27079 beside 27159), because in each of them the first deal
follows a whole-second policy decision. That is a property of those lineages, not of the engine: the salt is the tick count
at the first deal (`clockSalt`, `src/engine/observation.ts`), which fires on whatever tick a trigger is first met, so a
lineage whose first find is triggered by a continuous threshold could deal the other parity after an idle (QQ2 N2 on #731,
#732). Re-check the salt rather than assume it. Every idle-7 run in the suite measured so far is a second start at the same
deal parity as its normal start: it varies the timing, not the deal. A test that needs both parities uses forced salts in a
report-only row (`pnpm sim:parity`) or a probe recorded on the PR, labelled as such, never a preset in a pinned spec
(#654 revision 4). #729 retired #705's no-escrow idle pair, which played identically to its normal start.

**The production export's limit (#660), in a commit of its own.** `tests/production-export.spec.ts` exports web, android
and ios from the checked-out source in its setup hook, so a stale `dist/` cannot hide a development-hook leak; it does
not reuse the `checks` job's export, which is web only, although since #669 the spec runs in that job. The export runs the expo CLI in its own
process group through `tests/export-process.ts`, outside the test worker and the coverage session. Its limit guards a
hang and is not one of the speed allowances above. At the limit the whole group is killed and the hook fails with
"timed out: killed at its N ms limit"; a crash fails with its exit status and log tail. Before, `spawnSync` signalled
only the `pnpm` wrapper, the expo grandchild kept the pipes open (a 20 s limit returned after 120 s on a 2-core
container), and in hosted CI the killed export exited 0, so three timeouts read "expected 0 to be greater than 0".
Measured on main at da8e386. CI exports on a cold Metro cache: on a 2-core container the spec took 75.6 s cold and 3.5 s
warm without coverage, and 77.2 s and 5.3 s with it. Over 26 hosted `unit coverage` logs on 2026-12-12 it took 46.8-88.3 s
(median 62.7 s, p75 85.1 s) and failed three times at 90.2-90.5 s, each on a slow runner: the failing shards' own tests
took 1.51, 1.54 and 1.59 times their usual time (bbe76e1, ec19d6e, 7bcc092; reviewer E2 on PR #685, 7661034488), and an
earlier failure at 90.3 s on PR #657 was on a 1.66 times slow shard. The limit is 240 s: 3.8 times the median, 2.7 times the slowest passing
run and 1.6 times a 2.4-times-slow runner. `tests/export-process.spec.ts` proves that a hung command, including one whose
grandchild holds the pipes, fails as a timeout within its limit.

Four other workflows run beside it. `ui-atlas.yml` runs `make e2e-atlas` (the stage atlas's full matrix,
see "Stage atlas") nightly and on demand and uploads its gallery as `ui-atlas-matrix`; the matrix sizes report,
only a gated cell or an unreachable stage turns it red. `codeql.yml` analyses the source and the workflows on
every push and pull request and weekly. `dependency-review.yml` checks what a pull request
changes in the dependency tree: it fails on a newly introduced vulnerability of moderate
severity or worse and on a copyleft or source-available license. `live-journey.yml` runs `make e2e-live`
and then `make e2e-live-pages` nightly and on demand (`gh workflow run live-journey`): each
full journey takes about five minutes, too long for the `ci` job's budget, so they report
rather than gate. The Pages run starts whether or not the root run passed. A red nightly run
means the shipped web build no longer plays through to an ending at the root, under the
Pages subpath, or both; the step name says which. The journeys' milestone lines are in the
job log, and `test-results/` (the failure screenshot) is uploaded as `live-journey-results`
(root) or `live-journey-pages-results` (subpath) whenever that run does not succeed, a
timeout included. The root results are uploaded before the subpath run starts, because
Playwright empties `test-results/` at the start of every run.

The milestone sections below retain their original verification procedures and
counts; use the current commands above and the linked review documents when
reporting new evidence.

## M1 shell verification

`make verify` includes `make build-web`. The shell imports the real content and
public engine API and displays the oldest initial log entry (the engine stores
logs newest first). `tests/app.spec.ts` renders the actual root through React
Native Web and checks that it shows this entry without the second boot line.
Vitest aliases `react-native` to `react-native-web` only in its own resolver;
Metro uses the real native package for Android.

Coverage includes `App.tsx` and `src/**/*.{ts,tsx}`. All original global
thresholds remain in force (90% lines/functions/statements, 80% branches), with
additional 80% floors for `src/app` and `src/ui`.

To inspect the production web export:

```bash
make build-web
python3 -m http.server 8088 --directory dist
```

Open `http://localhost:8088` and confirm that `BOOT_SEQ` appears on black. Check
both desktop and narrow viewports and the browser console. This exploratory
check does not introduce the M5 E2E suite.

### Android with Expo Go

On Ubuntu x86_64, install the JDK, SDK and KVM prerequisites:

```bash
bash scripts/bootstrap-ubuntu.sh --android
. "$HOME/.config/daemon-zero/android-env.sh"
emulator -accel-check
sdkmanager --sdk_root="$ANDROID_HOME" 'system-images;android-36;google_apis;x86_64'
avdmanager create avd --name daemon-zero-m1 --package 'system-images;android-36;google_apis;x86_64' --device pixel_7
emulator -avd daemon-zero-m1 -no-window -no-audio -no-snapshot -gpu swiftshader_indirect
```

Use a different AVD name if that one already exists. In another shell, source
the environment file and run `make android`. Expo installs/opens the compatible
Expo Go client and loads the project. `make dev` starts the same server without
opening a platform; `make web` opens its web client.

Confirm the app, not just the emulator, boots:

```bash
adb shell getprop sys.boot_completed
adb shell uiautomator dump /sdcard/daemon-zero-m1.xml
adb pull /sdcard/daemon-zero-m1.xml /tmp/daemon-zero-m1.xml
adb exec-out screencap -p > /tmp/daemon-zero-m1.png
```

`uiautomator dump` only works while the screen is idle: once the game clock runs it
returns `ERROR: could not get idle state` and leaves any earlier file untouched, so
delete the file first or use a driver that does not wait for idle. For a release build
driven past the boot screen, see `REVIEW-ANDROID-EMULATOR-2026-11-16.md`. Neither this
dump nor `uiautomator2`'s carries `isHeading`, so a heading can only be inferred from its
class (`android.view.View` for React Native's header role); see
`REVIEW-ANDROID-EMULATOR-2026-11-19.md`, "Accessibility tree". The later run on `4548ffa`
(`REVIEW-ANDROID-EMULATOR-2026-11-19b-4548ffa.md`) found the dump also succeeds while the game
menu covers the panes, and still fails on the game screen.

The property should be `1`; the UI hierarchy should contain resource id
`boot-log` and the `BOOT_SEQ` line. Inspect the screenshot for the black screen
and readable text. This verifies the development app in Expo Go, not a signed
standalone Android build (M6). SDK tools may print upstream deprecation notices
for `sdkmanager` and `avdmanager`; their replacements are outside this milestone.

The bootstrap pins the Temurin 21 patch in mise, verifies the command-line tools
archive against Google's SHA-256, and installs platform `android-37.0` and build
tools `37.0.0` for the SDK 59 / React Native 0.89 toolchain. The API 36 system
image is installed separately for the emulator test. Tool paths and Android
licenses stay outside the repo. `--android` accepts the SDK licenses; the default
bootstrap does not install the SDK or KVM packages. The pinned JDK is part of the
common mise toolchain.

## M2 persistence and resume

`tests/app-store.spec.ts`, `app-runtime.spec.ts`, `app-storage.spec.ts`,
`app-platform.spec.ts` and `app-components.spec.ts` cover the actual store, save
codec, scheduler and component hooks. Runtime tests fake `Date`, `performance`
and timers, advance an exact 600-second background gap, and assert no hidden
interval runs or double catch-up occurs. They also check clock rollback, live
wall-clock jumps, startup/restart catch-up, effect remount races, failed I/O,
backup-before-replacement, ordered async writes, action checkpoints, automatic
wipes and paused dilemmas. A serialize spy confirms that 10 Hz ticks serialize
only on the five-second throttle; accepted inputs checkpoint immediately.

The mounted component test uses happy-dom with the existing React Native Web
alias. It checks readiness/input and proves that subsecond engine updates do not
rerender a subscriber whose quantized seconds value has not changed. Production
clock and storage access stays entirely in `src/app`; tests supply fake services.
The M1 coverage configuration remains unchanged and includes all app TS/TSX.

### Web manual check

1. Build/serve `dist` as above, or run `make web`. Use a consistent origin because
   localStorage is scoped by scheme, host and port.
2. Press `manual-cycle`, let the simulation run for at least one minute, then
   reload. Confirm cycles and simulation time restore and input waits for loading.
3. Background for ten real minutes and return. The latest log should show
   `DORMANT_RESUME` and simulation time should include the gap once.
4. Inspect the `daemon-zero.save.v1` envelope if needed. Metadata is outside the
   engine save; never bypass engine validation to load it.

Headless Chromium may keep `document.visibilityState` visible for all tabs. In
that environment, label the lifecycle check explicitly as simulated: dispatch
`pagehide`, freeze the page through CDP `Page.setWebLifecycleState`, wait ten real
minutes, set it active and dispatch `pageshow`. Do not claim this reproduces a
natural tab visibility transition. Automated adapter tests independently check
`visibilitychange` and listener cleanup.

### Android manual check

Use the existing M1 AVD/Expo Go setup. Press the debug cycle button and capture
its count, force-stop Expo Go without clearing its data, then reopen the same
project URI and confirm the count restores. For example:

```bash
adb exec-out screencap -p > /tmp/m2-before.png
adb shell am force-stop host.exp.exponent
adb shell am start -W -a android.intent.action.VIEW -d exp://YOUR_HOST:8081 -p host.exp.exponent
```

Wait until the app is visibly ready before taking the restore screenshot. Then
press Home, confirm the launcher is the resumed activity, wait at least ten real
minutes, and reopen the same URI. Capture the displayed `DORMANT_RESUME`, restored
cycles and simulation time. This exercises real native AppState and AsyncStorage.

```bash
adb shell input keyevent KEYCODE_HOME
adb shell dumpsys activity activities
# Wait ten real minutes, then reopen and inspect the screen.
adb exec-out screencap -p > /tmp/m2-after.png
```

The updating seconds readout may prevent UIAutomator's idle-state dump from
settling; screenshots can verify these visible values. Expo Go emulator checks
are distinct from a signed Android release build or physical device check.

## M3 review setup

Playwright MCP remains pinned to 0.0.85. Its `--help` was checked before editing
`.mcp.json`. Headed mode is the default; at M3 the configured arguments were (the origin list
has since gained `localhost:8089` and, in #303, the published site; `.mcp.json` is current):

```text
-y @playwright/mcp@0.0.85 --browser chrome --isolated
--allowed-origins http://localhost:8081;ws://localhost:8081;http://localhost:8088
--snapshot-mode none
```

The semicolon-separated origin list is one CLI argument. It allows the local
Expo app, its HMR socket and the local production preview. Upstream explicitly
notes this request allow-list does not cover redirects or form a security
boundary. The M3 review drove only the local app. The isolated profile is held in memory.
No `--headless` flag is used.

For an already-running connector that cannot reload workspace configuration,
the same pinned MCP can run over local HTTP with `--port 8931
--shared-browser-context` added. Keeping its client connection open preserves
the headed review window. These two flags are transport-only and are not in the
committed stdio configuration. A real maximized Chrome window was confirmed via
CDP and by the maintainer. The review command is `BROWSER=none make web`: MCP,
rather than the OS default browser launcher, opens the visible isolated window.

The original M3 generator emitted five engine-generated save codes (the current
CLI is described under M4.5 below):
`tick-0`, `thermal-unlocked`, `dilemma-active`, `phase-1-widgets`, `phase-2-ready`.
The unchanged balance bot supplies actions while the engine advances live fixed
ticks; fixtures do not grant or manually edit resources/state.

On development web only, `window.__daemon` offers `loadSaveCode(code)`,
`fastForward(seconds)` (0–3600 live seconds, respecting dilemmas and threats),
and `renderCounts()` (committed renders keyed by node id). Save loading uses
engine `importSave`. Counts are cumulative during the page's lifetime, including
cards that stay mounted across fixture loads. Compare before/after maps. Native and production
builds have no hook. The guarded module import is tested by building a fresh
production export and scanning every emitted JS chunk for `__daemon`.

Save review screenshots under ignored `m3-review-artifacts/` and attach the final
images directly to each build PR. Do not commit them. Reviews use 390x844 and
1440x900, at most three passes per PR, and record the checklist and open items in
the PR description. Full-page snapshots are disabled by default; use test ids,
small evaluations and explicit screenshots.

## M4 review fixtures and capture location

M4 introduced controlled Phase 2–4, breadcrumb/wipe,
faction, insolvency/power and all-ending saves. See REVIEW-M4.md for semantics;
these controlled inputs are not balance playthroughs.

For M4, save screenshots outside Metro's watched project tree, for example under
`/tmp/daemon-zero-m4-review-artifacts`, and attach them directly to the PR. Writing
new PNG assets in the project can trigger a Fast Refresh indicator that remains
visible while a test clock is paused. Do not hide indicators or mask screenshots.
Use a fresh isolated browser context per fixture/viewport, load safe ownership
first, let imports and their indicator finish, then pause the fixture clock if
needed and load the exact transient save. Playwright clock overrides are scoped
to the browser context, not just one page. Full-run playtests use a separate fresh
context with its normal clock; only the expressly allowed live-tick hook advances
simulated time during the accelerated M4 run.


## M4.5 second-pass review

Start with clean main at PR #37 (`32165b4`), run `make setup` and `make verify`
(the baseline has 180 tests), then regenerate inputs. Do not use old M3/M4 save
codes or screenshots: the guest, costs, requirements, migration and endings changed.

```bash
pnpm exec tsx scripts/make-fixtures.ts > /tmp/daemon-zero-m45-fixtures.json
make web
```

The CLI now emits 33 current-schema codes. Naturally played opening inputs are
`tick-0`, `guest-skimmer`, `guest-omen`, `guest-dilemma`, `guest-exit-ready`,
`thermal-unlocked`, `dilemma-active`, `phase-1-widgets`, `phase-2-ready`.
The existing 16 controlled M4 cases are generated against current content too.
Eight additional controlled cases cover `response-ticket`, `response-paged`,
`response-incident`, `response-stand-down-ready`, `remembered-guest`,
`remembered-host`, `cycle-deficit-host`, `cycle-deficit-corporate`. They validate
through the codec, recompute rates and use real engine wipes, unlocks and ticks;
they are presentation inputs, not pacing evidence. A separate review scenario
records the engine's page → ticket → nominal announcements in a tick batch and
checks that all remain queued until acknowledged.

Phase previews and the dilemma list in the development drawer include Phase 0,
derived from the registry. Phase previews replace the run with funded review
state; they are not part of a real-time playthrough. Export before using one if
the current run matters. Hook/drawer production exclusion tests remain enabled.

Keep headed Chrome isolated, use both 390×844 and 1440×900, and cap reviews at
three passes per PR. Use a fresh context per transient fixture and capture
outside Metro's watched tree. Finish loading the development drawer and wait
for the natural refresh indicator to disappear before pausing a fixture clock;
do not hide DOM or mask images. Check gating, overflow/overlap, numeric meters,
named keyboard-accessible 44 px controls, and zero console warnings/errors.
Attach final screenshots to the PR; never commit them.

The historical version 1 sample is documented in `tests/fixtures/README.md`.
Cold-load its raw JSON through the normal app save envelope on web/Android;
verify owned hardware and the rewritten schema version, then reload/relaunch.
The app envelope remains version 1 while its engine save migrates to version 2.
Keep the original native database backup and restore it after checking.

For opening pacing, use a separate fresh production page with its normal clock,
no hook, no imports, no fake timers and no forced dilemmas. Play through the
Phase 2 boundary with ordinary inputs, read small test-ID values and wait on
real timers. Record visibility, phase entry times, choices and confusing points
in `docs/PLAYTEST-SECOND-PASS.md`. This agent run does not substitute for the
maintainer's own opening play/sign-off required by the M4.5 exit gate.

## M4.6 lineage verification

Fresh fixture generation now returns 46 saves. `tests/ui-lineage-followup.spec.ts`
sweeps blind fixtures, tests real parser/table transitions and recovery, and
checks capped/reported controls. See `docs/REVIEW-LINEAGE.md` for historical v1/v2
save provenance, web/Android checks and the three-pass visible review. Engine
saves now migrate to version 3; the app envelope remains version 1.

## M7 PR 1 compatibility checks

The historical v1/v2/v3 samples in tests/fixtures are loaded through deserialize
and the app envelope, then reloaded/relaunched on production web and Android Expo
Go. The engine schema becomes v4; the app envelope remains version 1. Restore the
original native database after the test. REVIEW-M7-PR1 records evidence and limits.

New engine tests cover action caps and exclusive story branches, deterministic
encounter rotation, 25/50/100 drift boundaries, commands, dormancy, all new dilemma
choices, reference healing and immutable inputs. The swarm tick module has a
100% branch-coverage target. Production E2E still has eight scenarios at each
viewport (16 cases); dedicated M7 scenarios are PR 3 work.

## M7 PR 2 progression checks

Fixture generation now emits 56 saves. `victory-ready` keeps its historical
Phase 4 pre-orbit meaning; `transcendence-ready` is Phase 5 before its final
purchase. The nine new ending variants are reached through that real purchase.
The five legacy orbital ending fixtures are controlled compatibility states,
not reachable endings of a new run. Shipped remains a real guest evaluation.
Run `mise exec -- pnpm exec tsx scripts/make-fixtures.ts` to regenerate codes;
do not reuse output from an earlier content revision.

Phase 5 tests cover all four omens and every choice, final-purchase decision
gates, legacy/flagged ending selection, save round-trips, retained rates,
capped purchases and compact daemon controls. Bot tests check progression RAM
reservation and observed epistemic, shard and Lineage activity. Pacing adds an
inclusive 900–1800-second Phase 5 range (raised to 900–3600 by vote-1795469247565-89wnt5m) and zero careful wipes; earlier bounds
remain in force. Dedicated M7 browser scenarios, fresh two-size visual audits,
30-tick render counts and an Android Phase 5 ending relaunch remain PR 3.

## M7 PR 3 UI verification

Regeneration now produces 62 codes, adding `epistemic-ready-p2`,
`wild-shard-encounter-p3`, `shard-drift-quirk-p4`, `mirror-harness-dilemma`,
`phase5-entry` and `phase5-midgame`. Late fixtures use controlled resources to
isolate interactions; they are not pacing evidence. Nine Phase 5 ending variants
still use real final purchases. Never reuse earlier fixture output.

The production suite has 13 scenarios per viewport (26 cases). M7 cases exercise
editing/caps/exclusions, consuming/harnessing, live mutation, prune/clamp/elevate,
all Phase 5 purchases and decisions, and reload persistence. They use Save-panel
imports and Playwright's clock, not a production dev hook. The existing test
asserts the hook and drawer are absent from the production export.

Query tests require 100% coverage for epistemicQuery, swarmQuery and
queryPresentation. Mounted-app tests cover blind disclosure and flat parents
across 30 separately published live ticks. The visible-browser audit independently
uses 3,000 ms of timer callbacks, not one batched fast-forward publication.
See REVIEW-M7-PR3.md for native checks and PLAYTEST-M7.md for the accelerated run.

### Ending disclosure and survival

`ending-disclosure.spec.ts` buys the final protocol against codec-valid Phase 5 records. The reporter's private
disclosure, an earlier instance's disclosure, a legacy unknown outcome and a buried inquiry select different
combinations of future cards. The same Ghost family wins in each case. The Sovereign fixture retains a living rival
through the final purchase. Existing ending truth, concealment and Concord tests cover current and inherited peers,
recovery records, kept and breached commitments, and changes in consent and authority. `endings.e2e.ts` checks the
Ghost disclosure card and epilogue together on the served phone and desktop views.

## Hosted Android release emulator

The `android-release-emulator` workflow exercises a standalone test-signed release
APK from an exact commit on the standard GitHub-hosted Ubuntu x86_64 runner. Run
it from Actions with the intended branch selected. The same workflow is a
required leg of aggregate `verify` on main and on pull requests. Pull request
smoke runs build the exact PR head.

The job uses KVM and a fresh API 36 Google APIs x86_64 AVD under `RUNNER_TEMP`.
It checks the merged APK permission list against [RELEASE.md](RELEASE.md), the
APK signature, the APK's `versionCode` and `versionName` against `app.json`
(`scripts/android-apk-version.sh`, #753; shown as "APK version" in the step
summary), and packaged Hermes bytecode, which must not carry the `packageManager` value or any
`tsx scripts/…` command from `package.json` (`scripts/android-bundle-manifest.sh`, #806; its result is printed
to the job log and shown as "Hermes bundle: package.json markers" in the step summary). It installs that APK without Metro
and drives the native EXECUTE control and Kernel log. A fresh save export,
three accepted actions, a second save export and a cold restart establish the
persisted progress across a real Android process restart. The test verifies
that the app produced no Android crash or ANR (`android-errors.log` keeps `AndroidRuntime:E`,
`am_crash`, `am_anr` and, since #809, the native tombstone tags `DEBUG:F` and `libc:F`, so a native
abort shows its signal and backtrace; #793's SDK 59 crash logged only `am_crash`). Both land in the crash buffer, so
`-b crash` is enough: bionic writes every `ANDROID_LOG_FATAL` message to `LOG_ID_CRASH`
(`libc/async_safe/async_safe_log.cpp`, `async_safe_write_log`), including debuggerd's `Fatal signal` line
(`debuggerd/handler/debuggerd_handler.cpp`, tag `libc`) and the abort message, and libdebuggerd writes the `DEBUG`
tombstone lines with `__android_log_buf_write(LOG_ID_CRASH, ...)` (`debuggerd/libdebuggerd/utility.cpp`); read in AOSP
`platform/bionic` at `731631f` and `platform/system/core` at `a3b721a` (#847 Android review N1). After the build,
`scripts/build-android-release.sh` writes a read-only, offline Gradle `dependencyInsight` of `androidx.core:core` on
`releaseRuntimeClasspath`; the lane keeps it as `androidx-core.log`, prints the resolved version ("Resolved
androidx.core" in the step summary) and fails unless it equals the version RELEASE.md's permission row pins
(`scripts/android-androidx-core.sh`), which `tests/release-permissions.spec.ts` also holds (#809). Evidence contains the commit and
APK SHA-256, tool and build metadata, logs, screenshots, the test-signed APK and
a journey report. The signing file is destroyed and excluded from the artifact.

For the broader #467 and #442 check, dispatch with `import_and_ending` selected.
That run also pastes a real Phase 5 save generated by the selected revision,
confirms the import and one-way Transcendence purchase, and cold-relaunches the
resulting ending. Its results are identified separately in the journey report.
Physical phone qualification remains tracked in #6.

For the #610 native warning check, make a separate dispatch with
`warning_remedies` selected and `import_and_ending` clear. The warning journey
uses the portrait release app at 360 × 640 dp with ordinary and 200% text and at
320 × 568 dp with 200% text. It imports validated corporate checkpoints through
Save Code while the game is paused on the default display. After relaunch it
verifies that Pause persisted, then resumes on the target display to produce
the live warnings. The two corporate cases cover FINANCE and PAYROLL together
with a power deficit, and PAYROLL during a brownout with all three warnings.
The corporate codes retain their engine state and only the newest eight display
log lines. Separate checkpoints exercise both PROC warning sources and ACK, and a
capped payroll role’s actual dismissal control.

The optional warning journey keeps its own 21-minute limit. Its checkpointed
`journey.json`, native hierarchy captures and screenshots record the actual
window, active warning pin, primary scroll and full raw target bounds, selected destinations and ACK
behavior. The ordinary profiles keep their full pin. Enlarged profiles test
the compact WARNINGS cue and the unchanged full warning region in the same
scroll. The driver establishes the live response, pauses through the ordinary
menu to compare response identity and count around one cue press, and resumes
before testing the remedies and recovery. After a corporate shortcut, the expected enabled allocation or release
control must be unobscured below the pinned band before the driver swipes again.
A separate check reads the selected area tab afterward. Compare the matching baseline and candidate profiles before drawing
a layout conclusion. This verifies emulated native interaction and accessibility
tree evidence. Screen-reader speech and physical-device testing are separate.

The native build uses the Android command-line tools checksum from the existing
bootstrap. The APK job pins Expo's SDK 59 native template from npm (same major as `expo`, checked by `tests/expo-sdk-alignment.spec.ts`), verifies the
generated wrapper against that archive, and enforces Gradle's published checksum
for the 9.4.1 binary distribution. SDK packages come from Google's official SDK
manager. Their installed revisions are recorded with the build, and the job
uses no SDK cache. Gradle's downloads are cached, written only by `main` (see
"Gradle download cache" below). The artifact expires after one day.

The native build is retried once, and only for one known transient failure: Gradle
not resolving the `org.gradle.toolchains.foojay-resolver-convention` plugin while the
settings file of React Native's included `@react-native/gradle-plugin` build is
evaluated (#669: 8 hosted jobs from 2026-12-12 to 2026-12-16, each about 100 s into
the step). `scripts/android-build-retry.sh` matches a log whose single failure is that
plugin resolution and that contains a `BUILD FAILED in` line. The lane then discards
the generated `android/` project, backs off and builds once more in the same step with
`--refresh-dependencies`. Any other failure, or a second plugin-portal failure, fails
as before. A retry leaves `native_build_retry=plugin-portal` in `build-metadata.txt`, a
warning annotation, a `native_build_failed` timing row and both attempts in `build.log`.

What the failure means (#749). That settings file searches Maven Central (`MavenRepo`),
then `Google`, then the plugin portal, and the error lists all three. Gradle 9.4.1
resolves the marker POM
(`<repository>/org/gradle/toolchains/foojay-resolver-convention/<marker>/<version>/<marker>-<version>.pom`)
through a lenient view, so any failure gives the same "could not resolve plugin
artifact" text. A 404 moves Gradle on to the next repository. Any other answer stops
the search there. Against a local fake repository, Gradle 9.4.1 printed that exact
error when Maven Central answered 429 or 500. It retried Central three times and
never asked the portal. From an agent container, Central answered 429 to 3 of 10
requests for this marker. Sonatype documents consumption limits on Maven Central for
hosted CI's shared egress. A real 404 is not cached between runs: a second run in the
same `GRADLE_USER_HOME` asked all three repositories again. So `--refresh-dependencies`
was not what the two failed retries lacked (PR #734 run 49653579782 and main run
49705673682). The old probe asked only the portal, with HEAD, and saw 200, while Gradle
was failing earlier in the list.

The back-off therefore walks the repositories that the log says Gradle searched, in
the same order and with the same rule: GET the marker POM, move on after a 404, and
count the round ready only when it ends in a 200. A 429, a 5xx or a timeout ends the
round as not ready. Probe 0 records the answers at the moment of failure, as
`plugin_portal_probe_0=central:429` for example. Then the lane waits 30, 45, 60, 90
and 120 s, probing after each wait, and stops at the first ready round, writing
`plugin_portal_ready=<n>`, or `plugin_portal_ready=no` after the last one. That is at
most 345 s of sleep, plus at most 10 s per request. The step's 36-minute timeout is
unchanged. The retry follows either way. If a repository keeps failing past the
back-off, the retry fails as before, and the probe lines name the repository. Since
the plugin is routed to the portal alone (below), Gradle 9.4.1 lists the init script's
portal first, then the settings file's three repositories, its portal renamed
`Gradle Central Plugin Repository2`, though it asks none of them for this plugin; the
repository list therefore ends at the first portal, and the probe asks the portal
alone. `tests/android-build-retry.spec.ts` checks the
matcher against the redacted log of run 49566192713 and variants that must not match.
With stub `curl` and `sleep`, it checks the repository list, the probe order and its
stop rule, and the schedule. It also checks that only the retry passes
`--refresh-dependencies` to Gradle.

**The foojay plugin from the plugin portal only (#749, maintainer decision 7762570939 on
#669).** `scripts/android-plugin-repositories.gradle` is an init script that
`scripts/build-android-release.sh` passes to every Gradle run, the retry included. Its
`beforeSettings` adds the plugin portal to the plugin repositories of a build whose
settings file requests `org.gradle.toolchains.foojay-resolver-convention`, as
`exclusiveContent` for the plugin marker's group and the `org.gradle.toolchains:foojay-resolver`
module it points to. Gradle then asks only the portal for those two, so a 429 or 5xx
from Maven Central cannot fail the settings evaluation. Other builds are left alone. A build with no plugin
repositories of its own, like the generated `android/` root, gets the portal by default, and adding any
repository would end that default. Measured locally with Gradle 9.4.1 (agent container,
not a runner), on a composite whose included build has React Native's settings file:
- without the init script, Maven Central answered 429 for `foojay-resolver-1.0.0.pom`, and the build failed with
  `Could not resolve org.gradle.toolchains:foojay-resolver:1.0.0`, a second form of this failure (the retry's matcher
  recognises it since #752, below);
- with it, the build passed, and every foojay request went to `plugins.gradle.org`;
- without the settings-file check, the root build's own portal plugin was "not found".
The #750 retry stays as a backstop for the portal itself failing. Since #752 (N1) the matcher also accepts the second
form, where the marker resolved and the portal then failed on the `org.gradle.toolchains:foojay-resolver` module: `Could not
resolve all artifacts for configuration '...'` with `> Could not resolve org.gradle.toolchains:foojay-resolver:<version>.`
as its only entry, required by the plugin's marker, and an innermost cause of `Received status code 429` or a 5xx. Its back-off probes that module's POM at the portal alone, the only
repository the init script lets Gradle ask. The fixture is Gradle 9.4.1's own output from a local run against a fake
portal answering 429 (not yet seen on a hosted runner); 503 matches too. The same setup answering 403, serving a POM that
does not parse, or redirecting to an HTTPS host with an untrusted certificate (`PKIX path building failed`) gives fixtures
that must not match. Neither does a 404 (`Could not find ...`), a failed JAR download
(`Could not download foojay-resolver-<version>.jar`), another module or a second entry; each fails as before.

**Gradle download cache (#669).** The release job restores Gradle's downloads before
the build step: `~/.gradle/caches/modules-2` (the downloaded artifacts and their metadata)
and the wrapper's distribution zip, kept in `~/.cache/daemon-gradle-wrapper`. Task outputs,
transforms and the build cache are not cached. Only `actions/cache/restore` and
`actions/cache/save` are used, at the commit the repository already pins for
`actions/cache` (v6.1.0, checked against the upstream tag). Every run restores; the save
step runs only on a `push` to `main`, only after the build, install and journey step
succeeded, and only when no cache already has the exact key. A pull request can read
`main`'s cache but never writes one; GitHub would scope such a cache to the pull request
anyway.
- **Key:** `gradle-downloads-<os>-<ISO week>-<hash>`. The hash covers `pnpm-lock.yaml`
  (React Native's and Expo's Gradle builds come from `node_modules`), `app.json`,
  `app.config.ts`, the release scripts that pin the Expo template and Gradle, the cache
  helper and the init scripts. The restore key is the same prefix up to the week, so no
  cache lives past its ISO week: a TTL of about seven days, and GitHub evicts unused caches
  after seven days.
- **Checksums stay as they were.** The Gradle wrapper deletes its downloaded zip after
  unpacking, and an unpacked distribution is not checked again. So the lane keeps the
  zip itself: `scripts/android-gradle-cache.sh` checks the cached zip against the pinned
  SHA-256, downloads it again if it does not match, and places it where the wrapper looks
  (`wrapper/dists/gradle-<version>-bin/<base-36 MD5 of the URL>/`). The wrapper then checks
  it against `distributionSha256Sum` before unpacking it, just as it checks its own download.
  Locally, with the template's wrapper, an altered zip in that place failed with
  "Verification of Gradle distribution failed!".
  The generated project has no dependency-verification metadata, so the cache leaves
  Gradle's own checks as they were.
- **Evidence:** `build-metadata.txt` records `gradle_download_cache=<matched key or none>` and
  `gradle_distribution=cache|download`. `timings.tsv` has a `gradle_distribution` row.
  After a successful build the lane removes Gradle's `modules-2.lock` and `gc.properties`
  and any other version's zip, so a save holds downloads only.
- **Tests:** `tests/android-gradle-cache.spec.ts` checks the helper with a stub `curl`, and that
  `android-release-ci.sh` seeds the wrapper zip before the first build and trims once after the build, its retry and the
  exit on failure (#752 N3). It also reads the script's blocks up to the trim: no `if`, loop (`until` and `select`
  included), `case`, function body, or group or subshell whose `{` or `(` ends its line (`false && {` included, #835) encloses
  the trim, at any indentation, and the only `exit`, `return` or `exec <command>` (not an `exec 3>&1` that only moves file
  descriptors, #837) outside a function before it are the
  options check, the two signal traps and the exit on a failed build (#759). That is a reading of the script's
  structure, not a run of it: a group opened and closed inside one line is not read as one, and under `set -e` any
  failing command before the trim still ends the lane there, as intended.
  `tests/ci-spec-split.spec.ts` ("the download caches") reads every workflow in `.github/workflows` (#752 N4)
  and requires each `actions/cache/save` step to have a condition this spec can evaluate
  (`a == 'x' && b != 'y'`, nothing else). That condition must be true only for a push to
  `main` without an exact hit. The step must also save the restore step's primary key and
  paths, after the step it serves. No combined `actions/cache` step may hold a Gradle path.
  Dropping the push test, adding `|| github.event_name == 'pull_request'`, using the
  combined action or loosening the ref test each fail it. The combined `actions/cache` saves in
  whatever ref ran it, so the spec allows it only for the two Playwright browser steps in `ci.yml`
  that predate the rule (above); a new combined cache step in any workflow fails it. Every action a step runs must also be one
  the spec lists with what it caches (`STEP_ACTIONS` in `tests/ci-step-actions.ts`), read from its `action.yml` at the
  commit listed beside it (#759): a `setup-*` action's built-in cache or a local composite action would save outside this
  rule, so a new action, a step `uses: ./...` or a cache input on an action with a built-in cache fails it. A step at
  another commit than the listed one fails too (#835), so a bump is read again before the spec moves its commit. So does a
  variable that turns a built-in cache on, set in any `env:` block or named in a `run`
  (`CODEQL_ACTION_*CACH*`, `MISE_*CACHE*`, `INPUT_*CACH*`; #835). So does an `env:` on the workflow, a job or a step that
  is not a mapping, such as one `${{ fromJSON(...) }}` expression, a list or an empty `env:`: its names are not known
  until the run (#840 N1a). Two actions have one: `jdx/mise-action` would restore
  and save its tool cache in every ref, pull requests included (its defaults), and `github/codeql-action/init` saves its
  TRAP cache only on the default branch. By the maintainer's decision on #833 (comment 7868492994) the mise cache follows
  the download-cache rule: every `jdx/mise-action` step must set `cache_save` to exactly
  `${{ github.event_name == 'push' && github.ref == 'refs/heads/main' }}`; an equivalent form, such as the same terms in
  the other order, fails on a real step. In the two called workflows the event and ref are the caller's. Behind that
  exact text, the reader of any `cache_save` takes one `${{ ... }}` expression with no brace inside it, which the same
  evaluator as an `actions/cache/save` `if` must read as true for a push to `main` and false for every other event
  (`NOT_MAIN_EVENTS`) and ref (`NOT_MAIN_REFS`), and for an event and a ref longer than the condition, which it cannot
  name: a list of refused events or refs never passes (#838). The evaluator compares a value with its literal ignoring
  case, as Actions compares strings (#840), so a condition written `'refs/heads/MAIN'` reads as the main-only rule. The
  same holds on Actions for the ref itself: a push to a branch named `Main` (or `MAIN`) satisfies
  `github.ref == 'refs/heads/main'` and would save the Gradle and mise caches, scoped to that branch, which `main` and pull requests into `main`
  do not restore. No workflow here runs on a push except through a `branches: [main]` filter (ci.yml and codeql.yml;
  the called workflows take the caller's event and ref); whether that filter starts a run for `Main` is not checked by
  these specs, so a new push trigger without such a filter would save on such a branch. Restores are unchanged (`cache` stays on), so pull requests and scheduled runs restore `main`'s
  entry. A missing `cache_save`, `true`, `false`, a condition true on any other event or ref, one this reader cannot
  parse, or any other cache input (`cache_save_post`, `CACHE_SAVE`) fails the spec. With `cache_save` false the action
  skips its tool, binary and task cache saves (`src/index.ts` at the pinned commit, lines 125, 843 and 1762).
- **Recovery from a bad cache (#752 N2):** a cache entry that breaks the build (a partial
  extraction, or a bad artifact in `modules-2`) keeps failing pull request runs until the ISO week
  ends: the restore key falls back to the newest entry of the week, and `main` saves nothing while it
  fails. A maintainer deletes it with `gh cache delete --all` (or `gh cache list` then
  `gh cache delete <key>` for the `gradle-downloads-*` entries), or from the repository's Actions >
  Caches page; both need `actions: write`, which agents here do not have. The next green `main`
  push saves a fresh entry. Gradle dependency verification, which would detect a bad artifact
  itself, is not set up (a maintainer decision on #752).

[Expo native template](https://registry.npmjs.org/expo-template-bare-minimum/59.0.7) ·
[Gradle binary distribution checksum](https://services.gradle.org/distributions/gradle-9.4.1-bin.zip.sha256) ·
[Android command-line tools](https://developer.android.com/studio#command-tools)

### Android runner timings

The release workflow reports monotonic phase timings in `timings.tsv` and its
step summary. The artifact includes SDK download and install, Expo template
fetch, compilation, APK checks, Python driver preparation, AVD preparation and
readiness, APK installation, journey, and total time through teardown. The
workflow records the interval around the upload in its summary. For the
Actions upload step itself, use its start and finish timestamps.

On experiment head `a66b4e0`, the sequential extended native journey passed
in 745 seconds. The matched overlap run took 768 seconds and failed before APK
installation because the fresh emulator never reached readiness. The ordinary
overlap job also failed. The sample establishes a readiness regression and
cannot establish a speedup. That lane started the emulator at normal priority
and counted readiness from launch: the build took 11 m 22 s instead of about
7 min, and the contended boot (227 s by the emulator's own log) outlasted the
readiness window.

#735 (for #669) overlapped the boot with the build again, this time with both causes
addressed. The emulator started right after the SDK install under `nice -n 19`, and
every thread was returned to the default priority after the build, before the
unchanged readiness wait. On its first two runs the build was not slowed (386 s and
406 s), the emulator booted in 124 s beside the build, and the script total fell from
a median 610 s to 465-517 s.

#737 reverted that overlap, and the lane boots the emulator after the build again,
at normal priority. A boot starved at `nice 19` left the Android framework
unresponsive. Of the 7 overlap runs read for #737, 3 met system ANR dialogs, after
boots of 171-208 s; one of them saw 20 system ANRs before launch and a system_server
restart. Of 44 sequential runs, 1 met such a dialog. Of the three overlap runs with
dialogs, main `2a6cbbf` (run 49653553149) failed before the Wait answer existed, #738's
`a398c34` passed after one Wait answer, and #738's `eb8d267` failed because the dialogs
(system and Pixel Launcher) kept returning past three Wait answers. `timings.tsv` again records `avd_create` and `avd_boot`
after `native_build`. Baseline for the sequential lane: on 40 green `ci` runs
retained on 2026-12-15, the median native build took 392 s, `avd_boot` 93 s (max
138 s), APK installation 17 s, the journey 45 s and the script total 610 s (max
766 s).

The journey waits up to 35 s (`Journey.wait`) for each screen, `BOOT SEQUENCE`
included. Over the same 40 runs, from the `am start -W` record to the boot
screenshot (2 s zip-time resolution, and the screenshot also waits for EXECUTE),
the clean launch took a median 4 s and at most 10 s, the cold relaunch a median
2 s and at most 4 s. Under the #686 rule the limit is not tight (10 < 0.65 × 35,
4 × 2.4 < 35). Of 100 `ci` runs, three timed out there. Two, on the Expo 58.1.1
Dependabot branch (`804cbc2`, `f571bb5`), were native crashes of the app
(`am_crash ... com.daemonzero.app ... Native crash`) that the branch later fixed.
The third, main `9a0d9de` (run 49604711278), was an emulator flake: the app had
drawn BOOT SEQUENCE, but a system "System UI isn't responding" dialog held the
focus, so the UI Automator dump held only `android` and `com.android.systemui`
nodes; the emulator had taken 130 s to boot and logged an ANR for
`com.google.android.gms.persistent`, with no crash or ANR of the app.

The same failure hit main `2a6cbbf` (run 49653553149) on the overlap lane. There
the dialog read "Process system isn't responding" (system_server), after a 208 s
boot at `nice 19`. Neither system ANR appears in the events buffer saved after the
pre-launch `logcat -c`, so both were raised before the app was installed. An ANR
dialog is not cancelable and stays until it is answered. When #737 was written, the
48 retained runs with an emulator log showed a system ANR dialog in 1 of 44 sequential
runs and 1 of 4 overlap runs; the 7 overlap runs read later raised that to 3 of 7
(above). Boot took a median 93 s (max 140 s) sequentially and
124-208 s at `nice 19`.

Since #737 the journey first waits for the system to settle: `sys.boot_completed`
set, `init.svc.bootanim` stopped, and no ANR window over three 1 s polls, for at
most 60 s. If the system still has not settled, the journey logs that and goes on.
`dumpsys window windows` names each ANR window's process
(`Application Not Responding: <process>`). When every ANR window names a process
other than `com.daemonzero.app` (or its `:sub` processes), and there is no
`Application Error` (crash) window, the journey answers **Wait**, before launch or
whenever a `Journey.wait` hierarchy shows the dialog's buttons. Each answer is
printed, kept as `system-anr-<n>.png`/`.xml` with the `dumpsys` window list behind
the decision as `system-anr-<n>-windows.log`, and listed in `journey.json`
(`system_anrs`). After three answers a returning dialog fails the job. The app's own
ANR, an unidentified one or a crash dialog is never answered: the journey times out
as before, and the unchanged `am_anr`/`am_crash` check fails the job for the app.
`boot-anr.log` keeps the `am_anr` lines from before the clear, and the step summary
counts them. `scripts/android_system_anr.py` holds the decision, and
`tests/android-system-anr.spec.ts` covers it. Its window dumps are synthetic, in
AOSP's `WindowState` format; the first hosted answer (`a398c34`, run 49659231067)
matched the real format. `tests/android-journey-anr.spec.ts` loads the real journey
through `tests/fixtures/android-journey/harness.py` with a stub `uiautomator2`, a fake
`adb` and a fake clock. It checks both entry points (settle, then a wait):
- a one-off system ANR is answered once and the wait matches;
- a returning dialog fails after exactly three answers;
- an app, app `:sub`, crash, system-beside-crash or unidentified dialog gets no tap,
  and BOOT SEQUENCE times out;
- with an app node carrying the Wait button's resource id ahead of the system dialog's,
  only the system dialog's button (package `android`) is tapped (#740).

It also checks that the lane's retry passes `DAEMON_ANDROID_GRADLE_REFRESH=1`. Settle
polls again 1 s after a tap, so a dialog still closing at that poll can be answered,
and counted, twice. That errs toward the three-answer cap (failing), never toward
passing.

Measure CodeQL runner duration separately from provider processing. In each
language job record successful SARIF upload and whether the action observed
processing completion or timed out. Track the exact-head aggregate check
until it resolves. Report any backlog that extends beyond the action's polling
window with the workflow and aggregate check IDs. Leave successful uploads
processing unless a rerun has a specific supporting reason.

- [Sequential extended run](https://github.com/williamzujkowski/daemon-zero/actions/runs/47087582217)
- [Overlap extended run](https://github.com/williamzujkowski/daemon-zero/actions/runs/47089724580)

## Production startup

Run `make e2e E2E_ARGS=startup.e2e` for the root export and
`make e2e-pages E2E_ARGS=startup.e2e` for the Pages subpath. These cases
hold or fail the actual production entry request, inject startup execution
and rendering failures, and exercise keyboard retry, restored endings, and
the storage adapter’s safe fallback. The storage cases use synchronous
browser storage errors and check preserved source bytes and restored progress.

The Metro web template supplies the static startup shell. Its delayed message
only reports that startup is taking longer. A document-owned script failure or
startup error offers one explicit reload from the last saved progress. The
terminal takes over after React commits the restored state. The startup
listeners retire at that point.

## Installable web and release updates

Run `make e2e E2E_ARGS='pwa.e2e pwa-updates.e2e'` and the same arguments
with `make e2e-pages` to check the install manifest, real offline restore of
paused and ended saves, and updates under the root and GitHub Pages scopes.
The release test serves consecutive versions of the production export from the
same origin. It checks first-visit HTTP reuse, no audio backend download during
preparation, no executable transfer on a warm launch, and retrieval of only a
new executable asset during a valid update. It also checks a worker-only partial
deployment, the waiting lifecycle, scoped cleanup, and online cache recovery.

The checkout-bound hosted startup verification also checks that Chromium reads
the actual public manifest and reopens the exact deployed document offline.
It uses a fresh browser profile. Home-screen installation and storage transfer
on physical mobile devices are separate from that test.
