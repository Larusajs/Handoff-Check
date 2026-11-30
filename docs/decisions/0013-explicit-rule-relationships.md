# ADR 0013: explicitly declared rule relationships

Status: accepted for 0.13.0.

Standalone requires/conflicts declarations are a maintainer-authorized roadmap
hypothesis, not demonstrated pilot demand. Separate v1 plans contain ID endpoints;
registries bind both endpoints to existing revision/hash references and an
informational capturedAt. Existing formats, hashes and enforcement are unchanged.

Capture validates every explicit endpoint project-wide, including inactive and
out-of-scope rules. No lifecycle filter, merge, adoption or automatic refresh.
Output is stdout JSON or exclusive new-file creation.

Evaluation reuses explain. Unknown references precede stale references, which
precede applicability. Requires applies when from is active and needs active to.
Conflicts applies when either is active and violates only with both active.
Both endpoint details remain visible. Replacements are not followed and there is
no graph/prose inference. Self edges and duplicate IDs/tuples fail; reversed
conflicts are duplicates for uniqueness only, preserving authored orientation.
Reversed requires, mixed kinds and cycles are allowed. Metadata is capped at 256.

Results independently report applicable/satisfied/violated/ignored/invalid-reference
counts. Empty/no-active/no-applicable checks need attention, never coverage claims.
Schemas validate structural shapes; runtime also enforces tuple uniqueness, calendar
dates, reference equality, activity truth, project binding and aggregate counts.

These unauthenticated local declarations do not establish semantic consistency,
permission or behavior. Existing verify/check/run/hooks do not load relationships;
later integration requires a deliberate versioned design. No source fetch,
model/Git/transcript reads, child execution or autonomous manifest edit occurs.
