import { findBoundaryViolations } from "../detect/declared";
import { findIsolationViolations } from "../detect/isolations";
import { listInstalled } from "../registry/installed";
import { buildGraph } from "../scanner/graph";
import { assertProjectDir, isTestFile, listFiles } from "../scanner/inventory";
import { boolFlag, firstPositional, listFlag, parseArgs } from "./args";

/**
 * `check` — the consumer-side enforcement loop. Unions the declared `boundaries`
 * of every installed pattern (each `.patterns/<name>/patterns.yaml`) and checks them
 * against the repo's real import graph, exiting non-zero on any violation so it gates a
 * pre-commit hook or CI. This is what makes an installed pattern's boundaries a
 * verifiable contract in the repo that consumed it, not just prose the agent is
 * asked to honor. Deterministic, LLM-free (ADR-0003).
 *
 * Options: `--include-tests`, `--skip <dirs>`, `--test-dir <dirs>`.
 */
export async function check(args: string[] = []): Promise<boolean> {
  const p = parseArgs(args, { booleans: ["include-tests"] });
  const dir = firstPositional(p) ?? process.cwd();
  assertProjectDir(dir);

  const installed = listInstalled(dir);
  const rules = installed.flatMap((i) => i.manifest.boundaries);
  const isolations = installed.flatMap((i) => i.manifest.isolations);
  if (!rules.length && !isolations.length) {
    console.log(
      installed.length
        ? "no import boundaries declared by installed patterns — nothing to check"
        : "no patterns installed — nothing to check",
    );
    return true;
  }

  const all = listFiles(dir, { skip: listFlag(p, "skip") });
  const files = boolFlag(p, "include-tests") ? all : all.filter((f) => !isTestFile(f, listFlag(p, "test-dir")));
  const graph = await buildGraph(dir, files);
  const violations = [...findBoundaryViolations(graph, rules), ...findIsolationViolations(graph, isolations)];

  const totalRules = rules.length + isolations.length;
  const rulesN = `${totalRules} rule${totalRules === 1 ? "" : "s"}`;
  const patternsN = `${installed.length} pattern${installed.length === 1 ? "" : "s"}`;
  if (!violations.length) {
    console.log(`✓ no boundary violations (${rulesN} from ${patternsN})`);
    return true;
  }

  console.error(
    `✗ ${violations.length} boundary violation${violations.length === 1 ? "" : "s"} (${rulesN} from ${patternsN}):`,
  );
  for (const v of violations) console.error(`  ${v.message}`);
  return false;
}
