#!/usr/bin/env bun
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { add } from "../src/cli/add";

interface RunMetadata {
  runId: string;
  agent: string;
  model: string;
  commit: string;
  condition: "control" | "rules-only" | "pattern-installed";
  createdAt: string;
}

function value(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const runId = value("--run-id") ?? new Date().toISOString().replace(/[:.]/g, "-");
const agent = value("--agent");
const model = value("--model");
if (!agent || !model) throw new Error("usage: bun run bench:prepare --agent <agent> --model <model> [--run-id <id>]");

const root = resolve("bench/runs", runId);
const starter = resolve("bench/fixtures/starter");
const pattern = resolve("bench/fixtures/modular-backend-pattern");
rmSync(root, { recursive: true, force: true });
mkdirSync(root, { recursive: true });

for (const condition of ["control", "rules-only", "pattern-installed"] as const) {
  const target = join(root, condition);
  cpSync(starter, target, { recursive: true });
  if (condition === "rules-only") {
    writeFileSync(
      join(target, "AGENTS.md"),
      "# Placement rules\n\nControllers, services, repositories, and entities live in `src/modules/<feature>/` and keep their role suffix. Controllers must not import repositories directly.\n",
    );
  }
  if (condition === "pattern-installed") await add(pattern, target, { yes: true });
  const metadata: RunMetadata = {
    runId,
    agent,
    model,
    commit: process.env.GITHUB_SHA ?? "local",
    condition,
    createdAt: new Date().toISOString(),
  };
  writeFileSync(join(target, "bench-run.json"), `${JSON.stringify(metadata, null, 2)}\n`);
}

console.log(`prepared ${basename(root)} at ${root}`);
