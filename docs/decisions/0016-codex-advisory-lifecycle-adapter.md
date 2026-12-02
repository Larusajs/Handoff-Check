# ADR 0016: Codex advisory lifecycle adapter and protocol test

Status: accepted for 0.16.0.

## Evidence and compatibility boundary

The installed client reports codex-cli 0.172.0. The current [official hooks guide](https://learn.chatgpt.com/docs/hooks)
and [versioned SessionStart implementation](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/hooks/src/events/session_start.rs)
describe startup, resume, clear, compact and fork sources with a JSON stdin event
and hookSpecificOutput additional context. The [versioned command runner](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/hooks/src/engine/command_runner.rs)
uses a shell command string. Claude's existing executable/args snippet is therefore
not a Codex configuration contract.

Project hooks use .codex/hooks.json, with host trust and layered configuration.
Linked worktrees may inherit a main-checkout hook definition. These host facts do
not authorize this CLI to discover parent/Git roots or edit trust/settings. Existing
Claude generation, supported sources, output and invocation behavior stay unchanged.
Only 0.172.0 is the investigated Codex protocol target; no untested minimum version
or live host/model delivery claim is made.

## Explicit interface

- hook-config --host codex --config <absolute-path> [--profile <name>] [--require-active]
- hook --host codex --config <absolute-path> [--profile <name>] [--require-active]
- hook-test --host codex --config <absolute-path> [--source startup|resume|clear|compact|fork]
  [--profile <name>] [--require-active] [--format text|json]
- doctor --host codex [--config <path>] [--profile <name>]

For Codex generation/testing, the explicit config's parent is the project root.
There is no additional root search or root flag. The expected installed CLI is
root/node_modules/handoff-check/dist/cli.js. Generation requires the expected local
package name/current version and CLI file; these are compatibility checks, not
authentication of node_modules contents. Users review their local dependency.
The generator prints a snippet only; it never installs packages or changes files.

The matcher includes the five Codex SessionStart sources. The handler uses a fixed
ASCII node -e bootstrap with a bounded canonical base64-encoded JSON payload of
strictly validated known CLI/config/profile arguments. Payload values become argv
only inside Node. No eval, payload-supplied code, shell expansion, Git substitution
or host project placeholder is used. A human-readable description identifies the
selected local paths for review; the command itself is regenerated deterministically.

The bootstrap spawns process.execPath with those arguments, shell false and
inherited stdio. It has an explicit seven-second child timeout because a parent
JavaScript watchdog cannot tick during spawnSync. The host timeout is ten seconds;
the adapter retains its five-second bound and two-second/64 KiB stdin limits.
Null status, signal, spawn error or timeout cannot become success; diagnostics are
generic and do not print decoded argv or input contents.

Cross-platform generation is conditional on actual POSIX shell, Windows cmd.exe
and Windows PowerShell execution tests. Fixed code excludes expansion-sensitive
characters; paths containing quotes, spaces, shell metacharacters and Unicode are
encoded as data. The tested shell families and Node PATH prerequisite are explicit.
Arbitrary custom shells are not universally certified, and no shell is reconfigured.

## Shared adapter and worktree boundary

Reuse the existing pure verifier and advisory summary construction with explicit
host-specific event validation. Codex alone adds fork. Require content-aware input,
current evaluation time, explicit profiles and optional nonempty policy as before.
Do not load review/source/relationship registries, fetch references or read transcripts.

The existing canonical cwd-within-explicit-config-root guard applies. A handler
inherited from another checkout rejects cwd outside that config root. Descendants,
including nested worktrees, are accepted: this is not Git worktree identity proof.
Each worktree needs its own reviewed local installation/config
and regenerated snippet. Malformed events return transport error 2. A valid
advisory response can report mismatch/invalid inputs while transport remains 0.

## Connection test and doctor are separate evidence

hook-test launches only the currently running package's known adapter entrypoint
through process.execPath and fixed argv with shell false. It never executes a
command from hooks.json or an arbitrary project-local executable. The synthetic
event uses the selected source (startup by default), actual invocation cwd and null
transcript path. Child cwd also remains the actual invocation cwd; never silently
relocate a foreign-worktree test into the config root. Existing canonical containment
checks allow subdirectories and reject an outside cwd. The seven-second child
execution deadline starts after static inspection. Metadata byte limits do not
bound operating-system read time; there is no total wall-clock guarantee on an
unavailable filesystem. Validate exact response object keys, event and context
before declaring protocol success; null, arrays or extra fields are invalid.

The versioned test result distinguishes static project-hook matching,
adapter protocol success and advisory verification outcome. Invalid transport is
exit 2; missing/unrecognized project wiring is attention/exit 1. Recognized wiring
and protocol success can return 0 even with an advisory mismatch/invalid outcome;
the report must expose that outcome separately. No extra verifier or second input
evaluation is introduced. The strict versioned result schema records connection, protocol, configuration
and advisory outcomes without labeling connection success as verification success.

Doctor reads only the selected project's .codex/hooks.json as bounded data when
Codex inspection is requested. Recognize only canonical commands regenerated from
validated known arguments; never execute configured commands. Do not inspect or
modify user/global/managed trust state, follow worktree fallback or claim effective
host activation. Matching local package metadata does not authenticate its bytes.

Neither static recognition nor the process test proves Codex loaded/trusted the
hook, ran it during a live session or delivered context to a model. Real host
certification remains a separate explicitly observed step. No Codex model/network
launch or trust bypass is part of this test.

## Acceptance and rollout

Require Claude byte compatibility; all five Codex event sources; profile/content/
empty/mismatch/invalid behavior; missing local package; foreign/file/symlink cwd;
bounded stdin/output/timeouts; canonical command recognition; no configured-command
execution; literal hostile argv and marker nonexecution under real supported shells.
Update versioned contracts, examples, CLI help, docs and adapter skills together.
Source review/QA precede commits/PR, then normal guarded merge and reviewed artifact/
publication/public consumer gates. No settings write, implicit adoption or baseline
refresh follows from shipping the adapter.
