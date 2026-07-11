import { describe, expect, it } from "bun:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { init } from "../src/cli/init";

describe("guided init", () => {
  it("collects missing v2 classification through an injected prompt", async () => {
    const root = mkdtempSync(join(tmpdir(), "patterns-guided-init-"));
    const answers = ["A guided pattern", "architecture", "api,worker", "typescript", "none", "node"];
    await init(["guided"], root, {
      interactive: true,
      prompt: async () => answers.shift() ?? "",
    });
    const manifest = parseYaml(readFileSync(join(root, "guided", "patterns.yaml"), "utf8"));
    expect(manifest.description).toBe("A guided pattern");
    expect(manifest.targets).toEqual(["api", "worker"]);
    expect(manifest.frameworks).toEqual([]);
  });
});
