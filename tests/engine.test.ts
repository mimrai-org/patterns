import { afterEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildGraph } from "../src/scanner/graph";
import { listFiles } from "../src/scanner/inventory";

const temps: string[] = [];
function repo(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "patterns-engine-"));
  temps.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(join(abs, ".."), { recursive: true });
    writeFileSync(abs, content);
  }
  return dir;
}
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

async function graphOf(dir: string) {
  return buildGraph(dir, listFiles(dir));
}
/** true if `from` imports `to` (relative POSIX paths). */
function hasEdge(g: Awaited<ReturnType<typeof buildGraph>>, from: string, to: string): boolean {
  return g.importEdges.get(from)?.has(to) ?? false;
}

describe("BUG-1 · NodeNext .js→.ts resolution", () => {
  it("forms an edge for `import './b.js'` when b.ts is on disk", async () => {
    const dir = repo({
      "src/a.ts": `import { b } from "./b.js";\nexport const a = b;\n`,
      "src/b.ts": `export const b = 1;\n`,
    });
    const g = await graphOf(dir);
    expect(hasEdge(g, "src/a.ts", "src/b.ts")).toBe(true);
    expect(g.importStats.resolved).toBeGreaterThan(0);
  });
});

describe("BUG-4 · require() and dynamic import()", () => {
  it("captures require() and import() as edges (CJS + code-split)", async () => {
    const dir = repo({
      "src/a.ts": `const b = require("./b");\nconst c = import("./c");\nexport { b, c };\n`,
      "src/b.ts": `module.exports = 1;\n`,
      "src/c.ts": `export const c = 2;\n`,
    });
    const g = await graphOf(dir);
    expect(hasEdge(g, "src/a.ts", "src/b.ts")).toBe(true);
    expect(hasEdge(g, "src/a.ts", "src/c.ts")).toBe(true);
  });

  it("does not treat a non-require call with a string arg as an import", async () => {
    const dir = repo({
      "src/a.ts": `function load(p: string) { return p; }\nexport const x = load("./b");\n`,
      "src/b.ts": `export const b = 1;\n`,
    });
    const g = await graphOf(dir);
    expect(hasEdge(g, "src/a.ts", "src/b.ts")).toBe(false);
  });
});

describe("BUG-3 · tsconfig extends", () => {
  it("resolves path aliases defined in an extended tsconfig.base.json", async () => {
    const dir = repo({
      "tsconfig.json": JSON.stringify({ extends: "./tsconfig.base.json" }),
      "tsconfig.base.json": JSON.stringify({
        compilerOptions: { baseUrl: ".", paths: { "@lib/*": ["src/lib/*"] } },
      }),
      "src/app.ts": `import { u } from "@lib/util";\nexport const a = u;\n`,
      "src/lib/util.ts": `export const u = 1;\n`,
    });
    const g = await graphOf(dir);
    expect(hasEdge(g, "src/app.ts", "src/lib/util.ts")).toBe(true);
  });
});

describe("BUG-5 · workspaces", () => {
  it("resolves a declared workspace package but not a stray package.json", async () => {
    const dir = repo({
      "package.json": JSON.stringify({ name: "root", workspaces: ["packages/*"] }),
      "packages/ui/package.json": JSON.stringify({ name: "@repo/ui", main: "src/index.ts" }),
      "packages/ui/src/index.ts": `export const ui = 1;\n`,
      // a package.json OUTSIDE the workspace globs must not hijack a bare import.
      "examples/fake/package.json": JSON.stringify({ name: "leftpad", main: "index.ts" }),
      "examples/fake/index.ts": `export const l = 1;\n`,
      "src/app.ts": `import { ui } from "@repo/ui";\nimport lp from "leftpad";\nexport const a = ui;\n`,
    });
    const g = await graphOf(dir);
    expect(hasEdge(g, "src/app.ts", "packages/ui/src/index.ts")).toBe(true);
    expect(hasEdge(g, "src/app.ts", "examples/fake/index.ts")).toBe(false);
  });
});

describe("BUG-7 · size cap", () => {
  it("skips oversized and minified files", async () => {
    const dir = repo({
      "src/small.ts": `export const s = 1;\n`,
      "src/huge.ts": `// ${"x".repeat(1_600_000)}\nexport const h = 1;\n`,
      "public/vendor.min.js": `export const v=1;\n`,
    });
    const g = await graphOf(dir);
    expect(g.files).toContain("src/small.ts");
    expect(g.files).not.toContain("src/huge.ts");
    expect(g.files).not.toContain("public/vendor.min.js");
    expect(g.importStats.skippedFiles).toBeGreaterThanOrEqual(2);
  });
});

describe("GAP-7 · symlinks", () => {
  it("includes a symlinked source file in the walk", async () => {
    const dir = repo({ "src/target.ts": `export const t = 1;\n` });
    symlinkSync(join(dir, "src/target.ts"), join(dir, "src/alias.ts"));
    const files = listFiles(dir);
    expect(files).toContain("src/alias.ts");
  });

  it("skips symlinked source files whose real target is outside the project", () => {
    const dir = repo({ "src/local.ts": "export const local = 1;\n" });
    const external = repo({ "secret.ts": "export const secret = 1;\n" });
    symlinkSync(join(external, "secret.ts"), join(dir, "src/external.ts"));
    expect(listFiles(dir)).not.toContain("src/external.ts");
  });
});

describe("import resolution diagnostic", () => {
  it("reports a high resolved/total ratio when relative imports resolve", async () => {
    const dir = repo({
      "src/a.ts": `import { b } from "./b";\nexport const a = b;\n`,
      "src/b.ts": `export const b = 1;\n`,
    });
    const g = await graphOf(dir);
    expect(g.importStats.total).toBeGreaterThan(0);
    expect(g.importStats.resolved).toBe(g.importStats.total);
  });
});
