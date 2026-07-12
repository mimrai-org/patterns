import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseManifest, serializeManifest } from "../src/core/parse";
import { manifestSchema } from "../src/core/schema";
import { validatePattern } from "../src/core/validate";

function bundle(manifest: string, files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), "patterns-"));
  writeFileSync(join(dir, "patterns.yaml"), manifest);
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  return dir;
}

const MANIFEST = `
name: hexagonal-node
version: 0.1.0
description: ports-and-adapters for a node service
stack: [node]
structure:
  - path: structure/domain.md
    is: pure business rules, no IO
`;

describe("core", () => {
  it("parses a valid patterns.yaml", () => {
    const dir = bundle(MANIFEST, { "structure/domain.md": "# domain" });
    const pattern = parseManifest(dir);
    expect(pattern.manifest.name).toBe("hexagonal-node");
    expect(pattern.manifest.structure[0]?.is).toContain("business rules");
  });

  it("parses and normalizes the discovery metadata", () => {
    const dir = bundle(`
name: hexagonal-node
title: "  Framework-Independent TypeScript Service  "
version: 0.2.0
description: Ports and adapters for a Node backend.
scope: shareable
category: "Back End"
targets: [API, Worker]
languages: [TypeScript]
frameworks: []
runtimes: [Node]
tags: ["Ports and Adapters", SOLID]
aliases: [" Hexagonal architecture "]
related:
  - pattern: swappable-repository-adapters
    relationship: complements
    why: " Keeps persistence replaceable. "
stack: [typescript, node]
`);
    const { manifest } = parseManifest(dir);
    expect(manifest.title).toBe("Framework-Independent TypeScript Service");
    expect(manifest.category).toBe("back-end");
    expect(manifest.targets).toEqual(["api", "worker"]);
    expect(manifest.languages).toEqual(["typescript"]);
    expect(manifest.frameworks).toEqual([]);
    expect(manifest.tags).toEqual(["ports-and-adapters", "solid"]);
    expect(manifest.aliases).toEqual(["Hexagonal architecture"]);
    expect(manifest.related?.[0]?.why).toBe("Keeps persistence replaceable.");
  });

  it("parses a minimal manifest (name, version, description) with defaults", () => {
    const dir = bundle(`
name: minimal
version: 0.1.0
description: The smallest valid manifest.
`);
    const { manifest } = parseManifest(dir);
    expect(manifest.scope).toBe("internal");
    expect(manifest.stack).toEqual([]);
    expect(manifest.structure).toEqual([]);
    expect(manifest.boundaries).toEqual([]);
    expect(manifest.targets).toBeUndefined();
  });

  it("tolerates a residual schemaVersion from an older manifest (passthrough)", () => {
    const dir = bundle(`
schemaVersion: 2
name: legacy-versioned
version: 0.2.0
description: Written by an older tool that stamped schemaVersion.
`);
    const { manifest } = parseManifest(dir);
    expect(manifest.name).toBe("legacy-versioned");
    expect((manifest as Record<string, unknown>).schemaVersion).toBe(2);
  });

  it("rejects manifests larger than 256 KiB before parsing", () => {
    const dir = bundle(`${MANIFEST}\n# ${"x".repeat(256 * 1024)}`);
    expect(() => parseManifest(dir)).toThrow(/patterns\.yaml exceeds 262144 bytes/);
  });

  it("accepts one sibling capture for isolations and rejects ambiguous captures", () => {
    const base = {
      name: "isolated",
      title: "Isolated",
      version: "0.1.0",
      description: "d",
      scope: "shareable" as const,
      category: "architecture",
      targets: [],
      languages: [],
      frameworks: [],
      runtimes: [],
      tags: [],
      aliases: [],
      related: [],
      stack: [],
      structure: [],
      rules: [],
      recipes: [],
      adrs: [],
      boundaries: [],
    };
    expect(
      manifestSchema.safeParse({ ...base, isolations: [{ within: "apps/*/src/**", why: "siblings stay isolated" }] })
        .success,
    ).toBe(true);
    expect(
      manifestSchema.safeParse({ ...base, isolations: [{ within: "apps/*/src/*", why: "ambiguous" }] }).success,
    ).toBe(false);
  });

  it("rejects duplicate facet tokens after normalization", () => {
    const dir = bundle(`
name: duplicate-tags
title: Duplicate tags
category: backend
version: 0.2.0
description: Duplicate normalized tags.
targets: []
languages: []
frameworks: []
runtimes: []
tags: [API, api]
aliases: []
related: []
`);
    expect(() => parseManifest(dir)).toThrow(/unique/i);
  });

  it("bounds human discovery copy", () => {
    const base = {
      name: "bounded-copy",
      title: "Bounded copy",
      version: "0.2.0",
      description: "A demo.",
      category: "backend",
      targets: [],
      languages: [],
      frameworks: [],
      runtimes: [],
      tags: [],
      aliases: [],
      related: [],
    } as const;

    expect(manifestSchema.safeParse({ ...base, title: "x".repeat(101) }).success).toBe(false);
    expect(manifestSchema.safeParse({ ...base, aliases: ["x".repeat(101)] }).success).toBe(false);
    expect(
      manifestSchema.safeParse({
        ...base,
        related: [{ pattern: "other-pattern", relationship: "complements", why: "x".repeat(241) }],
      }).success,
    ).toBe(false);
  });

  it("preserves unknown fields across parse and serialize", () => {
    const dir = bundle(
      `${MANIFEST.replace("is: pure business rules, no IO", "is: pure business rules, no IO\n    futureHint: keep-me")}\n` +
        `futureMetadata:\n  searchBoost: 3\n`,
    );
    const pattern = parseManifest(dir);
    expect((pattern.manifest as Record<string, unknown>).futureMetadata).toEqual({ searchBoost: 3 });
    expect((pattern.manifest.structure[0] as Record<string, unknown>).futureHint).toBe("keep-me");
    serializeManifest(pattern);
    expect(readFileSync(join(dir, "patterns.yaml"), "utf8")).toContain("futureMetadata:");
    expect((parseManifest(dir).manifest as Record<string, unknown>).futureMetadata).toEqual({ searchBoost: 3 });
    expect((parseManifest(dir).manifest.structure[0] as Record<string, unknown>).futureHint).toBe("keep-me");
  });

  it("flags a rich-index entry whose file is missing (drift)", () => {
    const dir = bundle(MANIFEST); // structure/domain.md NOT written
    const issues = validatePattern(parseManifest(dir));
    expect(issues.some((i) => i.message.includes("structure/domain.md"))).toBe(true);
  });

  it("rejects a rich-index path that points at a directory, not a file", () => {
    const dir = bundle(MANIFEST);
    mkdirSync(join(dir, "structure", "domain.md"), { recursive: true }); // a DIR where a doc is expected
    const issues = validatePattern(parseManifest(dir));
    expect(issues.some((i) => i.message.includes("structure/domain.md") && i.message.includes("directory"))).toBe(true);
  });

  it("defaults scope to internal and parses an explicit shareable scope", () => {
    const internal = bundle(MANIFEST, { "structure/domain.md": "# domain" });
    expect(parseManifest(internal).manifest.scope).toBe("internal");

    const shareable = bundle(MANIFEST.replace("stack: [node]", "scope: shareable\nstack: [node]"), {
      "structure/domain.md": "# domain",
    });
    expect(parseManifest(shareable).manifest.scope).toBe("shareable");
  });

  it("rejects an unknown scope value", () => {
    const dir = bundle(MANIFEST.replace("stack: [node]", "scope: public\nstack: [node]"));
    expect(() => parseManifest(dir)).toThrow(/scope/);
  });

  it("serializes scope back to patterns.yaml (round-trip)", () => {
    const dir = bundle(MANIFEST, { "structure/domain.md": "# domain" });
    const pattern = parseManifest(dir);
    pattern.manifest.scope = "shareable";
    serializeManifest(pattern);
    expect(parseManifest(dir).manifest.scope).toBe("shareable");
  });

  it("rejects a rich-index path that escapes its section / the bundle", () => {
    const escape = `
name: evil
version: 0.1.0
description: tries to reference outside the bundle
stack: []
structure:
  - path: ../outside.md
    is: not in the bundle
`;
    const dir = bundle(escape);
    writeFileSync(join(dir, "..", "outside.md"), "# gotcha"); // exists, but outside the bundle
    const issues = validatePattern(parseManifest(dir));
    expect(issues.some((i) => i.message.includes("../outside.md") && i.message.includes("must"))).toBe(true);
  });

  it("names the fix for a rich-index path with a trailing slash", () => {
    const trailing = `
name: trailing
version: 0.1.0
description: rich index path ends in a slash
stack: []
rules:
  - path: rules/
    enforces: something
`;
    const issues = validatePattern(parseManifest(bundle(trailing)));
    expect(issues.some((i) => i.message.includes('"rules/" has a trailing slash — write it as "rules"'))).toBe(true);
  });

  it("rejects a Windows drive-letter path in the rich index", () => {
    const win = `
name: winbundle
version: 0.1.0
description: windows drive path
stack: []
structure:
  - path: "C:/Windows/System32/x.md"
    is: absolute windows path
`;
    const issues = validatePattern(parseManifest(bundle(win)));
    expect(issues.some((i) => i.message.includes("must be a relative POSIX path"))).toBe(true);
  });
});
