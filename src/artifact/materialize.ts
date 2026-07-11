import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { INSTALL_DIR, ORIGIN_FILE, type Origin } from "../core/bundle";
import type { Pattern } from "../core/schema";
import { assertBundleBudget } from "../core/limits";
import { isSafeName } from "../core/names";
import { safeCopyFilter } from "./copy";
import { assertManagedPath, replaceDirectoryAtomically } from "./mutation";

/**
 * Confine a pattern-name-derived path to the install dir. `name` is already
 * validated by the schema, but a bad `dest` must never reach `rmSync`/`cpSync`,
 * so we re-check the resolved path here (defense-in-depth).
 */
/**
 * Write a pattern's knowledge bundle into a target project — DESCRIPTIVE ONLY.
 * Copies the bundle to <project>/.patterns/<name>/ and never touches src/.
 *
 * Clean overwrite: any previous install of the same pattern is removed first, so
 * re-installs and `update` never leave orphaned files behind. Returns the install
 * path. Caller is responsible for recording the origin and (re)writing the router.
 */
export function materialize(pattern: Pattern, projectDir: string, origin?: Origin, afterCommit?: () => void): string {
  const installBase = join(projectDir, INSTALL_DIR);
  const dest = join(installBase, pattern.manifest.name);
  assertBundleBudget(pattern.root);
  replaceDirectoryAtomically(
    pattern.root,
    dest,
    projectDir,
    (source) => safeCopyFilter(source),
    (staged) => {
      if (origin) writeFileSync(join(staged, ORIGIN_FILE), `${JSON.stringify(origin)}\n`, "utf8");
    },
    afterCommit,
  );
  return dest;
}

/** Record where a pattern was installed from, so `update` can re-resolve it. */
export function writeOrigin(name: string, origin: Origin, projectDir: string): void {
  if (!isSafeName(name)) throw new Error(`unsafe name "${name}"`);
  const installBase = join(projectDir, INSTALL_DIR);
  const file = join(installBase, name, ORIGIN_FILE);
  assertManagedPath(projectDir, file);
  writeFileSync(file, `${JSON.stringify(origin)}\n`, "utf8");
}
