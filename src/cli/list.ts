import { listInstalled } from "../registry/installed";
import { patternTitle } from "../core/metadata";
import { sanitizeInline } from "../core/sanitize";

/** List the patterns installed in the current project. */
export function list(cwd = process.cwd()): void {
  const installed = listInstalled(cwd);
  if (!installed.length) {
    console.log("no patterns installed");
    return;
  }
  for (const p of installed) {
    console.log(
      `${sanitizeInline(patternTitle(p.manifest))} (${p.name})@${p.version} — ` +
        sanitizeInline(p.manifest.description),
    );
  }
}
