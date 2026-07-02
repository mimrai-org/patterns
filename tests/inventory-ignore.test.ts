import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "bun:test";
import { listFiles } from "../src/scanner/inventory";

function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "ign-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(join(dir, rel, ".."), { recursive: true });
    writeFileSync(join(dir, rel), content);
  }
  return dir;
}

describe("inventory ignore rules", () => {
  it("always skips framework build dirs (.next) and applies .gitignore segment names (leading / is cosmetic)", () => {
    const dir = project({
      ".gitignore": "/generated/\n",
      "src/app.ts": "export const x = 1;",
      ".next/static/chunk.js": "/* build output */",
      "generated/types.ts": "export type T = 1;",
    });
    const files = listFiles(dir);
    expect(files).toContain("src/app.ts");
    expect(files.some((f) => f.startsWith(".next/"))).toBe(false); // ALWAYS_SKIP
    expect(files.some((f) => f.startsWith("generated/"))).toBe(false); // "/generated/" → segment "generated" ignored (leading / cosmetic)
  });

  it("honors a `!name` negation to re-include an otherwise-ignored segment", () => {
    const dir = project({
      // ignore "generated" broadly, then re-include it: a real src dir named so stays.
      // (uses a name that isn't in ALWAYS_SKIP, which always wins regardless of gitignore).
      ".gitignore": "generated\n!generated\n",
      "src/generated/gen.ts": "export const g = 1;",
      "app/generated/keep.ts": "export const k = 1;",
    });
    const files = listFiles(dir);
    expect(files).toContain("src/generated/gen.ts");
    expect(files).toContain("app/generated/keep.ts");
  });
});
