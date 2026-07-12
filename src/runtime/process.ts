import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface ProcessOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
  maxBuffer?: number;
}

/** Execute a program directly (never through a shell) with bounded time and output. */
export async function runProcess(
  command: string,
  args: readonly string[],
  options: ProcessOptions = {},
): Promise<{ stdout: string; stderr: string }> {
  try {
    const result = await execFileAsync(command, [...args], {
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
      timeout: options.timeoutMs ?? 60_000,
      maxBuffer: options.maxBuffer ?? 2 * 1024 * 1024,
      encoding: "utf8",
      windowsHide: true,
    });
    return { stdout: result.stdout, stderr: result.stderr };
  } catch (error) {
    const value = error as Error & { stderr?: string; killed?: boolean; signal?: string };
    const detail = value.stderr?.trim() || value.message;
    throw new Error(value.killed ? `${command} timed out` : detail, { cause: error });
  }
}
