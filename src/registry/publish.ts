import { $ } from "bun";
import { z } from "zod";
import { apiBase } from "./catalog";
import { toIndexRef } from "./git-source";

/**
 * Publish client (ADR-0001, amended): register a pattern in the hosted Index by
 * ref. The server never receives pattern content — it fetches the `patterns.yaml`
 * from the ref, validates it, and upserts a derived row. Publishing now proves you
 * control the repo: we send the user's GitHub token and the server checks push
 * access, so send `Authorization: Bearer <token>` plus the ref and force flag.
 *
 *   POST {apiBase}/api/patterns { "ref": "owner/repo" | "owner/repo/sub", "force": bool }
 *   -> 201 { name, ref, version, stack, installs }
 */

export interface PublishResult {
  name: string;
  title?: string;
  ref: string;
  version: string;
  category?: string;
  targets?: string[];
  languages?: string[];
  frameworks?: string[];
  runtimes?: string[];
  tags?: string[];
  stack: string[];
  installs: number;
}

/** Raised with a user-facing message when publish is rejected (bad ref, no auth, etc.). */
export class PublishError extends Error {}

const resultSchema = z.object({
  name: z.string(),
  title: z.string().optional(),
  ref: z.string(),
  version: z.string(),
  category: z.string().optional(),
  targets: z.array(z.string()).optional(),
  languages: z.array(z.string()).optional(),
  frameworks: z.array(z.string()).optional(),
  runtimes: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  stack: z.array(z.string()).default([]),
  installs: z.number().default(0),
});

/** The user's GitHub token: env first (GITHUB_TOKEN/GH_TOKEN), else `gh auth token`. */
async function githubToken(): Promise<string | null> {
  const env = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "").trim();
  if (env) return env;
  try {
    const out = await $`gh auth token`.quiet().text();
    return out.trim() || null;
  } catch {
    return null;
  }
}

export async function publish(ref: string, opts: { force?: boolean } = {}): Promise<PublishResult> {
  const indexRef = toIndexRef(ref);
  if (!indexRef) {
    throw new PublishError(`invalid ref "${ref}" — expected owner/repo or owner/repo/sub`);
  }

  const token = await githubToken();
  if (!token) {
    throw new PublishError(
      "no GitHub token found — run `gh auth login` or set GITHUB_TOKEN (publish must verify you control the repo)",
    );
  }

  const url = `${apiBase()}/api/patterns`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ ref: indexRef, force: opts.force ?? false }),
    });
  } catch (err) {
    throw new PublishError(
      `could not reach ${apiBase()}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!res.ok) {
    // Our API returns { error } for every failure it owns (400/401/403/409/422/429/502).
    const message = await res
      .json()
      .then((b) => (b as { error?: unknown })?.error)
      .catch(() => undefined);
    // A 404 with no JSON error is the platform, not our route: the index isn't deployed.
    if (res.status === 404 && typeof message !== "string") {
      throw new PublishError(`no catalog available yet at ${apiBase()} — the index isn't deployed`);
    }
    throw new PublishError(
      typeof message === "string" ? message : `publish failed: ${res.status} ${res.statusText}`,
    );
  }

  return resultSchema.parse(await res.json());
}
