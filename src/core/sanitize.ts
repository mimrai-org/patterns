/**
 * Sanitize untrusted bundle text before it is written into an agent-instruction
 * file (AGENTS.md, CLAUDE.md, …). A pattern's `description` comes from a third
 * party via `add`, and the managed router block is read by the user's coding
 * agent as instructions — so the description must not be able to (a) inject
 * terminal escape sequences (CWE-150), (b) break out of its list item with
 * newlines to smuggle in directives, or (c) forge the block's own markers.
 *
 * Mirrors the hardening skills.sh applies in its `sanitize.ts`. The patterns are
 * built with `String.fromCharCode` so no raw control bytes live in this source.
 */

const ESC = String.fromCharCode(0x1b);
const BEL = String.fromCharCode(0x07);
const BSL = String.fromCharCode(0x5c); // backslash, for regex sources built as strings

// CSI sequences: ESC [ (params) (intermediates) final-byte  — colors, cursor moves, …
const CSI = new RegExp(ESC + BSL + "[[0-?]*[ -/]*[@-~]", "g");
// OSC sequences: ESC ] … terminated by BEL or ST (ESC \) — window-title injection, hyperlinks
const OSC = new RegExp(ESC + BSL + "][^]*?(?:" + BEL + "|" + ESC + BSL + BSL + ")", "g");
// Newlines → collapsed to a space so the value stays on one line.
const NEWLINES = new RegExp("[" + String.fromCharCode(0x0a, 0x0d) + "]", "g");

// Remaining control chars to drop: C0 except tab/newline/CR, plus DEL and C1 CSI.
const CONTROL = (() => {
  let cls = "";
  for (let code = 0; code <= 0x1f; code++) {
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
    cls += String.fromCharCode(code);
  }
  cls += String.fromCharCode(0x7f) + String.fromCharCode(0x9b);
  return new RegExp("[" + cls + "]", "g");
})();

// Our own block markers, so injected text can't forge or truncate the block.
const MARKERS = new RegExp("<!--" + BSL + "s*patterns:(?:start|end)" + BSL + "s*-->", "gi");
const WHITESPACE = new RegExp(BSL + "s+", "g");

/** Collapse untrusted text to a single safe inline string. */
export function sanitizeInline(input: string): string {
  return input
    .replace(CSI, "")
    .replace(OSC, "")
    .replace(NEWLINES, " ")
    .replace(CONTROL, "")
    .replace(MARKERS, "")
    .replace(WHITESPACE, " ")
    .trim();
}
