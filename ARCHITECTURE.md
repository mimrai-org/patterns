# patterns — CLI architecture

Design of the `patterns` CLI: package structure, layer modules, and method surface.
Terminology lives in [CONTEXT.md](./CONTEXT.md). This file is the implementation map.

## Shape

Single package (TypeScript, run on **Bun** via `bun bin/patterns.ts` or the `patterns` bin), modeled on skills.sh. `src/` is organized strictly by layer + a shared core, so a later split into a monorepo is mechanical. The CLI is LLM-free and deterministic — the agent supplies the intelligence.

```
patterns/
├── bin/
│   └── patterns.ts            # CLI entry (#!/usr/bin/env bun) → run(argv) in src/cli
├── src/
│   ├── core/                  # the patterns.yaml contract — depended on by every layer
│   │   ├── schema.ts          # v1/v2 PatternManifest + normalized discovery facets + boundarySchema
│   │   ├── metadata.ts        # humanizePatternName / patternTitle — display title with legacy fallback
│   │   ├── parse.ts           # parseManifest / serializeManifest (MANIFEST_FILE = patterns.yaml)
│   │   ├── bundle.ts          # bundle layout + install constants + Origin (.origin sidecar shape)
│   │   ├── names.ts           # isSafeName / isInside — safe path-segment + containment guards
│   │   ├── sanitize.ts        # sanitizeInline — strip escapes/newlines/markers from untrusted text
│   │   └── validate.ts        # validatePattern → Issue[] (required files + path-safe rich index)
│   ├── scanner/               # Fase 1 (scan) — deterministic structure map
│   │   ├── inventory.ts       # tree walk → FolderNode + listFiles + detectConventions + isTestFile
│   │   ├── lang.ts            # tree-sitter engine (web-tree-sitter 0.22.6) → def/ref/import tags
│   │   ├── graph.ts           # buildGraph → FileGraph (resolved import edges; alias/workspace resolution)
│   │   ├── pagerank.ts        # power-iteration PageRank over the graph
│   │   ├── stack.ts           # detectStack — dep/config markers → stack tags
│   │   ├── map.ts             # scanProject — assembles the ScanFindings JSON
│   │   └── types.ts           # ScanFindings / FileGraph / Convention / RankedFile / ImportStats
│   ├── detect/                # Fase 2 (detect) — reflexion diff
│   │   ├── intended.ts        # inferIntended — majority-rule conventions + stack → IntendedPattern
│   │   ├── layers.ts          # LayerModel (CANONICAL_LAYERS default, `--layers` override) + makeLayerModel
│   │   ├── cycles.ts          # findCycles — Tarjan SCC over import edges
│   │   ├── boundaries.ts      # findLayerViolations — back-edges / skip-edges vs the inferred layering
│   │   ├── declared.ts        # findBoundaryViolations + loadBoundaries — enforce patterns.yaml `boundaries:`
│   │   ├── findings.ts        # detectProject — assembles DetectFindings (convergences/divergences/absences)
│   │   └── types.ts           # DetectFindings / Incongruity / IntendedPattern
│   ├── emit/                  # Fase 4 (emit)
│   │   └── bundle.ts          # emitBundle — scaffold dir + serialize patterns.yaml + validate
│   ├── registry/              # transport: git-native distribution + hosted discovery
│   │   ├── source.ts          # PatternSource interface (resolve(ref) → Pattern)
│   │   ├── git-source.ts      # GitSource + parseRef (owner/repo[/subdir][#ref], hosts, local paths)
│   │   ├── catalog.ts         # search the hosted patterns.directory index (find)   (v2)
│   │   ├── publish.ts         # POST a ref to the index to register a pattern        (v2)
│   │   ├── detect-ref.ts      # infer owner/repo[/sub] from the current repo         (v2)
│   │   ├── telemetry.ts       # opt-out install ping after `add`                     (v2)
│   │   ├── ref.ts             # client mirror of the server's ref parser
│   │   └── installed.ts       # listInstalled → InstalledPattern[] (read .patterns/ in the current repo)
│   ├── artifact/              # pattern → project files (descriptive only)
│   │   ├── materialize.ts     # write .patterns/<name>/ (safe-name + containment guards) + writeOrigin
│   │   ├── copy.ts            # safeCopyFilter — skip symlinks / .git / node_modules on copy
│   │   ├── skill.ts           # installConsumeSkill: copy skills/consume → .claude/skills/<consume>/
│   │   ├── router.ts          # write the managed block (short pointer) into every agent file + syncAgents
│   │   └── remove.ts          # unmaterialize: delete bundle (safe-name guarded; caller re-syncs)
│   └── cli/                   # one file per command + shared parsing/help, wired by index.ts
│       ├── index.ts           # run(argv): global + per-command --help, then dispatch
│       ├── args.ts            # parseArgs + strFlag/numFlag/listFlag/boolFlag/firstPositional
│       ├── help.ts            # USAGE (global) + COMMAND_HELP (per-command — documents flags + defaults)
│       ├── init.ts  add.ts  list.ts  remove.ts  check.ts  sync.ts  validate.ts   # v1
│       └── scan.ts  detect.ts  emit.ts  find.ts  update.ts  publish.ts   # v2
├── bench/                     # A/B harness: does an installed pattern improve placement + cut boundary violations
│   ├── score.ts               # deterministic scorer (patterns check + placement oracle)
│   ├── tasks.json             # the placement task set
│   └── README.md              # method + exit rule (sibling of ADR-0005's exit rule)
├── skills/
│   ├── extract/               # the extract (produce) Agent Skill (SKILL.md + grilling.md + GENERALIZATION.md + FORMAT docs)
│   └── consume/               # the consume Agent Skill (SKILL.md + BUNDLE.md) — copied into a repo on install
├── skill.sh                   # wrapper over `patterns sync` — wire a repo's agent files in every format
├── docs/
│   ├── extract.mdx            # the extract flow & CLI reference (docs site)
│   ├── consume.mdx            # the consume flow: follow installed patterns (docs site)
│   └── adr/                   # INTERNAL decision records — contributors only, NOT user-facing,
│                              #   and distinct from a pattern bundle's own adrs/ section
├── CONTEXT.md  ARCHITECTURE.md  README.md
└── tests/
```

## Layer method surface

Real exported signatures; bodies are out of scope for this map.

### core
```ts
type BoundaryRule = { from: string; to: string; why: string };          // glob from→to forbid
type PatternManifest = {
  schemaVersion: 1 | 2;                         // absent input parses as legacy v1
  name: string; title?: string;                 // immutable slug vs human label
  version: string; description: string;
  scope: "internal" | "shareable";                   // who it's for; publish guards on it (ADR-0009)
  category?: string;
  targets?: string[]; languages?: string[]; frameworks?: string[]; runtimes?: string[];
  tags?: string[]; aliases?: string[];
  related?: { pattern: string; relationship: "composes-with" | "complements" | "specializes" | "alternative-to"; why: string }[];
  stack: string[];                              // legacy compatibility bag
  structure: { path: string; is: string }[];       // rich index
  rules:     { path: string; enforces: string }[];
  recipes:   { path: string; when: string }[];
  adrs:      { path: string; decides: string }[];
  boundaries: BoundaryRule[];                        // declared boundaries
};
interface Pattern { manifest: PatternManifest; root: string }   // root = bundle dir on disk

parseManifest(dir: string): Pattern
serializeManifest(p: Pattern): void
validatePattern(p: Pattern): Issue[]    // required files present + every index path is a safe, in-bundle, existing file
```

### scanner  (Fase 1)
```ts
scanProject(dir: string, opts?: { limit?; conventionsLimit?; skip? }): Promise<ScanFindings>
detectStack(dir: string): string[]
inventory(dir: string, opts?: { skip? }): FolderNode            // a single root FolderNode, not an array
listFiles(dir: string, opts?: { skip? }): string[]
detectConventions(files: string[]): Convention[]
buildGraph(dir: string, files: string[]): Promise<FileGraph>
pageRank(input: RankInput, opts?: PageRankOpts): Map<string, number>
```

### detect  (Fase 2)
```ts
// DetectOptions: skip / testDirs / includeTests / layers / maxLayerSkip / dominantShare /
//                dominantMinCount / minLayers / topConventions / boundaries
detectProject(dir: string, opts?: DetectOptions): Promise<DetectFindings>
inferIntended(conventions: Convention[], stack: string[], opts?): IntendedPattern
findCycles(graph: FileGraph): Incongruity[]
findLayerViolations(graph: FileGraph, intended: IntendedPattern, opts?): Incongruity[]
findBoundaryViolations(graph: FileGraph, rules: BoundaryRule[]): Incongruity[]
loadBoundaries(fileOrDir: string): BoundaryRule[]
```

### emit  (Fase 4)
```ts
emitBundle(manifest: PatternManifest, dir: string): Issue[]   // scaffold + write patterns.yaml + validate
```

### registry
```ts
interface PatternSource { resolve(ref: string): Promise<Pattern> }   // ADR-0001; Pattern carries sha + tmpRoot
class GitSource implements PatternSource { /* parseRef → clone (SHA-pinned) → bundle */ }
parseRef(ref: string): ParsedRef                                     // owner/repo[/subdir][#ref] | host.tld/... | ./local
toIndexRef(ref: string): string | null                              // canonical owner/repo[/sub] for publish/telemetry (null = local)
disposeClone(p: Pattern): void                                       // remove the disposable clone dir after materialize
listInstalled(dir: string): InstalledPattern[]                      // { name, version, manifest, path, origin? } (origin = { ref, sha? })
search(query: string): Promise<CatalogEntry[]>                      // v2 — hosted catalog (patterns.directory)
publish(ref: string, opts?: { force? }): Promise<PublishResult>    // v2 — register in the hosted index (sends the GitHub token)
detectRef(cwd?: string): Promise<string>                            // v2 — infer ref from the current git repo
findManifestDir(cwd: string, stop?: string): string | null          // v2 — locate the local patterns.yaml (publish scope guard reuses it)
pingInstall(ref: string): Promise<void>                             // v2 — opt-out install telemetry (best-effort; skips local refs)
```

### artifact
```ts
materialize(p: Pattern, dir: string): string              // write .patterns/<name>/ ONLY, safe-name + containment guarded, symlink/.git-filtered
writeOrigin(name: string, origin: Origin, dir: string): void  // record { ref, sha? } in the .patterns/<name>/.origin sidecar
installConsumeSkill(dir: string): string | null           // copy skills/consume → .claude/skills/ (null if source absent)
writeRouter(dir: string): string[]                        // write the managed block into every AGENT_FILES (returns them)
syncAgents(dir: string): { skill: string | null; files: string[] }  // installConsumeSkill + writeRouter (ADR-0010)
unmaterialize(name: string, dir: string): void            // safe-name + containment guarded delete
```

## Command → layer wiring

Commands take flags parsed by `cli/args.ts`; `cli/help.ts` is the source of truth for each command's options and defaults (`patterns <command> --help`).

| Command | Phase | Calls |
|---|---|---|
| `init <name>` `[--version --description]`                | v1 | core: scaffold empty bundle tree |
| `add <ref>`                                              | v1 | registry.GitSource.resolve → core.validatePattern (gate on error-level issues) → artifact.materialize + syncAgents (skill + agent files) (+ best-effort registry.pingInstall) |
| `list`                                                   | v1 | registry.listInstalled |
| `remove <name>`                                          | v1 | artifact.unmaterialize → artifact.syncAgents (drop the entry, keep the skill) |
| `check [path]` `[--include-tests --skip …]`              | v1 | registry.listInstalled → union boundaries → scanner.buildGraph → detect.findBoundaryViolations (non-zero exit on any) |
| `sync [dir]`                                             | v1 | artifact.syncAgents — (re)install the consume skill + (re)write the agent files (no pattern install) |
| `validate [path]`                                        | v1 | core.validatePattern |
| `scan [path]` `[--limit --conventions-limit --skip]`     | v2 | scanner.scanProject → ScanFindings JSON (stdout) |
| `detect [path]` `[--layers --boundaries --skip …]`       | v2 | detect.detectProject → reflexion-diff JSON (stdout) |
| `emit [dir]`                                             | v2 | emit.emitBundle (manifest JSON from stdin) → patterns.yaml + validate |
| `find <query>`                                           | v2 | registry.search (hosted patterns.directory catalog) |
| `update [name]`                                          | v2 | registry.resolve (via the `.origin` sidecar) → artifact.materialize (re-write) → artifact.syncAgents |
| `publish [ref]` `[--force]`                              | v2 | core.parseManifest scope guard (refuse `internal`, `--force` overrides) → registry.detectRef (when ref omitted) → registry.publish (POST /api/patterns) |

`add` also fires `registry.pingInstall` after a successful install — a best-effort,
opt-out (`PATTERNS_TELEMETRY=0`) popularity ping that never blocks or breaks install.

The extract flow (scan → detect → grill → emit) is driven by the `extract` Agent Skill (`skills/extract/`), not a CLI pipeline; the verbs are optional accelerators the agent may invoke and always overrides.

## Pattern bundle (the unit on disk)

```
<name>/
├── patterns.yaml      # only structured file; identity + discovery metadata + rich index + boundaries
├── README.md          # for humans: what it is, trade-offs, how to use
├── AGENTS.md          # for agents: how to use/extend this pattern
├── structure/         # describe — domain.md, schema.md, …
├── rules/             # restrict — naming-conventions.md, …
├── recipes/           # action  — add-http-request.md, …
└── adrs/              # justify
```

Installed into a target repo as `.patterns/<name>/`. Install also runs the **agent integration**
(ADR-0010): the generic **consume** skill (`skills/consume/`) is copied to `.claude/skills/consume/`,
and a managed `# Project patterns` block — the consume skill + when to follow it + the installed
patterns — is (re)written into every agent file: `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/patterns.mdc`,
`.github/copilot-instructions.md`. Each block is marker-delimited and create-if-missing, so hand-edited
content is preserved and re-runs never duplicate. Source folders are never touched.

`name` is immutable because it addresses the install directory and registry ownership. User-facing
surfaces call `patternTitle()` and show `title` first, retaining `name` as the stable secondary ID.
`update` rejects a resolved manifest whose name differs from the installed one.

The two skills are the inbound/outbound pair: **extract** (`skills/extract/`) turns a repo into a
pattern; **consume** (`skills/consume/`) makes an agent follow an installed one. extract is user-invoked;
consume is auto-invocable.
