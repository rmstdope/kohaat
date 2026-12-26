# kh-23s.5 — retrospective

- **Producer:** Cyclops
- **Date:** 2026-12-26
- **PR:** #25 (rework of #24)

## A link that went to the wrong page shipped, and verification caught it

**What happened.** "Logga ut och välj ett nytt" logged out and ended on `/login`. The plan left
the page's behaviour to a check by hand; the review of #24 raised the address being lost, and the
answer was "checked by reading the order". The verifier found the fault in a browser.
**Why.** `CreatorLayout`'s redirect for a logged-out visitor was drawn before the router's move,
which runs in a transition. Reading the order of the calls does not show that.
**Cost.** A failed verification, a second pull request and a second review.
**Prevent by.** `.claude/skills/produce-bead/SKILL.md`, *Building*: a plan's human check that the
producer can run in a browser is run before the pull request and its result written in the body; a
review finding about behaviour is answered with a test or a browser run, not with a reading.
**Seen before.** none found.

## The Axis guard failed again

**What happened.** A chained command using `$S` was refused ("cannot determine the file paths"),
and the reviewer's run of the new test against main's files failed with "Cannot open repo …
.cerebro/cerebro/.cerebro/cerebro", twice.
**Why.** Not established.
**Cost.** Two rewritten commands; one check the reviewer could not do.
**Prevent by.** The change named in kh-23s.1: the guard's log to Tools Support.
**Seen before.** kh-23s.1, kh-23s.2, kh-23s.3, kh-gyt.2.
