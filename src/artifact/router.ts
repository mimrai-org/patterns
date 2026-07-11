import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  AGENT_FILES,
  CONSUME_SKILL,
  INSTALL_DIR,
  MARKER_END,
  MARKER_START,
  SKILL_INSTALL_DIR,
} from "../core/bundle";
import { sanitizeInline } from "../core/sanitize";
import { patternTitle } from "../core/metadata";
import { listInstalled, type InstalledPattern } from "../registry/installed";
import { installConsumeSkill } from "./skill";

/** Cursor needs frontmatter to know when to apply a rule; we own this file, so we set it. */
const CURSOR_FRONTMATTER = [
  "---",
  "description: Architecture patterns installed in this repo — follow them before placing code",
  "alwaysApply: true",
  "---",
  "",
  "",
].join("\n");

/**
 * Build the managed block: a SELF-CONTAINED, harness-agnostic protocol. The block is
 * written into every agent-instruction file (AGENTS.md, CLAUDE.md, the Cursor rule, the
 * Copilot instructions), and only Claude Code auto-loads the `.claude/skills/consume`
 * skill — so the block must be actionable on its own for Cursor/Copilot. It carries a
 * compact inline protocol plus a pointer to the fuller skill for the harness that has
 * it. The pattern `description` is untrusted (fetched bundle) so it is sanitized to a
 * single safe line before interpolation.
 */
function buildBlock(installed: InstalledPattern[]): string {
  const skillPath = `${SKILL_INSTALL_DIR}/${CONSUME_SKILL}/SKILL.md`;
  const patterns = installed.length
    ? installed.map(
        (p) =>
          `- **${sanitizeInline(patternTitle(p.manifest))}** (\`${p.name}\`) — ` +
          `${sanitizeInline(p.manifest.description)} (\`${INSTALL_DIR}/${p.name}/patterns.yaml\`)`,
      )
    : ["- (none yet — add one with `patterns add <ref>`)"];

  return [
    MARKER_START,
    "# Project patterns",
    "",
    `This repo uses architecture patterns installed under \`${INSTALL_DIR}/\`. Before placing or`,
    "writing code in an area a pattern covers, follow it:",
    "",
    `1. Read the relevant \`${INSTALL_DIR}/<name>/patterns.yaml\` first — a small index of what`,
    "   goes where and the forbidden import `boundaries`.",
    "2. Open only the `structure/`, `rules/`, or `recipes/` doc your task needs — not the whole bundle.",
    "3. Place code where the pattern says and never add an import a `boundaries` rule forbids.",
    "",
    "Then run `patterns check` to verify no boundary is violated. Never hand-edit files under",
    `\`${INSTALL_DIR}/\` — refresh them with \`patterns update\`. (Claude Code: fuller protocol in \`${skillPath}\`.)`,
    "",
    "Installed patterns:",
    ...patterns,
    MARKER_END,
  ].join("\n");
}

/**
 * (Re)write the managed block in `file`, always converging to exactly one clean block
 * while never deleting content outside it:
 *
 * - a well-formed block (START then a following END) → replace only that span; content
 *   before and after is preserved verbatim;
 * - a file with no markers → append the block (existing content kept);
 * - a missing/empty file → create it (with `createPrefix`, e.g. Cursor frontmatter);
 * - two or more well-formed blocks → collapse everything from the FIRST START to the
 *   LAST END into one block, so accidental duplicates are healed instead of only the
 *   first being rewritten (which would leave the rest to accrete).
 * - an orphan START (no END after it — a truncated/merge-mangled block) → reclaim from
 *   the START to EOF and re-close it, so we self-heal to one block instead of appending
 *   a duplicate (which a later run could splice across, eating user content).
 *
 * The END is required to sit *after* the START, so a stray END before our block is
 * never paired with it. Parent directories are created.
 */
function upsertManagedBlock(file: string, block: string, createPrefix: string): void {
  let existing = "";
  try {
    existing = readFileSync(file, "utf8");
  } catch {
    existing = "";
  }

  const start = existing.indexOf(MARKER_START);
  // An END only counts if one exists after START; then take the LAST so multiple
  // blocks between first-START and last-END collapse into the single fresh block.
  const end = start !== -1 && existing.indexOf(MARKER_END, start) !== -1 ? existing.lastIndexOf(MARKER_END) : -1;
  let next: string;
  if (start !== -1 && end !== -1) {
    next = existing.slice(0, start) + block + existing.slice(end + MARKER_END.length);
  } else if (start !== -1) {
    console.error(`⚠ ${file}: repaired a malformed patterns block (missing end marker)`);
    next = existing.slice(0, start) + block;
  } else if (existing.trim()) {
    next = `${existing.replace(/\n*$/, "")}\n\n${block}`;
  } else {
    next = createPrefix + block;
  }

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${next.replace(/\n*$/, "")}\n`, "utf8");
}

/**
 * (Re)write the router block into every agent-instruction file (AGENTS.md, CLAUDE.md,
 * Cursor rule, Copilot instructions). Idempotent and driven off listInstalled, so it
 * self-heals on every add/update/remove rather than appending duplicates. Returns the
 * relative paths written.
 */
export function writeRouter(projectDir: string): string[] {
  const block = buildBlock(listInstalled(projectDir));
  const written: string[] = [];
  for (const rel of AGENT_FILES) {
    upsertManagedBlock(join(projectDir, rel), block, rel.endsWith(".mdc") ? CURSOR_FRONTMATTER : "");
    written.push(rel);
  }
  return written;
}

/**
 * The full agent-integration step: install the consume skill and (re)write the router
 * block across all formats. Run by add/update/remove (so a repo's integration stays in
 * sync with what's installed) and by the `sync` command / skill.sh on its own.
 */
export function syncAgents(projectDir: string): { skill: string | null; files: string[] } {
  const skill = installConsumeSkill(projectDir);
  const files = writeRouter(projectDir);
  return { skill, files };
}
