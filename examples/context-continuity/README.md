# Disposable Git context example

Copy this directory, including .handoff-check.json, into a NEW disposable directory
outside any existing repository. The rule is synthetic, not application policy.
Run the following only inside that disposable copy:

```sh
git init
git -c user.name="Synthetic Example" -c user.email="example@example.invalid" -c core.hooksPath=/dev/null commit --allow-empty -m "Create disposable context"
npx handoff-check@0.18.0 verify --require-content --require-active
npx handoff-check@0.18.0 context-record --output context.first.json --format json
npx handoff-check@0.18.0 context-check --context context.first.json --format json
git switch -c alternate-context
npx handoff-check@0.18.0 context-check --context context.first.json --format json
```

On Windows, use the platform null device NUL for core.hooksPath. The first check
exits 0; after branch switching at the same commit, context-check exits 1 with
BRANCH_CHANGED while rule verification remains verified. Inputs and the saved
record are preserved. A record is generated locally because absolute worktree
paths and commit IDs cannot be a portable checked-in baseline.

An uncommitted file edit alone does not change this tuple. Dirty contents are
outside coverage. To adopt another context, review the change and deliberately
capture a different new output file. Never recapture merely to clear findings.
See [the guide](../../docs/context-continuity.md) for limits and privacy.
