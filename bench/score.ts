#!/usr/bin/env bun
/**
 * Deterministic scorer for the patterns benchmark (see bench/README.md). Given a
 * SOLUTION directory (a repo after an agent placed code for the tasks), it measures the
 * two things a pattern is supposed to improve — both LLM-free, the same primitives the
 * CLI uses:
 *
 *   - boundaryViolations: forbidden imports introduced, via the installed patterns'
 *     declared boundaries (identical to `patterns check`).
 *   - placedCorrectly:    how many tasks landed their file where the pattern says.
 *
 * Usage: bun bench/score.ts <solutionDir>
 * Compare the numbers for a WITH-pattern solution vs a WITHOUT-pattern one.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildGraph } from "../src/scanner/graph";
import { findBoundaryViolations } from "../src/detect/declared";
import { listFiles } from "../src/scanner/inventory";
import { listInstalled } from "../src/registry/installed";

interface Task {
  id: string;
  prompt: string;
  /** Repo-relative path the correct placement must create (the placement oracle). */
  expectFile: string;
}

export interface Score {
  solution: string;
  condition?: string;
  boundaryViolations: number;
  placedCorrectly: number;
  totalTasks: number;
}

export async function scoreSolution(dir: string, tasks: Task[]): Promise<Score> {
  const rules = listInstalled(dir).flatMap((p) => p.manifest.boundaries);
  const graph = await buildGraph(dir, listFiles(dir));
  const boundaryViolations = rules.length ? findBoundaryViolations(graph, rules).length : 0;
  const placedCorrectly = tasks.filter((t) => existsSync(join(dir, t.expectFile))).length;
  let condition: string | undefined;
  try {
    condition = (JSON.parse(readFileSync(join(dir, "bench-run.json"), "utf8")) as { condition?: string }).condition;
  } catch {
    condition = undefined;
  }
  return { solution: dir, condition, boundaryViolations, placedCorrectly, totalTasks: tasks.length };
}

if (import.meta.main) {
  const dir = process.argv[2];
  if (!dir) {
    console.error("usage: bun bench/score.ts <solutionDir>");
    process.exit(1);
  }
  const tasks = JSON.parse(readFileSync(new URL("./tasks.json", import.meta.url), "utf8")) as Task[];
  scoreSolution(dir, tasks).then((s) => console.log(JSON.stringify(s, null, 2)));
}
