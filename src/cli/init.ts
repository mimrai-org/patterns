import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { BUNDLE_DIRS } from "../core/bundle";
import { humanizePatternName } from "../core/metadata";
import { isSafeName } from "../core/names";
import { MANIFEST_FILE, serializeManifest } from "../core/parse";
import type { Pattern } from "../core/schema";
import { boolFlag, firstPositional, parseArgs, strFlag } from "./args";

const DEFAULT_DESCRIPTION = "TODO: one line — what this pattern is and when to use it";

/**
 * Scaffold a new, empty pattern bundle directory ready for hand-authoring.
 * Options (see `patterns init --help`): --version, --description, --force.
 */
export function init(args: string[] = [], cwd = process.cwd()): void {
  const p = parseArgs(args, { booleans: ["force"] });
  const arg = firstPositional(p);
  if (!arg) {
    process.stderr.write(`"init" requires <name>\n`);
    process.exit(1);
  }

  // Honor an absolute path (like `emit` does); the manifest name is always the
  // bundle's own directory name, never the full path the user typed.
  const root = isAbsolute(arg) ? arg : join(cwd, arg);
  const name = basename(arg);
  if (!isSafeName(name)) {
    process.stderr.write(`invalid pattern name "${name}" — use letters, digits, . _ - (no '/' or '..')\n`);
    process.exit(1);
  }
  // Don't clobber a bundle already being authored: a re-run would overwrite the
  // curated patterns.yaml/README/AGENTS with TODO placeholders.
  if (existsSync(join(root, MANIFEST_FILE)) && !boolFlag(p, "force")) {
    process.stderr.write(`a bundle already exists at ${root} — pass --force to overwrite\n`);
    process.exit(1);
  }
  mkdirSync(root, { recursive: true });
  for (const d of BUNDLE_DIRS) mkdirSync(join(root, d), { recursive: true });
  const title = humanizePatternName(name);

  const pattern: Pattern = {
    root,
    manifest: {
      schemaVersion: 2,
      name,
      title,
      // `||` (not `??`) so an empty --version=/--description= falls back to a valid
      // default instead of serializing "" (which the schema's min(1) would reject).
      version: strFlag(p, "version") || "0.1.0",
      description: strFlag(p, "description") || DEFAULT_DESCRIPTION,
      // A freshly scaffolded bundle is a house pattern until it is generalized.
      scope: "internal",
      category: "uncategorized",
      targets: [],
      languages: [],
      frameworks: [],
      runtimes: [],
      tags: [],
      aliases: [],
      related: [],
      stack: [],
      structure: [],
      rules: [],
      recipes: [],
      adrs: [],
      boundaries: [],
    },
  };
  serializeManifest(pattern);

  writeFileSync(
    join(root, "README.md"),
    `# ${title}\n\nPattern ID: \`${name}\`\n\nTODO: what it is, trade-offs, and when to use it.\n`,
  );
  writeFileSync(join(root, "AGENTS.md"), `# ${title} — for agents\n\nTODO: how to use and extend this pattern.\n`);

  console.log(`created pattern "${title}" (${name}) at ${root}`);
}
