import { search, CatalogUnavailableError } from "../registry/catalog";
import { patternTitle } from "../core/metadata";
import { sanitizeInline } from "../core/sanitize";

/** Search the patterns.directory catalog and print refs ready for `patterns add`. */
export async function find(query: string): Promise<void> {
  let results;
  try {
    results = await search(query);
  } catch (err) {
    if (err instanceof CatalogUnavailableError) {
      console.error(err.message);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  if (!results.length) {
    console.log(`no patterns found for "${query}"`);
    return;
  }

  for (const r of results) {
    const installs = r.installs != null ? ` · ${r.installs} installs` : "";
    const facets = [r.category, ...(r.frameworks ?? []), ...(r.languages ?? [])]
      .filter((value, index, all): value is string => !!value && all.indexOf(value) === index)
      .join(", ");
    const metadata = facets ? ` [${facets}]` : "";
    console.log(
      `${sanitizeInline(patternTitle(r))} (${r.name})${metadata} — ` +
        `${sanitizeInline(r.description)}${installs}\n  ${r.ref}`,
    );
  }
  console.log(`\ninstall one with: patterns add <ref>`);
}
