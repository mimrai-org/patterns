/** The small display interface shared by manifests and catalog rows. */
export interface PatternTitleSource {
  name: string;
  title?: string;
}

const SPECIAL_WORDS: Record<string, string> = {
  api: "API",
  cqrs: "CQRS",
  css: "CSS",
  ddd: "DDD",
  graphql: "GraphQL",
  html: "HTML",
  http: "HTTP",
  javascript: "JavaScript",
  js: "JS",
  sql: "SQL",
  typescript: "TypeScript",
  ui: "UI",
  url: "URL",
  ux: "UX",
};

/** Turn a stable slug into a readable fallback without changing its identity. */
export function humanizePatternName(name: string): string {
  return name
    .split(/[-_.]+/)
    .filter(Boolean)
    .map((word) => SPECIAL_WORDS[word.toLowerCase()] ?? word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** The title shown to people; legacy manifests fall back to a humanized stable name. */
export function patternTitle(pattern: PatternTitleSource): string {
  return pattern.title?.trim() || humanizePatternName(pattern.name);
}
