import { existsSync, realpathSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { MANIFEST_FILE } from "../core/parse";
import { runProcess } from "../runtime/process";

/**
 * Infer the publish ref (`owner/repo` or `owner/repo/sub`) from the current git
 * repo, so `patterns publish` can be run with no argument from inside a pattern.
 * Owner/repo come from the `origin` remote; the sub-path is the location of the
 * pattern's `patterns.yaml` relative to the repo root.
 */
export async function detectRef(cwd = process.cwd()): Promise<string> {
  const root = await repoRoot(cwd);
  if (!root) {
    throw new Error("not inside a git repository — run from a pattern's repo or pass a ref explicitly");
  }

  const origin = await originUrl(cwd);
  if (!origin) {
    throw new Error(`no 'origin' remote on this repo — push it to GitHub or pass a ref explicitly`);
  }

  const ownerRepo = parseOriginUrl(origin);
  if (!ownerRepo) {
    throw new Error(`could not parse owner/repo from origin "${origin}" — pass a ref explicitly`);
  }

  const manifestDir = findManifestDir(cwd, root);
  if (!manifestDir) {
    throw new Error(`no ${MANIFEST_FILE} found in this repo — run from a pattern's directory or pass a ref explicitly`);
  }

  // `root` comes from git (canonical, symlinks resolved); canonicalize the manifest dir
  // too so `relative` is empty at the root rather than a "../private/..." mismatch on
  // platforms where the temp/home path is a symlink (e.g. macOS /var → /private/var).
  const sub = relative(root, realpathSync(manifestDir)).split(sep).join("/");
  return sub ? `${ownerRepo}/${sub}` : ownerRepo;
}

async function repoRoot(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await runProcess("git", ["-C", cwd, "rev-parse", "--show-toplevel"]);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function originUrl(cwd: string): Promise<string | null> {
  try {
    const { stdout } = await runProcess("git", ["-C", cwd, "remote", "get-url", "origin"]);
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Extract the install ref from any common remote URL form (https, ssh, scp-style),
 * preserving both the host (as a leading segment when it isn't github.com, so a
 * GitLab/other origin isn't silently attributed to GitHub) and every path segment
 * (so a nested path isn't truncated to the last two). Returns null if it can't find
 * at least `owner/repo`.
 *
 * Note: this keeps all path segments verbatim; disambiguating a GitLab subgroup
 * from a repo subdir is not something a remote URL alone can express, so hosts with
 * subgroups may need an explicit ref to `publish`.
 */
export function parseOriginUrl(url: string): string | null {
  const cleaned = url
    .trim()
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");

  // URL form first: scheme://[user@]host/owner/…/repo  (so "https" isn't read as a host)
  let m = cleaned.match(/^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/i);
  // scp-style: [user@]host:owner/…/repo
  if (!m) m = cleaned.match(/^(?:[^@]+@)?([^/:]+):(.+)$/);
  if (!m) return null;

  const host = m[1]!;
  const segments = m[2]!.split("/").filter(Boolean);
  if (segments.length < 2) return null;

  const path = segments.join("/");
  return host === "github.com" ? path : `${host}/${path}`;
}

/**
 * Walk up from `cwd` looking for the directory that holds patterns.yaml. Stops at
 * `stop` (e.g. the git root) when given, otherwise at the filesystem root. Exported
 * so `publish`'s scope guard can read the local bundle on the inferred-ref path.
 */
export function findManifestDir(cwd: string, stop?: string): string | null {
  let dir = cwd;
  while (true) {
    if (existsSync(join(dir, MANIFEST_FILE))) return dir;
    if (dir === stop) return null;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
