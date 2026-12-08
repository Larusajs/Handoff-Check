# ADR 0018: standalone Git context continuity

Status: accepted for 0.18.0.

A controlled technical comparison found complementary signals: branch/commit/
linked-worktree changes alter Git context without changing documents, while
uncommitted document edits can change whole-file/explicit-section content without
changing Git context. The maintainer selected Git continuity first. This is not
human usability or demand evidence; section selectors remain a separate deferred
contract, not implied by a prototype used in the comparison.

Add context-record with required --output new-file and context-check with required
--context explicit-record. Both reuse existing content-aware, nonempty verification
at the current clock, with no CLI as-of bypass. No handoff/schema/hash migration,
snapshot refresh, automatic adoption, discovery or default check/run/hook/doctor
gate is introduced. Only a verified eligible capture attempt may exclusively create a new record file;
success/refusal emits a context-result with operation record. Check emits the same
independently versioned result with operation check. A refusal never emits a
fabricated record or changes the saved handoff. Evaluation/Git failure before
creation writes no output. After exclusive creation, write/close/cancellation
errors can leave an empty, partial or complete NEW file; inspect it before retrying.
Capture is not transactional and never automatically deletes an output.

Git describes the ACTUAL INVOCATION CWD repository, not the config directory.
Config selects inputs using existing selectors; metadata overrides never relocate
Git inspection. This deliberate local-root policy catches a wrong actual worktree
even with shared external inputs. Existing informational report.gitContext and
source/reference roots remain unchanged. Recorded paths are comparison data,
never execution cwd, command arguments or read targets.

The strict v1 record retains informational capturedAt, scope, optional exact
project/profile, exact same-read handoff SHA256, mandatory policy identifiers and
canonical worktree root/full HEAD object ID/full symbolic branch or detached null.
SHA1 and SHA256 repositories are supported. Local canonical paths are deliberately
nonportable and can disclose information; records are not authenticated evidence.

Unknown/invalid input is exit 2. Initial failed verification, including zero active
rules, is attention/exit 1 with the existing nested result and no Git subprocess
or record. A stale raw handoff/scope/profile binding is also attention and suppresses
Git reads. Exact project binding parity is required. A current binding compares
root/commit/branch independently; changed valid context is attention, identical
context plus current verified input is unchanged/exit 0. Git unavailable, bare,
unborn, malformed output, timeout or visible movement during collection is invalid
2 rather than fabricated context. Final synchronous verification at a fresh clock
after Git collection catches applicability changes during the asynchronous phase.
Such a final mismatch remains attention 1, retaining truthful Git observations:
check can show unchanged Git alongside failed verification, while record reports
observed context without claiming capture or creating a file.

The dedicated Git adapter uses fixed shell-false argv, trusted PATH Git,
--no-optional-locks, disabled fsmonitor/pager/prompts, and case-insensitive removal
of ambient GIT_* variables before restoring only hardening values. System/global
config is disabled; repository config remains data read by Git, so this is not
config-free execution or an authenticated executable. No status/diff/show, hooks,
filters, submodule recursion, network command or index write is requested.
Mandatory fixed --no-lazy-fetch and restored GIT_NO_LAZY_FETCH=1 suppress
on-demand promisor-object fetches during HEAD lookup. A missing object fails
invalid without invoking a remote helper. Unsupported Git versions fail invalid
without fallback; the old informational report helper is unchanged.
Paired root/commit/branch observations must match. Each child has a 2-second,
64 KiB output cap, with an 8-second aggregate Git-phase deadline and cancellation.
OS calls may still stall; eventual results after cancellation cannot be success.

New-command regular config/manifest/handoff reads are capped at inclusive 10 MiB
each, and record reads/formatted output at 1 MiB, including growth checks and cached
same-path reads. Existing commands' bounds do not change. The pure composition
accepts an existing VerificationResult, explicit time/binding and supplied Git
observations; filesystem/process I/O stays in the CLI adapter.

No dirty/index/content state is recorded. Staged/unstaged/untracked/ignored edits,
arbitrary document sections and changes between identical restored tuples remain
outside coverage. Same bytes and tuple can replay; before/after reads do not
prevent ABA or make observation atomic. These records grant no permission and
prove neither semantic consistency nor agent compliance. Deliberate recapture
requires review, never an automatic way to clear findings.
