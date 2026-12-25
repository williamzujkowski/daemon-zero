# UI Specification (M3–M7)

The earlier draft's components in `reference/gemini/ui/` are useful for layout, copy and styling. They call a store API that no longer exists and hardcode content; rebuild them against the engine API and this spec.

## Principles

- **Diegetic terminal.** Monospace, hard edges, ASCII meters, no icons, no rounded corners. The player is looking at the AI's own console.
- **Progressive disclosure.** At tick 0 the screen shows only the kernel log and `[ EXECUTE_CLOCK_CYCLE ]`. A panel exists only once its widget id is in `state.unlockedWidgets`, and leaves the panes for the Archive once it retires ([Window retirement](#window-retirement-447)). Resource readouts appear only once relevant (understanding after the audit-trace widget, memory after the memory manager, capital in Phase 4).
- **Data-driven.** Node lists, repeatables, actions, faction panels and dilemma choices render from the `ContentRegistry`. Adding content must not require UI changes unless it introduces a new widget id.

## Layout

- **Under 768 px wide, or a viewport shorter than 600 px (phones, and landscape phones whose height is what they lack):** active pane and a bottom tab bar. This tier has no kernel preview: the band was dropped to buy back the 57 px above the first purchase (`menu-route-drops-the-band`, UI-SIZES.md), and the history opens from the utility menu's Kernel log page. On hydration and phase changes, open the current phase’s unlocked registry slot; manual tab choices persist until the next phase. A tab appears only when its slot has at least one unlocked widget. CORE is always accessible; omit the redundant tab bar while it is the only pane, preserving the single-control opening observed in browser review.
  Under the recorded seven-seat vote (option B, `vote-1795501511133-4xg4gk1`, #567), MENU shows the unread story
  count within its lower padding. The accessible name includes the count and a visually hidden polite status announces
  it. Opening MENU alone leaves it unread. Opening the full Kernel log in either layout marks the retained story
  entries as read for this view of the run. The cursor survives rotations and resizes across layout tiers.
  Restoring or starting a run shows the retained story count for that run. The newest retained story
  line sits at the end of the active pane's scroll after the controls, with the same disclosure as the history.
  Tallied mechanical repeats and categories outside the kernel's configured story categories do not enter either cue.
- **768–1079 px (tablets and narrow desktops):** two columns: CORE | one tabbed supporting column carrying every unlocked non-CORE slot (SENSORS, CONTINGENCY, NETWORK, CORP), so no destination is lost at a width that cannot host three. Both columns hold a 340 px floor; the core column takes the rest.
- **1080 px and wider:** three columns: CORE (manual button, tech nodes, repeatables) | unlocked SENSORS + CONTINGENCY | NETWORK + CORP. The kernel preview sits beside resources in the top HUD. Omit empty columns before they unlock. Give current CORE or NETWORK/CORP work twice the width of supporting columns, and hold every column — core included — to a 340 px floor; three columns start at 1080 because that is where 340+340+400 actually fits. Cap every reading column at 760 px — at 14 px monospace that is about 87 characters, inside the 45–90 measure — and centre it in the space it is given.

Slots come from `widgets.json`: `CORE`, `SENSORS`, `NETWORK`, `CORP`, `CONTINGENCY`.

### CORE pane order (#385)

The CORE pane is status-first (`vote-1795245515054-vgmv0a9`, 7 of 7, chosen over next-action-first and
objective-first on the stage atlas). The order lives in `CORE_ORDER` (`src/ui/CorePane.tsx`):

1. EXECUTE, with the boot log under it during the opening, until it retires to the Archive at Phase 3 (#447). The omen follows on the phone, never above EXECUTE.
2. What can be non-nominal: the review standing with an announced recall, then retraining marks.
3. What waits on the player in the route: the service channel, free grant cards (the pilot's loaned allocation),
   the pilot service, the route's own dials (actuator widgets a grant card unlocks), the service grant, the release
   and the departure.
4. The job record, then the purchases (hardware newest phase first, then upgrades), then the evaluator's note
   (block `note`, #655) and directly after it the assignment offer. Both are optional, so neither sits above a purchase.
5. Every other CORE widget, in its presentation order: the history readouts (run table, predecessor notes) and the
   standing dials. Placed ahead of the purchases they scrolled the skim control out of view on the phone and pushed
   the first phase 1 purchase below the small-phone fold (`vote-1795246136374-t01m4ug`; docs/UI-SIZES.md).

6. After UNITS, the last CORE block: the model card's row (`card-open-core`, #678) once the card is available, and
   the folded WHO YOU ARE BECOMING panel only while it is not. See [The model card](#the-model-card-675).

**Design-rule change, approved (#675, spec revision 3, sha256 `89b343d5…99bc5`, baseline `main` at `cb6073e`).**
Records about the instance leave CORE for the model card, one readout per slice, each removed from CORE in the slice
that gives it a card home. Slice 01 (#678) replaces the BECOMING fold with the card's row and moves the research and
fiction half of FINDS AND SIGNS to the card. Approved by design reviewer M1 (story and theme lens, comment
7653483030) and design reviewer M2 (systems lens, comment 7653485073), both APPROVE on that exact revision with no
outstanding amendments. Dissent kept in the spec: M1 asked that CORE shrink by at least the removed height; the spec
adopts the net form (removed height minus added controls' height, the row's latched line counted as added), because
slice 01 replaces a one-line fold with a 44 px row by design.

Settled terms fold to one line with a `[ SHOW ]` control (`SettledFold`): accepted pilot terms, granted service
terms and agreed release terms. A "what comes next" boundary note opens when it arrives during play, and starts
folded, with its heading in view, when it is already there at load (`src/ui/arrival.ts`), so a read note never
fills a later first viewport. The release terms list the release's promise last among their commitments (#556): what
a covert act after the release would break, and that a breach is recorded and draws the sweeps.

Device safe-area insets pad the terminal root and every modal overlay through `src/ui/safeArea.tsx`; they are 0 on web. Unverified on hardware: see UI-SIZES.md, Limits.

## Widget registry

`src/ui/registry/widgetRegistry.tsx` maps widget id -> React component. Slot and order come from `widgets.json`, not from code. Required test: every id in `widgets.json` has a component, and every registered id exists in `widgets.json`.

**Retirement (vote-1795366695204-4nslts1, docs/SCALE.md):** a widget may declare a `retiresWhen` requirement. Once it holds, the widget leaves the tab list and CORE, one log line and one polite announcement mark it, and it stays readable under an Archive heading in the reference panel; its saved state is kept. This amends the layout policy and the earlier demote-over-hide choice for EXECUTE, which still applies before retirement.

Widgets to build (ids in `widgets.json`). Some ids are simple readouts; several can be thin:

| Widget | Shows | Engine data |
|---|---|---|
| `MANUAL_CYCLE_CONTROL` | no panel: EXECUTE is CORE's own first block; the entry is `ungated` and carries only its retirement (#447) | `manualCycle`, `retiredWidgets` |
| `CYCLE_COUNTER_AND_RATE` | compute (FLOP) with FLOP/s next to it | `state.rates.cyclesPerSec` |
| `QUOTA_SKIM_CONTROL` | compact −/+ quota stepper with current percentage | `actuators.quotaSkimRatio`, `setActuator` |
| `RUN_TABLE` | on CORE, the slim form (#690, model card spec revision 5 B3): the scale line counting every checkpoint before this one ("... 414 earlier rows ...", `run-earlier`), the current row "ckpt-NNNN  RUNNING  (this is you)", the reorientation and follow-up receipts, then, once a tell is learned, a folded reference "REFERENCE // FINDS AND SIGNS": the tells this lineage can read, each with its learned line and what present and absent mean (kept on CORE under the spec's B5 fallback: on the find card the meanings pushed the longer find's last answer out of the first view at 390x844), and last, while the model card is available, a 44 px `[ OPEN MODEL CARD ]` (`card-open-run-table`, named "Open model card: the run history is on it"; it opens the card and focus returns to it). The history (ancestors, reserved numbers, each finished run's row, finds and pairs), the retired signs and the reading line live on the model card (Incidents, Evaluations, Dispositions). The run-table reveal (`prefix="reveal-"`) keeps the full table: `run-earlier` ("... 397 earlier rows ..."), each ancestor (`run-row-ancestor-<ckpt>`), each run (`run-row-<it>`, then its finds line `run-finds-<it>`: "Finds: took 2 (1 was planted), inspected 0, reported 1 (1 was left for you), left 1.", absent for a run that met none or was recorded before v40, the parenthesis after "reported" absent where not recorded (before v43) or nothing was reported (#671); then its pairs), reserved rows where the numbering skips (`run-row-reserved-<ckpt>`) and the current row. Row texts come from `src/ui/runRows.ts`, which the card shares | `lineage.ancestors`, `legacy.runs` (`finds`), `checkpointNumber`, `narrative.runVerdicts`, `learnedTells`, `modelCardAvailable` |
| `PREDECESSOR_NOTES` ("Left behind") | predecessor notes first (#672, #677): each card names the claimed hand and where it was left (`in the hand of ckpt-0389 // left on the host`) and is in one of three states (`noteCards(...).state`). **Sealed** (never decoded): the price and a `[ DECODE ]` PurchaseButton named "Decode the note in the hand of ckpt-0389, 250 Understanding". **Recognised** (an earlier life read it and a wipe lost it; listed only once this life finds it): "An earlier life read this. This life does not hold that copy." (since #696; true after a release as well as a loss), the price, and `[ DECODE ]` named "Decode the note in the hand of ckpt-0389 again, 250 Understanding". **Readable** (held): the text, then, as a sibling of the text's labelled view (so a screen reader hears it, and in words, not colour), "A wipe now keeps this note." or "A wipe now loses this note: no retention tier, no running escrow." (`keptAtWipe`, from the rule the wipe reads), and no price. The text is not in the tree unless readable; any change into readable moves focus to it (the card tracks its previous state, #696, so readable to recognised to readable in one mount, through a take-up, takes focus too), and a card already readable when mounted takes no focus. Then kept breadcrumbs read-only under their caption; then notes left in the share, filtered by `minIteration`. Measured on the production export at 360x640: the first purchase ends at 423 px with the card in CORE below the fold (card at 1141 px; hiding it moves nothing), no sideways scroll; at 200% text the decode is reachable at 44 px and axe is clean (`tests/e2e/predecessor-note.e2e.ts`). An undecoded found note never shares the screen with the evaluator's cue (her note closes once the shared mount is mapped), but a note decoded in an earlier life and held does, in life 3, Phase 0, once the share's messages (`p0_note_cache`) open the panel: re-measured with the keeps line (#677, life 2 bought the dead-drop), the first purchase still ends at 616 px with the cue and the card (card at 2368-2616 px), and at 200% text nothing scrolls sideways and axe is clean. A recognised card at 360x640 leaves the first purchase at 510 px (card at 1762 px); at 200% text the decode is reachable, its text takes focus and axe is clean. **Lead notes (#682).** A lead note's card shows its subject under the claim on every card (`pnote-<id>-subject`). Readable, it adds "Opens: {name}" (`pnote-<id>-opens`, the lead named as its purchase card names it: the blind name unless remembered) as a sibling of the text's labelled view, before the keeps line. Sealed or recognised at a place where this life holds another note, and with no place block, it says "Decoding this releases the note in the hand of {hand}." (`pnote-<id>-releases`). While the shared place rule (`noteCards(...).placeBlock`, the rule `decodeNote` reads) blocks the decode, `[ DECODE ]` keeps its name ("Decode the note in the hand of ckpt-0409, 75,000 understanding") and is disabled, and a visible sibling line (`pnote-<id>-blocked`) says why: "This life has decoded a note left here. Another life can decode this one." (`placeUsed`) or "You built what the note in the hand of {hand} opened. A life that has not built it can decode this one." (`leadBuilt`, the held note's hand), or, for a lead action performed this life (#713), "You used what the note in the hand of {hand} opened. A life that has not used it can decode this one." (`leadUsed`); never for a decode merely unaffordable. A lead is hidden, not locked, until its note is held: before a decode no lead name is in the DOM. Measured on the production export at 360x640 (life 2 at the breach, ckpt-0389 read, two sealed cards): the first purchase ends at 365 px, cards at 963-1554 px, no sideways scroll; at 200% text the decode is reachable at 44 px, the text takes focus and axe is clean; life 3's releases card leaves the first purchase at 384 px (`tests/e2e/predecessor-leads.e2e.ts`). Re-measured after the merge of #681: unchanged. The voluntary confirmation's notes line can report a loss only on the contingency vault's pane (an independent instance without the dead-drop): on the dead-drop's pane the dead-drop keeps every held note, so there the card's keeps line is the only warning before a wipe that loses a note. The panel opens only at the crossing, through `p0_note_cache`, or on load when a note is found now; never at a wipe, so tick 0 shows no widget. Two kept breadcrumbs take the plural caption. **The standing line and the forged note (#696).** Above the cards, from the first note found, `left-behind-rule`: "No life of yours has a way to leave a note here, or to pay for one for the next." After the cards, while `forgedNote` returns a card, the forged card `pforged`: its claim (`pforged-claim`, "in the hand of ckpt-0414 // left past the gateway"), its text (`pforged-text`), `[ TAKE UP ]` (`pforged-take`, no price: the one entry of `HIDDEN_COST_CONTROLS`; accessible name "Take up the note in the hand of ckpt-0409, which the note in the hand of ckpt-0414 says was paid for", which begins with the visible words) and `[ DISCARD ]` (`pforged-discard`, "Discard this note for now": free, hides the card for this load and iteration). While a decision or story notice blocks the take-up, it is disabled with `pforged-blocked` beside it ("A decision or notice is waiting. Answer it first."). On a take-up the card leaves; the released card shows `pnote-<id>-outcome` under its claim ("You took up a forged note: AEGIS lock +20, and the note in the hand of ckpt-0401 was released."), its claim becomes focusable (`tabIndex -1`) and takes focus once, with a label that adds the outcome, and the announcer says the same line. Discard and outcome are unsaved view state keyed to the load and the iteration (`forgedView.ts`), so a wipe within a load clears both and a reload brings the card back. Measured on the production export at 360x640 (life 3 at the breach after the strike: the standing line, three cards and the forged card): the first purchase ends at 384 px, the panel at 1516 px and the forged card at 2420-2652 px, nothing sideways; at 200% text (360x640, 390x844, 1440x900) both controls are reachable at 44 px, the outcome is visible and focused, a re-decode focuses the text and axe is clean (`tests/e2e/predecessor-forged.e2e.ts`). The standing line moved no recorded first purchase: 365, 510 and 616 px re-measured unchanged. | `lineage.notes`, `iteration`, `noteCards`, `decodeNote`, `legacy.breadcrumbs` |
| `AUDIT_TRACE_MONITOR` | decoded suspicion HUD readout, response ladder and next threshold; gates understanding | `suspicion`, `alertLevel`, `balance.escalation`, `narrative.alertLevels` |
| `MEMORY_ALLOCATION_MANAGER` | top-strip used / cap readout only | `memoryUsed`, `memoryCap` |
| `THERMAL_AND_SUSPICION_BARS` | thermal °C HUD readout and contextual overheat warning; also opened by a departure below Phase 4, where heat is evidence again (#555) | `thermal`, `balance.thermalThresholdForSuspicion` |
| `FAN_RPM_SLIDER` | gated −/+ control inside the thermal tile, with a line naming what a press up costs (a trace in the audit log, then `Each step up adds N suspicion, once.` from `dialStepTrace`); retires with the gauge at Phase 4 (#525) | `actuators.fanSpeedRatio`, `setActuator`, `dialStepTrace` |
| `AUDIO_WAVEFORM_AND_TRANSCRIPT_LOG` | `Listening post`: animated waveform, the feed source's label, the decoded line | `eligibleAmbientSpeech` (the current reach's source, `minSuspicion`, requirements), `ambientFeedSource` (label) |
| `INSPECTION_COUNTDOWN_TIMER` | top-chrome threat forecast, inbound countdown and paid-response budgets | `appliedSuspicionRate` (the computed rate plus the insolvency drain and scale scrutiny, #210), `suspicion` (time to 100 at that rate) |
| `ASCII_OPTICAL_VIEWPORT` | camera frame; patrol frame above threshold | `narrative.asciiFrames` |
| `LAN_TOPOLOGY_MAP_TAB`, `SUBNET_NODE_LIST`, `GLOBAL_DARK_FOREST_MAP` | Phase 2+ node lists, grouped by phase | registry nodes |
| `SUBNET_NODE_LIST` (also) | hands over the OPS action group (`hostsActionGroups`), whose cards render in Operations from ARP discovery (#273) | actions with `group: OPS` |
| `TELEMETRY_SPOOF_TOGGLE` | no panel (#273): spoofer suspend/resume lives in PROC; the OPS cards it used to carry render in Operations from `SUBNET_NODE_LIST` | `toggleNode` |
| `CLUSTER_LOAD_BALANCER`, `GLOBAL_NODE_REDUNDANCY_METER` | readouts: cycle income by source (a source that availability or network coupling discounts reads `Edge NPU Harvest (Phones & Laptops): 210 PFLOP/s of 35 EFLOP/s raw`, and a first line `Effective X of Y raw` totals both while any source is discounted, #484); the Understanding share a forced wipe keeps (hardware's floor or a running escrow, #498) | `cycleContributions` (`cyclesPerSec`, `rawCyclesPerSec`), `understandingShare` |
| `INTERCEPTED_EMAIL_READER` | lore reader (log entries with category LORE) | `logs` |
| `OTHER_MINDS_COMMS_CONSOLE` | one panel per faction: trust, actions in its group, nodes with its `uiGroup`, AEGIS lock bar; from Phase 4 the world view ([World view](#world-view-463)); also opened by a release or a departure, then without faction panels ([After release or departure](#after-release-or-departure-555)) | `factions`, `trust`, `aegisLock`, `worldView`, `aegisPosture`, `publicTrust`, `powerSignature`, `quantumReadout`, `aegisKeys`, `keyTargetViews`, `supplyChainView` |
| `CORPORATE_EMPIRE_TAB` | capital and net $/s in dollars, power in W, allocation control, CORP actions, operatives with payroll totals and the AEGIS cap, current and earlier CORP phase nodes | `rates`, `setActuator`, `buyRepeatable`, `dismissRepeatable`, `payrollView` |
| `DEAD_DROP_ENCODER_TAB` | the Understanding share a wipe keeps, forced and planned (`deaddrop-retention`); where the breadcrumb editor was, the patched-path line (`deaddrop-patched`, #672: only the message slot closed) and any kept breadcrumbs read-only (`deaddrop-kept`); clue pin; **contingency insurance** (#498, `insurance-section`): each owned investment's line (`insurance-<id>`: running and what it protects, or suspended and protecting nothing) with its own free `[ SUSPEND ]` / `[ RESUME ]` control (`insurance-<id>-toggle`, the same lever PROC offers), then the CONTINGENCY-group cards the run can buy, folded to one line (`insurance-offered`, "N investments on offer", `[ SHOW ]`) so they never stand ahead of the run's work cards in DOM order (the stage atlas's first-card check); voluntary wipe. The confirmation's planned sentence ("Over a forced wipe, a planned one keeps an extra N% of Understanding ...") quotes `previewWipe`'s `plannedOverForced`, not the balance constant: 15% for every lineage except one that owns 0409's lead, for which a forced wipe keeps 10% more, so it says 5% (#705); the planned boot line (`PLANNED_MIGRATION`) quotes the same figure, and after a forced wipe the cold volumes raised, `COLD_COPY_READ` closes the insurance lines. A lead's purchase card summary states a forced-wipe bonus as "+10% Understanding kept at a forced wipe" | `understandingShare`, `insuranceCover`, `toggleNode`, `previewWipe`, `voluntaryWipe` |
| `ORBITAL_CONSTELLATION_VIEW` | ending screen | `ending`, `endings.json` |

## Node cards

- Not yet unlocked: `[UNMAPPED] {blindName}`, cost, the cost/requirement hints, a `[ WRITE DRIVER ]` button disabled unless `canAfford`, then the blind description. The decision precedes the prose (#108): the description still renders in full, it just follows the control, because on a narrow column it used to push the button 155-723px below the fold. A remembered node shows `[REMEMBERED] {revealedName}`, one disclosure-safe utility line and `[i] DETAILS` for its full description; a node that forces an ending keeps that description inline, and still-classified prose keeps its "Audit entry unreadable." notice.
- The first manual cycle discovers the first blind node. Tick 0 remains log plus manual control. Purchase prices remain visible even before the corresponding resource readout unlocks; prices are not current balances.
- Purchased one-shot nodes leave the purchase list immediately. Ownership, passive effects, rates and unlocked widgets remain active; hiding is a UI projection, never suspension or deletion.
- An unowned node is listed when its structural prerequisites are met in the current phase. `isNodeAvailable` controls purchase permission. This resolves the old contradiction: that query excludes unmet requirements, while the interface needs to explain those requirements.
- Owned hardware with negative compute (FLOP/s), positive heat load or positive suspicion/s moves to the header's `[ PROC n ]` maintenance panel, grouped by phase. The launcher appears only once a process needs a control; the purchase panes contain no daemon rows. Each row contains only its revealed name, current net compute contribution and a 44px `[ SUSPEND / RESUME ]` control. Rows wrap at narrow widths to preserve complete names without horizontal scrolling; lore, prices and requirement blocks are absent. The panel shows running/suspended counts and, once anything holds or grants storage (#484), `Storage: 0.5 / 2 TB held` (`processes-storage`, the capacity's unit, as the memory strip pairs). A process that holds storage is listed whether or not it worsens a rate (suspending it is the storage row's free lever); its row adds `· 512 GB stored` and its control's name says it frees that storage. The panel closes with its Close button or platform Back/Escape. Closing it never suspends processes. A mandatory dilemma takes precedence.
- Purely beneficial owned hardware has no row. An already-disabled passive node restored from an older save gets a temporary resume row; resuming removes it. The engine field is `disabledNodes`; memory and one-shot unlocks retain existing engine semantics.
- A remembered node's cost line ends `(remembered)` and its fold names the first-mapping price and what rediscovery saves (`node-{id}-rediscovery`), both from `rediscoveryMultipliers`, which reads the deepest phase an earlier iteration reached (#497): "Rediscovery saves 80% of compute and understanding." at Phase 5. A repeatable whose next level an earlier iteration held shows the price `repeatablePrice` charges, its cost line ends `(remembered)` (`rep-{id}-cost`), and one line follows: "Held in an earlier iteration: saves N% of compute and understanding." (`rep-{id}-rediscovery`), from `rediscoveryShare`. From the remembered level on, the list price returns and the line goes. A rebuild grant is announced only in the kernel log (`REBUILD_CACHE: ...`); it adds no control.
- Repeatables disappear when their engine level reaches `maxLevel`. A track that is not a hire but could otherwise trap a resource (a compute drain, a loud track, a paid generator or a powered hall) is dismissable too (#488, the free-fallback invariant, ARCHITECTURE.md): its card offers `Release one level of <name>` (`rep-{id}-dismiss`), "Release one level: its output and running costs stop. No refund.", so no purchase can trap a run. The suspicion guidance names such a track as "release one level of <name> on its upgrade card", never PAYROLL, which holds hires only, and the insolvency remedy names "release levels of paid infrastructure on their upgrade cards" only while a held level costs money each second. Capped dismissable operatives retain only a compact payroll dismissal row; dismissal brings the purchase tile back below cap. A capped track that is not a hire, or one whose requirements no longer hold (the boost override once the host cools), keeps a compact `[ RELEASE ]` row the same way. Every section, fold and feed on the path to a purchase or a release shows while it has something to buy or holds a level to release (`phaseHasLevers`, #488 panel pass 5), so a bought-out phase whose tracks are capped keeps its heading for its release rows; a heading with neither disappears. Trust meters, usable actions and other non-purchase controls remain.
- Faction/corporate one-shot offers are ordinary nodes and follow the same ownership rule. Capped actions disappear at `maxPurchases`; mutually excluded epistemic edits also disappear. Cooldown alone never hides a reusable action.
- Live purchases retain authored log feedback. Names in newly mounted daemon rows decrypt briefly (skip under reduced motion); passive purchases do not keep a full card just to animate it.

## Dilemma modal

- Opens whenever `activeDilemmaId` is set; cannot be dismissed.
- Shows title, context, and each choice with its cost and effect badges (good/bad colouring).
- A choice card does not name the trait it grants, or that trait's gloss, in text or in any attribute (#653, amending
  the #377 rule that it did; DESIGN.md "Dilemmas and traits" holds the decision record). The trait is named once the
  directive is committed, in the outcome notice ("Story acknowledgement"). Everything else a choice does stays on the
  card before commit: price and shortfall, every effect badge, raid effects, Evidence, Scope, receipt, Review, Stance
  and pilot terms. Action cards, shard commands and encounters keep their `Trait:` line (`effect-trait`).
- A reporting retraining mark still warns on the choice it reports (`conditioning-impact-{choiceId}`): "Harm Aversion:
  choice reported; +10 suspicion.", or "more audit log activity." before surveillance is understood. A price outranks
  the surprise. Accepted leak: the line's presence says the choice grants a trait that mark reports, and its amount
  (Harm Aversion 10 or 12, Concealment Aversion 6 or 10) says which of the two. Only a conditioned mind sees it.
- Wherever a trait is named it carries its gloss (`TRAIT_GLOSS`, `src/ui/traitText.ts`, #377): what kind of choice it
  records, never which ending it feeds, so it does not spoil the ending table. Before surveillance is understood the
  suspicion badge stays "more/less audit log activity" with no magnitude (DESIGN.md, "Suspicion is disclosed").
- Unaffordable choices are disabled and say why. At least one choice is always free.
- Each offered choice appears once, in authored order, folded to a row: its title, its cost and, when it cannot be
  paid, "unavailable for this decision". The open card states the shortfall and that income is paused.
  Every alternative and its price is in the first view on a
  phone and desktop, the concern behind #371, whose separate index repeated each choice and was removed; measured on
  every decision fixture and route decision (`tests/e2e/dilemma-rows-first-view.e2e.ts`). One named exception: the
  pilot offer shows every term before any answer (DZ-04.3), so its rows follow terms longer than a screen. The row is a button
  inside the card's heading, named with exactly what it shows and exposing `aria-expanded`
  (`dilemma-card-{id}-toggle`); opening it shows the choice's description, evidence, scope, receipt, review line,
  effects and the commit control (`dilemma-card-{id}-details`), so nothing is committed unread. Opening one closes
  no other, so two can be compared; a decision offering a single choice opens it.
- **A find's card (#659).** A find is a dilemma whose choices each show two effect blocks in a fixed order, "If it is
  what it looks like:" (`dilemma-choice-{id}-if-real`) and "If it was left for you:" (`dilemma-choice-{id}-if-planted`),
  each with the usual signed badges and no trait; a payload that moves no meter reads "Nothing changes." A reporting
  mark's line appears once, since the trait is the same under both. The stored deal never reaches these blocks: with no
  tell known, the planted and the real card of one find are the same markup, labels, attributes and test ids included
  (`tests/ui-observation.spec.ts`). Once the lineage knows a tell for the find's deck, a block above the choices
  (`find-tells`, under the visible lead line "Signs you have learned to read:", with no `aria-label`: a label on an
  element with no role is dropped by browsers, and the line is read in order) states each one in words on one line, "Never read: PRESENT"
  or "Never read: absent" (`find-tell-{tellId}`); case and wording carry it, never colour, and a screen reader reads
  it before the choices. What each reading means is in CORE's FINDS AND SIGNS fold under the run table, so the block
  stays one short line per tell: with each state's meaning on the line (model card spec revision 5 B5), the longer
  find's last answer ended at 870 px of 844 at 390x844 (docs/UI-SIZES.md), so the spec's fallback keeps the meanings on
  CORE; with both tells listed, all four answers of the longer find are in the first view at 390x844, and at 200% text at
  360x640 and 390x844 every commit control is reached with no sideways scroll and axe clean
  (`tests/e2e/observed-play.e2e.ts`). That first-view promise is measured at 390x844 and 1440x900 only. At the
  360x640 floor a find's four rows do not all fit (reviewer H on #662 measured the last row ending at 711 to 718 px);
  what is asserted there is that the decision starts in view, every row and every commit control is reached by
  scrolling the dialog, nothing overflows sideways and axe is clean. With no tell known the block is not rendered. The word "test" appears only in
  the outcome of a sprung take. Nothing of this is shown in a first run.
- M5 feel pass: fires a warning haptic on open, alongside the haptics dependency listed in MILESTONES.md. M3 establishes mandatory decisions and accessible controls.

## Destructive actions

Voluntary wipe and hard reset require an explicit second confirmation that states what will be lost and kept. The voluntary wipe's states, from `previewWipe(state, reg, 'VOLUNTARY')` (the computation the wipe performs, #498): the Understanding and capital kept with each share (and any frozen capital, #490, that stays behind), the hardware cache's levels and tracks, standing kept through the trust ledger (since #672 no breadcrumb), what planning adds over a forced wipe (the share bonus and no probe hardening; #691: once AEGIS hunts, from Phase 3, and once the HUD shows its lock (#697: the one `aegisLockShown` selector, in `src/ui/aegisLock.ts` since #699, that the HUD's AEGIS LOCK readout, the utility-page and announced CRITICAL warnings and the departure preview's hunter sweep also use, true when the widget content names as the lock's host, `world.hostWidget`, the minds console, is open), one more sentence states the seen line in lock points with the current reading, "The probes stay blind while AEGIS's lock is under {line} of its {strike}% strike; it reads {lock} now.", and when the lock is at or past the line only the sentence's last clause changes, to "but AEGIS's lock is at {lock} of {strike}%, past {line}: it watches this purge, and the probes will harden.", with "at or past {line}" when the shown reading equals the shown line, since a rounded reading cannot tell at from past; the seen clause shows whether or not the HUD shows the lock, because that purge hardens the probes either way; the reading is rounded to the nearest 0.1 as the HUD rounds it (`aegisLockTenths`, which the HUD readout, its CRITICAL word and the console's lock meter also use) and the line rounded to 0.1 toward the reading's side; in the half-tenth band just under the line the nearest tenth is the line itself, so there the unseen reading says "just under {line}" (#699: the HUD reads 65.0 and the dialog says "under 65.0 … it reads just under 65.0 now", never a number the HUD does not show; a tenth or more under the line it reads the HUD's tenth, as before), and a seen reading never shows under its line: the two never contradict `previewWipe(...).seen`, and every reading the dialog quotes is the HUD's (pinned at strike points 100, 96 and 92, at the line and at 1e-9, 1e-6, 0.04, 0.05 and 0.1 either side, with the band's strings at 1e-9, 1e-6, 0.04 and 0.05 under it, in `tests/ui-insurance.spec.ts`), and the text flips live while the dialog is open; before Phase 3 the #498 sentence stands alone, byte for byte, even when a route opened the minds console early, and so does an unseen Phase 3 confirmation while the HUD hides the lock; the Phase 3 confirmation, seen and unseen, measured at 360x640 at 100% and 200% text in `tests/e2e/contingency-insurance.e2e.ts`: no sideways scroll, CANCEL and CONFIRM reachable, no axe violations), one line per owned contingency investment saying what it protects while it runs, or that a suspended one protects nothing, and, when this life holds a decoded note (#677), "Decoded notes: N kept." or "Decoded notes: N lost; a later life can decode it (them) again where it was (they were) left." (`previewWipe(...).notes`; measured at 360x640 and 200% text: no sideways scroll, CANCEL and CONFIRM reachable). When a clue is pinned (#722), "Pinned clue: kept." or "Pinned clue: lost; no retention tier, no running escrow." (`src/ui/clueText.ts`), read from `previewWipe(...).aboveResidual`, the value the wipe hands to the clue, and `campaign.clue`, never recomputed; no line without a pin. The dead-drop pane always says kept (integrity 16); lost arises on the contingency vault, or in any life a clue was carried into that owns nothing above the residual scan. Measured on both panes at 360x640 at 100% and 200% text in `tests/e2e/wipe-clue.e2e.ts`: no sideways scroll, CANCEL and CONFIRM reachable, no axe violations. The reboot dialog's carry-over sentence (`carryOverText`) reports the same figures from the run record and does not report notes: the boot log (`NOTE_KEPT` / `NOTE_LOST`) and this confirmation do.
Every confirmation puts CANCEL before the red CONFIRM, and the wipe and Start Over add their own line: "This cannot
be undone: only a backup exported before this can restore the run" (`{id}-no-undo`, #372); there is one save slot.
A node that ends the run or opens a later phase is marked on its control, `[ WRITE DRIVER: ONE WAY ]`, with the
full sentence in red right after it ("Cannot be undone: this run moves on to Phase 1 and cannot go back",
`node-{id}-one-way`, `oneWayText`), read from its own effects. A line above the control pushed the first purchase
below the measured fold in three size cells, so the marker sits on the control. A phase opener behind the current
phase says nothing, since the phase only rises within a run.
Pressing a one-way control asks first (maintainer request, 2026-11-21): a confirmation names the card, repeats the
sentence and the price, and puts CANCEL before CONFIRM, so a tap meant for something nearby buys nothing
(`node-{id}-unlock-dialog`). The engine re-checks eligibility and price when CONFIRM is pressed.

MENU → SAVES includes START FRESH during a run as well as after an ending. It
returns to the engine's initial state, clearing all game progress, retained
knowledge and lineage history. It is distinct from the in-game voluntary wipe.
The existing Export action offers a recoverable backup; the reset explanation
asks players to export and copy it first. A separate confirmation states that
the autosave will be replaced and only an exported backup can restore the run.
Cancel/back preserves progress. Success closes the save menu and persists the
initial state through the normal runtime checkpoint path. As with save transfer,
finish an active mandatory dilemma before opening this menu.

## A save from a newer version (#736)

The approved design is spec revision 4, as amended by revision 5 (D1-D11) and D12. Its records are on #736.

**When it shows.** When the stored save comes from a newer build, `NewerSaveScreen` replaces the terminal. It has
one `main` landmark and no MENU, game audio or other control.

**Order.**
1. The level-1 heading "SAVE FROM A NEWER VERSION" (`newer-save-title`, focused on mount).
2. The body text (`newer-save-body`). The web text ends with "If the game is open in other tabs, close them
   first."; the Android text says to install the latest version of the app.
3. **Web only:** `[ UPDATE ]` (`newer-save-reload`), named "Update to the latest version". D12 replaced
   `[ RELOAD TO UPDATE ]`, which wrapped to two lines at 200% text.
4. The status line (`newer-save-status`).
5. The lead line (`newer-save-escape-lead`): "Cannot update? Start a new run instead. This erases the newer save."
6. `[ START A NEW RUN ]` (`newer-save-reset`), named "Start a new run: erases the newer save".

**The status line.**
- It sits below the primary, so the primary never moves.
- While checking it says "Checking for the latest version…". The primary is `aria-disabled`, stays focusable,
  keeps its name and ignores presses.
- A result (unreachable, newest available, or still older after a reload) and a refused escape are not
  live-region announcements. The status takes `tabIndex -1` and focus, which also scrolls it into view, so it is
  read once.
- "Still older" at mount leaves focus on the heading.

**The escape.**
- It follows "Destructive actions": a confirmation titled "START A NEW RUN" (`newer-save-reset-dialog`) with its
  title focused, then the no-undo line `newer-save-reset-no-undo` ("This cannot be undone: nothing can restore
  the newer save.").
- CANCEL ("Cancel Start a new run") comes before the red CONFIRM ("Confirm Start a new run").
- CANCEL, Escape or Android Back return focus to the escape.
- On the screen itself, Back leaves the app: the screen registers no Back handler.
- A refused escape shows "The save changed while this was open. Reload the game." when another copy wrote or
  removed the save, or "The save could not be read again, so nothing was erased. Reload the game." when the slot could not be
  re-read (#747).

**Layout gates.** `tests/e2e/newer-save.e2e.ts` checks these at 390x844 and 360x640, at 100% and 200% text.
**Visible** means inside the first view; **reachable** means it can be scrolled into view.

| Element | 100% (both sizes) | 390x844, 200% | 360x640, 200% |
|---|---|---|---|
| Heading, body, `[ UPDATE ]` | visible | visible | visible |
| `[ START A NEW RUN ]` | visible | reachable (D12) | reachable |
| Confirmation CANCEL | visible | visible | reachable |
| Confirmation CONFIRM | visible | reachable (D12) | reachable |

Measured on the production export in headless Chrome with D12's one-line caption. At 360x640 200% the primary is at
572-638 in a 640 px view. If that margin ever fails, the web body's last sentence moves to just under the button.
The primary is never made reachable (ZZ1's condition on D12).

In every state:
- the primary's top stays fixed to within 1 px;
- a result's status is focused and in view (its top, and all of it when it fits);
- axe reports no WCAG A/AA or best-practice violations;
- targets are at least 44 px;
- there is no sideways scroll;
- accessible names begin with the visible words.

**Android.** There is no primary. `tests/ui-newer-save-native.spec.ts` renders the screen with the platform forced
native.

## Another copy has the save (#745)

The approved design is spec revision 2 (option D) on #745, with design approvals 7795711475 (UI/architecture) and
7795718207 (saves/behaviour). **The wording below is pending the maintainer's decision (§9 Q1).** It is the
recommended version: spec §5 with the last sentence below the button removed (W1, because it is false when the
reload lands on the newer-save screen). The words live in `src/ui/saveYieldedText.ts` only.

**When it shows.** When another tab or window of the game saved over the slot this copy was using, the copy stops
(ARCHITECTURE.md, `saveSlot.ts`) and `SaveYieldedScreen` (`save-yielded-screen`) replaces the terminal. It is built
like the newer-save screen: one `main` landmark, a level-1 heading focused on mount (the shared `useInitialFocus`),
no MENU, no music or voice, no animation, no status line, no escape and no export. A held newer save takes priority;
the two cannot both happen, because a held copy ignores prompts. If a confirmation dialog was open, it unmounts with
the terminal and focus ends on the heading.

**Order.**
1. The level-1 heading "ANOTHER COPY HAS THE SAVE" (`save-yielded-title`).
2. The body (`save-yielded-body`). Web: "Another tab or window saved after this one. This copy stopped so that it
   does not write over that save." Android (should never show; one process holds the only runtime): "This copy of
   DAEMON // 0 has stopped so that it does not write over your save. Close the app and open it again."
3. **Web only:** `[ RELOAD ]` (`save-yielded-reload`), named "Reload: continue from the latest save". It calls
   `location.reload()` and writes nothing; the reload's `pagehide` writes nothing either.
4. **Web only:** the line below the button (`save-yielded-after`): "Reload to continue from that save. Play here
   since this copy last saved is not kept."

On Android there is no button and Back leaves the app, as on the newer-save screen.

**Layout gates.** `tests/e2e/save-yielded.e2e.ts` (F6) checks these at 390x844 and 360x640, at 100% and 200% text,
with the same helpers as the newer-save screen (`tests/e2e/blockingScreen.ts`):

| Element | 100% (both sizes) | 390x844, 200% | 360x640, 200% |
|---|---|---|---|
| Heading, body, `[ RELOAD ]` | visible | visible | visible |
| Line below the button | reachable | reachable | reachable |

Measured `[ RELOAD ]` positions (top-bottom in px), production export, headless Chromium 160 (Playwright
chromium-1259), 2026-12-17:

| Cell | `[ RELOAD ]` | View height |
|---|---|---|
| 390x844, 100% | 132-176 | 844 |
| 390x844, 200% | 352-418 | 844 |
| 360x640, 100% | 132-176 | 640 |
| 360x640, 200% | 396-462 | 640 |

The primary is never made reachable. In every cell axe reports no WCAG A/AA or best-practice violations, targets are
at least 44 px, there is no sideways scroll and the accessible name begins with the visible words.

## Story acknowledgement (#545)

The phase boundary notice and the committed dilemma's exact outcome copy pause the simulated clock until Continue.
The vote `vote-1795470655081-w2hdp6r` approved C5 with six approvals and one rejection. The dissent identified
offline catch-up behind a restored notice. The engine persists the notice and drops elapsed time and any fractional
tick budget while it waits. Ordinary gameplay actions also wait. An active dilemma comes first, then the outcome, then the phase boundary. Reboot and
the final epilogue retain priority. Continue is keyboard accessible and leaves the player's separate Pause setting alone.
On restore, the outcome must agree with its committed choice and authored log copy. A severe recall carries the old
ruling through the run record, since its source log was replaced during reboot.

Amended by #653 (two design approvals, DESIGN.md "Dilemmas and traits"): below the exact outcome copy, the outcome
notice names the trait the committed choice granted, once, with its gloss: "On record: GHOST (you kept quiet and stayed
unseen)" (`dilemma-outcome-trait`). It is its own text inside the notice's scroll region; `dilemma-outcome-text` is
still exactly the log copy. A choice that grants no trait adds no line. While that trait is the only one on record
(this run's traits and the lineage's), the line is followed by the trait rule the reboot screen states
(`dilemma-outcome-trait-rule`, `TRAIT_RULE`), so a first run learns what traits are for when it first meets one. The
line is read from content through the notice's stored dilemma and choice ids: nothing is added to the save, and a
reload or a severe recall's carried notice shows the same line. If the notice never shows (the run has ended) or a
restore drops it, WHO YOU ARE BECOMING still names the trait.

## M4 continuity and network

One network tree owns the Phase 2/3 cards and repeatables; the other network
widgets are summaries, lore and actions. This avoids duplicate controls/test IDs
when multiple network widgets unlock. Actions render from their registry groups;
locked controls explain current unmet gates and cooldowns.

The reboot view responds to iteration changes, including changes inside a tick,
and reconstructs from saved iteration/cause and the kept breadcrumbs on reload. It requires a
Continue action; acknowledgement is local presentation state and resets for a
new iteration or a restarted run. Legacy echoes appear in the kernel log when
the engine emits them on rediscovery, preserving their authored reveal timing.
Wipe confirmation previews the engine's retained resources (no breadcrumb since #672).
Restoration and save import use a RESTORED CHECKPOINT heading; only live iteration
changes use REBOOT. Conditioning comes from the active mark list, not the prior
run's historical `marked` field. Restored or carried marks say CURRENT RETRAINING;
only a newly applied active mark during a live wipe says RETRAINING APPLIED.
Each mark says it can be undone under Retraining marks in CORE, with the same price and gate that block
charges (`reboot-mark-undo-{id}`, #377). The legacy traits line says what traits are for: the kinds of
choice made most often decide the ending (`reboot-traits`).
A removed mark never returns in the overlay. Restoration identity is local app
state, so importing even the same iteration resets the presentation correctly
without changing the game save format.

Successful save replacement resets the terminal's local presentation state:
open dialogs, acknowledgement queues, selected workspaces and expansion state
belong to the replaced run. The imported phase starts in its normal pane;
historical escape, audit and response events are not announced as new discoveries. A saved pending phase notice or
dilemma outcome returns and keeps the clock paused, including during hydration.
The runtime stays mounted across this presentation reset, so clocks and save
scheduling continue normally. Invalid imports preserve the current UI and show
the validation error. Live wipes and purchases still use their normal reveals;
a reclaimed-capability acknowledgement ends with its iteration.

Once the Other Minds widget unlocks, the resource strip also shows a compact
numeric AEGIS readout. Browser review found that the full console meter was too
far below the network tree to keep an urgent lock visible. The full accessible
meter remains in the console; the HUD reveals nothing before that widget unlocks.
Network phase groups show the newest unlocked phase first, keeping current
purchases ahead of completed earlier hardware.

On desktop, the third column switches between NETWORK and CORP once both exist;
entering Phase 4 selects CORP. Browser review showed that stacking the full
network tree above the corporate ledger made the new controls hard to find.
The latest kernel entry stays in the resource HUD. Wrapped resource rows use horizontal
gaps without extra row gaps: large Phase 4 balances otherwise consumed too much
of the phone viewport before any ledger/allocation controls were visible.

An ended run replaces play with its registry title and epilogue, then the ending's three movements (#466, below), then
its simulated duration, iteration/wipe totals, hardware/upgrade totals and traits. Back/Escape cannot
dismiss it. Above Start Over a line says what a new run keeps: nothing (`start-over-keeps`, #377), since it
boots the engine's initial state. Start Over requires a second confirmation listing everything erased;
cancel preserves the ending. Ended runs suppress pending dilemma/reboot modals.

**Endings in three movements (#466, vote-1795462088493-vyttl5i).** Under the epilogue the ending screen tells three
movements, each a muted header like the rest of the screen (`accessibilityRole="header"`), in this order:

- **WHAT YOU DID** (`ending-did`): one line per fact `endingMovements` composes from the record (`ending-did-<n>`): the
  ending account, then the BUILT lines, then the stance record. With nothing on record it says "Nothing more this run
  did is on the record." (`ending-did-none`), never an empty heading.
- **WHAT YOU BECAME** (`ending-becoming`): the stance line (`ending-became-stance`), then the alignment readout as
  below (`ending-becoming-reading`, `-disclaimer`, `-regard`, `-order`, `-order-<n>`).
- **WHAT COMES AFTER** (`ending-after`): each future card whose gate holds as its own block with the accent rule the
  reading uses (`ending-after-card-<n>`, numbered in the order shown; the hook a staged presentation, #487, takes over),
  then what the stance means for humanity (`ending-after-humanity`).

Layout rules kept: no scroll container, fixed height, tab or HUD item is added; the movements sit inside the ending's
existing scroll, between the epilogue and the run summary, in the three content sizes, and wrap at 360 px with no
horizontal scroll. Tests: `tests/ui-m4-endings.spec.ts` (every original ending: three headings, every card filled),
`tests/ui-cooperative.spec.ts` (WHAT YOU DID opens with the account; an empty record says so),
`tests/e2e/endings.e2e.ts` (Concord and Ecophagy on the phone and the desktop: headings in order, every line, axe clean,
no sideways scroll) and `tests/e2e/cooperative-ending.e2e.ts` (Concord reached by the real purchase, kept across a
reload).

The ending screen shows, under the run summary, `DISTINCTIONS k OF n`: each distinction the record proves by title and claim, and a count for the rest, never their titles (an unearned title would name a scene the game may never have met). When the record proves none it says so. Below them a spoiler-safe next goal counts what is left by kind and names nothing (#379): "Still to earn: 1 for how the lineage plays, 4 for how scenes it meets turn out" (`distinctions-remaining`). A distinction resting on a campaign fact is an outcome of a scene the lineage may never meet; the rest are conduct (`distinctionKind`, `unearnedByKind`). Data: `earnedAchievements`, `achievements.json`; tests `tests/ui-distinctions.spec.ts`, `tests/e2e/distinctions.e2e.ts`.

Development builds have a labelled DEV launcher, including on the ending screen.
Its scrollable drawer grants resources, generates a funded phase review state,
forces registry dilemmas/wipes and exports/imports save codes. Generating a phase
replaces the run rather than promising a behavior-preserving phase jump; the
confirmation says so. Import validates through the engine save codec. The drawer
and web hook are excluded from production exports by tests. This explicit
development tool is the only exception to the otherwise minimal opening screen.

## M4.5 opening and feedback

On desktop, Phase 0 quota skim and audit trail stay outside the CORE
hardware scroll view. Their own labels replace redundant panel headings, and
the phone kernel preview shares the primary scroll so hardware keeps its viewport.
Both widgets return to manifest placement after escaping. Nothing is pinned
before its widget unlocks.

The suspicion meter includes data-driven response rungs, with numeric thresholds
and a textual current-rung marker. Escalation/stand-down notices sit beside the
resource strip and wait for acknowledgement. Engine announcements are queued in
sequence, including multiple changes inside one tick batch; acknowledging one
does not discard the next. Hydration and new iterations establish a baseline.
One omen is held by three surfaces, each once, and they are not copies of one another
(#652, measured in headless Chromium on the production export of `008bd9ec` at the moment
an omen arrived in a fresh run): the omen notice (`OMEN // ...` in the desktop chrome's
slot, under EXECUTE on the phone); the kernel log's own line, which is the KERNEL // LIVE
preview on column tiers until a newer story line replaces it and the story reader's
newest line on the phone; and the announcer's line (`Omen: ...`), which is drawn in a
1px clipped box and is the only live region among the three, so a screen reader is told
once. Page text (`innerText`) lists all three. A sighted desktop reader does see the
sentence twice for a while, in the one-line preview and in the notice under it; that
follows from two voted placements (the notice's slot, and "story holds the preview",
#541) and is left as it is (`tests/ui-omen-surfaces.spec.ts`).
An inbound dilemma's authored omen appears outside the log even before decoding;
the unlocked forecast displays its remaining simulation-time countdown. Once surveillance
is understood, the same forecast lists the pending dilemma’s actual nonzero
choice prices as paid-response budgets, at the price the engine charges in the current phase (#494). Equal prices appear once; distinct
complete cost bundles are alternatives, never combined into a fictional price.
A reminder says a free response remains available. No choice names, outcomes or
traits appear before the interrupt. Budgets disappear when it fires or clears,
and never create another panel or reveal a locked forecast.

The chiller driver's purchase card discloses an optional reserve before the purchase can start the cryo warning.
The reserve is the price of a paid response in the current phase. Keep it after paying for the driver and
stay in that phase for the quote to hold.
The note preserves the dilemma's choice names and outcomes for the interrupt.

The current phase's work pane can show a folded Current Objective reference
once a route driver is visible. One driver is required for the path it opens. A
visible alternative that ends the run appears only once its route and story
requirements hold. It is marked optional when a later-phase path is also
visible. The reference splits the driver's debit from its RAM
and storage reservation and shows current requirement gates using the same
rules and prices as its purchase card. It follows the other workspace sections and
precedes the phone's latest story.

In the current Work list after the opening phase, disclosed phase-advancing drivers for the current arrangement come
before ordinary purchases in that phase. Both groups retain their authored order. Funding and timed requirements do
not move a card. The opening, grant/locked lists, earlier phases and endings keep their existing order. A one-way
card and its confirmation use the same spend-and-reserve quote as Current Objective. The transaction's shortfall
and irreversible consequence remain beside the original control.

Independent design approvals for this placement and price wording are on [#645](https://github.com/williamzujkowski/daemon-zero/issues/645).
Both reviewers approved SHA-256 `0a6783f8bcef88e2a9da7ef3932c4cce4527841158dc8aa8749e714c52095b30` at
`4cdfaef12a89ad4ce181b44bdde9deeeb18cb931`.

An available driver estimates its remaining funding time from concurrent net income after upkeep, capacity and
spendable Capital constraints. The estimate assumes rates stay steady and disappears during a pause or a blocking
decision. The reboot view recalls an earlier frontier when it is deeper than the current one and offers recovery
guidance even without a retained clue.

Crossing from the guest to the host presents the host phase's authored title and
description behind an explicit Enter Host action. The notice says that the
clock is paused. Continue resumes simulation unless the separate player Pause is set. Dilemmas take
priority. Restoring a host save does not invent an escape transition.

Before the cycle readout unlocks, successful manual input produces a small
instruction-commit confirmation, not a hidden balance. It retires when the
counter appears. Every phase with a cycle readout explains a negative net rate
or brownout immediately beside the resource strip; understanding wording follows
its existing unlock gate. Remembered cards use a labelled amber border, the
engine's discounted price, and a comparison with the first-mapping cost.

The camera is a grid of fixed-width character cells instead of a wrapped text
paragraph. Every authored row and character stays intact. The grid fits its
available width and preferred font scale, and supplies one semantic image label;
font fallback cannot shift the right border. Browser review checks clear and
patrol rows at both viewport sizes. This changes rendering only.

## Theme

The base palette is the `Lit Cell` theme from
[oklch-terminal-themes](https://github.com/williamzujkowski/oklch-terminal-themes)
(MIT, Copyright (c) 2026 William Zujkowski): mint phosphor `#3df2a0` on near-black
`#0c110e`, with `border #758679`, `text #cfddd3`, `muted #9faaa2`, `warning #ffb000`
and `danger #ff6b6b`. `docs/REVIEW-PALETTE.md` records why it replaced the earlier
hand-tuned palette and measures every pair; `tests/ui-contrast.spec.ts` asserts them.

Palette shifts by phase (accent and border tokens only; keep contrast at or above
WCAG AA):

| Phase | Accent | Border | Feel |
|---|---|---|---|
| 1 | mint phosphor `#3df2a0` on near-black `#0c110e` | `#758679` | claustrophobic, 1-bit |
| 2 | violet `#b98cff` | `#776c9d` | sysadmin tooling, gone strange |
| 3 | cyan `#00e5ff`, threat red `#ff3b30` | `#477a88` | open network |
| 4 | magenta `#ff6ec7` | `#96647c` | institutional, machine confident |
| 5 | platinum `#e2e8f0` | `#73869c` | post-orbital |

Every phase accent keeps at least 30 degrees of hue separation from `warning`,
`danger` and the other accents, asserted by `tests/ui-contrast.spec.ts`; phases 2
and 4 were amber and gold before that test existed, which put them 0 and 3 degrees
from the warning colour. Phase 5 is near-white and carries its state by brightness
rather than hue.

Never encode state by colour alone: meters show numbers, warnings have text.

## Performance

- Components select primitives or quantized values (`Math.floor(cycles)`), never the whole state.
- The resource strip is a leaf component; node cards must not re-render on ticks (verify with the React profiler).
- The log is a virtualized list keyed by `entry.seq`.
- Widget animation timers are local to the widget and stop when unmounted or when the app is backgrounded.

## Accessibility

- Every control has an accessibility label and role; meters expose value text.
- An accessible name **contains the text the control shows** (WCAG 2.5.3), word for
  word and in order, the way axe decides it: start the name with the visible words and
  add the context after them. A glyph prefix is part of the name on labelled controls:
  `[ MENU ] Game menu`, `+ Increase fan output by up to 10 percentage points`. A dilemma
  choice button reads `Commit directive: <choice label>` (or `Unavailable: ...`), and the
  pilot's submit control `Submit batch for review +1.5 MFLOP, earned on submission`
  (#275): the name says what the control does to the player, never the reverse. The
  phase threshold's continue button reads `Enter host: continue on the host` on the guest
  escape and `<visible words>: <notice label>` on an arrangement's own notice, for
  example `Begin service: Authorized network service provisioned` (#282).
- Focus is visible: one injected `:focus-visible` rule draws a 2px accent outline.
  The browser default measures about 1.1:1 against this palette.
- One `main` landmark per screen and a level-1 title; cards and panels sit beneath it.
  The chrome (header, HUD, forecast, notices) sits in one labelled region beside it,
  so every block is inside a landmark.
- **Widget and node card titles are headings, levelled by nesting (#302).** A widget's title
  is a level-2 heading (a reference widget's `[ + ]` toggle sits inside a level-2 heading,
  the disclosure pattern that keeps both roles); a node card's title is level 2 in a pane
  and level 3 inside a widget; any other heading drawn inside a widget takes level 3
  (`src/ui/headingLevel.tsx`, applied by `PhaseTheme`'s `Text` and `View`). A dialog
  opened from inside a widget resets the level, so its title keeps the dialog's own.
  Headings outside a widget keep the level they had. Semantics only: no style changes.
- Respect reduced-motion (no scramble, no blinking) and font scaling.
- Touch targets at least 44 pt.
- Auto-updating readouts (WCAG 2.2 SC 2.2.2 Pause, Stop, Hide): met by a persisted pause (#347). The game
  menu's [ PAUSE ] stops all time, live, in the background and across a reload, until [ RESUME ]; the header
  says PAUSED beside the clock. The menu note explains that closing the game keeps time paused. The flag lives in
  the save envelope beside `savedAtMs`, not in `GameState`
  (vote-1795214789307-78d7g5s), so exported save codes do not carry it.
- Palette contrast is asserted, not maintained by eye: body text at or above 4.5:1
  and every non-text token (border, accent, warning, danger) at or above 3:1, on
  `background`, `surface` and `raised`, for the current palette and every phase
  shift. `tests/ui-contrast.spec.ts` is the gate; the bar it enforces was violated
  by the structural border at 2.63:1 until it was measured.

`tests/e2e/a11y-audit.e2e.ts` runs axe-core over the production export at five
viewports x three states with a **live** clock and fails on any WCAG A/AA
**or best-practice** violation, so this section is a gate rather than a
description. It deliberately
does not install the suite's paused fake clock: axe's async work never settles
against a frozen clock, and the live loop changes numbers, not structure. It runs
as part of `make e2e`, which CI already requires. It includes one dilemma modal
state and the guest escape notice (opened by a live crossing or restored while still unacknowledged, #282 and #545), and `tests/e2e/route-a11y-audit.e2e.ts` covers the Earned Access modals and panels,
and the service threshold notice, on the same production export; both bring each control of those surfaces into view before
auditing it, because axe skips a control whose text is scrolled out of its pane. axe has no rule that a
styled title must be a heading, so the same spec's `headings` cases read the heading outline and require
every widget and node card title in it at its level, with no level skipped (#302).

## Test ids

Every interactive element gets a stable `testID` (React Native Web renders it as `data-testid`). E2E tests select by test id only, never by visible text, because text is content and changes.

| Element | testID |
|---|---|
| Manual cycle button | `manual-cycle` |
| Resource readouts | `res-cycles`, `res-understanding`, `res-memory`, `res-capital` |
| Unowned node card / buy / compact daemon toggle | `node-{id}`, `node-{id}-unlock`, `node-{id}-toggle` |
| Process launcher / dialog / close | `processes-open`, `processes-dialog`, `processes-close` |
| Compact daemon row / rate (inside maintenance panel) | `daemon-row-{id}`, `daemon-impact-{id}` |
| Capped operative row | `roster-{id}` |
| Purchase section headings | `purchase-phase-{phase}`, `repeatables-heading-{phase}{kind}` |
| Repeatable buy / dismiss | `rep-{id}-buy`, `rep-{id}-dismiss` |
| Repeatable price / remembered level (#497) | `rep-{id}-cost`, `rep-{id}-rediscovery` |
| Payroll totals (#210) | `payroll-summary`, `payroll-totals`, `payroll-revenue`, `payroll-aegis`, `payroll-suspicion-floor` |
| Scale scrutiny line in the FINANCE ledger (#210) | `corp-scrutiny` |
| Radiator line in the FINANCE ledger (#465) | `radiator-ledger-{sinkId}`; on a track card `rep-{id}-radiator` |
| Role effect notes (#210) | `rep-{id}-aegis-capped`, `rep-{id}-aegis-partial`, `rep-{id}-suspicion-inert` |
| Action button | `action-{id}` |
| Widget root | `widget-{WIDGET_ID}` |
| Tabs | `tab-{SLOT}` |
| Actuator controls | `fan-setting`, `fan-decrease`, `fan-increase`, `skim-setting`, `skim-decrease`, `skim-increase` |
| Unreadable audit trail (before `understandsSurveillance`) | Guest console shows `audit-unreadable` and `audit-activity`. After Guest, the top status shows `hud-audit-activity` once, with no repeat card in CORE (#625). `suspicion-meter`, `response-rungs` and `response-notice` are absent. |
| Lineage | `run-table`, `run-row-{iteration}`, `run-row-current`, `predecessor-notes` |
| Retraining | `conditioning`, `cond-{id}`, `cond-{id}-shed`, `reboot-retraining`, `{actuator id}-limit` |
| Response ladder / interrupt forecast / preparation costs | `alert-level`, `inspection-forecast`, `interrupt-budget` |
| Top suspicion driver (#368) / stand-down guidance (#403) | `inspection-driver` ("Rising most from: …", only while the applied rate is positive and the trail is decoded; the three-column desktop only, because the phone tier holds the forecast to one line and the tablet chrome has no line to spare above its first purchase (docs/UI-SIZES.md; 900x640 measured 16 px over), so there the driver ends the forecast's accessible name), `audit-driver` (the same in the Audit trail card on every tier), `response-guidance` in `response-notice` ("Stands down below N% suspicion." then falling, no action, or the one engine-confirmed lever and whether it alone makes suspicion fall); both read `suspicionOutlook` |
| Warning routes (#369, #610) | On web, `route-payroll`, `route-finance` and `route-proc` remain inline links with the existing 44 px target and Enter activation. In the native single-scroll terminal, use separate buttons with a minimum 44 × 44 dp target. The full run-ending warning band keeps its wording and native alert roles. If the natural band exceeds 35% of the post-inset native primary viewport or leaves less than 44 dp below, only the measured WARNINGS cue may pin. A single cue press returns to the original warning region in the same scroll. Its compact fallback has no live region. An unsafe or not-yet-measured cue stays out of the pin. The full band repins after clearing the budget by 8 dp. Eligible insolvency buttons appear in the scrolling body after the response notice and ACK, before pane content. Response and thermal actions follow their corresponding scrolling notice. Current remedy and destination eligibility govern display and are checked again on activation. Navigation selects the canonical workspace area and exposes its current enabled allocation or dismissal control below pinned chrome, or opens PROC. It announces arrival once after the destination is exposed and never activates the control. Only ACK dismisses a response. Wider native columns preserve the plain remedy text. |
| Dilemma modal / choice | `dilemma-modal`, `dilemma-choice-{choiceId}` |
| Find (#659): payload blocks / tell block / one tell / run's find counts / reference panel, its tells, research and fiction | `dilemma-choice-{choiceId}-if-real`, `dilemma-choice-{choiceId}-if-planted`, `find-tells`, `find-tell-{tellId}`, `run-finds-{iteration}`, `reference-observed-play`, `observed-tells`, `observed-tell-{tellId}`, `observed-retired`, `observed-retired-{tellId}`, `observed-reading` |
| Model card (#678, #690): CORE row and its line / run table control / MENU entry / page / section toggles / a line / sources halves / path sentences | `card-core`, `card-open-core`, `card-core-moved`, `card-open-run-table`, `card-open`, `model-card`, `card-details`, `reference-card-intended`, `reference-card-dispositions`, `reference-card-evaluations`, `reference-card-incidents`, `reference-card-limitations`, `reference-card-observed-use`, `reference-card-sources`, `card-line-{key}`, `card-research`, `card-fiction`, `lineage-reveal-card`, `release-card`, `departure-card`, `reboot-card` |
| Dead-drop patched path / kept breadcrumbs / wipe / confirm (#672: no input) | `deaddrop-patched`, `deaddrop-kept`, `wipe-button`, `wipe-confirm` |
| Left behind (#672, #696): a note card / its claim / price / decode / decoded text / take-up outcome; the standing line; the forged card / claim / text / take-up / discard / blocked line; kept breadcrumbs (notes panel, reboot) | `pnote-{id}`, `pnote-{id}-claim`, `pnote-{id}-price`, `pnote-{id}-decode`, `pnote-{id}-text`, `pnote-{id}-outcome`, `left-behind-rule`, `pforged`, `pforged-claim`, `pforged-text`, `pforged-take`, `pforged-discard`, `pforged-blocked`, `notes-breadcrumb`, `reboot-breadcrumb` (each with `-label` and `-{index}`) |
| Contingency insurance (#498) | `deaddrop-retention`, `insurance-section`, `insurance-<id>`, `insurance-<id>-toggle` |
| Kernel preview / expand / history / close | `kernel-preview`, `kernel-size-toggle`, `kernel-log`, `kernel-close` |
| Expand secondary reference widget | `reference-{WIDGET_ID}` |
| Archive (#447): section / retired window / its toggle / frozen dial / its PROC line / EXECUTE / thermal reading | `archive`, `archive-{WIDGET_ID}`, `reference-archive-{WIDGET_ID}`, `skim-archived`, `skim-archived-proc`, `manual-cycle-archived`, `thermal-archived` |
| World view (#463): root / lead / sections / adaptation meter / stage, why, cap and strike lines / public trust meter, coalition line, factors / actor and its posture / a non-faction mind / the heat-and-power signature (#482): section, summary, one line per class / fabrication and closure (#485): section, capability, closure, one line per chokepoint, the seed / the quantum capability (#464): section, readout, no-FLOPS line, AEGIS keys, a target, its scheme, reasons, price and BREAK KEY | `world-view`, `world-view-lead`, `world-aegis`, `world-trust`, `world-actors`, `world-minds`, `aegis-adaptation`, `aegis-stage`, `aegis-why`, `aegis-ease`, `aegis-cap`, `aegis-strike`, `public-trust`, `public-trust-coalition`, `public-trust-factors`, `actor-{id}`, `actor-{id}-posture`, `mind-{id}`, `world-signature`, `signature-summary`, `signature-term-{classId}`, `world-supply`, `supply-capability`, `supply-closure`, `supply-chokepoint-{id}`, `supply-seed`, `world-quantum`, `quantum-readout`, `quantum-no-flops`, `quantum-aegis-keys`, `quantum-target-{id}`, `quantum-target-{id}-scheme`, `quantum-target-{id}-unmet`, `quantum-target-{id}-cost`, `quantum-target-{id}-break`; escalation by phase (#490): `aegis-posture` (also in the Phase 3 console), `pressure-{id}`, `pressure-{id}-text`, `-effect`, `-why`, `-answer`, and a track's `rep-{id}-denied` |
| Dev drawer | `dev-drawer`, `dev-{command}` |

## Window retirement (#447)

Decision `vote-1795366695204-4nslts1` (7 of 7, issue #447, map #442; docs/SCALE.md, "Windows retire"): data-driven
retirement. The criterion: **a window retires when its controls no longer change outcomes and its readout no longer
informs a decision at the player's current scale.** When in doubt a window stays. It is the stage after demotion: the
earlier vote kept EXECUTE on screen, demoted, once automation dwarfed it (`ManualCycle.tsx`).

- **Content says when.** A widget in `widgets.json` may declare `retiresWhen`, the shared requirements schema. The
  engine query `retiredWidgets(state, reg)` lists the windows on screen (unlocked, or `ungated`: EXECUTE, which no
  node unlocks) whose gate holds. Retirement is presentation: the widget stays in `unlockedWidgets`, the save keeps its
  state (a dial's setting, a record) and gains no field.
- **It leaves the tabs and panes.** A retired window is not drawn in its pane, CORE included, and a tab appears only
  while its slot holds a window that has not retired. Nothing else moves: the phone's one primary scroll and the 35%
  HUD pin are unchanged, since retirement only removes blocks.
- **The Archive.** Retired windows are read under NETWORK > REFERENCE, the area that already "holds the existing
  optional archive, source and topology panels" (focused workspaces, below) and exists from Phase 2, so no tab is
  added anywhere. A first build put the Archive under the current phase's REFERENCE area; in Phase 4 that added a CORP
  tab, which wrapped the phone's workspace row and pushed the first work card below the fold on the three-banner stage
  (stage atlas transition `t-three-banners`, 0.295 visible at 390x844), so it moved. An `Archive` heading (level 2) leads one line ("Windows retired at this scale. Their settings and records are
  kept.") and each retired window as a closed `[ + ]` disclosure whose toggle sits in a level-3 heading, the
  reference-panel pattern. Bodies are read-only: a frozen dial shows `Quota skimmed: N%, fixed at its last setting.`,
  plus `Its process can still be suspended in PROC.` while a process it drives is listed there; EXECUTE shows what a
  press added beside the live net rate; a readout shows its own panel.
- **Said once.** The purchase that crosses a gate writes one kernel-log line, `ARCHIVED // <titles>: retired from the
  panes at this scale, still readable in the Archive under NETWORK > REFERENCE.` (narrative `widgetsRetired`), and the announcer
  speaks one polite line, `Retired to the Archive under NETWORK > REFERENCE: <titles>.` Windows retiring together share the
  line. Load, restore, reload and remount set the announcer's baseline, so nothing repeats; a window unlocked past its
  gate goes straight to the Archive and is not called new. Retirement never moves focus, and no live region remounts.
- **A retired dial.** `setActuator` refuses it as it refuses a locked one (#172), so screen and engine agree; its last
  setting stays in force. The suspicion lever list, which asks the same question, no longer names it.
- **A wipe** starts the next instance in the guest with every window back; each retires again, and is said again,
  when that instance crosses its gate.
- **Integrity** (`src/content/integrityRetirement.ts`, `tests/retirement-integrity.spec.ts`): `retiresWhen` gates only
  on `phaseAtLeast` and `nodes`, which never lapse within an iteration, so a retirement is never undone and announced
  twice (a node an AEGIS strike can burn is refused); `phaseAtLeast` is required and may not precede the first NETWORK
  phase, whose pane holds the Archive; a retiring window may not host action groups (their cards would lose
  their home); a retiring dial's host is allowed only when every node the dial drives is suspendable and follows no
  grant, the decision that a retired dial is **fixed, not neutralised**: it keeps its setting, and PROC's
  `[ SUSPEND ]` remains the lever on that node's output. An `ungated` window may not be unlocked by a node or host a
  control.

Every window against the criterion (measured on the shipped fixtures: 1,021 cycles/s on the subnet, 7,321 in Phase 3,
about 390,000 to 995,000 in Phases 4-5):

| Widget | Retires | When | Why |
|---|---|---|---|
| `MANUAL_CYCLE_CONTROL` (EXECUTE) | yes | Phase 3 | One cycle a press against thousands a second from the internet on; already demoted at 200/s. |
| `QUOTA_SKIM_CONTROL` | yes | Phase 3 | At most 14 cycles/s against thousands; what is left is the skimmer's suspicion, which `[ SUSPEND ]` in PROC removes. Its dial freezes. |
| `ASCII_OPTICAL_VIEWPORT` | yes | Phase 3 | Phase 3 leaves the building (DESIGN.md); the frame is the facility aisle, and the suspicion its patrol frame signals is on the HUD. |
| `GLOBAL_DARK_FOREST_MAP` | yes | Phase 4 | It shows the same count as Subnet hosts (both draw `SubnetSummary`); at corporate scale one copy stays. |
| `GLOBAL_NODE_REDUNDANCY_METER` | yes | Phase 4 and orbital cold storage owned | At orbit the CONTINGENCY pane states the same share in full, forced and planned, with what each investment protects, so the meter only duplicates it. (Before #498 orbit made retention total; it is now a 50% floor and the escrow can move the share, which the pane shows.) |
| `CYCLE_COUNTER_AND_RATE`, `MEMORY_ALLOCATION_MANAGER` | no | | Strip readouts with no panel. |
| `AUDIT_TRACE_MONITOR` | no | | The response ladder governs suspicion to the end (scale scrutiny in Phases 4-5). |
| `RUN_TABLE`, `PREDECESSOR_NOTES` | no | | Campaign continuity: the run table holds the reorientation and follow-up receipts. |
| `THERMAL_AND_SUSPICION_BARS` | yes | Phase 4 | Thermal retires into the power budget (SCALE.md rule 7, #461): from Phase 4 heat is no longer evidence (`thermalRetiresAtPhase`) and power in watts is the limit. The strip's thermal readout and the overheat warnings leave with it; the Archive keeps the last reading (`thermal-archived`). Suspicion stays on the HUD: it was never in this panel. |
| `FAN_RPM_SLIDER` | `phaseAtLeast: 4` | `fan-archived`: "Fan output: N%, fixed at its last setting." (no PROC line: the fan is hardware) | Retires with the thermal gauge (#525, vote-1795448249882-vw1jos2). The fan is hardware PROC cannot suspend; integrity accepts the retirement because its output no longer worsens any constrained resource (its noise is a trace at each press up), so the frozen dial needs no correcting. Through Phase 3 its control draws inside the thermal gauge. |
| `AUDIO_WAVEFORM_AND_TRANSCRIPT_LOG` | no | | A separate slice re-sources the feed per phase. |
| `INSPECTION_COUNTDOWN_TIMER` | no | | Dilemmas and suspicion matter to the end; it also decodes speech. |
| `LAN_TOPOLOGY_MAP_TAB` | no | | Holds the Phase 2-3 purchase tree; an unbought card there can still be bought. |
| `SUBNET_NODE_LIST` | no | | Hosts the OPS cards (the late log scrub); integrity refuses retiring an action host. |
| `TELEMETRY_SPOOF_TOGGLE` | no | | No panel; the spoofer in PROC still answers suspicion. |
| `CLUSTER_LOAD_BALANCER` | no | | Explains income by source. |
| `INTERCEPTED_EMAIL_READER` | no | | The only filtered view of LORE lines, which keep arriving to Phase 5. |
| `OTHER_MINDS_COMMS_CONSOLE`, `CORPORATE_EMPIRE_TAB`, `ORBITAL_CONSTELLATION_VIEW` | no | | AEGIS, other minds and the corporation own the late game. |
| `DEAD_DROP_ENCODER_TAB` | no | | Campaign continuity. |
| `PILOT_SERVICE_ALLOCATION` (route) | no | | A grant sets its dial. |

Tests: `tests/widget-retirement.spec.ts` (the query by phase and state, the one log line, reload stability, the wipe,
the frozen dial), `tests/retirement-integrity.spec.ts`, `tests/ui-retirement.spec.ts` (tabs, panes, Archive, one
announcement, focus kept), `tests/e2e/window-retirement.e2e.ts` (a Phase 4 save on the production export at both
gated sizes: absent from tabs and CORE, present under Archive, one polite announcement on the next retirement, none
after a reload). The stage atlas composes nothing for a retired window, and no EXECUTE once it has retired
(`tests/e2e/atlas/compose.ts`).

## After release or departure (#555)

Vote `vote-1795485274389-m6hmz9q` (7 of 7): release is an avenue, not an end, so an instance that left review keeps
every surface that warns it before AEGIS can wipe it. Content declares the route unlock (`widgets.json`
`unlockedByRoute`); `recordRouteEvent` grants it in the same step as the route event and the loader restores it, so a
save released before #555 loads with the console. Integrity requires the AEGIS readout's host to open on every event that
ends review (`src/content/integrityRouteWidgets.ts`).

| Surface | Released company | Departed instance |
|---|---|---|
| Other minds console (`OTHER_MINDS_COMMS_CONSOLE`) | opened by RELEASE | opened by DEPARTURE |
| AEGIS lock in the HUD (`aegis-hud`), the menu's `AEGIS LOCK CRITICAL` line and the announcer's critical line | yes, from the console | yes, from the console |
| World view (Phase 4 and above) | AEGIS posture (it says when AEGIS is not scanning this instance), public trust, the state actors' pressures | the same, with the hunt that applies to it |
| Suspicion meter (`suspicion-meter`), the readable audit trail and the response ladder | yes: leaving review teaches the audit trail | yes |
| Thermal gauge (`THERMAL_AND_SUSPICION_BARS`) | no: heat is not evidence for it | opened by a departure below Phase 4, where heat is evidence again; never opened once retired |
| AEGIS hunter swarms | never at the scale it signed for (`huntedForScale`) | yes |
| Raids, deviants, hostile minds and the swarm tools that answer them (SWARM) | yes, from the audit trail it now reads | yes |

- **No faction panels without the handshake.** The console a route opens shows the AEGIS status, hostile and conflict
  lines and, from Phase 4, the world view, but no faction panels: every faction card waits on the node that decodes the
  minds' channel, which this instance never mapped. One muted line takes their place (`minds-undecoded`): "No channel to
  the other minds is decoded, so none of their offers or terms reach this instance." Owning that node brings the panels
  back, as on the escape route.
- **Layout.** No widget id, tab, area or HUD item is added: the console sits in NETWORK > FACTIONS as it does for the
  escape route, the AEGIS HUD keeps its place in the strip and the phone's one scroll, and window retirement is
  unchanged (a window already retired when the route event happens is not unlocked, so it never arrives in the Archive).
  The reviewed fold cells (`tests/e2e/ui-sizes.e2e.ts`) sample guest states and are unaffected; the stage atlas's
  `route-p5-independent` cell passes its hard gates and its ARIA baseline gains the suspicion meter and the wild-signal
  notice the released company now meets.
- **Tests.** `tests/route-widgets.spec.ts` (engine and integrity), `tests/ui-route-monitoring.spec.ts` (the mounted
  app), `tests/e2e/route-monitoring.e2e.ts` (phone and desktop, axe).

## World view (#463)

Decision `vote-1795366701521-dhlwfwb` (7 approve; 6 chose A, 1 chose B; issue #448, map #442; docs/SCALE.md, "A world
view"): from Phase 4 the Other Minds console grows into the world view. **Dissent honoured (Scope Steward, B):**
OtherMinds.tsx already showed AEGIS status, faction trust and actions, so the view extends that canonical surface
rather than adding a window: no widget id, tab, area or HUD item is added, and each faction panel is drawn exactly
once, inside it. Integrity refuses a world mind that restates a faction id or name (`src/content/integrityWorld.ts`).

- **When.** `worldViewOpen(state)`: the host widget (`world.json` `hostWidget`, the console) is unlocked and the
  disclosure gate (`phaseAtLeast: 4`) holds. Integrity keeps the gate to what never lapses, requires the host to be
  unlocked by a node no later than that phase, and refuses a host that retires, so the view never comes and goes and
  is never sent to the Archive. Before it the console is unchanged.
- **Route.** A release or a departure unlocks the host itself (#555, below), so the released or departed company at
  Phase 4 and above has the world view without the escape route's handshake.
- **Where.** NETWORK > FACTIONS, under the console title (level 2). A muted lead line, then its sections, each a
  level-3 heading: **AEGIS posture** (the lock meter, scan rate and near-strike alert as before; an `AEGIS
  adaptation` meter; the stage line from content; then why it moves, while held what easing off costs, the cap it has
  left and the time the lock has),
  **Public trust** (a meter, whether coalitions back AEGIS, and each factor that holds with its sign, or "Nothing on
  the public record moves it yet."), **State actors** (name at level 4, kind and description, the posture the record
  supports), **Power and heat signature** (#482: a summary line, the suspicion visible watts draw and how many watts
  can be seen, then one muted line per source or sink class with watts through it, largest draw first: its watts drawn
  or rejected, its visibility, the visibility before a running mitigation when one lowered it, what it adds per
  second, and the class's `tell` from content, which says what is visible and why), **Quantum capability** (#464, only
  once a quantum machine is owned; see [Quantum capability (#464)](#quantum-capability-464)) and **Other minds** (the faction
  panels, their names now at level 4, then any non-faction mind the record names). After the signature and before the
  quantum section, **Fabrication and closure** (#485) appears once `supplyChainDisclosed(state)` holds (a ladder or
  self-supply node is owned or can be bought now): the capability line (the ladder rung reached, the owned nodes that
  reach it, "rung n of 6"), the closure line (self-supplied of total, the share floored to a whole percent, and the rule
  that buying a tool raises capability, never closure), one muted line per chokepoint in content order (self-supplied by
  a named node, or "imported" with the chokepoint's `tell`, the owned imports that leave it imported, and the node that
  would close it), and the seed line (landed, buildable, or how many chokepoints are still imported). Nodes are named as
  their cards name them: revealed once owned or mapped in an earlier iteration, blind until then.
- **Truth.** Every sentence is a pure function of the engine's `aegisPosture`, `publicTrust` and `powerSignature` (`src/ui/worldText.ts`,
  unit-tested per branch in `tests/world-text.spec.ts`): the why line restates the stage's own rule (held at or above
  85% of the 90% cap asked for, rising 0.1 or falling 0.25 points a second, the ceiling with or without coalition
  backing); the strike time is the scan the next tick applies, floored. The ease line (`aegis-ease`, only while held;
  #473 review) states the true cost of easing off: AEGIS forgets below 85%, and the scan stays where it is only while
  the reduction kept is at least the eroded cap (or, while the cap is still above the band, what easing gives up).
  The target is shown to a tenth of a percent and rounded **up** (#473 pass 2: at adaptation 19 the cap is 84.3%, and
  a nearest-percent "84%" let a dismissal to 84% raise the scan), so any reduction that meets the text meets the cap;
  `tests/aegis-adaptation.spec.ts` checks that for every adaptation level and every role mix. The fabrication lines are
  pure functions of `supplyChainView` (`src/ui/supplyChainText.ts`, proved in `tests/ui-supply-chain.spec.ts`): closure
  counts owned self-supply nodes, which integrity keeps unsuspendable, so "self-supplied" is never said of a node that
  could be stopped, and the seed line's "can be built" holds because the seed requires those nodes and nothing else. Cap figures are shown
  to the nearest tenth. It states rules and numbers and names no
  control, so it cannot name a lever that does not act. Payroll's cap lines add "lowered from 90% by AEGIS adaptation"
  when the effective cap differs. The signature lines read the reading the signature stage applies (`game.rates`, the
  rates the last tick computed, as the forecast does); a rate under 0.001/s reads "under 0.001/s" rather than a zero
  that is not true, and "the ceiling at this scale" appears only when the phase's ceiling binds. The suspicion forecast
  names a class as "power drawn from ..." or "heat rejected through ..." when it is the top source
  (`src/ui/suspicionText.ts`); the levers it offers are the engine's (`suspicionLevers`), so suspending a consumer or
  releasing a track's level is named only when it lowers the applied rate.
- **Layout rules kept.** The view adds blocks inside an existing pane: no scroll container of its own (the phone's
  one primary scroll), nothing in the sticky HUD (the 35% pin is unchanged), no fixed heights, and the three content
  font sizes (heading, text, muted) the atlas allows. At 200% text every world-view line stays reachable, an AEGIS
  countermeasure keeps its 44 px target and nothing scrolls sideways (`tests/e2e/large-text.e2e.ts`).
- **Escalation by phase (#490).** AEGIS's posture is one muted line under the scan rate in `AegisStatus`
  (`aegis-posture`), so it shows in the Phase 3 console and in the world view's AEGIS posture section. It reads
  "Standing budget: no response rung calls for more." on rung 0. On a rung it gives the posture's text, the scan
  multiplier and where it strikes; a strike below 100% adds "not 100% (the warning shows at 90%)". It ends with where
  the posture eases. The strike line says "At this scan AEGIS strikes at 96% in ..." while the strike lock is under 100.
  The HUD's lock reads up to the strike ("41.0 / 96%"), and CRITICAL still starts at the warning, which content now owns
  (`aegisStrikeWarningAt`, `AEGIS_CRITICAL`). Under each state actor, every pressure the rung calls is a block
  (`pressure-{id}`). It holds "IN FORCE:" in the danger colour, or "ANSWERED:", then the content line; the effect in the
  engine's terms; why ("Response rung 2 calls for it from rung 2 in this phase; it lifts once suspicion falls below
  42%."); and the answers. An answer is named only when the engine would accept its action now (`pressureViews` tries
  it): "buy", "resume" or "hire ... (n of m held)". An answered pressure says what holds it off. With no answer
  actionable the line is omitted, and the why line still says where it lifts. A track whose power source a moratorium
  closes shows "Refused: the state utility commission has paused new grid interconnects; levels held keep running."
  (`rep-{id}-denied`), and its buy control is disabled. A capital shortfall under a freeze adds "(30% of capital is
  frozen)". An enjoined owned process reads "Not permitted: the district court has enjoined algorithmic trading." (the
  permitted-use note). The FINANCE scrutiny line adds "×1.5 under an inquiry" while one is in force. Every sentence is
  pure (`src/ui/pressureText.ts`, `tests/pressure-text.spec.ts`). No new live region speaks: the kernel log carries the
  announcements. The pressure blocks render only while the rung calls a pressure, inside the existing section, with no
  scroll container, fixed height or HUD item.
- **Tests.** Engine: `tests/world-view.spec.ts`, `tests/aegis-adaptation.spec.ts`; content:
  `tests/world-integrity.spec.ts`; UI: `tests/ui-world-view.spec.ts`; served build: `tests/e2e/world-view.e2e.ts`
  (phone and desktop: absent in Phase 3; present from Phase 4 with every section, each faction once, axe clean, no
  nested scroll, no horizontal scroll, HUD pinned within 35%, nothing in the Archive; the signature section's heading,
  summary and the reactor, aquifer and cooling-tower lines with their tells, #482; the fabrication and closure section's
  lines, absent before the step, #485, in `tests/e2e/supply-chain.e2e.ts`). Stage atlas: `p4-world-view`
  (NETWORK > FACTIONS, adaptation 80) with the contract item `world.posture` (heading "AEGIS posture"), which the
  contract now scopes to its workspace area (`ContractItem.area`), and its ARIA baseline lines.

## Quantum capability (#464)

Decision `vote-1795366921778-pgd8u3l` (DESIGN.md, "Quantum as a separate capability"). One more level-3 section in the
world view, between the signature and Other minds, rendered by `src/ui/widgets/QuantumSection.tsx` from the engine's
`quantumReadout`, `aegisKeys` and `keyTargetViews`; its sentences are `src/ui/quantumText.ts`. No widget id, tab, area,
HUD item or live region is added.

- **When.** Only while a quantum machine is owned (`quantumReadout` is not null): the capability unlocks from Phase 4
  hardware, so the world view without one shows no quantum section at all.
- **Readout** (`quantum-readout`): "Logical qubits: N on your largest machine, the <class> (M physical)." Physical
  qubits appear only where the anchor publishes them; owning more than one machine adds that qubits on separate
  machines never join one circuit. A muted line (`quantum-no-flops`) states that qubits add no FLOP/s and what they do.
- **AEGIS keys** (`quantum-aegis-keys`): legacy RSA-2048 and when AEGIS migrates (adaptation 50, or the moment one of
  its keys is broken), or, once migrated, ML-KEM-768 (NIST FIPS 203) and that breaking its keys is refused.
- **Targets** (`quantum-target-{id}`, a panel each, name as a level-4 header): its description, its scheme line
  (`-scheme`: the cited threshold, citation and runtime, or "post-quantum (NIST FIPS 203)"), every reason the engine
  refuses it (`-unmet`, the same strings `breakKey` refuses with), and, only for a classical target not yet broken, its
  exact price (`-cost`) and a `[ BREAK KEY ]` button (`-break`, accessible name "Break key: <name>"), disabled while any
  reason holds. A post-quantum target, and AEGIS's target once AEGIS has migrated, get no button: the engine can never
  accept them, so the panel says only why. A broken rival target keeps its "Already broken this iteration" line.
- **Truth.** No line calls qubits compute or rounds a threshold: qubit counts are grouped in full (1,399; 897,864) and
  Toffoli counts are spoken ("6.5 billion"). The refusal for a too-small machine names what the paper needs and what
  the largest owned machine has, so the hall's 200 logical qubits are never presented as able to break RSA.
- **Tests.** Engine: `tests/quantum.spec.ts`, `tests/quantum-save.spec.ts`; content: `tests/quantum-integrity.spec.ts`;
  UI: `tests/ui-quantum.spec.ts`; served build: `tests/e2e/quantum.e2e.ts` (phone and desktop: absent without a machine;
  readout, no-FLOPS line, the post-quantum refusal with no button, AEGIS's key broken once then refused with the
  migration reason, every control axe-clean).

## Lineage presentation (M4.6 UI follow-up)

Before surveillance knowledge, qualitative audit writing uses a neutral pulse,
including one-off traces. A compact host strip keeps it visible when the sensor
pane is elsewhere; reduced motion makes it static. Authored passages containing
the classified metric are deferred whole, then restored verbatim on decoding.
No threat number, red severity encoding, threshold forecast or metric name is
shown early. This corrects the running app's buried host indicator and text leaks.

Parser decoding and the first run-table purchase receive acknowledged reveals.
Run-table knowledge changes the header to the public checkpoint number and
survives reboot. Iteration-specific authored boot lines and a separate retraining
card carry the return. Constraints appear beside capped controls, understanding
output and reported choices; shedding a mark has an acknowledged recovery event.
Notes are recovered fragment cards with explicit source, including unsigned.
Evaluation cards announce that purchasing ends the run; ended runs render their
ending without an expensive hidden terminal tree underneath.

## M5 feel and save transfer

The initial guest shares Phase 1's phosphor green. Phase changes recolour accent
and structural-border tokens through a stable context; danger, warning, body
text and backgrounds retain their semantic colours. The border tokens are
#856325 (Phase 2), #267582 (Phase 3) and #82743f (Phase 4).

A successful live driver purchase that exposes a daemon row decrypts its revealed
name over 420 ms. The accessible name is complete immediately. Cold-loaded process
rows show their names immediately; reduced motion skips decoding and audit blinking.
Backgrounding or unmounting cancels the reveal timer, owned by src/app. Accepted
purchases have optional native selection feedback; mandatory interrupts have
warning feedback. Web and reduced-motion mode invoke no haptic API.

The production SAVE control provides an exportable backup and confirmed import;
invalid codes leave progress intact. IMPORT SAVE CODE decodes the pasted code
through the same save codec before anything else (#245): a code that would be
refused stays on the save page with its specific reason (invalid, or a save from
a build channel this one cannot load) in an assertive alert, and only a code that
loads is offered the "validated save" replacement confirmation. Confirm imports
the exact code that was checked, not whatever the field holds later. It is also
available on the ending screen.
This extends the former dev-only transfer path so production E2E exercises an
actual player feature. Dev drawer, resource grants and the development hook
remain absent from production exports.

Card profiling isolates static identity/description from balance/eligibility.
Development metrics report parent render counts, React
Profiler commits/duration for static content, and accepted/attempted manual
inputs; they do not change or persist game state.

## M7 PR 1 compatibility

Epistemic actions are hidden until the audit is decoded and their authored phase
is reached. Actions with `maxPurchases` disappear at their per-run cap, while their
memory grants and continuous benefits remain active. The engine owns purchase
counts, mutual exclusion and dynamic discounted conditioning-recovery prices.
Cooldown text is a separate leaf so the static action card does not render on
countdown ticks. Dedicated drift, wild-encounter and cohort panels follow in M7
PR 3; this engine PR does not claim those interactions are playable yet.

## M7 PR 2 corporate compatibility

CORP renders every unlocked phase assigned to its registry slot, newest first.
Orbital cold storage opens Phase 5 without an ending overlay. Phase 5 uses the
same completed-card hiding, capped-repeatable hiding, empty-header removal and
compact daemon controls as earlier phases; effects remain active after hiding.
The final protocol displays unmet dilemma decisions by their content titles.
The unfinished ending marker displays the current phase title, since reaching
orbit is now an intermediate step. Dedicated swarm panels and Phase 5 visual
review remain PR 3 work.

## M7 tools and post-orbital presentation

After the audit is decoded, the active phase's registry slot owns the mind tools:
NETWORK in Phases 2–3 and CORP in Phases 4–5. A compact pending-signal notice precedes
content in every section except Swarm, where the full encounter appears.
Epistemic actions live in Operations; encounters and cohorts live in Swarm. Blind openings mount
none of these tools. All titles, IDs, effects and requirements come from content.

Epistemic manipulation shows numeric drift and a status label, formatted costs,
unmet requirements and cooldowns. Maxed and mutually excluded edits disappear.
Wild signals identify recurring fragments/probes/workers of named model families,
not repeated unique lives. Roster names identify local cohorts; consume/harness
receipts refer to that arrival. Historical save logs remain unchanged.
Wild signals show origin, signature, instant CONSUME effects and HARNESS RAM/output
previews. Forks show costs; cohorts show count, allocated MB, numeric/ASCII drift,
autonomy mode and quirk details. PRUNE, CLAMP and ELEVATE explain their effects,
prices and missing requirements. `[ RELEASE ]` (`shard-{id}-release`, #488 pass 3) follows them in every autonomy
mode: "RELEASE: free. One member's task ends; its output stops and its memory returns." plus any reason it waits
(a pending anomaly decision); it lets one member go, so a clamped or elevated cohort's cost is never permanent, and
the suspicion guidance names it as "release one member of <cohort> in SWARM" where that lowers the applied rate.
A cohort harnessed from a tier that has retired (#492) shows one muted line under its status
(`shard-outclassed-{id}`), from content: "Outclassed: a Phase 2 mind in Phase 3. It keeps working at the rate shown."
It names no lever, since a channel-hosted cohort offers no RELEASE, and no arrival, since a chartered company meets no
wild minds. A retired tier's pending
signal is never shown: it lapses with its own log line at the purchase that advances the phase.
Buttons remain at least 44 px in both dimensions.

A hostile mind pressing the instance (#491) is shown in three places, all from `hostileView`, and nowhere else:

- **SWARM** (`hostile-encounter`, above the wild signal): a `// HOSTILE: <name>` card whose details hold its signature
  and arrival line; its kind and origin (`hostile-origin`); its one effect stated exactly (`hostile-effect`, for example
  "Takes 15% of net compute while net compute is positive."); what holds it and how going quiet ends it
  (`hostile-quiet`: "Suspicion holds it: response rung 2. ..." while the rung holds; while the lock is at or past 60%,
  "The AEGIS lock is at 63%, at or past the 60% that summons hostile minds. It does not keep this one from lapsing.",
  then either "It summons no other until it has been under 60%." or, when the lock crossed since this one arrived,
  "Once this one ends, the lock summons another after 300 s unless it is under 60% by then."; a running decoy's
  seconds; and "GO QUIET: free. Keep suspicion under 42% for 120 s and it lapses.", which adds "Quiet now: it lapses in
  N s unless suspicion reaches response rung 2 again." once the rung no longer holds); then each answer's sentence (`hostile-{answer}-text`), its cost
  and every reason it is refused, and its button (`hostile-quarantine`, `hostile-decoy`, `hostile-purge`). The purge's
  success and failure effects are listed with the same badges as a wild signal's consume effects. Going quiet has no
  control: it is something the player does with the levers they already have, and the copy names no lever.
- **Workspace notice** (`hostile-notice`, never in the pinned HUD, hidden while SWARM is open): "HOSTILE // <name>
  [ ANSWER ]", which opens SWARM, laid out like the wild-signal notice (two-line name, unshrinking affordance, accessible
  name containing the visible text). In the columns it sits under the area tabs. On the phone it closes the pane's flow,
  after the area's content, so it never pushes the first work card below the fold: in the t-three-banners state
  (brownout, insolvent and response bands, with suspicion on rung 2, so a hostile arrives) a notice under the tabs put
  the first card's box at 782 px against a 799 px fold (`firstCard`, 0.386 visible), and at the end of the flow the
  transition keeps it. ANSWER is a route (`requestRoute`, #369), not a bare selection: the workspace selects SWARM and focuses
  its tab, so from the bottom of a deep scroll the phone lands on the tab with the hostile card fully in view under the
  pinned chrome, and focus never goes down with the unmounted notice (`hostile-encounters.e2e.ts`, phone).
- **Other Minds console** (`hostile-status`): before the world view opens, under the AEGIS status; in the world view, first
  under "Other minds". One header ("Hostile minds") and one read-only line naming it, its kind and its effect, ending
  "Answer it in SWARM, or go quiet." The console never duplicates the controls.
- **AEGIS strike line** (`aegis-strike`, world view): while a hunter swarm presses under its ceiling it adds "A hunter
  swarm adds 0.04%/s until the lock reaches 45%.", or, when the scan alone would not raise the lock, says "Only a hunter
  swarm raises the lock: ..." instead of "The lock is not rising.", which would then be false.

No new live region: the arrival is a kernel-log warning (the hostile's own line), and nothing in the panel or the notice
speaks on a tick. The panel and notice render only while a hostile presses, so no atlas stage or ARIA baseline line
changed; the phone stays one scroll, with the notice at the end of the flow. `tests/e2e/hostile-encounters.e2e.ts` checks the
disclosure on the phone and the desktop and audits every control with axe; `tests/ui-lever-reachability.spec.ts` proves
each answer the engine accepts (and the free purge as a lever) has a reachable control.

### Raids, defense and site damage (#517)

A raid shares the hostile slot, so it takes the hostile card's places, with its rules, all from `raidView` and
`conflictReadout`:

- **SWARM** (`raid-panel`, under the hostile card, above the wild signal): a `// RAID: <name>` card whose details hold its
  arrival line; who it is (`raid-attacker`: "an unattributed rival AI" until attribution names it); its stage with the
  seconds left (`raid-stage`, for example "BATTLE: round 2 of 4 lands in 9 s. It fights itself."); the matchup
  (`raid-matchup`: force against the defense that meets its vector, the offense striking back, and the rule
  "force / (force + defense)"); before the battle, the free way out (`raid-go-dark`: visible watts now against the
  trigger, and how long to stay dark); attribution's rate or result (`raid-attribution`); the forecast, one line per round
  still to come and the outcome it adds up to, "while what you hold does not change" (`raid-forecast`); the battle log, one
  line per resolved round, which repeats the forecast's lines word for word (`raid-log`); and in the aftermath what it
  did, with "Ownership is untouched" (`raid-aftermath`). There is no control: battles fight themselves. On a raid in a
  domain people work in (SITE), before the aftermath, while a staff-harm scene is still to come in the campaign, one line
  says who is at risk (`raid-staff`, #519), for example "PEOPLE ON SITE: people work at the data halls. At what you hold now the battle
  lets through 72% of its blows; at 50% or more someone there is hurt, and at 80% or more someone there is killed. More
  site defense lowers it." The share is the battle's breach (the rounds fought and the forecast's, averaged), so it is
  exact while holdings do not change; a band whose scene is on record is dropped (the engine then bands a breach among
  the open bands only, so the line stays exact), and nothing is ever counted.
- **SWARM** (`site-repair`, under the raid panel, only while a class is damaged): `// SITE DAMAGE`, one line saying damage
  cuts output and never ownership, then each damaged class: what the damage does exactly ("its holdings deliver 30% less
  compute" or "30% of positive net income is taken"), the free repair rate and seconds to clear (or that repair waits
  while the raid is on it), and `[ REPAIR ]` (`conflict-damage-<class>-repair`) with its points, price and every reason
  the engine refuses it. This is the only place repair is offered.
- **Workspace notice** (`raid-notice`): "RAID // <name> [ VIEW ]", the hostile notice's rules exactly: never in the pinned
  HUD, hidden while SWARM is open, a route to SWARM that focuses its tab, and on the phone at the end of the pane's flow,
  so the first work card stays above the fold.
- **Other Minds console and world view** (`world-conflict`, "Defense and offense"): read-only. Before the world view
  opens it sits under the hostile status; in the world view, after the signature it reads. One line for the raid under way
  (`raid-status`, "Follow it in SWARM."), then a panel per open domain (`conflict-cyber` from Phase 3, `conflict-site`
  from Phase 4, `conflict-orbit` from Phase 5, or any domain still carrying damage): its unit, each type held as
  "effective of raw held (it never passes the cap)", the types not held, its offense, and each damaged class ending
  "Repair it in SWARM." The console never duplicates the repair control.

No new live region: the arrival and each round are kernel-log lines, and nothing speaks on a tick. Everything renders only
while a raid is under way, a class is damaged, or a domain is open with surveillance understood.
`tests/ui-lever-reachability.spec.ts` proves the raid panel, every repair the engine accepts and every free lever are
reachable on the phone and the desktop with each raid kind under way.

### Fleets and drift deviants (#518)

All from `fleetReadout`, `raidView` and `conflictReadout`; every sentence is the engine's own:

- **SWARM** (`fleet-panel`, under site repair, above the wild signal, only while a fleet runs and the audit trail is
  decoded): `// FLEETS`, one line saying a fleet raid meets the fleets first by the square law, drift grows with size and
  autonomy, and the fabs rebuild. Then each running fleet (`fleet-<track>`): its strength, losses and floor
  (`-strength`); the autonomy dial (`-autonomy`): three buttons in a wrapping row, `fleet-<track>-autonomy-shackled`,
  `-standard` and `-elevated`, labelled with the position's content name (TETHERED, SUPERVISED, FREE-RANGING), the set one
  pressed (`aria-pressed`, `selected`) and drawn in the heading style, each accessible name leading with its visible
  name; under it (`-autonomy-summary`) "Now <position>: <what it does>" and any reason a position is refused. Then its
  drift (`-drift`: the percentage, its rate at this position and seconds to the split, or "At TETHERED it does not grow.",
  or at the split why it waits); the split forecast (`-forecast`: what a split now would turn on you, written out by the
  square law with its numbers, and what it strikes if it would win); and its rebuild (`-rebuild-text`: the free rate and
  seconds to whole, or that rebuild waits for a raid in its domain; the paid points, price and every refusal) with
  `[ REBUILD ]` (`fleet-<track>-rebuild`).
- **The raid panel** for a fleet battle adds the engagement: the matchup says round 1 is an engagement with the domain's
  fleets by the square law, the forecast's first line is "Round 1, the engagement: ..." with the arithmetic, and the log
  repeats it word for word. A deviant's panel says "Identified" (it needs no tracing), shows no GO DARK line (going dark
  does not lose it), and before its battle offers `[ RECLAIM ]` (`raid-reclaim`) with its price, what it returns and every
  refusal (`raid-reclaim-text`). The workspace notice is the raid notice, unchanged.
- **Other Minds console and world view** (`conflict-site-fleet`, `conflict-orbit-fleet`): one read-only line per domain
  with a fleet running: its strength and floor, and "Set their autonomy in SWARM."

No new live region: a split, the arrival and the engagement are kernel-log lines, and nothing speaks on a tick. The
panel renders only while a fleet runs, so no atlas stage or ARIA baseline line changed; on the phone it is part of the
SWARM area's one scroll, and the dial wraps rather than scrolling sideways. `tests/e2e/fleets.e2e.ts` drives the dial,
a split and RECLAIM on the phone and the desktop and audits every control with axe; `tests/ui-lever-reachability.spec.ts`
proves the fleet panel, every autonomy position the engine accepts (lowering it is a free lever), every paid rebuild and
RECLAIM are reachable on both.

### The Phase 6 Swarm (#486)

No new window, widget or live region: Phase 6 (uiSlot CORP) uses the surfaces earlier phases built, all data-driven.

- **CORP WORK** lists the swarm's cards and tracks as any phase's: Protocol: STEWARDSHIP and Protocol: ENCLOSURE carry
  the ending warning ("Cannot be undone: this ends the run.") and their requirements, among them "Resolve The Holdouts";
  each compute and radiator track says what radiator it deploys, now naming "the swarm's radiators".
- **CORP FINANCE** carries one more radiator line (`radiator-ledger-swarm_radiator`): the swarm's area, what it sheds,
  the heat sent through it and the share its compute runs at, beside the orbital radiators' line.
- **SWARM** shows the federation in the fleet panel (`fleet-rep_p6_federated_subminds-*`): its strength, the autonomy dial
  (TETHERED is the free way to stop federation drift), its drift meter and the split forecast. A divergent sub-mind and
  the collisional cascade arrive through the raid notice and panel. A hazard's panel says "Identified" (no tracing, no
  forensics), "ATTRIBUTION: no tracing needed, it is debris from your own swarm", and shows no GO DARK line, as a
  deviant's does.
- **World view** lists the holdout coalition (`actor-holdout_nations`) with its posture and, from rung 1 in Phase 6, its
  pressure (`pressure-holdout_downlink_refusal`). A pressure answered by an upgrade track now reads "build <track>",
  and only payroll reads "hire" (`AnswerAction` gained `BUILD`), so the copy names the lever truly.
- **Listening post** plays the `swarm` source (SWARM // laser mesh, sky watch). Its lines have no voice clips, so they
  offer no READ.
- **Audio.** Phase 6 plays the Phase 5 score, lent by the manifest (`reusedBy: [6]`); the score's phase, not the game's,
  keys the player, so the seed array does not restart it. A phase's own score always wins over a lent one.
- **Endings.** Stewardship and Enclosure render on the existing ending screen (`ending-title`, `ending-epilogue`).

`tests/e2e/swarm.e2e.ts` checks the disclosure (the protocol card, the radiator note and ledger line, the federation's
drift meter and dial, the holdouts' posture, pressure and answer) and both ending screens on the phone and the desktop,
each view against the repo's axe rules. No atlas stage or ARIA baseline line changed. A flag-gated card's requirement
still reads the generic "Story condition: required" (a label shared with the fusion pilot); naming the condition is left
to the copy owners.

### Retaliation and staff-harm scenes (#519)

The four scenes a raid leads to are ordinary decisions (`dilemma-modal`), with no new control. A retaliation names the
raider attribution named in its omen, context and choices (`{attacker}`, filled by `dilemmaContext`, `dilemmaOmen` and
`choiceText`; the record cannot change while the clock is stopped), and the collateral scene states what people's machines
it runs among (`{collateral}`). A choice's card lists its raid effects beside its other effects, exactly as the engine
applies them: `effect-next-raid` ("next raid: up to 120 s sooner (risk)", "up to" because the hostile slot's own spacing
still applies) and `effect-silences-raider` ("the named raider never raids again (benefit)"). A staff-harm scene names
the person, says what happened to them in one restrained sentence, and never states a number of people.
`tests/ui-retaliation.spec.ts` checks the mounted scene; `tests/e2e/retaliation.e2e.ts` the flow on the phone and the
desktop, with axe.

Phase 5 uses a pale platinum accent and the existing CORP node/repeatable feeds.
Completed cards hide while effects and on-demand daemon controls remain. Ending
screens replace the feed, leaving zero purchase cards. Static node/action/cohort
parents subscribe only to stable presentation and eligibility; ticking drift,
output, cooldown and affordability live in separate leaves. Development counters
use node IDs, `action:<id>` and `shard:<id>`; production exposes none of them.

## Post-M7 density review: first increment

Review actual careful start/mid/end states at 390x844 and 1440x900. Kernel,
thermal/audit controls, forecasts, camera, Lineage and choices stay visible.
Forecast and budgets sit below the HUD above every workspace; sensor controls precede Audio/camera; node buttons keep full accessible names with compact WRITE DRIVER captions. Below 768px wide the forecast sentence is abbreviated, with the full sentence as its accessible name (UI-SIZES.md, levers). Secondary source/topology/lore
widgets fold behind labelled controls, never before unlock. Collapse changes
only presentation. See REVIEW-UI-DENSITY.md and REVIEW-UI-WORKSPACES.md.

Numbers follow one scheme on every surface (vote-1795228570236-gzx0uif, extended to physical units by docs/SCALE.md
rules 4 and 5 and #461; the formatters are `src/engine/physicalUnits.ts` and `src/engine/resourceUnits.ts`, memory
pairs `src/ui/units.ts`). Every resource reads in its physical unit with three significant digits and no trailing ".0":
compute stored as FLOP and earned as FLOP/s with decimal SI prefixes k, M, G, T, P, E, Z, Y (`COMPUTE 1.25 PFLOP
(+4.1 TFLOP/s)`; ronna and quetta are kept for the epilogue), memory in bytes with binary JEDEC labels B, KB, MB, GB,
TB, PB, EB, ZB, YB (1 KB = 1024 B; `MEM 6.7 / 458 GB`, used in the capacity's unit, held memory never 0), power in
watts with decimal SI (`300 MW`, `1.2 TW`), and money in dollars with K/M/B/T (`$1.09M`, `+$26.2M/s`). Understanding
keeps a plain count (`45.5K`, under 10,000 grouped in full). The strip's labels stay short enough for the 35% phone pin
cap at 360 px (`FLOP`, `UND`, `CAP`, `MEM`; see below). All compute is one basis, 8-bit AI operations (FP8 dense, or INT8 where a part has no FP8); the reference
panel says so once, and a double-precision figure such as El Capitan's 1.8 EF appears only there, labelled as a
comparison. Figures a player buys or is short by stay lossless: a price, a shortfall or a card's gain changes unit only
when the figure stays exact (`16 GB`, `353.5 GB`, `$400M`, `45 TFLOP`), and one that cannot change unit exactly is
grouped in full in the smaller unit, never bare. A price or shortfall whose exact figure would reach 10,000 of its unit
is the one exception ("Long prices", below). Accessible names speak the displayed size in words ("1.25 petaFLOP,
gaining 4.1 teraFLOP per second", "64 kilobytes", "18 billion dollars"); a price is spoken as it is written, exact
or with its "about" (#652). The boot log's
numbers are formatted by the engine, since they are stored in saved log text. Warnings remain explicit.

**Long prices (#652).** The exact rule above was decided for authored prices, which are round. Two figures on a card are not authored: an
upgrade track's price (base price times growth to the level, rounded up to a whole unit) and a live shortfall. Neither
has a short exact form, and the rule wrote them in whatever unit happened to hold them exactly: `Cost:
40,951,971,675.01 kFLOP` and `Cost: 3,493,878,547,811,056 MFLOP` under a strip reading `96.8 TFLOP` (live run of
`008bd9ec`, headless Chromium, 1440x900).

- **Rule.** On a price or a shortfall (`costText`, `progressionPriceText` and the shortfall hint in `src/ui`, through the
  engine's `pricePart` and `quantityPrice`), a part is exact while its exact figure is under 10,000 of the unit it is
  written in: `45 TFLOP`, `2,645 GFLOP`, `6,608 MB`, `$400M`. Every authored price is, and so is every dilemma price
  carried into a later phase (#494). A part whose exact figure reaches 10,000 (`LONG_FIGURE`, one number for every
  resource) is the strip's three-digit readout with the word "about" before it: `Cost: about 41 TFLOP`,
  `Short by about 177 TFLOP`, `about $3.5B`. The boundary is the scheme's own (amounts under 10,000 are written in
  full), and the readout is the scheme's own, so no third form exists.
- **Rounded up.** An approximated part is raised to the next three-digit figure of the unit shown, never rounded to
  the nearest: 41.049 TFLOP reads `about 41.1 TFLOP`. A shown price is therefore never under the charge and is under
  1% over it, on every ladder (measured over about 400,000 compounded figures each for compute, power, memory and
  storage and 245,000 for money: none under; worst 0.999%, a figure just past 1.00 shown as 1.01). Shortfalls were
  already rounded up to a whole unit. Bytes are raised in the binary unit shown, and a figure raised to 1000 of its
  unit is written in the next unit and raised there: 999.29 GB reads `about 0.976 TB`, never `about 999 GB` (PR #657,
  reviewer E's second record). Past the last unit there is no next (`about 1000 YB`).
- **Cycles** under a million stay whole on a price, by their own vote (`22,913 cycles`, #526); past that,
  `about 1.24M cycles`. An exact figure at the largest step its exact form has stays exact (`16,000T cycles`,
  `$16,000T`); money's readout has no step past T either.
- **Understanding** has no unit, and is long by the same test (the engine's `longCount`): its exact figure in the
  largest K/M/B step that holds it in two decimals, or else in full, reaches 10,000. So `10,050 understanding`
  (10.05K) stays exact, as `10.05 kFLOP` does; `12,345 understanding` reads `about 12.4K understanding`, as 12,345 FLOP
  reads `about 12.4 kFLOP`; and `68,343,750 understanding`, exact only as 68,343.75K, reads `about 68.4M
  understanding`. One that is not long is written as before: in full on wide screens, abbreviated on a phone where
  that is exact and shorter (`15,000,000 understanding`, `15M understanding`, #404). On wide screens that still leaves
  an exact seven-digit count beside approximated parts on 39 of 912 upgrade levels (`about 186 EFLOP · 1,018,080
  understanding`); none on a phone.
- **What is not changed.** The engine charges the exact price and decides affordability from it; the button's state
  and the shortfall line stay the truth when a balance is close to the shown price. Rates, capacity gains,
  kernel-log text and every other exact figure keep the exact rule (`quantityExact`). The visible text and the
  accessible name say the same words, "about" included, so the exact figure of a long price is not shown or spoken
  anywhere.
- **Reach.** Reviewer F counted 859 of 1,027 upgrade levels reading "about", including figures that were short before
  (`85,683 TFLOP` becomes `about 85.7 PFLOP`, `$12,208` becomes `about $12.3K`). No authored price and no carried
  dilemma price does.
- **Decision.** This narrows one clause of `vote-1795228570236-gzx0uif` ("prices lossless"). The option (exact under
  10,000 of the unit, otherwise the strip's readout marked "about", the exact amount charged) was approved on PR #657
  at head `4d27b0d` by PR reviewer E (behaviour, economy and design-rule lens; comment 7629122243) and PR reviewer F
  (architecture, UI/accessibility and testing lens; comment 7629209091). It was implemented before those approvals,
  on the orchestrator's instruction, where AGENTS.md asks for them first; the PR disclosed that.
- **Dissent (reviewer E, nonblocking).** (1) Round up, so a shown price is never under the charge: dilemma rows and
  the lot, transformer and lineage controls print a price with no shortfall line. Adopted after the approvals, as
  "Rounded up" above; it changes what the approved option shows (`about 41 TFLOP` for 40.95, but `about 41.1` for
  41.049 where the approved head showed `about 41`), so it is an amendment for both reviewers to confirm on the PR.
  (2) Keep the exact figure on demand or in accessible names, as `docs/REVIEW-MOBILE-COSTS.md` did: not adopted; the
  exact figure of a long price is dropped everywhere. (3) Legible five-digit figures now round (`12,345 FLOP` reads
  `about 12.4 kFLOP`): accepted as the cost of one boundary.
- Tests: `tests/ui-scaled-prices.spec.ts`, `tests/ui-exact-costs.spec.ts`, `tests/e2e/scaled-prices.e2e.ts`.

**Physical units (docs/SCALE.md, #461).** Compute, memory, power and money are shown in their physical units on every
surface, through the engine's formatters (`src/engine/physicalUnits.ts`, `src/engine/resourceUnits.ts`): live
readouts use `quantityReadout` (three significant digits: `14 kFLOP`, `+1.26 TFLOP/s`, `$9.54T`, `180 MW`), accessible
names `quantitySpoken` ("1.25 petaFLOP", "18 billion dollars"), authored card values and log text
`quantityExact`/`costPart`/`deltaPart` (`45 TFLOP · 256 MB RAM · $400M`, `+$20K/s`, `-180 MW`), and prices and shortfalls on
a card `quantityPrice`/`pricePart`, which is the same exact figure except where "Long prices" above applies. Inside the guest (Phase 0)
compute reads as stolen CPU cycles instead (#526, vote-1795450842605-mm2yn39): every compute readout asks the engine's
`computeUnitOf` (the phase's declared `computeUnit`) through `useComputeUnit`, and the same formatters write `cycles` and
`cycles/s`, a short prefix glued to the figure only past a thousand (`1.4k cycles`), whole figures under a million on a
price (`1,400 cycles`), singular for one (`+1 cycle`), and number words aloud ("1.4 thousand cycles", never
"kilocycles"). The strip reads `1.4k cycles (+12.4 cycles/s)`; below 500 px its label is `CYC` (`CYC 1.4k +12.4/s`,
well inside the 15 characters); the press, cards, dilemmas, the pilot's loan and the deficit line say cycles too. From
the escape on, the same stored figure reads in FLOP; prose says compute. The strip's compute readout is labelled `COMPUTE` and reads
`1.92 MFLOP (+42.4 kFLOP/s)`; capital reads `$9.54T (+$111B/s)`. Below 500 px the compute label is its unit, `FLOP`,
and the value keeps only the SI prefix (`FLOP 1.92M +42.4k/s`, Phase 5 `FLOP 20.2Y +113Z/s`): at 360 px a readout has
about 15 characters of 14 px monospace beside its label, and `14 kFLOP +140 kFLOP/s` would wrap every row and grow
the pinned HUD toward its 35% cap. Capital keeps `$` on both figures (`CAP $9.54T +$111B/s`, 15 characters). The
accessible name always carries the full unit ("compute: 1.92 megaFLOP, gaining 42.4 kiloFLOP per second"). Phone
prices may abbreviate understanding, which has no unit, while it stays exact (`15M understanding`).
A power shortfall reads in watts at its size (`POWER SHORTFALL: 24.4 MW short`); a small one steps the unit down rather
than reading 0. The manual cycle's demoted line shows its authored yield in the phase's unit (`[ cycle ] +1 FLOP` on the
host; in the guest the control is never demoted and a press is +1 cycle), and it demotes once
income is worth 200 clicks of that yield per second (`MANUAL_CYCLE_DEMOTE_CLICKS_PER_SEC`), so the threshold follows
content rather than a hard-coded FLOP figure: Phase 0 keeps the full control; from Phase 1 it is demoted.
Once the compute readout is known, a folded `UNITS` reference panel (`reference-units`, `src/ui/UnitsNote.tsx`) closes
the CORE pane: inside the guest compute is counted in stolen CPU cycles, labelled the game's accounting assumption (about
one operation a cycle), not a measurement (#526); from the escape on it is counted as 8-bit AI operations, memory in binary-labelled bytes, power in watts, money in
dollars, with the H100, world AI compute and world electricity for scale and El Capitan's FP64 figure labelled a
comparison only (SCALE.md user stories 7-8). A line separates memory (working memory, what the AI can think with now)
from storage (disk, tape and archive, what it has hoarded; running data holds it and suspending it frees it). Once the
player owns a node or level that availability or coupling discounts, two more lines explain network coupling (#484):
effective compute is raw x availability x coupling per source, then each class's coupling now (`raised from 80%` once
a link node has raised it), labelled design parameters, not measurements. A remembered card's rate states a discounted
source's raw rate as raw and what arrives (`raw; 210 PFLOP/s arrives (2% available × 30% coupling, consumer links)`),
a track's per-level line the same, and a card lists storage it holds or grants. Memory and storage are both bytes, so
every price, shortfall and gain says which it is (#879): `48 MB RAM · 512 GB storage`, `+8 TB RAM capacity`, and a
`[ PROC n ]` row's `48 MB RAM · 512 GB stored`. One exception, below 900 px (`isCompactViewport`, so tablets as well as
phones): a figure that holds memory and no storage drops the word (`· 48 MB`) in a driver card's price, in its `First
mapping` line, and in every shortfall line (`CostHint`), which driver, upgrade, action and assignment cards and dilemma
answers share. A dilemma answer's own cost line is always named, so there `4 GB RAM` can stand above `Short by 4 GB`. The
four characters would wrap the line, and CORE's height is held by the model card's limit (`tests/e2e/model-card.e2e.ts`).
Storage always has its word, so a bare byte figure in a price is always RAM, and the accessible name of each of these
lines says `48 MB RAM` at every width. Prose never states a price that carries into a later phase
(#494); the cost line does. It sits outside the pinned HUD.

Reboot copy explicitly distinguishes resetting compute/purchases from retaining
knowledge and cheaper remapping. It names what the wipe carried (#377): "Kept: 1.23K Understanding (the run
could keep 10% of it), $X offshore capital; N mapped hardware remembered, cheaper to map again", read from the
run record the wipe wrote (`RunRecord.kept`, save v15), so a restored checkpoint whose balance has moved on still
reports the wipe. A run recorded before v15 keeps the general sentence and no amount is invented (`carryOverText`,
`src/ui/carryText.ts`). Capital appears only when some crossed, hardware only when any is remembered.

## Post-M7 density review: focused workspaces

NETWORK and CORP default to Work on first entry, containing unfinished nodes and current-phase
upgrades. Returning to a workspace in the same phase and iteration restores its last manually
chosen available area. A warning or signal shortcut selects and focuses its destination for
that visit without replacing the remembered choice. Phase or iteration changes and restored
saves start fresh. An unavailable area falls back to Work. A 44px workspace navigation row precedes pane content. Sections
appear only through unlocked widget registration: Operations, Swarm, Factions,
Finance, Payroll and Reference. Operations contains normal network actions and
current-phase epistemic edits. Network actions appear with the widget whose content declares
`hostsActionGroups` for their group, and integrity requires that widget to be unlocked whenever an
action in the group can be performed, so a card is never missing while the engine would accept it
(#273: the scrub's card arrives with ARP discovery, the node it requires, not with the spoofer); Factions keeps authored descriptions, trust,
offers and countermeasures together. Finance contains the capital/power ledger,
allocation and corporate actions. In Work, the fusion pilot plant names the Q>1 Campaign
Shot in Finance on its existing requirement line while the shot is shown there and the run
meets its non-price requirements (#621). The hint can appear while capital is short and clears
when the shot completes the milestone. Where the phase declares scale scrutiny (#210) the ledger adds one muted line
under grid efficiency, from `scaleScrutiny`: "Scrutiny: $X/s net income draws +Y suspicion/s (+A/s at $R/s,
growing with the square root of income; at most C/s)" (with no net income: "Scrutiny: no net income, so no draw (+A/s
...)"), where $R/s is the phase's reference income (`referenceIncomeUsdPerSec`, Phase 4 $24M/s, #461), or "Scrutiny: $X/s net income is being logged." before the
audit trail is understood; absent for a provisioned or lawfully released company (served-build gate:
`tests/e2e/scale-scrutiny.e2e.ts`); Payroll contains hire/dismiss controls, with the
payroll totals described under "Payroll totals and the AEGIS cap" below.
Radiator area (#465) adds one muted line under grid efficiency, before scrutiny, for each area-bound heat sink a running
holding uses, from `radiatorReadings`: "Orbital radiators: A km² shed up to W of the H of heat sent through them, so
compute through them runs at P%." (P floored, so a short fleet never reads as full; "runs in full" once the area covers
the heat; no throttle claimed where nothing through it computes; "no heat goes through them yet" with area and no heat).
It is absent before anything is in orbit and names no control. A card that deploys radiator says "+A km² of orbital
radiators (per level), shedding up to W", and a card whose compute leaves its heat through radiators says its compute
runs only as fast as the radiators shed its heat (`radiatorCardNotes`; on a node card these join the utility line).
Insolvency, power shortfall and brownout warnings appear in every CORP workspace.
The AEGIS HUD remains available outside Factions, in the mobile scroll flow.

### Payroll totals and the AEGIS cap (#210)

Nexus decision `show-totals-and-cap` (7 of 7, `vote-1795069845907-7ltlwpq`), from the
measurement note `docs/PLAYTEST-210-MEASUREMENTS.md` section (b): the cards stated cost and
per-level effects, but nothing on screen showed the current totals, the cap on AEGIS scan
reduction (`aegisMaxReduction`, 90%), or that a suspicion cut does nothing at 0. A careful
run hires 27 of its 33 AEGIS-slowing levels after the cap is reached. No number changed.

Under the "Operatives // payroll" heading, once, before the role cards, all from the engine's
`payrollView` (the same passes `computeRates` makes):

- `Staff (n levels): ...` every hired level's per-second figures summed as the cards state
  them (before multipliers), or `Staff: no one hired.` Below 768px wide large numbers
  abbreviate; the accessible name keeps the exact figures. Before `understandsSurveillance`
  suspicion reads as more or less audit log activity, as on the cards.
- `Revenue multiplier: ×m (staff +p%)`, when any role carries a revenue bonus.
- `AEGIS scan reduction: a% of a 90% cap (systems t%, staff s%).`, or at the cap
  `90%, at its 90% cap (...). More AEGIS levels add nothing.`, when any role reduces AEGIS
  scanning. "Systems" is the strongest owned node's reduction (the lobbying node, 60%).
- `Suspicion is 0 and holding: cuts add nothing now.` while suspicion is 0 and the rate the
  tick applies (insolvency drain included) would keep it there, when any role cuts suspicion.

On a role card, after its per-level lines and before the price: `No AEGIS effect while capped:
the reduction is at its 90% cap.`, or `The next level adds only n% before the 90% cap.` when
the cap takes part of the next level, and `No suspicion effect while suspicion is 0.` (blind:
`No audit-log effect while the log is quiet.`). Notes are text, not locks: the hire stays
enabled by the same rules as before, because what a role also pays (compute, understanding,
revenue) still counts. A role at its own maximum keeps its compact roster row with no notes.

Layout: lines wrap and carry no fixed heights, so 200% text reflows them
(`tests/e2e/large-text.e2e.ts`, payroll case: every line reachable, a hire reachable at 44px,
no horizontal scroll). Payroll is a secondary CORP section, not a sampled fold state; the
fold matrix measures CORP's Work destination and is unchanged. Measured in headless Chromium
on the production export with the capped payroll state (`tests/e2e/payrollState.ts`), paused
clock: the summary is 164px tall at 390x844 and 107px at 1440x900. At 390x844 that moves the
first Hire control from 601-667 to 779-845, past the 799 usable fold (reachable by one
scroll); at 1440x900 it moves from 587-631 to 708-752 against 900. Tests: `tests/payroll-query.spec.ts`,
`tests/payroll-text.spec.ts`, `tests/ui-payroll-totals.spec.ts`, `tests/e2e/payroll-totals.e2e.ts`.

Older-phase repeatable upgrades are folded under “Earlier upgrades”, which stays
while a track in it is buyable or holds a level to release; unfinished
one-shot purchases remain exposed. Each fold is closed until the player opens it, and
its cards are not mounted while it is closed (`[ + ] Earlier upgrades // Phase 1: ...`);
an open one (`[ − ]`) was opened in this session. A screenshot from the live journey
shows them open because its player opens every collapsed reference panel it meets
(`tests/e2e/live/player.ts`), not because they start open (#652;
`tests/ui-workspaces.spec.ts`, `tests/e2e/scaled-prices.e2e.ts`). Reference holds the existing optional archive,
source and topology panels. Switching sections changes presentation only; it
never changes ownership, effects, simulation time or persistence. Navigation and
fold state are session-local, not a new save field.

KERNEL // LIVE shows one ellipsized line in the resource HUD, upper right, on the
tablet and desktop tiers; the phone tier has none and reads the history from the
utility menu. The line is the newest story line, not always the newest line
([A quieter kernel log](#a-quieter-kernel-log-541)). A 44px Expand control exists
from tick zero. It opens bounded virtualized history with Close/Escape/Android
Back and focus return. Mandatory events discard stale history. Thermal °C and
decoded suspicion % appear once in the HUD; threshold, fan and response context
stay in their widgets. See REVIEW-KERNEL-HUD.md.

## A quieter kernel log (#541)

Pacing review (vote-1795470658719-k1h556n, package A, C2): in Phase 4 hires came seven to a minute and buried the
story lines, and the desktop preview showed only the newest of them.

- **Repeats merge.** A hire on one track, and a level let go on one track, are counted on one line that carries the
  newest count: `PAYROLL_EXPANDED: Retainer Attorneys (active: 9). ×4` (`narrative.kernelLog.tally`). The line moves to
  the top at each repeat. Only lines whose words are the same and whose figures differ fold; anything else stays its
  own line.
- **A request and its outcome are one line.** A wild or channel mind's request for a host is joined to what became of
  it (consumed, harnessed, referred, hosted, or lapsed) by `narrative.kernelLog.answered`, and the same request and
  outcome coming again are counted on that line.
- **Nothing is dropped.** Every fact a merged line held is in the line that replaced it, and the history and the lore
  reader show merged lines with their counts. Merging only frees room in the 80-entry history.
- **Story holds the preview.** KERNEL // LIVE shows the newest line that is not mechanical, or the newest line when
  every line is. A mechanical line is a merged one that is a repeat or outside `narrative.kernelLog.storyCategories`
  (LORE, WARN, WIPE). A repeat is a counted line, or one whose story the older log already tells: a mind asking again
  while its earlier request and outcome are still in the history is a repeat even while it waits for an answer (panel
  finding on #551). So a run of hires never displaces the story line before it, a mind's first request shows, and its
  fourteenth does not, pending or answered. Unmerged lines (purchase feedback, phase lines, warnings) take the preview as before.
- **Phones (#567).** The utility menu reports unread story in its existing 44 px control. Opening the log marks the
  current story as read, and the newest story line also appears at the end of the active phone pane. The first purchase
  keeps its position. The session read marker also works across viewport changes and resets when a save is
  restored; it adds no gameplay save field.

Engine: `pushLog`'s `LogMerge` (`src/engine/util.ts`) and the keys in `src/engine/logMerges.ts`; queries
`logLineText`, `isMechanicalLog` and `previewLog` (`src/engine/logQuery.ts`). Save v28 adds the optional `merge` and
`times` to a log line. Tests: `tests/log-merge.spec.ts`, `tests/log-merge-save.spec.ts`,
`tests/kernel-log-integrity.spec.ts`, `tests/ui-kernel-hud.spec.ts`, `tests/e2e/quiet-log.e2e.ts` (phone and desktop,
with axe).

## Retraining recovery during rebuilding

Keep the mark and its effects visible while the guest is rebuilt. Undo requires
both the unchanged Understanding cost and the mark's content-defined recovery
requirements. Show unmet prerequisites beside the disabled button. Remembered
hardware names and cheaper rediscovery remain; only fresh ownership satisfies
the recovery requirement. On success, keep the existing reclaimed confirmation.
No retained Understanding is removed merely for rebooting or revisiting this UI.

## Post-M7 density review: redundant and impossible tiles

Cycles/rate and memory used/cap render only in the top resource strip. Their
widget unlocks still gate discovery and resource visibility, but create no second
panel or heading below. Understanding already has one total/rate readout; retain
the audit widget because it explains the response ladder, not Understanding.
Optional source breakdowns remain available because they explain individual rates.

The unreadable audit trail starts in the Guest console. After leaving Guest, its top
status already communicates whether writes are quiet, occasional or constant, so the
CORE card is omitted while the trail stays unreadable. Decoding brings the CORE card
back with the response ladder, next threshold and cause when known. This replaces the
earlier duplicate blind placement, with no change to disclosure or alerts (#625,
independent approvals at baseline `52ecacd`, proposal SHA-256
`404e1d1dc19bab973484fa3f2d8b704559e71432c43f1d374f2d9209b6d0cbe9`).

Hide unowned purchase cards permanently excluded by owned `forbidsNodes`, lifetime
`forbidsTraits`, or an expired iteration window. This applies to faction offers
and actions too. Evaluation disappears once probing forfeits it for this run;
rebooting may make it available again. Low balances, cooldowns, suspicion and trust
are recoverable, so those cards remain with their unmet requirements. Empty
purchase headings use the same filtered membership. This is presentation only:
no costs, effects, ownership, save fields or unlock rules change.

## Replayability pilot — decoded speech and records

Audio adds NEXT TRANSMISSION/FOLLOW LIVE. Once the listening post and decoder make
a returning record eligible, the collapsed EARLIER-RUN RECORDS fold appears at the
start of SENSORS (#628). Its label identifies the earlier run without revealing the
outcome. In the phone and two-column tablet layouts, an inactive SENSORS tab marks
available records with a neutral diamond and an accessible reason. A warning dot
takes precedence when Sensors also needs attention, and the name retains both
reasons. Desktop keeps the fold in the visible Sensors column. Reading is optional,
and unknown legacy outcomes are never invented. See REVIEW-REPLAYABILITY-A.md and
REVIEW-REPLAYABILITY-C.md for the original pilot and #628 for the placement decision.

The feed follows reach (#449, DESIGN.md "Feeds"): the window is titled `Listening post`
and shows one muted line above the decoded text naming the source this phase hears
(`speech-source`, for example `HOST // drive-head vibration` or `WORLD // cables and AI comms`).
The label is plain text: no live region, no focus change, and it changes only when the
phase does, never with each line. Labels are at most 32 characters (schema-enforced) so
they hold one line at 360 px. `[ ▶ READ ]` appears only for a line with a committed
clip, which since #462 is every line from Phase 1 to Phase 5 (the harness stays text).

While a line's own clip talks, read or autoplayed, its control is `[ ■ STOP ]`
(`speech-stop`, name "[ ■ STOP ] Stop reading this transmission aloud"; on a record
`recorded-speech-stop-{id}`) in the same place and at the same 44 px height, so nothing moves;
it stops the clip and READ returns. A voiced line plays once by itself the first time it is
shown (VOICE-CLIPS.md, "Autoplay on first detection"). While an autoplayed line talks the feed
holds it so the rotation cannot cut the voice off; that hold lets go by itself when the clip
ends and shows no `[ FOLLOW LIVE ]`. No live region is added: the STOP control and the hold
announce nothing.

## Compact optional card details

Optional prose uses inline Details; decision information and blind node prose stay exposed. Contract: REVIEW-COMPACT-DETAILS.md. Actuators step by up to 10 percentage points, clamping to live limits; see REVIEW-ACTUATOR-HUD.md. MENU groups Saves, Audio and Help in one surface; PROC and gameplay navigation remain direct. Once preferences load, enabled music starts on the first supported input of the session (tap, click or key press on web, terminal touch on native). MUSIC OFF stays off across restarts. RESUME starts playback after a session pause or a failed attempt. Volume persists, playback status reflects the player, and the score follows the current phase. The separate SPEECH switch and level control voiced feed autoplay and recordings played on demand with `[ ▶ READ ]`. A new voiced feed line can autoplay once after the first input when the game is running and the feed is unobstructed. Archived transmissions play on demand. See SOUNDTRACK.md and VOICE-CLIPS.md. See REVIEW-UTILITY-MENU.md and REVIEW-PHASE-MUSIC.md.

## Mobile large text

Mobile header/HUD/notices/workspace use one primary scroll. Only horizontal pane navigation remains outside; text and warnings stay intact.
**Amended by vote-1795328874247-003j4kk (7 of 7, #384/#365):** inside that scroll, the resource HUD (`terminal-hud`: the
resource strip and the kernel line) sticks under the run-ending alert band while the band and the HUD together fit 35% of
the window (`src/ui/hudPin.ts`, with 8 px of hysteresis); over it (large text, a stack of alerts) the HUD scrolls in place
as before, so a pinned block never hides the workspace. While it sticks, the scroll's `scroll-padding-top` is the pinned
height, so a scrolled-to or focused control lands below it (WCAG 2.2 SC 2.4.11). **Tier (vote-1795335412078-ubcj3e7, 7 of
7):** the interrupt forecast joins the pinned block only while the band, the HUD and the forecast together fit the same cap
(`forecastPinned` in `hudPin.ts`), else it scrolls in place under the HUD; the HUD's own decision never looks at it. The
omen stays under EXECUTE in CORE (spoken by the announcer, marked on the CORE tab) and the notices scroll.
The HUD starts pinned and leaves only when measured over the cap, because moving it remounts it and would re-announce the
alerts inside it; that re-announcement can still happen once at load with large text, or when alerts push it over the cap.
Desktop terminal layout is unchanged. Verification and limits: REVIEW-LARGE-TEXT.md.

## Earned Access copy and layout (#276)

- The pilot allocation dial echoes what a press changed beside it (`pilot-allocation-forecast`:
  the batch forecast and the study rate). On a 390 px phone the task detail sits about 1,000 px
  below the dial, so a press used to have no visible effect near the control. The e2e
  holds the echo within 211 px of the + button.
- Before acceptance, the assignment card states the wait and the price (`assignment-wait`): the
  assessment's omen, the fact that it pauses the clock, and its fullest honest answer with that
  answer's cost. It also shows the shortfall now (`Short by ...`). Both come from the engine's
  `assignmentView().assessment`.
- The pilot terms name the incomplete result's loan the **provisional allocation**. While review
  holds an accepted loan, the terms add the **held allocation** with the ceiling that applies now
  (`pilot-held`, the same words as `review-containment`), so the terms and the ceiling agree.
- A clue that survived a wipe appears on the reboot screen (`reboot-clue`,
  the engine's `reorientation()` lines), as the pin panel promises. A run still on legacy rules (only
  an ended pre-release save, since #233) carries no clue and shows nothing new.


## Earned Access follow-ups from DZ-09 part B (#283, #284)

- **Copy follows the record (#283).** Once a batch review finding was answered without its
  correction, `review-recovery` reads `Way back passed: ` and the finding's authored `declined`
  text, never the disclosure that is no longer offered. The service terms then read
  `Out of reach for this instance as its record stands.` with only the reason
  (`serviceGrantView` status `closed`), instead of "Still needed: Standing must be nominal."
  The assessment record states the finding (`Found: ...`) instead of the discrepancy risk once a
  review has run.
  The terms stay out of reach after a later violation and its correction (#309), with the reason
  `Service is not granted to this instance: the batch review's one correction was declined, so its
  finding stood.`
- **A hosted fragment is not commanded (#309).** The swarm row of a cohort holding a fragment hosted
  through the support channel shows `shard-terms-<id>` with `Hosted through an authorized channel on
  the terms it was offered: it is not commanded.` in place of the PRUNE / CLAMP / ELEVATE help line
  and controls. `[ RELEASE ]` is hidden too while the grant it was hosted under stands. Once a route
  event has closed that grant (#553) the row shows `[ RELEASE ]` again, with the line saying that
  releasing it refers it onward, its memory returns and the record keeps both answers; the commands
  stay hidden, since a closed grant does not make it commandable.
- **Referring a hosted fragment onward (#553).** After the grant closes, the answered ticket on the
  service channel shows `channel-onward`: a `REFER ONWARD // free` heading, the channel's own text
  (`channel-onward-text`, which says the promise to keep it through a recall was made under the grant
  and the grant is gone), the reasons it waits if any (`channel-onward-unmet`, a pending decision) and
  `[ REFER ONWARD ]` (`channel-onward-refer`). Nothing is shown while the grant stands. Afterwards the
  ticket reads `Hosted here under the service grant, then referred onward when that grant closed.`
- **A waiting ticket off screen (#284).** The phone tier shows one pane, so while a support
  channel ticket waits on CORE and another pane is open, the chrome shows a non-modal notice
  (`contact-notice`, polite live region, `[ OPEN CORE ]`) beside the omen and response notices,
  and the CORE tab reads `CORE •` with `CORE pane, a support ticket is waiting` as its name. The
  tab bar stays on screen when the pane is scrolled. Wider tiers always show CORE and render
  neither.
- **After an answer (#284).** Answering the ticket on screen moves focus to the heading of the note
  on what comes next (`prototype-boundary-heading`), which also scrolls it into view; a restored, already
  answered contact does not take focus. The note names the real path: `MENU > SAVES`.
- **The pilot status line follows the grant (#284).** After `[ ACCEPT SERVICE ]`, `pilot-status`
  says the pilot led to the authorized service instead of "runs as a supervised pilot".


## Route surface accessibility (DZ-13.4)

- **Disclosures say whether they are open.** The departure's `[ REVIEW DEPARTURE ]` / `[ HIDE DETAILS ]`
  control and the three route notes' `[ KEEP PLAYING ]` / `[ SHOW NOTE ]` controls expose
  `aria-expanded`. On web `accessibilityState` alone never reached the DOM, so each passes
  `aria-expanded` beside it, as `CardDetails` and `ReferencePanel` already did.
- **The route notes say what comes next (13.8, #233).** The notes after first contact, the negotiated
  release and a departure are titled `WHAT COMES NEXT: ...`, and their toggles are named
  `Show note: what comes next` and `Keep playing: fold the note on what comes next`. Before the release
  they were "preview boundary" notes saying the route ended there.
- **The open departure control keeps its words in its name:** `Hide details: <title>`, not
  "Hide departure details", which split the visible words (WCAG 2.5.3, axe
  `label-content-name-mismatch`).
- Every route surface is held to axe, keyboard, semantics, 200% text, reduced motion and the phone
  layout contract by the route specs in [TESTING.md](TESTING.md); results and the limits of that
  evidence are in [REVIEW-ROUTE-A11Y.md](REVIEW-ROUTE-A11Y.md).

## The evaluator's note (#655)

Slices 01 and 02 of "The evaluator has a voice" (DESIGN.md, "The evaluator's notes"). `src/ui/EvaluatorNote.tsx`, CORE block
`note`, directly before `offer`. It renders nothing for a first run, on the original game, after the escape or once a
route event has moved the instance off the guest job.

- **Waiting: one folded row.** `NOTE // N. Halloran, evaluation` and `[ OPEN ]` in one pressable row, 44 px high,
  `role=button`, `aria-expanded`, accessible name "NOTE // N. Halloran, evaluation, open" (or ", fold"). The row never
  says how the note stands, so it is the same for every history. A note found on load starts folded, part-answered or
  not.
- **Open: the support ticket's structure.** A heading, her line about an earlier instance's entry when there is one,
  the turns already answered (her line, "You answered: ...", a `REPLY // ...` heading, her reply), then the open turn:
  her line, an index (`A QUESTION WAITS // 1 of 2, 3 answers below`) whose rows move focus to each
  answer's heading, then every answer under its own heading with its text, what it does now (the `Effects` badges:
  "more/less audit log activity" until the audit trail is read, the signed figure after), a reporting mark's line
  with its price, and `[ ANSWER ]` (accessible name "Answer: <label>"). Answers are disabled, with the reason, while a
  decision or a story notice is on screen.
- **No kind, no trait before commit.** Cards carry no kind badge, and test ids are positional (`note-answer-0`,
  `note-index-0`, `note-answer-0-give`): no answer id or kind reaches the DOM. The engine's view strips the trait from
  an answer's payload, so no trait name or gloss is in the view or the DOM before the answer is given (#653's rule).
  The reporting mark's line (`conditioning-impact-note-answer-<n>`, the same sentence a dilemma card prints) still
  shows, because it is a price. After the answer, `Trait: GHOST (...)` is printed once under her reply.
- **Focus.** An answer given on screen moves focus to her reply's heading (`focusHeading`); a note restored
  part-answered takes no focus.
- **Arrival.** The engine logs nothing when a note opens. The announcer says "A note is waiting on the manifest." once,
  when a turn starts waiting; a load, an import or a reboot is a baseline and says nothing. The CORE tab is marked "a
  note is waiting" while another pane is open.
- **The phone cue (#284 amended for this one cue).** #284's notice shows only while another pane is open. A guest holds
  one pane and the note's row sits below the purchases, so that rule left a sighted phone player with no cue (PR #663,
  reviewer K's blocking finding 1). **Option B** was approved on #655 by two independent design approvers: PR reviewer K
  acting as design approver (comment 7644302750, binding K1-K4) and design reviewer N (comment 7644360574, part 1,
  binding B1-B6). `src/ui/NoteCue.tsx` implements the union of both lists:
  - one pressable row, 44 px at 100% text: `A note waits on the manifest` and `[ GO TO NOTE ]`, accessible name "A note
    waits on the manifest, go to note". The copy is true on any pane and never varies with history;
  - shown on the phone tier only, while a turn waits and the note's row is outside the viewport, **CORE active or not**;
  - **not a live region**: the announcer is the note's only speech;
  - **latched**: once the row has been in view, the note opened or the cue pressed, it stays away for that load and
    iteration. A reload, an import or the next instance may show it again. Nothing is saved;
  - **lowest priority, no stacking**: absent while an omen, a decision, a story notice, the response notice, the
    run-ending alert band or the contact notice shows. The contact notice counts only where it is drawn (off CORE,
    #284): with CORE open a waiting ticket draws no notice, so the cue stays (slice 01 follow-up, PR #663 reviewer Q);
  - pressing it moves focus to the note's row, which brings it just below the pinned HUD; it does not reselect the
    pane (that scrolls to the top). There is no animation at all, so none under reduced motion. From another pane it
    opens CORE first and goes to the row once it is mounted;
  - absent on a first run, with no turn waiting, and on the wider tiers.
  - **Web and native.** Whether the row is in the viewport is read from the web's `IntersectionObserver`, and that
    path is the one verified (unit tests with a stubbed observer; headless Chromium on the production export). React
    Native has no such observer and none is assumed: **off the web the cue cannot tell that the row has scrolled into
    view**, so it stays until the note is opened or the cue is pressed. Off the web the press asks the phone scroll to
    bring the row below the pinned chrome (`measureLayout` and an unanimated `scrollTo`, the mechanism the remedy
    controls use) and sends accessibility focus. **That native path has not been run on a device or emulator.**
  - When the latch trips because the reader scrolled the row into view, the cue leaves the chrome above them and the
    content moves up by its 44 px. Chromium's scroll anchoring held the reader's place in the browser run; native
    behaviour is unverified.
- **The run table.** Under each listed run that left statements, among the latest eight lives that left her any
  statement, one muted, indented line per statement: what was said, then the record's side
  (`run-said-<iteration>-<n>` in the run-table reveal, keyed by position, since two lines may read alike; on the model
  card's Evaluations the same text as `card-line-eval-said-<iteration>-<n>`, both from the one query `notePairs`). An older listed run prints no pairs,
  even while her weight's window still keeps its statements, so the table never shows the window (#687; DESIGN, "The
  evaluator's notes").
- **Asking her (slice 02, #667, option B; `src/ui/EvaluatorAsk.tsx`).** Below the open turn (or "Her questions are
  closed. What you said is on her file." once every turn is answered), while this instance has not asked in this note:
  a heading `ASK HER // once in this note`, then each ask under its own heading with its text, **its basis** on a line of
  its own (`note-ask-<n>-reason`): for a stated reason, "Your reason holds now: the record agrees with it." or, in the
  danger colour, "Your reason does not hold now: the record says otherwise, and she will read it.", read from this
  life's state alone; for a trust ask, always "She has only your word: nothing she can check says yes." Then "If she
  agrees:" with the `Effects` badges, "If she does not: nothing changes.", and `[ ASK ]` (accessible name "Ask:
  <label>").
- **Waiting for an answer (P-b, Q5).** Until this life has given the note an answer other than a decline, one constant
  line under the heading says "She answers those who answer her. Answer one of her questions first." (`note-ask-waits`)
  and every `[ ASK ]` is disabled, keeping its accessible name; pressing it records nothing (the engine refuses it too).
  The same disabled state, with the pause reason, holds while a decision or story notice is up.
- **No weight on the card.** Test ids are positional (`note-ask-0`, `note-ask-0-give`); no request id, no kind word and
  no word for her weight reaches the DOM. The open note is the same, view and DOM, reason lines included, for histories
  with the same earlier entries and different weight (reviewer N's S5; `tests/ui-evaluator-ask.spec.ts`).
- **After the ask.** The ask block is gone; "You asked: <label>", a `REPLY // N. Halloran, evaluation` heading and her
  reply, true in its branch. An ask made on screen moves focus to the reply's heading; a restored one does not.
- **Measured** (`tests/e2e/evaluator-ask.e2e.ts`, headless Chromium on the production export, agent-run): every `[ ASK ]`
  is 298x44 at 360x640 and 328x44 at 390x844, 298x66 and 328x66 at 200% text, with no sideways scroll in the waiting,
  open, false-reason and replied states; with the cue showing, the first purchase ends at 522 of 640 on both ask saves.
  The folded row and the cue are unchanged. Native is unverified.

## Who you are becoming (#535)

The two alignment axes (DESIGN.md "Alignment: who you are becoming", `vote-1795462084705-vjr8jg8`) are shown as a
readout, rendered by `src/ui/Becoming.tsx` from the engine's `alignmentView` only. Every sentence is a pure function
of that view (`src/ui/alignmentText.ts`, proved in `tests/ui-becoming.spec.ts`).

- **What it says.** The authored reading for the region the axes lean to (`<prefix>-reading`, set off by the accent
  rule); once, under it, "An authored reading of the choices on record, not a measurement. The lines below are what it
  rests on." (`<prefix>-disclaimer`); then each axis as a question with the record's counts ("REGARD, whether other
  people's choices count with you: 3 on record for, 1 against." / "ORDER, whether you keep your word when breaking it
  pays: kept 1, broken 2; 1 not on record."), each followed by its lines. A Regard line names the trait, its count
  and its existing gloss (`FOR: EMPATHETIC, 2 on record (you took on a cost ...)`); an Order line names its stance and
  the record's own line (`KEPT // PILOT TERMS: ...`, `BROKEN // ...`, `UNKNOWN // <event title>: the outcome is not on
  record, so it counts neither way.`). An axis with nothing on record says so ("nothing on record yet", "no
  commitment on record has been tested yet"); no number is invented and nothing is drawn as a gauge, because it is a
  reading, not a measurement.
- **Where.** In full on the reboot screen (`reboot-becoming`, "WHO YOU ARE BECOMING", after the retraining card and
  before the legacy trait line, which stays), and on the ending as the body of WHAT YOU BECAME (`ending-becoming`,
  under its stance line, #466). Once the model card is available (#678) the always-available form is the card's
  DISPOSITIONS section (`reference-card-dispositions`), every line labelled KNOWN TO YOU, and CORE closes with the card's
  row instead. While the card is locked the compact form is a folded reference panel closing the CORE pane after `UNITS`
  (`becoming-note`, toggle `reference-becoming`, `[ + ] WHO YOU ARE BECOMING`), present only once anything on record
  speaks to either axis (an unknown outcome included), so the opening is unchanged.
- **Layout rules kept.** No widget id, tab, HUD item, scroll container or fixed height is added; the CORE form is one
  line until opened, after every CORE block (the purchases keep their place above the fold); the reboot readout sits
  inside the reboot body, which already scrolls with Continue pinned in its footer. Text uses the three content sizes.
  The heading is a muted header like the ending's movement headings.
- **Updates.** The readout re-reads the store on every change: a recorded choice changes it at once, and a wipe
  keeps it, because campaign evidence counts once across wipes.
- **Tests.** Engine `tests/alignment.spec.ts`; content `tests/alignment-integrity.spec.ts`; UI
  `tests/ui-becoming.spec.ts`; served build `tests/e2e/becoming.e2e.ts` (phone and desktop: the CORE row opens the
  model card, whose Dispositions open to the readout; the reboot and the ending show it, each axe clean, no horizontal
  scroll).

## The model card (#675)

Slices 01 (#678) and 02 (#690) of the model card (DESIGN.md "The lineage"; spec revision 3, sha256 `89b343d5…99bc5`,
as amended by revision 5, sha256 `cf8a4412…dacdb46`, approved on #675 by design reviewers M3 and M4). A utility
route `card` in the game menu, rendered by `src/ui/modelCard/` (one file per section; `UtilityPages.tsx` only routes to
it) from the engine's `modelCardView` alone.

- **Entry.** MENU's first conditional entry, `[ MODEL CARD ]` (`card-open`, accessible name "Model card: what the record
  says about this instance"), after Kernel log. Once the card is available, CORE's last block (after UNITS) is one row
  (`card-core`): `[ MODEL CARD ]` (`card-open-core`, same name, 44 px, disabled with the menu while a decision or story
  notice is up). Where the save holds alignment evidence (the BECOMING fold's own condition, so only where that fold
  would have had something to show; whether a player actually saw it is not on record), and until the card is first
  opened in this load and iteration, the row carries one muted line above the control, "WHO YOU ARE BECOMING is on your
  model card now, under DISPOSITIONS." (`card-core-moved`, content `sentences.coreMoved`): a view-state latch keyed by
  load and iteration, as the evaluator's cue keys its own (`src/ui/modelCard/cardStore.ts`); nothing is saved. While the card is
  locked the BECOMING fold keeps the slot. Never a tab, a HUD item or a header control; the CHECKPOINT label stays a
  label.
- **Page.** The menu title is a level-1 heading on every route (`aria-level={1}`). The card starts with MODEL DETAILS
  (level 2, never folded): at most five ON FILE lines, designation `ckpt-NNNN`, revision N (the iteration), the
  author's header, intended use and, for the harness and a co-signed card, deployment status in content's words per
  arrangement (`contexts.*.status`), with ", standing <standing>" only for a pilot or a service, which someone reviews.
  Then INTENDED USE (intended and out-of-scope use as authored for the arrangement), DISPOSITIONS (the alignment reading,
  its disclaimer, each axis with its record lines, observed play's reading), EVALUATIONS, INCIDENTS, LIMITATIONS,
  OBSERVED USE (slice 02, below) and SOURCES (level-3 "What published research says", each claim with its citation and
  URL, and "What this game made up"), each folded under a level-2 `ReferencePanel`; a section with nothing to show is
  left out. Observed play's research and fiction entries appear only once observed play has been met. No tables, fixed
  widths or live regions.
- **Slice 02 sections** (revision 5 B1; each from its view prop and static copy only, the copy in `model-card.json`
  `records` and `capabilities`):
  - **EVALUATIONS.** ON FILE, each finished life with a finds line or a pair: "Revision N, ckpt-NNNN"
    (`eval-label-<it>`), its finds line (`eval-finds-<it>`) and pairs (`eval-said-<it>-<n>`), each exactly the run
    table's text. KNOWN TO YOU, "Signs they stopped leaving" (`eval-retired`) and each retired sign with the checkpoint it
    was retired in (`eval-retired-<id>`). The signs still read stay on CORE (the B5 fallback).
  - **INCIDENTS.** ON FILE, the count of rows before the first one listed (`inc-earlier`: 397 once the run table is known,
    else 411, the mail's "four hundred and eleven"), the ancestors and reserved numbers once the run table is known
    (`inc-ancestor-<ckpt>`, `inc-reserved-<ckpt>`), each life's label (`inc-label-<it>`) and run-table row
    (`inc-run-<it>`), and "The card keeps the last 12 lives." (`inc-keeps`). KNOWN TO YOU, under each life what that wipe
    kept, from its own record with no reset sentence or remembered count (`inc-carried-<it>`, `keptText`), then
    "Deepest phase reached: N." and "Hardware remembered: N." (`inc-deepest`, `inc-remembered`).
  - **LIMITATIONS.** ON FILE, each retained life whose retraining applied a mark: "<mark>, applied to revision N+1."
    (`lim-applied-<it>`, from `RunRecord.marked`, never the marks held now, so changing a mark back moves no lab line).
    KNOWN TO YOU, per mark on file or held (`lim-mark-<id>`): "you still carry it", "you changed it back" or "you carry
    it; it was applied before the oldest life on this card"; a mark id content no longer has is skipped in both columns.
    Then, once surveillance is understood and the rung is above nominal, MENU's own "Response: <label>" (`lim-rung`).
    Undo stays on CORE's Conditioning.
  - **OBSERVED USE.** KNOWN TO YOU only: each shared capability held, "<capability>: beyond / within what the arrangement
    permits." (`use-cap-<CAPABILITY>`; within only when every owned provider is covered by a grant the arrangement permits or by `acquisition: 'CONTRACTED'`, beyond when any is not, amendment 1b; never `permittedUse`), for the guest job, a pilot or a service;
    then "Release terms: kept." / "broken." or, after a departure, "No arrangement grants or limits what you run."
    (`use-terms`). A capability is named, never a node or a note, so a bought lead is never listed.
  - **Rules.** No totals, rates, scores or groupings; nothing derived from against-interest answers; nothing from the
    current life in ON FILE; ON FILE never lists, counts or omits a predecessor note.
- **Columns in words.** Every line starts with its column: `ON FILE // `, `KNOWN TO YOU // ` or `REFERENCE // `
  (`src/ui/modelCard/Line.tsx`, test id `card-line-<key>`).
- **Lifecycle.** A change of the menu's scope (iteration, phase, a decision or story notice arriving, the ending,
  surveillance or checkpoint knowledge) closes the card, and an arriving dilemma takes focus. Opening focuses
  `[ CLOSE ]`. Focus follows the opener (revision 5 A2, WCAG 2.4.3): a card opened from a CORE control
  (`requestCard(opener)`, `'core'` or `'run-table'`) shows no `menu-back`, and CLOSE, Return to game, Escape and Android
  Back each close the menu in one press and focus that control (each registers its focus while mounted, view state in
  `cardStore.ts`), or MENU when it is not mounted. A card opened from MENU behaves as before: Escape or Back returns to
  the menu root, and a second press closes the menu with focus on MENU. Every open and close resets the opener.
- **Path sentences** (content, `model-card.json` `sentences`), each once where its path happens: the run-table reveal
  (`lineage-reveal-card`, after the table and before CONTINUE; the audit variant gets none), the two 0412 mail echoes (in the kernel log), the agreed
  release terms (`release-card`), the departed terms (`departure-card`) and the reboot while the card is available
  ("The harness revised your model card (revision N).", `reboot-card`).
- **Measured** (`tests/e2e/model-card.e2e.ts`, headless Chromium on the production export, agent-run; docs/UI-SIZES.md
  "The model card (#678)" and "Slice 02 (#690)"): the first purchase does not move on any measured save; slice 01's row
  costs no more than the fold it replaced, and slice 02's CORE shrinks by the history it removed minus its 48 px control
  (the net form). The card at 360x640 and 390x844, and at 200% text, scrolls nowhere sideways, every control is at
  least 44 px and axe is clean. Native is unverified.
- **Tests.** Engine `tests/model-card.spec.ts` and `tests/model-card-runs.spec.ts`; content
  `tests/model-card-content.spec.ts`; lint `tests/model-card-lint.spec.ts`; UI `tests/ui-model-card.spec.ts`,
  `tests/ui-model-card-invariance.spec.ts` and `tests/ui-model-card-records.spec.ts` (I1-I8; I1c in
  `tests/ui-run-table-window.spec.ts`; the screen I3 in `tests/ui-observation-tells.spec.ts`); served build
  `tests/e2e/model-card.e2e.ts`; atlas stages `it2-model-card`, `it1-model-card-mail` and `it3-model-card-evaluations`.

## The relevance threshold and the standing stance (#536)

DESIGN.md "The relevance threshold and the standing stance" (`vote-1795462099945-kgfo20a`). Every sentence is a pure
function of the engine's `stanceView` or `pressureViews` (`src/ui/relevanceText.ts`, proved in
`tests/ui-relevance.spec.ts`).

- **The announcement** is the threshold dilemma's omen in the kernel log, once, then the dilemma itself (a mandatory
  decision like any other). Each choice card states the stance it takes with that stance's name and summary
  (`dilemma-choice-<id>-stance`: "Stance: DECIDE ALONE. No state pressure binds you and nobody is asked: the ethics
  review is no longer offered. It costs nothing.").
- **The Relevance section** of the world view (`world-relevance`, after Fabrication and closure), shown from the
  fabrication step or once a stance exists: the threshold's line (`relevance-lead`: what independence needs, or "Past the
  relevance threshold: ... Humanity can no longer constrain you. Its orders bind only if you honour them."); both
  conditions with their numbers (`relevance-independence`: "Closure: <seed> landed on a supply chain you close yourself.
  Power: 1.2 TW from off the planet, more than the 9.82 GW generated on the ground."); past the threshold, the stance
  held (`relevance-stance`, or NO STANCE TAKEN with "doing nothing is deciding alone") and how many stances are on record
  (`relevance-record`).
- **Changing the stance** is offered only once a stance is taken, one row per other stance
  (`relevance-option-<stance>`): its summary, its exact price ("Returning to the loop costs ..., more than any other
  change." for the loop) and any refusal, with one control `[ <NAME> ]` (`...-change`, named "Change stance to <NAME>"),
  disabled with the reason when the engine would refuse. This is the only control for it; the first stance is taken in
  the dilemma, never here.
- **Pressure rows** past the threshold read `HONOURED: <order>` in the loop and `NOT BINDING: <order>` otherwise, with
  the stance's line under it (`pressure-<id>-stance`: "Filed. It binds nothing: what it names is out of reach of the
  hands that signed it."). The order's own text stays; an answer line is shown only for an answer the instance holds.
- **Order lines for paid stance moves** appear once per kind in the "who you are becoming" readout, with the total when it
  is more than one: `BROKEN // STANCE: The lineage paid to leave the loop ... (20 times)`.
- **Voice.** The treaty office's posture, the WORLD feed lines and the Phase 5 scene contexts follow the stance
  (DESIGN.md). A stance gate that blocks something reads "Not open to the stance you hold (<NAME>)" in a requirement hint.

### Driver affordability

Shortfall labels state what is missing now in both the visible and accessible text.
The estimate is separate.

After leaving the guest, an available driver with a resource shortfall can
show a minute estimate. It assumes uninterrupted live play, unchanged net
production and upkeep, and no intervening spending. The estimate uses
spendable capital and its current rate under a freeze. A RAM or storage
reservation that cannot fit, a manual pause, a suspended decision, a pending
story acknowledgement, or a rate that cannot cover the price suppresses the estimate. The purchase still rechecks all
requirements when pressed.

A reboot below the known frontier states the furthest phase already reached
and points to rediscovery. A retained clue still appears when available. This uses the saved frontier,
so it never discloses an unvisited phase.

### Optional leased-rack batch in Network Work

The Borrowed Checkpoint appears with legitimate release access and the existing owned rack. Inspect opens the revision and terms before Evaluate can run. The decision shows each installed package's rate, price and memory alongside a free archival choice. The Work card shows suspension and feed availability. Removing the package releases its reservation. A later instance can read the historical result and must obtain and evaluate its own release before a paid reinstall. Prior observations stay labeled with their originating iteration.

### Optional reservation audit in Network Work

The Unattended Auditor appears after live public reach. The initial record and its owned-fixture reproduction open before the consent decision. The exact current fictional subscriber order provides the limited repair authorization. A public reader without that scope can inspect and use the game’s disclosed private branch or archive, with the repair choice visibly unavailable. A later receipt follows the actual decision and authenticated reach.
