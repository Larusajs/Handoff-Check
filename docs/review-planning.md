# Plan reviews before they become overdue

After recording deliberately reviewed rule ownership/deadlines, list reviews due
over the next seven days:

```sh
npx handoff-check@0.20.0 review-plan --profile stage --registry rules.review.json
npx handoff-check@0.20.0 review-plan --profile stage --registry rules.review.json --within-days 14 --format markdown
```

Select an existing profile, or pass an explicit scope and manifest using the same
selectors as `review`. The registry is always explicit; no conventional filename
is discovered. The handoff is never read. JSON/text/Markdown are supported.

The default clock is the current UTC instant. `--as-of <UTC>` supports reproducible
planning. A day is exactly 24 elapsed hours, not a local calendar/business day.
`--within-days` accepts canonical integers 1..365 (no leading zeros or fractions).
The window includes its exact end, but not its start: a review due exactly at the
evaluation clock is already overdue and stays in the embedded review findings.

Upcoming entries are active selected/global rules with matching revision/hash,
nonfuture review time and a future review deadline within the window. They are
ordered by deadline, then ID. Stale, missing, future and overdue metadata never
appears as an upcoming valid review. Unknown registry IDs remain attention;
known inactive rules are ignored. This is current applicability, not a forecast
of constraints that may change during the window.

JSON uses the separate `review-plan` v1 contract with `dueSoonCount`, `laterCount`,
`windowEnd`, `dueSoon` and the unchanged nested `review` result. Later means
current active reviews with deadlines after the window. It does not count invalid
or inactive records. A due-soon record remains CURRENT in ordinary review.

- Exit 0: no upcoming current reviews and no existing review attention.
- Exit 1: upcoming reviews or existing review attention (including zero active).
- Exit 2: invalid invocation/input/window.

No automatic reminders, rule expiration, registry refresh or gate changes are
introduced. Existing verify/check/run/hooks do not load this plan or use its window.
The output includes rule IDs, owners and reference metadata; review before sharing.
It does not authenticate a person, prove review completion or grant permission.
The CLI writes no files; redirect only to a destination distinct from inputs.

See [rule review setup](rule-reviews.md), [ADR 0020](decisions/0020-upcoming-review-planning.md)
and [schema](../schemas/review-plan.v1.schema.json). To validate the schema offline,
register its packaged sibling `review-result.v1.schema.json` with your resolver.
