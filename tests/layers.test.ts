import { describe, expect, it } from "bun:test";
import { DEFAULT_LAYER_MODEL, fileLayer, makeLayerModel, singularizeDir } from "../src/detect/layers";

describe("layers", () => {
  it("maps files to layers by filename suffix", () => {
    expect(fileLayer("src/orders/orders.service.ts")).toBe("service");
    expect(fileLayer("orders.controller.ts")).toBe("controller");
    expect(fileLayer("app.module.ts")).toBeNull();
  });

  it("maps files to layers by directory, handling -ies plurals", () => {
    expect(fileLayer("src/services/pricing.ts")).toBe("service");
    expect(fileLayer("src/repositories/order.ts")).toBe("repository");
    expect(fileLayer("src/entities/user.ts")).toBe("entity");
  });

  it("fileLayerDetailed distinguishes suffix, plural-dir, and singular-dir matches", () => {
    const m = DEFAULT_LAYER_MODEL;
    expect(m.fileLayerDetailed("src/orders/orders.service.ts")).toEqual({ layer: "service", source: "suffix" });
    expect(m.fileLayerDetailed("src/services/pricing.ts")).toEqual({ layer: "service", source: "dir-plural" });
    expect(m.fileLayerDetailed("src/entities/user.ts")).toEqual({ layer: "entity", source: "dir-plural" });
    // a feature named after a layer keyword ("Vehicle Model"), not a layer dir.
    expect(m.fileLayerDetailed("src/domain/model/model.constants.ts")).toEqual({
      layer: "model",
      source: "dir-singular",
    });
  });

  it("treats *.module.ts as a composition root — no layer, even under a layer-named dir", () => {
    expect(fileLayer("src/domain/model/model.module.ts")).toBeNull();
    expect(fileLayer("src/services/foo.module.ts")).toBeNull();
    expect(DEFAULT_LAYER_MODEL.fileLayerDetailed("src/domain/model/model.module.ts")).toBeNull();
    // a custom vocabulary that claims "module" as a layer keyword keeps it.
    const custom = makeLayerModel([["page"], ["module"]]);
    expect(custom.fileLayer("src/foo.module.ts")).toBe("module");
  });

  it("singularizeDir handles regular and -ies plurals", () => {
    expect(singularizeDir("services")).toBe("service");
    expect(singularizeDir("controllers")).toBe("controller");
    expect(singularizeDir("repositories")).toBe("repository");
    expect(singularizeDir("entities")).toBe("entity");
  });
});
