# `patterns check`: consumer-side, deterministic boundary enforcement

A pattern's most valuable machine-checkable asset is its declared `boundaries` (glob `from → to` forbid rules, [ADR-0007](0007-declared-boundaries-enforce-not-infer.md)). But until now nothing enforced them in the repo that *installed* the pattern: `detect` only auto-reads a `patterns.yaml` at the source repo root, never the `.patterns/<name>/patterns.yaml` files that `add` writes into a consumer. So the boundaries were prose the agent was asked to honor, with no deterministic check — the "enforce the architecture you grilled" promise stopped at the pattern's own repo.

`patterns check [path]` closes that loop. It unions the `boundaries` of every installed pattern (`listInstalled` → `manifest.boundaries`), builds the repo's real import graph (the same scanner primitives `detect` uses), runs `findBoundaryViolations`, prints each violation, and **exits non-zero** if any — so it gates a pre-commit hook or CI. It is deterministic and LLM-free ([ADR-0003](0003-cli-is-llm-free-agent-is-the-intelligence.md)); the consume skill and the router block both point at it as the post-change verification step.

We chose a dedicated verb over the alternatives: (a) teaching `detect --boundaries` to accept multiple files or auto-read `.patterns/` — rejected because `detect` emits a findings-JSON reflexion diff for the *authoring* grill, a different audience and output than a pass/fail gate; and (b) a Claude Code hook shipped in the bundle — rejected as harness-specific when the value (does this repo respect its patterns?) should be a plain CLI exit code any CI can call. `check` reuses `findBoundaryViolations` verbatim, so the enforcement semantics are identical to `detect`'s; only the framing (gate vs. diff) differs.

This is worth recording because it is the piece that makes the boundaries a *contract* rather than a suggestion, and because a contributor might see `check` and `detect --boundaries` as redundant. They are not: `detect` informs the author, `check` gates the consumer. Judgment that needs intent ("is this coupling actually a problem?") stays the agent's; `check` only enforces the boundaries a human already declared.

## Status

accepted
