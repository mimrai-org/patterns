/**
 * Build the directed file→file import graph for Fase 1 (`scan`) — LLM-free.
 *
 * Edges come from resolved imports only: a RELATIVE/aliased/workspace import source is
 * resolved against the node set and forms a `from → to` edge. (Name-ref "Aider-style"
 * edges were removed — no consumer used them; the detectors and PageRank both rank over
 * imports, and name-refs only inflated leaf-utility hubs and false cycles.)
 */
import { readFileSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, normalize, relative, resolve as resolvePath } from "node:path";
import { parse as parseYaml } from "yaml";
import { extractTags, langForFile, supportedExtensions } from "./lang";
import type { FileGraph, FileTags } from "./types";

// Candidate suffixes for resolving an extensionless import to a node. Derived from
// the parser's supported extensions so it never drifts from lang.ts (e.g. an import
// resolving to a .mts/.cjs file still forms an edge): "", every bare ext, every
// "/index.<ext>".
const SUPPORTED_EXTS = supportedExtensions();
const RESOLVE_SUFFIXES = ["", ...SUPPORTED_EXTS, ...SUPPORTED_EXTS.map((e) => `/index${e}`)];

// NodeNext/Node16 ESM writes relative imports with a `.js`-family extension even when
// the file on disk is TypeScript (`import "./foo.js"` → `foo.ts`). Map each JS import
// extension to the TS source extensions it may actually resolve to, so those edges
// form instead of silently vanishing (which would leave the whole graph empty).
const JS_TO_TS: Record<string, string[]> = {
  ".js": [".ts", ".tsx"],
  ".jsx": [".tsx"],
  ".mjs": [".mts"],
  ".cjs": [".cts"],
};

/** Base paths to try for an import: the literal path, plus NodeNext ext rewrites. */
function resolveBases(relPath: string): string[] {
  const ext = extname(relPath);
  const rewrites = JS_TO_TS[ext];
  if (!rewrites) return [relPath];
  const stem = relPath.slice(0, relPath.length - ext.length);
  return [relPath, ...rewrites.map((rw) => stem + rw)];
}

/** Normalize a path to forward slashes so it matches the (relative) node set. */
function toPosix(p: string): string {
  return normalize(p).split("\\").join("/");
}

/** A "*"-split of a tsconfig path key or target. */
interface Glob {
  pre: string;
  post: string;
  star: boolean;
}

/** tsconfig path mapping, normalized to projectDir-relative space. */
interface Aliases {
  baseUrl: string; // projectDir-relative ("" === project root)
  hasBaseUrl: boolean;
  paths: Array<Glob & { targets: Glob[] }>;
}

const NO_ALIASES: Aliases = { baseUrl: "", hasBaseUrl: false, paths: [] };

function splitStar(s: string): Glob {
  const i = s.indexOf("*");
  return i < 0
    ? { pre: s, post: "", star: false }
    : { pre: s.slice(0, i), post: s.slice(i + 1), star: true };
}

/** Best-effort JSONC parse (strips comments + trailing commas); null on failure. */
function parseJsonc(text: string): any {
  // Most tsconfig.json files are valid JSON — try that first so a legitimate string
  // value containing "//" (e.g. a path like "src//gen") can't be corrupted by the
  // comment-stripping fallback, which would otherwise drop ALL aliases silently.
  try {
    return JSON.parse(text);
  } catch {
    // not plain JSON — fall through to the JSONC strip-and-parse.
  }
  try {
    const stripped = text
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:"'])\/\/.*$/gm, "$1")
      .replace(/,(\s*[}\]])/g, "$1");
    return JSON.parse(stripped);
  } catch {
    return null;
  }
}

/**
 * Follow a tsconfig `extends` chain, child-first. Returns each config's dir + its
 * compilerOptions, so baseUrl/paths can be resolved relative to the file that DEFINES
 * them (TS semantics). Depth-limited and cycle-guarded. Only local/relative `extends`
 * is followed — extending a node_modules package config is out of scope (stops there).
 */
function tsconfigChain(startFile: string): Array<{ dir: string; co: any }> {
  const chain: Array<{ dir: string; co: any }> = [];
  const seen = new Set<string>();
  let file = resolvePath(startFile);
  for (let depth = 0; depth < 16; depth++) {
    if (seen.has(file)) break;
    seen.add(file);
    let cfg: any;
    try {
      cfg = parseJsonc(readFileSync(file, "utf8"));
    } catch {
      break;
    }
    if (!cfg) break;
    chain.push({ dir: dirname(file), co: cfg.compilerOptions ?? {} });
    const ext = cfg.extends;
    if (typeof ext !== "string") break; // array extends / no extends → stop
    if (!ext.startsWith(".") && !isAbsolute(ext)) break; // node_modules package extends → skip
    file = resolvePath(dirname(file), /\.json$/.test(ext) ? ext : `${ext}.json`);
  }
  return chain;
}

/**
 * Resolve compilerOptions.baseUrl + paths for the project, following `extends` so a
 * monorepo whose root tsconfig only extends a `tsconfig.base.json` (where baseUrl/paths
 * actually live) still resolves aliases. baseUrl/paths are taken from the nearest config
 * that defines each, relative to that config's own directory, then normalized to
 * projectDir-relative space for the resolver.
 */
function loadAliases(projectDir: string): Aliases {
  const chain = tsconfigChain(join(projectDir, "tsconfig.json"));
  if (!chain.length) return NO_ALIASES;

  // baseUrl: nearest (child-first) config that defines it, relative to its own dir.
  // `explicitBaseUrl` gates baseUrl-relative BARE imports (a paths-only config must not
  // enable them — TS only does bare-module baseUrl resolution with an explicit baseUrl).
  let baseUrlAbs: string | null = null;
  let explicitBaseUrl = false;
  for (const { dir, co } of chain) {
    if (typeof co.baseUrl === "string") {
      baseUrlAbs = resolvePath(dir, co.baseUrl);
      explicitBaseUrl = true;
      break;
    }
  }
  // paths: nearest config that defines them.
  let pathsMap: Record<string, unknown> | null = null;
  let pathsDir = projectDir;
  for (const { dir, co } of chain) {
    if (co.paths && typeof co.paths === "object") {
      pathsMap = co.paths;
      pathsDir = dir;
      break;
    }
  }
  // TS 4.1+: with no explicit baseUrl, path targets resolve relative to the defining config's dir.
  if (baseUrlAbs === null && pathsMap) baseUrlAbs = resolvePath(pathsDir);
  if (baseUrlAbs === null) return NO_ALIASES;

  const baseUrl = toPosix(relative(projectDir, baseUrlAbs)).replace(/\/+$/, "");
  const hasBaseUrl = explicitBaseUrl;

  const paths: Aliases["paths"] = [];
  if (pathsMap) {
    for (const [key, targets] of Object.entries(pathsMap)) {
      if (!Array.isArray(targets)) continue;
      paths.push({
        ...splitStar(key),
        targets: (targets as unknown[]).filter((t): t is string => typeof t === "string").map(splitStar),
      });
    }
  }
  return { baseUrl, hasBaseUrl, paths };
}

/** Join a projectDir-relative base with a relative path. */
function underBase(baseUrl: string, rel: string): string {
  return toPosix(baseUrl ? `${baseUrl}/${rel}` : rel);
}

function tryResolve(relPath: string, nodes: Set<string>): string | null {
  for (const base of resolveBases(relPath)) {
    for (const suffix of RESOLVE_SUFFIXES) {
      const candidate = toPosix(base + suffix);
      if (nodes.has(candidate)) return candidate;
    }
  }
  return null;
}

/** A workspace package discovered from a package.json `name` (monorepo). */
interface WorkspacePkg {
  dir: string; // projectDir-relative package root ("" === repo root)
  pkg: any; // parsed package.json
}

/** Collect string entry targets from a package.json `exports` value (flattens condition objects). */
function exportTargets(value: unknown, out: string[]): void {
  if (typeof value === "string") out.push(value);
  else if (value && typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) exportTargets(v, out);
  }
}

/** Workspace globs declared by the repo root (package.json `workspaces` or pnpm-workspace.yaml). */
function readWorkspaceGlobs(projectDir: string): string[] | null {
  try {
    const pkg = JSON.parse(readFileSync(join(projectDir, "package.json"), "utf8"));
    const ws = pkg?.workspaces;
    const globs = Array.isArray(ws) ? ws : Array.isArray(ws?.packages) ? ws.packages : null;
    if (globs) return (globs as unknown[]).filter((g): g is string => typeof g === "string");
  } catch {
    // no/invalid package.json
  }
  try {
    const doc = parseYaml(readFileSync(join(projectDir, "pnpm-workspace.yaml"), "utf8")) as {
      packages?: unknown;
    };
    if (Array.isArray(doc?.packages)) {
      return doc.packages.filter((g): g is string => typeof g === "string");
    }
  } catch {
    // no pnpm-workspace.yaml
  }
  return null;
}

/** Compile a workspace dir glob (`packages/*`, `apps/**`) to a RegExp over a POSIX dir path. */
function wsGlobToRe(glob: string): RegExp {
  const clean = glob.replace(/\/+$/, "");
  let re = "^";
  for (let i = 0; i < clean.length; i++) {
    if (clean.startsWith("**", i)) {
      re += ".*";
      i++;
      continue;
    }
    const c = clean[i] as string;
    re += c === "*" ? "[^/]*" : c.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`${re}$`);
}

/**
 * Map every workspace package `name` → its dir. Only package.json files whose dir
 * matches a declared workspace glob are indexed (plus the repo root); a repo with no
 * `workspaces` field indexes only its root package.json — so a `package.json` sitting
 * in fixtures/examples can no longer hijack a bare import by reusing a real package name.
 * On duplicate names, the shallowest dir wins.
 */
function loadWorkspaces(projectDir: string, files: string[]): Map<string, WorkspacePkg> {
  const globs = readWorkspaceGlobs(projectDir);
  const res = globs ? globs.filter((g) => !g.startsWith("!")).map(wsGlobToRe) : null;

  const map = new Map<string, WorkspacePkg>();
  const chosenDepth = new Map<string, number>();
  for (const rel of files) {
    if (rel !== "package.json" && !rel.endsWith("/package.json")) continue;
    const dir = rel === "package.json" ? "" : rel.slice(0, -"/package.json".length);
    // Non-root packages must match a declared workspace glob; with no workspaces
    // declaration, only the root package is a real package.
    if (dir !== "" && (!res || !res.some((re) => re.test(dir)))) continue;

    let pkg: any;
    try {
      pkg = JSON.parse(readFileSync(join(projectDir, rel), "utf8"));
    } catch {
      continue;
    }
    if (typeof pkg?.name !== "string" || !pkg.name) continue;

    const depth = dir === "" ? 0 : dir.split("/").length;
    const prev = chosenDepth.get(pkg.name);
    if (prev !== undefined && prev <= depth) continue; // keep the shallowest
    map.set(pkg.name, { dir, pkg });
    chosenDepth.set(pkg.name, depth);
  }
  return map;
}

/** Resolve a package's entry module: exports["."]/module/main/types, then src/index fallbacks. */
function resolveEntry(p: WorkspacePkg, nodes: Set<string>): string | null {
  const candidates: string[] = [];
  const ex = p.pkg.exports;
  exportTargets(ex && typeof ex === "object" && "." in ex ? ex["."] : ex, candidates);
  for (const field of ["module", "main", "types", "typings"]) {
    if (typeof p.pkg[field] === "string") candidates.push(p.pkg[field]);
  }
  for (const c of candidates) {
    const r = tryResolve(underBase(p.dir, c.replace(/^\.\//, "")), nodes);
    if (r) return r;
  }
  return tryResolve(underBase(p.dir, "src/index"), nodes) ?? tryResolve(underBase(p.dir, "index"), nodes);
}

/** Resolve a workspace import like "@repo/ui" or "@repo/ui/button" to a node. */
function resolveWorkspace(
  source: string,
  packages: Map<string, WorkspacePkg>,
  nodes: Set<string>,
): string | null {
  // Exact package import — direct lookup, no scan.
  const exact = packages.get(source);
  if (exact) return resolveEntry(exact, nodes);

  // Subpath import ("@scope/pkg/sub" or "pkg/sub"): an npm package name is at most
  // "@scope/pkg" (one slash) or "pkg" (none), so the package prefix is fixed-length —
  // derive it and look it up directly instead of scanning every package (O(1) per import).
  const slash = source.indexOf("/");
  if (slash < 0) return null;
  let pkgName: string;
  let sub: string;
  if (source.startsWith("@")) {
    const second = source.indexOf("/", slash + 1);
    if (second < 0) return null; // "@scope" with no package part
    pkgName = source.slice(0, second);
    sub = source.slice(second + 1);
  } else {
    pkgName = source.slice(0, slash);
    sub = source.slice(slash + 1);
  }
  const p = packages.get(pkgName);
  if (!p) return null;
  return tryResolve(underBase(p.dir, sub), nodes) ?? tryResolve(underBase(p.dir, `src/${sub}`), nodes);
}

/**
 * Resolve an import `source` from `fromFile` to a member of `nodes`: relative imports
 * against the importer's dir, then tsconfig path aliases (`@/*`), then workspace
 * packages (`@repo/ui` in a monorepo), then baseUrl-relative bare imports. Bare
 * package imports that match nothing return null.
 */
function resolveImport(
  fromFile: string,
  source: string,
  nodes: Set<string>,
  aliases: Aliases,
  packages: Map<string, WorkspacePkg>,
): string | null {
  // 1. relative
  if (source.startsWith(".")) {
    return tryResolve(toPosix(join(dirname(fromFile), source)), nodes);
  }
  // 2. tsconfig path aliases
  for (const p of aliases.paths) {
    let filled: string[] | null = null;
    if (p.star) {
      if (
        source.length >= p.pre.length + p.post.length &&
        source.startsWith(p.pre) &&
        source.endsWith(p.post)
      ) {
        const wildcard = source.slice(p.pre.length, source.length - p.post.length);
        filled = p.targets.map((t) => (t.star ? `${t.pre}${wildcard}${t.post}` : `${t.pre}${t.post}`));
      }
    } else if (source === p.pre) {
      filled = p.targets.map((t) => `${t.pre}${t.post}`);
    }
    for (const cand of filled ?? []) {
      const r = tryResolve(underBase(aliases.baseUrl, cand), nodes);
      if (r) return r;
    }
  }
  // 3. workspace packages (monorepo: "@repo/ui", "@repo/ui/button")
  const ws = resolveWorkspace(source, packages, nodes);
  if (ws) return ws;
  // 4. baseUrl-relative bare import (e.g. "src/foo" with baseUrl ".")
  if (aliases.hasBaseUrl) {
    const r = tryResolve(underBase(aliases.baseUrl, source), nodes);
    if (r) return r;
  }
  return null;
}

// Skip parsing files that are almost certainly generated, not architecture: over this
// size, or a minified/bundled basename. Parsing a multi-MB file in the WASM heap is slow
// and pollutes conventions/ranking with non-source.
const MAX_PARSE_BYTES = 1_500_000;
const GENERATED_BASENAME = /\.(min|bundle)\.[cm]?jsx?$/i;

function isParseable(projectDir: string, file: string): boolean {
  const base = file.split("/").pop() ?? file;
  if (GENERATED_BASENAME.test(base)) return false;
  try {
    return statSync(join(projectDir, file)).size <= MAX_PARSE_BYTES;
  } catch {
    return false;
  }
}

/** Read content and extract tags for every supported file. */
export async function buildGraph(projectDir: string, files: string[]): Promise<FileGraph> {
  const candidates = files.filter((f) => langForFile(f) !== null);
  const supported = candidates.filter((f) => isParseable(projectDir, f));
  const skippedFiles = candidates.length - supported.length;
  const nodeSet = new Set(supported);
  const aliases = loadAliases(projectDir);
  const packages = loadWorkspaces(projectDir, files);

  const tags = new Map<string, FileTags>();
  for (const file of supported) {
    const lang = langForFile(file)!;
    const code = await readFile(join(projectDir, file), "utf8");
    tags.set(file, await extractTags(code, lang));
  }

  // The directed import graph: resolved imports only.
  const importEdges = new Map<string, Set<string>>();
  const add = (from: string, to: string) => {
    if (from === to) return;
    let set = importEdges.get(from);
    if (!set) importEdges.set(from, (set = new Set()));
    set.add(to);
  };

  let total = 0;
  let resolved = 0;
  for (const file of supported) {
    for (const source of tags.get(file)!.imports) {
      total++;
      const target = resolveImport(file, source, nodeSet, aliases, packages);
      if (target) {
        resolved++;
        add(file, target);
      }
    }
  }

  return { files: supported, importEdges, tags, importStats: { total, resolved, skippedFiles } };
}
