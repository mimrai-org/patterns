import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { INSTALL_DIR, ORIGIN_FILE, type Origin } from "../core/bundle";
import { isInside } from "../core/names";
import type { Pattern } from "../core/schema";
import { safeCopyFilter } from "./copy";

/**
 * Confine a pattern-name-derived path to the install dir. `name` is already
 * validated by the schema, but a bad `dest` must never reach `rmSync`/`cpSync`,
 * so we re-check the resolved path here (defense-in-depth).
 */
function assertUnderInstallDir(installBase: string, dest: string, name: string): void {
  if (resolve(dest) === resolve(installBase) || !isInside(installBase, dest)) {
    throw new Error(`refusing to write pattern with unsafe name "${name}"`);
  }
}

/**
 * Write a pattern's knowledge bundle into a target project — DESCRIPTIVE ONLY.
 * Copies the bundle to <project>/.patterns/<name>/ and never touches src/.
 *
 * Clean overwrite: any previous install of the same pattern is removed first, so
 * re-installs and `update` never leave orphaned files behind. Returns the install
 * path. Caller is responsible for recording the origin and (re)writing the router.
 */
export function materialize(pattern: Pattern, projectDir: string): string {
  const installBase = join(projectDir, INSTALL_DIR);
  const dest = join(installBase, pattern.manifest.name);
  assertUnderInstallDir(installBase, dest, pattern.manifest.name);
  mkdirSync(installBase, { recursive: true });
  rmSync(dest, { recursive: true, force: true });
  cpSync(pattern.root, dest, { recursive: true, filter: safeCopyFilter });
  return dest;
}

/** Record where a pattern was installed from, so `update` can re-resolve it. */
export function writeOrigin(name: string, origin: Origin, projectDir: string): void {
  const installBase = join(projectDir, INSTALL_DIR);
  assertUnderInstallDir(installBase, join(installBase, name), name);
  writeFileSync(join(installBase, name, ORIGIN_FILE), JSON.stringify(origin) + "\n", "utf8");
}
