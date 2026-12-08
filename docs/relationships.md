# Explicit rule relationships

This standalone feature is a maintainer-authorized roadmap hypothesis, not evidence
of pilot demand. It checks explicitly authored requires/conflicts declarations,
without interpreting prose or changing enforcement.

## Author and capture deliberately

A separate plan names edges and endpoint IDs:

```json
{
  "schemaVersion": 1,
  "projectId": "your-project",
  "relations": [{ "id": "R-1", "kind": "requires", "from": "A", "to": "B" }]
}
```

After reviewing that declaration:

```sh
npx handoff-check@0.18.0 relations-record --config .handoff-check.json --relations plan.json --output relationships.next.json
```

Every endpoint must exist anywhere in the manifest. Capture is project-wide:
inactive and out-of-scope endpoints are included. There is no --scope option.
An optional profile selects manifest/project configuration only. Exact current
RuleReference endpoints (id, revision, canonical contentHash) and informational
capturedAt are recorded, not full rule text. Existing canonical hashes stay unchanged.

Without --output, record JSON goes to stdout. With it, exclusive creation requires
a new file with an existing parent. Existing files/directories/symlink leaves fail.
An I/O failure can leave a partial new output; inspect before retrying. Shell
redirection can truncate inputs independently: never redirect onto an input.
No overwrite, merge, adoption, refresh or missing-directory creation occurs.
An empty plan may create an empty record, but provides no checked edge coverage.

## Evaluate explicitly

```sh
npx handoff-check@0.18.0 relations --profile stage --relations relationships.next.json --format json
npx handoff-check@0.18.0 relations --profile stage --relations relationships.next.json --format markdown
```

The metadata path is explicit and cwd-relative. Configured manifest paths resolve
from the config directory; explicit --constraints resolves from cwd. Profiles
reject scope/manifest overrides. Bound config/manifest/metadata IDs must match;
unbound manifests require unbound relationship metadata. Handoffs and source files
are never read. Metadata uses regular-file readers (regular-file symlinks work).
Resolved metadata reads are cached, with each role independently parsed.

Both commands support --as-of for reproducibility; otherwise capture one current
clock after metadata reads. Capture time does not authenticate review/history.
Relations supports text, JSON and Markdown; record is always JSON with text/JSON
saved-file acknowledgement.

| Edge status       | Meaning                                                               |
| ----------------- | --------------------------------------------------------------------- |
| UNKNOWN_ENDPOINT  | Either saved ID is absent from the manifest.                          |
| STALE_ENDPOINT    | Either known revision/hash differs, including regressions.            |
| REQUIRES_INACTIVE | From is active, but required to is inactive.                          |
| CONFLICT          | Both conflicting endpoints are active.                                |
| SATISFIED         | Applicable requires has both active, or conflicts exactly one active. |
| NOT_APPLICABLE    | Requires from inactive, or conflicts both inactive.                   |

Unknown takes precedence over stale, and stale over applicability. Both endpoint
details remain visible: recorded/current references, reference status and explain
decision/reason. Known stale endpoints still show expected references. Applicability
uses existing scope/global/lifecycle boundaries. Requires is directed; conflicts
is symmetric. Replacements are not followed; no transitive propagation occurs.

Each unknown/stale/violation emits one primary edge finding. Zero active rules adds
NO_ACTIVE_CONSTRAINTS; otherwise zero applicable adds NO_APPLICABLE_RELATIONS.
Globals have no fabricated edge ID and retain reference findings. Ordering is
deterministic by edge ID. Counts satisfy:

- applicable = satisfied + violated;
- registry entries = applicable + ignored + invalid-reference edges.

Exit **0** means satisfied with applicable edges and no findings; **1** means
attention, including empty/no-applicable registries; **2** means invalid invocation,
metadata, binding or unreadable input. Invalid diagnostics are bounded and escaped.
Reports are on stdout and invalid errors on stderr.

## Contracts and limits

Separate [plan](../schemas/relations-plan.v1.schema.json),
[registry](../schemas/relations-registry.v1.schema.json) and
[result](../schemas/relations-result.v1.schema.json) schemas are versioned.
Unknown fields, malformed references/timestamps, unsafe revisions and more than
256 edges fail. Self edges and duplicate IDs/tuples fail. Reverse conflicts are
duplicates for uniqueness; authored orientation remains intact. Reverse requires,
mixed kinds on one pair and cycles are valid without further inference.
Runtime enforces tuple uniqueness, calendar dates, reference equality, project
agreement, activity truth and aggregate counts beyond schema shape checks.

These are unauthenticated local declarations, not semantic consistency,
authorization or proof of agent behavior. Reads are non-atomic. Metadata can reveal
IDs and hashes; review before sharing. No network/model/Git/transcript/contact or
source-reference inspection occurs. Verify/hooks never load relationship metadata.
Check/run load it only with explicit --relations; no command silently gains a gate.

## Explicit combined checks and command gates

With an existing reviewed handoff and registry:

```sh
npx handoff-check@0.18.0 check --profile stage --relations relationships.next.json --format json
npx handoff-check@0.18.0 run --profile stage --relations relationships.next.json -- node scripts/preflight.js
```

Relationship-only selection still verifies content and requires a nonempty active
set. Check emits combined-check v2 with four sections; verification and relationships
are requested, while review/sources stay not-requested unless selected. Without
--relations, check retains the exact three-section v1 report. See [combined
reports and schema loading](combined-check.md).

Run blocks on relationship attention (exit 1) or invalid selected metadata (exit 2),
which dominates attention. It reevaluates all selected checks at a fresh final
clock after source I/O. An expired required target therefore blocks even if
verification passes. Empty/no-applicable registries, unknown/stale endpoints and
conflicts also block. Missing/malformed/foreign relationship metadata is an
independent invalid section in check and blocks run without launching a child.
Registry paths resolve from cwd; no record is captured, updated or inferred.
The same five-second watchdog and cancellation cover relationship metadata reads.
The --relations argument after run's -- boundary belongs literally to the child.
See [command limits](verified-commands.md); reads and launch remain non-atomic.

## Synthetic example

```sh
npx handoff-check@0.18.0 relations --config examples/relationships/config.json --profile stage --relations examples/relationships/registry.json --as-of 2026-11-30T08:00:00Z --format json
```

Expect satisfied/exit 0. At 2026-12-01T08:00:00Z, B expires exactly and A requires
inactive B, producing attention. Editing B's description in a disposable copy
instead yields STALE_ENDPOINT first. The fixture has no handoff.
