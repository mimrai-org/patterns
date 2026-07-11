import { afterEach, describe, expect, it } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { add } from "../src/cli/add";
import { update } from "../src/cli/update";

const temps: string[] = [];
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), "patterns-update-"));
  temps.push(d);
  return d;
}
afterEach(() => {
  process.exitCode = 0;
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
    process.exitCode = 0;
    await update("demo", proj);

    expect(readFileSync(join(proj, ".patterns", "demo", "patterns.yaml"), "utf8")).toContain("version: 0.2.0");
    expect(process.exitCode).toBe(0);
  });

  it("exits non-zero when a named target's origin can't be resolved", async () => {
    const proj = tmp();
    const bundle = writeBundle(join(tmp(), "src"), "0.1.0");
    await add(bundle, proj, { yes: true });

    rmSync(bundle, { recursive: true, force: true }); // origin disappears
    process.exitCode = 0;
    await update("demo", proj);
    expect(process.exitCode).toBe(1);
  });

  it("refuses an origin whose manifest changes the immutable pattern name", async () => {
    const proj = tmp();
    const bundle = writeBundle(join(tmp(), "src"), "0.1.0");
    await add(bundle, proj, { yes: true });

    writeBundle(bundle, "0.2.0", "renamed-demo");
    process.exitCode = 0;
    await update("demo", proj);

    expect(process.exitCode).toBe(1);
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

    process.exitCode = 0;
    await update(undefined, proj);
    expect(process.exitCode).toBe(1);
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
