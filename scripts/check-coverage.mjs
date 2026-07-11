import { readFile } from "node:fs/promises";

const input = await readFile(new URL("../coverage/lcov.info", import.meta.url), "utf8");
let found = 0;
let hit = 0;
for (const line of input.split(/\r?\n/)) {
  if (line.startsWith("LF:")) found += Number(line.slice(3));
  if (line.startsWith("LH:")) hit += Number(line.slice(3));
}
if (!found) throw new Error("LCOV did not report any source lines");

const coverage = hit / found;
console.log(`line coverage: ${(coverage * 100).toFixed(2)}% (${hit}/${found})`);
if (coverage < 0.91) {
  throw new Error(`line coverage ${(coverage * 100).toFixed(2)}% is below the required 91%`);
}
