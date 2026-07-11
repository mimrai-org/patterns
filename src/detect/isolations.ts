import type { IsolationRule } from "../core/schema";
import type { FileGraph } from "../scanner/types";
import type { Incongruity } from "./types";

function escapeRegExp(value: string): string {
  return value.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
}

function compileWithin(within: string): RegExp {
  const segments = within.split("/");
  const body = segments
    .map((segment) => {
      if (segment === "*") return "([^/]+)";
      if (segment === "**") return ".*";
      return escapeRegExp(segment);
    })
    .join("/");
  return new RegExp(`^${body}$`);
}

/** Find imports crossing between distinct sibling identities captured by `within`. */
export function findIsolationViolations(graph: FileGraph, rules: IsolationRule[]): Incongruity[] {
  const compiled = rules.map((rule) => ({ rule, matcher: compileWithin(rule.within) }));
  const violations: Incongruity[] = [];
  for (const [from, targets] of graph.importEdges) {
    for (const { rule, matcher } of compiled) {
      const fromIdentity = matcher.exec(from)?.[1];
      if (!fromIdentity) continue;
      for (const to of targets) {
        const toIdentity = matcher.exec(to)?.[1];
        if (!toIdentity || toIdentity === fromIdentity) continue;
        violations.push({
          kind: "isolation-violation",
          confidence: 1,
          files: [from, to],
          message: `isolation violation: ${from} -> ${to} (${fromIdentity} must not import ${toIdentity}: ${rule.why})`,
          evidence: { within: rule.within, fromIdentity, toIdentity, why: rule.why },
        });
      }
    }
  }
  return violations.sort((a, b) => a.files.join(" ").localeCompare(b.files.join(" ")));
}
