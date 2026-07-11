import { init } from "./init";
import { add } from "./add";
import { list } from "./list";
import { remove } from "./remove";
import { check } from "./check";
import { validate } from "./validate";
import { scan } from "./scan";
import { detect } from "./detect";
import { emit } from "./emit";
import { find } from "./find";
import { update } from "./update";
import { publishCmd } from "./publish";
import { sync } from "./sync";
import { inspectPattern, type InspectSource } from "./inspect";
import { boolFlag, firstPositional, listFlag, numFlag, parseArgs } from "./args";
import { COMMAND_HELP, USAGE } from "./help";
import { packageVersion } from "../runtime/assets";

export async function run(argv: string[]): Promise<void> {
  const [command, ...args] = argv;

  if (command === "--version" || command === "-V" || command === "version") {
    process.stdout.write(`${packageVersion()}\n`);
    return;
  }

  // Global help: no command, or help as the command.
  if (command === undefined || command === "-h" || command === "--help" || command === "help") {
    process.stdout.write(USAGE);
    return;
  }
  // Per-command help: `<command> --help` prints that command's descriptive usage
  // (before the command runs or touches stdin).
  if (args.includes("-h") || args.includes("--help")) {
    process.stdout.write(COMMAND_HELP[command] ?? USAGE);
    return;
  }

  switch (command) {
    case "init":
      return init(args);
    case "add": {
      const p = parseArgs(args, { booleans: ["yes"] });
      const ref = firstPositional(p);
      requireArg(command, ref, "ref");
      return add(ref!, process.cwd(), { yes: boolFlag(p, "yes") });
    }
    case "list":
      return list();
    case "remove":
      requireArg(command, args[0], "name");
      return remove(args[0]!);
    case "check":
      return check(args);
    case "sync":
      return sync(args[0]);
    case "validate":
      return validate(args[0]);
    case "scan":
      return scan(args);
    case "detect":
      return detect(args);
    case "emit":
      return emit(args[0]);
    case "find": {
      const p = parseArgs(args, { booleans: ["json"] });
      const query = p.positionals.join(" ").trim();
      return find(query, {
        limit: numFlag(p, "limit"),
        filters: {
          categories: listFlag(p, "category"),
          targets: listFlag(p, "target"),
          languages: listFlag(p, "language"),
          frameworks: listFlag(p, "framework"),
          runtimes: listFlag(p, "runtime"),
        },
        json: boolFlag(p, "json"),
      });
    }
    case "inspect": {
      const p = parseArgs(args, { booleans: ["json"] });
      const selector = firstPositional(p);
      requireArg(command, selector, "selector");
      const source = p.flags.get("source");
      const normalized = typeof source === "string" ? source : "auto";
      if (!["auto", "catalog", "git"].includes(normalized)) throw new Error("--source expects auto, catalog, or git");
      return inspectPattern(selector!, { source: normalized as InspectSource, json: boolFlag(p, "json") });
    }
    case "update":
      return update(args[0]);
    case "publish":
      return publishCmd(args);
    default:
      process.stderr.write(`unknown command: ${command}\n\n${USAGE}`);
      process.exitCode = 1;
  }
}

function requireArg(command: string, value: string | undefined, name: string): void {
  if (value === undefined) {
    process.stderr.write(`"${command}" requires <${name}>\n`);
    process.exit(1);
  }
}
