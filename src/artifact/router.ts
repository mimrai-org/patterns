import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AGENT_FILES, CONSUME_SKILL, INSTALL_DIR, MARKER_END, MARKER_START, SKILL_INSTALL_DIR } from "../core/bundle";
import { sanitizeInline } from "../core/sanitize";
import { patternTitle } from "../core/metadata";
import { listInstalled, type InstalledPattern } from "../registry/installed";
import { installConsumeSkill } from "./skill";
import { writeFilesAtomically, type ManagedWrite } from "./mutation";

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
function managedBlockContent(file: string, block: string, createPrefix: string): string {
  let existing = "";
  try {
    existing = readFileSync(file, "utf8");
  } catch {
    existing = "";
  }

  let next: string;
  if (existing.includes(MARKER_START) || existing.includes(MARKER_END)) {
    let cursor = 0;
    let output = "";
    let inserted = false;
    while (cursor < existing.length) {
      const start = existing.indexOf(MARKER_START, cursor);
      const strayEnd = existing.indexOf(MARKER_END, cursor);
      if (start === -1) {
        if (strayEnd !== -1) throw new Error(`${file}: orphan ${MARKER_END} marker; repair it manually`);
        output += existing.slice(cursor);
        break;
      }
      if (strayEnd !== -1 && strayEnd < start) {
        throw new Error(`${file}: orphan ${MARKER_END} marker; repair it manually`);
      }
      const end = existing.indexOf(MARKER_END, start + MARKER_START.length);
      if (end === -1) throw new Error(`${file}: orphan ${MARKER_START} marker; repair it manually`);
      output += existing.slice(cursor, start);
      if (!inserted) {
        output += block;
        inserted = true;
      }
      cursor = end + MARKER_END.length;
    }
    next = output;
  } else if (existing.trim()) {
    next = `${existing.replace(/\n*$/, "")}\n\n${block}`;
  } else {
    next = createPrefix + block;
  }
  return `${next.replace(/\n*$/, "")}\n`;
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
  const writes: ManagedWrite[] = [];
  for (const rel of AGENT_FILES) {
    const file = join(projectDir, rel);
    writes.push({ file, content: managedBlockContent(file, block, rel.endsWith(".mdc") ? CURSOR_FRONTMATTER : "") });
    written.push(rel);
  }
  writeFilesAtomically(projectDir, writes);
  return written;
}

/**
 * The full agent-integration step: install the consume skill and (re)write the router
 * block across all formats. Run by add/update/remove (so a repo's integration stays in
 * sync with what's installed) and by the `sync` command / skill.sh on its own.
 */
export function syncAgents(projectDir: string): { skill: string; files: string[] } {
  const skill = installConsumeSkill(projectDir);
  const files = writeRouter(projectDir);
  return { skill, files };
}
