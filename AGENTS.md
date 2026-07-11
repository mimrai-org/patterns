# Contributing to patterns

`patterns` is a deterministic, LLM-free TypeScript CLI. Read `CONTEXT.md` for canonical language and `ARCHITECTURE.md` before changing layer boundaries.

## Quality gate

Run `bun run check` before committing. Runtime code under `bin/` and `src/` must work on Node.js 20 or newer; Bun is used only for development and tests.

## Invariants

- Never write generated source into a consuming project; installed patterns are descriptive guidance under `.patterns/`.
- Treat manifests, Git repositories, catalog responses, and existing project files as untrusted.
- Preserve content outside managed markers and make multi-file mutations rollback-safe.
- Keep `name` immutable and display the human `title` first.
- Extend the flat manifest schema additively; unknown fields must keep passing through.
