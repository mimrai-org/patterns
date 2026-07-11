import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { publish, PublishError } from "../src/registry/publish";

let server: ReturnType<typeof Bun.serve>;
let lastBody: unknown;
let lastAuth: string | null;

beforeAll(() => {
  // publish now reads a GitHub token (env first); set one so tests don't shell out to `gh`.
  process.env.GITHUB_TOKEN = "test-token";
  process.env.PATTERNS_ALLOW_CUSTOM_AUTH = "1";
  server = Bun.serve({
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname !== "/api/patterns" || req.method !== "POST") {
        return new Response("not found", { status: 404 });
      }
      lastAuth = req.headers.get("authorization");
      lastBody = await req.json();
      const ref = (lastBody as { ref?: string }).ref ?? "";
      if (ref.startsWith("missing/")) {
        return Response.json({ error: "no patterns.yaml at ref" }, { status: 404 });
      }
      if (ref.startsWith("bad/")) {
        return Response.json({ error: "invalid manifest" }, { status: 422 });
      }
      if (ref.startsWith("flood/")) {
        return new Response("", { status: 429 }); // no JSON body — exercise fallback
      }
      if (ref.startsWith("enriched/")) {
        return Response.json(
          {
            name: "demo",
            title: "Backend Features by Use Case",
            ref,
            version: "1.2.0",
            category: "backend",
            targets: ["api"],
            languages: ["typescript"],
            frameworks: [],
            runtimes: ["node"],
            tags: ["use-case"],
            stack: ["node"],
            installs: 7,
          },
          { status: 201 },
        );
      }
      return Response.json({ name: "demo", ref, version: "1.2.0", stack: ["node"], installs: 7 }, { status: 201 });
    },
  });
  process.env.PATTERNS_API_URL = `http://localhost:${server.port}`;
});

afterAll(() => {
  server.stop(true);
  delete process.env.PATTERNS_API_URL;
  delete process.env.GITHUB_TOKEN;
  delete process.env.PATTERNS_ALLOW_CUSTOM_AUTH;
});

beforeEach(() => {
  lastBody = undefined;
  lastAuth = null;
});

describe("publish", () => {
  it("posts the normalized ref + force, with the bearer token, and returns the indexed row", async () => {
    const result = await publish("acme/repo.git");
    expect(lastBody).toEqual({ ref: "acme/repo", force: false }); // .git stripped, normalized
    expect(lastAuth).toBe("Bearer test-token");
    expect(result).toEqual({ name: "demo", ref: "acme/repo", version: "1.2.0", stack: ["node"], installs: 7 });
  });

  it("sends force: true when requested", async () => {
    await publish("acme/repo", { force: true });
    expect(lastBody).toEqual({ ref: "acme/repo", force: true });
  });

  it("accepts additive discovery metadata from the index", async () => {
    const result = await publish("enriched/repo");
    expect(result).toMatchObject({
      title: "Backend Features by Use Case",
      category: "backend",
      targets: ["api"],
      frameworks: [],
      tags: ["use-case"],
    });
  });

  it("rejects a malformed ref locally without calling the server", async () => {
    await expect(publish("not-a-ref")).rejects.toBeInstanceOf(PublishError);
    expect(lastBody).toBeUndefined();
  });

  it("refuses credentials to an untrusted custom catalog", async () => {
    delete process.env.PATTERNS_ALLOW_CUSTOM_AUTH;
    try {
      await expect(publish("acme/repo")).rejects.toThrow(/refusing to send a GitHub token/);
    } finally {
      process.env.PATTERNS_ALLOW_CUSTOM_AUTH = "1";
    }
  });

  it("rejects publishing a non-GitHub ref until the index supports host identities", async () => {
    await expect(publish("gitlab.com/acme/repo")).rejects.toThrow(/invalid ref/);
  });

  it("surfaces the server error message for a 404", async () => {
    await expect(publish("missing/repo")).rejects.toThrow("no patterns.yaml at ref");
  });

  it("surfaces the server error message for a 422", async () => {
    await expect(publish("bad/repo")).rejects.toThrow("invalid manifest");
  });

  it("falls back to a status message when the error body isn't JSON", async () => {
    await expect(publish("flood/repo")).rejects.toThrow(/429/);
  });
});
