# Architecture

Standalone review-plan reuses the pure review result unchanged, then selects
current active review deadlines in an explicit UTC horizon. CLI selectors match
review and never read handoffs. Existing maintenance gates and schemas remain
unchanged. See ADR 0020.

Explicit diff --summary projects the existing pure snapshot diff into an
allowlisted aggregate contract. It exposes counts and fixed field names only;
CLI errors suppress input-derived diagnostics in this mode. Existing detailed
diff/verification contracts remain unchanged. See ADR 0019.

Handoff Check compares declared handoff IDs against a reviewed local manifest for
one scope at one instant. It complements task summaries rather than generating or
interpreting them.

The CLI owns argument parsing, local file I/O, clock capture, rendering, and exit
codes. Validation rejects malformed contracts before verification begins. The
pure core receives validated objects, an explicit scope, and an explicit time.

Explain uses the same lifecycle classifier as verification, without consuming a
handoff. Optional v3 snapshots retain validated old content for field-level diffs;
default snapshots remain v2. Pure renderers provide text and Markdown output.
See decisions/0004-explainable-verification.md for contracts and compatibility.

No verification operation writes inputs, accesses a network, calls a model,
executes source references, or reads agent transcripts. Output order must be
independent of manifest and handoff ordering.

Bound input formats compare explicit project IDs in the pure core. Config v2
profiles are selected explicitly in the CLI and shared with doctor/lifecycle.
Optional report metadata hashes the SAME byte reads used to parse inputs/config.
Git subprocesses are fixed-argument, read-only, bounded and separately opt-in for
reports; the verifier itself never reads Git. See ADR 0006 for non-atomicity and
authentication limits.

Doctor inspects local inputs/integration metadata without executing host commands.
The bounded Claude lifecycle adapter reads an event envelope and explicit config,
then calls the same verifier. Hook-config prints a mergeable snippet, never writes
host settings. Advisory host transport success is distinct from verification.
See decisions/0005-local-diagnostics-and-lifecycle.md.

Diff compares two validated saved handoffs without config, manifest, clock or
lifecycle inference. Setup authors new bound files from explicit answers using
the existing parsers and snapshot core, previews exact bytes, and creates files
exclusively only after adoption. Existing init remains stable. See ADR 0007.

Run is an opt-in CLI process adapter: it reads regular local inputs through the
same selectors/parsers, requires current-clock content/nonempty verification,
then spawns explicit argv with shell false only on success. Child stdio/cwd/env
are inherited and exit codes preserved. It never expands the pure verifier into
an execution engine. See ADR 0008 for cancellation, time-of-check/time-of-use and
platform limits; the supplied program's side effects are outside verification.

Review maintenance is independent of verification. A strict separate registry
binds ownership/deadlines to existing rule references; review reuses explain's
active selection and never modifies applicability. Review-record explicitly
captures selected active references without merging or refreshing handoffs.
Verify and default run, lifecycle and doctor do not load the registry. Explicit
check/run maintenance selection can load it. See ADRs 0009, 0011 and 0012.

Source inspection is another explicit adapter. Pure source selection/checking
accepts CLI-supplied observations; only the filesystem adapter resolves declared
local bindings and streams bounded raw-byte hashes. Independent plan/registry/
result schemas preserve existing rule hashes and policy. Default commands do not
read these files. See ADR 0010 for path, byte, race and OS/platform limits.

Exit codes: 0 for verified IDs, 1 for rule mismatches, 2 for invalid input or an
unreadable input file. JSON output is intended for agent adapters and automation.

Combined check composes the existing pure engines with shared validated common
inputs and one clock. Its CLI caches resolved metadata reads but validates every
selected role independently. Optional failures remain report sections, while common
input failures use normal CLI errors. No execution or input writes are added.
See ADR 0011 for result and error boundaries. Opt-in check reports add exact raw
metadata identities through the same cached reads (including readable invalid
roles), never by reopening files. Config reuses its existing same-read digest.
A separate envelope retains the unchanged combined result; see ADR 0015.

Maintained run explicitly selects optional registry/source gates. Shared preparation
reads/parses metadata and observes eligible source paths once. Synchronous evaluation
reuses existing engines without I/O at the final pre-launch clock; standalone check
uses its original selection clock. Missing newly eligible observations fail closed.
No-flags run retains its prior path and diagnostics. See ADR 0012 for timing limits.

See decisions/0001-constraint-lifecycle.md for lifecycle and scope semantics.

Standalone relationship evaluation consumes explicit reference-bound edges and
reuses explain's active set. Capture is project-wide; unknown/stale endpoint
references precede activity. Separate CLI adapters own regular metadata reads and
exclusive record outputs. Existing engines never implicitly load relationships.
Check/run can explicitly select the same relationship evaluator through prepared
metadata; only that selection emits check v2 or adds the command gate. See ADR
0014 for compatibility and final-clock behavior, and ADR 0013 for standalone
counts, hypotheses and non-inference boundaries.

Standalone reference checks reuse explain and current revision/hash references.
Pure selection suppresses target I/O for unknown/stale/inactive declarations; the
CLI observes only eligible explicit local targets and caches exact paths. File
presence uses zero content reads, directories are not enumerated, and package
script definitions use bounded JSON without execution. Partial coverage is
explicit, with no default check/run/hook integration. See ADR 0017.

Standalone context continuity composes the existing verifier result with explicit
binding and Git observations. The dedicated CLI adapter hashes the same cached
handoff bytes it parses, collects paired bounded Git tuples from actual invocation
cwd, then re-evaluates verification at a fresh clock. Initial verification failure
or stale binding suppresses Git. Git state and final verification remain independent
result sections. Capture exclusively creates a new file; late write/close/cancel
failure can leave partial output. No default gate, dirty-content inspection or
second verifier is introduced. See ADR 0018 and context-continuity.md.
