import { posix, win32 } from "node:path";
import type { VerificationResult } from "./contracts.js";
import { markdownText, terminalText } from "./render.js";
import { InputError, identifier, timestamp } from "./validation.js";

export const contextInputLimit = 10 * 1024 * 1024;
export const contextRecordLimit = 1024 * 1024;
export const contextPolicies = {
  requireContent: true,
  requireActive: true,
} as const;
export interface GitObservation {
  worktree: string;
  commit: string;
  branch: string | null;
}
export interface ContextBinding {
  scope: string;
  profile?: string;
  projectId?: string;
  handoffSha256: string;
}
export interface ContextRecord extends ContextBinding {
  schemaVersion: 1;
  kind: "git-context-binding";
  capturedAt: string;
  policies: typeof contextPolicies;
  git: GitObservation;
}
export type ContextFinding =
  | "VERIFICATION_MISMATCH"
  | "HANDOFF_CHANGED"
  | "SCOPE_CHANGED"
  | "PROFILE_CHANGED"
  | "WORKTREE_CHANGED"
  | "COMMIT_CHANGED"
  | "BRANCH_CHANGED";
export interface ContextResult {
  schemaVersion: 1;
  kind: "context-result";
  operation: "record" | "check";
  status: "captured" | "unchanged" | "attention";
  scope: string;
  asOf: string;
  profile?: string;
  projectId?: string;
  policies: typeof contextPolicies;
  activeConstraintCount: number;
  verification: VerificationResult;
  binding: {
    status: "current" | "changed" | "not-recorded";
    current: ContextBinding;
    recorded?: ContextBinding;
  };
  context: {
    status: "captured" | "observed" | "unchanged" | "changed" | "not-checked";
    recorded?: GitObservation;
    observed?: GitObservation;
  };
  findings: { code: ContextFinding }[];
  output?: string;
  notice: string;
}
function object(input: unknown, allowed: string[], path: string) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new InputError(`${path}: expected an object`);
  const value = input as Record<string, unknown>;
  for (const key of Object.keys(value))
    if (!allowed.includes(key))
      throw new InputError(`${path}: unknown field '${key}'`);
  return value;
}
function text(input: unknown, max: number, path: string): string {
  if (
    typeof input !== "string" ||
    !input ||
    Array.from(input).length > max ||
    /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(input)
  )
    throw new InputError(
      `${path}: expected bounded valid Unicode text without controls`,
    );
  return input;
}
export function handoffDigest(input: unknown): string {
  if (
    typeof input !== "string" ||
    !/^sha256:[a-f0-9]{64}(?![\s\S])/.test(input)
  )
    throw new InputError("handoffSha256: expected canonical sha256 identity");
  return input;
}
export function parseGitObservation(input: unknown): GitObservation {
  const v = object(input, ["worktree", "commit", "branch"], "git context");
  const worktree = text(v.worktree, 4096, "git.worktree");
  if (!posix.isAbsolute(worktree) && !win32.isAbsolute(worktree))
    throw new InputError("git.worktree: expected an absolute local path");
  if (
    typeof v.commit !== "string" ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})(?![\s\S])/.test(v.commit)
  )
    throw new InputError(
      "git.commit: expected a full SHA1 or SHA256 object ID",
    );
  const branch = v.branch === null ? null : text(v.branch, 1024, "git.branch");
  if (
    branch !== null &&
    (!branch.startsWith("refs/heads/") || branch === "refs/heads/")
  )
    throw new InputError(
      "git.branch: expected a full symbolic branch ref or null",
    );
  return { worktree, commit: v.commit, branch };
}
export function parseContextRecord(input: unknown): ContextRecord {
  const v = object(
    input,
    [
      "schemaVersion",
      "kind",
      "capturedAt",
      "scope",
      "profile",
      "projectId",
      "handoffSha256",
      "policies",
      "git",
    ],
    "context record",
  );
  if (v.schemaVersion !== 1 || v.kind !== "git-context-binding")
    throw new InputError(
      "context record: expected git-context-binding version 1",
    );
  const policies = object(
    v.policies,
    ["requireContent", "requireActive"],
    "context policies",
  );
  if (policies.requireContent !== true || policies.requireActive !== true)
    throw new InputError(
      "context policies require content-aware nonempty verification",
    );
  return {
    schemaVersion: 1,
    kind: "git-context-binding",
    capturedAt: new Date(timestamp(v.capturedAt, "capturedAt")).toISOString(),
    scope: identifier(v.scope, "context scope"),
    ...(Object.hasOwn(v, "profile")
      ? { profile: identifier(v.profile, "context profile") }
      : {}),
    ...(Object.hasOwn(v, "projectId")
      ? { projectId: identifier(v.projectId, "context projectId") }
      : {}),
    handoffSha256: handoffDigest(v.handoffSha256),
    policies: { ...contextPolicies },
    git: parseGitObservation(v.git),
  };
}
export function contextBinding(
  verification: VerificationResult,
  sha256: string,
  profile?: string,
): ContextBinding {
  return {
    scope: verification.scope,
    ...(profile === undefined ? {} : { profile }),
    ...(verification.projectId === undefined
      ? {}
      : { projectId: verification.projectId }),
    handoffSha256: handoffDigest(sha256),
  };
}
export function contextBindingFindings(
  current: ContextBinding,
  record: ContextRecord,
): ContextFinding[] {
  if (current.projectId !== record.projectId)
    throw new InputError(
      "Context record and current inputs require exact project binding parity",
    );
  const findings: ContextFinding[] = [];
  if (current.handoffSha256 !== record.handoffSha256)
    findings.push("HANDOFF_CHANGED");
  if (current.scope !== record.scope) findings.push("SCOPE_CHANGED");
  if (current.profile !== record.profile) findings.push("PROFILE_CHANGED");
  return findings;
}
export function contextVerified(result: VerificationResult): boolean {
  return (
    result.tracking === "content" &&
    result.status === "verified" &&
    result.expectedConstraints.length > 0
  );
}
/** Composes the existing verifier result; never performs verification or I/O itself. */
export function evaluateContext(
  operation: "record" | "check",
  verification: VerificationResult,
  current: ContextBinding,
  record?: ContextRecord,
  observed?: GitObservation,
): ContextResult {
  if (verification.schemaVersion === 1 || verification.tracking !== "content")
    throw new InputError(
      "Context composition requires an existing content-aware verification result",
    );
  if (operation === "check" && !record)
    throw new InputError("Context check requires an explicit record");
  if (operation === "record" && record)
    throw new InputError("Context capture does not compare a prior record");
  if (
    current.scope !== verification.scope ||
    current.projectId !== verification.projectId
  )
    throw new InputError(
      "Current binding must describe the supplied verification result",
    );
  const bindingFindings = record ? contextBindingFindings(current, record) : [];
  const findings: ContextResult["findings"] = [];
  if (!contextVerified(verification))
    findings.push({ code: "VERIFICATION_MISMATCH" });
  findings.push(...bindingFindings.map((code) => ({ code })));
  const eligible = contextVerified(verification) && !bindingFindings.length;
  if (observed && bindingFindings.length)
    throw new InputError(
      "Git observation supplied for ineligible context binding",
    );
  if (eligible && !observed)
    throw new InputError("Current context requires a Git observation");
  let gitChanged = false;
  if (record && observed) {
    if (record.git.worktree !== observed.worktree)
      findings.push({ code: "WORKTREE_CHANGED" });
    if (record.git.commit !== observed.commit)
      findings.push({ code: "COMMIT_CHANGED" });
    if (record.git.branch !== observed.branch)
      findings.push({ code: "BRANCH_CHANGED" });
    gitChanged =
      record.git.worktree !== observed.worktree ||
      record.git.commit !== observed.commit ||
      record.git.branch !== observed.branch;
  }
  const status = findings.length
    ? "attention"
    : operation === "record"
      ? "captured"
      : "unchanged";
  const recordedBinding = record
    ? {
        scope: record.scope,
        ...(record.profile === undefined ? {} : { profile: record.profile }),
        ...(record.projectId === undefined
          ? {}
          : { projectId: record.projectId }),
        handoffSha256: record.handoffSha256,
      }
    : undefined;
  return {
    schemaVersion: 1,
    kind: "context-result",
    operation,
    status,
    scope: verification.scope,
    asOf: verification.asOf,
    ...(current.profile === undefined ? {} : { profile: current.profile }),
    ...(current.projectId === undefined
      ? {}
      : { projectId: current.projectId }),
    policies: { ...contextPolicies },
    activeConstraintCount: verification.expectedConstraints.length,
    verification,
    binding: {
      status: record
        ? bindingFindings.length
          ? "changed"
          : "current"
        : "not-recorded",
      current,
      ...(recordedBinding ? { recorded: recordedBinding } : {}),
    },
    context: {
      status: !observed
        ? "not-checked"
        : operation === "record"
          ? status === "captured"
            ? "captured"
            : "observed"
          : gitChanged
            ? "changed"
            : "unchanged",
      ...(record ? { recorded: record.git } : {}),
      ...(observed ? { observed } : {}),
    },
    findings,
    notice:
      "Local invocation-repository continuity only, not authenticated proof, permission or replay protection. No dirty/index/document-content coverage. Input/Git reads are non-atomic; recorded paths are sensitive comparison data only.",
  };
}
export function makeContextRecord(result: ContextResult): ContextRecord {
  if (
    result.operation !== "record" ||
    result.status !== "captured" ||
    !result.context.observed ||
    !contextVerified(result.verification)
  )
    throw new InputError(
      "Cannot capture context before verified nonempty continuity succeeds",
    );
  return parseContextRecord({
    schemaVersion: 1,
    kind: "git-context-binding",
    capturedAt: result.asOf,
    ...result.binding.current,
    policies: contextPolicies,
    git: result.context.observed,
  });
}
export function contextText(result: ContextResult, markdown = false): string {
  const safe = markdown ? markdownText : terminalText;
  const lines = [
    `${markdown ? "# Git context continuity\n\n" : ""}${result.status.toUpperCase()} | ${result.operation} | verification ${result.verification.status} | ${result.activeConstraintCount} active constraints | context ${result.context.status} | scope ${safe(result.scope)} | ${result.asOf}`,
    `Binding: ${result.binding.status === "not-recorded" ? "no prior record compared" : result.binding.status}`,
    ...result.findings.map((f) => f.code),
    ...result.verification.findings.map(
      (f) =>
        `Verification ${f.code}${f.id === undefined ? "" : ` ${safe(f.id)}`}: ${safe(f.message)}`,
    ),
  ];
  if (result.binding.recorded)
    lines.push(
      `Handoff SHA256: recorded ${safe(result.binding.recorded.handoffSha256)}; current ${safe(result.binding.current.handoffSha256)}`,
    );
  for (const [label, git] of [
    ["Recorded", result.context.recorded],
    ["Observed", result.context.observed],
  ] as const)
    if (git)
      lines.push(
        `${label} worktree: ${safe(git.worktree)}`,
        `${label} commit: ${safe(git.commit)}`,
        `${label} branch: ${git.branch === null ? "detached" : safe(git.branch)}`,
      );
  if (result.output) lines.push(`Output: ${safe(result.output)}`);
  lines.push(result.notice, "");
  return lines.join("\n");
}
