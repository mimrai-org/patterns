import { unmaterializeTransaction } from "../artifact/remove";
import { syncAgents } from "../artifact/router";
import { listInstalled } from "../registry/installed";
import { patternTitle } from "../core/metadata";
import { sanitizeInline } from "../core/sanitize";

/** Uninstall a pattern and refresh the agent integration (router block + consume skill). */
export function remove(name: string, cwd = process.cwd()): void {
  const installed = listInstalled(cwd).find((pattern) => pattern.name === name);
  unmaterializeTransaction(name, cwd, () => syncAgents(cwd));
  const title = installed ? sanitizeInline(patternTitle(installed.manifest)) : name;
  console.log(`removed pattern "${title}" (${name})`);
}
