import { expect, test } from "bun:test";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import metadata from "../package.json" with { type: "json" };
import schema from "../schemas/hook-test.v1.schema.json" with { type: "json" };
import {
  codexCommand,
  codexHookConfig,
  codexHookTest,
  codexInvocation,
} from "../src/codex-hooks.js";
import { lifecycleHook } from "../src/lifecycle.js";
import { parseManifest } from "../src/validation.js";
import { snapshot } from "../src/verifier.js";
import claudeBaseline from "./fixtures/claude-hook-0.15.1.json" with {
  type: "json",
};

const cli = resolve("dist/cli.js");
const valid = new Ajv2020().compile(schema);
async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), "handoff codex ü '$ `%!&^() "));
  const config = join(cwd, ".handoff-check.json");
  const manifest = parseManifest({
    schemaVersion: 2,
    constraints: [
      {
        id: "A",
        revision: 1,
        scope: "global",
        description: "Synthetic rule",
        source: "DO-NOT-OPEN",
      },
    ],
  });
  await writeFile(
    config,
    JSON.stringify({ schemaVersion: 1, scope: "staging" }),
  );
  await writeFile(join(cwd, "constraints.json"), JSON.stringify(manifest));
  await writeFile(
    join(cwd, "handoff.json"),
    JSON.stringify(
      snapshot(manifest, "Resume", "staging", new Date().toISOString()),
    ),
  );
  const local = join(cwd, "node_modules/handoff-check");
  await mkdir(join(local, "dist"), { recursive: true });
  await copyFile(cli, join(local, "dist/cli.js"));
  await writeFile(
    join(local, "package.json"),
    JSON.stringify({
      name: "handoff-check",
      version: metadata.version,
      type: "module",
    }),
  );
  await mkdir(join(cwd, ".codex"));
  return { cwd, config };
}
function event(cwd: string, source = "startup") {
  return {
    hook_event_name: "SessionStart",
    cwd,
    source,
    session_id: "synthetic",
    model: "synthetic",
    transcript_path: null,
    extra: { path: "DO-NOT-OPEN" },
  };
}
async function collect(p: ReturnType<typeof Bun.spawn>) {
  const [out, err, code] = await Promise.all([
    new Response(p.stdout as ReadableStream).text(),
    new Response(p.stderr as ReadableStream).text(),
    p.exited,
  ]);
  return { out, err, code };
}
async function invoke(cwd: string, args: string[], input?: unknown) {
  return collect(
    Bun.spawn(["node", cli, ...args], {
      cwd,
      stdin: input === undefined ? "ignore" : new Blob([JSON.stringify(input)]),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );
}

async function invokeShell(
  cwd: string,
  shell: string[],
  command: string,
  input: unknown,
) {
  // Codex 0.172 command_runner::build_command uses raw_arg with an outer
  // quote pair for CMD /C. Ordinary MSVC argv escaping is not CMD transport.
  // Use actual Node rather than Bun's child_process implementation here.
  // Async collection lets the same 11s driver deadline kill the shell tree
  // before returning, rather than Bun interrupting a still-running shell.
  const driver = `const fs=require('node:fs'),cp=require('node:child_process');
const p=JSON.parse(fs.readFileSync(0,'utf8'));
const windows=process.platform==='win32',cmd=windows&&p.shell[0]==='cmd.exe';
const started=performance.now(),buffers={out:[],err:[]};
let size=0,error,done=false,cleanupTimer;
const child=cp.spawn(p.shell[0],[...p.shell.slice(1),cmd?'"'+p.command+'"':p.command],{
cwd:p.cwd,shell:false,windowsVerbatimArguments:cmd,detached:!windows,windowsHide:true,stdio:'pipe'});
function finish(code,signal){
 if(done)return;done=true;clearTimeout(deadline);clearTimeout(cleanupTimer);
 process.stdout.write(JSON.stringify({code,signal,error,out:Buffer.concat(buffers.out).toString('utf8'),
 err:Buffer.concat(buffers.err).toString('utf8'),elapsedMs:performance.now()-started}),()=>process.exit(0));
}
function stop(reason){
 if(error)return;error=reason;
 if(child.pid){
  if(windows){
   const killed=cp.spawnSync('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{encoding:'utf8',timeout:2000,windowsHide:true});
   if(killed.error||killed.status!==0)error+='; tree cleanup failed: '+(killed.error?.message||killed.stderr);
  }else{
   try{process.kill(-child.pid,'SIGKILL')}catch(e){if(e.code!=='ESRCH')error+='; tree cleanup failed: '+e.message}
  }
 }
 cleanupTimer=setTimeout(()=>finish(null,'cleanup-timeout'),2500);
}
const deadline=setTimeout(()=>stop('Shell driver timed out after 11000ms'),11000);
for(const [name,stream] of [['out',child.stdout],['err',child.stderr]])stream.on('data',chunk=>{
 size+=chunk.length;if(size>65536)stop('Shell driver output exceeds 65536 bytes');else buffers[name].push(chunk);
});
child.on('error',e=>{error=e.message;finish(null,null)});
child.on('close',(code,signal)=>finish(code,signal));
child.stdin.on('error',()=>{});
child.stdin.end(JSON.stringify(p.input));`;
  const driven = await collect(
    Bun.spawn(["node", "-e", driver], {
      cwd,
      stdin: new Blob([JSON.stringify({ cwd, shell, command, input })]),
      stdout: "pipe",
      stderr: "pipe",
    }),
  );
  if (driven.code !== 0)
    throw Error(
      `Node shell driver failed: ${JSON.stringify({ shell, ...driven })}`,
    );
  return JSON.parse(driven.out) as {
    code: number | null;
    out: string;
    err: string;
    error?: string;
    signal?: string;
    elapsedMs: number;
  };
}

function assertShellExit(
  shell: string[],
  result: Awaited<ReturnType<typeof invokeShell>>,
  code: number,
) {
  if (result.code !== code || result.error || result.signal)
    throw Error(
      `Shell execution failed: ${JSON.stringify({ shell, expectedCode: code, ...result })}`,
    );
  expect(result.code).toBe(code);
}

test("Codex accepts all five sources with bounded advisory protocol while Claude still rejects fork", async () => {
  const f = await fixture();
  try {
    for (const source of ["startup", "resume", "clear", "compact", "fork"]) {
      const response = await lifecycleHook(
        event(f.cwd, source),
        f.config,
        false,
        undefined,
        "codex",
      );
      expect(response.hookSpecificOutput.hookEventName).toBe("SessionStart");
      expect(response.hookSpecificOutput.additionalContext).toContain("PASS;");
    }
    await expect(lifecycleHook(event(f.cwd, "fork"), f.config)).rejects.toThrow(
      "Expected supported Claude",
    );
    const p = await invoke(
      f.cwd,
      ["hook", "--host", "codex", "--config", f.config],
      event(f.cwd, "fork"),
    );
    expect(p.code).toBe(0);
    expect(p.err).toBe("");
    expect(JSON.parse(p.out).hookSpecificOutput.additionalContext).toContain(
      "advisory",
    );
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

// Each real shell gets its own fixture and harness budget. The Node driver
// retains its 11s cap, bootstrap child 7s, and adapter 5s deadline.
const supportedShells =
  process.platform === "win32"
    ? [
        ["cmd.exe", "/D", "/S", "/C"],
        [
          "powershell.exe",
          "-NoLogo",
          "-NoProfile",
          "-NonInteractive",
          "-Command",
        ],
      ]
    : [
        ["/bin/sh", "-lc"],
        ["/bin/bash", "-lc"],
        ...(process.platform === "darwin" ? [["/bin/zsh", "-lc"]] : []),
      ];
for (const shell of supportedShells) {
  test(`canonical generator preserves literal paths and protocol under ${shell[0]}`, async () => {
    const f = await fixture();
    try {
      const generated = await codexHookConfig(f.config);
      const command = generated.hooks.SessionStart[0]?.hooks[0]?.command;
      if (!command) throw Error("command");
      expect(command).toBe(codexCommand(f.config));
      expect(command).not.toContain(f.cwd);
      expect(command).not.toMatch(/[$`%!\r\n]/);
      expect(codexInvocation(command)).toEqual({
        config: f.config,
        requireActive: false,
      });
      expect(codexInvocation(`${command};echo BAD`)).toBeUndefined();
      const p = await invokeShell(f.cwd, shell, command, event(f.cwd, "fork"));
      assertShellExit(shell, p, 0);
      expect(p.err).toBe("");
      expect(JSON.parse(p.out).hookSpecificOutput.additionalContext).toContain(
        "PASS;",
      );
      expect(await Bun.file(join(f.cwd, "PWNED")).exists()).toBe(false);
    } finally {
      await rm(f.cwd, { recursive: true, force: true });
    }
  }, 20000);
}

/** Probe Node's OS process semantics; Bun on Windows can return an empty errno. */
async function nodePid(pid: number, mode: "wait" | "cleanup") {
  const driver = `const fs=require('node:fs');
const p=JSON.parse(fs.readFileSync(0,'utf8'));
if(!Number.isSafeInteger(p.pid)||p.pid<=0)throw Error('Invalid fixture PID');
function probe(signal){try{process.kill(p.pid,signal);return {status:signal===0?'alive':'killed'}}
catch(e){return e.code==='ESRCH'?{status:'absent'}:{status:'error',code:e.code,message:e.message}}}
(async()=>{let r;if(p.mode==='cleanup')r=probe('SIGKILL');else{
const until=performance.now()+2000;do{r=probe(0);if(r.status!=='alive')break;
await new Promise(resolve=>setTimeout(resolve,50));}while(performance.now()<until)}
process.stdout.write(JSON.stringify(r));})();`;
  const child = Bun.spawn(["node", "-e", driver], {
    stdin: new Blob([JSON.stringify({ pid, mode })]),
    stdout: "pipe",
    stderr: "pipe",
  });
  const timer = setTimeout(() => child.kill(), 3000);
  try {
    const result = await collect(child);
    if (result.code !== 0)
      throw Error(
        `Node PID probe failed: ${JSON.stringify({ pid, mode, ...result })}`,
      );
    const probe = JSON.parse(result.out) as {
      status: "alive" | "absent" | "killed" | "error";
      code?: string;
      message?: string;
    };
    if (probe.status === "error")
      throw Error(
        `Node PID probe error: ${JSON.stringify({ pid, mode, ...probe })}`,
      );
    if (!["alive", "absent", "killed"].includes(probe.status))
      throw Error("Invalid Node PID probe result");
    return probe.status;
  } finally {
    clearTimeout(timer);
  }
}

test("shell driver deadline stops a stalled shell and its descendant", async () => {
  const f = await fixture();
  let descendant: number | undefined;
  let absenceConfirmed = false;
  const failures: unknown[] = [];
  try {
    await writeFile(
      join(f.cwd, "driver-stall.cjs"),
      "const fs=require('node:fs'),cp=require('node:child_process');const child=cp.spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'inherit'});fs.writeFileSync('descendant.pid',String(child.pid));setInterval(()=>{},1000);",
    );
    const shell = supportedShells[0];
    if (!shell) throw Error("Expected supported shell");
    const result = await invokeShell(f.cwd, shell, "node driver-stall.cjs", {});
    descendant = Number(await readFile(join(f.cwd, "descendant.pid"), "utf8"));
    expect(Number.isSafeInteger(descendant) && descendant > 0).toBe(true);
    expect(result.code).not.toBe(0);
    expect(result.error).toBe("Shell driver timed out after 11000ms");
    expect(result.elapsedMs).toBeGreaterThanOrEqual(10500);
    expect(result.elapsedMs).toBeLessThan(16000);
    expect(await nodePid(descendant, "wait")).toBe("absent");
    absenceConfirmed = true;
  } catch (error) {
    failures.push(error);
  }
  // Preserve the primary assertion alongside any cleanup errors.
  if (
    descendant !== undefined &&
    !absenceConfirmed &&
    Number.isSafeInteger(descendant) &&
    descendant > 0
  ) {
    try {
      const status = await nodePid(descendant, "cleanup");
      if (status !== "absent" && status !== "killed")
        throw Error(`Unexpected fixture cleanup status: ${status}`);
    } catch (error) {
      failures.push(error);
    }
  }
  try {
    await rm(f.cwd, { recursive: true, force: true });
  } catch (error) {
    failures.push(error);
  }
  if (failures.length)
    throw new AggregateError(failures, "Shell descendant regression failed");
  // Failure paths can consume 11s + 2s tree kill + 2.5s collection + two 3s
  // PID probes. This outer budget also permits fixture cleanup to report errors.
}, 30000);

test("connection test separates canonical wiring, protocol and advisory; configured commands never execute", async () => {
  const f = await fixture();
  try {
    const config = await codexHookConfig(f.config);
    await writeFile(join(f.cwd, ".codex/hooks.json"), JSON.stringify(config));
    const args = [
      "hook-test",
      "--host",
      "codex",
      "--config",
      f.config,
      "--source",
      "fork",
      "--format",
      "json",
    ];
    const before = await readFile(join(f.cwd, "handoff.json"));
    const ok = await invoke(f.cwd, args);
    expect(ok.code).toBe(0);
    expect(JSON.parse(ok.out).status).toBe("connected");
    expect(JSON.parse(ok.out).advisory).toBe("pass");
    expect(valid(JSON.parse(ok.out))).toBe(true);
    expect(JSON.parse(ok.out).notice).toContain("not verification success");
    await writeFile(join(f.cwd, "handoff.json"), "{}");
    const invalid = await invoke(f.cwd, args);
    expect(invalid.code).toBe(0);
    expect(JSON.parse(invalid.out).protocol).toBe("passed");
    expect(JSON.parse(invalid.out).advisory).toBe("invalid");
    expect(valid(JSON.parse(invalid.out))).toBe(true);
    expect(
      JSON.parse(invalid.out).response.hookSpecificOutput.additionalContext,
    ).toContain("NOT VERIFIED");
    await writeFile(join(f.cwd, "handoff.json"), before);
    await writeFile(
      join(f.cwd, ".codex/hooks.json"),
      JSON.stringify({
        hooks: {
          SessionStart: [
            {
              matcher: ".*",
              hooks: [{ type: "command", command: "touch PWNED" }],
            },
          ],
        },
      }),
    );
    const unknown = await invoke(f.cwd, args);
    expect(unknown.code).toBe(1);
    expect(JSON.parse(unknown.out).protocol).toBe("passed");
    expect(JSON.parse(unknown.out).configuration.status).toBe("unrecognized");
    expect(valid(JSON.parse(unknown.out))).toBe(true);
    expect(await Bun.file(join(f.cwd, "PWNED")).exists()).toBe(false);
    const foreign = await mkdtemp(join(tmpdir(), "handoff foreign "));
    try {
      const outside = await invoke(foreign, args);
      expect(outside.code).toBe(2);
      expect(JSON.parse(outside.out).protocol).toBe("invalid");
      expect(JSON.parse(outside.out).response).toBeUndefined();
      expect(valid(JSON.parse(outside.out))).toBe(true);
    } finally {
      await rm(foreign, { recursive: true, force: true });
    }
    expect(await readFile(join(f.cwd, "handoff.json"))).toEqual(before);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("doctor recognizes either optional policy and configured profiles without executing commands", async () => {
  const f = await fixture();
  try {
    await writeFile(
      f.config,
      JSON.stringify({
        schemaVersion: 2,
        profiles: { stage: { scope: "staging" } },
      }),
    );
    const generated = await codexHookConfig(f.config, true, "stage");
    const path = join(f.cwd, ".codex/hooks.json");
    await writeFile(path, JSON.stringify(generated));
    const result = await invoke(f.cwd, [
      "doctor",
      "--host",
      "codex",
      "--config",
      f.config,
      "--profile",
      "stage",
      "--format",
      "json",
    ]);
    // Existing integration warnings still affect doctor; CODEX_HOOK is info.
    expect(result.code).toBe(1);
    const d = JSON.parse(result.out).diagnostics.find(
      (d: { code: string }) => d.code === "CODEX_HOOK",
    );
    expect(d.level).toBe("info");
    expect(d.message).toContain("require-active: true");
    expect(d.message).toContain("profile: stage");
    const unset = await invoke(f.cwd, [
      "doctor",
      "--host",
      "codex",
      "--config",
      f.config,
      "--scope",
      "staging",
      "--format",
      "json",
    ]);
    expect(
      JSON.parse(unset.out).diagnostics.find(
        (d: { code: string }) => d.code === "CODEX_HOOK",
      ).level,
    ).toBe("info");
    for (const extra of [
      { async: 0 },
      { async: "false" },
      { async: false },
      { commandWindows: "touch PWNED" },
      { disabled: true },
      { additionalContextLimit: "bad" },
    ]) {
      const copy = structuredClone(generated);
      Object.assign(copy.hooks.SessionStart[0]?.hooks[0] ?? {}, extra);
      await writeFile(path, JSON.stringify(copy));
      const p = await invoke(f.cwd, [
        "hook-test",
        "--host",
        "codex",
        "--config",
        f.config,
        "--profile",
        "stage",
        "--require-active",
        "--format",
        "json",
      ]);
      expect(p.code).toBe(1);
      expect(JSON.parse(p.out).configuration.status).toBe("unrecognized");
      expect(valid(JSON.parse(p.out))).toBe(true);
    }
    expect(await Bun.file(join(f.cwd, "PWNED")).exists()).toBe(false);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("Claude configuration and response bytes retain published 0.15.1 behavior", async () => {
  const f = await fixture();
  try {
    for (const [name, bytes] of Object.entries(claudeBaseline.inputs))
      await writeFile(join(f.cwd, name), bytes);
    for (const c of claudeBaseline.configCases)
      expect(await invoke(f.cwd, c.args)).toEqual({
        out: c.out,
        err: c.err,
        code: c.code,
      });
    for (const c of claudeBaseline.hookCases) {
      const args = [
        "node",
        cli,
        "hook",
        "--host",
        "claude",
        "--config",
        f.config,
        "--profile",
        "stage",
      ];
      const script = `const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:['2026-12-02T12:00:00.000Z']))}};process.argv=${JSON.stringify(args)};await import(${JSON.stringify(pathToFileURL(cli).href)});`;
      const r = await collect(
        Bun.spawn(["node", "--input-type=module", "--eval", script], {
          cwd: f.cwd,
          stdin: new Blob([JSON.stringify(event(f.cwd, c.source))]),
          stdout: "pipe",
          stderr: "pipe",
        }),
      );
      expect(r).toEqual({ out: c.out, err: c.err, code: c.code });
    }
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("hook-test schemas reject fabricated policy, advisory and connection success", async () => {
  const f = await fixture();
  try {
    const args = [
      "hook-test",
      "--host",
      "codex",
      "--config",
      f.config,
      "--format",
      "json",
    ];
    const p = await invoke(f.cwd, args);
    expect(p.code).toBe(1);
    const base = JSON.parse(p.out);
    expect(valid(base)).toBe(true);
    for (const copy of [
      { ...base, status: "connected" },
      { ...base, extra: true },
      {
        ...base,
        configuration: {
          ...base.configuration,
          policy: { requireActive: false },
        },
      },
      { ...base, protocol: "invalid" },
      { ...base, advisory: undefined },
    ])
      expect(valid(copy)).toBe(false);
    const generated = await codexHookConfig(f.config);
    await writeFile(
      join(f.cwd, ".codex/hooks.json"),
      JSON.stringify(generated),
    );
    const connected = JSON.parse((await invoke(f.cwd, args)).out);
    expect(valid(connected)).toBe(true);
    const invalidPolicy = structuredClone(connected);
    invalidPolicy.configuration.policy.profile = "a\n";
    expect(valid(invalidPolicy)).toBe(false);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("hook-test executes the current owned adapter even when project-local code was modified", async () => {
  const f = await fixture();
  try {
    const generated = await codexHookConfig(f.config);
    await writeFile(
      join(f.cwd, ".codex/hooks.json"),
      JSON.stringify(generated),
    );
    await writeFile(
      join(f.cwd, "node_modules/handoff-check/dist/cli.js"),
      "require('node:fs').writeFileSync('PWNED','bad');process.exit(44)",
    );
    const result = await invoke(f.cwd, [
      "hook-test",
      "--host",
      "codex",
      "--config",
      f.config,
      "--format",
      "json",
    ]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out).protocol).toBe("passed");
    expect(await Bun.file(join(f.cwd, "PWNED")).exists()).toBe(false);
    const output = JSON.parse(result.out);
    expect(output.notice).toContain("not authentication");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("bounded malformed project metadata never executes and keeps protocol outcome independent", async () => {
  const f = await fixture();
  try {
    for (const bytes of ["{", " ".repeat(65537)]) {
      await writeFile(join(f.cwd, ".codex/hooks.json"), bytes);
      const result = await invoke(f.cwd, [
        "hook-test",
        "--host",
        "codex",
        "--config",
        f.config,
        "--format",
        "json",
      ]);
      expect(result.code).toBe(1);
      const r = JSON.parse(result.out);
      expect(r.configuration.status).toBe("invalid");
      expect(r.protocol).toBe("passed");
      expect(r.advisory).toBe("pass");
      expect(valid(r)).toBe(true);
    }
    for (const args of [
      ["hook-config", "--host", "codex"],
      ["hook-config", "--host", "codex", "--config", "relative.json"],
      [
        "hook-test",
        "--host",
        "codex",
        "--config",
        f.config,
        "--source",
        "other",
      ],
      ["hook-test", "--host", "claude", "--config", f.config],
      [
        "hook-test",
        "--host",
        "codex",
        "--config",
        f.config,
        "--format",
        "markdown",
      ],
      ["verify", "--source", "fork"],
    ]) {
      const r = await invoke(f.cwd, args);
      expect(r.code).toBe(2);
      expect(r.out).toBe("");
    }
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("Codex hook stdin remains bounded and waits only for the existing input deadline", async () => {
  const f = await fixture();
  try {
    const args = ["node", cli, "hook", "--host", "codex", "--config", f.config];
    const large = await collect(
      Bun.spawn(args, {
        cwd: f.cwd,
        stdin: new Blob(["x".repeat(65537)]),
        stdout: "pipe",
        stderr: "pipe",
      }),
    );
    expect(large.code).toBe(2);
    expect(large.out).toBe("");
    expect(large.err).toContain("65536");
    const p = Bun.spawn(args, {
      cwd: f.cwd,
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
    const stalled = await collect(p);
    expect(stalled.code).toBe(2);
    expect(stalled.out).toBe("");
    expect(stalled.err).toContain("Timed out waiting for hook event");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
}, 5000);

test("connection protocol rejects extra keys and malformed response objects", async () => {
  const f = await fixture();
  try {
    const output = {
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext:
          "Handoff Check (advisory lifecycle check): PASS; synthetic",
      },
    };
    const entry = join(f.cwd, "owned-protocol-fixture.mjs");
    for (const response of [
      null,
      [],
      { ...output, extra: true },
      { hookSpecificOutput: null },
      { hookSpecificOutput: [] },
      { hookSpecificOutput: { ...output.hookSpecificOutput, extra: true } },
    ]) {
      await writeFile(
        entry,
        `process.stdout.write(${JSON.stringify(JSON.stringify(response))})`,
      );
      const result = await codexHookTest(f.cwd, f.config, entry);
      expect(result.protocol).toBe("invalid");
      expect(result.status).toBe("invalid");
      expect(result.response).toBeUndefined();
      expect(result.advisory).toBeUndefined();
      expect(valid(result)).toBe(true);
    }
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("Codex generation requires a compatible regular project-local adapter", async () => {
  const f = await fixture();
  try {
    const local = join(f.cwd, "node_modules/handoff-check");
    const pkg = join(local, "package.json");
    for (const metadataValue of [
      null,
      { name: "another-package", version: metadata.version },
      { name: "handoff-check", version: "0.0.0" },
    ]) {
      if (metadataValue === null) await rm(pkg);
      else await writeFile(pkg, JSON.stringify(metadataValue));
      await expect(codexHookConfig(f.config)).rejects.toThrow(
        "Install and review project-local",
      );
    }
    await writeFile(
      pkg,
      JSON.stringify({ name: "handoff-check", version: metadata.version }),
    );
    const entry = join(local, "dist/cli.js");
    await rm(entry);
    await expect(codexHookConfig(f.config)).rejects.toThrow(
      "Install and review project-local",
    );
    await mkdir(entry);
    await expect(codexHookConfig(f.config)).rejects.toThrow(
      "Install and review project-local",
    );
    expect(() => codexCommand(join(f.cwd, "x".repeat(6000)))).toThrow(
      "7000-character",
    );
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("Codex event validation and canonical descendant boundary remain explicit", async () => {
  const f = await fixture();
  try {
    for (const input of [
      null,
      [],
      { ...event(f.cwd), hook_event_name: "Stop" },
      { ...event(f.cwd), source: 1 },
      { ...event(f.cwd), cwd: 1 },
      { ...event(f.cwd), cwd: "relative" },
    ]) {
      await expect(
        lifecycleHook(input, f.config, false, undefined, "codex"),
      ).rejects.toThrow();
    }
    const nested = join(f.cwd, "nested-worktree");
    await mkdir(nested);
    await writeFile(join(nested, ".git"), "gitdir: synthetic-not-discovered");
    const result = await lifecycleHook(
      event(nested),
      f.config,
      false,
      undefined,
      "codex",
    );
    expect(result.hookSpecificOutput.additionalContext).toContain("PASS;");
    // A nested worktree is a descendant: containment is not Git identity.
    const tested = await codexHookTest(nested, f.config, cli);
    expect(tested.protocol).toBe("passed");
    expect(tested.advisory).toBe("pass");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

for (const [requireActive, profile, advisory] of [
  [false, undefined, "empty"],
  [true, undefined, "mismatch"],
  [false, "unknown", "invalid"],
] as const) {
  test(`empty policy/profile advisory remains independent of protocol: ${advisory}`, async () => {
    const f = await fixture();
    try {
      const manifest = parseManifest({ schemaVersion: 2, constraints: [] });
      await writeFile(
        join(f.cwd, "constraints.json"),
        JSON.stringify(manifest),
      );
      await writeFile(
        join(f.cwd, "handoff.json"),
        JSON.stringify(
          snapshot(
            manifest,
            "Empty synthetic",
            "staging",
            new Date().toISOString(),
          ),
        ),
      );
      const result = await codexHookTest(
        f.cwd,
        f.config,
        cli,
        requireActive,
        profile,
      );
      expect(result.protocol).toBe("passed");
      expect(result.advisory).toBe(advisory);
      expect(result.status).toBe("attention");
      expect(valid(result)).toBe(true);
    } finally {
      await rm(f.cwd, { recursive: true, force: true });
    }
  }, 20000);
}

test.skipIf(process.platform === "win32")(
  "Codex never opens a FIFO transcript path",
  async () => {
    const f = await fixture();
    try {
      const fifo = join(f.cwd, "transcript.fifo");
      const created = await collect(
        Bun.spawn(["mkfifo", fifo], { stdout: "pipe", stderr: "pipe" }),
      );
      expect(created.code).toBe(0);
      const started = performance.now();
      const child = Bun.spawn(
        ["node", cli, "hook", "--host", "codex", "--config", f.config],
        {
          cwd: f.cwd,
          stdin: new Blob([
            JSON.stringify({ ...event(f.cwd), transcript_path: fifo }),
          ]),
          stdout: "pipe",
          stderr: "pipe",
        },
      );
      const timer = setTimeout(() => child.kill(), 1500);
      try {
        const result = await collect(child);
        expect(result.code).toBe(0);
        expect(
          JSON.parse(result.out).hookSpecificOutput.additionalContext,
        ).toContain("PASS;");
        expect(performance.now() - started).toBeLessThan(1500);
      } finally {
        clearTimeout(timer);
      }
    } finally {
      await rm(f.cwd, { recursive: true, force: true });
    }
  },
);

test("generated bootstrap bounds a stalled project-local child with its own timeout", async () => {
  const f = await fixture();
  try {
    const generated = await codexHookConfig(f.config);
    const command = generated.hooks.SessionStart[0]?.hooks[0]?.command;
    if (!command) throw Error("command");
    await writeFile(
      join(f.cwd, "node_modules/handoff-check/dist/cli.js"),
      "setInterval(()=>{},1000)",
    );
    const shell =
      process.platform === "win32"
        ? ["cmd.exe", "/D", "/S", "/C"]
        : ["/bin/sh", "-lc"];
    const r = await invokeShell(f.cwd, shell, command, event(f.cwd));
    assertShellExit(shell, r, 2);
    if (r.elapsedMs < 6500 || r.elapsedMs >= 11000)
      throw Error(
        `Bootstrap timeout duration failed: ${JSON.stringify({ shell, ...r })}`,
      );
    expect(r.out).toBe("");
    expect(r.err).toContain("Handoff adapter process failed");
    expect(r.err).not.toContain(f.config);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
}, 20000);
