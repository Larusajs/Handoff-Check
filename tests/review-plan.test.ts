import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import { fullFormats } from "ajv-formats/dist/formats.js";
import schema from "../schemas/review-plan.v1.schema.json" with {
  type: "json",
};
import reviewSchema from "../schemas/review-result.v1.schema.json" with {
  type: "json",
};
import {
  parseReviewRegistry,
  recordReview,
  reviewRules,
} from "../src/review.js";
import { planReviews, reviewPlanText } from "../src/review-plan.js";
import { parseManifest } from "../src/validation.js";

const clock = "2026-12-10T12:00:00.000Z";
const rule = {
  id: "A",
  scope: "global",
  revision: 1,
  description: "Review changes",
  source: "synthetic:review",
};
const manifest = parseManifest({
  schemaVersion: 2,
  constraints: [rule, { ...rule, id: "B" }, { ...rule, id: "C" }],
});
const registry = () => {
  const result = recordReview(
    manifest,
    "stage",
    "2026-12-09T12:00:00Z",
    "platform",
    "2026-12-17T12:00:00Z",
  );
  const a = result.rules[0];
  const c = result.rules[2];
  if (a) a.reviewBy = "2026-12-11T12:00:00.000Z";
  if (c) c.reviewBy = "2026-12-17T12:00:00.001Z";
  return result;
};
const validate = new Ajv2020({ formats: fullFormats })
  .addSchema(reviewSchema)
  .compile(schema);

test("review planning includes the exact upper boundary and preserves current review semantics", () => {
  const entries = registry();
  const bytes = JSON.stringify([manifest, entries]);
  const result = planReviews(manifest, entries, "stage", clock, 7);
  expect(result.status).toBe("attention");
  expect(result.windowEnd).toBe("2026-12-17T12:00:00.000Z");
  expect(result.dueSoon.map((r) => r.id)).toEqual(["A", "B"]);
  expect(result.dueSoonCount).toBe(2);
  expect(result.laterCount).toBe(1);
  expect(result.review).toEqual(reviewRules(manifest, entries, "stage", clock));
  expect(result.review.status).toBe("current");
  expect(result.review.currentReviewCount).toBe(3);
  expect(validate(result)).toBe(true);
  expect(validate({ ...result, status: "clear" })).toBe(false);
  expect(validate({ ...result, dueSoonCount: 0 })).toBe(false);
  expect(validate({ ...result, withinDays: 366 })).toBe(false);
  expect(validate({ ...result, secret: "unknown" })).toBe(false);
  expect(JSON.stringify([manifest, entries])).toBe(bytes);
  const reversed = structuredClone(entries);
  reversed.rules.reverse();
  expect(
    planReviews(
      { ...manifest, constraints: [...manifest.constraints].reverse() },
      reversed,
      "stage",
      clock,
      7,
    ),
  ).toEqual(result);
  const clear = planReviews(manifest, entries, "stage", clock, 1);
  expect(clear.dueSoon.map((r) => r.id)).toEqual(["A"]);
  expect(
    planReviews(manifest, entries, "stage", "2026-12-09T12:00:00Z", 1).status,
  ).toBe("clear");
});

test("overdue, stale, future, missing, inactive and orphan reviews are never upcoming approvals", () => {
  for (const mode of ["overdue", "stale", "future", "missing"] as const) {
    const entries = registry();
    const a = entries.rules[0];
    if (!a) throw new Error("fixture missing");
    if (mode === "overdue") a.reviewBy = clock;
    if (mode === "stale") a.revision = 2;
    if (mode === "future") a.reviewedAt = "2026-12-11T11:00:00.000Z";
    if (mode === "missing") entries.rules.shift();
    const result = planReviews(manifest, entries, "stage", clock, 7);
    expect(result.dueSoon.some((r) => r.id === "A")).toBe(false);
    expect(result.review.findings[0]?.code).toBe(
      (
        {
          overdue: "OVERDUE_REVIEW",
          stale: "STALE_REVIEW",
          future: "FUTURE_REVIEW",
          missing: "MISSING_REVIEW",
        } as const
      )[mode],
    );
    expect(result.status).toBe("attention");
    expect(validate(result)).toBe(true);
  }
  const entries = registry();
  const changed = parseManifest({
    schemaVersion: 2,
    constraints: [{ ...rule, scope: "production" }],
  });
  const result = planReviews(changed, entries, "stage", clock, 7);
  expect(result.dueSoonCount).toBe(0);
  expect(result.review.ignoredEntryCount).toBe(1);
  expect(result.review.findings.map((r) => r.code)).toContain("UNKNOWN_RULE");
  expect(result.review.findings.map((r) => r.code)).toContain(
    "NO_ACTIVE_CONSTRAINTS",
  );
  expect(validate(result)).toBe(true);
  expect(() =>
    planReviews(
      parseManifest({
        schemaVersion: 3,
        projectId: "bound",
        constraints: manifest.constraints,
      }),
      entries,
      "stage",
      clock,
      7,
    ),
  ).toThrow("project binding");
});

test("planning validates window bounds, UTC dates, rollover and escapes untrusted owners", () => {
  for (const value of [0, -1, 1.1, 366, NaN, Infinity, "7"])
    expect(() =>
      planReviews(manifest, registry(), "stage", clock, value as number),
    ).toThrow("1 to 365");
  expect(() =>
    planReviews(manifest, registry(), "stage", "9999-12-31T00:00:00Z", 1),
  ).toThrow("year range");
  expect(
    planReviews(manifest, registry(), "stage", "2028-02-28T12:00:00Z", 1)
      .windowEnd,
  ).toBe("2028-02-29T12:00:00.000Z");
  expect(
    planReviews(manifest, registry(), "stage", clock, 365).withinDays,
  ).toBe(365);
  const entries = registry();
  for (const entry of entries.rules)
    entry.owner = "<script>\u001b[2J\n[click](file:///private)";
  const result = planReviews(
    manifest,
    parseReviewRegistry(entries),
    "stage",
    clock,
    7,
  );
  expect(reviewPlanText(result, false)).not.toContain("\u001b");
  expect(reviewPlanText(result, true)).not.toContain("<script>");
  expect(reviewPlanText(result, true)).not.toContain("[click]");
});

const cli = resolve("dist/cli.js");
async function run(cwd: string, args: string[]) {
  const child = Bun.spawn(["node", cli, ...args], {
    cwd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { out, err, code };
}

test("Node planning uses explicit registry/profile, never reads handoff or writes inputs, and preserves default review", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "handoff-review-plan-"));
  try {
    const files = {
      "constraints.json": JSON.stringify(manifest),
      "reviews.json": JSON.stringify(registry()),
      ".handoff-check.json": JSON.stringify({
        schemaVersion: 2,
        profiles: { stage: { scope: "stage", handoff: "MUST-NOT-READ" } },
      }),
    };
    for (const [name, bytes] of Object.entries(files))
      await writeFile(join(cwd, name), bytes);
    const args = [
      "review-plan",
      "--registry",
      "reviews.json",
      "--profile",
      "stage",
      "--as-of",
      clock,
    ];
    for (const format of ["json", "text", "markdown"]) {
      const result = await run(cwd, [...args, "--format", format]);
      expect(result.code).toBe(1);
      expect(result.err).toBe("");
      if (format === "json")
        expect(validate(JSON.parse(result.out))).toBe(true);
      else expect(result.out).toContain("DUE_SOON A");
    }
    const plain = await run(cwd, [
      "review",
      "--registry",
      "reviews.json",
      "--profile",
      "stage",
      "--as-of",
      clock,
      "--format",
      "json",
    ]);
    expect(plain.code).toBe(0);
    expect(JSON.parse(plain.out)).toEqual(
      reviewRules(manifest, registry(), "stage", clock),
    );
    expect(
      (
        await run(cwd, [
          ...args,
          "--as-of",
          "2026-12-09T12:00:00Z",
          "--within-days",
          "1",
        ])
      ).code,
    ).toBe(0);
    for (const days of [
      "0",
      "366",
      "-1",
      "01",
      "1.5",
      "1e1",
      " 7",
      "7days",
      "7\n",
      "7\r",
      "",
    ])
      expect((await run(cwd, [...args, "--within-days", days])).code).toBe(2);
    for (const extra of [
      ["--handoff", "missing"],
      ["--scope", "stage"],
      ["--output", "MUST-NOT-CREATE"],
      ["--"],
      ["--require-active"],
    ])
      expect((await run(cwd, [...args, ...extra])).code).toBe(2);
    expect((await run(cwd, ["review-plan", "--scope", "stage"])).code).toBe(2);
    for (const command of [
      "verify",
      "check",
      "review",
      "review-record",
      "run",
      "snapshot",
    ])
      expect((await run(cwd, [command, "--within-days", "7"])).code).toBe(2);
    await writeFile(join(cwd, "reviews.json"), "invalid");
    expect((await run(cwd, args)).code).toBe(2);
    await writeFile(join(cwd, "reviews.json"), files["reviews.json"]);
    for (const [name, bytes] of Object.entries(files))
      expect(await readFile(join(cwd, name), "utf8")).toBe(bytes);
    expect(
      await readFile(join(cwd, "MUST-NOT-CREATE")).catch(() => null),
    ).toBeNull();
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}, 30_000);
