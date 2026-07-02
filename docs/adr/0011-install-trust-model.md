# Install trust model: a fetched bundle is untrusted input

`patterns add <ref>` clones a third party's repo and does two privileged things with it: it writes files into the project, and it writes a managed block into the coding agent's instruction files (`AGENTS.md`, `CLAUDE.md`, the Cursor rule, the Copilot instructions). So a bundle is **untrusted input to privileged sinks**, and the CLI treats it that way:

- **Safe names.** `manifest.name` (which decides the `.patterns/<name>/` write and delete paths) must be a single safe path segment — validated in the schema (rejected before any IO) and re-checked as a resolved-path containment guard in `materialize`/`writeOrigin`/`unmaterialize`. A `name: ../../x` can neither write nor `rm -rf` outside `.patterns/`. The `remove <name>` arg gets the same guard.
- **Sanitized description.** The one untrusted string that reaches the agent files (`description`) is collapsed to a single safe line before interpolation: terminal escapes stripped (CWE-150), newlines flattened (so it can't break its list item to smuggle directives), and our own block markers removed (so it can't forge/truncate the managed block). The block writer also collapses any duplicate/half-open blocks to one.
- **Filtered copy.** Materialize skips symlinks (so a bundle can't plant `link -> /etc/passwd` in the repo) and `.git`/`node_modules` (so a local `add ./dir` never embeds a repo).
- **Git argument safety + timeouts.** A ref beginning with `-` is rejected before it reaches `git` (argument injection), and clones abort a stalled transfer instead of hanging.
- **Provenance + pinning.** `resolve` records the resolved commit SHA in `.origin`; `add` prints `owner/repo@<sha>` and the scope, and confirms before installing an **unpinned** ref (skippable with `--yes`). Telemetry never pings a local/private path.

We chose this "untrusted input" posture — matching how skills.sh hardens its equivalent flow — over either doing nothing ("it's like `npm install`") or attempting to sandbox/scan the content. It is deliberately **not** a sandbox: a pattern's whole purpose is that the agent *follows* it (ADR-0002), so we can't neutralize hostile prose, only stop it from escaping its structural boundaries (path, block markers, the terminal). Content-level trust (is this pattern benign?) is a separate, deferred concern (curation/verified publishers, ADR-0001 in patterns.directory).

This is worth recording because a future contributor will see these guards as paranoia around a "just copies some markdown" flow and be tempted to drop them for simplicity. They exist because install writes to two privileged sinks from an attacker-controllable source; the audit that motivated them found a working path-traversal-to-arbitrary-delete via `manifest.name` and a prompt-injection vector via `description`.

## Status

accepted
