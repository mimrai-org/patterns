import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { search, CatalogUnavailableError, apiBase } from "../src/registry/catalog";
import { find } from "../src/cli/find";

let server: ReturnType<typeof Bun.serve>;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/api/search") {
        const q = url.searchParams.get("q") ?? "";
        if (q === "empty") return Response.json({ data: [] });
        return Response.json({
          data: [
            {
              name: "low",
              title: "Relevant Backend Pattern",
              source: "acme/low",
              description: "d",
              category: "backend",
              targets: ["api"],
              languages: ["typescript"],
              frameworks: [],
              runtimes: ["node"],
              tags: ["use-case"],
              aliases: ["vertical slice"],
              related: [{ pattern: "high", relationship: "alternative-to", why: "Different trade-offs." }],
              stack: ["node"],
              installs: 3,
            },
            { name: "high", ref: "acme/high", description: "d", stack: ["node"], installs: 99 },
          ],
        });
      }
      return new Response("not found", { status: 404 });
    },
  });
  process.env.PATTERNS_API_URL = `http://localhost:${server.port}`;
});

afterAll(() => {
  server.stop(true);
  delete process.env.PATTERNS_API_URL;
});

describe("catalog.search", () => {
  it("honors PATTERNS_API_URL", () => {
    expect(apiBase()).toBe(`http://localhost:${server.port}`);
  });

  it("preserves server relevance order and normalizes ref/source", async () => {
    const results = await search("anything");
    expect(results.map((r) => r.name)).toEqual(["low", "high"]);
    expect(results[0]?.ref).toBe("acme/low"); // from `source`
    expect(results[1]?.ref).toBe("acme/high"); // from `ref`
    expect(results[0]).toMatchObject({
      title: "Relevant Backend Pattern",
      category: "backend",
      targets: ["api"],
      frameworks: [],
      tags: ["use-case"],
    });
    expect(results[0]?.related?.[0]?.relationship).toBe("alternative-to");
    expect(results[1]?.title).toBeUndefined(); // legacy catalog rows remain valid
  });

  it("returns empty for no matches", async () => {
    expect(await search("empty")).toEqual([]);
  });

  it("find prints the human title with the stable name and ref", async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (...values: unknown[]) => lines.push(values.join(" "));
    try {
      await find("anything");
    } finally {
      console.log = original;
    }
    const output = lines.join("\n");
    expect(output).toContain("Relevant Backend Pattern (low)");
    expect(output).toContain("[backend, typescript]");
    expect(output).toContain("acme/low");
  });

  it("raises CatalogUnavailableError on a 404 endpoint", async () => {
    process.env.PATTERNS_API_URL = `http://localhost:${server.port}/missing`;
    await expect(search("x")).rejects.toBeInstanceOf(CatalogUnavailableError);
    process.env.PATTERNS_API_URL = `http://localhost:${server.port}`;
  });
});
