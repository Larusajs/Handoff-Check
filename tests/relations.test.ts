import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { fullFormats } from "ajv-formats/dist/formats.js";
import planSchema from "../schemas/relations-plan.v1.schema.json" with {
  type: "json",
};
import registrySchema from "../schemas/relations-registry.v1.schema.json" with {
  type: "json",
};
import resultSchema from "../schemas/relations-result.v1.schema.json" with {
  type: "json",
};
import {
  evaluateRelations,
  parseRelationPlan,
  parseRelationRegistry,
  recordRelations,
  relationsText,
} from "../src/relations.js";
import { parseManifest } from "../src/validation.js";
import { snapshot } from "../src/verifier.js";

const time = "2026-11-30T10:00:00.000Z",
  before = "2026-11-30T09:59:59.999Z";
const cli = resolve("dist/cli.js");
const ajv = new Ajv2020();
ajv.addFormat("date-time", fullFormats["date-time"]);
const validPlan = ajv.compile(planSchema),
  validRegistry = ajv.compile(registrySchema),
  validResult = ajv.compile(resultSchema);
function manifest(a = true, b = true) {
  return parseManifest({
    schemaVersion: 3,
    projectId: "demo",
    constraints: [
      {
        id: "A",
        revision: 1,
        scope: "global",
        description: "Rule A",
        source: "synthetic:A",
        ...(!a ? { expiresAt: time } : {}),
      },
      {
        id: "B",
        revision: 1,
        scope: "staging",
        description: "Rule B",
        source: "synthetic:B",
        ...(!b ? { revokedAt: time } : {}),
      },
    ],
  });
}
function plan(kind = "requires", from = "A", to = "B") {
  return parseRelationPlan({
    schemaVersion: 1,
    projectId: "demo",
    relations: [{ id: "R-1", kind, from, to }],
  });
}
function sums(r: ReturnType<typeof evaluateRelations>) {
  expect(r.applicableRelationCount).toBe(
    r.satisfiedRelationCount + r.violatedRelationCount,
  );
  expect(r.registryEntryCount).toBe(
    r.applicableRelationCount +
      r.ignoredRelationCount +
      r.invalidReferenceRelationCount,
  );
  expect(validResult(r)).toBe(true);
}

test("both relationship kinds implement every endpoint activity combination", () => {
  for (const kind of ["requires", "conflicts"]) {
    for (const a of [false, true])
      for (const b of [false, true]) {
        const m = manifest(a, b),
          registry = recordRelations(m, plan(kind), time),
          r = evaluateRelations(m, registry, "staging", time);
        const expected =
          kind === "requires"
            ? !a
              ? "NOT_APPLICABLE"
              : b
                ? "SATISFIED"
                : "REQUIRES_INACTIVE"
            : a && b
              ? "CONFLICT"
              : a || b
                ? "SATISFIED"
                : "NOT_APPLICABLE";
        expect(r.relations[0]?.status).toBe(expected);
        expect(r.status).toBe(
          expected === "SATISFIED" ? "satisfied" : "attention",
        );
        sums(r);
      }
  }
});
test("scope/global/lifecycle selection respects exact boundaries without following replacements", () => {
  const m = manifest(true, false),
    registry = recordRelations(m, plan(), time);
  expect(
    evaluateRelations(m, registry, "staging", before).relations[0]?.status,
  ).toBe("SATISFIED");
  const boundary = evaluateRelations(m, registry, "staging", time);
  expect(boundary.relations[0]?.to.decision).toBe("REVOKED");
  expect(boundary.relations[0]?.status).toBe("REQUIRES_INACTIVE");
  expect(
    evaluateRelations(
      manifest(),
      recordRelations(manifest(), plan(), time),
      "production",
      time,
    ).relations[0]?.to.decision,
  ).toBe("OUT_OF_SCOPE");
  const replaced = parseManifest({
    schemaVersion: 3,
    projectId: "demo",
    constraints: [
      ...manifest().constraints.map((r) =>
        r.id === "B" ? { ...r, replacedBy: "C", supersededAt: time } : r,
      ),
      {
        id: "C",
        revision: 1,
        scope: "staging",
        description: "New B",
        source: "synthetic:C",
      },
    ],
  });
  const r = evaluateRelations(
    replaced,
    recordRelations(replaced, plan(), time),
    "staging",
    time,
  );
  expect(r.relations[0]?.to.decision).toBe("SUPERSEDED");
  expect(r.relations[0]?.status).toBe("REQUIRES_INACTIVE");
  sums(r);
});
test("unknown and stale references precede lifecycle and retain both endpoint details", () => {
  const m = manifest(false, false),
    registry = recordRelations(m, plan(), time);
  const edge = registry.relations[0];
  if (!edge) throw Error("edge fixture");
  edge.from.revision = 2;
  edge.to.id = "UNKNOWN";
  const unknown = evaluateRelations(m, registry, "staging", time);
  expect(unknown.relations[0]?.status).toBe("UNKNOWN_ENDPOINT");
  expect(unknown.relations[0]?.from.referenceStatus).toBe("STALE");
  expect(unknown.relations[0]?.to.referenceStatus).toBe("UNKNOWN");
  expect(unknown.relations[0]?.to.expected).toBeUndefined();
  expect(unknown.invalidReferenceRelationCount).toBe(1);
  expect(unknown.ignoredRelationCount).toBe(0);
  sums(unknown);
  edge.to.id = "B";
  edge.to.contentHash = `sha256:${"0".repeat(64)}`;
  const stale = evaluateRelations(m, registry, "staging", time);
  expect(stale.relations[0]?.status).toBe("STALE_ENDPOINT");
  expect(stale.relations[0]?.to.expected).toBeDefined();
  expect(stale.relations[0]?.from.decision).toBe("EXPIRED");
  sums(stale);
  edge.from.id = "UNKNOWN-A";
  edge.to.id = "UNKNOWN-B";
  expect(
    evaluateRelations(m, registry, "staging", time).relations[0]?.status,
  ).toBe("UNKNOWN_ENDPOINT");
});
test("revision regressions and content edits are stale while canonical equivalent metadata stays current", () => {
  const m = manifest(),
    registry = recordRelations(m, plan(), time);
  const changed = parseManifest({
    ...m,
    constraints: m.constraints.map((r) =>
      r.id === "B" ? { ...r, description: "Edited" } : r,
    ),
  });
  expect(
    evaluateRelations(changed, registry, "staging", time).relations[0]?.status,
  ).toBe("STALE_ENDPOINT");
  const revised = parseManifest({
    ...m,
    constraints: m.constraints.map((r) => ({ ...r, revision: 2 })),
  });
  const newer = recordRelations(revised, plan(), time);
  expect(
    evaluateRelations(m, newer, "staging", time).relations[0]?.status,
  ).toBe("STALE_ENDPOINT");
  const lifecycle = parseManifest({
    ...m,
    constraints: m.constraints.map((r) => ({
      ...r,
      expiresAt: "2027-01-01T00:00:00Z",
    })),
  });
  const saved = recordRelations(lifecycle, plan(), time);
  const equivalent = parseManifest({
    ...lifecycle,
    constraints: lifecycle.constraints.map((r) => ({
      ...r,
      expiresAt: "2027-01-01T00:00:00.000Z",
    })),
  });
  expect(evaluateRelations(equivalent, saved, "staging", time).status).toBe(
    "satisfied",
  );
});
test("capture is project-wide, sorted and independent of applicability; unknowns and mismatched binding fail", () => {
  const m = manifest(false, false),
    p = plan();
  const r = recordRelations(m, p, time);
  expect(r.relations.length).toBe(1);
  expect(r.relations[0]?.to.id).toBe("B");
  expect(validPlan(p)).toBe(true);
  expect(validRegistry(r)).toBe(true);
  expect(() =>
    recordRelations(m, { ...p, projectId: "foreign" }, time),
  ).toThrow();
  expect(() =>
    recordRelations(m, { schemaVersion: 1, relations: p.relations }, time),
  ).toThrow();
  expect(() =>
    evaluateRelations(
      m,
      { schemaVersion: 1, capturedAt: r.capturedAt, relations: r.relations },
      "staging",
      time,
    ),
  ).toThrow();
  expect(() =>
    recordRelations(m, plan("requires", "A", "missing"), time),
  ).toThrow();
  const unbound = parseManifest({
    schemaVersion: 1,
    constraints: m.constraints.map(({ revision, ...rule }) => rule),
  });
  const unboundPlan = parseRelationPlan({
    schemaVersion: 1,
    relations: [{ id: "R-1", kind: "requires", from: "A", to: "B" }],
  });
  expect(recordRelations(unbound, unboundPlan, time).projectId).toBeUndefined();
});
test("edge validation rejects IDs/self/duplicate and reversed conflicts but permits reversed requires, cycles and mixed kinds", () => {
  const base = {
    schemaVersion: 1,
    relations: [{ id: "one", kind: "requires", from: "A", to: "B" }],
  };
  for (const second of [
    { id: "one", kind: "conflicts", from: "B", to: "A" },
    { id: "two", kind: "requires", from: "A", to: "B" },
    { id: "two", kind: "requires", from: "A", to: "A" },
  ])
    expect(() =>
      parseRelationPlan({ ...base, relations: [...base.relations, second] }),
    ).toThrow();
  expect(() =>
    parseRelationPlan({
      schemaVersion: 1,
      relations: [
        { id: "one", kind: "conflicts", from: "A", to: "B" },
        { id: "two", kind: "conflicts", from: "B", to: "A" },
      ],
    }),
  ).toThrow();
  const valid = parseRelationPlan({
    ...base,
    relations: [
      ...base.relations,
      { id: "two", kind: "requires", from: "B", to: "A" },
      { id: "three", kind: "conflicts", from: "B", to: "A" },
    ],
  });
  expect(valid.relations[2]?.from).toBe("B");
  expect(
    recordRelations(manifest(), { ...valid, projectId: "demo" }, time).relations
      .length,
  ).toBe(3);
  const many = Array.from({ length: 256 }, (_, i) => ({
    id: `R-${i}`,
    kind: "requires",
    from: "A",
    to: `B-${i}`,
  }));
  expect(
    parseRelationPlan({ schemaVersion: 1, relations: many }).relations.length,
  ).toBe(256);
  expect(() =>
    parseRelationPlan({
      schemaVersion: 1,
      relations: [
        ...many,
        { id: "last", kind: "requires", from: "A", to: "last" },
      ],
    }),
  ).toThrow();
});
test("empty and inapplicable metadata never claims checked coverage; findings and counts are deterministic", () => {
  const m = manifest(),
    empty = recordRelations(
      m,
      parseRelationPlan({ schemaVersion: 1, projectId: "demo", relations: [] }),
      time,
    );
  const noEdges = evaluateRelations(m, empty, "staging", time);
  expect(noEdges.findings).toEqual([{ code: "NO_APPLICABLE_RELATIONS" }]);
  expect(noEdges.status).toBe("attention");
  sums(noEdges);
  const inactive = manifest(false, false),
    none = evaluateRelations(
      inactive,
      recordRelations(inactive, plan(), time),
      "staging",
      time,
    );
  expect(none.findings).toEqual([{ code: "NO_ACTIVE_CONSTRAINTS" }]);
  sums(none);
  const reversed = plan("requires", "B", "A"),
    outscope = evaluateRelations(
      m,
      recordRelations(m, reversed, time),
      "production",
      time,
    );
  expect(outscope.findings).toEqual([{ code: "NO_APPLICABLE_RELATIONS" }]);
  expect(outscope.ignoredRelationCount).toBe(1);
  sums(outscope);
  const multi = parseRelationPlan({
    schemaVersion: 1,
    projectId: "demo",
    relations: [
      { id: "Z", kind: "requires", from: "A", to: "B" },
      { id: "A", kind: "requires", from: "B", to: "A" },
    ],
  });
  const saved = recordRelations(m, multi, time);
  const beforeBytes = JSON.stringify({ m, saved });
  const r = evaluateRelations(m, saved, "staging", time);
  expect(
    evaluateRelations(
      { ...m, constraints: [...m.constraints].reverse() },
      { ...saved, relations: [...saved.relations].reverse() },
      "staging",
      time,
    ),
  ).toEqual(r);
  expect(JSON.stringify({ m, saved })).toBe(beforeBytes);
});
test("strict schemas and runtime reject malformed contracts and fabricated result shapes", () => {
  const registry = recordRelations(manifest(), plan(), time),
    result = evaluateRelations(manifest(), registry, "staging", time);
  for (const bad of [
    { ...registry, extra: true },
    { ...registry, capturedAt: "2026-02-30T00:00:00Z" },
    {
      ...registry,
      relations: registry.relations.map((e) => ({
        ...e,
        from: { ...e.from, revision: 0 },
      })),
    },
    {
      ...registry,
      relations: registry.relations.map((e) => ({
        ...e,
        to: { ...e.to, contentHash: `sha256:${"A".repeat(64)}` },
      })),
    },
  ])
    expect(() => parseRelationRegistry(bad)).toThrow();
  expect(validRegistry({ ...registry, extra: true })).toBe(false);
  for (const revision of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() =>
      parseRelationRegistry({
        ...registry,
        relations: registry.relations.map((e) => ({
          ...e,
          from: { ...e.from, revision },
        })),
      }),
    ).toThrow();
  }
  expect(validResult({ ...result, findings: [{}] })).toBe(false);
  expect(validResult({ ...result, extra: true })).toBe(false);
  expect(
    validResult({
      ...result,
      relations: result.relations.map((e) => ({
        ...e,
        from: { ...e.from, referenceStatus: "UNKNOWN" },
      })),
    }),
  ).toBe(false);
  expect(
    validResult({
      ...result,
      status: "satisfied",
      findings: [{ code: "CONFLICT", id: "R-1" }],
    }),
  ).toBe(false);
});
async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), "handoff relations "));
  const m = manifest();
  const values: Record<string, unknown> = {
    "constraints.json": m,
    "plan.json": plan(),
    ".handoff-check.json": {
      schemaVersion: 2,
      projectId: "demo",
      handoff: "missing-handoff.json",
      profiles: { stage: { scope: "staging" }, prod: { scope: "production" } },
    },
  };
  for (const [n, v] of Object.entries(values))
    await writeFile(join(cwd, n), JSON.stringify(v));
  return { cwd, m, values };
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
test("Node commands capture projectwide and evaluate profiles without reading a handoff; outputs are exclusive", async () => {
  const f = await fixture();
  try {
    const beforeBytes = await Promise.all(
      Object.keys(f.values).map((n) => readFile(join(f.cwd, n), "utf8")),
    );
    const captured = await invoke(f.cwd, "relations-record", [
      "--profile",
      "prod",
      "--relations",
      "plan.json",
      "--as-of",
      time,
      "--output",
      "registry.json",
      "--format",
      "json",
    ]);
    expect(captured.code).toBe(0);
    expect(JSON.parse(captured.out).entries).toBe(1);
    const args = [
      "--profile",
      "stage",
      "--relations",
      "registry.json",
      "--as-of",
      time,
      "--format",
      "json",
    ];
    const pass = await invoke(f.cwd, "relations", args);
    expect(pass.code).toBe(0);
    expect(validResult(JSON.parse(pass.out))).toBe(true);
    for (const target of [
      "registry.json",
      "constraints.json",
      "plan.json",
      ".handoff-check.json",
    ]) {
      const r = await invoke(f.cwd, "relations-record", [
        "--relations",
        "plan.json",
        "--output",
        target,
      ]);
      expect(r.code).toBe(2);
    }
    await symlink(join(f.cwd, "registry.json"), join(f.cwd, "link.json"));
    expect(
      (
        await invoke(f.cwd, "relations-record", [
          "--relations",
          "plan.json",
          "--output",
          "link.json",
        ])
      ).code,
    ).toBe(2);
    expect(
      await Promise.all(
        Object.keys(f.values).map((n) => readFile(join(f.cwd, n), "utf8")),
      ),
    ).toEqual(beforeBytes);
    await writeFile(
      join(f.cwd, "constraints.json"),
      JSON.stringify({
        ...f.m,
        constraints: f.m.constraints.map((r) => ({ ...r, revision: 2 })),
      }),
    );
    const stale = await invoke(f.cwd, "relations", args);
    expect(stale.code).toBe(1);
    expect(JSON.parse(stale.out).relations[0].status).toBe("STALE_ENDPOINT");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});
test("strict CLI flags, common binding errors and bounded hostile errors preserve stdout contracts", async () => {
  const f = await fixture();
  try {
    for (const [command, args] of [
      ["relations", []],
      ["relations-record", ["--scope", "staging"]],
      ["relations", ["--handoff", "x"]],
      ["relations-record", ["--format", "markdown"]],
      ["relations", ["--output", "x"]],
      ["relations", ["--profile", "stage", "--scope", "staging"]],
      ["relations", ["--", "node"]],
    ] as const) {
      const r = await invoke(f.cwd, command, [
        "--relations",
        "plan.json",
        ...args,
      ]);
      expect(r.code).toBe(2);
      expect(r.out).toBe("");
    }
    await writeFile(
      join(f.cwd, "plan.json"),
      JSON.stringify({ [`\u001b[31m\n# fake ${"x".repeat(1000)}`]: true }),
    );
    const invalid = await invoke(f.cwd, "relations-record", [
      "--relations",
      "plan.json",
      "--format",
      "json",
    ]);
    expect(invalid.code).toBe(2);
    expect(invalid.out).toBe("");
    expect(JSON.parse(invalid.err).error.length).toBeLessThanOrEqual(512);
    expect(invalid.err).not.toContain("\u001b");
    await writeFile(
      join(f.cwd, "plan.json"),
      JSON.stringify({ ...plan(), projectId: "foreign" }),
    );
    expect(
      (await invoke(f.cwd, "relations-record", ["--relations", "plan.json"]))
        .code,
    ).toBe(2);
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});
test("old commands ignore malformed conventional relationship metadata; renderers escape both endpoint details", async () => {
  const f = await fixture();
  try {
    await writeFile(
      join(f.cwd, "missing-handoff.json"),
      JSON.stringify(snapshot(f.m, "Resume", "staging", time)),
    );
    await writeFile(join(f.cwd, "relations.json"), "broken");
    for (const command of ["verify", "check"]) {
      const r = await invoke(f.cwd, command, [
        "--profile",
        "stage",
        "--format",
        "json",
      ]);
      expect(r.code).toBe(0);
    }
    expect(
      (
        await invoke(f.cwd, "run", [
          "--profile",
          "stage",
          "--",
          "node",
          "-e",
          "process.exit(0)",
        ])
      ).code,
    ).toBe(0);
    const r = evaluateRelations(
      f.m,
      recordRelations(f.m, plan(), time),
      "staging",
      time,
    );
    const edge = r.relations[0];
    if (!edge) throw Error("fixture");
    edge.from.reason = "\u001b[31m\n# injected";
    edge.to.reason = "<script>evil</script>";
    expect(relationsText(r, false)).not.toContain("\u001b");
    expect(relationsText(r, true)).not.toContain("\n# injected");
    expect(relationsText(r, true)).not.toContain("<script>");
    expect(relationsText(r, false)).toContain("from:");
    expect(relationsText(r, false)).toContain("to:");
  } finally {
    await rm(f.cwd, { recursive: true, force: true });
  }
});
