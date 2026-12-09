# ADR 0019: Explicit aggregate snapshot diff summaries

Status: accepted for 0.19.

The next roadmap priority is baseline review and deliberately limited public
reports. Detailed diffs can contain private descriptions, source references and
identifiers. This feature is a maintainer-selected hypothesis, not measured demand.

`diff --summary` compares the same validated snapshots using the existing pure
diff engine, then constructs a separate allowlisted aggregate contract. It emits
counts of added, removed, changed and unchanged declarations. For changed rules,
it counts retained-detail availability and changes by fixed contract field names.
No per-rule rows or pseudonyms are emitted, avoiding identity/order correlations.
Hash-only comparisons report unavailable details rather than inventing old text.

The separate `diff-summary.v1.schema.json` contract uses kind
`snapshot-diff-summary`. Default diff output and exit codes remain unchanged:
0 unchanged, 1 different, 2 invalid. Text, JSON and Markdown are supported.
When the summary flag is present, CLI errors use a fixed diagnostic rather than
input-derived paths, keys or values, including argument-parse errors. Detailed
errors remain available by explicitly running without the flag locally.

Counts, status and fixed field names disclose structural information. This is
data minimization, not guaranteed anonymization or secret detection. Users must
review even aggregate reports before sharing. The shell, runtime failures outside
the CLI catch boundary and external tools are outside this output contract.
No output is saved automatically; shell redirects can overwrite files and must
never target inputs. Inputs are not adopted, modified, fetched or authenticated.
The summary does not establish lifecycle applicability, verification, approval,
behavioral compliance or why a rule entered/left the snapshots.
