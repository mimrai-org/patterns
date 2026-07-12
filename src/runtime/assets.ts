import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Locate an asset in both source (`src/...`) and packed (`dist/...`) layouts. */
export function packageAsset(...segments: string[]): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const roots = [join(here, "../.."), join(here, "..")];
  for (const root of roots) {
    const candidate = join(root, ...segments);
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

export function packageVersion(): string {
  const file = packageAsset("package.json");
  if (!file) return "0.0.0-unknown";
  const value = JSON.parse(readFileSync(file, "utf8")) as { version?: unknown };
  return typeof value.version === "string" ? value.version : "0.0.0-unknown";
}
