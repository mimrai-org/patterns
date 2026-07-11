import { z } from "zod";
import { isLoopback, readJsonResponse } from "../runtime/http";

/**
 * Discovery client (ADR-0001): a thin client to the hosted search service at
 * patterns.directory. The CLI holds no index itself — relevance-ranked search
 * lives server-side, with installs only as a tie-breaker. The `ref` each
 * result carries feeds straight back into the git-native `add`.
 *
 * The base URL is overridable via PATTERNS_API_URL (mirrors skills.sh's
 * SKILLS_API_URL) — useful for private/internal catalogs and tests.
 */

export const DEFAULT_BASE = "https://www.patterns.directory";

export function apiBase(): string {
  const raw = (process.env.PATTERNS_API_URL || DEFAULT_BASE).replace(/\/+$/, "");
  const url = new URL(raw);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback(url))) {
    throw new Error("PATTERNS_API_URL must use HTTPS (HTTP is allowed only for loopback testing)");
  }
  return raw;
}

export interface CatalogEntry {
  name: string;
  title?: string;
  ref: string; // git ref to pass to `patterns add`
  version?: string;
  description: string;
  category?: string;
  targets?: string[];
  languages?: string[];
  frameworks?: string[];
  runtimes?: string[];
  tags?: string[];
  aliases?: string[];
  related?: Array<{
    pattern: string;
    relationship: "composes-with" | "complements" | "specializes" | "alternative-to";
    why: string;
  }>;
  stack: string[];
  installs?: number;
}

export interface CatalogDetail extends CatalogEntry {
  schemaVersion?: 1 | 2;
  commit?: string;
  owner?: string;
  ownerVerified?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SearchFilters {
  categories?: string[];
  targets?: string[];
  languages?: string[];
  frameworks?: string[];
  runtimes?: string[];
}

export interface SearchOptions {
  limit?: number;
  filters?: SearchFilters;
}

/** Raised when the catalog can't be reached or doesn't exist yet (vs. a genuine search failure). */
export class CatalogUnavailableError extends Error {}

// Tolerant of field naming: accept `ref` or `source`, and `data`/`patterns`/`skills` as the array key.
const entrySchema = z.object({
  name: z.string(),
  title: z.string().optional(),
  ref: z.string().optional(),
  source: z.string().optional(),
  version: z.string().optional(),
  description: z.string().default(""),
  category: z.string().optional(),
  targets: z.array(z.string()).optional(),
  languages: z.array(z.string()).optional(),
  frameworks: z.array(z.string()).optional(),
  runtimes: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  aliases: z.array(z.string()).optional(),
  related: z
    .array(
      z.object({
        pattern: z.string(),
        relationship: z.enum(["composes-with", "complements", "specializes", "alternative-to"]),
        why: z.string(),
      }),
    )
    .optional(),
  stack: z.array(z.string()).default([]),
  installs: z.number().optional(),
});
const responseSchema = z.object({
  data: z.array(entrySchema).optional(),
  patterns: z.array(entrySchema).optional(),
  skills: z.array(entrySchema).optional(),
});

const detailSchema = entrySchema.extend({
  schemaVersion: z.union([z.literal(1), z.literal(2)]).optional(),
  commit: z.string().optional(),
  owner: z.string().optional(),
  ownerVerified: z.boolean().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export async function getCatalogPattern(selector: { ref?: string; name?: string }): Promise<CatalogDetail | null> {
  if (!!selector.ref === !!selector.name) throw new Error("catalog detail requires exactly one of ref or name");
  const params = new URLSearchParams(selector.ref ? { ref: selector.ref } : { name: selector.name! });
  const response = await fetch(`${apiBase()}/api/patterns?${params}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`catalog detail failed: ${response.status} ${response.statusText}`);
  const body = z.object({ data: detailSchema }).parse(await readJsonResponse(response));
  const value = body.data;
  return { ...value, ref: value.ref ?? value.source ?? "", stack: value.stack } as CatalogDetail;
}

export async function search(query = "", options: SearchOptions | number = {}): Promise<CatalogEntry[]> {
  const normalized = typeof options === "number" ? { limit: options } : options;
  const limit = normalized.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50)
    throw new Error("search limit must be an integer from 1 to 50");
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  const mappings: Array<[keyof SearchFilters, string]> = [
    ["categories", "category"],
    ["targets", "target"],
    ["languages", "language"],
    ["frameworks", "framework"],
    ["runtimes", "runtime"],
  ];
  for (const [field, key] of mappings) {
    for (const value of normalized.filters?.[field] ?? []) params.append(key, value);
  }
  const url = `${apiBase()}/api/search?${params}`;

  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  } catch (err) {
    throw new CatalogUnavailableError(
      `could not reach catalog at ${apiBase()}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (res.status === 404) {
    throw new CatalogUnavailableError(`no catalog available yet (${url} returned 404)`);
  }
  if (!res.ok) {
    throw new Error(`catalog search failed: ${res.status} ${res.statusText}`);
  }

  const parsed = responseSchema.parse(await readJsonResponse(res));
  const rows = parsed.data ?? parsed.patterns ?? parsed.skills ?? [];

  return rows
    .map((r) => ({
      name: r.name,
      title: r.title,
      ref: r.ref ?? r.source ?? "",
      version: r.version,
      description: r.description,
      category: r.category,
      targets: r.targets,
      languages: r.languages,
      frameworks: r.frameworks,
      runtimes: r.runtimes,
      tags: r.tags,
      aliases: r.aliases,
      related: r.related,
      stack: r.stack,
      installs: r.installs,
    }))
    .filter((r) => r.ref); // preserve the server's relevance order
}
