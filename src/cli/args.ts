/**
 * Minimal CLI argument parsing for the verbs that take agent-supplied options.
 * Splits a command's args into positionals + flags. Flags encode policy the agent
 * should control (skip lists, limits, the layer vocabulary, inference thresholds)
 * and override the deterministic defaults; with no flags, behaviour is unchanged
 * (the agent is the intelligence, the CLI exposes the knobs).
 *
 * Boolean flags must be declared so they don't greedily consume the next positional
 * (e.g. `detect --include-tests .` must not read "." as the flag's value).
 */
export interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string | true | string[]>;
}

function setFlag(flags: ParsedArgs["flags"], name: string, value: string | true): void {
  const current = flags.get(name);
  if (current === undefined || current === true || value === true) {
    flags.set(name, value);
    return;
  }
  flags.set(name, Array.isArray(current) ? [...current, value] : [current, value]);
}

export function parseArgs(args: string[], opts: { booleans?: string[] } = {}): ParsedArgs {
  const booleans = new Set(opts.booleans ?? []);
  const positionals: string[] = [];
  const flags = new Map<string, string | true | string[]>();

  for (let i = 0; i < args.length; i++) {
    const a = args[i] as string;
    if (a.startsWith("--")) {
      const body = a.slice(2);
      const eq = body.indexOf("=");
      if (eq >= 0) {
        setFlag(flags, body.slice(0, eq), body.slice(eq + 1));
      } else if (booleans.has(body)) {
        setFlag(flags, body, true);
      } else {
        const next = args[i + 1];
        // Consume the next token as the value unless it's another flag. A negative
        // number (`--max-layer-skip -1`) starts with "-" but is a value, not a flag.
        if (next !== undefined && (!next.startsWith("-") || /^-\d/.test(next))) {
          setFlag(flags, body, next);
          i++;
        } else {
          setFlag(flags, body, true);
        }
      }
    } else if (a.startsWith("-") && a.length > 1) {
      setFlag(flags, a.slice(1), true);
    } else {
      positionals.push(a);
    }
  }
  return { positionals, flags };
}

/** First positional argument, or undefined. */
export function firstPositional(p: ParsedArgs): string | undefined {
  return p.positionals[0];
}

/** A string-valued flag, or undefined when absent (or given as a bare boolean). */
export function strFlag(p: ParsedArgs, name: string): string | undefined {
  const v = p.flags.get(name);
  return typeof v === "string" ? v : Array.isArray(v) ? v.at(-1) : undefined;
}

/** A comma-separated list flag → trimmed, non-empty parts (empty array when absent). */
export function listFlag(p: ParsedArgs, name: string): string[] {
  const v = p.flags.get(name);
  const values = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  return values
    .flatMap((value) => value.split(","))
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A numeric flag. Returns `dflt` (possibly undefined) when absent; throws on a non-number. */
export function numFlag(p: ParsedArgs, name: string): number | undefined;
export function numFlag(p: ParsedArgs, name: string, dflt: number): number;
export function numFlag(p: ParsedArgs, name: string, dflt?: number): number | undefined {
  const v = p.flags.get(name);
  if (v === undefined) return dflt;
  const raw = Array.isArray(v) ? v.at(-1) : v;
  const n = Number(typeof raw === "string" ? raw : NaN);
  if (!Number.isFinite(n)) throw new Error(`--${name} expects a number, got "${raw === true ? "" : raw}"`);
  return n;
}

/** A boolean flag — true when present (declare it in parseArgs `booleans`). */
export function boolFlag(p: ParsedArgs, name: string): boolean {
  return p.flags.has(name);
}
