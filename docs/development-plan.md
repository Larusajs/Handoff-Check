# Development plan

0.11 implements the [combined daily check](combined-check.md), recorded in
[ADR 0011](decisions/0011-combined-project-check.md), and a reusable
[pilot guide and observation template](pilot-guide.md).
Automated acceptance and a read-only technical smoke pilot do not
establish human usability, time savings or completion across five repositories.
Recruitment, consented feedback and measured observations remain future work.

0.12 implements [maintained command preflight](verified-commands.md), recorded in
[ADR 0012](decisions/0012-maintained-command-preflight.md). Explicit maintenance
selection and a final clock do not establish behavioral compliance or authorization.

0.13 implements [standalone explicit relationships](relationships.md), recorded in
[ADR 0013](decisions/0013-explicit-rule-relationships.md). The maintainer selected
this roadmap hypothesis without claiming observed pilot demand or enforcement.

0.14 implements [opt-in relationship gates](relationships.md), recorded in
[ADR 0014](decisions/0014-opt-in-relationship-gates.md), preserving default combined
reports and command policies.

0.15 implements [combined-check reproducibility reports](combined-check.md), recorded
in [ADR 0015](decisions/0015-combined-check-reproducibility-reports.md). Exact-byte
identities do not authenticate inputs or retain missing contents for replay.

0.15.1 adds an informational doctor source-root diagnostic to clarify external
metadata setup without changing source selection or filesystem policy. This is a
small setup-clarity follow-up to the technical pilot, not evidence of a natural
runtime defect, measured feature demand or a new contract milestone.

0.16 implements explicit Codex lifecycle setup and a connection/
protocol test under [ADR 0016](decisions/0016-codex-advisory-lifecycle-adapter.md).
Source review and actual Windows shell acceptance are required release gates; no live host
delivery or human pilot result is claimed.

0.18 implements standalone [Git continuity](context-continuity.md) under
[ADR 0018](decisions/0018-git-context-continuity.md), following the
[six-scenario technical comparison and four-step early CLI pilot](pilots/2026-12-08-continuity-comparison.md).
The maintainer selected this priority; no human demand or usability is established.
Section selectors remain deferred and existing whole-file hashes are unchanged.

Status: implementation milestones through 0.20 are implemented; platform/release
acceptance gates apply, and human pilot evidence and later milestones remain proposed.
Research reviewed: 2026-11-24. Version labels below are targets, not release promises.

## Pilot evidence and remaining gates

The [2026-12-01 technical pilot](pilots/2026-12-01-technical-pilot.md) observed eight
scenarios and 16 expected-code CLI invocations using public 0.15.0 and temporary
candidate metadata for one authorized read-only project. Tracked bytes and observed
Git state were preserved. Deliberately changed copies exercised expected behavior;
no CLI defect or feature demand was established. These technical checks do not
satisfy the five-repository pilot goal or establish onboarding quality, time savings
or behavioral compliance.

Use the [pilot guide](pilot-guide.md), [observation template](pilot-observation-template.md)
and [sanitized feedback form](https://github.com/Larusajs/Handoff-Check/issues/new?template=pilot_feedback.yml)
for the next consented observations. Recruitment, participant consent, human failure
interpretation and actual measurement methods/results remain explicit evidence gates.
Do not count additional synthetic scenarios or repeated runs as additional users.

## Prioritized next-update queue

The maintainer selected this order; it is a plan, not validated demand or a promise
of release dates. Existing implemented milestones and dated pilot facts remain
unchanged.

1. **0.16, implemented:** a Codex advisory SessionStart adapter and explicit
   connection/protocol test under [ADR 0016](decisions/0016-codex-advisory-lifecycle-adapter.md).
   Preserve Claude compatibility and separate process tests from live host/trust
   proof. Source/platform/artifact acceptance remains required before release.
2. **0.17, implemented:** standalone explicit typed local-reference and package.json
   script-name checks under [ADR 0017](decisions/0017-explicit-reference-checks.md).
   Subset coverage is explicit; source/platform/artifact acceptance gates apply.
   No referenced command execution or extraction of policy from prose.
3. **0.18, implemented:** standalone Git continuity selected after the dated
   technical comparison. Final source/platform/artifact acceptance gates apply;
   section-level source bindings remain a deferred, separate contract.
4. **0.19, implemented:** explicit aggregate snapshot-diff summaries under
   [ADR 0019](decisions/0019-aggregate-diff-summary.md), preserving deliberate
   adoption and private input boundaries. Counts remain visible; no automatic
   secret detection or human validation is claimed.
5. **0.20, implemented:** standalone upcoming review planning under
   [ADR 0020](decisions/0020-upcoming-review-planning.md). Explicit horizons leave
   existing review classifications and gates unchanged. This remains a maintainer
   hypothesis without measured demand or human completion claims.
6. Explore human-authored decision rationale, further rule-maintenance and task-filtering
   hypotheses only with concrete use cases and explicit applicability semantics.

The [official Codex hook contract](https://learn.chatgpt.com/docs/hooks) informs the
current adapter design. [Context Rot](https://arxiv.org/abs/2606.09090) motivates
experiments in explicit configuration/reference consistency; it does not establish
demand or outcomes for this CLI. The [resolved omi reference report](https://github.com/BasedHardware/omi/issues/7569)
is historical evidence, fixed upstream, not a claim of an ongoing regression.
The [open Codex worktree report](https://github.com/openai/codex/issues/60015)
describes a specific 0.167.0 client discrepancy; do not generalize it to all clients
or versions. Community/social reports remain qualitative signals, not prevalence
measurements or validated feature demand.

## Product direction

Make it clear and repeatable that current declared constraints were checked for
the intended project, scope, and time before a coding agent resumes affected work.
Keep the verifier local, deterministic, read-only, and independent of a model or
agent host. A verified declaration does not prove behavioral compliance.

## Evidence and confidence

Public issue reports are qualitative evidence, not prevalence measurements or
proof that every current version has the reported defect. Closed/duplicate reports
remain historical evidence only. Proposed features below are product hypotheses.

| Signal                                                                             | Primary source                                                                                                                                 | Implication                                                                              |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Compaction can lose behavioral instructions; historical report closed as duplicate | [Claude Code #4517](https://github.com/anthropics/claude-code/issues/4517)                                                                     | Resume checks should not depend only on an agent remembering a skill.                    |
| Long-running agents lose continuity and can declare completion prematurely         | [Anthropic: effective harnesses](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents)                               | Preserve explicit artifacts and distinguish declarations from verified execution.        |
| Current instructions may compete with stale memory                                 | [Codex #39223](https://github.com/openai/codex/issues/39223)                                                                                   | Explain changes; do not claim that detecting stale declarations ensures model adherence. |
| Worktree sessions can lack skills/rules or target another workspace                | [Claude Code #28041](https://github.com/anthropics/claude-code/issues/28041), [#36182](https://github.com/anthropics/claude-code/issues/36182) | Diagnose resolved paths/integrations and consider explicit project binding.              |
| Users request duplication/conflict/instruction-budget diagnostics                  | [Claude Code #85477](https://github.com/anthropics/claude-code/issues/85477)                                                                   | Test demand for rule-maintenance tooling without promising semantic conflict detection.  |
| Hooks support lifecycle automation independently of model command selection        | [Claude Code hooks guide](https://code.claude.com/docs/en/hooks-guide)                                                                         | Build separately tested host adapters around the existing CLI.                           |
| Rule layers and precedence differ across hosts                                     | [Cursor rules](https://prod.cursor.com/help/customization/rules)                                                                               | Declare adapter capabilities and limitations explicitly.                                 |

Maintainer-supplied community feedback additionally asked for changed-rule detail,
staging/production separation, and the number of rules behind a passing check.
These are paraphrased conversation inputs, not independently measured demand.
0.3.0 addresses the active-count/empty-pass distinction already.

## 0.3.1: onboarding clarity

Priority: immediate. No verifier or schema changes.

- Remove obsolete pre-publication instructions and align version pins.
- Document verify policies, snapshot/init usage, and policy exit semantics.
- Provide a disposable first-rule walkthrough: empty pass, missing rule, reviewed
  baseline pass, and same-ID changed-rule failure.
- Preserve a clear distinction between snapshot creation and baseline adoption.

Acceptance: execute the walkthrough using a built package from a separate consumer
directory; observe expected statuses/codes and verify that verification does not
rewrite the saved baseline. Check documented flags against actual CLI behavior.

## 0.4: explainable verification (implemented)

Implemented in 0.4.0 under [ADR 0004](decisions/0004-explainable-verification.md):
manifest-only explain, opt-in v3 retained-content snapshots and field-level deltas,
and Markdown reports. Default v2 snapshots and existing v1/v2 JSON remain compatible.
The following acceptance criteria govern the implementation; pilot measurements
remain future work and are not implied by shipping these features.

Priority: high. Dependencies: an ADR for snapshot evolution and privacy/storage choices.

1. Add an `explain` command showing scope/global selection and lifecycle decisions
   using the same pure evaluation logic, with explicit evaluation time.
2. Design opt-in retention of canonical old rule content for field-level diffs.
   Hash-only snapshots cannot reconstruct old text. Preserve existing snapshot
   support and clearly report when old content is unavailable.
3. Offer a deterministic Markdown report for local review and CI artifacts/job
   summaries, with scope, time, active count, tracking mode, policies, and findings.

Acceptance:

- Explain output agrees with verify at lifecycle boundaries and for global rules.
- Added/removed/changed fields are readable when old content exists; older
  snapshots still detect CHANGED without invented old values.
- Terminal/Markdown output safely renders untrusted rule text.
- Reports and verification never silently recapture or adopt a baseline.
- Evaluate storage size and sensitive-content exposure before choosing defaults.

## 0.5: automatic checks and installation diagnostics (implemented)

Implemented under [ADR 0005](decisions/0005-local-diagnostics-and-lifecycle.md):
read-only doctor, stdout-only snippet and Claude advisory SessionStart adapter.
At 0.5, Codex/Cursor interfaces were investigated/documented without adapters.
The separate 0.16 Codex implementation is described above.
Tests simulate host protocol and execute generated commands; live model-context
delivery is not claimed. Pilot recruitment remains future work.

Priority: high, after explainability. No second verification engine.

1. Add read-only `doctor` diagnostics for resolved config/input paths, supported
   schema versions, installed managed integrations, and package pins.
2. Add opt-in Claude Code lifecycle adapters for startup/resume/compaction where
   current host documentation and executable tests support them.
3. Publish a capability matrix for each host. Investigate Codex and Cursor
   integrations against their actual supported interfaces before promising parity.
4. Document critical-action integration recipes that re-run verification near the
   action instead of reusing an hours-old session-start result.

Acceptance:

- Adapter fixtures cover supported event payloads, timeouts, invalid inputs,
  mismatch results, worktree paths, and existing user configuration preservation.
- Distinguish advisory context injection from actual action blocking; a lifecycle
  notification must never be described as a deployment permission boundary.
- Missing integrations and unsupported hosts are explicit, actionable diagnostics.
- No automatic baseline refresh, silent policy opt-in, or hook installation overwrite.
- No claim that doctor can see every instruction or hidden host memory.

## 0.6: project and environment correctness (implemented)

Implemented under [ADR 0006](decisions/0006-project-profiles-and-reports.md):
opt-in manifest3/handoff4 project binding, config2 explicit profiles and optional
reproducibility reports with separately requested Git metadata. Existing unbound
workflows are preserved; no profile/identity is inferred. Pilot recruitment and
real-world measurements remain future work, not completed validation claims.

Priority: medium/high; validate with worktree and multi-environment pilots first.

1. Design opt-in project identity binding in a versioned contract. Use a portable
   explicit identity rather than treating an absolute folder path as identity.
2. Explore named environment profiles selecting an explicit scope and input paths.
   Never infer production authorization from a branch name or directory.
3. Include reproducibility metadata in an optional report: input digests, selected
   policies, package version, evaluation time, and explicitly requested Git context.

Acceptance:

- Configured cross-project and scope mismatches fail with actionable diagnostics.
- Worktrees retain project identity while resolving their own configured inputs.
- Existing unbound inputs remain supported under documented compatibility rules.
- Reports are described as local records, not authenticated attestations or proof
  of agent compliance. Revalidate changed inputs rather than trusting old reports.

## 0.7: visible changes and first meaningful check (implemented)

Implemented under [ADR 0007](decisions/0007-snapshot-diff-and-guided-setup.md):
explicit two-snapshot diff with strict scope/project matching, hash-based changes
and optional retained field details; terminal-only new-project setup with exact
preview and affirmative adoption of one real global rule. Existing init/verify
contracts stay unchanged. See [usage](snapshot-diff-and-setup.md).

## 0.8: fresh verification before critical commands (implemented)

Implemented under [ADR 0008](decisions/0008-verified-command-runner.md): opt-in
run wraps one explicit executable with current-clock content/nonempty checks
using the existing verifier. Invalid/mismatched preflight never starts the child;
successful launch inherits process context and preserves results. It is not a
sandbox, permission grant, atomic transaction or enforcement outside the wrapper.
See [usage and limits](verified-commands.md). Existing contracts remain compatible.

## 0.9: rule ownership and review maintenance (implemented)

Implemented under [ADR 0009](decisions/0009-independent-rule-review-maintenance.md):
an independent reference-bound registry, explicit review-record capture and review
reports. Review deadlines never deactivate constraints or alter verify/run/hooks.
See [usage](rule-reviews.md). No human identity/time authentication, implicit
notifications, baseline refresh or automatic registry merge. Pilot evidence and
real-world maintenance measurements remain future work.

## 0.10: explicit local source changes (implemented)

Implemented under [ADR 0010](decisions/0010-explicit-local-source-checks.md): explicit
binding plans, source-record capture and source-check reports for bounded raw
whole-file hashes. Rule/reference/project/lifecycle checks precede explicit file
reads. No URL fetching, semantic diff, automatic refresh or implicit enforcement.
See [usage and filesystem limits](local-sources.md). Section bindings and actual
pilot measurements remain future work.

## Relationship maintenance and remaining hypotheses

Priority: medium. Keep source inspection separate from normal verify semantics.

- Whole-file source bindings shipped in 0.10. Consider section-level bindings only
  with pilot demand and explicit versioned parsing/normalization semantics.
- Ownership/review-by shipped in 0.9 in a separate registry. Revisit team-specific
  policies only with pilot demand, keeping overdue review distinct from expiry.
- Explicit conflicts/requires shipped standalone in 0.13 as an authorized product
  hypothesis. Explicit opt-in check/run gates shipped in 0.14 under ADR 0014, preserving
  default v1 reports and command behavior. Free-text contradiction inference remains
  deferred; no relationship is inferred or discovered automatically.

Acceptance: each addition has a versioned schema/ADR, migration guidance,
deterministic tests, and no implicit network fetches, arbitrary command execution,
or autonomous manifest edits. Optional file reads belong in the CLI adapter.

## Pilot validation and release gates

Recruit at least five consenting repositories across single-agent, multi-agent/
worktree, and staging/production workflows. Recruitment and interviews have not
yet happened; do not present this desk research as user validation.

Track installation-to-first-meaningful-check time, ability to explain a failure,
time to resolve changed-rule findings, skipped checks, and unnecessary warnings.
Use synthetic or voluntarily redacted examples; no default telemetry or transcript
collection. Establish a baseline before claiming improvement percentages.

For each milestone: reproduce a real problem, agree on semantics in an ADR,
implement focused PRs, run local checks and packed consumer tests, review/merge,
then use the existing reviewed-artifact release process. Changes affecting host
adapters require host-specific tests as well as the platform matrix.

Defer hosted dashboards, a general memory platform, automatic prose-to-rule
extraction, arbitrary policy scripts, and claims of universal agent enforcement.
Reprioritize this plan based on pilot evidence rather than adding all features
to a single release.
