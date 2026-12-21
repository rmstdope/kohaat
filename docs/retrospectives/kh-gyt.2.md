# kh-gyt.2 — retrospective

- **Producer:** Cyclops
- **Date:** 2026-12-21
- **PR:** #4

## The Axis content-exclusion guard failed on ordinary shell commands

**What happened.** A long Bash call that edited several source files with inline Python scripts and
then ran the tests was refused before it ran: "Axis guard could not safely evaluate this call:
Pattern syntax error near position 11: invalid range pattern". One retry failed the same way. The
same edits as separate file edits and short commands went through. Earlier, a command with a loop
over variables was refused as unresolvable, and the review sub-agent's `rm` of its scratch
directory failed on a broken symlink in a Chrome profile.

**Why.** Not established. The message names a pattern syntax error, not an excluded path.

**Cost.** Two refused calls, rework into smaller steps, and a scratch directory left undeleted.

**Prevent by.** Tools Support looking at `~/.copilot/logs/axis-copilot-guard/decisions.jsonl` for
the range-pattern error; and a line in `.cerebro/traps.md` telling producers to edit files with the
file tools and keep shell commands short and literal.

**Seen before.** none found.
