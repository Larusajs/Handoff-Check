# Share an aggregate baseline comparison

Use two already saved content-aware snapshots with matching scope and project
binding. Review detailed differences locally first:

```sh
npx handoff-check@0.19.0 diff --before saved.json --after proposed.json
npx handoff-check@0.19.0 diff --before saved.json --after proposed.json --summary --format markdown
```

The second command emits only aggregate counts and fixed field names. JSON and
text are also supported. No rule identifiers, descriptions, source references,
hashes, revisions, project/scope values, paths, task text or capture timestamps
are included. Revision _changes_ are counted without exposing revision values.
Added/removed rules are counted without inferring their cause or lifecycle.

Retained details are available only when both snapshots retain rule content.
Hash-only changes still count as changed, with details explicitly unavailable.
Field counts count changed rules, not occurrences or lines of text.

Exit codes remain 0 unchanged, 1 different and 2 invalid. Summary-mode errors
omit input-derived diagnostics. Run without `--summary` locally to investigate.
This flag is diff-only and leaves ordinary detailed reports unchanged.

Review output before sharing: counts/status/field names still reveal structure.
This is not automatic secret scanning or guaranteed anonymity. Snapshot comparison
does not verify current rules or approve a baseline. Check the saved handoff before
resuming work; deliberately adopt reviewed changes separately.

The command never writes inputs or saves a report. If redirecting output, choose
a new destination distinct from every input; the shell may truncate files before
the CLI starts. See [ADR 0019](decisions/0019-aggregate-diff-summary.md) and the
[JSON contract](../schemas/diff-summary.v1.schema.json).
