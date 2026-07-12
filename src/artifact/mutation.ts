import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isInside } from "../core/names";

function assertInside(root: string, candidate: string): void {
  if (!isInside(root, candidate) || resolve(root) === resolve(candidate)) {
    throw new Error(`refusing to mutate path outside project: ${candidate}`);
  }
}

/** Reject any existing symlink component whose real target escapes the project. */
export function assertManagedPath(projectDir: string, target: string): void {
  const lexicalRoot = resolve(projectDir);
  const canonicalRoot = existsSync(lexicalRoot) ? realpathSync(lexicalRoot) : lexicalRoot;
  assertInside(lexicalRoot, target);
  const rel = relative(lexicalRoot, resolve(target));
  if (isAbsolute(rel) || rel.startsWith("..")) throw new Error(`unsafe managed path: ${target}`);
  let current = lexicalRoot;
  for (const segment of rel.split(/[\\/]/).filter(Boolean)) {
    current = join(current, segment);
    if (!existsSync(current)) continue;
    if (lstatSync(current).isSymbolicLink()) {
      const actual = realpathSync(current);
      if (!isInside(canonicalRoot, actual)) {
        throw new Error(`refusing to follow external symlink: ${current}`);
      }
    }
  }
}

export function replaceDirectoryAtomically(
  source: string,
  destination: string,
  projectDir: string,
  filter?: (source: string, destination: string) => boolean,
  prepare?: (staged: string) => void,
  afterCommit?: () => void,
): void {
  assertManagedPath(projectDir, destination);
  if (existsSync(destination) && realpathSync(source) === realpathSync(destination)) {
    throw new Error("source and destination resolve to the same directory");
  }
  const parent = dirname(destination);
  mkdirSync(parent, { recursive: true });
  const workspace = mkdtempSync(join(parent, ".patterns-txn-"));
  const staged = join(workspace, "staged");
  const backup = join(workspace, "backup");
  let backedUp = false;
  let committed = false;
  try {
    cpSync(source, staged, { recursive: true, filter });
    prepare?.(staged);
    if (existsSync(destination)) {
      renameSync(destination, backup);
      backedUp = true;
    }
    renameSync(staged, destination);
    committed = true;
    afterCommit?.();
    if (backedUp) rmSync(backup, { recursive: true, force: true });
  } catch (error) {
    if (existsSync(destination) && committed) rmSync(destination, { recursive: true, force: true });
    if (backedUp && existsSync(backup)) renameSync(backup, destination);
    throw error;
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

export interface ManagedWrite {
  file: string;
  content: string;
}

/** Commit a set of files as one transaction, restoring every backup on failure. */
export function writeFilesAtomically(projectDir: string, writes: readonly ManagedWrite[]): void {
  for (const write of writes) assertManagedPath(projectDir, write.file);
  const workspace = mkdtempSync(join(resolve(projectDir), ".patterns-files-"));
  const committed: Array<{ file: string; backup: string | null }> = [];
  try {
    const staged = writes.map((write, index) => {
      const file = join(workspace, `stage-${index}`);
      writeFileSync(file, write.content, "utf8");
      return { ...write, staged: file, backup: join(workspace, `backup-${index}`) };
    });
    for (const entry of staged) {
      mkdirSync(dirname(entry.file), { recursive: true });
      const hadOriginal = existsSync(entry.file);
      if (hadOriginal) renameSync(entry.file, entry.backup);
      try {
        renameSync(entry.staged, entry.file);
        committed.push({ file: entry.file, backup: hadOriginal ? entry.backup : null });
      } catch (error) {
        if (hadOriginal && existsSync(entry.backup)) renameSync(entry.backup, entry.file);
        throw error;
      }
    }
  } catch (error) {
    for (const entry of committed.reverse()) {
      rmSync(entry.file, { force: true });
      if (entry.backup && existsSync(entry.backup)) renameSync(entry.backup, entry.file);
    }
    throw error;
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}
