import { existsSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { INSTALL_DIR } from "../core/bundle";
import { isInside, isSafeName } from "../core/names";

/**
 * Uninstall a pattern: delete its bundle under .patterns/. The caller should
 * re-run writeRouter afterwards so the router drops the removed entry.
 *
 * `name` is a raw CLI arg, so it is validated as a safe single segment and the
 * resolved dir is confined under .patterns/ before any `rmSync` — a `..` name
 * must never delete a directory outside the install dir.
 */
export function unmaterialize(name: string, projectDir: string): void {
  const installBase = join(projectDir, INSTALL_DIR);
  const dir = join(installBase, name);
  if (!isSafeName(name) || resolve(dir) === resolve(installBase) || !isInside(installBase, dir)) {
    throw new Error(`invalid pattern name "${name}"`);
  }
  if (!existsSync(dir)) {
    throw new Error(`pattern "${name}" is not installed`);
  }
  rmSync(dir, { recursive: true, force: true });
}
