import { isAbsolute, relative, resolve } from "node:path";

/**
 * A pattern name safe to use as a single filesystem path segment. A pattern's
 * `name` decides where its bundle is written (`.patterns/<name>/`) and deleted,
 * and it comes from an untrusted manifest (or a raw CLI arg), so it must never
 * be able to escape that directory. Letters, digits, `.`, `_`, `-`; must start
 * alphanumeric; `..` is rejected separately (the class alone would allow `a..b`).
 */
export const SAFE_NAME = /^[a-z0-9][a-z0-9._-]*$/i;

/** True if `name` is a single, safe path segment (no separators, no traversal). */
export function isSafeName(name: string): boolean {
  return SAFE_NAME.test(name) && !name.includes("..");
}

/**
 * True if `child` resolves to a path at or inside `parent`. Both are resolved to
 * absolute paths first, so `..` segments can't slip a write/delete outside the
 * intended directory (defense-in-depth behind {@link isSafeName}).
 */
export function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}
