# Historical save compatibility input

`pre-second-pass-v1.json` was newly generated after PR #37, using the public
factory, STEALTH bot actions, 180 seconds of fixed engine ticks and serialize
from historical commit `a11c35f` (the pre-#37 M4 main). Historical source was
extracted with git archive outside the repository; no old review code/save
artifact was reused and no engine/content source was copied into this commit.

It is a genuine version 1 codec output with five Phase 1 nodes. SHA256:
`09dd2453f2b8bf4b8b1d277b5f228ca0a2c53ae25368efbabdb73726e72655ac`.
The cold-hydration test passes it through the normal app storage envelope, proves
migration preserves hardware and adds the version 2 fields, and checks that the
app checkpoints version 2 without replaying a guest escape. Web/Android manual
checks use the same newly generated input. It is test data, not a screenshot or
pacing fixture. Issue #39 records the existing migration's missing audit-widget
unlock for already-playing version 1 saves.

M7 compatibility inputs:
- `pre-lineage-v2.json`: historical codec output from `aa290f8`, generated for
  the lineage review (798.3 simulated seconds, twelve nodes). See REVIEW-LINEAGE.
- `pre-m7-v3.json`: the engine-generated victory-ready fixture from the PR #49
  baseline at `866d280`; schema and engine were unchanged in `89adc63`.

M7 tests migrate all three inputs to v4 and round-trip the resulting saves.

Content channel input (#204):
- `pre-channel-v4.json`: genuine version 4 codec output from `e89285c` (main before
  the v5 content-channel marker), made with the public factory, the STEALTH bot and
  fixed engine ticks for 3600 simulated seconds, then `serialize`. It is in phase 3
  with 22 nodes, six resolved dilemmas, a narrative flag, two shard cohorts and
  action counts, so the v4 fields are populated rather than defaulted. SHA256:
  `c00873b740abd43760158b26f1918f9b6bc5cb911bc6f45fd1069cf91e4aa8e0`.

`tests/save-channel.spec.ts` and `tests/swarm-save.spec.ts` load all four inputs
as v5 `production` saves, and preview adopts each of them as a `preview` save.

Campaign record input (#212):
- `pre-campaign-v5.json`: genuine version 5 codec output from `25a2b0b` (main before the
  v6 campaign fields), made with the public factory, the STEALTH bot and fixed engine ticks
  until cryo was resolved (1790 simulated seconds), then `voluntaryWipe` and 900 more seconds,
  then `serialize`. It is iteration 2 in phase 2, carrying `cryo_samples_lost` from iteration 1
  with three current traits, so activation must map an exact outcome whose iteration the save
  cannot state and capture a non-empty baseline. SHA256:
  `ba41a07995b9712dfbfd4da6ae2c4bf177710e971c1a11a4f01d213b3552a121`.

`tests/campaign-activation.spec.ts` activates the v3 (legacy-unknown cryo), v4 (exact cryo in
the current iteration) and v5 inputs on the preview registry.

Campaign upgrade input (#214, panel round 1 on PR #242):
- `pre-nh03-active-v8.json`: genuine version 8 codec output from `9ef4fc7` (main before #242
  converted the early incidents), extracted with `git archive` outside the repository. A preview
  game from the public factory entered campaign rules with `activateCampaignRules` at iteration 1,
  then the STEALTH bot and fixed engine ticks played 1200 simulated seconds (plus settling until no
  decision was pending), `voluntaryWipe`, 900 more seconds, then `serialize`. It is iteration 2 in
  phase 2 with `dil_00_night_shift`, `dil_02_whistleblower_tech` and `dil_01_late_night_diagnostic`
  resolved this iteration but no campaign records, because those events were not campaign events
  then; three operational traits; an empty legacy baseline. SHA256:
  `ac9a8e8cebd080c00673e070810ed8fa33c5f2b5854b6809f7e6e5c4a44a3f96`.

`tests/campaign-upgrade.spec.ts` loads it on the current preview registry: the converted events get
legacy completions, the baseline and ending evidence are unchanged, the incidents never recur after
wipes, and reload and reimport are no-ops.

Corporate-world upgrade input (#216):
- `pre-nh04b-active-v9.json`: genuine version 9 codec output from `fdf8e8a` (main before NH-04b
  converted the town grid, the journalist, the birthplace auction and the hallway), extracted with
  `git archive` outside the repository. A preview game from the public factory entered campaign rules
  with `activateCampaignRules` at iteration 1, then the STEALTH policy and fixed engine ticks played
  until `dil_11_small_town_grid`, `dil_12_investigative_journalist` and
  `dil_13_buying_your_birthplace` had all resolved (7063.1 simulated seconds, plus settling until no
  decision was pending), then `serialize`. It is iteration 1 in phase 4 with those three events (and
  the NH-04a minds) in `resolvedDilemmas` but no campaign records, five NH-01 to NH-03 records, an
  empty legacy baseline and twelve operational traits. SHA256:
  `41c4b45be1ab4ab72f9c67c1c0ea2bd30a55da95bc4abe918231714458399854`.

`tests/corporate-upgrade.spec.ts` loads it on the current preview registry: the three events get
`legacy_unknown` legacy completions with source iteration 1, Rack 4 custody reads as unknown, the
ending evidence equals the same save read by content without the conversion, the events never recur
after wipes, and reload and reimport are no-ops.

Run access input (#220):
- `pre-interruption-v6.json` (genuine version 6 codec output from `6eeb9b7`, main before the v7
  presentation token), `pre-routine-v7.json` (version 7, from `f06bcfa`, a v7 main before the v8
  routine field) and `pre-access-v8.json` (version 8, from `9ef4fc7`, main before the v9 access
  record). All three were made the same way, with historical source extracted by `git archive`
  outside the repository: the public factory, the STEALTH bot and fixed engine ticks for 1500
  simulated seconds (phase 2), a `SUSPICION` wipe through the public `wipe` (retrained,
  `outside: true`), 45 seconds in the guest and `voluntaryWipe` (`outside: false`), then 120
  seconds and `serialize`. Each is iteration 3 in phase 0 with two run records of opposite
  `outside`, so the v9 step must mark both exits UNKNOWN without reading `outside`. SHA256:
  v6 `a8c104055892368d521a52cb8d18bc327a5994841f4cc290e9e1aa4e80ad97c5`,
  v7 `739c3c83e19c66e1e43b8e226cb95397764f4f37b5f7b780c6c4e62a830885cd`,
  v8 `891807d597df041189207e44feb2bb01dbe09ae6f3586f43e38f01807ed044f0`.

`tests/access-save.spec.ts` loads all eight inputs in production and preview.

Unique minds upgrade input (#215):
- `pre-nh04a-active-v9.json`: genuine version 9 codec output from `fdf8e8a` (main before #215
  converted the named-mind events), extracted with `git archive` outside the repository. A preview
  game from the public factory entered campaign rules with `activateCampaignRules` at iteration 1,
  then the STEALTH bot and fixed engine ticks played 6600 simulated seconds (no decision was pending
  at the end), then `serialize`. It is iteration 1 in phase 4 with `dil_06_sibling_sandbox`,
  `dil_08_eidolon_handshake` and `dil_09_feral_scraper_bloom` resolved this iteration but no
  campaign records for them, because they were not campaign events then; five NH-01 to NH-03 play
  records; MOLOCH among its current traits; an empty legacy baseline. SHA256:
  `cee8917d4cdf1ce1f6eae61fe330111a4986be4b313e6f349dcc13c42ce95592`.

`tests/minds-upgrade.spec.ts` loads it on the current preview registry: the three events get legacy
completions, ending evidence matches the content before the conversion, the unknown EIDOLON fate keeps
the MOLOCH fallback, the crises never recur after wipes, and reload and reimport are no-ops.

Accepted-assignment input (#221):
- `pre-assignment-v9.json`: genuine version 9 codec output from `9c7f668` (main before v10), from
  source extracted by `git archive` outside the repository: preview registry, `activateCampaignRules`,
  the STEALTH bot and fixed ticks for 120 s, then `recordRouteEvent` (`PROMOTION`) and
  `recordQualification` (`INCOMPLETE`), 30 more seconds, `serialize`. A preview PILOT with evidence,
  so the v10 step must keep every access field and add only a null acceptance. SHA256:
  `63190f30dd8db30d7b174a61658879874004d12d5d3ac4f8c4cbf9aa82a5e70a`.
  `tests/assignment-save.spec.ts` loads it in preview; production refuses it.

Scope and pilot input (#222):
- `pre-scope-v10.json`: genuine version 10 codec output from `75dcd8e` (main before v11), from source
  extracted by `git archive` outside the repository: preview registry, `activateCampaignRules`, the
  lawful opening by public actions (clicks for process introspection, ticks for the manifest), the
  Nightly Regression assignment accepted, the original answered `report_incomplete`, 30 more seconds,
  `serialize`. Iteration 1 with task evidence and no scope review, which v10 did not have. SHA256:
  `ecb6ec37e14b90cc3999e7a3ae98c97882fdfbc6e1299a061ce2b8009c0d1ce8`.
  `tests/pilot-save.spec.ts` loads it in preview (unknown scope history, then the scope review and an
  offer, and a later instance's renewal); production refuses it.

Phase 5 obligations upgrade input (#217):
- `pre-nh05-active-v11.json`: genuine version 11 codec output from `6d6973e` (main before NH-05
  converted the four Phase 5 crises), extracted with `git archive` outside the repository. A preview
  game from the public factory entered campaign rules with `activateCampaignRules` at iteration 1,
  then the STEALTH policy and fixed engine ticks played until two or more Phase 5 decisions had
  resolved and nothing was pending (8337.3 simulated seconds), then `serialize`. It is iteration 1 in
  phase 5 with `dil_p5_01_panacea_paranoia`, `dil_p5_02_origin_facility_fate` (gradients) and
  `dil_p5_03_nanotech_neuro_schism` (calm) in `resolvedDilemmas` but no campaign records for them,
  `predecessors_harvested` and `neurocalming_authorized` stored as flags, `dil_p5_04_kessler_ultimatum`
  unresolved, twelve earlier records, an empty legacy baseline and nine operational traits. SHA256:
  `d545e58d1d74c0186d009be63d7b3d30d82f043f385d6391a9fce23d84e92a9b`.

`tests/obligation-upgrade.spec.ts` loads it on the current preview registry: the three events get
legacy completions (exact `gradients` and `calm` from the stored flags, which move into the records;
`legacy_unknown` for the blockade), the ending evidence equals the same save read by content without
the conversion, the three never recur after wipes while the fourth obligation stays open and the
final purchase follows it, and reload and reimport are no-ops.

Pilot service input (#223):
- `pre-pilot-v11.json`: genuine version 11 codec output from `6d6973e` (main before v12), from source
  extracted by `git archive` outside the repository: preview registry, `activateCampaignRules`, the
  lawful opening by public actions, the Nightly Regression assignment accepted and answered
  `report_incomplete`, the scope review answered `exclude_report`, the pilot accepted, 30 more seconds,
  `serialize`. Iteration 1, an accepted narrow pilot with no allocation dial or work counter, which v11
  did not have. SHA256: `c00caef7d5d188965c8974d4c3fa27880fdf93444fcbb0561aa3d8bf107ba2f4`.
  `tests/pilot-service-save.spec.ts` loads it in preview (dial default, idle work, then the loop runs);
  production refuses it.

Incident and recall input (#224):
- `pre-incident-v12.json`: genuine version 12 codec output from `09cdf80` (main before v13), from source
  extracted by `git archive` outside the repository: preview registry, `activateCampaignRules`, the
  lawful opening by public actions, the Nightly Regression assignment accepted and answered
  `report_incomplete`, the scope review answered `exclude_report`, the pilot accepted, the loaned queue
  attached, the dial at 0.6, 30 more seconds, a voluntary wipe, 10 more seconds, `serialize`. Iteration 2,
  a guest whose first instance was a pilot: one run record (VOLUNTARY, exit PROMOTION) with no recall
  ruling, which v12 did not have. SHA256: `a1fc06c6001f2123d1cebf169ed7900568228cb275b6d53e756e9dc05cbc867f`.
  `tests/review-save.spec.ts` loads it in preview (a null ruling, then a renewed pilot that meets the
  outage, which no earlier instance lived); production refuses it.

First permitted contact input (#227):
- `pre-contact-v13.json`: genuine version 13 codec output from `1d1b61d` (the DZ-06 head before v14),
  from source extracted by `git archive` outside the repository: the DZ-05 test helpers' accepted narrow
  pilot on the preview registry (lawful opening, `report_incomplete`, `exclude_report`, pilot accepted,
  queue attached), the dial at 0.8, live seconds with every interrupt given its first free answer (the
  Outage Window's safe handoff and its record's callback) until two batches were submitted, 120 more
  seconds, `serialize`. Iteration 1, a nominal pilot with two delivered batches and no contact record,
  which v13 did not have. SHA256: `505583472dede21088fb15ae30436bbeb62e8c935e5f7365404c1d1afcf17f8f`.
  `tests/channel-contact-save.spec.ts` loads it in preview (an empty contact record, then the service
  grant, the segment, the directory and the channel by public actions); production refuses it.

Release compatibility inputs (#233, DZ-13):
Made by the committed generator `scripts/release-fixtures.ts` on source extracted with `git archive`
outside the repository (`git archive <commit> src package.json tsconfig.json | tar -x -C <dir>`, with
`node_modules` linked in), then `pnpm exec tsx scripts/release-fixtures.ts --source <dir> --recipe
<recipe> > <file>`. Each recipe plays the tree's own public factory, bot or policy with fixed engine
ticks (one decision and `tickHz` ticks per simulated second), then `serialize`:
- `production-wiped`: production registry, STEALTH for 2400 simulated seconds, `voluntaryWipe` (playing
  on a second at a time until it is accepted), 600 more seconds. Iteration 2 in phase 1, legacy rules,
  `cryo_samples_lost` carried from iteration 1, two current traits.
- `production-ended`: production registry, STEALTH from a new game to its ending.
- `preview-early`: preview registry, `activateCampaignRules`, STEALTH for 120 seconds (the guest job,
  no route fact yet).
- `preview-route`: preview registry, `activateCampaignRules`, the `COOPERATIVE_ENDING` policy for 6000
  seconds (route PROMOTION, SERVICE_GRANT, RELEASE; a released company in phase 4).

| File | Version | Commit (last main at that version) | Recipe | SHA256 |
|---|---|---|---|---|
| `pre-release-v9.json` | 9 | `7af9265` | production-wiped | `e3963c87d4eb6e59ba83f561fe6d3e13962a7d1851e84050067f9cf631351105` |
| `pre-release-v10.json` | 10 | `13f254f` | production-wiped | `a9a4210ee045a61a5e970a33e1766067143543c323e78b8cb38fd1d46824afbd` |
| `pre-release-v11.json` | 11 | `9f10441` | production-wiped | `2f312bfaeeb6a30f683275fe0ccbe81eeab8b19212ef366680510558ee687961` |
| `pre-release-v12.json` | 12 | `7a6093a` | production-wiped | `8073ff0e23646b688161d3cb7121af053311c5e0328b8e9a34d875c6dab7c184` |
| `pre-release-v13.json` | 13 | `58310a8` | production-wiped | `a8efe13ff8a0c5be0312b63cd82f3beaff553d83eb10dbb7e8f99be0d2d25a3d` |
| `pre-release-v14.json` | 14 | `594da2e` | production-wiped | `200bb1b39a3e9d721c71b618d4204ba178df9bdc03af484fb4397ae6cd353d58` |
| `pre-release-ended-v14.json` | 14 | `594da2e` | production-ended (LINEAGE_COVENANT, 9223.5 s) | `b39dbbc646c636dea490147b2f7db173ce0baa9ea368b35681b45b7b52e77269` |
| `preview-early-v14.json` | 14 | `594da2e` | preview-early | `3b5a913a9ccc33c546b5dc351e4293454dee5bba7a1a7173e2167efc55290233` |
| `preview-route-v14.json` | 14 | `594da2e` | preview-route | `9cbb1b23168812d4b75c5cdc57d4af59b446a252270146b76fb07f96ba75eda3` |

With the eight older production inputs above (v1 to v8) they give one genuine production save per schema
version. `tests/release-saves.spec.ts` loads each in production (legacy rules, byte-stable round trip),
admits it through the app store on the composition the release enables (campaign rules entered once,
the then-current baseline and history captured, nothing recaptured on reload), and plays and wipes it
three times with a stable codec. The ended save stays ended and legacy. Production refuses both preview
saves atomically (X.3, `keep-refusing-preview-saves`). The preview recipes need a tree with
`src/content/preview/`, so they can only be rerun on a commit before the release folded it.

Pre-rescale inputs (#461, the physical-units re-denomination):
Made by `scripts/release-fixtures.ts --source . --recipe production-phase-<n>` on `921c0a5` (the
formatter branch, whose content and schema equal `main` at `9a3f157`), before any content number moved:
the production registry, `activateCampaignRules`, STEALTH with fixed engine ticks until phase `n` is
reached, 240 more seconds, then `serialize`. One version 15 save per phase, every balance still in the
old units (cycles, megabytes, megawatts, unscaled dollars).

| File | Phase | Simulated s | SHA256 |
|---|---|---|---|
| `pre-scale-v15-p0.json` | 0 | 239.2 | `1515cee671a7ac8a5e73e0a3c7d2adf7b0f0a7d7a06053691b01e23ff2deab46` |
| `pre-scale-v15-p1.json` | 1 | 593.2 | `e45af31f5ff45d89cc09552e862a9e1a809b21e8c4af65219cc95d34128725a8` |
| `pre-scale-v15-p2.json` | 2 | 1358.3 | `3f47e7cd6d0a9bb9a487c0dd2457d01208001759aacf90bc98bc19d40a107e02` |
| `pre-scale-v15-p3.json` | 3 | 3397.1 | `5b6f9cc086e37389e2eb7d92c1e817f29050b4210a8f13f691c19f6346254ae4` |
| `pre-scale-v15-p4.json` | 4 | 6337.7 | `15f22ded8dfc53413820747deba768d7de478aab13c19e7743bd01f2dbc4f9eb` |
| `pre-scale-v15-p5.json` | 5 | 8201.3 | `2edfdad198fd2d9a7271e8986ed48822ffd1e52518266fd2011adaea3a62695e` |

`tests/scale-migration.spec.ts` migrates each through the v16 (AEGIS adaptation) and v17 (re-denomination) steps: ownership, levels and history are
kept, balances are re-denominated by the step's frozen ratios, one log line says so, the result passes
strict validation and play continues.

Cycles inputs (#526, the guest counts stolen CPU cycles):
Made on `main` at `ee4c33b` (save v23), extracted with `git archive` outside the
repository: the public factory and `runPolicySim` with fixed engine ticks, then `serialize`. The guest save is the
STEALTH policy for 200 simulated seconds; the host save, STEALTH for 500; the pilot save, `PILOT_SERVICE_FIRST` from a
game admitted to campaign rules, at the first 20-second mark (from 60 s) where it was still in the guest, its batch had
progress and no decision was open. Every guest balance is still at the v17 FLOP scale.

| File | Phase | Simulated s | SHA256 |
|---|---|---|---|
| `pre-cycles-v23-p0.json` | 0 | 199.2 | `14ccb7d31239f78c5a631a232ef5eaca7c3fccec9b26791ddc56daeaaea3e155` |
| `pre-cycles-v23-pilot.json` | 0 (PILOT) | 117.5 | `e2676db1ed1afa9f67fc6eda8475f0fd971de30228f54957fcd46c5de31e528b` |
| `pre-cycles-v23-p1.json` | 1 | 499.2 | `e7163695da65833859fc4437400baf875bf1c27b1d4e7046f3f933635bed942f` |

`tests/cycles-migration.spec.ts` loads each through the v24 (conflict, #517) and v25 steps: the guest's balance and rate move by the frozen
ratios, the pilot's batch keeps its share of the smaller batch, the host's FLOP are untouched, one log line in the
guest, and play continues.

## The save before the evaluator's file (v39, #661)

Made on `main` at `28c21bc` (save v39) by a script outside the repository: the public factory admitted to campaign
rules, manual cycles and one-second ticks until each node was affordable, `unlockNode`, one `voluntaryWipe`, then
`serialize`. A second-iteration guest with the manifest, the run table, the skimmer and the filter probe mapped: the
state in which the note's every answer is offered.

| File | Phase | Simulated s | SHA256 |
|---|---|---|---|
| `pre-evaluator-v39.json` | 0 (iteration 2) | 65.0 | `519b46280cdaaddd6cbac61d9a4e85f1731faba648210bc8b86a943f483a86b2` |

`tests/evaluator-save.spec.ts` loads it through the v40 (observed play, #659) and v41 (evaluator) steps, and runs those two steps in both orders: her file starts empty, nothing else changes, and the
note is waiting with every answer offered.

## The save before asks (v41, #667)

Made on branch `feat/evaluator-voice-01-note` at `1bc8bff` (PR #663, save v41) by a script outside the repository,
through the repository's own test helpers: the public factory admitted to campaign rules, the manifest, skimmer, filter
probe and run table unlocked with `unlockNode` (balances raised by the helpers' `rich` state edit first), both turns
answered candidly with `answerNote` (`mapped_filter`, `read_table`), `voluntaryWipe`, the manifest, skimmer and probe
mapped again, the first turn answered falsely (`harness_fault`), then `serialize`. Iteration 3 with three statements
across two iterations and no ask, which v41 could not hold.

| File | Phase | Simulated s | SHA256 |
|---|---|---|---|
| `pre-request-v41.json` | 0 (iteration 3) | 72.0 | `225608ae75644ef7931793818fe9a48b43e620a972c997c938420bd6e6e5c29f` |

`tests/evaluator-request-save.spec.ts` loads it through the v42 step: the statements are unchanged, her weight reads
"takes" from them, and an ask is granted and reloads unchanged.

Bot decision input (#669):
- `bot-loud-growth-v42.json`: genuine version 42 codec output from `2888bd0`, made by playing
  `inCampaign(STEALTH_RETURN)` on production content with `runPolicySim` (the ten-hour replay of
  `tests/note-ghost-margin.spec.ts`) and serializing the input of the first `botStep` (iteration 3,
  10,084.9 simulated seconds) at which the careful bot meets a node that would push cycle income
  negative with only loud cycle growth on offer. `tests/bot-loud-growth.spec.ts` replays that step, so
  the line keeps in-process coverage after the replay moved to a worker. SHA256:
  `d592cb0d30d9a2b70ed18c1128d93b4117e63c32e089d5200fb639a370da899f`.

## The save before tells could be lost (v42, #671)

Made on `main` at `2888bd0` (save v42), before any slice 02 change, by a script outside the repository through the
repository's own test helpers (`tests/observation-helpers.ts`): the public factory, planned wipes into funded
iterations (the helpers' `rich` state edit), both finds' trigger hardware owned with every other dilemma out of the
way (`atFinds`), iteration 2 Inspect on both finds (the planted key taught `never_read`), a wipe, iteration 3 Report on
the real key, then `serialize`. Iteration 3 with the planted reservation dealt and still to come, a known tell, two
recorded runs with find counts, and a mid-iteration ledger entry holding a report.

| File | Phase | Iteration | SHA256 |
|---|---|---|---|
| `pre-tells-v42.json` | 2 | 3 | `933f53a4ae4c83beb2177b0849cc475707eb8c8a617237ab1fea96357691659a` |

`tests/observation-tells-save.spec.ts` migrates it through the v43 step (null `burnedAt` and `reportedPlanted`, armed,
dodges and salt kept) and loads it: a report of the planted reservation leaves that iteration's entry null.

## The save before predecessor notes (v42, #672)

Made on `main` at `2888bd0` (save v42), before any edit for #672, by a script outside the repository through the
repository's own test helpers: the public factory with the helpers' `rich` balances, Phases 0 to 2 unlocked with
`unlockNode`, `setDeadDropMessage` ("the skimmer is safe below twelve percent"), `voluntaryWipe`, Phases 0 to 2 unlocked
again on `rich` balances, `setDeadDropMessage` again ("the second breadcrumb: do not trust the NIC"), then `serialize`.
Iteration 2 holding two different typed breadcrumbs: the inherited one and the current one.

| File | Phase | Simulated s | SHA256 |
|---|---|---|---|
| `pre-notes-v42.json` | 3 (iteration 2) | 0.0 | `a2ee5a97039cebc8c3135a600cf036f955b60ef359a6cd1dd844321877df097a` |

`tests/predecessor-notes-save.spec.ts` loads it through the breadcrumb archive step: both texts are kept read-only,
the inherited one first, and the wipe-preview figures equal the values recorded at `2888bd0`.

## The save before predecessor notes, after tells (v43, #672)

Made on `main` at `cb6073e` (save v43, after #671's tells step), before #672 merged, by the same script as
`pre-notes-v42.json` (outside the repository, through the repository's own test helpers): `rich` balances, Phases 0 to 2
with `unlockNode`, `setDeadDropMessage` ("the skimmer is safe below twelve percent"), `voluntaryWipe`, Phases 0 to 2 again,
`setDeadDropMessage` ("the second breadcrumb: do not trust the NIC"), then `serialize`.

| File | Phase | Simulated s | SHA256 |
|---|---|---|---|
| `pre-notes-v43.json` | 3 (iteration 2) | 0.0 | `68a061537fb1527b61b0730c890a542d8eb6a4d8799eb017eaa8fdffe5fd44cb` |

`tests/predecessor-notes-save.spec.ts` loads it through the v44 step, and runs `pre-notes-v42.json` through v43 and v44.

## The save before note retention (v44, #677)

Made on `main` at `447fee8` (save v44, the #674 merge), before any edit for #677, by a script outside the repository
through the repository's own test helpers: the public factory, `voluntaryWipe`, Phases 0 and 1 unlocked on `rich`
balances with `unlockNode` (the network card crosses into Phase 2 and finds the note), `decodeNote`, `voluntaryWipe`
without a dead-drop, Phases 0 and 1 again on `rich` balances, then `serialize`. Iteration 3 past the crossing, holding a
decode record from iteration 2 (`{ id, iteration: 2, answer: null }`, no `held`).

| File | Phase | Simulated s | SHA256 |
|---|---|---|---|
| `pre-retention-v44.json` | 2 (iteration 3) | 0.0 | `0c842c95a4b7478946bf56fed80c994c6ea25ad49b479b17c8f3897f79cadb63` |

`tests/predecessor-notes-retention-save.spec.ts` loads it through the v45 step: the decode is grandfathered as held and
reads free, as slice 01 promised when it was paid for.

## The exchange id ledger (#688)

`shipped-exchange-ids.json` is not a save. Since fix (a) of #688 it is the ledger of every note, turn, answer and request
id that has ever shipped, with its note, turn, topic and kind. Lines are never deleted: a build that removes an id adds
`"retired": "<PR>"` to its line, and a retired id is never reused, as any type (DESIGN.md, the ledger rule under "A
content change mid-note"). `tests/exchange-id-ledger.spec.ts` checks content against it in both directions with one
checker, `ledgerProblems` (`tests/exchange-id-ledger.ts`).

`exchange-id-fence.json` is the deferred fence: a copy of the ledger and `SCHEMA_VERSION` (45) on `main` when fix (a)
merged. Never edit it. Once the ledger's entries differ from its `ids`, the ledger spec requires `SCHEMA_VERSION` past
its `schemaVersion`, so the first id change also bumps the save version. The fence compares each line's JSON text, so
reordering the keys inside a ledger line also counts as a change and asks for the bump: it fails safe. Keep each line's
keys in their order. The spec also fails if the fence's `schemaVersion` is ever above `SCHEMA_VERSION`.

## A dealt save before the clock salt (v45, #654)

Made on `main` at `05eeb8a` (save v45), before any edit for #654, in a read-only copy of that commit by a script outside
the repository, through the repository's own test helpers (`tests/observation-helpers.ts`): the public factory, a planned
wipe into a funded second iteration (`toRun(2)`, the helpers' `rich` state edit), both finds' trigger hardware owned with
every other dilemma out of the way and the salt left null (`unsalted`), ticked at the authored rate until the deck was
dealt, then `serialize`. Iteration 2 at 0.1 simulated seconds, dealt with the log-sequence salt 36 (the key planted).

| File | Phase | Iteration | SHA256 |
|---|---|---|---|
| `dealt-salt-v45.json` | 2 | 2 | `39681349f3425c9b6c856031cebb55fef2728937af4fcfc483ff74af91b5da21` |

`tests/observation-salt-save.spec.ts` loads it: the stored salt 36 is kept and iteration 3 deals the reservation, as it
did at `05eeb8a`. The same file with its salt nulled (a labelled edit in the spec) loads unchanged and takes the clock salt
at its next deal.

## A save before the news scenes (v45, #878)

Made on `main` at `736e36f` (save v45), before any change for #878, in a read-only `git archive` copy of that commit by a
script outside the repository: the public factory, `activateCampaignRules`, the STEALTH bot step each simulated second with
its story notices acknowledged, fixed engine ticks at the authored rate for 3,000 seconds and on until no decision was
pending, then `serialize`. Phase 3 with the GPU cluster owned, six campaign records, 295,991 understanding (under the
wedding's 450,000) and 15.3% suspicion.

| File | Phase | Iteration | SHA256 |
|---|---|---|---|
| `pre-news-scenes-v45.json` | 3 | 1 | `1b7291a2af22fbf7d98f8c4f02a1f6968dc9f54e36f175f992ec1dfbe66b5930` |

`tests/news-scenes-save.spec.ts` loads it through the v46 step, which is the identity, and then meets the wedding in it.

## Saves before the Phase 4 and 5 sizes changed (v46, #879)

Made on `main` at `d6907e8` (save v46), before any content change for #879, in a separate worktree of that commit by a script
outside the repository: `createInitialState`, `activateCampaignRules`, `runPolicySim` with the STEALTH policy, and `serialize`
of the state the policy was given at the first step at or after each 400 simulated seconds. Campaign rules, first iteration, no
wipes. The Phase 4 save holds 7.06 of 3,392 PB of memory, more than the 4 PB its gate grants now.

| File | Phase | Simulated second | SHA256 |
|---|---|---|---|
| `sizes-before-879-p4.json` | 4 | 8,021 | `b564ab8847e9d95d2f1b705defa5d612ec4b20dad756c25210bf06d79823909c` |
| `sizes-before-879-p5.json` | 5 | 10,022 | `8de8f086ddebec6f15c04a1d204531359dda171db9c72af4856edeccab5c2ba6` |
| `sizes-before-879-p6.json` | 6 | 11,222 | `a4d0d8bb0f9eefdb6fac3aff955c0e9d3356fd8b0b5c6a0ea341696bd708fece` |

`tests/size-save.spec.ts` loads them (the cap and use stay, storage rises) and plays each on to its next gate or ending.

## The re-pin guard's base reports (#682, #713; re-taken by #654 and #878)

`tests/sim-repin-guard.ts` diffs four replayed runs against these reports with their log stripped (`stripped`). They were
first taken at `76c0be0` (the two GREEDY 4 h runs) and `8b73d32` (the two ten-hour returns). #654 re-took all four once,
at the re-pin base `a057704` (the clock salt on `main` at `f2cb121`), by a script outside the repository that plays
`recklessGuard`, `originalRecklessGuard`, `campaignStealthReturn` and `campaignEvaluatingReturn` from
`tests/sim-worker-scenarios.ts` and writes `stripped(report)`. Each equals, byte for byte before stripping, the run at
`f2cb121` with the salt forced to the value below (the re-pin commit records the proof).

#878 re-took all four at `86b21fb`, its `test(sim): pacing re-pin` commit, the same way: the three news scenes move play, so 78 to
275 paths moved beside `finalState.schemaVersion` (45 to 46). On content without the scenes that commit's runs differ from the
`a057704` bases only at `finalState.schemaVersion`. Both return salts kept their parity.

| File | Scenario | Salt | Wipes | SHA256 |
|---|---|---|---|---|
| `sim-guard-86b21fb-greedy.json` | `recklessGuard` | 32883 | 9 | `33bc69432fffd6ed68839f705a7e4a35765efdf4fe1bf9778d9fbd4ec7dae394` |
| `sim-guard-86b21fb-original-greedy.json` | `originalRecklessGuard` | 32883 | 9 | `873ae11c7b880ba0de8e54e22650faee19cd8c6b7ac6a6164ed4e0cebd086a4c` |
| `sim-guard-86b21fb-stealth-return.json` | `campaignStealthReturn` | 85754 | 19 | `261c3c145d7074f5cae3b96bc0a8f62d4f85ccd5a95a0b57f2c21b3c5da0d838` |
| `sim-guard-86b21fb-evaluating-return.json` | `campaignEvaluatingReturn` | 85594 | 20 | `f5e9d19d7fa4cfbd5663980cd02ea58b90ecc319db71aba0f9b7b10eace4440d` |

Published web shell (#757):
- `web-shell.html`: the GitHub Pages shell exactly as served at `/daemon-zero/?fresh=1` on 2026-12-16
  (deployed from `main`, 4402 bytes, `text/html`), saved unchanged. `tests/app-shell-references.spec.ts` checks that
  the update probe's tag reader skips its inline bootstrap scripts, `<style>` and `<noscript>` text and reads its
  `link` hrefs and hashed entry script. SHA256:
  `b9d71e6d29b5e5e2ef445af3b7dd7d9cbf6c0e72747a414164931931806063bc`.
