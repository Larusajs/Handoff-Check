import { reference } from "./content.js";
import type { Explanation, Manifest, RuleReference } from "./contracts.js";
import { markdownText, terminalText } from "./render.js";
import { InputError, identifier, timestamp } from "./validation.js";
import { checkProject, explain } from "./verifier.js";

export type RelationKind = "requires" | "conflicts";
interface Edge<T> {
  id: string;
  kind: RelationKind;
  from: T;
  to: T;
}
export interface RelationPlan {
  schemaVersion: 1;
  projectId?: string;
  relations: Edge<string>[];
}
export interface RelationRegistry {
  schemaVersion: 1;
  projectId?: string;
  capturedAt: string;
  relations: Edge<RuleReference>[];
}
export interface EndpointDetail {
  recorded: RuleReference;
  expected?: RuleReference;
  referenceStatus: "CURRENT" | "UNKNOWN" | "STALE";
  decision: Explanation["rules"][number]["decision"] | "UNKNOWN";
  reason: string;
}
export type RelationStatus =
  | "SATISFIED"
  | "REQUIRES_INACTIVE"
  | "CONFLICT"
  | "UNKNOWN_ENDPOINT"
  | "STALE_ENDPOINT"
  | "NOT_APPLICABLE";
export interface RelationResult {
  schemaVersion: 1;
  kind: "rule-relations";
  status: "satisfied" | "attention";
  scope: string;
  asOf: string;
  projectId?: string;
  activeConstraintCount: number;
  registryEntryCount: number;
  applicableRelationCount: number;
  ignoredRelationCount: number;
  satisfiedRelationCount: number;
  violatedRelationCount: number;
  invalidReferenceRelationCount: number;
  relations: (Edge<EndpointDetail> & { status: RelationStatus })[];
  findings: (
    | {
        code:
          | "UNKNOWN_ENDPOINT"
          | "STALE_ENDPOINT"
          | "REQUIRES_INACTIVE"
          | "CONFLICT";
        id: string;
      }
    | { code: "NO_ACTIVE_CONSTRAINTS" | "NO_APPLICABLE_RELATIONS" }
  )[];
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
  for (const key of Object.keys(value).sort())
    if (!allowed.includes(key))
      throw new InputError(`${path}: unknown field '${key}'`);
  return value;
}
function root(input: unknown, registry: boolean) {
  const value = object(
    input,
    [
      "schemaVersion",
      "projectId",
      "relations",
      ...(registry ? ["capturedAt"] : []),
    ],
    "relations metadata",
  );
  if (value.schemaVersion !== 1)
    throw new InputError("relations metadata.schemaVersion: expected 1");
  const projectId = Object.hasOwn(value, "projectId")
    ? identifier(value.projectId, "relations metadata.projectId")
    : undefined;
  if (!Array.isArray(value.relations) || value.relations.length > 256)
    throw new InputError(
      "relations metadata.relations: expected at most 256 edges",
    );
  return { value, projectId, edges: value.relations };
}
function ref(input: unknown, path: string): RuleReference {
  const value = object(input, ["id", "revision", "contentHash"], path);
  const id = identifier(value.id, `${path}.id`);
  if (!Number.isSafeInteger(value.revision) || (value.revision as number) < 1)
    throw new InputError(`${path}.revision: expected a positive safe integer`);
  if (
    typeof value.contentHash !== "string" ||
    !/^sha256:[a-f0-9]{64}(?![\s\S])/.test(value.contentHash)
  )
    throw new InputError(
      `${path}.contentHash: expected canonical sha256 reference`,
    );
  return {
    id,
    revision: value.revision as number,
    contentHash: value.contentHash,
  };
}
function edges<T>(
  inputs: unknown[],
  endpoint: (input: unknown, path: string) => T,
  idOf: (value: T) => string,
): Edge<T>[] {
  const ids = new Set<string>(),
    tuples = new Set<string>();
  return inputs.map((input, index) => {
    const path = `relations[${index}]`,
      value = object(input, ["id", "kind", "from", "to"], path);
    const id = identifier(value.id, `${path}.id`);
    if (ids.has(id)) throw new InputError(`${path}: duplicate edge ID '${id}'`);
    ids.add(id);
    if (value.kind !== "requires" && value.kind !== "conflicts")
      throw new InputError(`${path}.kind: expected requires or conflicts`);
    const from = endpoint(value.from, `${path}.from`),
      to = endpoint(value.to, `${path}.to`);
    const a = idOf(from),
      b = idOf(to);
    if (a === b) throw new InputError(`${path}: self edges are not allowed`);
    const pair = value.kind === "conflicts" ? [a, b].sort() : [a, b];
    const tuple = JSON.stringify([value.kind, ...pair]);
    if (tuples.has(tuple))
      throw new InputError(`${path}: duplicate relationship tuple`);
    tuples.add(tuple);
    return { id, kind: value.kind, from, to };
  });
}
export function parseRelationPlan(input: unknown): RelationPlan {
  const { projectId, edges: inputs } = root(input, false);
  return {
    schemaVersion: 1,
    ...(projectId === undefined ? {} : { projectId }),
    relations: edges(inputs, identifier, (v) => v),
  };
}
export function parseRelationRegistry(input: unknown): RelationRegistry {
  const { value, projectId, edges: inputs } = root(input, true);
  return {
    schemaVersion: 1,
    ...(projectId === undefined ? {} : { projectId }),
    capturedAt: new Date(
      timestamp(value.capturedAt, "relations metadata.capturedAt"),
    ).toISOString(),
    relations: edges(inputs, ref, (v) => v.id),
  };
}
function project(manifest: Manifest, metadata: { projectId?: string }) {
  const id = checkProject(manifest);
  if (id !== metadata.projectId)
    throw new InputError(
      "Relations metadata and manifest must have matching project binding (both bound or both unbound)",
    );
  return id;
}
/** Project-wide explicit capture; scope and lifecycle never filter authored edges. */
export function recordRelations(
  manifest: Manifest,
  plan: RelationPlan,
  asOf: string,
): RelationRegistry {
  const projectId = project(manifest, plan),
    capturedAt = new Date(timestamp(asOf, "asOf")).toISOString();
  const known = new Map(manifest.constraints.map((rule) => [rule.id, rule]));
  for (const edge of plan.relations)
    for (const id of [edge.from, edge.to])
      if (!known.has(id))
        throw new InputError(
          `Unknown relationship endpoint '${id}'; no record created`,
        );
  const refs = new Map<string, RuleReference>();
  const get = (id: string) => {
    let value = refs.get(id);
    if (!value) {
      const rule = known.get(id);
      if (!rule) throw new InputError("Unknown relationship endpoint");
      value = reference(rule);
      refs.set(id, value);
    }
    return { ...value };
  };
  return {
    schemaVersion: 1,
    ...(projectId === undefined ? {} : { projectId }),
    capturedAt,
    relations: [...plan.relations]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((edge) => ({ ...edge, from: get(edge.from), to: get(edge.to) })),
  };
}
/** Evaluate explicit declarations only; no transitive inference or replacement traversal. */
export function evaluateRelations(
  manifest: Manifest,
  registry: RelationRegistry,
  scope: string,
  asOf: string,
): RelationResult {
  const projectId = project(manifest, registry),
    explanation = explain(manifest, scope, asOf);
  const decisions = new Map(explanation.rules.map((rule) => [rule.id, rule]));
  const refs = new Map(
    manifest.constraints.map((rule) => [rule.id, reference(rule)]),
  );
  const endpoint = (recorded: RuleReference): EndpointDetail => {
    const expected = refs.get(recorded.id),
      decision = decisions.get(recorded.id);
    if (!expected || !decision)
      return {
        recorded: { ...recorded },
        referenceStatus: "UNKNOWN",
        decision: "UNKNOWN",
        reason: "Rule ID is absent from the manifest",
      };
    return {
      recorded: { ...recorded },
      expected: { ...expected },
      referenceStatus:
        expected.revision === recorded.revision &&
        expected.contentHash === recorded.contentHash
          ? "CURRENT"
          : "STALE",
      decision: decision.decision,
      reason: decision.reason,
    };
  };
  const relations = [...registry.relations]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((edge) => {
      const from = endpoint(edge.from),
        to = endpoint(edge.to);
      let status: RelationStatus;
      if (
        from.referenceStatus === "UNKNOWN" ||
        to.referenceStatus === "UNKNOWN"
      )
        status = "UNKNOWN_ENDPOINT";
      else if (
        from.referenceStatus === "STALE" ||
        to.referenceStatus === "STALE"
      )
        status = "STALE_ENDPOINT";
      else if (edge.kind === "requires")
        status =
          from.decision !== "ACTIVE"
            ? "NOT_APPLICABLE"
            : to.decision === "ACTIVE"
              ? "SATISFIED"
              : "REQUIRES_INACTIVE";
      else
        status =
          from.decision === "ACTIVE" && to.decision === "ACTIVE"
            ? "CONFLICT"
            : from.decision === "ACTIVE" || to.decision === "ACTIVE"
              ? "SATISFIED"
              : "NOT_APPLICABLE";
      return { id: edge.id, kind: edge.kind, from, to, status };
    });
  const count = (...statuses: RelationStatus[]) =>
    relations.filter((edge) => statuses.includes(edge.status)).length;
  const applicableRelationCount = count(
    "SATISFIED",
    "REQUIRES_INACTIVE",
    "CONFLICT",
  );
  const findings: RelationResult["findings"] = [];
  if (!explanation.activeConstraintCount)
    findings.push({ code: "NO_ACTIVE_CONSTRAINTS" });
  else if (!applicableRelationCount)
    findings.push({ code: "NO_APPLICABLE_RELATIONS" });
  for (const edge of relations)
    if (edge.status !== "SATISFIED" && edge.status !== "NOT_APPLICABLE")
      findings.push({ code: edge.status, id: edge.id });
  return {
    schemaVersion: 1,
    kind: "rule-relations",
    status: findings.length ? "attention" : "satisfied",
    scope: explanation.scope,
    asOf: explanation.asOf,
    ...(projectId === undefined ? {} : { projectId }),
    activeConstraintCount: explanation.activeConstraintCount,
    registryEntryCount: relations.length,
    applicableRelationCount,
    ignoredRelationCount: count("NOT_APPLICABLE"),
    satisfiedRelationCount: count("SATISFIED"),
    violatedRelationCount: count("REQUIRES_INACTIVE", "CONFLICT"),
    invalidReferenceRelationCount: count("UNKNOWN_ENDPOINT", "STALE_ENDPOINT"),
    relations,
    findings,
    notice:
      "Explicit local relationship declarations, not semantic consistency, authenticated policy or authorization. Empty or inapplicable registries provide no checked relationship coverage. No replacement traversal, transitive inference or implicit enforcement occurs.",
  };
}
export function relationsText(
  result: RelationResult,
  markdown: boolean,
): string {
  const safe = markdown ? markdownText : terminalText;
  const lines = [
    markdown ? "# Handoff Check relationships" : "RULE RELATIONSHIPS",
    `${result.status.toUpperCase()} | scope ${safe(result.scope)} | as of ${result.asOf}${result.projectId ? ` | project ${safe(result.projectId)}` : ""}`,
    `${result.activeConstraintCount} active constraints | ${result.registryEntryCount} entries | ${result.applicableRelationCount} applicable | ${result.satisfiedRelationCount} satisfied | ${result.violatedRelationCount} violated | ${result.ignoredRelationCount} ignored | ${result.invalidReferenceRelationCount} invalid references`,
  ];
  for (const edge of result.relations) {
    lines.push(`${edge.status} ${safe(edge.id)} | ${edge.kind}`);
    for (const key of ["from", "to"] as const) {
      const e = edge[key];
      lines.push(
        `  ${key}: ${safe(e.recorded.id)} | ${e.referenceStatus} | ${e.decision} | ${safe(e.reason)}`,
        `    Recorded: revision ${e.recorded.revision} ${e.recorded.contentHash}`,
      );
      if (e.expected)
        lines.push(
          `    Expected: revision ${e.expected.revision} ${e.expected.contentHash}`,
        );
    }
  }
  for (const finding of result.findings)
    if (!("id" in finding)) lines.push(finding.code);
  lines.push(result.notice);
  return `${lines.join(markdown ? "\n\n" : "\n")}\n`;
}
