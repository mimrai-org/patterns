import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectProject } from "../src/detect/findings";

describe("detectProject", () => {
  it("assembles conventions, layering, boundaries, and import diagnostics", async () => {
    const root = mkdtempSync(join(tmpdir(), "patterns-findings-"));
    for (const directory of ["controller", "service", "repository"]) {
      mkdirSync(join(root, "src", directory), { recursive: true });
    }
    writeFileSync(
      join(root, "src/controller/user.controller.ts"),
      'import "../service/user.service";\nexport const controller = true;\n',
    );
    writeFileSync(
      join(root, "src/service/user.service.ts"),
      'import "../repository/user.repository";\nexport const service = true;\n',
    );
    writeFileSync(join(root, "src/repository/user.repository.ts"), "export const repository = true;\n");
    writeFileSync(join(root, "package.json"), '{"dependencies":{"typescript":"5.9.0"}}');

    const result = await detectProject(root, {
      dominantShare: 0,
      dominantMinCount: 1,
      minLayers: 2,
      boundaries: [{ from: "src/controller/**", to: "src/repository/**", why: "use the service" }],
      isolations: [],
    });

    expect(result.root).toBe(root);
    expect(result.intended.stack).toContain("typescript");
    expect(result.intended.layering?.layers.length).toBeGreaterThanOrEqual(2);
    expect(result.convergences.some((line) => line.startsWith("layering "))).toBe(true);
    expect(result.importStats.total).toBe(2);
  });
});
