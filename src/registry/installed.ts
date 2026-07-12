import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INSTALL_DIR, ORIGIN_FILE, type Origin } from "../core/bundle";
import { parseManifest } from "../core/parse";
import type { PatternManifest } from "../core/schema";

export interface InstalledPattern {
  name: string;
  version: string;
  manifest: PatternManifest;
  path: string;
  /** Where this pattern was installed from; undefined for installs predating origin tracking. */
  origin?: Origin;
}

/** List the patterns installed under <project>/.patterns. */
export function listInstalled(projectDir: string): InstalledPattern[] {
  const base = join(projectDir, INSTALL_DIR);
  if (!existsSync(base)) return [];

  const out: InstalledPattern[] = [];
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join(base, entry.name);
    try {
      const { manifest } = parseManifest(dir);
      out.push({ name: manifest.name, version: manifest.version, manifest, path: dir, origin: readOrigin(dir) });
    } catch {
      // skip directories without a valid patterns.yaml
    }
  }
  return out;
}

function readOrigin(dir: string): Origin | undefined {
  const file = join(dir, ORIGIN_FILE);
  if (!existsSync(file)) return undefined;
  const value = readFileSync(file, "utf8").trim();
  if (!value) return undefined;
  // Current format is JSON; older installs wrote a bare ref string.
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed.ref === "string") {
      const kind = parsed.kind === "local" || parsed.kind === "git" ? parsed.kind : undefined;
      return {
        ref: parsed.ref,
        sha: typeof parsed.sha === "string" ? parsed.sha : undefined,
        resolvedAt: typeof parsed.resolvedAt === "string" ? parsed.resolvedAt : undefined,
        kind,
      };
    }
  } catch {
    // fall through to legacy plain-text ref
  }
  return { ref: value };
}
