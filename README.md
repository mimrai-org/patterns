# patterns

A CLI and registry for distributable **architecture patterns** — bundles that encode a project's folder structure and the architecture that lives in it, so humans and coding agents stop re-deciding (and re-guessing) how to organize code on every project and every session.

The CLI is LLM-free and deterministic; your coding agent supplies the intelligence.

## Install

Built for [Bun](https://bun.sh) (`engines.bun >= 1.1`). The CLI is distributed git-native — clone it and link once for a global `patterns` on your PATH:

```sh
git clone <repo> && cd patterns
bun install
bun link                           # exposes `patterns` globally
```

## Use

```sh
patterns <command>                 # e.g. patterns scan .
patterns <command> --help          # a command's options and defaults
```

## Develop

```sh
bun bin/patterns.ts <command>      # run from a clone without linking
bun test                           # run the test suite
bun run typecheck                  # tsc --noEmit
```

## Commands

```
init <name>        scaffold a new empty pattern bundle
add <ref>          fetch a pattern from a git ref and install it (descriptive only)
list               list patterns installed in this project
remove <name>      uninstall a pattern
check [path]       verify the repo's imports respect installed patterns' boundaries
sync [dir]         install the consume skill + wire the agent files to follow patterns
validate [path]    check patterns.yaml + that the rich index matches real files
scan [path]        emit a structure-map (findings JSON) of a codebase            (v2)
detect [path]      emit architectural incongruities (reflexion diff JSON)        (v2)
emit [dir]         write a bundle from a manifest JSON on stdin                  (v2)
find <query>       search the patterns.directory catalog                          (v2)
update [name]      refresh installed pattern(s)                                   (v2)
publish [ref]      register a pattern in the patterns.directory index (auth)     (v2)
```

Run `patterns <command> --help` for a command's options and defaults.

## Pattern identity and discovery metadata

`patterns.yaml` keeps the install identity separate from the name people see:

```yaml
schemaVersion: 2
name: vertical-slice-use-case        # immutable slug: refs, ownership, .patterns/<name>
title: Backend Features Organized by Use Case
version: 0.2.0
description: Keep each backend operation together as one independently changeable feature.
scope: shareable
category: backend
targets: [api, worker]
languages: [typescript]
frameworks: []                      # explicit empty = framework-independent
runtimes: [node]
tags: [vertical-slice, use-case]
aliases: [vertical slice architecture]
related: []
stack: [typescript, node]            # retained for older clients
```

`name` is a stable machine identifier and must not be renamed after publication; `title` is the
human-readable label shown by the CLI and registry. A missing `schemaVersion` is legacy v1 and remains
valid. Schema v2 requires the discovery fields explicitly so the index can distinguish “agnostic”
(`[]`) from “not classified yet” (a missing v1 field). Facet values are normalized to kebab-case.

## The extract flow

`scan → detect → grill → emit` turns an existing repo into a publishable pattern. It is driven by the **`extract` Agent Skill** ([skills/extract/](skills/extract/SKILL.md)) — the agent reads the repo directly and *that* understanding is authoritative; the CLI verbs are optional deterministic accelerators it may invoke. `detect` enforces the boundaries you grilled, declared in `patterns.yaml`.

Each pattern declares a **scope**: `internal` (a house pattern — domain-rich, to keep one codebase consistent) or `shareable` (domain-agnostic — roles and shapes only, safe to distribute). The skill asks which up front; `publish` accepts only a `shareable` pattern (`--force` to override) and is authenticated — it sends your GitHub token (`gh auth token` / `GITHUB_TOKEN`) so the index can verify you have push access to the repo before registering it, and reserves each pattern `name` first-claim to its owner.

## The consume flow

Installing a pattern isn't enough — your agent has to *follow* it. So `patterns add` (and `update`/`remove`/`sync`) also wires the **consume** Agent Skill ([skills/consume/](skills/consume/SKILL.md)) into the repo: it copies the skill to `.claude/skills/consume/` and writes a managed `# Project patterns` block — the consume skill, when to follow it, and the installed patterns — into every agent-instruction file it supports: `AGENTS.md`, `CLAUDE.md`, `.cursor/rules/patterns.mdc`, and `.github/copilot-instructions.md`.

The skill is generic and auto-invocable: whenever an agent places code in a repo with installed patterns, it reads the relevant `patterns.yaml` first, opens only the doc it needs (progressive disclosure), and respects the declared boundaries — so new code lands where the architecture says. Each block is marker-delimited and create-if-missing, so anything you write outside the markers is preserved.

To verify code actually respects the installed patterns, run `patterns check`: it unions every installed pattern's declared `boundaries` and fails (non-zero exit) on a forbidden import, so it works as a pre-commit hook or CI gate. Deterministic and LLM-free.

To wire (or re-wire) a repo without installing a pattern, run `patterns sync` (or `./skill.sh [dir]`). Installs are descriptive only — your `src/` is never touched.

## Docs

- [CONTEXT.md](CONTEXT.md) — the glossary (canonical vocabulary)
- [ARCHITECTURE.md](ARCHITECTURE.md) — the implementation map
