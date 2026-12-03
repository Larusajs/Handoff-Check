import { constants } from "node:fs";
import { lstat, open, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { type RefObservation, type RefTarget, refsByteLimit } from "./refs.js";
import { sourceRoot } from "./source-files.js";
import { sourcePath } from "./sources.js";
import { InputError } from "./validation.js";

type Observation =
  | {
      status: "PRESENT";
      type: "file" | "directory";
      json?: unknown;
      jsonStatus?: "TOO_LARGE" | "PACKAGE_INVALID";
    }
  | {
      status: Exclude<
        RefObservation,
        "PRESENT" | "SCRIPT_MISSING" | "SCRIPT_INVALID" | "PACKAGE_INVALID"
      >;
    };
function inside(root: string, path: string) {
  const r = relative(root, path);
  return r !== "" && r !== ".." && !r.startsWith(`..${sep}`) && !isAbsolute(r);
}
/** Inclusive byte bound enforced before and during reads; rejects nonregular metadata before reading. */
export async function boundedRefMetadata(path: string): Promise<Buffer> {
  const h = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info = await h.stat();
    if (!info.isFile() || info.size > refsByteLimit)
      throw new InputError(
        "Reference metadata must be a regular file at most 1 MiB",
      );
    const chunks: Buffer[] = [];
    let bytes = 0;
    while (true) {
      const b = Buffer.alloc(Math.min(65536, refsByteLimit - bytes + 1));
      const r = await h.read(b, 0, b.length, bytes);
      if (!r.bytesRead) break;
      bytes += r.bytesRead;
      if (bytes > refsByteLimit)
        throw new InputError("Reference metadata exceeds 1 MiB");
      chunks.push(b.subarray(0, r.bytesRead));
    }
    return Buffer.concat(chunks);
  } finally {
    await h.close();
  }
}
async function observe(
  root: string,
  path: string,
  json: boolean,
): Promise<Observation> {
  let h: Awaited<ReturnType<typeof open>> | undefined;
  const observation = await (async (): Promise<Observation> => {
    try {
      sourcePath(path);
      let current = root;
      let before: Awaited<ReturnType<typeof lstat>> | undefined;
      const parts = path.split("/");
      for (const [index, part] of parts.entries()) {
        current = resolve(current, part);
        if (!inside(root, current)) return { status: "UNSAFE" };
        const info = await lstat(current);
        if (info.isSymbolicLink() || (!info.isFile() && !info.isDirectory()))
          return { status: "UNSAFE" };
        if (index < parts.length - 1 && !info.isDirectory())
          return { status: "WRONG_TYPE" };
        before = info;
      }
      if (!before || !inside(root, await realpath(current)))
        return { status: "UNSAFE" };
      if (before.isDirectory()) {
        const after = await stat(current);
        if (
          !after.isDirectory() ||
          after.dev !== before.dev ||
          after.ino !== before.ino
        )
          return { status: "UNSAFE" };
        return { status: "PRESENT", type: "directory" };
      }
      h = await open(
        current,
        constants.O_RDONLY |
          (constants.O_NONBLOCK ?? 0) |
          (constants.O_NOFOLLOW ?? 0),
      );
      const info = await h.stat();
      if (!info.isFile() || info.dev !== before.dev || info.ino !== before.ino)
        return { status: "UNSAFE" };
      if (!json) return { status: "PRESENT", type: "file" };
      if (info.size > refsByteLimit)
        return { status: "PRESENT", type: "file", jsonStatus: "TOO_LARGE" };
      let bytes = 0;
      const chunks: Buffer[] = [];
      while (true) {
        const b = Buffer.alloc(Math.min(65536, refsByteLimit - bytes + 1));
        const read = await h.read(b, 0, b.length, bytes);
        if (!read.bytesRead) break;
        bytes += read.bytesRead;
        if (bytes > refsByteLimit)
          return { status: "PRESENT", type: "file", jsonStatus: "TOO_LARGE" };
        chunks.push(b.subarray(0, read.bytesRead));
      }
      try {
        return {
          status: "PRESENT",
          type: "file",
          json: JSON.parse(Buffer.concat(chunks).toString("utf8")),
        };
      } catch {
        return {
          status: "PRESENT",
          type: "file",
          jsonStatus: "PACKAGE_INVALID",
        };
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      return {
        status:
          code === "ENOENT"
            ? "MISSING"
            : code === "ELOOP"
              ? "UNSAFE"
              : code === "ENOTDIR"
                ? "WRONG_TYPE"
                : "UNREADABLE",
      };
    }
  })();
  if (h) {
    try {
      await h.close();
    } catch {
      return { status: "UNREADABLE" };
    }
  }
  return observation;
}
export function packageScript(json: unknown, script: string): RefObservation {
  if (!json || typeof json !== "object" || Array.isArray(json))
    return "PACKAGE_INVALID";
  const pkg = json as Record<string, unknown>;
  if (!Object.hasOwn(pkg, "scripts")) return "SCRIPT_MISSING";
  if (
    !pkg.scripts ||
    typeof pkg.scripts !== "object" ||
    Array.isArray(pkg.scripts)
  )
    return "PACKAGE_INVALID";
  const scripts = pkg.scripts as Record<string, unknown>;
  if (!Object.hasOwn(scripts, script)) return "SCRIPT_MISSING";
  return typeof scripts[script] === "string" && scripts[script].trim()
    ? "PRESENT"
    : "SCRIPT_INVALID";
}
/** Only eligible explicit targets enter this adapter. Cache exact paths, including failures. */
export async function observeRefs(
  directory: string,
  targets: RefTarget[],
): Promise<Map<string, RefObservation>> {
  const results = new Map<string, RefObservation>();
  if (!targets.length) return results;
  const root = await sourceRoot(directory);
  const jsonPaths = new Set(
    targets.filter((t) => t.kind === "package-script").map((t) => t.path),
  );
  const cache = new Map<string, Observation>();
  for (const target of targets) {
    let observation = cache.get(target.path);
    if (!observation) {
      observation = await observe(
        root,
        target.path,
        jsonPaths.has(target.path),
      );
      cache.set(target.path, observation);
    }
    let status: RefObservation;
    if (observation.status !== "PRESENT") status = observation.status;
    else if (
      (target.kind === "directory") !==
      (observation.type === "directory")
    )
      status = "WRONG_TYPE";
    else if (target.kind !== "package-script") status = "PRESENT";
    else
      status =
        observation.jsonStatus ??
        packageScript(observation.json, target.script ?? "");
    results.set(target.id, status);
  }
  return results;
}
