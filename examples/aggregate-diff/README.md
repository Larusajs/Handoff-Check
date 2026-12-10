# Synthetic aggregate comparison

From the repository root:

```sh
npx handoff-check@0.20.0 diff --before examples/aggregate-diff/before.json --after examples/aggregate-diff/after.json --summary --format json
```

Expected: exit 1, one changed declaration, one retained-detail comparison and one
description field change. IDs and both descriptions are omitted. Run the same
command without --summary to review the synthetic values locally. Neither command
adopts a baseline or verifies current applicability.
