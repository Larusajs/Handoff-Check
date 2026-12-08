# Explicit local reference checks

Use refs-check only for a reviewed, explicitly selected registry. It checks typed
local file/directory presence and literal package.json script-name definitions.
It does not extract references from rule prose, manifest.source or task text.
It never executes scripts or changes default verify/check/run/hook/doctor policy.

Write a version 1 plan after reviewing the intended rule/targets:

```json
{
  "schemaVersion": 1,
  "checks": [
    {
      "id": "policy-file",
      "ruleId": "REVIEW",
      "kind": "file",
      "path": "docs/policy.md"
    },
    {
      "id": "docs-dir",
      "ruleId": "REVIEW",
      "kind": "directory",
      "path": "docs"
    },
    {
      "id": "test-name",
      "ruleId": "REVIEW",
      "kind": "package-script",
      "path": "package.json",
      "script": "test"
    }
  ]
}
```

```sh
npx handoff-check@0.18.0 refs-record --refs refs-plan.json --output refs-registry.json
npx handoff-check@0.18.0 refs-check --refs refs-registry.json --profile staging --format json
```

The profile is an example: select the intended configured profile, or use an
explicit scope/config. Metadata paths and output are cwd-relative; targets resolve
below the config directory, or cwd when implicit config is absent. Metadata
overrides never relocate the target root. No parent/Git root discovery occurs.
Refs-record binds intent to the current manifest's rule revision/hash project-wide,
including inactive rules; it does not read targets. It creates a new file or emits
JSON stdout. Review before deliberate adoption; never refresh records to clear
stale findings. Existing outputs are refused. No handoff is read or refreshed.

Refs-check reuses the same active scope/time classifier as verify. Unknown rules
precede stale references, then current inactive checks are ignored. All these
checks suppress target I/O. Project-bound manifests and reference metadata must
have exactly matching project IDs; unbound and bound records cannot mix.

**Coverage is an explicit subset.** Multiple checks can cover one active rule;
coverage counts distinct eligible rules, including failed targets. Uncovered
active rules are counted but do not fail this opt-in subset. Even when all active
rules have declarations, this cannot establish that every reference in their
prose was checked. JSON/text/Markdown expose declared/eligible/passed/ignored/
invalid-reference counts and active/covered/uncovered rule counts. No active
rules or zero eligible checks needs attention, never an empty success.

- Exit 0: every eligible declared target passed and no invalid rule references.
- Exit 1: target/reference attention or no active/eligible coverage.
- Exit 2: invalid invocation, configuration, metadata contract or unreadable metadata.

File presence means an open-readable regular file was observed, without reading
its content. Directory presence means directory type/identity was observed, with
no enumeration or readability claim. Descendant symlinks and special files are
rejected. Root symlinks can resolve to the explicitly selected root. Paths use the
existing portable relative source grammar: no URLs, absolute paths, traversal,
globs, platform aliases, reserved components or control characters.

Package-script paths must end in package.json. Read at most an inclusive 1 MiB,
checking growth, and parse JSON once per exact path, caching failures too. Shared
file and script checks keep regular-file presence separate from JSON validity or
size. A scripts field must be an object with an own literal name property whose
value is a string containing a non-whitespace character. Names preserve exact
case, Unicode and leading/trailing spaces; 1..256 code points without controls or
invalid Unicode. Own constructor/toString/`__proto__` names are ordinary keys.
This checks name/definition presence, not command validity, executable availability,
safety or package-manager behavior. Script definitions are never persisted in records, rendered in reports or hashed;
bounded parsed JSON is cached temporarily in memory during the invocation. No environment expansion, workspace/dependency/lockfile scanning occurs.

Malformed target package JSON/root/scripts is PACKAGE_INVALID attention; absent
scripts/name is SCRIPT_MISSING, and an empty/non-string own definition is
SCRIPT_INVALID. Other outcomes distinguish MISSING, WRONG_TYPE, UNREADABLE,
UNSAFE and TOO_LARGE. Plan/registry raw JSON also has an inclusive 1 MiB limit;
each supports at most 256 declarations. Unique IDs and rule/kind/path/script tuples
are required, while multiple targets for one rule are allowed.

Observations are current, unauthenticated and non-atomic. Concurrent replacement,
hard links, platform permissions and stuck OS calls remain limitations; byte
bounds are not wall-clock deadlines or a sandbox. An explicit --as-of selects
rule applicability, not historical filesystem state. These checks do not grant
permission or establish semantic consistency or behavioral compliance.

See [ADR 0017](decisions/0017-explicit-reference-checks.md), the independent
[plan](../schemas/refs-plan.v1.schema.json),
[registry](../schemas/refs-registry.v1.schema.json) and
[result](../schemas/refs-result.v1.schema.json) contracts, and the synthetic
[example](../examples/reference-checks/README.md).

Capture also rejects a formatted registry exceeding 1 MiB before stdout or file
creation, so a valid plan cannot silently produce an unreadable registry. Split
the explicit subset deliberately when the output would exceed this bound.
