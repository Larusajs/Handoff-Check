# ADR 0014: opt-in relationships in combined checks and run

Status: accepted for 0.14.0.

The user selected integrating an existing relationship registry through --relations
on check/run. Selection is explicit: no discovery, config field, capture, adoption,
automatic refresh or duplicate relationship engine is introduced.

Without --relations, preserve the exact three-section check v1 report, summary,
text/Markdown output and schema bytes. With it, emit combined-check v2 with a
mandatory requested relations section, including when reading/parsing fails.
The section carries the unchanged relationship result with passed/satisfied or
attention/attention coupling, or a bounded invalid diagnostic without a result.
Review/sources remain optional; v2 counts four sections and two to four requested
checks. Invalid exit 2 dominates attention exit 1 while preserving independent
results. Common invocation/config/manifest/context failures remain stderr-only.

The separate v2 schema references canonical packaged result resources. v1 retains
its embedded resources and original bytes. Shared validators register each
canonical ID once; see the combined-check guide. Runtime enforces arithmetic,
shared context and aggregate precedence beyond structural schema validation.

Preparation caches bytes and failed reads by resolved pathname, parses each
selected role independently, then captures one selection clock. Relations are
metadata, never source-fetch instructions. The existing pure relationship engine
uses the same manifest/scope/project/time as the other sections.

Check evaluates at selection time. Run enters maintained preparation when any
review/source/relationship registry is selected, then reevaluates all gates at a
fresh current clock after awaited source I/O. Evaluation is synchronous with no
await or parsing/I/O between it and spawn. An expired required target can therefore
block even when saved handoff verification passes. Invalid data also blocks.
The existing watchdog, cancellation, child argv/stdio/cwd/env/exit and signal
behavior remain. Omitted relationships do not change default command policy.

No source authenticity, atomic reads/launch, permission, human usability or
real-world relationship demand is established. No prose inference or automatic
baseline update is added. Standalone 0.13 contracts remain unchanged.
