import { existsSync } from "node:fs";
import { patternTitle } from "../core/metadata";
import { sanitizeInline } from "../core/sanitize";
import type { Pattern } from "../core/schema";
import { type CatalogDetail, getCatalogPattern } from "../registry/catalog";
import { disposeClone, GitSource } from "../registry/git-source";

export type InspectSource = "auto" | "catalog" | "git";

async function fromGit(ref: string): Promise<{ pattern: Pattern; catalog: CatalogDetail | null; installRef: string }> {
  const pattern = await new GitSource().resolve(ref);
  return { pattern, catalog: null, installRef: pattern.sha && !ref.includes("#") ? `${ref}#${pattern.sha}` : ref };
}

async function fromCatalog(
  selector: string,
): Promise<{ pattern: Pattern; catalog: CatalogDetail; installRef: string }> {
  const byRef = selector.includes("/");
  const catalog = await getCatalogPattern(byRef ? { ref: selector } : { name: selector });
  if (!catalog) throw new Error(`pattern not found in catalog: ${selector}`);
  return fromCatalogDetail(catalog);
}

async function fromCatalogDetail(
  catalog: CatalogDetail,
): Promise<{ pattern: Pattern; catalog: CatalogDetail; installRef: string }> {
  const installRef = catalog.commit ? `${catalog.ref}#${catalog.commit}` : catalog.ref;
  const pattern = await new GitSource().resolve(installRef);
  return { pattern, catalog, installRef };
}

export async function inspectPattern(
  selector: string,
  options: { source?: InspectSource; json?: boolean } = {},
): Promise<void> {
  const source = options.source ?? "auto";
  let resolved: { pattern: Pattern; catalog: CatalogDetail | null; installRef: string };
  if (source === "git") resolved = await fromGit(selector);
  else if (source === "catalog") resolved = await fromCatalog(selector);
  else if (existsSync(selector) || selector.includes("#")) resolved = await fromGit(selector);
  else if (!selector.includes("/")) resolved = await fromCatalog(selector);
  else {
    const catalog = await getCatalogPattern({ ref: selector });
    resolved = catalog ? await fromCatalogDetail(catalog) : await fromGit(selector);
  }

  try {
    const { manifest } = resolved.pattern;
    if (options.json) {
      process.stdout.write(
        `${JSON.stringify({ source: resolved.catalog ? "catalog" : "git", installRef: resolved.installRef, catalog: resolved.catalog, manifest }, null, 2)}\n`,
      );
      return;
    }
    const line = (label: string, value: string): void => console.log(`${label.padEnd(12)}${sanitizeInline(value)}`);
    line("Pattern", `${patternTitle(manifest)} (${manifest.name})`);
    line("Version", manifest.version);
    line("Ref", resolved.installRef);
    line("Scope", manifest.scope);
    line("Category", manifest.category ?? "unknown");
    line("Targets", manifest.targets?.join(", ") || "agnostic/unknown");
    line("Languages", manifest.languages?.join(", ") || "agnostic/unknown");
    line("Frameworks", manifest.frameworks?.join(", ") || "independent/unknown");
    line("Runtimes", manifest.runtimes?.join(", ") || "agnostic/unknown");
    line("Tags", manifest.tags?.join(", ") || "none");
    line("Aliases", manifest.aliases?.join(", ") || "none");
    line(
      "Guides",
      `${manifest.structure.length} structure, ${manifest.rules.length} rules, ${manifest.recipes.length} recipes, ${manifest.adrs.length} decisions`,
    );
    line("Boundaries", String(manifest.boundaries.length));
    line("Isolations", String(manifest.isolations.length));
    console.log(`\n${sanitizeInline(manifest.description)}`);
    if (manifest.related?.length) {
      console.log("\nRelationships:");
      for (const related of manifest.related)
        console.log(`  ${related.relationship} ${related.pattern} — ${sanitizeInline(related.why)}`);
    }
    const richIndex = [
      ...manifest.structure.map((entry) => `  structure ${entry.path} — ${sanitizeInline(entry.is)}`),
      ...manifest.rules.map((entry) => `  rule ${entry.path} — ${sanitizeInline(entry.enforces)}`),
      ...manifest.recipes.map((entry) => `  recipe ${entry.path} — ${sanitizeInline(entry.when)}`),
      ...manifest.adrs.map((entry) => `  decision ${entry.path} — ${sanitizeInline(entry.decides)}`),
    ];
    if (richIndex.length) console.log(`\nRich index:\n${richIndex.join("\n")}`);
    if (manifest.boundaries.length) {
      console.log("\nBoundaries:");
      for (const rule of manifest.boundaries) console.log(`  ${rule.from} -> ${rule.to} — ${sanitizeInline(rule.why)}`);
    }
    if (manifest.isolations.length) {
      console.log("\nIsolations:");
      for (const rule of manifest.isolations) console.log(`  ${rule.within} — ${sanitizeInline(rule.why)}`);
    }
    console.log(`\nInstall: patterns add ${sanitizeInline(resolved.installRef)}`);
  } finally {
    disposeClone(resolved.pattern);
  }
}
