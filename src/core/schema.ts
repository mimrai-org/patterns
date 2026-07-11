import { z } from "zod";
import { isSafeName } from "./names";

/**
 * The patterns.yaml contract — the only structured file in a pattern.
 *
 * A single flat schema (ADR-0017): `name`, `version`, and `description` are
 * required; everything else — title, discovery facets, the rich index — is an
 * optional flat field. An empty array and an absent field mean the same thing:
 * unclassified. Unknown fields (including a residual `schemaVersion` from
 * older manifests) pass through so parse/serialize never destroys additive
 * metadata written by another tool.
 */

const TITLE_MAX = 100;
const FACET_MAX = 50;
const FACETS_MAX = 16;
const TAGS_MAX = 24;
const ALIASES_MAX = 12;
const ALIAS_MAX = 100;
const RELATED_MAX = 12;
const RELATED_WHY_MAX = 240;

/** Normalize loose author input to a stable, lowercase kebab-case discovery token. */
export function normalizeFacetToken(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\+/g, "-plus")
    .replace(/#/g, "-sharp")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export const facetTokenSchema = z
  .string()
  .min(1)
  .max(FACET_MAX)
  .transform(normalizeFacetToken)
  .refine((value) => value.length <= FACET_MAX, {
    message: `must normalize to at most ${FACET_MAX} characters`,
  })
  .refine((value) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value), {
    message: "must normalize to a non-empty kebab-case token",
  });

function uniqueArray<T extends z.ZodTypeAny>(
  item: T,
  max: number,
  label: string,
  key: (value: z.output<T>) => string = (value) => String(value).toLowerCase(),
) {
  return z
    .array(item)
    .max(max)
    .superRefine((values, ctx) => {
      const seen = new Set<string>();
      for (let index = 0; index < values.length; index++) {
        const normalized = key(values[index] as z.output<T>);
        if (seen.has(normalized)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [index],
            message: `${label} must contain unique values`,
          });
        }
        seen.add(normalized);
      }
    });
}

const titleSchema = z.string().trim().min(1).max(TITLE_MAX);
const aliasSchema = z.string().trim().min(1).max(ALIAS_MAX);
const facetArraySchema = uniqueArray(facetTokenSchema, FACETS_MAX, "facet array");
const tagsSchema = uniqueArray(facetTokenSchema, TAGS_MAX, "tags");
const aliasesSchema = uniqueArray(aliasSchema, ALIASES_MAX, "aliases");

export const relatedPatternSchema = z
  .object({
    pattern: z.string().trim().min(1).refine(isSafeName, "pattern must be a safe pattern name"),
    relationship: z.enum(["composes-with", "complements", "specializes", "alternative-to"]),
    why: z.string().trim().min(1).max(RELATED_WHY_MAX),
  })
  .passthrough();

export type RelatedPattern = z.infer<typeof relatedPatternSchema>;

const relatedSchema = uniqueArray(
  relatedPatternSchema,
  RELATED_MAX,
  "related",
  (value) => `${value.pattern}:${value.relationship}`,
);

/** A declared architecture boundary: a glob `from -> to` import that is forbidden. */
export const boundarySchema = z
  .object({
    from: z.string().min(1),
    to: z.string().min(1),
    why: z.string().min(1),
  })
  .passthrough();

export type BoundaryRule = z.infer<typeof boundarySchema>;

export const isolationSchema = z
  .object({
    within: z.string().min(1),
    why: z.string().trim().min(1).max(240),
  })
  .passthrough()
  .superRefine((value, ctx) => {
    const segments = value.within.split("/");
    if (
      segments.filter((segment) => segment === "*").length !== 1 ||
      segments.some((segment) => segment.includes("*") && segment !== "*" && segment !== "**")
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["within"],
        message: "must contain exactly one segment-level * identity capture; ** is allowed elsewhere",
      });
    }
  });

export type IsolationRule = z.infer<typeof isolationSchema>;

const baseShape = {
  name: z
    .string()
    .min(1)
    .refine(isSafeName, "name must be a safe path segment (letters, digits, . _ -; no '/' or '..')"),
  version: z.string().min(1),
  description: z.string().min(1),
  scope: z.enum(["internal", "shareable"]).default("internal"),

  // Free-form technology list. The typed facets (languages, frameworks,
  // runtimes) give each value an explicit meaning; stack stays as a loose bag.
  stack: z.array(z.string()).default([]),

  // Rich index — `path` plus a single routing summary per section.
  structure: z.array(z.object({ path: z.string().min(1), is: z.string().min(1) }).passthrough()).default([]),
  rules: z.array(z.object({ path: z.string().min(1), enforces: z.string().min(1) }).passthrough()).default([]),
  recipes: z.array(z.object({ path: z.string().min(1), when: z.string().min(1) }).passthrough()).default([]),
  adrs: z.array(z.object({ path: z.string().min(1), decides: z.string().min(1) }).passthrough()).default([]),
  boundaries: z.array(boundarySchema).default([]),
  isolations: z.array(isolationSchema).default([]),
};

const optionalDiscoveryShape = {
  title: titleSchema.optional(),
  category: facetTokenSchema.optional(),
  targets: facetArraySchema.optional(),
  languages: facetArraySchema.optional(),
  frameworks: facetArraySchema.optional(),
  runtimes: facetArraySchema.optional(),
  tags: tagsSchema.optional(),
  aliases: aliasesSchema.optional(),
  related: relatedSchema.optional(),
};

export const manifestSchema = z.object({ ...baseShape, ...optionalDiscoveryShape }).passthrough();

export type PatternManifest = z.infer<typeof manifestSchema>;
export type PatternScope = PatternManifest["scope"];

/** A pattern bundle resolved on disk: parsed patterns.yaml + the directory it lives in. */
export interface Pattern {
  manifest: PatternManifest;
  root: string;
  /** Commit SHA the ref resolved to (git installs only); enables SHA-pinned `.origin`. */
  sha?: string;
  /** Disposable clone dir to remove after materialize (git installs only). */
  tmpRoot?: string;
}
