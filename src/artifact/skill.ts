import { existsSync } from "node:fs";
import { join } from "node:path";
import { CONSUME_SKILL, SKILL_INSTALL_DIR } from "../core/bundle";
import { safeCopyFilter } from "./copy";
import { packageAsset } from "../runtime/assets";
import { replaceDirectoryAtomically } from "./mutation";

/** Absolute path to the consume skill that ships with this tool. */
function consumeSkillSource(): string {
  return packageAsset("skills", CONSUME_SKILL) ?? "";
}

/**
 * Install the consume skill into a target repo at `.claude/skills/<consume>/`, so any
 * agent harness that auto-discovers project skills picks it up. DESCRIPTIVE ONLY, like
 * the rest of the artifact layer — it never touches src/.
 *
 * Clean overwrite, so a re-install (or `update`) always carries the latest skill.
 * Returns the install path. A missing source is a broken CLI package and fails the
 * surrounding transaction instead of silently leaving agents without guidance.
 */
export function installConsumeSkill(projectDir: string): string {
  const src = consumeSkillSource();
  if (!existsSync(src)) throw new Error("the packaged consume skill could not be found; reinstall @mimrai/patterns");
  const dest = join(projectDir, SKILL_INSTALL_DIR, CONSUME_SKILL);
  replaceDirectoryAtomically(src, dest, projectDir, (source) => safeCopyFilter(source));
  return dest;
}
