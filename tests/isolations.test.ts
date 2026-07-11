import { describe, expect, it } from "bun:test";
import { findIsolationViolations } from "../src/detect/isolations";
import type { FileGraph } from "../src/scanner/types";

function graph(edges: Record<string, string[]>): FileGraph {
  return {
    files: Object.keys(edges),
    importEdges: new Map(Object.entries(edges).map(([from, targets]) => [from, new Set(targets)])),
    tags: new Map(),
    importStats: { total: 0, resolved: 0, skippedFiles: 0 },
  };
}

describe("sibling isolations", () => {
  const rules = [{ within: "apps/*/src/**", why: "apps communicate through contracts" }];

  it("flags imports across captured siblings", () => {
    const result = findIsolationViolations(
      graph({
        "apps/web/src/page.ts": ["apps/admin/src/data.ts", "apps/web/src/local.ts"],
      }),
      rules,
    );
    expect(result).toHaveLength(1);
    expect(result[0]?.kind).toBe("isolation-violation");
    expect(result[0]?.evidence).toMatchObject({ fromIdentity: "web", toIdentity: "admin" });
  });

  it("allows imports within one sibling and ignores paths outside the rule", () => {
    expect(
      findIsolationViolations(
        graph({
          "apps/web/src/page.ts": ["apps/web/src/local.ts", "packages/ui/src/index.ts"],
        }),
        rules,
      ),
    ).toEqual([]);
  });
});
