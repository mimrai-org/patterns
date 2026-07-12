import { GitSource, disposeClone, parseRef, type ParsedRef } from "../registry/git-source";
import { validatePattern } from "../core/validate";
import { materialize } from "../artifact/materialize";
import { syncAgents } from "../artifact/router";
import { pingInstall } from "../registry/telemetry";
import { patternTitle } from "../core/metadata";
import { sanitizeInline } from "../core/sanitize";
import { confirmQuestion } from "../runtime/io";

/** Fetch a pattern from a git ref and materialize it into the current project (descriptive only). */
export async function add(ref: string, cwd = process.cwd(), opts: { yes?: boolean } = {}): Promise<void> {
  // The unpinned-ref gate only applies to remote refs: a local path cannot be pinned
  // with owner/repo#<tag|sha>, and its content is already under the user's control.
  const parsed = parseRef(ref);
  const needsPinGate = parsed.kind === "git" && !parsed.gitRef && !opts.yes;

  // In a non-interactive run nobody can answer the confirmation, and silently
  // installing a moving HEAD is worse than failing — refuse before the clone.
  if (parsed.kind === "git" && needsPinGate && !interactive()) {
    throw new Error(
      `refusing to install "${ref}" without a pin in a non-interactive session — ` +
        `pin with ${parsed.owner}/${parsed.repo}#<tag|sha> or pass --yes to accept the moving HEAD`,
    );
  }

  const source = new GitSource();
  const pattern = await source.resolve(ref);
  try {
    const title = sanitizeInline(patternTitle(pattern.manifest));
    const errors = validatePattern(pattern).filter((i) => i.level === "error");
    if (errors.length) {
      for (const e of errors) console.error(`✗ ${e.message}`);
      throw new Error(`pattern "${title}" (${pattern.manifest.name}) failed validation`);
    }

    // Installing a pattern lets a third party's prose become instructions your
    // agent follows — show where it came from, and confirm when the ref isn't
    // pinned to an immutable commit/tag (its content can change under you).
    console.log(`source:      ${provenance(parsed, pattern.sha)}`);
    console.log(`scope:       ${pattern.manifest.scope}`);
    console.log("note:        your coding agent will follow this pattern's rules when placing code.");
    if (needsPinGate && !(await confirmInstall(title, pattern.manifest.name))) {
      console.log("aborted");
      return;
    }

    const dest = materialize(
      pattern,
      cwd,
      { kind: parsed.kind, ref, sha: pattern.sha, resolvedAt: new Date().toISOString() },
      () => syncAgents(cwd),
    );
    console.log(`installed pattern "${title}" (${pattern.manifest.name}) → ${dest}`);

    // Best-effort popularity signal (ADR-0001); never for local paths, never blocks.
    if (parsed.kind !== "local") await pingInstall(ref);
  } finally {
    disposeClone(pattern);
  }
}

/** One-line provenance: `owner/repo@<short-sha>` (or the local dir), host-qualified when not GitHub. */
function provenance(parsed: ParsedRef, sha?: string): string {
  if (parsed.kind === "local") return `local ${parsed.dir}`;
  const host = parsed.host === "github.com" ? "" : `${parsed.host}/`;
  const pin = sha ? `@${sha.slice(0, 7)}` : parsed.gitRef ? `#${parsed.gitRef}` : " (default branch, unpinned)";
  return `${host}${parsed.owner}/${parsed.repo}${pin}`;
}

/** Whether we can actually ask the user something (both ends of the terminal are TTYs). */
function interactive(): boolean {
  return !!process.stdin.isTTY && !!process.stdout.isTTY;
}

/** Ask before installing an unpinned pattern (only reached on a TTY — CI refused earlier). */
async function confirmInstall(title: string, name: string): Promise<boolean> {
  return confirmQuestion(`Install "${title}" (${name}) from this unpinned ref and let your agent follow it?`);
}
