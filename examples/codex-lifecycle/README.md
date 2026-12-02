# Synthetic Codex lifecycle setup

Copy this directory to a disposable project, including `.handoff-check.json`.
The retained synthetic handoff matches the included manifest; no source reference
is opened and no baseline refresh is needed. From that directory, install the
reviewed package explicitly:

```sh
npm install --save-dev --save-exact handoff-check@0.16.0
```

Use the absolute path to this copy's `.handoff-check.json` in these commands:

```sh
npx --no-install handoff-check hook-config --host codex --config /absolute/project/.handoff-check.json --require-active
npx --no-install handoff-check hook-test --host codex --config /absolute/project/.handoff-check.json --require-active --source fork --format json
```

The first command only prints JSON. Review it and manually merge its SessionStart
entry into `.codex/hooks.json`, preserving existing hooks; create that directory
and file only if absent. Then review/trust the exact definition in Codex `/hooks`.
Run the second command after merging. Before merging it reports attention for
missing wiring even when the adapter protocol and advisory pass.

Connection success does not prove Codex loaded the hook or delivered context to
a model, and does not authorize actions. The test executes its current adapter,
not the configured local dependency. See [lifecycle limits](../../docs/lifecycle.md)
for supported shells, timeouts, containment and live-host limitations. Other
worktrees need their own reviewed local package/config/snippet.
