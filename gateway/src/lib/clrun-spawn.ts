import { spawnSync } from "node:child_process";

export type ClrunExecResult = {
  ok: boolean;
  exitCode: number | null;
  output: string;
};

/**
 * Runs `clrun` with the given argv (no shell). First element is the first argument after `clrun`.
 */
export function execClrun(
  argv: string[],
  options?: { timeoutMs?: number; maxBuffer?: number },
): ClrunExecResult {
  if (argv.length === 0) {
    return {
      ok: false,
      exitCode: null,
      output: "clrun argv must be non-empty (e.g. [\"--version\"]).",
    };
  }

  const timeout = options?.timeoutMs ?? 180_000;
  const maxBuffer = options?.maxBuffer ?? 20 * 1024 * 1024;

  const r = spawnSync("clrun", argv, {
    encoding: "utf8",
    timeout,
    maxBuffer,
    shell: false,
  });

  const parts: string[] = [];
  if (r.stdout) parts.push(r.stdout);
  if (r.stderr) parts.push(r.stderr);
  const output = parts.join("\n").trim();

  if (r.error) {
    return {
      ok: false,
      exitCode: null,
      output: `clrun spawn error: ${r.error.message}\n${output}`.trim(),
    };
  }

  const exitCode = r.status;
  const ok = exitCode === 0;
  const tail =
    output ||
    (exitCode !== null ? `(clrun exited with code ${exitCode}, no output)` : "(no output)");

  return { ok, exitCode, output: tail };
}
