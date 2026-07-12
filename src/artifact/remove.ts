import { existsSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { INSTALL_DIR } from "../core/bundle";
import { isInside, isSafeName } from "../core/names";
import { assertManagedPath } from "./mutation";

/**
 * Uninstall a pattern: delete its bundle under .patterns/. The caller should
 * re-run writeRouter afterwards so the router drops the removed entry.
 *
 * `name` is a raw CLI arg, so it is validated as a safe single segment and the
 * resolved dir is confined under .patterns/ before any `rmSync` — a `..` name
 * must never delete a directory outside the install dir.
 */
export function unmaterialize(name: string, projectDir: string): void {
  unmaterializeTransaction(name, projectDir, () => {});
}

/** Hide an installed bundle, run dependent rewrites, and restore it if they fail. */
export function unmaterializeTransaction(name: string, projectDir: string, afterRemove: () => void): void {
  const installBase = join(projectDir, INSTALL_DIR);
  const dir = join(installBase, name);
  if (!isSafeName(name) || resolve(dir) === resolve(installBase) || !isInside(installBase, dir)) {
    throw new Error(`invalid pattern name "${name}"`);
  }
  if (!existsSync(dir)) {
    throw new Error(`pattern "${name}" is not installed`);
  }
  assertManagedPath(projectDir, dir);
  const workspace = mkdtempSync(join(installBase, ".patterns-remove-"));
  const backup = join(workspace, "backup");
  renameSync(dir, backup);
  try {
    afterRemove();
  } catch (error) {
    renameSync(backup, dir);
    throw error;
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}
