import { afterAll, afterEach, beforeAll, describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { add } from "../src/cli/add";
import { catalogNotice, update } from "../src/cli/update";

const temps: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "patterns-update-"));
  temps.push(d);
  return d;
}
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});

function writeBundle(dir: string, version: string, name = "demo"): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "patterns.yaml"),
    `name: ${name}\nversion: ${version}\ndescription: a demo\nscope: internal\n`,
  );
  writeFileSync(join(dir, "README.md"), "# demo\n");
  writeFileSync(join(dir, "AGENTS.md"), "# demo\n");
  return dir;
}

describe("update", () => {
  it("re-materializes a new version from the recorded origin", async () => {
    const proj = tmp();
    const bundle = writeBundle(join(tmp(), "src"), "0.1.0");
    await add(bundle, proj, { yes: true });

    writeBundle(bundle, "0.2.0"); // author bumps the source
    const ok = await update("demo", proj);

    expect(readFileSync(join(proj, ".patterns", "demo", "patterns.yaml"), "utf8")).toContain("version: 0.2.0");
    expect(ok).toBe(true);
  });

  it("exits non-zero when a named target's origin can't be resolved", async () => {
    const proj = tmp();
    const bundle = writeBundle(join(tmp(), "src"), "0.1.0");
    await add(bundle, proj, { yes: true });

    rmSync(bundle, { recursive: true, force: true }); // origin disappears
    expect(await update("demo", proj)).toBe(false);
  });

  it("refuses an origin whose manifest changes the immutable pattern name", async () => {
    const proj = tmp();
    const bundle = writeBundle(join(tmp(), "src"), "0.1.0");
    await add(bundle, proj, { yes: true });

    writeBundle(bundle, "0.2.0", "renamed-demo");
    const ok = await update("demo", proj);

    expect(ok).toBe(false);
    expect(existsSync(join(proj, ".patterns", "demo"))).toBe(true);
    expect(existsSync(join(proj, ".patterns", "renamed-demo"))).toBe(false);
    expect(readFileSync(join(proj, ".patterns", "demo", "patterns.yaml"), "utf8")).toContain("version: 0.1.0");
  });

  it("returns failure when a bulk update only partially succeeds", async () => {
    const proj = tmp();
    const good = writeBundle(join(tmp(), "good"), "0.1.0", "good");
    const missing = writeBundle(join(tmp(), "missing"), "0.1.0", "missing");
    await add(good, proj, { yes: true });
    await add(missing, proj, { yes: true });
    writeBundle(good, "0.2.0", "good");
    rmSync(missing, { recursive: true, force: true });

    expect(await update(undefined, proj)).toBe(false);
    expect(readFileSync(join(proj, ".patterns", "good", "patterns.yaml"), "utf8")).toContain("version: 0.2.0");
    expect(existsSync(join(proj, ".patterns", "missing"))).toBe(true);
  });

  it("restores the previous bundle when the agent-file transaction fails", async () => {
    const proj = tmp();
    const bundle = writeBundle(join(tmp(), "rollback"), "0.1.0", "rollback");
    await add(bundle, proj, { yes: true });
    writeBundle(bundle, "0.2.0", "rollback");
    writeFileSync(join(proj, "AGENTS.md"), "<!-- patterns:start -->\nunfinished\n");
    await expect(update("rollback", proj)).rejects.toThrow(/orphan/);
    expect(readFileSync(join(proj, ".patterns", "rollback", "patterns.yaml"), "utf8")).toContain("version: 0.1.0");
  });
});

describe("update catalog freshness notice", () => {
  let server: ReturnType<typeof Bun.serve>;
  const catalogVersion: { value?: string; status?: number } = {};

  beforeAll(() => {
    server = Bun.serve({
      port: 0,
      fetch(req) {
        const url = new URL(req.url);
        if (url.pathname === "/api/patterns" && !catalogVersion.status) {
          return Response.json({
            data: { name: url.searchParams.get("name"), ref: "acme/demo", version: catalogVersion.value, stack: [] },
          });
        }
        return new Response("not found", { status: catalogVersion.status ?? 404 });
      },
    });
    process.env.PATTERNS_API_URL = `http://localhost:${server.port}`;
  });

  afterAll(() => {
    server.stop(true);
    delete process.env.PATTERNS_API_URL;
  });

  it("nudges when the catalog indexes a strictly newer version", async () => {
    catalogVersion.value = "0.3.0";
    expect(await catalogNotice("demo", "0.2.0", "acme/demo")).toBe(
      "  ↳ catalog lists demo@0.3.0 (installed 0.2.0) — update the pin to upgrade",
    );
  });

  it("stays silent for same/older/non-numeric catalog versions", async () => {
    catalogVersion.value = "0.2.0";
    expect(await catalogNotice("demo", "0.2.0", "acme/demo")).toBeNull();
    catalogVersion.value = "0.1.9";
    expect(await catalogNotice("demo", "0.2.0", "acme/demo")).toBeNull();
    catalogVersion.value = "0.3.0-beta"; // not comparable → a wrong nudge is worse than none
    expect(await catalogNotice("demo", "0.2.0", "acme/demo")).toBeNull();
  });

  it("never fires for a non-indexable origin (local path) — no fetch at all", async () => {
    expect(await catalogNotice("demo", "0.1.0", tmp())).toBeNull();
  });

  it("swallows catalog failures so update keeps working offline", async () => {
    catalogVersion.status = 500;
    expect(await catalogNotice("demo", "0.2.0", "acme/demo")).toBeNull();
    catalogVersion.status = undefined;
    process.env.PATTERNS_API_URL = "http://127.0.0.1:1"; // unreachable
    expect(await catalogNotice("demo", "0.2.0", "acme/demo")).toBeNull();
    process.env.PATTERNS_API_URL = `http://localhost:${server.port}`;
  });
});
