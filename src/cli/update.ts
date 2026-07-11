import { GitSource, disposeClone } from "../registry/git-source";
import { validatePattern } from "../core/validate";
import { materialize } from "../artifact/materialize";
import { syncAgents } from "../artifact/router";
import { listInstalled, type InstalledPattern } from "../registry/installed";
import { patternTitle } from "../core/metadata";
import { sanitizeInline } from "../core/sanitize";
import type { Pattern } from "../core/schema";

/**
 * Refresh installed pattern(s) by re-resolving the ref each was installed from
 * (recorded in the `.origin` sidecar by `add`) and re-materializing. With no
 * name, updates every installed pattern.
 *
 * Exit code: a run that leaves at least one requested target unresolved is a
 * failure — 1 when a named target fails, or when a bulk update updates nothing
 * because every target failed. A CI `patterns update` can then be trusted.
 */
export async function update(name: string | undefined, cwd = process.cwd()): Promise<void> {
  const installed = listInstalled(cwd);
  const targets = name ? installed.filter((p) => p.name === name) : installed;

  if (name && targets.length === 0) {
    throw new Error(`pattern "${name}" is not installed`);
  }
  if (targets.length === 0) {
    console.log("no patterns installed");
    return;
  }

  const source = new GitSource();
  let failed = false;

  for (const target of targets) {
    const ref = target.origin?.ref;
    if (!ref) {
      console.error(`⚠ ${identity(target)}: no recorded origin — re-add it to enable updates`);
      failed = true;
      continue;
    }

    let fresh: Pattern;
    try {
      fresh = await source.resolve(ref);
    } catch (err) {
      console.error(`⚠ ${identity(target)}: ${err instanceof Error ? err.message : String(err)}`);
      failed = true;
      continue;
    }

    try {
      if (fresh.manifest.name !== target.name) {
        console.error(
          `⚠ ${identity(target)}: resolved manifest changed its immutable name to ` +
            `"${fresh.manifest.name}" — publish it as a new pattern instead`,
        );
        failed = true;
        continue;
      }

      const errors = validatePattern(fresh).filter((i) => i.level === "error");
      if (errors.length) {
        for (const e of errors) console.error(`✗ ${identity(target)}: ${e.message}`);
        console.error(`⚠ ${identity(target)}: skipped — resolved pattern failed validation`);
        failed = true;
        continue;
      }

      materialize(
        fresh,
        cwd,
        { kind: target.origin?.kind, ref, sha: fresh.sha, resolvedAt: new Date().toISOString() },
        () => syncAgents(cwd),
      );
      console.log(changeLine(target, fresh.manifest.version, fresh.sha));
    } finally {
      disposeClone(fresh);
    }
  }

  if (failed) process.exitCode = 1;
}

function changeLine(prev: InstalledPattern, nextVersion: string, nextSha?: string): string {
  const pin = nextSha ? ` @${nextSha.slice(0, 7)}` : "";
  const unchanged = prev.version === nextVersion && (!nextSha || prev.origin?.sha === nextSha);
  return unchanged
    ? `${identity(prev)} up to date (${nextVersion})${pin}`
    : `${identity(prev)} ${prev.version} → ${nextVersion}${pin}`;
}

function identity(pattern: InstalledPattern): string {
  return `"${sanitizeInline(patternTitle(pattern.manifest))}" (${pattern.name})`;
}
