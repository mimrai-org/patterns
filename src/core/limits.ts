import { lstatSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export const MAX_MANIFEST_BYTES = 256 * 1024;
export const MAX_BUNDLE_BYTES = 50 * 1024 * 1024;
export const MAX_BUNDLE_ENTRIES = 5_000;

export function assertFileSize(file: string, maximum: number, label: string): void {
  const size = statSync(file).size;
  if (size > maximum) throw new Error(`${label} exceeds ${maximum} bytes`);
}

export function assertBundleBudget(root: string): void {
  let entries = 0;
  let bytes = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      const stat = lstatSync(path);
      if (stat.isSymbolicLink()) continue;
      entries++;
      if (entries > MAX_BUNDLE_ENTRIES) throw new Error(`pattern bundle exceeds ${MAX_BUNDLE_ENTRIES} entries`);
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) {
        bytes += stat.size;
        if (bytes > MAX_BUNDLE_BYTES) throw new Error(`pattern bundle exceeds ${MAX_BUNDLE_BYTES} bytes`);
      }
    }
  };
  walk(root);
}
