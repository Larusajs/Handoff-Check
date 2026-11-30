# ADR 0015: opt-in combined-check reproducibility reports

Status: accepted for 0.15.0.

The concrete gap is identifying exact metadata bytes consumed by a shared combined
check. Add --report for check with JSON or Markdown, preserving plain v1/v2
results and all existing verification reports. No new policy or engine is added.

A separate combined-check-report v1 envelope contains packageVersion, inputs,
unchanged result and a limits notice. Required input roles are config, manifest
and handoff; optional review/source/relationship roles appear only when selected.
Identities use resolved absolute pathnames and exact consumed raw-byte SHA256.

Read identities include a digest even for readable malformed metadata. Unreadable
identities never invent a digest. Only an absent implicit default config may use
absent; explicit missing config remains a common error without a report.
Common invalid inputs still produce stderr-only exit 2. Selected invalid roles
retain independent nested results and stdout envelope exit 2.

Collect identities through existing cached reads and independently parsed roles.
Reuse loadConfig's existing same-read digest to avoid an additional config hash;
share identities for identical resolved paths, including failed reads. No extra
read, stat, realpath, Git, source observation, parsing or time selection occurs.
No-report preparation and run remain unchanged.

The strict combined-report.v1 schema references existing unmodified combined schemas;
canonical resources are registered once. The schema enforces selected-role identity presence, v2 relationship identity
correspondence and read identities for passed/attention sections.
Runtime remains responsible for semantic truth, counts and context equality.

Reports are local non-atomic reproducibility records, not authentication,
authorization, compliance evidence or a replay guarantee. Paths/hashes/retained
nested content may be sensitive. Output is stdout only; shell redirection can
truncate inputs independently, so documentation forbids redirecting onto inputs.
No implicit discovery, baseline capture/refresh or report files are introduced.
