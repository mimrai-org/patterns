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

## Method (A/B)

1. Take a fixture repo. Make two copies:
   - **with**: `patterns add <the pattern>` so `.patterns/`, the agent block, and the consume
     skill are installed.
   - **without**: no pattern (optionally a plain hand-written `AGENTS.md` as the control).
2. Run the *same agent* (Claude Code / Cursor / Copilot) on each task in `tasks.json`, once per
   copy. This is the only non-deterministic step — record which agent + model.
3. Score both copies:
   ```sh
   bun bench/score.ts ./solution-with
   bun bench/score.ts ./solution-without
   ```
4. Compare. Repeat over several fixtures/tasks and average to reduce run-to-run noise.

## Exit rule

If the **with**-pattern condition does not measurably reduce `boundaryViolations` and/or raise
`placedCorrectly` versus **without**, the problem is the *consumption mechanism* (the block +
skill + progressive disclosure), not the registry — fix that before investing further in
discovery/supply. A pattern that doesn't move these numbers is indistinguishable from a rules
file, which is the whole thesis under test.

## Status

Scaffold. `score.ts` and `tasks.json` are runnable today; the fixture repos and the agent-run
step are the work to populate. Keep `tasks.json` small and representative (add-endpoint,
add-entity, add-service, add-repository already model the four common placement decisions).
