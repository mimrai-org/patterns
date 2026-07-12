/**
 * CLI help text. The global synopsis plus a descriptive per-command page that
 * documents every flag and its default. `patterns <command> --help` prints the
 * matching page (see src/cli/index.ts). Flags expose policy the agent controls;
 * with no flags the deterministic defaults apply.
 */

export const USAGE = `patterns — a registry for architecture patterns

Usage: patterns <command> [args] [options]

Find & install
  find [query]       browse or search the patterns.directory catalog
  inspect <selector> inspect a catalog pattern or Git ref before installing it
  add <ref>          fetch a pattern from a git ref and install it (descriptive only)
  update [name]      refresh installed pattern(s)
  list               list patterns installed in this project
  remove <name>      uninstall a pattern

Apply & enforce
  sync [dir]         install the consume skill + wire the agent files (AGENTS.md,
                     CLAUDE.md, Cursor, Copilot) to follow installed patterns
  check [path]       verify the repo's imports respect installed patterns' boundaries

Author & publish
  init <name>        interactively create a classified pattern bundle
  scan [path]        emit a structure-map (findings JSON) of a codebase
  detect [path]      emit architectural incongruities (reflexion diff JSON)
  emit [dir]         write a bundle from a manifest JSON on stdin
  validate [path]    check patterns.yaml + that the rich index matches real files
  publish [ref]      register a pattern in the patterns.directory index
                     (ref inferred from the current git repo when omitted)

Run \`patterns <command> --help\` for a command's options and defaults.
`;

const SCAN_HELP = `patterns scan [path] — emit a deterministic structure-map (findings JSON)

The extract agent's accelerator for large repos: a token-efficient map (folder tree,
stack, majority-rule conventions, PageRank-ranked files). Never authoritative — the
agent's own reading of the repo always wins. No LLM, no network.

Arguments:
  path                      repo to scan (default: current directory)

Options:
  --limit <n>               max PageRank-ranked files kept in the map (default: 100)
  --conventions-limit <n>   max convention signals emitted (default: 50)
  --skip <name,...>         extra directory names to skip, ADDED on top of the built-in
                            defaults (node_modules, .git, dist, build, .next, .turbo, …)
                            and the repo's root .gitignore. The defaults are never removed.
  -h, --help                show this help

The walk reads the repo's root .gitignore only (not nested ones); use --skip for the rest.
`;

const DETECT_HELP = `patterns detect [path] — emit the reflexion diff (findings JSON)

The intended pattern + scored, intent-independent structural incongruities (import
cycles, layer violations) and the convergence/absence summary. Findings seed the grill;
the agent adjudicates and always overrides them. No LLM, no network.

Arguments:
  path                      repo to analyze (default: current directory)

Options:
  --layers <g1|g2|...>      override the layer vocabulary, outer→inner groups separated
                            by '|' and synonyms by ','. Default (backend/DDD):
                            "controller,resolver,gateway,handler|service,usecase,facade,manager|repository,dao,entity,model".
                            A Next app, for example: --layers "page,route|component|hook|lib"
  --max-layer-skip <n>      allowed inward layer distance before an edge "skips a layer"
                            (default: 1 — depending one layer inward is fine)
  --dominant-share <0..1>   min share of its family for a convention to count as intended (default: 0.2)
  --dominant-min-count <n>  min absolute count for a convention to count as intended (default: 3)
  --min-layers <n>          min distinct layers before a layering is inferred at all (default: 2)
  --top-conventions <n>     dominant conventions summarized in convergences (default: 6)
  --test-dir <name,...>     extra directory names treated as tests (excluded from the
                            architecture), ADDED on top of: tests, test, __tests__, e2e, __mocks__
  --include-tests           include test files in the analysis (default: tests are excluded)
  --skip <name,...>         extra directory names to skip from the walk (see \`scan --help\`)
  --boundaries <file>       a patterns.yaml whose \`boundaries:\` block (glob from→to forbid
                            rules) is enforced against the repo's imports; each violated rule
                            is a boundary-violation. Defaults to an auto-read patterns.yaml at
                            the repo root, if present.
  -h, --help                show this help
`;

const INIT_HELP = `patterns init <name> — scaffold a new, empty pattern bundle for hand-authoring

Arguments:
  name                      bundle directory to create

Options:
  --version <semver>        starting manifest version (default: 0.1.0)
  --title <text>            human-readable title (default: humanized name)
  --description <text>      required one-line description
  --scope <value>           internal | shareable (default: internal)
  --category <value>        required discovery category
  --target <value,...>      repeatable target; use "none" for target-agnostic
  --language <value,...>    repeatable language; use "none" for language-agnostic
  --framework <value,...>   repeatable framework; use "none" for framework-independent
  --runtime <value,...>     repeatable runtime; use "none" for runtime-agnostic
  --tag <value,...>         repeatable search tag
  --alias <value,...>       repeatable alternate name
  --force                   overwrite an existing bundle at the target directory
  -h, --help                show this help

Missing classification is prompted on a TTY. In CI/non-interactive use, all required
description/category/axis flags must be supplied explicitly.
`;

const EMIT_HELP = `patterns emit [dir] — write a pattern bundle from a manifest JSON on stdin

Reads the manifest the agent resolved (pipe it in), scaffolds <dir>, writes
patterns.yaml, and validates the rich index. The agent authors the prose; emit only
serializes structure. No LLM, no network.

Note: emit's validation requires README.md and AGENTS.md in <dir> — emit does NOT write
them, you do. Author the prose first, or a fresh-dir emit exits non-zero on those files.

Scope: the manifest may set scope: internal | shareable (default internal). An internal
pattern is a house style that may carry business nomenclature; only a shareable (domain-
agnostic) bundle is publishable (see \`patterns publish --help\`).

Usage:
  cat manifest.json | patterns emit ./my-pattern

Arguments:
  dir                       bundle directory to write (default: current directory)

Options:
  -h, --help                show this help
`;

const VALIDATE_HELP = `patterns validate [path] — check a bundle's manifest and rich index

Verifies patterns.yaml parses, the required files exist (patterns.yaml, README.md,
AGENTS.md), and every rich-index path points at a real file inside its section.

Arguments:
  path                      bundle directory (default: current directory)
`;

const ADD_HELP = `patterns add <ref> — fetch a pattern from a git ref and install it

Installs descriptively under .patterns/<name>/; never writes your source. Records the ref
in a .origin sidecar so \`update\` can refresh it. Then wires the agent integration (same as
\`patterns sync\`): installs the consume skill under .claude/skills/ and (re)writes a managed
block in AGENTS.md, CLAUDE.md, the Cursor rule, and the Copilot instructions, so any agent
follows the installed patterns. Hand-edited content outside the markers is preserved.

Before writing, it prints where the pattern came from (owner/repo@<commit>) and its
scope, and records the resolved commit SHA in .origin so installs are reproducible and
\`update\` can detect real changes. An unpinned remote ref (no #tag/#sha) asks for
confirmation on a TTY; in a non-interactive session (CI, pipe) it is refused — pin the
ref, or pass --yes to accept the moving HEAD. Local paths install without the prompt.

Arguments:
  ref                       a git locator, e.g. owner/repo, owner/repo#tag,
                            owner/repo/subdir, host.tld/owner/repo, or a local ./path
                            (default host: github.com)

Options:
  --yes                     skip the unpinned-ref confirmation (required to install an
                            unpinned remote ref in a non-interactive session)
  -h, --help                show this help

Sends a best-effort, opt-out install ping after a successful install of a remote ref
(PATTERNS_TELEMETRY=0 to disable; local paths are never pinged); it never blocks or breaks
the install.
`;

const SYNC_HELP = `patterns sync [dir] — install the consume skill + wire the agent files

(Re)installs the consume skill at .claude/skills/consume/ and (re)writes the managed
"# Project patterns" block — which patterns are installed and how to follow them — into
every supported agent-instruction file: AGENTS.md, CLAUDE.md, .cursor/rules/patterns.mdc,
and .github/copilot-instructions.md. This is the same step \`add\`/\`update\`/\`remove\` run; use
it to wire (or re-wire) a repo without installing a new pattern. skill.sh is a thin wrapper.

Idempotent and create-if-missing: only the content between the markers is rewritten, so
anything you put outside them is preserved. Descriptive only — never touches your source.

Arguments:
  dir                       repo to wire (default: current directory)

Options:
  -h, --help                show this help
`;

const LIST_HELP = `patterns list — list patterns installed in this project (under .patterns/)
`;

const REMOVE_HELP = `patterns remove <name> — uninstall a pattern and re-wire the agent files

Deletes .patterns/<name>/ and refreshes the managed block in every agent-instruction file
so the removed pattern drops out. The consume skill stays installed.

Arguments:
  name                      installed pattern name
`;

const CHECK_HELP = `patterns check [path] — verify imports respect installed patterns' boundaries

Unions the declared \`boundaries:\` (glob from→to forbid rules) of every installed pattern
under .patterns/ and checks them against the repo's real import graph. Prints each
violation and exits non-zero if any — so it can gate a pre-commit hook or CI. This is the
consumer-side enforcement of the architecture a pattern encodes. No LLM, no network.

Arguments:
  path                      repo to check (default: current directory)

Options:
  --include-tests           check test files too (default: tests are excluded)
  --test-dir <name,...>     extra directory names treated as tests
  --skip <name,...>         extra directory names to skip from the walk
  -h, --help                show this help
`;

const FIND_HELP = `patterns find [query] — browse or search the patterns.directory catalog

Queries the hosted patterns.directory search API and prints each match's ref, ready to
pass to \`patterns add\`. Results preserve the directory's relevance ranking; installs
are only a tie-breaker. Set PATTERNS_API_URL to point at a private/internal catalog.

Arguments:
  query                     optional search terms; omit to browse by filters

Options:
  --category <value,...>    filter categories
  --target <value,...>      filter targets
  --language <value,...>    filter languages
  --framework <value,...>   filter frameworks
  --runtime <value,...>     filter runtimes
  --limit <1..50>           maximum results (default: 20)
  --json                    emit the normalized response as JSON
`;

const UPDATE_HELP = `patterns update [name] — refresh installed pattern(s)

Re-resolves each installed pattern from the ref it was added from (recorded in its
.origin sidecar), re-validates, and re-materializes it. With no name, updates every
installed pattern; patterns with no recorded origin are skipped with a warning. After a
refresh it re-wires the agent integration (consume skill + the managed blocks).

For patterns installed from an indexable git ref it also asks the catalog (best-effort,
never blocks or fails offline) whether a newer version is indexed, and prints a one-line
hint when the installed pin is behind.

Arguments:
  name                      pattern to refresh (default: all installed)
`;

const INSPECT_HELP = `patterns inspect <selector> — inspect a pattern before installing it

Accepts a stable catalog name, owner/repo[/subdir] ref, pinned ref, or local path.
Catalog matches are resolved at their indexed commit before the manifest is shown.

Options:
  --source <mode>            auto | catalog | git (default: auto)
  --json                     emit catalog provenance and the complete manifest as JSON
  -h, --help                 show this help
`;

const PUBLISH_HELP = `patterns publish [ref] — register a pattern in the patterns.directory index

POSTs only the ref to the hosted index; the server fetches and validates the pattern's
patterns.yaml from the ref itself (no content is uploaded). The ref is optional — when
omitted it is inferred from the current git repo (origin remote + the patterns.yaml
location). Distribution stays git-native; the index is a discovery cache.

Authentication: publishing proves you control the repo. The CLI sends your GitHub token
(from \`gh auth token\`, or the GITHUB_TOKEN / GH_TOKEN env var) and the server verifies you
have push access to the ref's repo. Run \`gh auth login\` first if you use neither env var.
A \`name\` is reserved to the first owner who publishes it (first-claim namespace).

Scope guard: a pattern's patterns.yaml carries scope: internal | shareable. publish
refuses an internal-scope pattern — a house style that may contain business nomenclature.
Generalize it to a shareable (domain-agnostic) bundle first, or override with --force.

Arguments:
  ref                       a git locator (default: inferred from the current repo)

Options:
  --force                   publish even an internal-scope pattern
  -h, --help                show this help
`;

/** Per-command descriptive usage, keyed by command name. */
export const COMMAND_HELP: Record<string, string> = {
  scan: SCAN_HELP,
  detect: DETECT_HELP,
  init: INIT_HELP,
  emit: EMIT_HELP,
  validate: VALIDATE_HELP,
  add: ADD_HELP,
  list: LIST_HELP,
  remove: REMOVE_HELP,
  check: CHECK_HELP,
  sync: SYNC_HELP,
  find: FIND_HELP,
  inspect: INSPECT_HELP,
  update: UPDATE_HELP,
  publish: PUBLISH_HELP,
};
