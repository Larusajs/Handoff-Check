import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { fullFormats } from "ajv-formats/dist/formats.js";
import recordSchema from "../schemas/context-record.v1.schema.json" with {
  type: "json",
};
import resultSchema from "../schemas/context-result.v1.schema.json" with {
  type: "json",
};
import { digest } from "../src/config.js";
import {
  type ContextRecord,
  contextBinding,
  contextInputLimit,
  contextRecordLimit,
  evaluateContext,
  makeContextRecord,
  parseContextRecord,
} from "../src/context.js";
import { readContextBytes } from "../src/context-files.js";
import {
  collectContextGit,
  contextGitEnvironment,
} from "../src/context-git.js";
import { parseManifest } from "../src/validation.js";
import { snapshot, verify } from "../src/verifier.js";

const cli = resolve("dist/cli.js");
const now = "2026-12-08T00:00:00Z";
const manifest = parseManifest({
  schemaVersion: 2,
  constraints: [
    {
      id: "A",
      revision: 1,
      scope: "global",
      description: "Review current work",
      source: "DO-NOT-READ",
    },
  ],
});
const handoff = snapshot(manifest, "Resume existing baseline", "staging", now);
const verification = verify(manifest, handoff, "staging", now, {
  requireActive: true,
});
const hash = digest(Buffer.from(JSON.stringify(handoff)));
const observed = {
  worktree: resolve("synthetic-root"),
  commit: "a".repeat(40),
  branch: "refs/heads/main",
};
const binding = contextBinding(verification, hash);
const record = makeContextRecord(
  evaluateContext("record", verification, binding, undefined, observed),
);
const ajv = new Ajv2020();
ajv.addFormat("date-time", fullFormats["date-time"]);
const validRecord = ajv.compile(recordSchema),
  validResult = ajv.compile(resultSchema);
async function collect(p: ReturnType<typeof Bun.spawn>) {
  const [out, err, code] = await Promise.all([
    new Response(p.stdout as ReadableStream).text(),
    new Response(p.stderr as ReadableStream).text(),
    p.exited,
  ]);
  return { out, err, code };
}
async function git(cwd: string, args: string[]) {
  const result = await collect(
    Bun.spawn(
      [
        "git",
        "--no-optional-locks",
        "-c",
        "core.fsmonitor=false",
        "-c",
        `core.hooksPath=${process.platform === "win32" ? "NUL" : "/dev/null"}`,
        "-c",
        "user.name=Synthetic Test",
        "-c",
        "user.email=synthetic@example.invalid",
        "-C",
        cwd,
        ...args,
      ],
      {
        env: contextGitEnvironment(process.env),
        stdout: "pipe",
        stderr: "pipe",
      },
    ),
  );
  if (result.code)
    throw Error(`Fixture Git failed: ${JSON.stringify({ args, ...result })}`);
  return result.out.trim();
}
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "handoff context ü '& "));
  await git(root, ["init", "--initial-branch=main"]);
  await writeFile(join(root, "tracked.txt"), "Synthetic tracked state\n");
  await git(root, ["add", "tracked.txt"]);
  await git(root, ["commit", "-m", "Synthetic fixture"]);
  await writeFile(
    join(root, ".handoff-check.json"),
    JSON.stringify({ schemaVersion: 1, scope: "staging" }),
  );
  await writeFile(join(root, "constraints.json"), JSON.stringify(manifest));
  await writeFile(join(root, "handoff.json"), JSON.stringify(handoff));
  return root;
}
async function run(
  cwd: string,
  args: string[],
  env?: NodeJS.ProcessEnv,
  preload?: string,
) {
  return collect(
    Bun.spawn(
      ["node", ...(preload ? ["--require", preload] : []), cli, ...args],
      { cwd, env: env ?? process.env, stdout: "pipe", stderr: "pipe" },
    ),
  );
}
async function capture(root: string, preload?: string) {
  const result = await run(
    root,
    ["context-record", "--output", "context.json", "--format", "json"],
    undefined,
    preload,
  );
  if (result.code) throw Error(JSON.stringify(result));
  return JSON.parse(
    await readFile(join(root, "context.json"), "utf8"),
  ) as ContextRecord;
}

test("pure continuity composes existing verification and exposes independent binding/Git findings", () => {
  expect(validRecord(record)).toBe(true);
  const clean = evaluateContext(
    "check",
    verification,
    binding,
    record,
    observed,
  );
  expect(clean.status).toBe("unchanged");
  expect(validResult(clean)).toBe(true);
  const moved = evaluateContext("check", verification, binding, record, {
    ...observed,
    worktree: resolve("other-root"),
    commit: "b".repeat(40),
    branch: null,
  });
  expect(moved.findings.map((f) => f.code)).toEqual([
    "WORKTREE_CHANGED",
    "COMMIT_CHANGED",
    "BRANCH_CHANGED",
  ]);
  expect(moved.status).toBe("attention");
  expect(validResult(moved)).toBe(true);
  const stale = evaluateContext(
    "check",
    verification,
    { ...binding, handoffSha256: `sha256:${"b".repeat(64)}`, profile: "other" },
    record,
  );
  expect(stale.findings.map((f) => f.code)).toEqual([
    "HANDOFF_CHANGED",
    "PROFILE_CHANGED",
  ]);
  expect(stale.context.status).toBe("not-checked");
  expect(validResult(stale)).toBe(true);
  expect(() =>
    evaluateContext("check", verification, binding, {
      ...record,
      projectId: "other",
    }),
  ).toThrow("parity");
  expect(() => parseContextRecord({ ...record, extra: true })).toThrow();
  expect(() =>
    parseContextRecord({
      ...record,
      policies: { requireContent: false, requireActive: true },
    }),
  ).toThrow();
  for (const commit of ["x", "a".repeat(41), `${"a".repeat(64)}\n`])
    expect(() =>
      parseContextRecord({ ...record, git: { ...observed, commit } }),
    ).toThrow();
  expect(
    parseContextRecord({
      ...record,
      git: { ...observed, commit: "c".repeat(64), branch: null },
    }).git.branch,
  ).toBe(null);
});

test("post-Git expiry retains truthful context separately from failed final verification", () => {
  const expired = {
    ...verification,
    status: "mismatch" as const,
    activeConstraintCount: 0,
    expectedConstraints: [],
    findings: [
      { code: "NO_ACTIVE_CONSTRAINTS" as const, message: "No active rules" },
    ],
  };
  const checked = evaluateContext(
    "check",
    expired,
    { ...binding },
    record,
    observed,
  );
  expect(checked.status).toBe("attention");
  expect(checked.context.status).toBe("unchanged");
  expect(checked.context.observed).toEqual(observed);
  expect(validResult(checked)).toBe(true);
  const refused = evaluateContext(
    "record",
    expired,
    binding,
    undefined,
    observed,
  );
  expect(refused.context.status).toBe("observed");
  expect(refused.status).toBe("attention");
  expect(validResult(refused)).toBe(true);
  expect(() => makeContextRecord(refused)).toThrow();
  const initial = evaluateContext("record", expired, binding);
  expect(initial.context.status).toBe("not-checked");
  expect(validResult(initial)).toBe(true);
  const fake = structuredClone(refused);
  fake.status = "captured";
  expect(validResult(fake)).toBe(false);
  const invented = structuredClone(checked);
  invented.context.status = "changed";
  expect(validResult(invented)).toBe(false);
});

test("Node captures/checks invocation Git state and preserves baseline and Git bytes", async () => {
  const root = await fixture();
  try {
    const names = [
      "constraints.json",
      "handoff.json",
      ".handoff-check.json",
      ".git/HEAD",
      ".git/index",
      ".git/config",
    ];
    const before = await Promise.all(names.map((n) => readFile(join(root, n))));
    const saved = await capture(root);
    expect(validRecord(saved)).toBe(true);
    expect(saved.git.worktree).toBe(
      await import("node:fs/promises").then((m) => m.realpath(root)),
    );
    const pass = await run(root, [
      "context-check",
      "--context",
      "context.json",
      "--format",
      "json",
    ]);
    expect(pass.code).toBe(0);
    expect(validResult(JSON.parse(pass.out))).toBe(true);
    expect(
      (await run(root, ["context-record", "--output", "context.json"])).code,
    ).toBe(2);
    for (const [i, n] of names.entries()) {
      const bytes = before[i];
      if (!bytes) throw Error("fixture");
      expect(await readFile(join(root, n))).toEqual(bytes);
    }
    await git(root, ["switch", "-c", "same-commit"]);
    const branch = JSON.parse(
      (
        await run(root, [
          "context-check",
          "--context",
          "context.json",
          "--format",
          "json",
        ])
      ).out,
    );
    expect(branch.findings).toEqual([{ code: "BRANCH_CHANGED" }]);
    await git(root, ["commit", "--allow-empty", "-m", "New context only"]);
    const commit = JSON.parse(
      (
        await run(root, [
          "context-check",
          "--context",
          "context.json",
          "--format",
          "json",
        ])
      ).out,
    );
    expect(commit.findings.map((f: { code: string }) => f.code)).toEqual([
      "COMMIT_CHANGED",
      "BRANCH_CHANGED",
    ]);
    expect(commit.verification.status).toBe("verified");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("Git continuity intentionally excludes staged, unstaged, untracked and ignored contents", async () => {
  const root = await fixture();
  try {
    await capture(root);
    await writeFile(join(root, "tracked.txt"), "Unstaged edit\n");
    expect(
      (await run(root, ["context-check", "--context", "context.json"])).code,
    ).toBe(0);
    await git(root, ["add", "tracked.txt"]);
    await writeFile(join(root, "untracked.txt"), "Untracked\n");
    await writeFile(join(root, ".git/info/exclude"), "ignored.txt\n");
    await writeFile(join(root, "ignored.txt"), "Ignored\n");
    const result = await run(root, [
      "context-check",
      "--context",
      "context.json",
      "--format",
      "json",
    ]);
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out).notice).toContain(
      "No dirty/index/document-content coverage",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("external shared config never relocates invocation repository and subdirectories canonicalize", async () => {
  const root = await fixture(),
    other = await fixture(),
    outside = await mkdtemp(join(tmpdir(), "handoff metadata "));
  try {
    for (const name of ["constraints.json", "handoff.json"])
      await writeFile(join(outside, name), await readFile(join(root, name)));
    const config = join(outside, "config.json");
    await writeFile(
      config,
      JSON.stringify({ schemaVersion: 1, scope: "staging" }),
    );
    const output = join(outside, "context.json");
    expect(
      (
        await run(root, [
          "context-record",
          "--config",
          config,
          "--output",
          output,
        ])
      ).code,
    ).toBe(0);
    await mkdir(join(root, "nested"));
    expect(
      (
        await run(join(root, "nested"), [
          "context-check",
          "--config",
          config,
          "--context",
          output,
        ])
      ).code,
    ).toBe(0);
    const wrong = await run(other, [
      "context-check",
      "--config",
      config,
      "--context",
      output,
      "--format",
      "json",
    ]);
    expect(wrong.code).toBe(1);
    expect(
      JSON.parse(wrong.out).findings.some(
        (f: { code: string }) => f.code === "WORKTREE_CHANGED",
      ),
    ).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(other, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
}, 30000);

test("failed verification and stale handoff/scope/profile bindings never spawn Git", async () => {
  const root = await fixture();
  try {
    await capture(root);
    const preload = join(root, "forbidden.cjs");
    await writeFile(
      preload,
      "const p=require('node:child_process'),f=p.execFile;p.execFile=function(file,...args){if(file==='git')throw Error('GIT MUST NOT RUN');return f.call(this,file,...args)};require('node:module').syncBuiltinESMExports();",
    );
    await writeFile(
      join(root, "handoff.json"),
      JSON.stringify(handoff, null, 2),
    );
    const stale = await run(
      root,
      ["context-check", "--context", "context.json", "--format", "json"],
      undefined,
      preload,
    );
    expect(stale.code).toBe(1);
    expect(JSON.parse(stale.out).findings).toEqual([
      { code: "HANDOFF_CHANGED" },
    ]);
    expect(stale.err).toBe("");
    await writeFile(
      join(root, "handoff.json"),
      JSON.stringify({ ...handoff, activeConstraints: [] }),
    );
    const mismatch = await run(
      root,
      ["context-record", "--output", "must-not-exist.json", "--format", "json"],
      undefined,
      preload,
    );
    expect(mismatch.code).toBe(1);
    expect(JSON.parse(mismatch.out).context.status).toBe("not-checked");
    expect(await Bun.file(join(root, "must-not-exist.json")).exists()).toBe(
      false,
    );
    await writeFile(
      join(root, "constraints.json"),
      JSON.stringify({ schemaVersion: 2, constraints: [] }),
    );
    const empty = snapshot(
      parseManifest({ schemaVersion: 2, constraints: [] }),
      "Empty",
      "staging",
      now,
    );
    await writeFile(join(root, "handoff.json"), JSON.stringify(empty));
    const zero = await run(
      root,
      ["context-record", "--output", "zero.json", "--format", "json"],
      undefined,
      preload,
    );
    expect(zero.code).toBe(1);
    expect(JSON.parse(zero.out).verification.findings[0].code).toBe(
      "NO_ACTIVE_CONSTRAINTS",
    );
    expect(await Bun.file(join(root, "zero.json")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("Git collector scrubs ambient repository/config/trace variables case-insensitively", async () => {
  const env = contextGitEnvironment({
    PATH: "fixed",
    GIT_DIR: "evil",
    git_work_tree: "evil",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "core.fsmonitor",
    GIT_CONFIG_VALUE_0: "evil",
    GIT_TRACE: "evil",
    GIT_NO_LAZY_FETCH: "0",
  });
  expect(env.PATH).toBe("fixed");
  expect(env.GIT_DIR).toBeUndefined();
  expect(env.git_work_tree).toBeUndefined();
  expect(env.GIT_CONFIG_COUNT).toBeUndefined();
  expect(env.GIT_TRACE).toBeUndefined();
  expect(env.GIT_CONFIG_GLOBAL).toBe(
    process.platform === "win32" ? "NUL" : "/dev/null",
  );
  expect(env.GIT_CONFIG_SYSTEM).toBe(env.GIT_CONFIG_GLOBAL);
  expect(env.GIT_NO_LAZY_FETCH).toBe("1");
  const root = await fixture(),
    other = await fixture();
  try {
    await capture(root);
    const evil = join(root, "evil.gitconfig");
    await writeFile(evil, "[core]\nfsmonitor = touch PWNED\n");
    const result = await run(
      root,
      ["context-check", "--context", "context.json", "--format", "json"],
      {
        ...process.env,
        GIT_DIR: join(other, ".git"),
        GIT_WORK_TREE: other,
        GIT_INDEX_FILE: join(other, "foreign-index"),
        GIT_COMMON_DIR: join(other, ".git"),
        GIT_CONFIG_GLOBAL: evil,
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "core.fsmonitor",
        GIT_CONFIG_VALUE_0: "touch PWNED",
      },
    );
    expect(result.code).toBe(0);
    expect(await Bun.file(join(root, "PWNED")).exists()).toBe(false);
    expect(await Bun.file(join(other, "foreign-index")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(other, { recursive: true, force: true });
  }
}, 30000);

test("detached contexts work while nonrepo, bare and unborn repositories are invalid", async () => {
  const root = await fixture(),
    empty = await mkdtemp(join(tmpdir(), "handoff noGit "));
  try {
    await git(root, ["checkout", "--detach"]);
    expect((await collectContextGit(root)).branch).toBe(null);
    await expect(collectContextGit(empty)).rejects.toThrow("Cannot collect");
    await git(empty, ["init"]);
    await expect(collectContextGit(empty)).rejects.toThrow("Cannot collect");
    const bare = join(empty, "bare");
    await mkdir(bare);
    await git(bare, ["init", "--bare"]);
    await expect(collectContextGit(bare)).rejects.toThrow("Cannot collect");
    const abort = new AbortController();
    abort.abort();
    await expect(collectContextGit(root, abort.signal)).rejects.toThrow(
      "Cannot collect",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(empty, { recursive: true, force: true });
  }
}, 30000);

for (const operation of ["record", "check"] as const)
  test(`controlled clock expiry after real paired Git refuses ${operation} without losing observed context`, async () => {
    const root = await fixture();
    try {
      const expiring = parseManifest({
        schemaVersion: 2,
        constraints: [
          {
            ...manifest.constraints[0],
            expiresAt: new Date(Date.parse(now) + 2000).toISOString(),
          },
        ],
      });
      const saved = snapshot(expiring, "Cross expiry", "staging", now);
      await writeFile(join(root, "constraints.json"), JSON.stringify(expiring));
      await writeFile(join(root, "handoff.json"), JSON.stringify(saved));
      const clock = `const RealDate=Date;let clock=${Date.parse(now)};global.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[clock]))}static now(){return clock}};`;
      const fixed = join(root, "fixed-clock.cjs");
      await writeFile(fixed, clock);
      if (operation === "check") await capture(root, fixed);
      const preload = join(root, "advance-clock.cjs");
      await writeFile(
        preload,
        `${clock}const fs=require('node:fs'),p=require('node:child_process'),f=p.execFile;let calls=0;p.execFile=function(file,args,options,callback){if(file==='git')return f.call(this,file,args,options,(...result)=>{if(!result[0]){calls++;if(calls===6)clock+=3000;fs.writeFileSync('git-calls.json',JSON.stringify({calls}))}callback(...result)});return f.call(this,file,args,options,callback)};require('node:module').syncBuiltinESMExports();`,
      );
      const result = await run(
        root,
        operation === "record"
          ? ["context-record", "--output", "refused.json", "--format", "json"]
          : ["context-check", "--context", "context.json", "--format", "json"],
        undefined,
        preload,
      );
      expect(result.code).toBe(1);
      const value = JSON.parse(result.out);
      expect(value.verification.status).toBe("mismatch");
      expect(value.context.status).toBe(
        operation === "record" ? "observed" : "unchanged",
      );
      expect(value.context.observed).toBeDefined();
      expect(
        JSON.parse(await readFile(join(root, "git-calls.json"), "utf8")).calls,
      ).toBe(6);
      expect(validResult(value)).toBe(true);
      expect(await Bun.file(join(root, "refused.json")).exists()).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30000);

test("new context readers enforce inclusive bounds and reject nonregular input", async () => {
  const root = await mkdtemp(join(tmpdir(), "handoff bounded "));
  try {
    const path = join(root, "bytes.json");
    await writeFile(path, Buffer.alloc(contextRecordLimit));
    expect((await readContextBytes(path, contextRecordLimit)).length).toBe(
      contextRecordLimit,
    );
    await writeFile(path, Buffer.alloc(contextRecordLimit + 1));
    await expect(readContextBytes(path, contextRecordLimit)).rejects.toThrow();
    await writeFile(path, Buffer.alloc(contextInputLimit));
    expect((await readContextBytes(path, contextInputLimit)).length).toBe(
      contextInputLimit,
    );
    await expect(readContextBytes(root, contextInputLimit)).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("context CLI rejects policy/time overrides and default commands never accept context records", async () => {
  const root = await fixture();
  try {
    for (const args of [
      ["context-record"],
      ["context-check"],
      ["context-record", "--output", "x", "--as-of", now],
      ["context-check", "--context", "x", "--require-active"],
      ["context-check", "--context", "x", "--output", "y"],
      ["context-record", "--output", "x", "--context", "y"],
      ["context-check", "--context", "x", "--", "node"],
      ["verify", "--context", "x"],
      ["check", "--context", "x"],
      ["run", "--context", "x", "--", "node"],
    ]) {
      const r = await run(root, args);
      expect(r.code).toBe(2);
      expect(r.out).toBe("");
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("result schema rejects contradictory operation, status and finding claims", () => {
  const checked = evaluateContext(
    "check",
    verification,
    binding,
    record,
    observed,
  );
  const changed = evaluateContext("check", verification, binding, record, {
    ...observed,
    commit: "b".repeat(40),
  });
  const mutations = [
    { ...checked, output: resolve("invented.json") },
    { ...checked, status: "attention", findings: [{ code: "COMMIT_CHANGED" }] },
    {
      ...checked,
      status: "attention",
      findings: [{ code: "VERIFICATION_MISMATCH" }],
    },
    {
      ...checked,
      status: "attention",
      findings: [{ code: "HANDOFF_CHANGED" }],
    },
    { ...changed, context: { ...changed.context, status: "unchanged" } },
    {
      ...checked,
      operation: "record",
      status: "attention",
      binding: { status: "not-recorded", current: binding },
      context: { status: "unchanged", observed },
      findings: [{ code: "VERIFICATION_MISMATCH" }],
    },
  ];
  for (const value of mutations) expect(validResult(value)).toBe(false);
});

test("scope and explicit profile drift suppress every Git subprocess", async () => {
  const root = await fixture();
  try {
    await capture(root);
    const saved = JSON.parse(
      await readFile(join(root, "context.json"), "utf8"),
    );
    const preload = join(root, "forbidden.cjs");
    await writeFile(
      preload,
      "const p=require('node:child_process'),f=p.execFile;p.execFile=function(file,...args){if(file==='git')throw Error('GIT FORBIDDEN');return f.call(this,file,...args)};require('node:module').syncBuiltinESMExports();",
    );
    for (const [key, value, code] of [
      ["scope", "other", "SCOPE_CHANGED"],
      ["profile", "other", "PROFILE_CHANGED"],
    ] as const) {
      await writeFile(
        join(root, "context.json"),
        JSON.stringify({ ...saved, [key]: value }),
      );
      const result = await run(
        root,
        ["context-check", "--context", "context.json", "--format", "json"],
        undefined,
        preload,
      );
      expect(result.code).toBe(1);
      expect(JSON.parse(result.out).findings).toEqual([{ code }]);
      expect(result.err).toBe("");
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("collector rejects moving tuples, invalid root output and missing Git without leaking diagnostics", async () => {
  const root = await fixture();
  try {
    for (const [name, logic] of [
      [
        "moving",
        "if(args.includes('--verify')&&++heads===2)return callback(null,'b'.repeat(40)+'\\n','')",
      ],
      [
        "relative",
        "if(args.includes('--show-toplevel'))return callback(null,'relative\\n','')",
      ],
      [
        "missing",
        "return callback(Object.assign(Error('PRIVATE GIT FAILURE'),{code:'ENOENT'}),'','PRIVATE STDERR')",
      ],
      [
        "unsupported",
        "if(!args.includes('--no-lazy-fetch'))throw Error('guard missing');return callback(Object.assign(Error('PRIVATE unsupported option'),{code:129}),'','PRIVATE STDERR')",
      ],
    ] as const) {
      const preload = join(root, `${name}.cjs`);
      await writeFile(
        preload,
        `const p=require('node:child_process'),f=p.execFile;let heads=0;p.execFile=function(file,args,opts,callback){if(file==='git'){${logic};}return f.call(this,file,args,opts,callback)};require('node:module').syncBuiltinESMExports();`,
      );
      const result = await run(
        root,
        ["context-record", "--output", `${name}.json`, "--format", "json"],
        undefined,
        preload,
      );
      expect(result.code).toBe(2);
      expect(result.out).toBe("");
      expect(result.err).not.toContain("PRIVATE");
      expect(await Bun.file(join(root, `${name}.json`)).exists()).toBe(false);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

for (const mode of [
  "timeout",
  "overflow",
  "combined",
  "aggregate",
  "cancel",
] as const)
  test(`Git ${mode} failure is bounded and never creates a capture`, async () => {
    const root = await fixture();
    try {
      const preload = join(root, `${mode}.cjs`);
      const dispatch =
        mode === "aggregate"
          ? "const out=args.includes('--show-toplevel')?process.cwd():args.includes('--verify')?'a'.repeat(40):'refs/heads/main';script='setTimeout(()=>process.stdout.write('+JSON.stringify(out+'\\n')+'),1400)';"
          : mode === "overflow"
            ? "script=\"process.stderr.write('PRIVATE STDERR');process.stdout.write('x'.repeat(65537));\";"
            : mode === "combined"
              ? "const out=args.includes('--show-toplevel')?process.cwd():args.includes('--verify')?'a'.repeat(40):'refs/heads/main';script='process.stdout.write('+JSON.stringify(out+'\\n')+');process.stderr.write(\"x\".repeat(65520));';"
              : "script=\"process.stderr.write('PRIVATE STDERR');setInterval(()=>{},1000);\";";
      await writeFile(
        preload,
        `const p=require('node:child_process'),f=p.execFile;p.execFile=function(file,args,opts,callback){if(file!=='git')return f.call(this,file,args,opts,callback);let script;${dispatch}const child=f.call(this,process.execPath,['-e',script],opts,callback);${mode === "cancel" ? "setTimeout(()=>process.emit('SIGTERM'),50);" : ""}return child};require('node:module').syncBuiltinESMExports();`,
      );
      const started = performance.now();
      const result = await run(
        root,
        ["context-record", "--output", "refused.json", "--format", "json"],
        undefined,
        preload,
      );
      const elapsed = performance.now() - started;
      expect(result.code).toBe(2);
      expect(result.out).toBe("");
      expect(result.err).not.toContain("PRIVATE");
      expect(await Bun.file(join(root, "refused.json")).exists()).toBe(false);
      if (mode === "timeout") {
        expect(elapsed).toBeGreaterThanOrEqual(1800);
        expect(elapsed).toBeLessThan(6000);
      } else if (mode === "aggregate") {
        expect(elapsed).toBeGreaterThanOrEqual(7500);
        expect(elapsed).toBeLessThan(12000);
      } else expect(elapsed).toBeLessThan(6000);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30000);

test("new input byte bounds include growth and no record is emitted for unsupported legacy content", async () => {
  const root = await fixture();
  try {
    const path = join(root, "large.json");
    await writeFile(path, Buffer.alloc(contextInputLimit + 1));
    await expect(readContextBytes(path, contextInputLimit)).rejects.toThrow();
    await capture(root);
    const raw = await readFile(join(root, "context.json"), "utf8");
    await writeFile(
      join(root, "context.json"),
      raw + " ".repeat(contextRecordLimit),
    );
    const preload = join(root, "growth.cjs");
    await writeFile(
      preload,
      "const p=require('node:fs/promises'),o=p.open;p.open=async function(path,...args){const h=await o.call(this,path,...args);if(String(path).endsWith('context.json')){const stat=h.stat.bind(h);h.stat=async()=>{const value=await stat();value.size=0;return value}}return h};require('node:module').syncBuiltinESMExports();",
    );
    const grown = await run(
      root,
      ["context-check", "--context", "context.json", "--format", "json"],
      undefined,
      preload,
    );
    expect(grown.code).toBe(2);
    expect(grown.out).toBe("");
    await writeFile(
      join(root, "handoff.json"),
      JSON.stringify({
        schemaVersion: 1,
        task: "Legacy",
        activeConstraints: ["A"],
      }),
    );
    const legacy = await run(root, [
      "context-record",
      "--output",
      "legacy.json",
    ]);
    expect(legacy.code).toBe(2);
    expect(legacy.err).toContain("content-aware");
    expect(await Bun.file(join(root, "legacy.json")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

for (const failure of ["write", "close", "cancel"] as const)
  test(`late capture ${failure} failure warns about the new file without claiming success`, async () => {
    const root = await fixture();
    try {
      const preload = join(root, `${failure}.cjs`);
      const action =
        failure === "write"
          ? "h.writeFile=async()=>{throw Error('PRIVATE WRITE')};"
          : failure === "close"
            ? "const close=h.close.bind(h);h.close=async()=>{await close();throw Error('PRIVATE CLOSE')};"
            : "process.emit('SIGTERM');";
      await writeFile(
        preload,
        `const p=require('node:fs/promises'),o=p.open;p.open=async function(path,...args){const h=await o.call(this,path,...args);if(args[0]==='wx'&&String(path).endsWith('late.json')){${action}}return h};require('node:module').syncBuiltinESMExports();`,
      );
      const result = await run(
        root,
        ["context-record", "--output", "late.json", "--format", "json"],
        undefined,
        preload,
      );
      expect(result.code).toBe(2);
      expect(result.out).toBe("");
      expect(result.err).toContain("empty, partial or complete");
      expect(result.err).not.toContain("PRIVATE");
      expect(await Bun.file(join(root, "late.json")).exists()).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30000);

test.skipIf(process.platform === "win32")(
  "FIFO context metadata fails promptly without content reads",
  async () => {
    const root = await fixture();
    try {
      const fifo = join(root, "fifo");
      expect(
        (
          await collect(
            Bun.spawn(["mkfifo", fifo], { stdout: "pipe", stderr: "pipe" }),
          )
        ).code,
      ).toBe(0);
      const result = await run(root, [
        "context-check",
        "--context",
        fifo,
        "--format",
        "json",
      ]);
      expect(result.code).toBe(2);
      expect(result.out).toBe("");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  10000,
);

test("linked worktrees at the same commit retain distinct invocation roots", async () => {
  const root = await fixture();
  try {
    const saved = await capture(root),
      linked = join(root, "linked-tree");
    await git(root, ["worktree", "add", "--detach", linked, "HEAD"]);
    const result = await run(linked, [
      "context-check",
      "--config",
      join(root, ".handoff-check.json"),
      "--context",
      join(root, "context.json"),
      "--format",
      "json",
    ]);
    expect(result.code).toBe(1);
    const value = JSON.parse(result.out);
    expect(value.context.observed.commit).toBe(saved.git.commit);
    expect(value.findings.map((f: { code: string }) => f.code)).toEqual([
      "WORKTREE_CHANGED",
      "BRANCH_CHANGED",
    ]);
    expect(value.verification.status).toBe("verified");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);

test("missing promisor commit never invokes a remote helper during Node capture", async () => {
  const root = await fixture(),
    helperDirectory = await mkdtemp(join(tmpdir(), "handoff-promisor-helper-"));
  try {
    const marker = join(root, "helper-marker"),
      head = await git(root, ["rev-parse", "HEAD"]);
    await writeFile(
      join(helperDirectory, "git-remote-marker"),
      '#!/bin/sh\nprintf "invoked\\n" >> "$HANDOFF_HELPER_MARKER"\nexit 1\n',
      { mode: 0o755 },
    );
    await git(root, ["config", "remote.origin.url", "marker::local"]);
    await git(root, ["config", "remote.origin.promisor", "true"]);
    await git(root, ["config", "protocol.marker.allow", "always"]);
    await rm(join(root, ".git", "objects", head.slice(0, 2), head.slice(2)));
    const inherited = contextGitEnvironment(process.env);
    const inheritedPath = Object.entries(inherited).find(([key]) =>
      /^PATH$/i.test(key),
    )?.[1];
    for (const key of Object.keys(inherited))
      if (/^PATH$/i.test(key)) delete inherited[key];
    const env = {
      ...inherited,
      PATH: `${helperDirectory}${delimiter}${inheritedPath ?? ""}`,
      // The helper runs under Git's POSIX shell even on Windows.
      HANDOFF_HELPER_MARKER: marker.replaceAll("\\", "/"),
    };
    // Positive control proves this local-only fixture can invoke its harmless helper.
    const controlEnv: NodeJS.ProcessEnv = { ...env };
    delete controlEnv.GIT_NO_LAZY_FETCH;
    const control = await collect(
      Bun.spawn(
        [
          "node",
          "-e",
          "const r=require('node:child_process').spawnSync('git',['-C',process.argv[1],'rev-parse','--verify','HEAD^{commit}'],{encoding:'utf8',timeout:5000});process.stdout.write(r.stdout??'');process.stderr.write(r.stderr??String(r.error??''));process.exit(r.status??2)",
          root,
        ],
        { env: controlEnv, stdout: "pipe", stderr: "pipe" },
      ),
    );
    expect(control.code).not.toBe(0);
    if (!(await Bun.file(marker).exists()))
      throw Error(
        `Local helper positive control did not run: ${JSON.stringify(control)}`,
      );
    expect(await readFile(marker, "utf8")).toContain("invoked");
    await rm(marker);
    const objectBytes = async () => {
      const paths = await readdir(join(root, ".git", "objects"), {
        recursive: true,
        withFileTypes: true,
      });
      const values: Record<string, string> = {};
      for (const entry of paths)
        if (entry.isFile()) {
          const path = join(entry.parentPath, entry.name);
          values[path] = digest(await readFile(path));
        }
      return values;
    };
    const before = await objectBytes(),
      config = await readFile(join(root, ".git", "config"));
    const result = await run(
      root,
      ["context-record", "--output", "promisor.json", "--format", "json"],
      env,
    );
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(await Bun.file(marker).exists()).toBe(false);
    expect(await Bun.file(join(root, "promisor.json")).exists()).toBe(false);
    expect(await objectBytes()).toEqual(before);
    expect(await readFile(join(root, ".git", "config"))).toEqual(config);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(helperDirectory, { recursive: true, force: true });
  }
}, 30000);

test("full SHA256 repository commits and hostile local Git config remain read-only", async () => {
  const root = await mkdtemp(join(tmpdir(), "handoff sha256 "));
  try {
    await git(root, [
      "init",
      "--object-format=sha256",
      "--initial-branch=main",
    ]);
    await writeFile(join(root, "tracked.txt"), "Synthetic\n");
    await git(root, ["add", "tracked.txt"]);
    await git(root, ["commit", "-m", "SHA256 fixture"]);
    await git(root, ["config", "core.fsmonitor", "touch PWNED"]);
    const before = await readFile(join(root, ".git/config"));
    const result = await collectContextGit(root);
    expect(result.commit.length).toBe(64);
    expect(result.branch).toBe("refs/heads/main");
    expect(await Bun.file(join(root, "PWNED")).exists()).toBe(false);
    expect(await readFile(join(root, ".git/config"))).toEqual(before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);
