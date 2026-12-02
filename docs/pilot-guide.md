# Observe a real usage pilot

Use a disposable copy or explicitly approved read-only project plus metadata
outside the application checkout. Review real documented constraints deliberately;
do not infer policy from arbitrary source text. Keep private paths, rules, owner
names and reports out of public examples.

Prepare reviewed content-aware handoffs and, when wanted, explicit review/source
registries through existing commands. Preserve originals. Record the invocation,
selected scope/profile, tool version and observed exit/output without claiming a
human review happened merely because a command passed.

Try default check (maintenance not requested), all selected checks, a deliberately
changed rule, a changed bound source in a disposable copy, and malformed optional
metadata. Never refresh a baseline merely to clear a finding. Compare application
file hashes and Git state before/after; check itself must not write anything.

Use the [observation template](pilot-observation-template.md). Technical smoke
checks, synthetic CI and one operator's observations do not establish usability,
time saved, recruitment success or completion across multiple repositories.
Record unresolved limitations and distinguish measured facts from opinions.

## Keep the source root explicit

In 0.15.1+, doctor includes informational SOURCE_ROOT in text/JSON after valid
configuration/profile resolution. Use it to inspect the lexical root before source
checks; doctor does not inspect bound source files or establish canonical containment.
Invalid config does not produce a claimed root. Existing attention/exit policy is
unchanged, so this informational line alone does not make doctor fail.

Source bindings resolve from the configuration directory, or cwd when there is no
config. Moving --constraints or --handoff to temporary metadata does not move that
root. A temporary config therefore inspects source paths beneath its temporary
directory, not beneath the application checkout. Parent traversal, absolute source
paths and symlink shortcuts are not supported ways to reach another directory.

Use an approved existing configuration rooted at the intended project, with
explicit temporary metadata paths where supported, or copy the necessary reviewed
source files into a disposable layout rooted with the temporary config. Preserve
relative source paths and record that this is a copy. Do not write a config into an
application checkout without authorization, or weaken source-path safeguards for
a pilot. See [source-root and filesystem rules](local-sources.md).

## Share observations safely

Use the [public feedback form](https://github.com/Larusajs/Handoff-Check/issues/new?template=pilot_feedback.yml)
only after sanitizing an observation. Keep real-project raw reports and byte/hash
evidence private; publish the method and conclusion rather than private input
content. Intentionally synthetic minimal reproductions, including their references,
and public package-integrity diagnostics may be shared after review.
Label automated technical checks separately from consented human feedback and
actual measurements. Never describe a deliberate copied-file mutation as a
naturally encountered application defect.

Record whether the workflow is single-agent, multi-agent/worktree or spans multiple
environments so future repository observations can be compared without inventing
participant categories after the fact.
