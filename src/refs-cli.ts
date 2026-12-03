import { open } from "node:fs/promises";
import { resolve } from "node:path";
import { loadConfig, readBytes, selectProfile } from "./config.js";
import { boundedRefMetadata, observeRefs } from "./ref-files.js";
import {
  evaluateRefs,
  parseRefPlan,
  parseRefRegistry,
  recordRefs,
  refsByteLimit,
  refsText,
  selectRefs,
} from "./refs.js";
import { terminalText } from "./render.js";
import {
  InputError,
  identifier,
  parseManifest,
  timestamp,
} from "./validation.js";
import { checkProject } from "./verifier.js";

interface RefsOptions {
  config?: string;
  profile?: string;
  scope?: string;
  constraints?: string;
  refs?: string;
  "as-of"?: string;
  output?: string;
  format: string;
}
/** Explicit metadata only; never reads handoffs or source references. */
export async function refsCommand(
  cwd: string,
  command: "refs-check" | "refs-record",
  options: RefsOptions,
): Promise<number> {
  try {
    if (
      options.profile !== undefined &&
      [options.scope, options.constraints].some((v) => v !== undefined)
    )
      throw new InputError(
        "--profile cannot be combined with --scope or --constraints",
      );
    for (const key of ["config", "constraints", "refs", "output"] as const)
      if (options[key] !== undefined && !options[key].trim())
        throw new InputError(`--${key}: expected a non-empty path`);
    if (options.refs === undefined)
      throw new InputError(
        `${command} requires --refs <${command === "refs-check" ? "registry" : "plan"}>; nothing is discovered implicitly`,
      );
    if (command === "refs-record" && options.format === "markdown")
      throw new InputError(
        "refs-record supports text or json acknowledgement; its record is always JSON",
      );
    const cache = new Map<string, Promise<Buffer>>();
    const read = (path: string) => {
      const key = resolve(path);
      let entry = cache.get(key);
      if (!entry) {
        entry = readBytes(key, true);
        cache.set(key, entry);
      }
      return entry;
    };
    const json = async (path: string) => {
      let bytes: Buffer;
      try {
        bytes = await read(path);
      } catch {
        throw new InputError(`Cannot read input file '${path}'`);
      }
      try {
        return JSON.parse(bytes.toString("utf8")) as unknown;
      } catch {
        throw new InputError(`Invalid JSON in '${path}'`);
      }
    };
    const loaded = await loadConfig(cwd, options.config, true, read),
      config = selectProfile(loaded.config, options.profile);
    const manifest = parseManifest(
      await json(
        options.constraints === undefined
          ? resolve(loaded.directory, config.constraints ?? "constraints.json")
          : resolve(cwd, options.constraints),
      ),
    );
    checkProject(manifest, undefined, config.projectId);
    let metadata: unknown;
    try {
      metadata = JSON.parse(
        (await boundedRefMetadata(resolve(cwd, options.refs))).toString("utf8"),
      );
    } catch {
      throw new InputError(
        "Reference metadata must be valid regular JSON at most 1 MiB",
      );
    }
    const asOf = options["as-of"] ?? new Date().toISOString();
    timestamp(asOf, "--as-of");
    if (command === "refs-check") {
      const scope = identifier(
        options.scope ?? config.scope,
        "--scope (or config.scope)",
      );
      const registry = parseRefRegistry(metadata);
      const selected = selectRefs(manifest, registry, scope, asOf);
      const observations = await observeRefs(
        loaded.directory,
        selected.checks.filter((c) => c.status === "ELIGIBLE"),
      );
      const result = evaluateRefs(
        manifest,
        registry,
        scope,
        asOf,
        observations,
      );
      process.stdout.write(
        options.format === "json"
          ? `${JSON.stringify(result, null, 2)}\n`
          : refsText(result, options.format === "markdown"),
      );
      return result.status === "satisfied" ? 0 : 1;
    }
    const record = recordRefs(manifest, parseRefPlan(metadata), asOf),
      content = `${JSON.stringify(record, null, 2)}\n`;
    if (Buffer.byteLength(content) > refsByteLimit)
      throw new InputError(
        "Reference record exceeds 1 MiB; split the explicit target subset before capture",
      );
    if (options.output === undefined) process.stdout.write(content);
    else {
      const path = resolve(cwd, options.output);
      let handle: Awaited<ReturnType<typeof open>>;
      try {
        handle = await open(path, "wx", 0o644);
      } catch {
        throw new InputError(
          `Cannot create reference record '${path}'; choose a new file with an existing parent directory`,
        );
      }
      try {
        await handle.writeFile(content, "utf8");
      } catch {
        throw new InputError(
          `Cannot finish reference record '${path}'; the new file may be partial. Inspect before retrying.`,
        );
      } finally {
        await handle.close();
      }
      process.stdout.write(
        options.format === "json"
          ? `${JSON.stringify({ schemaVersion: 1, status: "recorded", path, entries: record.checks.length })}\n`
          : `RECORDED ${terminalText(path)} | ${record.checks.length} reference declarations\n`,
      );
    }
    return 0;
  } catch (error) {
    throw new InputError(
      terminalText(
        error instanceof InputError
          ? error.message
          : "Cannot complete reference command",
      ).slice(0, 512),
    );
  }
}
