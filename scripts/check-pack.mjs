import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const destination = await mkdtemp(join(tmpdir(), "patterns-pack-"));
const packed = await exec("npm", ["pack", "--json", "--pack-destination", destination], { timeout: 60_000 });
const [{ filename, files }] = JSON.parse(packed.stdout);
const names = new Set(files.map((entry) => entry.path));
for (const required of ["dist/patterns.js", "skills/consume/SKILL.md", "README.md", "LICENSE", "package.json"]) {
  if (!names.has(required)) throw new Error(`packed artifact is missing ${required}`);
}
for (const forbidden of ["src/core/schema.ts", "tests/core.test.ts"]) {
  if (names.has(forbidden)) throw new Error(`packed artifact unexpectedly contains ${forbidden}`);
}

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const prefix = join(destination, "install");
await exec("npm", ["install", "--prefix", prefix, join(destination, filename)], { timeout: 120_000 });
const executable = join(prefix, "node_modules", "@mimrai", "patterns", "dist", "patterns.js");
const result = await exec(process.execPath, [executable, "--version"], { timeout: 10_000 });
if (result.stdout.trim() !== pkg.version) throw new Error("installed tarball did not execute under Node");

const manifest = JSON.parse(
  await readFile(join(prefix, "node_modules", "@mimrai", "patterns", "package.json"), "utf8"),
);
if (manifest.bin?.patterns !== "./dist/patterns.js") throw new Error("packed bin mapping is invalid");
