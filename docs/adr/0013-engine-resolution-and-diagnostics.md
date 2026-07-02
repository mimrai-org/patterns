# The scan/detect engine resolves modern module styles and reports resolution health

`scan`/`detect` are only as good as the import graph they build, and that graph fails **silently**:
if imports don't resolve to nodes, the graph is empty, `detect` finds no cycles/violations, PageRank
degenerates — yet the JSON emitted looks like a clean, dependency-free repo. Because those findings
seed the `extract` grill (ADR-0004/0006), a blind graph doesn't just under-report; it feeds the agent
false confidence. Two classes of change address this.

**Resolve the module styles real repos use.** The resolver now handles NodeNext/Node16 ESM
(`import "./x.js"` resolving to `x.ts`/`.tsx`/`.mts`/`.cts`), CommonJS `require()` and dynamic
`import()`, tsconfig `extends` chains (so a monorepo whose root only extends a `tsconfig.base.json`
still resolves its path aliases), and workspace packages gated by the actual `workspaces` /
`pnpm-workspace.yaml` globs (so a stray `package.json` in fixtures can't hijack a bare import). It also
skips oversized/minified files instead of parsing multi-MB generated blobs, and follows symlinks in the
walk. These are correctness fixes, not new capability — but they were the difference between a working
graph and an empty one on the most common TypeScript setups (NodeNext ESM, CJS backends, monorepos).

**Make the failure visible.** `ScanFindings`/`DetectFindings` now carry `importStats`
`{ total, resolved, skippedFiles }`. A resolved/total ratio near 0 in a repo that clearly has relative
imports is the unmistakable signal that the resolver failed for this repo's setup — surfaced so a human
or the agent notices, instead of the old mode where the graph silently emptied and everything downstream
read as "no findings".

We chose a reported health metric over the alternatives — throwing on a low ratio (too blunt: some repos
genuinely are mostly bare-import leaves) or silently best-efforting (the status quo that hid the bug).
Reporting keeps the CLI deterministic and non-judgmental (ADR-0003) while giving the reader the one number
that distinguishes "clean repo" from "blind analyzer".

This is worth recording because a future contributor will see `importStats` as noise and be tempted to
drop it, or will "simplify" the resolver back to suffix-only matching. Both reintroduce a silent-failure
class that is very hard to notice from the outside — the metric exists precisely so that regression is
caught. `web-tree-sitter`'s `captures()` does not evaluate `#eq?` predicates, so `require()` detection
pairs callee and argument via `matches()` in `extractTags`; keep that if the query grows.

## Status

accepted
