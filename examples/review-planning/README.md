# Synthetic upcoming reviews

From the repository root:

```sh
npx handoff-check@0.20.0 review-plan --constraints examples/review-planning/constraints.json --scope staging --registry examples/review-planning/reviews.json --as-of 2026-12-10T12:00:00Z --within-days 7 --format json
```

Expected: exit 1, two upcoming current reviews at the exact window end, no later
current reviews, and nested review status `current`. Replacing review-plan with
review and removing --within-days yields exit 0: neither record is overdue yet.
Using --within-days 6 gives a clear plan (exit 0). All inputs are synthetic and
remain unchanged. No handoff is required or read.
