import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { digest, loadConfig, selectProfile } from "./config.js";
import {
  type ContextRecord,
  type ContextResult,
  contextBinding,
  contextBindingFindings,
  contextInputLimit,
  contextRecordLimit,
  contextText,
  contextVerified,
  evaluateContext,
  makeContextRecord,
  parseContextRecord,
} from "./context.js";
import { readContextBytes } from "./context-files.js";
import { collectContextGit } from "./context-git.js";
import { terminalText } from "./render.js";
import {
  InputError,
  identifier,
  parseHandoff,
  parseManifest,
} from "./validation.js";
import { verify } from "./verifier.js";

interface ContextOptions {
  config?: string;
  profile?: string;
  scope?: string;
  constraints?: string;
  handoff?: string;
  context?: string;
  output?: string;
  format: string;
}
function formatted(result: ContextResult, format: string): string {
  const text =
    format === "json"
      ? `${JSON.stringify(result, null, 2)}\n`
      : contextText(result, format === "markdown");
  if (Buffer.byteLength(text) > contextRecordLimit)
    throw new InputError("Context result exceeds 1 MiB; no capture created");
  return text;
}
/** Current-clock composition only; old selectors and verifier remain unchanged. */
export async function contextCommand(
  cwd: string,
  command: "context-record" | "context-check",
  options: ContextOptions,
): Promise<number> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  try {
    const operation = command === "context-record" ? "record" : "check";
    if (operation === "record" && options.output === undefined)
      throw new InputError(
        "context-record requires --output <new-file>; existing files are never overwritten",
      );
    if (operation === "check" && options.context === undefined)
      throw new InputError(
        "context-check requires --context <record>; nothing is discovered implicitly",
      );
    if (
      options.profile !== undefined &&
      [options.scope, options.constraints, options.handoff].some(
        (v) => v !== undefined,
      )
    )
      throw new InputError(
        "--profile cannot be combined with --scope, --constraints or --handoff",
      );
    for (const key of [
      "config",
      "constraints",
      "handoff",
      "context",
      "output",
    ] as const)
      if (options[key] !== undefined && !options[key].trim())
        throw new InputError(`--${key}: expected a non-empty path`);
    const recordPath =
      options.context === undefined ? undefined : resolve(cwd, options.context);
    const cache = new Map<string, Promise<Buffer>>();
    const read = (path: string) => {
      const key = resolve(path);
      let bytes = cache.get(key);
      if (!bytes) {
        bytes = readContextBytes(
          key,
          key === recordPath ? contextRecordLimit : contextInputLimit,
        );
        cache.set(key, bytes);
      }
      return bytes;
    };
    const json = async (path: string) => {
      try {
        return JSON.parse((await read(path)).toString("utf8")) as unknown;
      } catch {
        throw new InputError(
          "Cannot read valid bounded regular context input JSON",
        );
      }
    };
    const loaded = await loadConfig(cwd, options.config, true, read),
      config = selectProfile(loaded.config, options.profile);
    const scope = identifier(
      options.scope ?? config.scope,
      "--scope (or config.scope)",
    );
    const manifestPath =
      options.constraints === undefined
        ? resolve(loaded.directory, config.constraints ?? "constraints.json")
        : resolve(cwd, options.constraints);
    const handoffPath =
      options.handoff === undefined
        ? resolve(loaded.directory, config.handoff ?? "handoff.json")
        : resolve(cwd, options.handoff);
    const manifest = parseManifest(await json(manifestPath));
    const handoff = parseHandoff(await json(handoffPath));
    if (handoff.schemaVersion === 1)
      throw new InputError(
        "Git continuity requires a content-aware v2/v3/v4 handoff; review the existing baseline before deliberate migration",
      );
    const sha256 = digest(await read(handoffPath));
    const record: ContextRecord | undefined =
      recordPath === undefined
        ? undefined
        : parseContextRecord(await json(recordPath));
    controller.signal.throwIfAborted();
    const evaluate = () =>
      verify(manifest, handoff, scope, new Date().toISOString(), {
        requireActive: true,
        ...(config.projectId === undefined
          ? {}
          : { projectId: config.projectId }),
      });
    const initial = evaluate();
    const binding = contextBinding(initial, sha256, options.profile);
    const stale = record
      ? contextBindingFindings(binding, record).length > 0
      : false;
    if (!contextVerified(initial) || stale) {
      const refusal = evaluateContext(operation, initial, binding, record);
      controller.signal.throwIfAborted();
      process.stdout.write(formatted(refusal, options.format));
      return 1;
    }
    const observed = await collectContextGit(cwd, controller.signal);
    controller.signal.throwIfAborted();
    const verification = evaluate();
    // Keep already-collected context separate from fresh verification failure.
    const result = evaluateContext(
      operation,
      verification,
      contextBinding(verification, sha256, options.profile),
      record,
      observed,
    );
    if (operation === "record" && result.status === "captured") {
      const output = resolve(cwd, options.output ?? "");
      result.output = output;
      const content = `${JSON.stringify(makeContextRecord(result), null, 2)}\n`;
      if (Buffer.byteLength(content) > contextRecordLimit)
        throw new InputError(
          "Context record exceeds 1 MiB; no capture created",
        );
      const acknowledgement = formatted(result, options.format);
      controller.signal.throwIfAborted();
      let handle: Awaited<ReturnType<typeof open>>;
      try {
        handle = await open(output, "wx", 0o644);
      } catch {
        throw new InputError(
          "Cannot create context record; choose a new file with an existing parent directory",
        );
      }
      let incomplete = false;
      try {
        controller.signal.throwIfAborted();
        await handle.writeFile(content, "utf8");
      } catch {
        incomplete = true;
      }
      try {
        await handle.close();
      } catch {
        incomplete = true;
      }
      if (incomplete || controller.signal.aborted)
        throw new InputError(
          "Cannot finish context record or capture was cancelled; the new file may be empty, partial or complete. Inspect before retrying.",
        );
      process.stdout.write(acknowledgement);
    } else process.stdout.write(formatted(result, options.format));
    return result.status === "attention" ? 1 : 0;
  } catch (error) {
    throw new InputError(
      terminalText(
        error instanceof InputError
          ? error.message
          : "Cannot complete context command or operation was cancelled",
      ).slice(0, 512),
    );
  } finally {
    process.removeListener("SIGINT", abort);
    process.removeListener("SIGTERM", abort);
  }
}
