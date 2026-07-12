# patterns benchmark — does an installed pattern help an agent?

The product's central claim is that an agent with a pattern installed **places code where the
architecture says and stops crossing forbidden import boundaries**, better than the same agent
with no pattern (or a hand-written rules file). That claim has never been measured. This harness
measures it — and its result is the exit rule for whether the *consumption* mechanism works
(the mirror of ADR-0005's exit rule for PageRank).

## The metric (both deterministic, LLM-free)

For a solution repo, `bench/score.ts` reports:

- **boundaryViolations** — forbidden imports introduced, via the installed patterns' declared
  `boundaries` (identical to `patterns check`). Lower is better; the pattern should drive this to 0.
- **placedCorrectly / totalTasks** — how many tasks landed their file where the pattern says
  (the placement oracle in `tasks.json`'s `expectFile`).

## Reproducible method

1. Prepare three equivalent workspaces with recorded agent/model metadata:
   ```sh
   bun run bench:prepare --agent codex --model <model-id> --run-id run-001
   ```
   The conditions are `control`, `rules-only`, and `pattern-installed`.
2. Run the *same agent* (Claude Code / Cursor / Copilot) on each task in `tasks.json`, once per
   copy. This is the only non-deterministic step — record which agent + model.
3. Score both copies:
   ```sh
   bun run bench:score bench/runs/run-001/control > control.json
   bun run bench:score bench/runs/run-001/rules-only > rules.json
   bun run bench:score bench/runs/run-001/pattern-installed > pattern.json
   ```
4. Compare the deltas:
   ```sh
   bun run bench:compare control.json rules.json pattern.json
   ```
5. Repeat with the same model and tasks. Commit only reviewed result JSON; never present the included fixture as measured product evidence.

## Exit rule

If the **with**-pattern condition does not measurably reduce `boundaryViolations` and/or raise
`placedCorrectly` versus **without**, the problem is the *consumption mechanism* (the block +
skill + progressive disclosure), not the registry — fix that before investing further in
discovery/supply. A pattern that doesn't move these numbers is indistinguishable from a rules
file, which is the whole thesis under test.

## Automation boundary

Preparation, scoring, and comparison are deterministic and run without model credentials. The actual agent executions remain manual so CI does not spend model budget or hide run-to-run variance. `bench-run.json` records the condition, agent, model, commit, run ID, and timestamp alongside each workspace.
