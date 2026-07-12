import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { packageAsset, packageVersion } from "../src/runtime/assets";
import { isLoopback, readJsonResponse } from "../src/runtime/http";

describe("Node runtime support", () => {
  it("locates package assets from the source layout", () => {
    expect(packageAsset("skills", "consume", "SKILL.md")).toMatch(/skills\/consume\/SKILL\.md$/);
    expect(packageAsset("does-not-exist")).toBeNull();
    const { version } = JSON.parse(readFileSync(join(import.meta.dir, "..", "package.json"), "utf8"));
    expect(packageVersion()).toBe(version);
  });

  it("bounds HTTP bodies using declared and actual byte sizes", async () => {
    await expect(readJsonResponse(new Response("{}", { headers: { "content-length": "100" } }), 10)).rejects.toThrow(
      /exceeds 10 bytes/,
    );
    await expect(readJsonResponse(new Response(JSON.stringify({ value: "large" })), 5)).rejects.toThrow(
      /exceeds 5 bytes/,
    );
    expect(await readJsonResponse(new Response('{"ok":true}'), 20)).toEqual({ ok: true });
  });

  it("allows HTTP only for recognized loopback hosts", () => {
    expect(isLoopback(new URL("http://localhost"))).toBe(true);
    expect(isLoopback(new URL("http://127.0.0.1"))).toBe(true);
    expect(isLoopback(new URL("https://patterns.directory"))).toBe(false);
  });
});
