# Synthetic reference subset

From this directory, use the reviewed CLI:

```sh
npx handoff-check@0.17.0 refs-record --refs plan.json --output registry.json
npx handoff-check@0.17.0 refs-check --refs registry.json --format json
```

Capture binds reviewed target intent, without target reads. The included registry
is reproducible at a fixed informational capturedAt; do not overwrite it merely
to clear findings. Use a different new output path to inspect a fresh capture.

The file, directory and own test-name definition pass; one of two active rules is
covered by three checks, and one is explicitly uncovered. This subset can pass
without claiming all references were checked. The test script intentionally names
an absent program: its command is never run or validated. Delete/rename a copied
target or edit the copied manifest to observe missing/stale attention. Do not
modify real baselines to force success. See ../../docs/reference-checks.md.
