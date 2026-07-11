import { describe, expect, it } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspectPattern } from "../src/cli/inspect";

function localPattern(): string {
  const dir = mkdtempSync(join(tmpdir(), "patterns-inspect-"));
  writeFileSync(
    join(dir, "patterns.yaml"),
    `schemaVersion: 2
name: sibling-app-isolation
title: Sibling App Isolation
version: 0.1.0
description: Keeps application siblings independent.
scope: shareable
category: architecture
targets: [monorepo]
languages: [typescript]
frameworks: []
runtimes: [node]
tags: [boundaries]
aliases: [app isolation]
related:
  - pattern: modular-monolith
    relationship: complements
    why: Makes module ownership explicit.
stack: [typescript, node]
structure: []
rules: []
recipes: []
adrs: []
boundaries: []
isolations:
  - within: apps/*/src/**
    why: Applications communicate through contracts.
`,
  );
  return dir;
}

describe("inspect", () => {
  it("prints complete human metadata and a pinned-install-ready local ref", async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (...values: unknown[]) => lines.push(values.join(" "));
    const dir = localPattern();
    try {
      await inspectPattern(dir);
    } finally {
      console.log = original;
    }
    const output = lines.join("\n");
    expect(output).toContain("Sibling App Isolation (sibling-app-isolation)");
    expect(output).toContain("Applications communicate through contracts");
    expect(output).toContain("Isolations  1");
    expect(output).toContain(`Install: patterns add ${dir}`);
  });

  it("emits machine-readable JSON without catalog enrichment", async () => {
    const chunks: string[] = [];
    const original = process.stdout.write;
    process.stdout.write = ((value: string | Uint8Array) => {
      chunks.push(String(value));
      return true;
    }) as typeof process.stdout.write;
    const dir = localPattern();
    try {
      await inspectPattern(dir, { source: "git", json: true });
    } finally {
      process.stdout.write = original;
    }
    const value = JSON.parse(chunks.join(""));
    expect(value.source).toBe("git");
    expect(value.installRef).toBe(dir);
    expect(value.manifest.isolations).toHaveLength(1);
  });
});
