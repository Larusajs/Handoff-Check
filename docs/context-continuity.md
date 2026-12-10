# Explicit Git context continuity

Use these standalone commands when a reviewed handoff should be compared with
the repository where the CLI is actually invoked:

```sh
npx handoff-check@0.20.0 context-record --profile stage --output context.next.json --format json
npx handoff-check@0.20.0 context-check --profile stage --context context.next.json --format json
```

Choose an existing profile, or use the ordinary config/scope/input selectors.
Both commands require a content-aware saved handoff and at least one active rule.
They use the current clock; --as-of and policy bypasses are rejected. Never refresh
the handoff or recapture context automatically to clear findings. Review and adopt
a new record deliberately after resolving a legitimate change.

Capture requires --output and exclusively creates a NEW file. Stdout is a result
acknowledgment, not the record. Check requires --context; nothing is discovered
automatically. Text, JSON and Markdown results are available. Existing verify,
check, run, doctor and lifecycle commands do not load these records or gain a gate.
The informational --report --git-context feature remains independent.

## What is compared

The record binds exact raw handoff bytes (SHA-256), scope, optional explicit
profile/project identity, and mandatory content/nonempty policies to a canonical
local worktree root, full HEAD commit ID and full symbolic branch (null when
detached). SHA-1 and SHA-256 Git repositories are supported. Formatting-only
handoff edits change the binding. Exact project identity parity is required.

Git always describes the ACTUAL INVOCATION CWD repository. Config paths select
metadata using existing rules; an external config never relocates Git inspection.
Invoking in a subdirectory canonicalizes to its worktree root. Two linked worktrees
at the same commit remain distinct roots. Record paths are comparison data and
are never used as commands, read targets or execution directories.

Exit 0 means captured (record) or unchanged (check), with current nonempty content
verification. Exit 1 means attention: failed verification, changed raw handoff,
scope/profile, root, commit or branch. Exit 2 means invalid input or collection/
output failure, including unavailable Git, nonrepository, bare/unborn repository,
malformed output, timeout or visible movement between paired observations.

Initial verification failure or stale binding suppresses Git subprocesses and
record creation. JSON retains the existing verifier result independently from
binding and Git findings. Verification is repeated at a fresh clock after Git:
expiry during collection can produce attention with unchanged observed Git.
A refused record can report observed context without claiming capture.

## Limits and privacy

The adapter runs fixed shell-free, read-only Git queries with ambient GIT_*
variables scrubbed case-insensitively. System/global configuration, fsmonitor,
pager, prompts and optional locks are disabled. Repository config is still read
as data, and PATH selects the Git executable. It requests no status/diff/show,
hooks, filters, submodule recursion, network operation or index write.
Mandatory --no-lazy-fetch (also GIT_NO_LAZY_FETCH=1) prevents missing promisor
objects from triggering on-demand remote-helper fetches. Git versions without
this option fail invalid with exit 2; there is no weaker fallback.

Each subprocess has a 2-second timeout and combined 64 KiB stdout/stderr cap;
the Git phase has an 8-second aggregate deadline and cancellation. These are
process guards, not an end-to-end wall-clock promise: operating-system filesystem
calls can stall. A result returning after cancellation cannot pass.

New-command config, manifest and handoff reads allow inclusive 10 MiB per file;
record reads and each formatted output allow inclusive 1 MiB. Readers reject
nonregular files and check growth. Parsed bytes and digests share the same cached
read. Existing commands retain their previous limits.

Evaluation, Git or formatting failure before creation writes no record. Once
exclusive creation succeeds, write/close/cancellation failure can leave an empty,
partial or complete NEW file. Inspect the reported file before retrying; capture
is not transactional and never automatically deletes it.

Records/results disclose local absolute paths, branch names, commit IDs and
metadata identities. Review before sharing. They are unauthenticated, nonportable
local comparisons, not authorization or proof of compliance. Dirty/staged/
unstaged/untracked/ignored content is outside coverage. Identical restored tuples
can replay; paired reads do not prevent intervening ABA changes or provide atomic
history. Whole-file source checks remain separate; section selectors are deferred.

See [the reproducible example](../examples/context-continuity/README.md),
[the technical comparison](pilots/2026-12-08-continuity-comparison.md),
[ADR 0018](decisions/0018-git-context-continuity.md), and the strict
[record](../schemas/context-record.v1.schema.json) and
[result](../schemas/context-result.v1.schema.json) schemas.
