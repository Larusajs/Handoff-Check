# Installation diagnostics and lifecycle checks

Requires Handoff Check 0.6.0+ and Node.js 22+. Checks run locally without model
calls, source fetches, API keys or transcript access.

## Diagnose the intended repository/worktree root

```sh
npx handoff-check@0.20.0 doctor --format json
npx handoff-check@0.20.0 doctor --host claude
```

Doctor reports resolved input paths/versions, managed integrations/pins and
recognized project hooks without executing them. Config/path/scope overrides work
as with verify. Exit 0 means no local attention found, 1 means warnings/errors,
and 2 means invalid invocation. It does not verify applicability or prove hooks
ran. Empty starters get a coverage warning. Older pins/skills need explicit review;
init still refuses conflicting integrations. Custom, user/global/local/enterprise
host settings and effective trust are not comprehensively inspected.

Since 0.15.1, informational SOURCE_ROOT shows the lexical source-binding root after
configuration/profile selection: the config directory, or cwd with an absent
implicit config. External manifest/handoff overrides do not relocate it. A config
file symlink does not change the reported lexical directory to its target's parent.
Invalid configuration/profile resolution does not claim a root; missing inputs can
still leave the root known. The info diagnostic adds no attention or exit failure.
Doctor inspects no bound source files and does not canonicalize this root or prove
containment. The source adapter applies its existing filesystem checks only when
source inspection is explicitly selected. No extra source discovery is performed.

## Opt in to Claude Code lifecycle checks

1. Initialize/review inputs and deliberately adopt a content-aware baseline.
2. Install the exact package in the consuming project. For npm:
   `npm install --save-dev --save-exact handoff-check@0.20.0`. Installation uses
   the registry; the hook later uses only this local package. Temporary npx caches
   and global installs do not meet that prerequisite.
3. Run `npx handoff-check@0.20.0 hook-config --host claude` and inspect the JSON.
4. In an editor, merge the returned SessionStart entries into the existing
   `.claude/settings.json` hooks object. Preserve other events, handlers,
   permissions and settings. Do not replace the whole file or blindly redirect
   stdout onto it. The generator writes no files.
5. Run doctor; confirm the entry in Claude's `/hooks` and host debug output, then
   test startup/resume/compact delivery before relying on it.

The snippet uses documented exec-form node/args and CLAUDE_PROJECT_DIR placeholders.
Use a current Claude Code version supporting that interface. Each path is a
separate argument, including paths with spaces/metacharacters. Every linked
worktree needs its own local package/config and correct host project root.
Payload cwd must canonicalize inside the explicit config directory; subdirectories
are allowed, including nested worktrees; outside directories are rejected. This
is directory containment, not Git worktree identity. No upward discovery occurs.

The adapter requires v2/v3/v4 content tracking and uses the current clock. Generate
with `hook-config --host claude --require-active` only when explicitly requiring
a nonempty active set. Neither mode writes/captures a baseline.

Host context shows pass, empty pass, mismatch or invalid inputs. Transport exit 0
means a host response was produced, not necessarily verification passed. Malformed
events/timeouts return 2; SessionStart errors do not block work. Descriptions/source
text are not injected as instructions. Re-run verify for full findings.

## Opt in to Codex SessionStart

The investigated host protocol is codex-cli 0.172.0. Install and review the exact
project-local handoff-check@0.20.0 package first. Select an absolute config path
whose parent is the intended project root; its local package must be at
node_modules/handoff-check beneath that root.

```sh
npx handoff-check@0.20.0 hook-config --host codex --config /absolute/project/.handoff-check.json
npx handoff-check@0.20.0 doctor --host codex --config /absolute/project/.handoff-check.json
npx handoff-check@0.20.0 hook-test --host codex --config /absolute/project/.handoff-check.json --source startup --format json
```

Use your actual absolute path, not the example. Generation prints JSON only.
Review the description and command, then merge its SessionStart entry into the
project's .codex/hooks.json while preserving unrelated hooks. Do not redirect onto
an existing settings/config file. Open Codex /hooks and review/trust the exact
definition yourself; generation and doctor never change host trust or settings.

Codex uses a command string, unlike the existing Claude exec/args snippet. The
generated command contains fixed ASCII Node code and bounded base64 JSON argument
data. Paths never become shell code; decoding uses no eval. Node must be on the
host PATH. POSIX sh/bash/zsh and Windows cmd.exe/PowerShell execution are acceptance
targets; arbitrary custom shells are not certified. No shell is reconfigured.
Commands exceeding 7000 characters are rejected. The bootstrap has a seven-second
child timeout, the adapter retains its five-second bound and two-second/64 KiB
stdin limit, and the host handler timeout is ten seconds. Signals and descendant
cleanup remain platform/host dependent.

Sources startup/resume/clear/compact/fork are advisory only. The current verifier,
content-aware baseline, optional --require-active and --profile policies are reused.
Transcript paths and other event metadata are never opened. A valid hook response
uses transport exit 0 even when the advisory reports FAIL or NOT VERIFIED; malformed
events/foreign cwd/timeouts use transport error 2. No source/reference fetch,
baseline refresh, relationship inference or action authorization is added.

Each linked worktree needs its own reviewed config/local package/snippet. Codex can
inherit hook definitions from the main checkout; an absolute main-checkout config
must not silently verify a different worktree. Hook and hook-test use actual event/
invocation cwd and reject an outside canonical cwd. Subdirectories are supported.
There is no parent/Git-root discovery or implicit relocation.

### What hook-test establishes

The [hook-test v1 result](../schemas/hook-test.v1.schema.json) separates static
configuration, adapter protocol and advisory outcomes. It executes only the
CURRENT package's known adapter entrypoint, with fixed argv and shell false, from
actual invocation cwd. It never executes a configured command string or project-local
CLI. Name/version/file checks on that separate local dependency are compatibility
checks, not authentication; users must review their installation.

- connected/exit 0 means canonical project wiring and adapter protocol passed.
  It does not mean verification passed: inspect advisory pass/empty/mismatch/invalid
  and the unchanged bounded response context, then run verify before acting.
- attention/exit 1 means the owned adapter protocol worked but project hook wiring
  is missing, unreadable, malformed or unrecognized.
- invalid/exit 2 means invalid invocation or failed/timed-out/bounded protocol.
  No advisory result is fabricated for a failed protocol.

The synthetic event defaults to startup; --source can select any of the five
sources. It includes null transcript metadata and uses the actual invocation cwd.
It does not launch Codex or call a model/network. Doctor reads only bounded project
.codex/hooks.json data for --host codex, recognizes canonical handler shapes and
reports configured profile/nonempty policy without executing commands. Other
execution-affecting overrides are unrecognized.

The seven-second protocol deadline bounds child execution, not the preceding
static filesystem inspection; operating-system reads can stall on an unavailable
filesystem. The canonical cwd guard accepts descendants of the config directory,
including nested Git worktrees. It rejects paths outside that directory and does
not establish Git worktree identity.

Neither test nor recognition proves effective host loading/trust, absence of other
matching layers, or model-context delivery. Codex can run duplicate matching hooks,
and user/managed controls can disable them. Confirm live delivery separately in the
host. Do not bypass trust or assume a connection result is an enforcement boundary.

## Host capabilities

| Host            | CLI | Skill                  | Lifecycle adapter                         | Limits                                                                            |
| --------------- | --- | ---------------------- | ----------------------------------------- | --------------------------------------------------------------------------------- |
| Claude Code     | Yes | Yes                    | SessionStart startup/resume/clear/compact | Advisory; fork/action-blocking hooks not provided. Confirm host loading manually. |
| Codex           | Yes | Yes                    | Advisory SessionStart, five sources       | Protocol tests do not prove live host trust/loading/model delivery.               |
| Cursor          | Yes | No dedicated installer | Not shipped                               | Own hooks/third-party compatibility exist; not certified here.                    |
| Other agents/CI | Yes | Manual portable use    | Not shipped                               | Invoke CLI explicitly and preserve exit codes.                                    |

Codex protocol review on 2026-12-02 targeted codex-cli 0.172.0 using the
[official hooks guide](https://learn.chatgpt.com/docs/hooks) and its
[versioned SessionStart implementation](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/hooks/src/events/session_start.rs).
Claude retains existing behavior with regression and published-byte compatibility
tests. Cursor remains unshipped; its historical interface investigation is not a
fresh compatibility certification.
Tests exercise protocol fixtures and generated Node commands. Live host/model
context delivery is a separate check, not implied by fixture tests. Host/user/
enterprise policies can disable hooks or require review.

## Critical actions need a fresh check

From 0.8.0, use the dedicated command wrapper with the reviewed local package:

```sh
node ./node_modules/handoff-check/dist/cli.js run --profile production -- node scripts/preflight-demo.js
```

Choose a configured profile and explicit reviewed program. The wrapper requires
nonempty content-aware inputs and the current clock, then preserves the child
result. It blocks only commands invoked through it, not other agent actions.
See [verified commands](verified-commands.md) for timing, process and platform limits.

In Bash with the project-local package already installed:

```sh
node ./node_modules/handoff-check/dist/cli.js verify --require-content --require-active --format json
VERIFY_EXIT=$?
if [ "$VERIFY_EXIT" -ne 0 ]; then
  exit "$VERIFY_EXIT"
fi
# The team's independently reviewed deployment step follows here.
```

CI shells with fail-fast already stop on a nonzero verifier result. Keep report/
upload steps from masking that failure. Choose scope explicitly. Verification
checks declared constraints, not credentials, semantic enforcement or action
authorization; files can still change after a check. Retain normal isolation and
approval controls.

## Troubleshooting

- Missing local package: install the reviewed version in this worktree, rather
  than replacing the hook with an unpinned network download.
- NOT VERIFIED: run doctor and verify; fix inputs without refreshing a baseline
  merely to hide findings.
- No context: inspect /hooks, host controls and Node availability. For Claude,
  check exec-form support and CLAUDE_PROJECT_DIR; for Codex, review the exact
  command-string definition and trust state.
- Wrong event/cwd: use the generated matcher/config. Claude fork requires explicit
  verification; Codex supports fork. Events outside each host's supported
  SessionStart sources require explicit verification.
- Input/output limits: envelopes are capped at 64 KiB/2 seconds; the whole check
  adapter has a 5-second watchdog. This is not an end-to-end hook-test deadline.
  Truncation directs you to complete verify findings.

See [ADR 0005](decisions/0005-local-diagnostics-and-lifecycle.md) for exact contracts.
