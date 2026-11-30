import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { fullFormats } from "ajv-formats/dist/formats.js";
import v1 from "../schemas/check.v1.schema.json" with { type: "json" };
import v2 from "../schemas/check.v2.schema.json" with { type: "json" };
import relationsSchema from "../schemas/relations-result.v1.schema.json" with {
  type: "json",
};
import reviewSchema from "../schemas/review-result.v1.schema.json" with {
  type: "json",
};
import sourcesSchema from "../schemas/source-result.v1.schema.json" with {
  type: "json",
};
import {
  checkDependencies,
  combinedCheck,
  evaluatePrepared,
  prepareCheck,
} from "../src/check-cli.js";
import { reference } from "../src/content.js";
import { recordRelations } from "../src/relations.js";
import { parseManifest } from "../src/validation.js";
import { snapshot } from "../src/verifier.js";
import baseline from "./fixtures/check-v1-0.13.json" with { type: "json" };

const time = "2026-11-30T08:00:00.000Z";
const cli = resolve("dist/cli.js");
const options = { profile: "stage", format: "json", "as-of": time };
// v1 already embeds the canonical review/source resources. Register each ID once.
const ajv = new Ajv2020();
ajv.addFormat("date-time", fullFormats["date-time"]);
ajv.addSchema(v1);
for (const schema of [reviewSchema, sourcesSchema, relationsSchema, v2])
  if (!ajv.getSchema(schema.$id)) ajv.addSchema(schema);
const valid = ajv.getSchema(v2.$id);
if (!valid) throw Error("v2 schema not registered");

async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), "handoff relations gate "));
  for (const [name, bytes] of Object.entries(baseline.inputs))
    await writeFile(join(cwd, name), bytes);
  const manifest = parseManifest(
    JSON.parse(baseline.inputs["constraints.json"]),
  );
  const registry = recordRelations(
    manifest,
    {
      schemaVersion: 1,
      projectId: "compat",
      relations: [{ id: "R-1", kind: "requires", from: "A", to: "B" }],
    },
    time,
  );
  await writeFile(join(cwd, "relations.json"), JSON.stringify(registry));
  return { cwd, manifest, registry };
}
async function invoke(cwd: string, command: string, args: string[]) {
  const p = Bun.spawn(["node", cli, command, ...args], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ]);
  return { out, err, code };
}

test("check without relations matches actual published 0.13 outputs in all twelve selections/formats", async () => {
  const f = await fixture();
  try {
    await writeFile(
      join(f.cwd, "rules.relations.json"),
      "malformed conventional file is never discovered",
    );
    for (const c of baseline.cases)
      expect(await invoke(f.cwd, "check", c.args.slice(1))).toEqual({
        out: c.out,
        err: c.err,
        code: c.code,
      });
    expect(
      createHash("sha256")
        .update(await readFile(resolve("schemas/check.v1.schema.json")))
        .digest("hex"),
    ).toBe(baseline.v1SchemaSha256);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

for (const signal of [undefined, "SIGINT", "SIGTERM"] as const)
  test.skipIf(signal !== undefined && process.platform === "win32")(
    `pending relationship metadata is covered by ${signal ?? "preflight watchdog"}`,
    async () => {
      const f = await fixture();
      try {
        const script = join(f.cwd, "pending.ts");
        await writeFile(
          script,
          `import {runVerified} from ${JSON.stringify(resolve("src/run.ts"))}; import {checkDependencies} from ${JSON.stringify(resolve("src/check-cli.ts"))}; import {writeFileSync} from "node:fs"; process.exitCode=await runVerified(${JSON.stringify(f.cwd)},{profile:"stage",relations:"relations.json"},["node","-e","require('node:fs').writeFileSync('MUST-NOT-START','bad')"],{...checkDependencies,read:async(path)=>{if(path===${JSON.stringify(join(f.cwd, "relations.json"))}){writeFileSync(${JSON.stringify(join(f.cwd, "ready"))},"yes");await new Promise(r=>setTimeout(r,6000));}return checkDependencies.read(path)}});`,
        );
        const p = Bun.spawn([process.execPath, script], {
          cwd: f.cwd,
          stdout: "pipe",
          stderr: "pipe",
        });
        const collected = Promise.all([
          new Response(p.stdout).text(),
          new Response(p.stderr).text(),
          p.exited,
        ]);
        if (signal) {
          for (
            let i = 0;
            i < 200 && !(await Bun.file(join(f.cwd, "ready")).exists());
            i++
          )
            await new Promise((r) => setTimeout(r, 10));
          expect(await Bun.file(join(f.cwd, "ready")).exists()).toBe(true);
          p.kill(signal);
        }
        const [out, err, code] = await collected;
        expect(out).toBe("");
        expect(code).toBe(
          signal === "SIGINT" ? 130 : signal === "SIGTERM" ? 143 : 2,
        );
        expect(err).toContain(
          signal
            ? "RUN CANCELLED before command launch"
            : "preflight exceeded 5 seconds",
        );
        expect(await Bun.file(join(f.cwd, "MUST-NOT-START")).exists()).toBe(
          false,
        );
      } finally {
        await rm(f.cwd, { recursive: true, force: true });
      }
    },
    10000,
  );

test("v1/v2 and standalone result schemas coexist; opt-in sections have strict status coupling", async () => {
  const f = await fixture();
  try {
    for (const schema of [v1, reviewSchema, sourcesSchema, relationsSchema])
      expect(ajv.getSchema(schema.$id)).toBeDefined();
    const r = (
      await combinedCheck(f.cwd, {
        ...options,
        relations: "relations.json",
        registry: "review.json",
        sources: "sources.json",
      })
    ).report;
    expect(r.schemaVersion).toBe(2);
    expect(r.status).toBe("passed");
    expect(r.summary).toEqual({
      requestedChecks: 4,
      passedChecks: 4,
      attentionChecks: 0,
      invalidChecks: 0,
      notRequestedChecks: 0,
    });
    expect(valid(r)).toBe(true);
    for (const section of Object.values(r.checks))
      if ("result" in section) expect(section.result.asOf).toBe(time);
    if (r.schemaVersion !== 2) throw Error("expected v2");
    expect(r.checks.relations.status).toBe("passed");
    for (const replacement of [
      { status: "not-requested" },
      { status: "passed", result: {} },
      { status: "invalid", error: "bad", result: {} },
      { status: "invalid" },
    ])
      expect(
        valid({ ...r, checks: { ...r.checks, relations: replacement } }),
      ).toBe(false);
    const mismatch = structuredClone(r);
    if ("result" in mismatch.checks.relations)
      mismatch.checks.relations.result.status = "attention";
    expect(valid(mismatch)).toBe(false);
    expect(valid({ ...r, extra: true })).toBe(false);
    expect(valid({ ...r, schemaVersion: 1 })).toBe(false);
    expect(valid({ ...r, summary: { ...r.summary, requestedChecks: 1 } })).toBe(
      false,
    );
    const only = (
      await combinedCheck(f.cwd, { ...options, relations: "relations.json" })
    ).report;
    expect(only.summary.requestedChecks).toBe(2);
    expect(only.summary.notRequestedChecks).toBe(2);
    expect(valid(only)).toBe(true);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("selected relationship failures preserve independent results; common failures produce no report", async () => {
  const f = await fixture();
  try {
    for (const scenario of ["missing", "malformed", "foreign"]) {
      const path = scenario === "missing" ? "missing.json" : "bad.json";
      if (scenario !== "missing")
        await writeFile(
          join(f.cwd, path),
          scenario === "malformed"
            ? "{"
            : JSON.stringify({ ...f.registry, projectId: "foreign" }),
        );
      const result = await invoke(f.cwd, "check", [
        "--profile",
        "stage",
        "--relations",
        path,
        "--format",
        "json",
        "--as-of",
        time,
      ]);
      expect(result.code).toBe(2);
      expect(result.err).toBe("");
      const r = JSON.parse(result.out);
      expect(r.schemaVersion).toBe(2);
      expect(r.checks.verification.status).toBe("passed");
      expect(r.checks.relations.status).toBe("invalid");
      expect(valid(r)).toBe(true);
    }
    await writeFile(join(f.cwd, "policy.txt"), "changed");
    const invalid = (
      await combinedCheck(f.cwd, {
        ...options,
        relations: "missing.json",
        sources: "sources.json",
      })
    ).report;
    expect(invalid.status).toBe("invalid");
    expect(invalid.checks.sources.status).toBe("attention");
    await writeFile(join(f.cwd, "constraints.json"), "{}");
    const common = await invoke(f.cwd, "check", [
      "--profile",
      "stage",
      "--relations",
      "relations.json",
      "--format",
      "json",
    ]);
    expect(common.code).toBe(2);
    expect(common.out).toBe("");
    expect(common.err).not.toBe("");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("relationship role shares cached bytes and failed reads but parses independently; blank paths fail before I/O", async () => {
  const f = await fixture();
  try {
    const reads = new Map<string, number>();
    const dependencies = {
      ...checkDependencies,
      read: async (path: string) => {
        reads.set(path, (reads.get(path) ?? 0) + 1);
        return checkDependencies.read(path);
      },
    };
    const r = (
      await combinedCheck(
        f.cwd,
        {
          ...options,
          relations: "relations.json",
          registry: "./relations.json",
        },
        dependencies,
      )
    ).report;
    expect(r.schemaVersion).toBe(2);
    if (r.schemaVersion !== 2) throw Error("v2");
    expect(r.checks.review.status).toBe("invalid");
    expect(r.checks.relations.status).toBe("passed");
    expect(reads.get(join(f.cwd, "relations.json"))).toBe(1);
    reads.clear();
    const missing = (
      await combinedCheck(
        f.cwd,
        { ...options, relations: "missing.json", sources: "./missing.json" },
        dependencies,
      )
    ).report;
    expect(missing.checks.sources.status).toBe("invalid");
    expect(reads.get(join(f.cwd, "missing.json"))).toBe(1);
    reads.clear();
    await expect(
      prepareCheck(f.cwd, { ...options, relations: " " }, dependencies),
    ).rejects.toThrow("non-empty path");
    expect(reads.size).toBe(0);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("relationship-only run preserves literal child argv/exit/streams and blocks attention or invalid without child", async () => {
  const f = await fixture();
  try {
    const before = await readFile(join(f.cwd, "relations.json"));
    const run = (args: string[], child: string[]) =>
      invoke(f.cwd, "run", [
        "--profile",
        "stage",
        ...args,
        "--",
        "node",
        "-e",
        ...child,
      ]);
    const pass = await run(
      ["--relations", "relations.json"],
      [
        'process.stdout.write(JSON.stringify(process.argv.slice(1)));process.stderr.write("CHILDERR");process.exit(42)',
        "--",
        "--relations",
        "$literal",
        "two words",
      ],
    );
    expect(pass.code).toBe(42);
    expect(JSON.parse(pass.out)).toEqual([
      "--relations",
      "$literal",
      "two words",
    ]);
    expect(pass.err).toContain("CHILDERR");
    expect(pass.err).toContain("relations: PASSED");
    expect(await readFile(join(f.cwd, "relations.json"))).toEqual(before);
    for (const scenario of [
      "empty",
      "conflict",
      "unknown",
      "stale",
      "invalid",
    ]) {
      const registry = structuredClone(f.registry);
      const edge = registry.relations[0];
      if (!edge) throw Error("edge");
      if (scenario === "empty") registry.relations = [];
      if (scenario === "conflict") edge.kind = "conflicts";
      if (scenario === "unknown") edge.to.id = "unknown";
      if (scenario === "stale") edge.to.revision = 2;
      await writeFile(
        join(f.cwd, "relations.json"),
        scenario === "invalid" ? "{}" : JSON.stringify(registry),
      );
      const r = await run(
        ["--relations", "relations.json"],
        ['require("node:fs").writeFileSync("MUST-NOT-START","bad")'],
      );
      expect(r.code).toBe(scenario === "invalid" ? 2 : 1);
      expect(r.out).toBe("");
      expect(r.err).toContain("command not started");
      expect(await Bun.file(join(f.cwd, "MUST-NOT-START")).exists()).toBe(
        false,
      );
    }
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});

test("relationship-only launch clears the preflight watchdog before a long child", async () => {
  const f = await fixture();
  try {
    const r = await invoke(f.cwd, "run", [
      "--profile",
      "stage",
      "--relations",
      "relations.json",
      "--",
      "node",
      "-e",
      "setTimeout(()=>process.stdout.write('CHILD'),5200)",
    ]);
    expect(r.code).toBe(0);
    expect(r.out).toBe("CHILD");
    expect(r.err).not.toContain("exceeded");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
}, 10000);

test("final clock can make verification pass while requires alone blocks after source I/O", async () => {
  const f = await fixture();
  const late = "2026-11-30T08:00:01.000Z";
  try {
    const manifest = parseManifest({
      ...f.manifest,
      constraints: [
        ...f.manifest.constraints.map((r) =>
          r.id === "B" ? { ...r, expiresAt: late } : r,
        ),
        {
          id: "C",
          revision: 1,
          scope: "global",
          description: "Other active rule",
          source: "policy.txt",
        },
      ],
    });
    // Save A and C: B is active at selection but expired at final evaluation.
    const handoff = snapshot(manifest, "Resume", "staging", late);
    await writeFile(join(f.cwd, "constraints.json"), JSON.stringify(manifest));
    await writeFile(join(f.cwd, "handoff.json"), JSON.stringify(handoff));
    await writeFile(
      join(f.cwd, "relations.json"),
      JSON.stringify(
        recordRelations(
          manifest,
          {
            schemaVersion: 1,
            projectId: "compat",
            relations: [{ id: "R-1", kind: "requires", from: "A", to: "B" }],
          },
          time,
        ),
      ),
    );
    const prepared = await prepareCheck(f.cwd, {
      ...options,
      relations: "relations.json",
    });
    expect(evaluatePrepared(prepared, time).checks.verification.status).toBe(
      "attention",
    );
    const final = evaluatePrepared(prepared, late);
    expect(final.schemaVersion).toBe(2);
    expect(final.checks.verification.status).toBe("passed");
    if (final.schemaVersion !== 2 || !("result" in final.checks.relations))
      throw Error("relations result");
    expect(final.checks.relations.result.findings).toEqual([
      { code: "REQUIRES_INACTIVE", id: "R-1" },
    ]);
    const script = join(f.cwd, "clock.ts");
    await writeFile(
      script,
      `import {runVerified} from ${JSON.stringify(resolve("src/run.ts"))}; import {checkDependencies} from ${JSON.stringify(resolve("src/check-cli.ts"))}; let n=0; process.exitCode=await runVerified(${JSON.stringify(f.cwd)},{profile:"stage",relations:"relations.json",sources:"sources.json"},["node","-e","process.stdout.write('CHILD')"],{...checkDependencies,clock:()=>n++===0?${JSON.stringify(time)}:${JSON.stringify(late)},sources:async(root,targets)=>{await new Promise(r=>setTimeout(r,20));return checkDependencies.sources(root,targets)}});`,
    );
    // Source bindings must match the new B reference. Capture A and C; final B is inactive.
    const sources = JSON.parse(baseline.inputs["sources.json"]);
    sources.sources = sources.sources.filter(
      (r: { id: string }) => r.id === "A",
    );
    const other = manifest.constraints.find((r) => r.id === "C");
    if (!other) throw Error("other active rule");
    sources.sources.push({
      ...reference(other),
      path: "policy.txt",
      fileHash: sources.sources[0].fileHash,
    });
    await writeFile(join(f.cwd, "sources.json"), JSON.stringify(sources));
    const p = Bun.spawn([process.execPath, script], {
      cwd: f.cwd,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [out, err, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    expect(code).toBe(1);
    expect(out).toBe("");
    expect(err).toContain("verification: PASSED");
    expect(err).toContain("sources: PASSED");
    expect(err).toContain("REQUIRES_INACTIVE");
    expect(err).toContain(late);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});
