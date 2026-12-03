import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { fullFormats } from "ajv-formats/dist/formats.js";
import planSchema from "../schemas/refs-plan.v1.schema.json" with {
  type: "json",
};
import registrySchema from "../schemas/refs-registry.v1.schema.json" with {
  type: "json",
};
import resultSchema from "../schemas/refs-result.v1.schema.json" with {
  type: "json",
};
import {
  boundedRefMetadata,
  observeRefs,
  packageScript,
} from "../src/ref-files.js";
import {
  evaluateRefs,
  parseRefPlan,
  parseRefRegistry,
  recordRefs,
  refsByteLimit,
  refsText,
  selectRefs,
} from "../src/refs.js";
import { parseManifest } from "../src/validation.js";

const asOf = "2026-12-03T12:00:00Z";
const manifest = parseManifest({
  schemaVersion: 2,
  constraints: [
    {
      id: "A",
      revision: 1,
      scope: "global",
      description: "Check explicit targets",
      source: "DO-NOT-READ",
    },
    {
      id: "B",
      revision: 1,
      scope: "staging",
      description: "Uncovered is explicit",
      source: "DO-NOT-READ",
    },
    {
      id: "C",
      revision: 1,
      scope: "staging",
      description: "Inactive",
      source: "DO-NOT-READ",
      expiresAt: asOf,
    },
  ],
});
const plan = parseRefPlan({
  schemaVersion: 1,
  checks: [
    { id: "file", ruleId: "A", kind: "file", path: "policy.md" },
    { id: "directory", ruleId: "A", kind: "directory", path: "docs" },
    {
      id: "script",
      ruleId: "A",
      kind: "package-script",
      path: "package.json",
      script: "test",
    },
  ],
});
const ajv = new Ajv2020();
ajv.addFormat("date-time", fullFormats["date-time"]);
const validPlan = ajv.compile(planSchema),
  validRegistry = ajv.compile(registrySchema),
  validResult = ajv.compile(resultSchema);
const cli = resolve("dist/cli.js");
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "handoff refs ü & "));
  await mkdir(join(root, "docs"));
  await writeFile(join(root, "policy.md"), "Synthetic policy\n");
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({ scripts: { test: "touch PWNED && arbitrary-program" } }),
  );
  await writeFile(
    join(root, ".handoff-check.json"),
    JSON.stringify({ schemaVersion: 1, scope: "staging" }),
  );
  await writeFile(join(root, "constraints.json"), JSON.stringify(manifest));
  await writeFile(join(root, "plan.json"), JSON.stringify(plan));
  return root;
}
async function run(root: string, args: string[], preload?: string) {
  const p = Bun.spawn(
    ["node", ...(preload ? ["--require", preload] : []), cli, ...args],
    { cwd: root, stdout: "pipe", stderr: "pipe" },
  );
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  return { out, err, code };
}

test("reference capture and subset evaluation preserve rule identity and expose uncovered coverage", () => {
  const registry = recordRefs(manifest, plan, asOf);
  expect(validPlan(plan)).toBe(true);
  expect(validRegistry(registry)).toBe(true);
  const result = evaluateRefs(
    manifest,
    registry,
    "staging",
    asOf,
    new Map(plan.checks.map((c) => [c.id, "PRESENT" as const])),
  );
  expect(validResult(result)).toBe(true);
  expect(result.status).toBe("satisfied");
  expect(result.activeConstraintCount).toBe(2);
  expect(result.coveredActiveConstraintCount).toBe(1);
  expect(result.uncoveredActiveConstraintCount).toBe(1);
  expect(result.eligibleCheckCount).toBe(3);
  expect(refsText(result)).toContain("Explicit subset coverage");
  expect(refsText(result, true)).toContain("1 uncovered");
  const missing = evaluateRefs(manifest, registry, "staging", asOf, new Map());
  expect(missing.status).toBe("attention");
  expect(missing.coveredActiveConstraintCount).toBe(1);
  expect(missing.passedCheckCount).toBe(0);
  const empty = evaluateRefs(
    manifest,
    recordRefs(manifest, { schemaVersion: 1, checks: [] }, asOf),
    "staging",
    asOf,
    new Map(),
  );
  expect(empty.findings).toEqual([{ code: "NO_ELIGIBLE_CHECKS" }]);
  expect(validResult(empty)).toBe(true);
  const fake = structuredClone(empty);
  fake.status = "satisfied";
  expect(validResult(fake)).toBe(false);
});

test("unknown and stale precede inactive selection; exact project parity and capture are deliberate", () => {
  const inactivePlan = parseRefPlan({
    schemaVersion: 1,
    checks: [{ id: "inactive", ruleId: "C", kind: "file", path: "never-read" }],
  });
  const registry = recordRefs(manifest, inactivePlan, asOf);
  expect(
    selectRefs(manifest, registry, "staging", "2026-12-03T11:59:59Z").checks[0]
      ?.status,
  ).toBe("ELIGIBLE");
  expect(
    selectRefs(manifest, registry, "staging", asOf).checks[0]?.status,
  ).toBe("NOT_APPLICABLE");
  const first = registry.checks[0];
  if (!first) throw Error("fixture");
  first.rule.revision++;
  expect(
    selectRefs(manifest, registry, "staging", asOf).checks[0]?.status,
  ).toBe("STALE_RULE");
  first.rule.id = "unknown";
  expect(
    selectRefs(manifest, registry, "staging", asOf).checks[0]?.status,
  ).toBe("UNKNOWN_RULE");
  expect(() =>
    recordRefs(manifest, { ...inactivePlan, projectId: "bound" }, asOf),
  ).toThrow();
  const bound = parseManifest({
    ...manifest,
    schemaVersion: 3,
    projectId: "bound",
  });
  expect(() => recordRefs(bound, inactivePlan, asOf)).toThrow("parity");
  expect(
    recordRefs(bound, { ...inactivePlan, projectId: "bound" }, asOf).projectId,
  ).toBe("bound");
  expect(() =>
    recordRefs(
      manifest,
      {
        schemaVersion: 1,
        checks: [
          { id: "unknown", kind: "file", path: "never", ruleId: "unknown" },
        ],
      },
      asOf,
    ),
  ).toThrow("Unknown");
  const result = evaluateRefs(
    manifest,
    recordRefs(manifest, inactivePlan, asOf),
    "other",
    asOf,
    new Map(),
  );
  expect(result.ignoredCheckCount).toBe(1);
  expect(result.eligibleCheckCount).toBe(0);
});

test("strict reference metadata rejects duplicate tuples, invalid paths, names and contract fields", () => {
  for (const x of [
    { ...plan, extra: true },
    { ...plan, checks: [...plan.checks, plan.checks[0]] },
    { ...plan, checks: [plan.checks[0], { ...plan.checks[0], id: "other" }] },
    { ...plan, checks: [{ ...plan.checks[0], path: "../outside" }] },
    { ...plan, checks: [{ ...plan.checks[0], script: "test" }] },
    { ...plan, checks: [{ ...plan.checks[2], path: "scripts.json" }] },
    { ...plan, checks: [{ ...plan.checks[2], script: "bad\n" }] },
    {
      ...plan,
      checks: Array.from({ length: 257 }, (_, i) => ({
        ...plan.checks[0],
        id: `x${i}`,
        path: `x${i}`,
      })),
    },
  ])
    expect(() => parseRefPlan(x)).toThrow();
  const registry = recordRefs(manifest, plan, asOf);
  expect(() =>
    parseRefRegistry({ ...registry, capturedAt: "2026-02-30T00:00:00Z" }),
  ).toThrow();
  expect(() =>
    parseRefRegistry({
      ...registry,
      checks: [
        {
          ...registry.checks[0],
          rule: { id: "A", revision: 0, contentHash: "bad" },
        },
      ],
    }),
  ).toThrow();
  const badScript = { ...plan, checks: [{ ...plan.checks[2], kind: "file" }] };
  expect(validPlan(badScript)).toBe(false);
});

test("literal own script keys require nonempty definitions without executing or interpreting them", () => {
  const json = JSON.parse(
    '{"scripts":{"constructor":"evil", "toString":"evil", "__proto__":"evil", " spaced ":" x ","empty":" ","number":1}}',
  );
  for (const name of ["constructor", "toString", "__proto__", " spaced "])
    expect(packageScript(json, name)).toBe("PRESENT");
  expect(packageScript({ scripts: {} }, "toString")).toBe("SCRIPT_MISSING");
  expect(packageScript(json, "spaced")).toBe("SCRIPT_MISSING");
  for (const name of ["empty", "number"])
    expect(packageScript(json, name)).toBe("SCRIPT_INVALID");
  for (const x of [null, [], { scripts: null }, { scripts: [] }])
    expect(packageScript(x, "test")).toBe("PACKAGE_INVALID");
  expect(packageScript({}, "test")).toBe("SCRIPT_MISSING");
});

test("typed observations keep file presence independent of package parsing in either order", async () => {
  const root = await fixture();
  try {
    expect([...(await observeRefs(root, plan.checks))]).toEqual([
      ["file", "PRESENT"],
      ["directory", "PRESENT"],
      ["script", "PRESENT"],
    ]);
    expect(await Bun.file(join(root, "PWNED")).exists()).toBe(false);
    const file = { id: "file", kind: "file" as const, path: "package.json" },
      script = plan.checks[2];
    if (!script) throw Error("fixture");
    for (const [body, status] of [
      ["{", "PACKAGE_INVALID"],
      [" ".repeat(refsByteLimit + 1), "TOO_LARGE"],
    ] as const) {
      await writeFile(join(root, "package.json"), body);
      for (const targets of [
        [file, script],
        [script, file],
      ]) {
        const got = await observeRefs(root, targets);
        expect(got.get("file")).toBe("PRESENT");
        expect(got.get("script")).toBe(status);
      }
    }
    const json = '{"scripts":{"test":"x"}}';
    await writeFile(
      join(root, "package.json"),
      json + " ".repeat(refsByteLimit - Buffer.byteLength(json)),
    );
    expect((await observeRefs(root, [script])).get("script")).toBe("PRESENT");
    expect((await boundedRefMetadata(join(root, "package.json"))).length).toBe(
      refsByteLimit,
    );
    await writeFile(
      join(root, "package.json"),
      `{}${" ".repeat(refsByteLimit - 1)}`,
    );
    await expect(
      boundedRefMetadata(join(root, "package.json")),
    ).rejects.toThrow();
    expect(
      (
        await observeRefs(root, [
          { id: "x", kind: "directory", path: "policy.md" },
        ])
      ).get("x"),
    ).toBe("WRONG_TYPE");
    expect(
      (await observeRefs(root, [{ id: "x", kind: "file", path: "docs" }])).get(
        "x",
      ),
    ).toBe("WRONG_TYPE");
    expect(
      (
        await observeRefs(root, [{ id: "x", kind: "file", path: "missing" }])
      ).get("x"),
    ).toBe("MISSING");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Node reference commands capture intent exclusively, preserve inputs and reject unsupported policies", async () => {
  const root = await fixture();
  try {
    const files = [
      "constraints.json",
      "plan.json",
      "package.json",
      "policy.md",
    ];
    const before = await Promise.all(files.map((f) => readFile(join(root, f))));
    expect(
      (
        await run(root, [
          "refs-record",
          "--refs",
          "plan.json",
          "--output",
          "registry.json",
        ])
      ).code,
    ).toBe(0);
    expect(
      (
        await run(root, [
          "refs-record",
          "--refs",
          "plan.json",
          "--output",
          "registry.json",
        ])
      ).code,
    ).toBe(2);
    const checked = await run(root, [
      "refs-check",
      "--refs",
      "registry.json",
      "--format",
      "json",
    ]);
    expect(checked.code).toBe(0);
    const result = JSON.parse(checked.out);
    expect(validResult(result)).toBe(true);
    expect(result.uncoveredActiveConstraintCount).toBe(1);
    expect(await Bun.file(join(root, "PWNED")).exists()).toBe(false);
    await writeFile(
      join(root, "close.cjs"),
      'const p=require("node:fs/promises"),o=p.open;p.open=async function(path,...args){const h=await o.call(this,path,...args);if(String(path).endsWith("policy.md")){const close=h.close.bind(h);h.close=async()=>{await close();throw Error("PRIVATE CLOSE")}}return h};require("node:module").syncBuiltinESMExports();',
    );
    const failed = await run(
      root,
      ["refs-check", "--refs", "registry.json", "--format", "json"],
      join(root, "close.cjs"),
    );
    expect(failed.code).toBe(1);
    expect(failed.err).toBe("");
    expect(
      JSON.parse(failed.out).checks.find((c: { id: string }) => c.id === "file")
        .status,
    ).toBe("UNREADABLE");
    expect(failed.out).not.toContain("PRIVATE CLOSE");
    expect(JSON.parse(failed.out).passedCheckCount).toBe(2);
    for (const args of [
      ["refs-check"],
      ["refs-check", "--refs", "registry.json", "--handoff", "x"],
      ["refs-check", "--refs", "registry.json", "--output", "x"],
      ["refs-record", "--refs", "plan.json", "--scope", "staging"],
      ["verify", "--refs", "registry.json"],
      ["check", "--refs", "registry.json"],
      ["refs-check", "--refs", "registry.json", "--", "node"],
    ])
      expect((await run(root, args)).code).toBe(2);
    for (const [i, f] of files.entries()) {
      const bytes = before[i];
      if (!bytes) throw Error("fixture");
      expect(await readFile(join(root, f))).toEqual(bytes);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test.skipIf(process.platform === "win32")(
  "unsafe links and special files are not read; stale/unknown/inactive FIFO targets suppress IO",
  async () => {
    const root = await fixture();
    try {
      await symlink(join(root, "policy.md"), join(root, "link"));
      expect(
        (
          await observeRefs(root, [{ id: "link", kind: "file", path: "link" }])
        ).get("link"),
      ).toBe("UNSAFE");
      const fifo = Bun.spawn(["mkfifo", join(root, "fifo")], {
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(await fifo.exited).toBe(0);
      expect(
        (
          await observeRefs(root, [{ id: "fifo", kind: "file", path: "fifo" }])
        ).get("fifo"),
      ).toBe("UNSAFE");
      const registry = recordRefs(
        manifest,
        parseRefPlan({
          schemaVersion: 1,
          checks: [
            { id: "stale", ruleId: "A", kind: "file", path: "fifo" },
            { id: "inactive", ruleId: "C", kind: "file", path: "fifo" },
            { id: "unknown", ruleId: "B", kind: "file", path: "fifo" },
          ],
        }),
        asOf,
      );
      const stale = registry.checks.find((c) => c.id === "stale"),
        unknown = registry.checks.find((c) => c.id === "unknown");
      if (!stale || !unknown) throw Error("fixture");
      stale.rule.revision++;
      unknown.rule.id = "gone";
      await writeFile(join(root, "registry.json"), JSON.stringify(registry));
      await writeFile(
        join(root, "no-io.cjs"),
        'const p=require("node:fs/promises");for(const k of ["open","lstat","realpath","stat"]){const f=p[k];p[k]=async function(path,...a){if(String(path).endsWith("fifo"))throw Error("TARGET IO FORBIDDEN");return f.call(this,path,...a)}}require("node:module").syncBuiltinESMExports();',
      );
      const result = await run(
        root,
        [
          "refs-check",
          "--refs",
          "registry.json",
          "--as-of",
          asOf,
          "--format",
          "json",
        ],
        join(root, "no-io.cjs"),
      );
      expect(result.code).toBe(1);
      expect(result.err).toBe("");
      expect(
        JSON.parse(result.out).checks.map((c: { status: string }) => c.status),
      ).toEqual(["NOT_APPLICABLE", "STALE_RULE", "UNKNOWN_RULE"]);
      expect(result.out).not.toContain("UNREADABLE");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test("Node target cache shares package reads while plain file presence reads zero content", async () => {
  const root = await fixture();
  try {
    const selected = parseRefPlan({
      schemaVersion: 1,
      checks: [
        ...plan.checks,
        { id: "package-file", ruleId: "A", kind: "file", path: "package.json" },
        {
          id: "other-script",
          ruleId: "A",
          kind: "package-script",
          path: "package.json",
          script: "other",
        },
      ],
    });
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ scripts: { test: "evil", other: "evil" } }),
    );
    await writeFile(
      join(root, "registry.json"),
      JSON.stringify(recordRefs(manifest, selected, asOf)),
    );
    await writeFile(
      join(root, "cache.cjs"),
      'const fs=require("node:fs"),p=require("node:fs/promises"),o=p.open;let opens=0;p.open=async function(path,...a){const h=await o.call(this,path,...a);if(String(path).endsWith("policy.md"))h.read=async()=>{throw Error("FILE CONTENT READ")};if(String(path).endsWith("package.json"))opens++;return h};process.once("beforeExit",()=>fs.writeFileSync("counts.json",JSON.stringify({opens})));require("node:module").syncBuiltinESMExports();',
    );
    const result = await run(
      root,
      ["refs-check", "--refs", "registry.json", "--format", "json"],
      join(root, "cache.cjs"),
    );
    expect(result.code).toBe(0);
    expect(JSON.parse(result.out).passedCheckCount).toBe(5);
    expect(
      JSON.parse(await readFile(join(root, "counts.json"), "utf8")).opens,
    ).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Node bounded readers enforce growth after an initially small file size", async () => {
  const root = await fixture();
  const probes = await mkdtemp(join(tmpdir(), "handoff refs preload "));
  try {
    const registry = recordRefs(manifest, plan, asOf);
    await writeFile(join(root, "registry.json"), JSON.stringify(registry));
    await writeFile(
      join(root, "package.json"),
      `{}${" ".repeat(refsByteLimit - 1)}`,
    );
    await writeFile(
      join(probes, "growth.cjs"),
      'const p=require("node:fs/promises"),o=p.open;p.open=async function(path,...a){const h=await o.call(this,path,...a);if(String(path).endsWith("package.json")||String(path).endsWith("registry.json")){const s=h.stat.bind(h);h.stat=async()=>{const info=await s();info.size=0;return info}}return h};require("node:module").syncBuiltinESMExports();',
    );
    const target = await run(
      root,
      ["refs-check", "--refs", "registry.json", "--format", "json"],
      join(probes, "growth.cjs"),
    );
    expect(target.code).toBe(1);
    if (!target.out) throw Error(target.err);
    expect(
      JSON.parse(target.out).checks.find(
        (c: { id: string }) => c.id === "script",
      ).status,
    ).toBe("TOO_LARGE");
    await writeFile(
      join(root, "registry.json"),
      JSON.stringify(registry) + " ".repeat(refsByteLimit),
    );
    const metadata = await run(
      root,
      ["refs-check", "--refs", "registry.json", "--format", "json"],
      join(probes, "growth.cjs"),
    );
    expect(metadata.code).toBe(2);
    expect(metadata.out).toBe("");
    expect(metadata.err).toContain("1 MiB");
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(probes, { recursive: true, force: true });
  }
});

test("capture refuses a formatted registry exceeding its own readable metadata bound before writing", async () => {
  const root = await fixture();
  try {
    const path = Array.from({ length: 4 }, () => "😀".repeat(250)).join("/");
    const large = {
      schemaVersion: 1,
      checks: Array.from({ length: 256 }, (_, i) => ({
        id: `x${i}`,
        ruleId: "A",
        kind: "file",
        path: `${path}/${i}`,
      })),
    };
    const bytes = JSON.stringify(large);
    expect(Buffer.byteLength(bytes)).toBeLessThan(refsByteLimit);
    await writeFile(join(root, "large-plan.json"), bytes);
    const result = await run(root, [
      "refs-record",
      "--refs",
      "large-plan.json",
      "--output",
      "too-large.json",
    ]);
    expect(result.code).toBe(2);
    expect(result.out).toBe("");
    expect(result.err).toContain("exceeds 1 MiB");
    expect(await Bun.file(join(root, "too-large.json")).exists()).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
