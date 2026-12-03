# ADR 0017: explicit local reference existence checks

Status: accepted for 0.17.0.

Add standalone refs-record and refs-check commands as an authorized roadmap
hypothesis, without claiming measured demand. Plans explicitly name unique check
IDs, rule IDs, typed file/directory/package-script targets and portable local
paths. Registry capture binds reviewed intent to current rule revision/hash
project-wide, with informational capturedAt and exact optional project parity.
Capture never reads targets, merges records, adopts files or refreshes handoffs.

Evaluation uses explain's scope/time classifier. Unknown rule references precede
stale references, which precede inactivity; none cause target I/O. Current inactive
checks are ignored. Multiple targets per rule are allowed; duplicate check IDs or
rule/kind/path/script tuples are invalid. At most 256 declarations are accepted.
Coverage is explicitly a subset: uncovered active rules are counted, not failed.
No active rules or no eligible checks needs attention. JSON/text/Markdown expose
coverage counts and the partial-coverage notice; success never asserts that every
reference in every active rule was checked.

CLI-only observations resolve paths below the canonical config-directory root,
using the existing portable sourcePath grammar and rejecting descendant symlinks
and special files. File presence requires an open-readable regular file with
identity checks, without reading contents. Directory presence checks type and
identity without enumeration or a readability claim. Root symlinks may resolve
to the explicitly selected root; there is no parent/Git discovery.

Package-script targets must name a package.json file. Reads are regular/nonblocking/
no-follow where supported, capped at an inclusive 1 MiB with growth checks. Cache
observations/JSON by exact portable path, including failures. Plan/registry bytes
also have an inclusive 1 MiB cap. Script names are exact valid Unicode strings of
1..256 code points without controls, with no trimming or command grammar. Require
an own property on an object-valued scripts field and a string value containing a
non-whitespace character. Names such as constructor and `__proto__` are ordinary
literal keys. Do not execute scripts, validate their meaning/safety, inspect
dependencies/workspaces/environment or persist script definitions in records, render them in reports or hash them.
Bounded parsed JSON is cached temporarily in memory during the invocation.

Malformed metadata/configuration is invalid/exit 2. Unknown/stale references and
target missing/type/unreadable/unsafe/oversize/invalid-JSON/script failures are
attention/exit 1; satisfied eligible subset is exit 0. Pure engines receive explicit
time and supplied observations; filesystem access stays in the CLI adapter.
No default check/run/hook/doctor policy changes, implicit discovery, prose
extraction, source fetches, model/transcript access or command execution are added.

These are current unauthenticated observations, not permission, semantic
consistency, a race-free sandbox or an atomic historical snapshot. Concurrent
changes, hard links, platform behavior and stuck OS calls remain limitations.
Byte limits do not guarantee an end-to-end wall-clock deadline.

Capture also rejects a formatted registry exceeding 1 MiB before stdout or file
creation, so a valid plan cannot silently produce an unreadable registry. Split
the explicit subset deliberately when the output would exceed this bound.
