import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { find } from "../src/cli/find";
import { apiBase, CatalogUnavailableError, getCatalogPattern, search } from "../src/registry/catalog";

let server: ReturnType<typeof Bun.serve>;
let lastSearch: URL | undefined;

beforeAll(() => {
  server = Bun.serve({
    port: 0,
    fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/api/search") {
        lastSearch = url;
        const q = url.searchParams.get("q") ?? "";
        if (q === "empty" || q === "") return Response.json({ data: [] });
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
      if (url.pathname === "/api/patterns") {
        if (url.searchParams.get("name") === "missing") return Response.json({ error: "not found" }, { status: 404 });
        return Response.json({
          data: {
            name: "low",
            title: "Relevant Backend Pattern",
            ref: "acme/low",
            description: "d",
            version: "1.0.0",
            stack: ["node"],
            commit: "deadbeef",
            owner: "acme",
            ownerVerified: true,
          },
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

  it("sends structured filters and limits to the catalog", async () => {
    await search("backend", { limit: 7, filters: { categories: ["architecture"], runtimes: ["node"] } });
    expect(lastSearch?.searchParams.get("limit")).toBe("7");
    expect(lastSearch?.searchParams.get("category")).toBe("architecture");
    expect(lastSearch?.searchParams.get("runtime")).toBe("node");
  });

  it("rejects search limits outside the public contract", async () => {
    await expect(search("backend", { limit: 0 })).rejects.toThrow(/1 to 50/);
    await expect(search("backend", { limit: 51 })).rejects.toThrow(/1 to 50/);
  });

  it("loads exact catalog detail by name", async () => {
    expect((await getCatalogPattern({ name: "low" }))?.commit).toBe("deadbeef");
    expect(await getCatalogPattern({ name: "missing" })).toBeNull();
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
    expect(output).toContain("[backend, api, typescript, node]");
    expect(output).toContain("acme/low");
  });

  it("find names the filters in the empty state when there is no query", async () => {
    const lines: string[] = [];
    const original = console.log;
    console.log = (...values: unknown[]) => lines.push(values.join(" "));
    try {
      await find("", { filters: { categories: ["frontend"] } });
      await find("empty"); // with a query, the quoted form stays
    } finally {
      console.log = original;
    }
    expect(lines).toContain("no patterns match the filters");
    expect(lines).toContain('no patterns found for "empty"');
  });

  it("raises CatalogUnavailableError on a 404 endpoint", async () => {
    process.env.PATTERNS_API_URL = `http://localhost:${server.port}/missing`;
    await expect(search("x")).rejects.toBeInstanceOf(CatalogUnavailableError);
    process.env.PATTERNS_API_URL = `http://localhost:${server.port}`;
  });
});
