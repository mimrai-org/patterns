import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, isAbsolute, join } from "node:path";
import { BUNDLE_DIRS } from "../core/bundle";
import { humanizePatternName } from "../core/metadata";
import { isSafeName } from "../core/names";
import { serializeManifest } from "../core/parse";
import { manifestSchema, type Pattern } from "../core/schema";
import { promptQuestion } from "../runtime/io";
import { boolFlag, firstPositional, listFlag, parseArgs, strFlag, type ParsedArgs } from "./args";

export interface InitRuntime {
  interactive: boolean;
  prompt: (question: string, fallback?: string) => Promise<string>;
}

const defaultRuntime: InitRuntime = {
  interactive: !!process.stdin.isTTY && !!process.stdout.isTTY,
  prompt: promptQuestion,
};

function explicitAxis(values: string[], label: string): string[] | undefined {
  if (!values.length) return undefined;
  if (values.length === 1 && values[0]?.toLowerCase() === "none") return [];
  if (values.some((value) => value.toLowerCase() === "none")) {
    throw new Error(`${label}: "none" cannot be combined with values`);
  }
  return values;
}

async function requiredText(parsed: ParsedArgs, flag: string, prompt: string, runtime: InitRuntime): Promise<string> {
  const provided = strFlag(parsed, flag)?.trim();
  if (provided) return provided;
  if (!runtime.interactive) throw new Error(`init requires --${flag} without a TTY`);
  const answer = (await runtime.prompt(prompt)).trim();
  if (!answer) throw new Error(`${prompt} is required`);
  return answer;
}

async function requiredAxis(parsed: ParsedArgs, flag: string, prompt: string, runtime: InitRuntime): Promise<string[]> {
  const provided = explicitAxis(listFlag(parsed, flag), flag);
  if (provided) return provided;
  if (!runtime.interactive) {
    throw new Error(`init requires --${flag} <value> (use --${flag} none for an agnostic axis) without a TTY`);
  }
  const answer = await runtime.prompt(`${prompt} (comma-separated, or "none" for agnostic)`);
  const values = explicitAxis(
    answer
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
    flag,
  );
  if (values === undefined) throw new Error(`${prompt} must be classified explicitly`);
  return values;
}

/** Scaffold a classified schema-v2 bundle without inventing unknown metadata. */
export async function init(
  args: string[] = [],
  cwd = process.cwd(),
  runtime: InitRuntime = defaultRuntime,
): Promise<void> {
  const parsed = parseArgs(args, { booleans: ["force"] });
  const arg = firstPositional(parsed);
  if (!arg) throw new Error('"init" requires <name>');

  const root = isAbsolute(arg) ? arg : join(cwd, arg);
  const name = basename(arg);
  if (!isSafeName(name)) throw new Error(`invalid pattern name "${name}" — use letters, digits, . _ -`);
  if (existsSync(root) && readdirSync(root).length > 0 && !boolFlag(parsed, "force")) {
    throw new Error(`target directory is not empty: ${root} — pass --force to overwrite managed files`);
  }

  const title = strFlag(parsed, "title")?.trim() || humanizePatternName(name);
  const description = await requiredText(parsed, "description", "One-line description", runtime);
  const category = await requiredText(parsed, "category", "Category", runtime);
  const targets = await requiredAxis(parsed, "target", "Targets", runtime);
  const languages = await requiredAxis(parsed, "language", "Languages", runtime);
  const frameworks = await requiredAxis(parsed, "framework", "Frameworks", runtime);
  const runtimes = await requiredAxis(parsed, "runtime", "Runtimes", runtime);

  const manifest = manifestSchema.parse({
    schemaVersion: 2,
    name,
    title,
    version: strFlag(parsed, "version") || "0.1.0",
    description,
    scope: strFlag(parsed, "scope") || "internal",
    category,
    targets,
    languages,
    frameworks,
    runtimes,
    tags: listFlag(parsed, "tag"),
    aliases: listFlag(parsed, "alias"),
    related: [],
    stack: [...new Set([...frameworks, ...languages, ...runtimes])],
    structure: [],
    rules: [],
    recipes: [],
    adrs: [],
    boundaries: [],
    isolations: [],
  });

  mkdirSync(root, { recursive: true });
  for (const directory of BUNDLE_DIRS) mkdirSync(join(root, directory), { recursive: true });
  const pattern: Pattern = { root, manifest };
  serializeManifest(pattern);
  writeFileSync(join(root, "README.md"), `# ${manifest.title}\n\nPattern ID: \`${name}\`\n\n${description}\n`, "utf8");
  writeFileSync(
    join(root, "AGENTS.md"),
    `# ${manifest.title} — for agents\n\nTODO: how to use and extend this pattern.\n`,
    "utf8",
  );
  console.log(`created pattern "${manifest.title}" (${name}) at ${root}`);
}
