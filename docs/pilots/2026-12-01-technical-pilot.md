# Technical pilot: 2026-12-01

An automated technical observation of public Handoff Check 0.15.0 against one
explicitly authorized read-only project, identified here only as **Project A**.
This is not a human usability study or a completed multi-repository pilot.

## Scope and method

The pinned canonical npm package was invoked through npx with a fresh isolated
cache. Ordinary package metadata matched the previously reviewed release integrity.
The consumer PATH contained Node/npm/npx and system tools; Bun's absence was
independently checked.
A post-run probe of the same resolved runtime binaries reported Node.js 22.23.2
and npm 10.9.8; these versions were identified after the scenario runs.

Two temporary candidate constraints were manually selected from Project A's
existing written project requirements. These were not adopted application policy
or an authenticated human review. No relationship was invented or selected.
Metadata, records, cache, command markers and disposable copies stayed in temporary
storage outside the application. No application dependencies, builds, deployments,
hooks, source edits or commits were performed.

The observation covered eight logical scenarios and 16 CLI invocations with their
expected exit codes, including preparation, version and copy-control steps. These
counts describe scenarios and commands, not projects, users or feedback responses.

## Observed results

| Scenario                                                 | Observed result                                                                                                                                                              |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Empty active-set control                                 | Check needed attention, exit 1, with NO_ACTIVE_CONSTRAINTS.                                                                                                                  |
| Candidate default check                                  | Exit 0 with two active rules; two optional checks were not requested.                                                                                                        |
| Explicit review/source checks with report                | Exit 0 with three passed sections and absent config; independent Python raw-byte hashes matched metadata identities. No relationship was selected.                           |
| Explicit harmless command                                | Exit 0; its marker was created once outside the application.                                                                                                                 |
| Deliberately changed temporary candidate rule            | Check exited 1 with verification/review/sources attention; run exited 1 without a child marker. Original metadata was restored without refreshing saved candidate baselines. |
| Deliberately overdue review copy                         | Verification passed and review needed attention; run exited 1 without a marker. The original review registry was preserved.                                                  |
| Deliberately missing selected review registry            | Report exited 2 with an unreadable review identity and no hash; verification and sources still passed.                                                                       |
| Unrelated documentation edit in a disposable source copy | The unchanged copy passed first. Appending a pilot-only comment produced SOURCE_CHANGED and exit 1 while verification/review passed. The actual application was untouched.   |

The copied-document change exercised expected whole-file-hash sensitivity. It was
an injected control, not a naturally encountered application defect, semantic
interpretation or evidence of demand for section-level bindings. No CLI defect was
found in these observed cases; this does not prove general correctness.

## Preservation and disclosure boundary

Before/after application Git HEAD and full porcelain status matched. SHA256
comparisons matched for all 37 tracked files, and saved candidate baselines matched.
This establishes tracked-byte and observed Git-state preservation for these runs;
it does not establish ignored/untracked file-content forensics.

Private project identity, paths, rule/source content, owner data, raw reports and
individual or aggregate content hashes remain local. Only this sanitized account
is published.

## Interpretation and follow-up

No human interviews, installation-to-understanding measurement, time-savings or
satisfaction measurements, authenticated review/compliance, multi-environment
validation or five-repository validation were collected. No telemetry or external
recruiting messages were used.

Use the [pilot guide](../pilot-guide.md), [observation template](../pilot-observation-template.md)
and [sanitized feedback form](https://github.com/Larusajs/Handoff-Check/issues/new?template=pilot_feedback.yml)
for future observations. Clarify source roots when metadata is external; preserve
existing configurations rather than replacing them to run a pilot. Keep
section-level source bindings as a hypothesis until consented feedback establishes
unwanted noise beyond an injected comment control.

The next human gate is for consenting operators to interpret a failure and record
their method and observations before any claim of faster onboarding. Recruitment
has not been performed. Review version pins in external demos as a separate
follow-up; this documentation task does not modify or deploy another repository.
