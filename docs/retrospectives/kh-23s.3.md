# kh-23s.3: People without a Google account sign up with email and password

- **Date:** 2026-12-22
- **PR:** #18

## The Axis guard blocked ordinary commands, and kept the reviewer from running code

**What happened.** Four calls were refused before running. The producer's: a `cat` with brace
expansion, and one Bash call chaining two heredocs with `&&`. The first review sub-agent's: two
attempts to unpack the head into the scratchpad with `git archive` ("Cannot open repo
.../.cerebro/cerebro/.cerebro/cerebro"), so it reviewed by reading only. The follow-up
sub-agent's: unpacking the earlier head, so it did not run the new tests against the old code.

**Why.** Not established for the `git archive` refusals; the path the guard names is doubled. The
producer's two were shell syntax the guard does not parse.

**Cost.** Two rewritten commands, and a first review that ran no tests.

**Prevent by.** In `skills/produce-bead`, a line saying: one plain command per step, literal
paths, no brace expansion or chained heredocs. For the sub-agent's scratch copy, the guard's
handling of a consumer with a `.cerebro/cerebro` submodule needs a look by the guard's owner.

**Seen before.** `kh-gyt.2.md`, `kh-23s.2.md`.
