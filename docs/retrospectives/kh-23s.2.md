# kh-23s.2 — retrospective

- **Producer:** Cyclops
- **Date:** 2026-12-22
- **PR:** #15

## The Axis guard refuses the state-file command the producer skill prescribes

**What happened.** The first command of the pass, `agent-state ... --pid $PPID` with a `cat` of the
files, was blocked by the guard as a "dynamic or escaped shell argument". The pid had to be found
with `ps` and `lsof` and written as a number in every state write.

**Why.** The guard cannot resolve variables, and `produce-bead` writes the pid as `$PPID`.

**Cost.** Three extra calls, and a second session of the same name in another repository that had
to be told apart by its working directory.

**Prevent by.** `agent-state` defaulting `--pid` to its caller's parent, so no skill needs `$PPID`.

**Seen before.** kh-23s.1 and kh-gyt.2 record other refusals by the same guard.

## Local login could not be checked with the settings file

**What happened.** A command that listed `.env` in the worktree was blocked: the guard excludes
such files on every machine. The browser check passed the settings on the command line instead.

**Why.** By design of the guard. `verify-kohaat` still asks the verifier to copy `.env.example` to
that file, which an agent under the guard cannot do.

**Cost.** One refused call. The verifier will probably meet the same block.

**Prevent by.** A change to `.claude/skills/verify-kohaat/SKILL.md`, *Launch*, that gives the
local settings on the command line or from a file the guard allows.

**Seen before.** none found.

## Ports for local servers were already taken

**What happened.** Ports 8090 and 8097 on this machine were held by unrelated Python servers, so
the stand-in for Google moved to 8790 and a check had to be repeated on another port.

**Why.** Fixed port numbers on a shared machine.

**Cost.** Small: one changed default and one repeated check.

**Prevent by.** A line in `.cerebro/traps.md`: check a port with `lsof` before picking it.

**Seen before.** none found.
