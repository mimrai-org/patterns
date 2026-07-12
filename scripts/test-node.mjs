import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const exec = promisify(execFile);
const cli = new URL("../dist/patterns.js", import.meta.url);
const cliPath = fileURLToPath(cli);
const root = await mkdtemp(join(tmpdir(), "patterns-node-"));
const run = (args, cwd = root) => exec(process.execPath, [cliPath, ...args], { cwd, timeout: 30_000 });

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const version = await run(["--version"]);
if (version.stdout.trim() !== pkg.version) throw new Error(`unexpected version: ${version.stdout}`);

const bundle = join(root, "demo");
await run([
  "init",
  bundle,
  "--description",
  "Node runtime smoke pattern",
  "--category",
  "backend",
  "--target",
  "api",
  "--language",
  "typescript",
  "--framework",
  "none",
  "--runtime",
  "node",
]);

const project = join(root, "project");
await mkdir(project);
await writeFile(join(project, "a.ts"), 'import { b } from "./b"; export const a = b;\n');
await writeFile(join(project, "b.ts"), "export const b = 1;\n");
const scan = await run(["scan", project]);
const findings = JSON.parse(scan.stdout);
if (!Array.isArray(findings.rankedFiles)) throw new Error("Node scan did not load tree-sitter WASM");

await run(["sync", project]);
const skill = await readFile(join(project, ".claude/skills/consume/SKILL.md"), "utf8");
if (!skill.includes("name:")) throw new Error("packed consume skill was not found");
