# kh-23s.1 — retrospective

- **Producer:** Cyclops
- **Date:** 2026-12-22
- **PR:** #13

## The Axis content-exclusion guard rejected an ordinary chained Bash command

**What happened.** A Bash call that wrote the build plan with a heredoc, then ran `bd update`,
`bd dolt push`, `agent-state` and `bun install`, was blocked twice by a PreToolUse hook: "Axis
guard could not safely evaluate this call: Unsupported or malformed shell syntax." The message
forbids working around it, so the producer asked the navigator, who approved splitting it into a
file written with the Write tool and separate plain commands. Those passed.
**Why.** Not established. The guard named no part of the command. Later calls with inline Python
heredocs passed, so a heredoc alone is not the cause.
**Cost.** The bead waited about 11 hours for the navigator's answer.
**Prevent by.** Sending the log (`~/.copilot/logs/axis-copilot-guard/decisions.jsonl`) to Tools
Support; and in `produce-bead` *The plan*, writing the design file with the file tool and running
`bd update --design-file` as its own call.
**Seen before.** none found
