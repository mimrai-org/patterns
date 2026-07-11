#!/usr/bin/env bun
import { readFileSync } from "node:fs";
import type { Score } from "./score";

interface LabeledScore extends Score {
  condition: string;
}

const files = process.argv.slice(2);
if (files.length < 2) throw new Error("usage: bun run bench:compare <score.json> <score.json> [...]");
const scores = files.map((file) => JSON.parse(readFileSync(file, "utf8")) as LabeledScore);
const control = scores.find((score) => score.condition === "control") ?? scores[0]!;
const comparisons = scores.map((score) => ({
  condition: score.condition,
  boundaryViolations: score.boundaryViolations,
  placedCorrectly: score.placedCorrectly,
  totalTasks: score.totalTasks,
  deltaBoundaryViolations: score.boundaryViolations - control.boundaryViolations,
  deltaPlacedCorrectly: score.placedCorrectly - control.placedCorrectly,
}));
console.log(JSON.stringify({ control: control.condition, comparisons }, null, 2));
