/**
 * Layer-boundary detector for Fase 2 (`detect`). Given the intended layering,
 * walks the file graph and flags edges that cross layers the wrong way:
 * back-edges (inner depends on outer) and skip-edges (jumps too many layers).
 * Deterministic; every finding is scored, never auto-fixed.
 */
import type { FileGraph } from "../scanner/types";
import { DEFAULT_LAYER_MODEL, type LayerModel } from "./layers";
import type { Incongruity, IntendedPattern } from "./types";

/** Tunables for boundary detection (defaults match the historical behaviour). */
export interface BoundaryOptions {
  model?: LayerModel; // layer vocabulary (default: backend/DDD)
  maxLayerSkip?: number; // allowed inward distance before an edge "skips a layer" (default 1)
}

/**
 * Edges that violate the intended layering. Only edges whose endpoints both map
 * to a layer present in `intended.layering.layers` are considered; how each
 * endpoint matched (suffix vs. dir segment) drives the confidence. Returns []
 * when there is no detected layering (empty-test protection).
 */
export function findLayerViolations(
  graph: FileGraph,
  intended: IntendedPattern,
  opts: BoundaryOptions = {},
): Incongruity[] {
  if (intended.layering === null) return [];
  const model = opts.model ?? DEFAULT_LAYER_MODEL;
  const maxSkip = opts.maxLayerSkip ?? 1;
  // Rank by COMPRESSED POSITION among the distinct canonical ranks present, not raw
  // canonical rank — so controller→repository in a 2-layer repo (no service) is distance
  // 1 (OK), not a phantom "skips a layer". Keying on the canonical rank (via the file's
  // layer keyword) means synonyms of one layer (service/facade) share a position and
  // can't fabricate a back-edge. A real skip needs ≥3 distinct layers with one jumped.
  const compressed = new Map(intended.layering.ranks.map((r, i) => [r, i] as const));
  const posOf = (layer: string): number | undefined => compressed.get(model.layerRank(layer));
  const out: Incongruity[] = [];

  // Layer violations are about real dependencies — imports only, never name-refs.
  for (const [from, tos] of graph.importEdges) {
    const fromMatch = model.fileLayerDetailed(from);
    if (fromMatch === null) continue;
    const rf = posOf(fromMatch.layer);
    if (rf === undefined) continue;

    for (const to of tos) {
      const toMatch = model.fileLayerDetailed(to);
      if (toMatch === null) continue;
      const rt = posOf(toMatch.layer);
      if (rt === undefined) continue;

      // A singular layer-named dir ("model/") is usually a feature named after the
      // keyword (the "Vehicle Model" entity), not a layer dir — suppress the edge
      // entirely: a missed real violation costs less than family-wide spam.
      if (fromMatch.source === "dir-singular" || toMatch.source === "dir-singular") continue;
      // Suffix-classified endpoints keep the historical score; a dir-plural endpoint
      // is weaker evidence, so its violations cap at the lower rung (0.6).
      const bySuffix = fromMatch.source === "suffix" && toMatch.source === "suffix";
      const { layer: fromLayer } = fromMatch;
      const { layer: toLayer } = toMatch;

      if (rt < rf) {
        // inner -> outer: a dependency pointing the wrong way.
        out.push({
          kind: "layer-violation",
          confidence: bySuffix ? 0.9 : 0.6,
          files: [from, to],
          message: `layer violation: ${fromLayer} -> ${toLayer} (inner depends on outer)`,
          evidence: { fromLayer, toLayer, kind: "back-edge" },
        });
      } else if (rt > rf + maxSkip) {
        // jumps over more than the allowed number of intermediate layers.
        out.push({
          kind: "layer-violation",
          confidence: 0.6,
          files: [from, to],
          message: `layer violation: ${fromLayer} -> ${toLayer} (skips a layer)`,
          evidence: { fromLayer, toLayer, kind: "skip" },
        });
      }
      // rt === rf or within maxSkip layers inward -> OK.
    }
  }

  // desc by confidence, then by files for stable output.
  out.sort((a, b) => b.confidence - a.confidence || a.files.join(" ").localeCompare(b.files.join(" ")));
  return out;
}
