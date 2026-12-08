import { execFile } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";
import { type GitObservation, parseGitObservation } from "./context.js";
import { InputError } from "./validation.js";

export function contextGitEnvironment(
  source: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  // Git for Windows rejects Node's device namespace path (\\.\nul).
  const gitNull = process.platform === "win32" ? "NUL" : "/dev/null";
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(source))
    if (!/^GIT_/i.test(key)) env[key] = value;
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_SYSTEM: gitNull,
    GIT_CONFIG_GLOBAL: gitNull,
    GIT_OPTIONAL_LOCKS: "0",
    GIT_TERMINAL_PROMPT: "0",
    GIT_NO_LAZY_FETCH: "1",
  };
}
/** Fixed read-only commands inspect actual invocation cwd; record data is never executed. */
export async function collectContextGit(
  cwd: string,
  signal?: AbortSignal,
): Promise<GitObservation> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) controller.abort();
  const start = performance.now();
  const timer = setTimeout(abort, 8000);
  const env = contextGitEnvironment(process.env);
  const run = (args: string[], detachedAllowed = false) =>
    new Promise<{ stdout: string; detached: boolean }>(
      (resolveOutput, reject) => {
        const remaining = Math.floor(8000 - (performance.now() - start));
        if (controller.signal.aborted || remaining <= 0) {
          reject(Error("cancelled"));
          return;
        }
        let outputBytes = 0;
        let overflow = false;
        const child = execFile(
          "git",
          [
            "--no-pager",
            "--no-optional-locks",
            "--no-lazy-fetch",
            "-c",
            "core.fsmonitor=false",
            "-C",
            cwd,
            ...args,
          ],
          {
            shell: false,
            env,
            encoding: "utf8",
            timeout: Math.min(2000, remaining),
            maxBuffer: 65536,
            windowsHide: true,
            killSignal: "SIGKILL",
            signal: controller.signal,
          },
          (error, stdout, stderr) => {
            if (overflow) {
              reject(Error("Git output limit exceeded"));
              return;
            }
            if (error) {
              if (
                detachedAllowed &&
                error.code === 1 &&
                stdout === "" &&
                stderr === "" &&
                !controller.signal.aborted
              )
                resolveOutput({ stdout: "", detached: true });
              else reject(error);
            } else
              resolveOutput({
                stdout: stdout.replace(/\r?\n$/, ""),
                detached: false,
              });
          },
        );
        for (const stream of [child?.stdout, child?.stderr])
          stream?.on("data", (chunk: Buffer | string) => {
            outputBytes += Buffer.byteLength(chunk);
            if (outputBytes > 65536) {
              overflow = true;
              child.kill("SIGKILL");
            }
          });
      },
    );
  const snapshot = async (): Promise<GitObservation> => {
    const root = (await run(["rev-parse", "--show-toplevel"])).stdout;
    if (!isAbsolute(root)) throw Error("Git root must be native absolute");
    // Validate raw output before resolving it; controls/relative paths are unsupported.
    parseGitObservation({
      worktree: root,
      commit: "0".repeat(40),
      branch: null,
    });
    const worktree = await realpath(root);
    if (!(await stat(worktree)).isDirectory()) throw Error("not directory");
    const invocation = await realpath(cwd);
    const rel = relative(worktree, invocation);
    if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel))
      throw Error("outside worktree");
    const commit = (await run(["rev-parse", "--verify", "HEAD^{commit}"]))
      .stdout;
    const branch = await run(["symbolic-ref", "--quiet", "HEAD"], true);
    return parseGitObservation({
      worktree,
      commit,
      branch: branch.detached ? null : branch.stdout,
    });
  };
  try {
    const first = await snapshot(),
      second = await snapshot();
    if (
      controller.signal.aborted ||
      performance.now() - start >= 8000 ||
      JSON.stringify(first) !== JSON.stringify(second)
    )
      throw Error("unstable or cancelled");
    return first;
  } catch {
    throw new InputError(
      "Cannot collect stable requested Git continuity; a non-bare invocation worktree with an existing commit, bounded output and trusted Git supporting --no-lazy-fetch are required",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
