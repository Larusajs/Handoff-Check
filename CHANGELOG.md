# Changelog

## 0.20.0

- Add standalone `review-plan --registry <file> --within-days <1..365>` with
  upcoming current review deadlines, deterministic ordering and explicit coverage.
- Preserve existing review classifications inside the separate v1 plan contract;
  due-soon attention does not mark reviews overdue or alter verification gates.
- Document UTC boundaries, current applicability, privacy and non-authentication
  limits. Add schema, synthetic example and boundary/process-level tests.

## 0.19.0

- Add explicit `diff --summary` in text, JSON and Markdown: aggregate change
  counts, retained-detail coverage and fixed field counts without input-derived
  identities or values. Default detailed diffs and exit codes remain unchanged.
- Suppress input-derived CLI error details when summary mode is requested.
- Document structural disclosure limits and deliberate baseline review/adoption.

## 0.18.0

- Add standalone current-clock context-record/context-check for explicit handoff-byte and invocation-repository Git continuity, with mandatory existing content-aware nonempty verification.
- Keep verification, binding and observed Git outcomes separate, including final expiry after collection; never refresh inputs or create a refused record.
- Add strict independent record/result contracts, bounded hardened Git reads and explicit dirty/content/non-atomic limits without changing default commands.

## 0.17.0

- Add standalone explicit refs-record/refs-check for typed local file/directory and package.json script-name presence, without command execution.
- Bind declarations to current rule references and expose subset coverage, zero-check attention, bounded target JSON reads and per-target failures.
- Preserve existing source/verification/check/run/hook policies; document current non-atomic observations and authorization limits.

## 0.16.0

- Add explicit Codex advisory SessionStart support and a safe command-string
  generator for a reviewed project-local package, preserving Claude behavior.
- Add hook-test configuration/protocol/advisory reporting, with bounded child
  execution/output after static filesystem inspection, its own
  versioned schema and actual invocation-cwd guard. It invokes only the current
  adapter, never arbitrary configured commands or the project-local target.
- Extend doctor with opt-in read-only canonical Codex hook recognition; trust,
  effective host loading and live model-context delivery remain unproven.
- Record the prioritized hypothesis queue without claiming validated demand.

## 0.15.1

- Add informational SOURCE_ROOT to doctor after configuration/profile resolution,
  showing the lexical directory used for source bindings. Metadata overrides do
  not relocate it; doctor does not inspect source files.
- Preserve doctor status/exit policy and top-level shape, with no new reads or
  source discovery. Invalid configuration does not claim a resolved root.
- Clarify source-root diagnostics and align current usage/release-guide pins.

## 0.15.0

- Add check --report with JSON/Markdown reproducibility metadata, retaining the
  unchanged combined v1/v2 result and plain command outputs.
- Identify exact cached metadata bytes with raw SHA256; distinguish readable
  malformed inputs, unreadable selected roles and absent implicit config.
- Add strict envelope schemas, actual published-0.14 output/schema compatibility
  fixtures, cache/mutation/error regressions and packed consumer checks.
- Reports remain local, non-atomic records; they do not retain input files,
  authenticate declarations or authorize actions.

## 0.14.0

- Add explicit --relations selection to check and run using the existing pure
  relationship evaluator. Attention/invalid results block command launch.
- Introduce combined-check v2 only when relationships are selected; preserve
  default v1 report bytes and the existing v1 schema.
- Cache selected relationship metadata, preserve independent section failures,
  and evaluate all run gates at the fresh final clock before spawn.
- Add published-0.13 output fixtures, shared schema loading, lifecycle/cache/
  cancellation regressions and packed multi-platform consumer checks.

## 0.13.0

- Add standalone requires/conflicts plans, reference-bound registries and reports.
- Capture every authored known endpoint project-wide without lifecycle filtering.
- Evaluate unknown/stale references before deterministic active-set edge checks.
- Report both endpoint details and no-active/no-applicable attention states.
- Reject self/duplicate/reverse-conflict edges and more than 256 entries.
- Preserve existing contracts, hashes, command policies and opt-in boundaries.

## 0.12.0

- Add opt-in review/source maintenance gates to run through explicit registry paths.
- Split shared preparation from synchronous evaluation without duplicating engines.
- Reevaluate at a final current clock after source I/O before maintained launch.
- Fail closed on newly eligible sources with missing observations, without extra reads.
- Preserve default run, standalone check, child argv/results and watchdog/signal limits.
- Report bounded maintenance diagnostics on stderr and never start blocked children.

## 0.11.0

- Add explicit combined check with mandatory content-aware, nonempty verification.
- Compose optional review and source checks only when their paths are supplied.
- Preserve independent results and invalid-over-attention status precedence.
- Cache resolved metadata reads and share one evaluation clock across sections.
- Add an independent report schema, safe rendering and honest pilot observation guidance.
- Preserve existing command outputs, hashes, contracts and enforcement policies.

## 0.10.0

- Add explicit local source binding plans, raw-byte source registries and source-check reports.
- Add source-record capture after deliberate review to stdout or exclusive new files.
- Reuse rule/project/profile/lifecycle semantics and flag stale references before source I/O.
- Report changed, missing, unreadable, unsafe and oversized files without exposing their contents.
- Enforce portable contained paths, symlink/special-file rejection, 10 MiB streamed limits and 256-entry contracts.
- Preserve existing canonical rule hashes and verify/run/review/doctor/lifecycle behavior without implicit source reads.

## 0.9.0

- Add independent review registries with rule owners, review windows and exact revision/hash references.
- Add review reports for missing, stale, future, overdue and orphan review metadata using existing active-rule selection.
- Add explicit review-record capture to stdout or exclusive new files after deliberate rule review.
- Share project/profile/path semantics without reading or refreshing handoff baselines.
- Publish registry/result schemas, synthetic fixtures and migration-free maintenance guidance.
- Keep old manifests, canonical hashes, verify/run and advisory lifecycle policy unchanged; review deadlines never deactivate constraints.

## 0.8.0

- Add run to verify current content-aware, nonempty constraints before starting an explicit command.
- Preserve config/profile/project/scope selection using the existing pure verifier.
- Require an explicit argv separator, pass arguments without an implicit shell, and inherit process streams/cwd/environment.
- Keep wrapper diagnostics on stderr and preserve child exit codes with direct-child signal forwarding.
- Refuse nonregular run inputs and bound stalled asynchronous preflight reads without limiting command runtime.
- Preserve existing verify, snapshot, setup, diff and lifecycle contracts; never refresh baselines automatically.

## 0.7.0

- Add explicit two-snapshot diff with added, removed, changed and unchanged counts.
- Compare content-aware unbound v2/v3 and bound v4 snapshots with strict scope/project matching.
- Show typed field differences when both snapshots retain content; preserve hash-only comparison.
- Add terminal-only guided setup with explicit project/environments and a real global rule.
- Preview exact new project-bound files and retained baselines before explicit adoption; refuse overwrites.
- Preserve existing verification, init, profile and lifecycle contracts without automatic migration.

## 0.6.0

- Add opt-in manifest v3/handoff v4 portable project binding with strict matching.
- Add config v2 named environment profiles selected only by explicit --profile.
- Add optional verification report wrappers with exact parsed-input/config byte digests.
- Add separately requested, bounded read-only Git worktree/commit/branch context.
- Share profile/binding semantics with doctor and the advisory Claude adapter.
- Preserve old unbound contracts and default outputs; no automatic migration or baseline refresh.

## 0.5.0

- Add read-only doctor diagnostics for project inputs, versions, paths and integrations.
- Add stdout-only hook-config for explicit, non-overwriting Claude SessionStart setup.
- Add a bounded local advisory lifecycle adapter using the existing verifier.
- Document host capabilities, local-package prerequisites and fresh critical-action checks.
- Preserve verify/snapshot/explain contracts; never automatically refresh baselines.

## 0.4.0

- Add manifest-only explain in text, JSON and Markdown using verifier lifecycle decisions.
- Add opt-in snapshot --include-content with strictly validated retained-content v3 handoffs.
- Show ordered field-level before/after changes for active CHANGED rules in v3 results.
- Add Markdown verification reports with scope/time, count, tracking, policies and findings.
- Preserve v1/v2 JSON contracts, default v2 snapshots and read-only verification.
- Escape untrusted Markdown structure/HTML and terminal formatting controls.

## 0.3.1

- Replace obsolete pre-publication onboarding instructions with registry usage.
- Document all commands, verification policies, and rule/policy exit semantics.
- Add a reproducible first-rule walkthrough with a passing snapshot and CHANGED failure.
- Record the research-backed development plan with priorities and acceptance gates.
- Keep verifier behavior and input/output contracts unchanged.

## 0.3.0

- Show the expected active-rule count in every text verification summary.
- Mark valid zero-rule checks as PASS (EMPTY), with an explicit scope/time notice.
- Add activeConstraintCount to v2 JSON while preserving legacy default JSON shape.
- Add opt-in --require-active with a global NO_ACTIVE_CONSTRAINTS finding and exit 1.

## 0.2.0

- Detect same-ID rule edits through revision and canonical SHA-256 references.
- Add v2 manifest/handoff schemas and CHANGED findings with expected/reported data.
- Add snapshot capture with exclusive new-file output and explicit scope/time.
- Preserve legacy v1 ID checks; add --require-content for explicit enforcement.
- Use v2 starters and content-aware agent/CI guidance with a reviewed migration path.

## 0.1.0

- Establish English contributor and coding-agent guidance and project policies.
- Add versioned local manifest and handoff contracts with strict validation.
- Verify missing, expired, revoked, superseded, out-of-scope, and unknown IDs.
- Provide text and JSON output, fixed-clock evaluation, and documented exit codes.
- Add reproducible failing/corrected demos and automated checks.
- Add a portable Claude Code/Codex skill and agent installation guidance.
- Escape terminal control characters in text diagnostics.
- Add project initialization, agent selection, managed instructions, dry-run preview,
  optional CI setup, project configuration, and packed npx onboarding checks.
