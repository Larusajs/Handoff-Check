import { reference } from "./content.js";
import type { Manifest, RuleReference } from "./contracts.js";
import { markdownText, terminalText } from "./render.js";
import { sourcePath } from "./sources.js";
import { InputError, identifier, timestamp } from "./validation.js";
import { checkProject, explain } from "./verifier.js";

export const refsByteLimit = 1024 * 1024;
function project(manifest: Manifest, projectId?: string) {
  checkProject(manifest, undefined, projectId);
  if (
    (manifest.schemaVersion === 3 ? manifest.projectId : undefined) !==
    projectId
  )
    throw new InputError(
      "Reference metadata and manifest require exact project binding parity",
    );
}
function compare(a: { id: string }, b: { id: string }) {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export type RefKind = "file" | "directory" | "package-script";
export interface RefTarget {
  id: string;
  kind: RefKind;
  path: string;
  script?: string;
}
export interface RefPlan {
  schemaVersion: 1;
  projectId?: string;
  checks: (RefTarget & { ruleId: string })[];
}
export interface RefRegistry {
  schemaVersion: 1;
  projectId?: string;
  capturedAt: string;
  checks: (RefTarget & { rule: RuleReference })[];
}
export type RefObservation =
  | "PRESENT"
  | "MISSING"
  | "WRONG_TYPE"
  | "UNREADABLE"
  | "UNSAFE"
  | "TOO_LARGE"
  | "PACKAGE_INVALID"
  | "SCRIPT_MISSING"
  | "SCRIPT_INVALID";
export type RefStatus =
  | RefObservation
  | "UNKNOWN_RULE"
  | "STALE_RULE"
  | "NOT_APPLICABLE";
export interface RefResult {
  schemaVersion: 1;
  kind: "refs-check";
  status: "satisfied" | "attention";
  projectId?: string;
  scope: string;
  asOf: string;
  activeConstraintCount: number;
  coveredActiveConstraintCount: number;
  uncoveredActiveConstraintCount: number;
  declaredCheckCount: number;
  eligibleCheckCount: number;
  passedCheckCount: number;
  ignoredCheckCount: number;
  invalidReferenceCheckCount: number;
  checks: (RefTarget & {
    rule: RuleReference;
    expected?: RuleReference;
    status: RefStatus;
  })[];
  findings: {
    code:
      | Exclude<RefStatus, "PRESENT" | "NOT_APPLICABLE">
      | "NO_ACTIVE_CONSTRAINTS"
      | "NO_ELIGIBLE_CHECKS";
    id?: string;
  }[];
  notice: string;
}
function object(
  input: unknown,
  allowed: string[],
  path: string,
): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new InputError(`${path}: expected an object`);
  const value = input as Record<string, unknown>;
  for (const key of Object.keys(value))
    if (!allowed.includes(key))
      throw new InputError(`${path}: unknown field '${key}'`);
  return value;
}
export function scriptName(input: unknown): string {
  if (
    typeof input !== "string" ||
    !input ||
    Array.from(input).length > 256 ||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(input)
  )
    throw new InputError(
      "script: expected 1 to 256 valid Unicode characters without controls",
    );
  return input;
}
function ruleRef(input: unknown): RuleReference {
  const v = object(input, ["id", "revision", "contentHash"], "rule reference");
  if (
    !Number.isSafeInteger(v.revision) ||
    (v.revision as number) < 1 ||
    typeof v.contentHash !== "string" ||
    !/^sha256:[a-f0-9]{64}(?![\s\S])/.test(v.contentHash)
  )
    throw new InputError(
      "rule reference: expected positive safe revision and canonical hash",
    );
  return {
    id: identifier(v.id, "rule.id"),
    revision: v.revision as number,
    contentHash: v.contentHash,
  };
}
function parse(input: unknown, registry: boolean) {
  const v = object(
    input,
    [
      "schemaVersion",
      "projectId",
      "checks",
      ...(registry ? ["capturedAt"] : []),
    ],
    "reference metadata",
  );
  if (
    v.schemaVersion !== 1 ||
    !Array.isArray(v.checks) ||
    v.checks.length > 256
  )
    throw new InputError(
      "reference metadata: expected version 1 and at most 256 checks",
    );
  const projectId = Object.hasOwn(v, "projectId")
    ? identifier(v.projectId, "projectId")
    : undefined;
  const ids = new Set<string>(),
    tuples = new Set<string>();
  const checks = v.checks.map((input, index) => {
    const x = object(
      input,
      ["id", "kind", "path", "script", registry ? "rule" : "ruleId"],
      `checks[${index}]`,
    );
    const id = identifier(x.id, "check.id"),
      path = sourcePath(x.path);
    if (!["file", "directory", "package-script"].includes(x.kind as string))
      throw new InputError(
        "check.kind: expected file, directory or package-script",
      );
    const kind = x.kind as RefKind;
    if (kind !== "package-script" && Object.hasOwn(x, "script"))
      throw new InputError("script is only supported by package-script checks");
    const script = kind === "package-script" ? scriptName(x.script) : undefined;
    if (kind === "package-script" && path.split("/").at(-1) !== "package.json")
      throw new InputError("package-script path must name package.json");
    const rule = registry ? ruleRef(x.rule) : undefined;
    const ruleId = rule?.id ?? identifier(x.ruleId, "ruleId");
    const tuple = JSON.stringify([ruleId, kind, path, script]);
    if (ids.has(id) || tuples.has(tuple))
      throw new InputError("Duplicate reference check ID or rule/target tuple");
    ids.add(id);
    tuples.add(tuple);
    return {
      id,
      kind,
      path,
      ...(script === undefined ? {} : { script }),
      ...(rule === undefined ? { ruleId } : { rule }),
    };
  });
  return {
    schemaVersion: 1 as const,
    ...(projectId === undefined ? {} : { projectId }),
    ...(registry
      ? {
          capturedAt: new Date(
            timestamp(v.capturedAt, "capturedAt"),
          ).toISOString(),
        }
      : {}),
    checks,
  };
}
export function parseRefPlan(input: unknown): RefPlan {
  return parse(input, false) as RefPlan;
}
export function parseRefRegistry(input: unknown): RefRegistry {
  return parse(input, true) as RefRegistry;
}
export function recordRefs(
  manifest: Manifest,
  plan: RefPlan,
  asOf: string,
): RefRegistry {
  project(manifest, plan.projectId);
  const rules = new Map(manifest.constraints.map((r) => [r.id, r]));
  return {
    schemaVersion: 1,
    ...(plan.projectId === undefined ? {} : { projectId: plan.projectId }),
    capturedAt: new Date(timestamp(asOf, "asOf")).toISOString(),
    checks: plan.checks
      .map(({ ruleId, ...target }) => {
        const rule = rules.get(ruleId);
        if (!rule) throw new InputError(`Unknown reference rule '${ruleId}'`);
        return { ...target, rule: reference(rule) };
      })
      .sort(compare),
  };
}
/** Pure selection precedes all filesystem observations. */
export function selectRefs(
  manifest: Manifest,
  registry: RefRegistry,
  scope: string,
  asOf: string,
) {
  project(manifest, registry.projectId);
  const explained = explain(manifest, scope, asOf);
  const rules = new Map(manifest.constraints.map((r) => [r.id, reference(r)]));
  const active = new Set(
    explained.rules.filter((r) => r.decision === "ACTIVE").map((r) => r.id),
  );
  const checks = [...registry.checks].sort(compare).map((check) => {
    const expected = rules.get(check.rule.id);
    const status = !expected
      ? "UNKNOWN_RULE"
      : expected.revision !== check.rule.revision ||
          expected.contentHash !== check.rule.contentHash
        ? "STALE_RULE"
        : !active.has(check.rule.id)
          ? "NOT_APPLICABLE"
          : "ELIGIBLE";
    return {
      ...check,
      ...(expected === undefined ? {} : { expected }),
      status,
    };
  });
  return { explained, active, checks };
}
export function evaluateRefs(
  manifest: Manifest,
  registry: RefRegistry,
  scope: string,
  asOf: string,
  observations: ReadonlyMap<string, RefObservation>,
): RefResult {
  const selected = selectRefs(manifest, registry, scope, asOf);
  const covered = new Set<string>();
  const checks: RefResult["checks"] = selected.checks.map((check) => {
    if (check.status !== "ELIGIBLE")
      return { ...check, status: check.status as RefStatus };
    covered.add(check.rule.id);
    return { ...check, status: observations.get(check.id) ?? "UNREADABLE" };
  });
  const findings: RefResult["findings"] = checks.flatMap((c) =>
    c.status === "PRESENT" || c.status === "NOT_APPLICABLE"
      ? []
      : [{ code: c.status, id: c.id }],
  );
  const eligibleCheckCount = selected.checks.filter(
    (c) => c.status === "ELIGIBLE",
  ).length;
  if (!selected.active.size) findings.push({ code: "NO_ACTIVE_CONSTRAINTS" });
  if (!eligibleCheckCount) findings.push({ code: "NO_ELIGIBLE_CHECKS" });
  return {
    schemaVersion: 1,
    kind: "refs-check",
    status: findings.length ? "attention" : "satisfied",
    ...(registry.projectId === undefined
      ? {}
      : { projectId: registry.projectId }),
    scope,
    asOf: selected.explained.asOf,
    activeConstraintCount: selected.active.size,
    coveredActiveConstraintCount: covered.size,
    uncoveredActiveConstraintCount: selected.active.size - covered.size,
    declaredCheckCount: checks.length,
    eligibleCheckCount,
    passedCheckCount: checks.filter((c) => c.status === "PRESENT").length,
    ignoredCheckCount: checks.filter((c) => c.status === "NOT_APPLICABLE")
      .length,
    invalidReferenceCheckCount: checks.filter(
      (c) => c.status === "UNKNOWN_RULE" || c.status === "STALE_RULE",
    ).length,
    checks,
    findings,
    notice:
      "Explicit subset coverage only; uncovered active rules are not failures. Presence does not validate meaning, command safety or authorization. Current non-atomic observations; no scripts executed.",
  };
}
export function refsText(result: RefResult, markdown = false): string {
  const safe = markdown ? markdownText : terminalText;
  return `${markdown ? "# Reference checks\n\n" : ""}${result.status.toUpperCase()} | ${result.passedCheckCount}/${result.eligibleCheckCount} eligible checks present | ${result.coveredActiveConstraintCount}/${result.activeConstraintCount} active rules covered | ${result.uncoveredActiveConstraintCount} uncovered | scope ${safe(result.scope)} | ${result.asOf}\n${result.checks.map((c) => `${safe(c.id)}: ${c.status} | ${safe(c.path)}${c.script === undefined ? "" : ` | script ${safe(c.script)}`}`).join("\n")}\n${result.findings
    .filter((f) => f.id === undefined)
    .map((f) => f.code)
    .join("\n")}\n${result.notice}\n`;
}
