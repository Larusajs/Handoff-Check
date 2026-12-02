import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import metadata from "../package.json" with { type: "json" };
import {
  loadConfig,
  type ProjectConfig,
  readJson,
  selectProfile,
} from "./config.js";
import { InputError, identifier } from "./validation.js";

export const codexSources = [
  "startup",
  "resume",
  "clear",
  "compact",
  "fork",
] as const;
export const codexMatcher = "^(startup|resume|clear|compact|fork)$";
type Payload = { v: 1; argv: string[] };
// Only a base64 token varies inside this fixed ASCII shell program. No payload
// text is interpreted by a shell or eval; the child executable is this Node.
const bootstrapStart = "node -e \"try{const p=JSON.parse(Buffer.from('";
const bootstrapEnd =
  "','base64').toString('utf8'));const a=p.argv;if(p.v===1&&Object.keys(p).sort().join(',')==='argv,v'&&Array.isArray(a)&&a.every(x=>typeof x==='string')&&a.length>=6&&a.length<=9&&a[1]==='hook'&&a[2]==='--host'&&a[3]==='codex'&&a[4]==='--config'&&require('node:path').isAbsolute(a[5])&&a[0]===require('node:path').resolve(require('node:path').dirname(a[5]),'node_modules','handoff-check','dist','cli.js')){const t=a.slice(6);const q=t[0]==='--require-active'?t.slice(1):t;if(q.length===0||(q.length===2&&q[0]==='--profile')){const r=require('node:child_process').spawnSync(process.execPath,a,{stdio:'inherit',shell:false,timeout:7000});if(r.error)throw Error();process.exit(Number.isInteger(r.status)?r.status:2)}else throw Error()}else throw Error()}catch{process.stderr.write('Handoff adapter process failed\\n');process.exit(2)}\"";
export function codexConfigPath(value: string): string {
  if (
    !isAbsolute(value) ||
    value.includes("\0") ||
    Buffer.from(value).toString("utf8") !== value
  )
    throw new InputError(
      "Codex adapter requires an absolute --config path with valid Unicode",
    );
  return resolve(value);
}
function localCli(config: string) {
  return resolve(dirname(config), "node_modules/handoff-check/dist/cli.js");
}
function payload(
  config: string,
  requireActive: boolean,
  profile?: string,
): Payload {
  const path = codexConfigPath(config);
  if (profile !== undefined) identifier(profile, "--profile");
  return {
    v: 1,
    argv: [
      localCli(path),
      "hook",
      "--host",
      "codex",
      "--config",
      path,
      ...(requireActive ? ["--require-active"] : []),
      ...(profile === undefined ? [] : ["--profile", profile]),
    ],
  };
}
export function codexCommand(
  config: string,
  requireActive = false,
  profile?: string,
): string {
  const encoded = Buffer.from(
    JSON.stringify(payload(config, requireActive, profile)),
  ).toString("base64");
  const command = bootstrapStart + encoded + bootstrapEnd;
  if (command.length > 7000)
    throw new InputError(
      "Codex adapter command exceeds the supported 7000-character bound",
    );
  return command;
}
/** Decode as data, validate all arguments, then require byte-exact regeneration. */
export function codexInvocation(
  command: unknown,
): { config: string; requireActive: boolean; profile?: string } | undefined {
  if (
    typeof command !== "string" ||
    command.length > 7000 ||
    !command.startsWith(bootstrapStart) ||
    !command.endsWith(bootstrapEnd)
  )
    return undefined;
  try {
    const token = command.slice(bootstrapStart.length, -bootstrapEnd.length);
    const bytes = Buffer.from(token, "base64");
    if (bytes.toString("base64") !== token) return undefined;
    const p = JSON.parse(bytes.toString("utf8")) as Payload;
    if (
      !p ||
      typeof p !== "object" ||
      Object.keys(p).sort().join(",") !== "argv,v" ||
      p.v !== 1 ||
      !Array.isArray(p.argv) ||
      p.argv.some((a) => typeof a !== "string") ||
      p.argv.length < 6 ||
      p.argv.length > 9
    )
      return undefined;
    const config = codexConfigPath(p.argv[5] ?? "");
    const tail = p.argv.slice(6);
    const requireActive = tail[0] === "--require-active";
    if (requireActive) tail.shift();
    let profile: string | undefined;
    if (tail.length) {
      if (tail.length !== 2 || tail[0] !== "--profile") return undefined;
      profile = identifier(tail[1], "hook profile");
    }
    if (codexCommand(config, requireActive, profile) !== command)
      return undefined;
    return {
      config,
      requireActive,
      ...(profile === undefined ? {} : { profile }),
    };
  } catch {
    return undefined;
  }
}
export async function codexLocalPackage(config: string): Promise<void> {
  const path = codexConfigPath(config);
  try {
    const pkg = (await readJson(
      resolve(dirname(path), "node_modules/handoff-check/package.json"),
      true,
    )) as { name?: string; version?: string };
    if (pkg.name !== "handoff-check" || pkg.version !== metadata.version)
      throw Error("package mismatch");
    const cli = await open(
      localCli(path),
      constants.O_RDONLY | (constants.O_NONBLOCK ?? 0),
    );
    try {
      if (!(await cli.stat()).isFile())
        throw Error("expected regular local CLI");
      await cli.read(Buffer.alloc(1), 0, 1, 0);
    } finally {
      await cli.close();
    }
  } catch {
    throw new InputError(
      `Install and review project-local handoff-check@${metadata.version} in the explicit config directory before generating this hook`,
    );
  }
}
export async function codexHookConfig(
  config: string,
  requireActive = false,
  profile?: string,
) {
  const path = codexConfigPath(config);
  await codexLocalPackage(path);
  const loaded = await loadConfig(dirname(path), path, true);
  selectProfile(loaded.config, profile);
  return {
    description: `Handoff Check advisory SessionStart. Config: ${path}; local CLI: ${localCli(path)}. Review local dependencies and Codex trust; package metadata is not authentication.`,
    hooks: {
      SessionStart: [
        {
          matcher: codexMatcher,
          hooks: [
            {
              type: "command",
              command: codexCommand(path, requireActive, profile),
              timeout: 10,
            },
          ],
        },
      ],
    },
  };
}
export interface CodexConfiguration {
  status: "recognized" | "missing" | "unrecognized" | "invalid";
  path: string;
  error?: string;
  policy?: { requireActive: boolean; profile?: string };
}
async function hookData(path: string): Promise<unknown> {
  const file = await open(
    path,
    constants.O_RDONLY | (constants.O_NONBLOCK ?? 0),
  );
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 65536)
      throw Error("unsupported hook metadata");
    const buffer = Buffer.alloc(65537);
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        used,
        buffer.length - used,
        null,
      );
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used > 65536) throw Error("hook metadata grew");
    return JSON.parse(buffer.subarray(0, used).toString("utf8"));
  } finally {
    await file.close();
  }
}
/** Project metadata only: never invoke a configured command or read host trust. */
export async function inspectCodexHooks(
  config: string,
  requireActive: boolean | "any" = false,
  profile?: string,
  knownConfig?: ProjectConfig,
): Promise<CodexConfiguration> {
  const absolute = codexConfigPath(config);
  const path = resolve(dirname(absolute), ".codex/hooks.json");
  let input: unknown;
  try {
    input = await hookData(path);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT"
      ? { status: "missing", path }
      : {
          status: "invalid",
          path,
          error: "Cannot read valid bounded project Codex hook metadata",
        };
  }
  try {
    await codexLocalPackage(absolute);
    const expected =
      requireActive === "any"
        ? undefined
        : codexCommand(absolute, requireActive, profile);
    const value = input as {
      description?: unknown;
      hooks?: { SessionStart?: unknown };
    };
    const groups = value?.hooks?.SessionStart;
    let recognized: ReturnType<typeof codexInvocation>;
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => ["description", "hooks"].includes(k)) &&
      (value.description === undefined ||
        typeof value.description === "string") &&
      Array.isArray(groups) &&
      groups.some(
        (group) =>
          group &&
          Object.keys(group).sort().join(",") === "hooks,matcher" &&
          group.matcher === codexMatcher &&
          Array.isArray(group.hooks) &&
          group.hooks.some(
            (h: Record<string, unknown>) =>
              h &&
              Object.keys(h).sort().join(",") === "command,timeout,type" &&
              h.type === "command" &&
              (() => {
                const invocation = codexInvocation(h.command);
                if (!invocation || invocation.config !== absolute) return false;
                if (requireActive !== "any" && h.command !== expected)
                  return false;
                if (requireActive === "any") {
                  if (profile !== undefined && invocation.profile !== profile)
                    return false;
                  if (!knownConfig) return false;
                  try {
                    selectProfile(knownConfig, invocation.profile);
                  } catch {
                    return false;
                  }
                }
                recognized = invocation;
                return true;
              })() &&
              h.timeout === 10 &&
              h.async !== true &&
              h.commandWindows === undefined &&
              h.command_windows === undefined &&
              h.args === undefined &&
              h.env === undefined,
          ),
      )
    )
      return {
        status: "recognized",
        path,
        ...(recognized
          ? {
              policy: {
                requireActive: recognized.requireActive,
                ...(recognized.profile === undefined
                  ? {}
                  : { profile: recognized.profile }),
              },
            }
          : {}),
      };
    return { status: "unrecognized", path };
  } catch {
    return {
      status: "unrecognized",
      path,
      error:
        "Expected current project-local adapter or canonical configuration unavailable",
    };
  }
}
export interface HookTestResult {
  schemaVersion: 1;
  kind: "hook-test";
  host: "codex";
  source: (typeof codexSources)[number];
  status: "connected" | "attention" | "invalid";
  configuration: CodexConfiguration;
  protocol: "passed" | "invalid";
  advisory?: "pass" | "empty" | "mismatch" | "invalid";
  response?: {
    hookSpecificOutput: {
      hookEventName: "SessionStart";
      additionalContext: string;
    };
  };
  error?: string;
  notice: string;
}
export async function codexHookTest(
  cwd: string,
  config: string,
  ownEntry: string,
  requireActive = false,
  profile?: string,
  source = "startup",
): Promise<HookTestResult> {
  const path = codexConfigPath(config);
  if (profile !== undefined) identifier(profile, "--profile");
  if (!(codexSources as readonly string[]).includes(source))
    throw new InputError(
      "--source: expected startup, resume, clear, compact or fork",
    );
  const configuration = await inspectCodexHooks(path, requireActive, profile);
  const base = {
    schemaVersion: 1 as const,
    kind: "hook-test" as const,
    host: "codex" as const,
    source: source as (typeof codexSources)[number],
    configuration,
    notice:
      "Connection/protocol test only, not verification success or proof of Codex loading, trust or model delivery. Inspect the advisory and run verify before acting. Local package metadata is not authentication. Child execution is bounded after static filesystem inspection; cwd containment is not Git worktree identity.",
  };
  const argv = [
    ownEntry,
    "hook",
    "--host",
    "codex",
    "--config",
    path,
    ...(requireActive ? ["--require-active"] : []),
    ...(profile === undefined ? [] : ["--profile", profile]),
  ];
  try {
    const output = await new Promise<string>((resolveOutput, reject) => {
      const child = execFile(
        process.execPath,
        argv,
        {
          cwd,
          encoding: "utf8",
          timeout: 7000,
          maxBuffer: 65536,
          windowsHide: true,
        },
        (error, stdout) => {
          if (error) reject(error);
          else resolveOutput(stdout);
        },
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(
        JSON.stringify({
          hook_event_name: "SessionStart",
          source,
          cwd,
          session_id: "handoff-check-synthetic-protocol-test",
          model: "synthetic",
          transcript_path: null,
        }),
      );
    });
    const response = JSON.parse(output) as NonNullable<
      HookTestResult["response"]
    >;
    const context = response?.hookSpecificOutput?.additionalContext;
    if (
      response === null ||
      typeof response !== "object" ||
      Array.isArray(response) ||
      Object.keys(response).length !== 1 ||
      response.hookSpecificOutput === null ||
      typeof response.hookSpecificOutput !== "object" ||
      Array.isArray(response.hookSpecificOutput) ||
      Object.keys(response.hookSpecificOutput).length !== 2 ||
      response?.hookSpecificOutput?.hookEventName !== "SessionStart" ||
      typeof context !== "string" ||
      context.length > 16384
    )
      throw Error("invalid response");
    const prefix = "Handoff Check (advisory lifecycle check): ";
    if (!context.startsWith(prefix)) throw Error("unknown advisory");
    const summary = context.slice(prefix.length);
    const advisory = summary.startsWith("PASS (EMPTY);")
      ? "empty"
      : summary.startsWith("PASS;")
        ? "pass"
        : summary.startsWith("FAIL;")
          ? "mismatch"
          : summary.startsWith("NOT VERIFIED (INVALID):")
            ? "invalid"
            : undefined;
    if (!advisory) throw Error("unknown advisory status");
    return {
      ...base,
      status: configuration.status === "recognized" ? "connected" : "attention",
      protocol: "passed",
      advisory,
      response,
    };
  } catch {
    return {
      ...base,
      status: "invalid",
      protocol: "invalid",
      error:
        "Owned adapter protocol test failed, timed out or returned an invalid bounded response",
    };
  }
}
