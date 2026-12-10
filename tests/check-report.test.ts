import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { fullFormats } from "ajv-formats/dist/formats.js";
import metadata from "../package.json" with { type: "json" };
import v1 from "../schemas/check.v1.schema.json" with { type: "json" };
import v2 from "../schemas/check.v2.schema.json" with { type: "json" };
import envelopeSchema from "../schemas/combined-report.v1.schema.json" with {
  type: "json",
};
import relationSchema from "../schemas/relations-result.v1.schema.json" with {
  type: "json",
};
import {
  checkDependencies,
  combinedCheck,
  prepareCheck,
} from "../src/check-cli.js";
import { combinedReport, combinedReportMarkdown } from "../src/check-report.js";
import { digest } from "../src/config.js";
import { markdownText } from "../src/render.js";
import published from "./fixtures/check-plain-0.14.json" with { type: "json" };

const time = "2026-11-30T08:00:00.000Z";
const cli = resolve("dist/cli.js");
const options = { profile: "stage", "as-of": time, format: "json" };
const ajv = new Ajv2020();
ajv.addFormat("date-time", fullFormats["date-time"]);
for (const schema of [v1, relationSchema, v2, envelopeSchema])
  ajv.addSchema(schema);
const valid = ajv.getSchema(envelopeSchema.$id);
if (!valid) throw Error("missing report validator");
async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), "handoff report "));
  for (const [name, bytes] of Object.entries(published.inputs))
    await writeFile(join(cwd, name), bytes);
  return cwd;
}
async function invoke(cwd: string, args: string[]) {
  const p = Bun.spawn(["node", cli, ...args], {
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
async function report(
  cwd: string,
  extra: object = {},
  deps = checkDependencies,
) {
  const result = await combinedCheck(
    cwd,
    { ...options, ...extra, report: true },
    deps,
  );
  if (!result.inputs) throw Error("missing collected inputs");
  return combinedReport(result.report, result.inputs);
}

// Serial Node fixture comparisons need an aggregate budget, not a CLI latency limit.
test("plain v1/v2 outputs match 24 actual published 0.14 fixtures and old schemas remain unchanged", async () => {
  const cwd = await fixture();
  try {
    for (const c of published.cases)
      expect(await invoke(cwd, c.args)).toEqual({
        out: c.out,
        err: c.err,
        code: c.code,
      });
    // Package version and temporary absolute root naturally differ by release.
    // Node can retain a Windows 8.3 cwd alias while Bun's realpath expands it.
    const node = Bun.spawnSync(["node", "-p", "process.cwd()"], { cwd });
    expect(node.exitCode).toBe(0);
    const root = node.stdout.toString().trim();
    for (const c of published.verifyCases) {
      let expected = c.out
        .replaceAll("0.14.0", metadata.version)
        .replaceAll(markdownText("0.14.0"), markdownText(metadata.version));
      for (const filename of [
        "constraints.json",
        "handoff.json",
        ".handoff-check.json",
      ]) {
        const previous = `${published.verifyRoot}/${filename}`;
        const current = join(root, filename);
        expected = expected
          .replaceAll(JSON.stringify(previous), JSON.stringify(current))
          .replaceAll(markdownText(previous), markdownText(current));
      }
      expect(await invoke(cwd, c.args)).toEqual({
        out: expected,
        err: c.err,
        code: c.code,
      });
    }
    for (const [name, expected] of Object.entries(published.schemas))
      expect(
        createHash("sha256")
          .update(await readFile(resolve("schemas", name)))
          .digest("hex"),
      ).toBe(expected);
    expect((await combinedCheck(cwd, options)).inputs).toBeUndefined();
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}, 30_000);

test("report v1/v2 preserves nested results, exact raw identities and strict schema role coupling", async () => {
  const cwd = await fixture();
  try {
    for (const extra of [
      {},
      { relations: "relations.json" },
      {
        registry: "review.json",
        sources: "sources.json",
        relations: "relations.json",
      },
    ]) {
      const ordinary = await combinedCheck(cwd, { ...options, ...extra });
      const r = await report(cwd, extra);
      expect(r.result).toEqual(ordinary.report);
      expect(valid(r)).toBe(true);
      expect(r.inputs.manifest).toEqual({
        path: join(cwd, "constraints.json"),
        status: "read",
        sha256: digest(Buffer.from(published.inputs["constraints.json"])),
      });
      expect(r.inputs.config.status).toBe("read");
      for (const identity of Object.values(r.inputs))
        if (identity.status === "read")
          expect(identity.sha256).toBe(digest(await readFile(identity.path)));
      expect("relations" in r.inputs).toBe(r.result.schemaVersion === 2);
    }
    const r = await report(cwd, { relations: "relations.json" });
    const mutate = (change: (copy: typeof r) => void) => {
      const copy = structuredClone(r);
      change(copy);
      expect(valid(copy)).toBe(false);
    };
    mutate((c) => {
      delete c.inputs.relations;
    });
    mutate((c) => {
      c.inputs.review = { path: "x", status: "unreadable" };
    });
    mutate((c) => {
      c.inputs.handoff = { path: "x", status: "unreadable" };
    });
    mutate((c) => {
      Object.assign(c.inputs.manifest, { status: "absent" });
    });
    mutate((c) => {
      c.inputs.relations = { path: "x", status: "unreadable" };
    });
    mutate((c) => {
      Object.assign(c.inputs.config, { extra: true });
    });
    mutate((c) => {
      Object.assign(c, { git: {} });
    });
    mutate((c) => {
      Object.assign(c.inputs, { extra: {} });
    });
    const plain = await report(cwd);
    expect(
      valid({
        ...plain,
        inputs: { ...plain.inputs, relations: r.inputs.relations },
      }),
    ).toBe(false);
    expect(
      valid({
        ...plain,
        inputs: {
          ...plain.inputs,
          handoff: {
            path: "x",
            status: "unreadable",
            sha256: digest(Buffer.alloc(0)),
          },
        },
      }),
    ).toBe(false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("readable malformed/empty/BOM metadata keeps exact digest while missing roles have none", async () => {
  const cwd = await fixture();
  try {
    for (const bytes of [
      Buffer.alloc(0),
      Buffer.from("{"),
      Buffer.from("\ufeff{}"),
      Buffer.from("{}\n"),
    ]) {
      await writeFile(join(cwd, "bad.json"), bytes);
      const r = await report(cwd, {
        registry: "bad.json",
        sources: "bad.json",
        relations: "bad.json",
      });
      expect(r.result.status).toBe("invalid");
      expect(r.result.checks.verification.status).toBe("passed");
      expect(r.inputs.review).toEqual({
        path: join(cwd, "bad.json"),
        status: "read",
        sha256: digest(bytes),
      });
      expect(r.inputs.sources).toEqual(r.inputs.review);
      expect(r.inputs.relations).toEqual(r.inputs.review);
      expect(valid(r)).toBe(true);
    }
    const missing = await report(cwd, {
      handoff: "missing.json",
      profile: undefined,
      scope: "staging",
      registry: "missing.json",
      relations: "missing.json",
    });
    expect(missing.inputs.handoff).toEqual({
      path: join(cwd, "missing.json"),
      status: "unreadable",
    });
    expect(missing.inputs.review).toEqual(missing.inputs.handoff);
    expect(valid(missing)).toBe(true);
    const p = await invoke(cwd, [
      "check",
      "--profile",
      "stage",
      "--relations",
      "missing.json",
      "--report",
      "--format",
      "json",
    ]);
    expect(p.code).toBe(2);
    expect(p.err).toBe("");
    expect(JSON.parse(p.out).kind).toBe("combined-check-report");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("config identity distinguishes present implicit, absent implicit and explicit missing", async () => {
  const cwd = await fixture();
  try {
    expect((await report(cwd)).inputs.config.status).toBe("read");
    await unlink(join(cwd, ".handoff-check.json"));
    const r = await report(cwd, { profile: undefined, scope: "staging" });
    expect(r.inputs.config).toEqual({
      path: join(cwd, ".handoff-check.json"),
      status: "absent",
    });
    expect(valid(r)).toBe(true);
    const p = await invoke(cwd, [
      "check",
      "--scope",
      "staging",
      "--config",
      ".handoff-check.json",
      "--report",
      "--format",
      "json",
    ]);
    expect(p.code).toBe(2);
    expect(p.out).toBe("");
    expect(p.err).toContain("Cannot read config");
    const copy = structuredClone(r);
    Object.assign(copy.inputs.config, { sha256: digest(Buffer.alloc(0)) });
    expect(valid(copy)).toBe(false);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("same pathname roles share successful and failed reads; hash and parsed result use the original cached bytes", async () => {
  const cwd = await fixture();
  try {
    const reads = new Map<string, number>();
    const deps = {
      ...checkDependencies,
      read: async (path: string) => {
        reads.set(path, (reads.get(path) ?? 0) + 1);
        const bytes = await checkDependencies.read(path);
        if (path === join(cwd, "constraints.json")) await writeFile(path, "{}");
        return bytes;
      },
    };
    const r = await report(
      cwd,
      { registry: "relations.json", relations: "./relations.json" },
      deps,
    );
    expect(r.result.checks.verification.status).toBe("passed");
    expect(r.result.checks.review.status).toBe("invalid");
    expect(r.inputs.manifest.sha256).toBe(
      digest(Buffer.from(published.inputs["constraints.json"])),
    );
    expect(r.inputs.manifest.sha256).not.toBe(
      digest(await readFile(join(cwd, "constraints.json"))),
    );
    expect(r.inputs.review).toEqual(r.inputs.relations);
    expect(reads.get(join(cwd, "relations.json"))).toBe(1);
    await writeFile(
      join(cwd, "constraints.json"),
      published.inputs["constraints.json"],
    );
    reads.clear();
    const failed = await report(
      cwd,
      {
        registry: "missing.json",
        sources: "./missing.json",
        relations: "missing.json",
      },
      deps,
    );
    expect(failed.inputs.review).toEqual(failed.inputs.sources);
    expect(reads.get(join(cwd, "missing.json"))).toBe(1);
    expect(reads.get(join(cwd, "constraints.json"))).toBe(1);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("raw whitespace changes identity without changing result; report collection never adds source or optional reads", async () => {
  const cwd = await fixture();
  try {
    const first = await report(cwd);
    await writeFile(
      join(cwd, "constraints.json"),
      ` \n${published.inputs["constraints.json"]}\n`,
    );
    const reads: string[] = [];
    const r = await report(
      cwd,
      {},
      {
        ...checkDependencies,
        read: async (path) => {
          reads.push(path);
          return checkDependencies.read(path);
        },
        sources: async () => {
          throw Error("unexpected source IO");
        },
      },
    );
    expect(r.result).toEqual(first.result);
    expect(r.inputs.manifest.sha256).not.toBe(first.inputs.manifest.sha256);
    expect(reads.map((p) => p.slice(cwd.length + 1)).sort()).toEqual([
      ".handoff-check.json",
      "constraints.json",
      "handoff.json",
    ]);
    expect(Object.keys(r.inputs)).toEqual(["config", "manifest", "handoff"]);
    expect(ajv.getSchema(v1.$id)).toBeDefined();
    expect(ajv.getSchema(v2.$id)).toBeDefined();
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("report format rejects before I/O, common failures have no envelope, run keeps its report boundary", async () => {
  const cwd = await fixture();
  try {
    let reads = 0;
    await expect(
      prepareCheck(
        cwd,
        { ...options, report: true, format: "text" },
        {
          ...checkDependencies,
          read: async () => {
            reads++;
            throw Error("IO");
          },
        },
      ),
    ).rejects.toThrow("--report requires");
    expect(reads).toBe(0);
    for (const args of [
      ["check", "--report"],
      ["check", "--report", "--format", "text"],
      ["check", "--report", "--format", "json", "--as-of", "bad"],
      ["check", "--report", "--format", "json", "--git-context"],
      [
        "run",
        "--profile",
        "stage",
        "--report",
        "--",
        "node",
        "-e",
        "process.stdout.write('CHILD')",
      ],
    ]) {
      const p = await invoke(cwd, args);
      expect(p.code).toBe(2);
      expect(p.out).toBe("");
    }
    const child = await invoke(cwd, [
      "run",
      "--profile",
      "stage",
      "--",
      "node",
      "-e",
      "process.stdout.write(JSON.stringify(process.argv.slice(1)))",
      "--",
      "--report",
    ]);
    expect(child.code).toBe(0);
    expect(JSON.parse(child.out)).toEqual(["--report"]);
    await writeFile(join(cwd, "constraints.json"), "{}");
    const common = await invoke(cwd, [
      "check",
      "--profile",
      "stage",
      "--report",
      "--format",
      "json",
    ]);
    expect(common.code).toBe(2);
    expect(common.out).toBe("");
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("Markdown appends escaped reproducibility metadata and reports preserve all input bytes", async () => {
  const cwd = await fixture();
  try {
    const hostile = "[click](evil).json";
    await writeFile(join(cwd, hostile), "{}");
    const before = await Promise.all(
      Object.keys(published.inputs).map((n) => readFile(join(cwd, n))),
    );
    const r = await report(cwd, { registry: hostile });
    const md = combinedReportMarkdown(r);
    expect(md).toContain(markdownText(join(cwd, hostile)));
    expect(md).not.toContain("[click](https:evil)");
    expect(md).not.toContain("\u001b");
    const p = await invoke(cwd, [
      "check",
      "--profile",
      "stage",
      "--report",
      "--format",
      "markdown",
      "--as-of",
      time,
    ]);
    expect(p.code).toBe(0);
    expect(p.out).toContain("## Reproducibility metadata");
    expect(
      await Promise.all(
        Object.keys(published.inputs).map((n) => readFile(join(cwd, n))),
      ),
    ).toEqual(before);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("config pathname roles share its existing digest and reports observe selected sources once", async () => {
  const cwd = await fixture();
  try {
    const counts = new Map<string, number>();
    let observations = 0;
    const deps = {
      ...checkDependencies,
      read: async (path: string) => {
        counts.set(path, (counts.get(path) ?? 0) + 1);
        return checkDependencies.read(path);
      },
      sources: async (
        root: string,
        targets: Parameters<typeof checkDependencies.sources>[1],
      ) => {
        observations++;
        return checkDependencies.sources(root, targets);
      },
    };
    const r = await report(
      cwd,
      { registry: "./.handoff-check.json", sources: "sources.json" },
      deps,
    );
    if (r.inputs.config.status !== "read") throw Error("expected config read");
    expect(r.inputs.review).toEqual(r.inputs.config);
    expect(counts.get(join(cwd, ".handoff-check.json"))).toBe(1);
    expect(observations).toBe(1);
    expect(r.result.checks.review.status).toBe("invalid");
    expect(r.result.checks.sources.status).toBe("passed");
    const denied = await report(
      cwd,
      { relations: "denied.json" },
      {
        ...checkDependencies,
        read: async (path) => {
          if (path === join(cwd, "denied.json"))
            throw Object.assign(Error("private OS error"), { code: "EACCES" });
          return checkDependencies.read(path);
        },
      },
    );
    expect(denied.inputs.relations).toEqual({
      path: join(cwd, "denied.json"),
      status: "unreadable",
    });
    expect(JSON.stringify(denied)).not.toContain("private OS error");
    expect(valid(denied)).toBe(true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("report paths preserve profile/config roots and explicit overrides; attention retains its exit", async () => {
  const cwd = await fixture();
  try {
    const nested = join(cwd, "nested");
    await mkdir(nested);
    for (const [name, bytes] of Object.entries(published.inputs))
      await writeFile(join(nested, name), bytes);
    const r = await report(cwd, {
      config: "nested/.handoff-check.json",
      relations: "relations.json",
    });
    expect(r.inputs.config.path).toBe(join(nested, ".handoff-check.json"));
    expect(r.inputs.manifest.path).toBe(join(nested, "constraints.json"));
    expect(r.inputs.handoff.path).toBe(join(nested, "handoff.json"));
    expect(r.inputs.relations?.path).toBe(join(cwd, "relations.json"));
    expect(r.result.status).toBe("passed");
    const overrides = await report(cwd, {
      config: "nested/.handoff-check.json",
      profile: undefined,
      scope: "staging",
      constraints: "constraints.json",
      handoff: "handoff.json",
    });
    expect(overrides.inputs.manifest.path).toBe(join(cwd, "constraints.json"));
    expect(overrides.inputs.handoff.path).toBe(join(cwd, "handoff.json"));
    const registry = JSON.parse(published.inputs["relations.json"]);
    registry.relations[0].kind = "conflicts";
    await writeFile(join(cwd, "relations.json"), JSON.stringify(registry));
    const p = await invoke(cwd, [
      "check",
      "--profile",
      "stage",
      "--relations",
      "relations.json",
      "--report",
      "--format",
      "json",
      "--as-of",
      time,
    ]);
    expect(p.code).toBe(1);
    expect(p.err).toBe("");
    const attention = JSON.parse(p.out);
    expect(attention.result.status).toBe("attention");
    expect(attention.inputs.relations.status).toBe("read");
    expect(valid(attention)).toBe(true);
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
