import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve as resolvePath, sep } from "node:path";
import type { PatternSource } from "./source";
import { MANIFEST_FILE, parseManifest } from "../core/parse";
import type { Pattern } from "../core/schema";
import { runProcess } from "../runtime/process";

/**
 * A reference resolved to either a local directory or a remote git repo.
 *
 *   ./local/dir            existing local path → used directly
 *   owner/repo             github.com/owner/repo @ default branch, bundle at root
 *   owner/repo/sub/dir     bundle lives in a subdirectory
 *   owner/repo#v1.2.0      pin a branch, tag, or commit
 *   gitlab.com/owner/repo  non-github host (first segment containing a "." is the host)
 */
export type ParsedRef =
  | { kind: "local"; dir: string }
  | {
      kind: "git";
      host: string;
      owner: string;
      repo: string;
      subdir: string;
      gitRef?: string;
    };

const DEFAULT_HOST = "github.com";

/** Pure ref parser (no IO except the local-existence check). Exported for tests. */
export function parseRef(ref: string): ParsedRef {
  const trimmed = ref.trim();
  if (!trimmed) throw new Error("empty pattern ref");

  // Path-shaped values remain local even after their source disappears. Otherwise an
  // old `/tmp/acme/pattern` origin would be reinterpreted as GitHub owner/repo.
  const asPath = resolvePath(trimmed);
  const pathShaped = isAbsolute(trimmed) || /^\.{1,2}(?:[\\/]|$)/.test(trimmed) || /^[a-z]:[\\/]/i.test(trimmed);
  if (pathShaped || existsSync(asPath)) {
    if (!existsSync(asPath)) throw new Error(`local pattern path does not exist: ${asPath}`);
    return { kind: "local", dir: asPath };
  }

  const [locator, gitRef] = splitOnce(trimmed, "#");
  const segments = locator.split("/").filter(Boolean);

  // Leading segment with a dot is a host (github.com, gitlab.com, ...).
  const host = segments[0]?.includes(".") ? segments.shift()! : DEFAULT_HOST;
  const [owner, rawRepo, ...rest] = segments;

  if (!owner || !rawRepo) {
    throw new Error(`invalid pattern ref "${ref}" — expected owner/repo[/subdir][#ref] or a local path`);
  }

  // Normalize a trailing `.git` so it neither doubles in the clone URL nor leaks
  // into the index ref (`acme/repo.git` → `acme/repo`).
  const repo = rawRepo.replace(/\.git$/, "");
  if ([owner, repo, ...rest].some((segment) => segment === "." || segment === "..")) {
    throw new Error(`invalid pattern ref "${ref}" — path traversal is not allowed`);
  }
  return { kind: "git", host, owner, repo, subdir: rest.join("/"), gitRef };
}

/** Git-native resolution: patterns live in git repos, no backend. */
export class GitSource implements PatternSource {
  async resolve(ref: string): Promise<Pattern> {
    const parsed = parseRef(ref);
    if (parsed.kind === "local") return parseManifest(parsed.dir);

    // A ref beginning with "-" would be read by git as an option, not a value
    // (argument injection); reject before it reaches `--branch`/`checkout`.
    if (parsed.gitRef && parsed.gitRef.startsWith("-")) {
      throw new Error(`invalid git ref "${parsed.gitRef}"`);
    }

    const dest = mkdtempSync(join(tmpdir(), "patterns-clone-"));
    try {
      const url = `https://${parsed.host}/${parsed.owner}/${parsed.repo}.git`;
      await clone(url, parsed.gitRef, dest);

      // Capture the resolved commit before dropping .git, so `.origin` can pin it.
      const sha = await revParse(dest);

      // Drop git metadata so it is never copied into .patterns/ on materialize.
      rmSync(join(dest, ".git"), { recursive: true, force: true });

      const bundleDir = parsed.subdir ? join(dest, parsed.subdir) : dest;
      if (!existsSync(join(bundleDir, MANIFEST_FILE))) {
        // Monorepos keep bundles in subdirectories — point at the likely fix when
        // the user hasn't tried one yet.
        const hint = parsed.subdir
          ? ""
          : ` — if the pattern lives in a subdirectory, try ${parsed.owner}/${parsed.repo}/<subdir>`;
        throw new Error(
          `no ${MANIFEST_FILE} found at ${parsed.owner}/${parsed.repo}${parsed.subdir ? "/" + parsed.subdir : ""}${hint}`,
        );
      }
      const realDest = realpathSync(dest);
      const realBundle = realpathSync(bundleDir);
      const rel = relative(realDest, realBundle);
      if (rel.startsWith(`..${sep}`) || rel === ".." || isAbsolute(rel)) {
        throw new Error(`pattern subdirectory escapes the cloned repository: ${parsed.subdir}`);
      }
      // `tmpRoot` is the disposable clone; the caller removes it after materialize
      // copies the bundle out (see disposeClone), fixing the old tmpdir leak.
      return { ...parseManifest(bundleDir), sha, tmpRoot: dest };
    } catch (err) {
      rmSync(dest, { recursive: true, force: true });
      throw err;
    }
  }
}

/** Remove a resolved pattern's disposable clone dir (no-op for local installs). */
export function disposeClone(pattern: Pattern): void {
  if (pattern.tmpRoot) rmSync(pattern.tmpRoot, { recursive: true, force: true });
}

/**
 * The canonical index/discovery ref (`owner/repo[/subdir]`) derived from any ref
 * this source accepts — the single ref grammar used by `publish`/telemetry, so a
 * pinned ref (`owner/repo#v1`) and a non-GitHub host no longer produce a wrong or
 * skipped index key. Returns null for local paths (never index/ping those).
 */
export function toIndexRef(ref: string): string | null {
  let parsed: ParsedRef;
  try {
    parsed = parseRef(ref);
  } catch {
    return null;
  }
  if (parsed.kind !== "git") return null;
  if (parsed.host !== DEFAULT_HOST) return null;
  return parsed.subdir ? `${parsed.owner}/${parsed.repo}/${parsed.subdir}` : `${parsed.owner}/${parsed.repo}`;
}

/** Resolve the current commit SHA of a clone; undefined if git can't report it. */
async function revParse(dir: string): Promise<string | undefined> {
  try {
    const { stdout } = await runProcess("git", ["-C", dir, "rev-parse", "HEAD"]);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Env that makes git abort a stalled transfer instead of hanging forever: if the
 * download drops below ~1 KB/s for 30s, git errors out. `GIT_TERMINAL_PROMPT=0`
 * also stops it blocking on a credential prompt for a private/typo'd repo.
 */
const GIT_ENV = {
  GIT_TERMINAL_PROMPT: "0",
  GIT_HTTP_LOW_SPEED_LIMIT: "1000",
  GIT_HTTP_LOW_SPEED_TIME: "30",
};

/**
 * Shallow-clone the repo. When a ref is given we first try `--branch` (fast path
 * for branches/tags); if that fails the ref is likely a commit SHA, so we fall
 * back to a full clone + checkout.
 */
async function clone(url: string, gitRef: string | undefined, dest: string): Promise<void> {
  rmSync(dest, { recursive: true, force: true });
  const options = { env: GIT_ENV, timeoutMs: 60_000 };
  if (!gitRef) {
    try {
      await runProcess("git", ["clone", "--depth", "1", "--filter=blob:none", url, dest], options);
      return;
    } catch (err) {
      throw cloneError(url, err);
    }
  }

  mkdirSync(dest, { recursive: true });
  try {
    await runProcess("git", ["-C", dest, "init"], options);
    await runProcess("git", ["-C", dest, "remote", "add", "origin", url], options);
    try {
      await runProcess("git", ["-C", dest, "fetch", "--depth", "1", "origin", gitRef], options);
    } catch {
      // Bounded fallback for servers that do not advertise a raw commit SHA.
      await runProcess("git", ["-C", dest, "fetch", "--depth", "50", "origin"], options);
      await runProcess("git", ["-C", dest, "fetch", "--depth", "1", "origin", gitRef], options);
    }
    await runProcess("git", ["-C", dest, "checkout", "--detach", "FETCH_HEAD"], options);
  } catch (error) {
    throw cloneError(url, error);
  }
}

function cloneError(url: string, err: unknown): Error {
  const detail = err instanceof Error ? err.message : String(err);
  return new Error(`failed to fetch ${url}: ${detail}`);
}

function splitOnce(value: string, sep: string): [string, string | undefined] {
  const i = value.indexOf(sep);
  return i === -1 ? [value, undefined] : [value.slice(0, i), value.slice(i + sep.length)];
}
