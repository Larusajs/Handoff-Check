# Technical comparison and read-only smoke: 2026-12-08

This is an automated technical observation using one previously authorized
read-only application, identified only as **Project A**, plus disposable local
controls. It is not a human usability study, evidence of demand, or a completed
multi-repository pilot.

## Controlled comparison

An existing documentation file was copied into a disposable local Git repository.
A prototype selected one explicitly identified level-two heading and its section
bytes. It compared a root/commit/branch tuple, whole-file bytes, and that section.
The prototype does not define production Markdown selector or normalization rules.

| Controlled scenario                           | Git tuple changed | Whole file changed | Selected section changed |
| --------------------------------------------- | ----------------- | ------------------ | ------------------------ |
| Unchanged control                             | No                | No                 | No                       |
| Same commit, another branch                   | Yes               | No                 | No                       |
| Another commit, unchanged document            | Yes               | No                 | No                       |
| Another linked worktree, unchanged document   | Yes               | No                 | No                       |
| Uncommitted edit outside the selected section | No                | Yes                | No                       |
| Uncommitted edit inside the selected section  | No                | Yes                | Yes                      |

All deliberate changes occurred in disposable copies. These six scenarios show
complementary coverage, not that one approach is generally better. In particular,
root/commit/branch equality does not detect uncommitted document edits. The
linked-worktree control also used a different branch; it does not isolate root
identity as the sole changed field.

The maintainer chose Git continuity for 0.18 as a scoped product decision.
Section-aware source bindings remain a separate hypothesis requiring explicit
selector, duplicate/missing-heading and byte-normalization semantics. An injected
unrelated edit is not evidence of unwanted noise in actual human use.

## Early implementation smoke

An immutable pre-release 0.18.0 archive was installed outside Project A. Four CLI
invocations used Node/npm/npx with an isolated cache and a PATH verified to exclude
Bun: snapshot, context-record, context-check, and a context-check from a disposable
foreign repository. Configuration, manifest, handoff and context record were all
temporary files outside the application. One synthetic constraint was used solely
as a technical control; it was not adopted application policy or an authenticated
review of the application's requirements.

Snapshot and capture succeeded, unchanged context passed, and the foreign-repository
control returned attention with WORKTREE_CHANGED. The same external configuration
was selected in both repositories, exercising invocation-root semantics.

This four-command smoke is distinct from the six comparison scenarios. Package
installation, Git setup and preservation probes are preparation steps, not extra
participants or additional CLI scenarios. The archive was an early implementation
candidate; final source, platform and publication acceptance are separate gates.

## Preservation and limits

Before/after comparisons matched all 37 tracked application file hashes, Git HEAD
and full porcelain status for both observations. Temporary config/manifest/handoff
bytes and the saved context record were preserved after checking. No application
source edits, dependency installation, build, deployment, commits or hook setup
were performed. This establishes tracked-byte and observed HEAD/status preservation;
it is not ignored/untracked-content or Git-internals forensics.

Private project identity, paths, source text, individual hashes and raw reports
remain local. No telemetry, external recruitment, human failure interpretation,
time-savings measurement or behavioral-compliance validation was collected.
Restoring the same handoff bytes and Git tuple can replay a context record.
Neither the comparison nor the smoke establishes authentication, authorization,
atomicity, dirty/index-content coverage or future agent behavior.
