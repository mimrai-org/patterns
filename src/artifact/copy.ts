import { lstatSync } from "node:fs";
import { basename } from "node:path";

/**
 * `cpSync` filter for materializing a third-party bundle into a project.
 *
 * - Skips symlinks (cpSync copies them verbatim by default; a malicious bundle
 *   could plant `link -> /etc/passwd` or `-> ../../secret` inside `.patterns/`).
 *   We omit rather than dereference — dereferencing would copy the target in.
 * - Skips VCS/dependency dirs so a local `add ./dir` never embeds a `.git` repo
 *   (or a `node_modules`) into the consumer project.
 */
export function safeCopyFilter(src: string): boolean {
  const name = basename(src);
  if (name === ".git" || name === "node_modules") return false;
  return !lstatSync(src).isSymbolicLink();
}
