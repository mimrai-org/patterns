import { search, CatalogUnavailableError, type CatalogEntry, type SearchOptions } from "../registry/catalog";
import { patternTitle } from "../core/metadata";
import { sanitizeInline } from "../core/sanitize";

/** Search the patterns.directory catalog and print refs ready for `patterns add`. */
export async function find(query: string, options: SearchOptions & { json?: boolean } = {}): Promise<void> {
  let results: CatalogEntry[];
  try {
    results = await search(query, options);
  } catch (err) {
    if (err instanceof CatalogUnavailableError) {
      console.error(err.message);
      process.exitCode = 1;
      return;
    }
    throw err;
  }

  if (!results.length) {
    // With no query the quoted-"" form reads like a bug; name the filters instead.
    const filtered = Object.values(options.filters ?? {}).some((values) => values && values.length > 0);
    console.log(!query && filtered ? "no patterns match the filters" : `no patterns found for "${query}"`);
    return;
  }

  if (options.json) {
    process.stdout.write(`${JSON.stringify({ data: results }, null, 2)}\n`);
    return;
  }

  for (const r of results) {
    const installs = r.installs != null ? ` · ${r.installs} installs` : "";
    const facets = [
      r.category,
      ...(r.targets ?? []),
      ...(r.languages ?? []),
      ...(r.frameworks ?? []),
      ...(r.runtimes ?? []),
    ]
      .filter((value, index, all): value is string => !!value && all.indexOf(value) === index)
      .map(sanitizeInline)
      .join(", ");
    const metadata = facets ? ` [${facets}]` : "";
    console.log(
      `${sanitizeInline(patternTitle(r))} (${sanitizeInline(r.name)})${metadata} — ` +
        `${sanitizeInline(r.description)}${installs}\n  ${sanitizeInline(r.ref)}`,
    );
  }
  console.log(`\ninstall one with: patterns add <ref>`);
}
