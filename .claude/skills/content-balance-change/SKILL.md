---
name: content-balance-change
description: Use when a daemon-zero change edits game content or numbers in src/content/data/ (or shards.json, balance.json), adds a content rule, or moves sim pacing or pinned sim results. Covers validate and sim, the BALANCE.md tables, labelled re-pin commits, new integrity checks, and the never-tune-the-bot rule. Use with implement-change.
---

# Change content or balance

Rules: AGENTS.md laws 2, 5 and 7, "Definition of done" (content numbers), and the last
line of "Things that will waste your time" (the bot). Workflow: BALANCE.md "Workflow".
Sim pins and re-pins: TESTING.md "Balance simulation" and the re-pin sections under
"Test runtime budget"; `tests/sim-repin-guard.ts` header.

## 1. Before editing

- Is a reviewed design rule changing (a gate, a pacing target, a story promise, a rule in
  DESIGN.md)? Then `design-change` first: two approvals of the same revision.
- `src/content/data/` and `docs/BALANCE.md` belong to the content-and-balance owner
  (AGENTS.md, "Multi-agent split"). Engine logic is out of scope here. Another open PR
  touching the same JSON file or BALANCE table is sequenced, not run beside yours.
- Declare up front, in the issue's scope comment, any sim pin you expect to move and why.

## 2. Edit content

- Numbers live in JSON, in physical units (BALANCE.md "Physical units (#461)"). Nothing in
  `src/engine/` holds a balance number or a content id.
- Behaviour is declared with `systemFlags`, `actuatorBinding`, `requirements` and `effects`.
- Every dilemma keeps at least one zero-cost choice.
- Shipped exchange ids are never reused (`save-schema-change`, step 0).
- **A new content rule** is a new check in `src/content/integrity*.ts` **and** a test in
  `tests/content.spec.ts` (or the matching `integrity*` spec) that corrupts the real
  content and proves the rule fires. Show it failing with the check removed.

## 3. Run the gates

```bash
make validate            # Zod schemas + integrity
make sim                 # STEALTH and GREEDY, legacy and campaign rules; pacing gates
make test                # pinned sim specs, content specs
```

Report-only tools when the change calls for them (never gates):
`make sim-report`, `make sim-reading` (text or pacing moved), `make sim-insurance`,
`make sim-notes-decoder`, `make sim-notes-phase4`, `make sim-parity` (any deal salt or
parity question). Each one's BALANCE.md table names the target that fills it.

If a gate fails, **change the content**. Never edit the bot (`src/engine/sim/bot.ts`), a
policy or `src/engine/sim/gates.ts` to make a balance change pass. A gate believed wrong
is argued in the PR and changed only in a separate, clearly labelled commit (AGENTS.md,
"Definition of done"); a gate that is a reviewed design rule also needs `design-change`.

## 4. Update BALANCE.md

- Any number changed in `src/content/data/` means the affected table in BALANCE.md is
  updated in the same PR, from the run you just made (commit SHA stated).
- Older measured tables stay as dated history; add a dated note rather than rewrite them.

## 5. Moved pins: labelled re-pin commits

Pinned sim results (hashes, seconds, counts in `tests/sim*.spec.ts` and the notes/lineage
sim specs) move only in a commit of their own:

- `test(sim): pacing re-pin (#<issue>)` for a pacing move, naming the pacing change. For
  every moved run, the PR shows (i) the head's run with the salt forced to the parent's
  salt against the parent's run, and (ii) whether the natural salt's parity changed; then
  `pnpm sim:parity` re-run and BALANCE updated (`tests/sim-repin-guard.ts` header).
- A log-only move may differ from the committed guard bases only at `REPIN_ALLOWED_PATHS`.
- Any other moved salt or path is a finding, not a re-pin.
- The commit message and PR say which pins moved, from what to what, and why. Never fold a
  re-pin into the content commit, and never re-pin to hide an unexplained change.
- A test that needs both deal parities uses forced salts in a report-only row or a
  labelled probe, never a preset in a pinned spec (TESTING.md, the "Both starts" paragraph, #729).

## 6. Cost of new sim-heavy tests

New specs that play full campaigns follow "Test runtime budget (#505)": reuse memoised
runs, run outside coverage in a worker only with coverage evidence, join the shard list
(`tests/shard-balance.mts`) and `PARALLEL_WORKER_SPECS` when they play two at once.

## 7. PR

Template checklist: "Content numbers changed? `make sim` passes and `docs/BALANCE.md` is
updated". Paste the `make sim` summary lines. Ask for an economy or story lens on one
reviewer.
