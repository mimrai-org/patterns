import { describe, expect, it } from "bun:test";
import { humanizePatternName, patternTitle } from "../src/core/metadata";

describe("pattern display metadata", () => {
  it("humanizes a stable pattern slug without changing the slug", () => {
    expect(humanizePatternName("vertical-slice-use-case")).toBe("Vertical Slice Use Case");
  });

  it("prefers an explicit human title and falls back for manifests without one", () => {
    expect(patternTitle({ name: "vertical-slice-use-case", title: "Backend Features by Use Case" })).toBe(
      "Backend Features by Use Case",
    );
    expect(patternTitle({ name: "vertical-slice-use-case" })).toBe("Vertical Slice Use Case");
  });
});
