# ADR 0020: Standalone upcoming review planning

Status: accepted for 0.20.

The existing review registry records ownership and a review deadline, but `review`
only reports attention once a current record becomes overdue. The concrete
planning use case is to list work due during an upcoming maintenance window before
that deadline passes. This is a maintainer-selected roadmap hypothesis, not a claim
of measured user demand, saved time or human review completion.

Add standalone `review-plan --registry <file>` with optional `--within-days N`
(default 7, canonical integer 1 through 365). Reuse the existing manifest/config/
profile selectors, explicit clock and pure `reviewRules` result. The plan embeds
that result unchanged; only current records for currently active selected/global
rules are eligible for its upcoming list. Missing/stale/future/overdue records,
known inactive entries and unknown IDs keep their existing classifications.

The window is `(asOf, asOf + N * 24 hours]`, using UTC elapsed time, including the
exact upper boundary. The exact lower boundary is already overdue in `review`.
Reject a window crossing beyond supported four-digit UTC years. A plan does not
predict rules becoming active/inactive during the window. Order upcoming entries
by normalized deadline, then ID; preserve the embedded review's existing order.

The new review-plan v1 contract contains window/counts/upcoming entries and the
unchanged review-result v1. Its schema references the packaged sibling schema;
schema consumers must register/resolve that sibling locally. CLI validation uses
existing runtime parsers and never downloads schemas. Exit 0 means no upcoming
current reviews and no existing review attention; 1 means either kind of work
requires attention; 2 means invalid invocation, metadata or window. A current
review may be due soon without being overdue; its embedded status stays CURRENT.

No existing command output, schema, gate, hash or registry format changes. The
window option is plan-only; the planner never reads the handoff, executes source
references, schedules notifications, creates records or adopts baselines. Review
metadata is not authenticated identity, authorization or proof that a person
reviewed anything. Output includes owners, IDs and references and is not a public
sanitized report. Existing regular-file metadata I/O and race limits apply.
