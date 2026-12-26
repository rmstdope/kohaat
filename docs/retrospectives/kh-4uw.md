# kh-4uw — retrospective

- **Producer:** Cyclops
- **Date:** 2026-12-26
- **PR:** #33

## A red test run was committed and pushed, and the failing test is unknown

**What happened.** After the review fixes, `bun run typecheck && bun test 2>&1 | tail -5 && bun run
build && git commit && git push` reported 552 pass, 1 fail, 1 error, and committed and pushed all
the same. The five lines kept did not name the test. It did not come back: one full run and
`bun test --rerun-each 6` were green.
**Why.** The pipe to `tail` gave the chain `tail`'s exit status. Why the test failed is not
established; the run took 55 s against the usual 24 s, so load is a guess.
**Cost.** Seven more runs of the suite, and a flaky test still unnamed.
**Prevent by.** A line in `.cerebro/traps.md`: never pipe a gate command; send its output to a
file and read the file.
**Seen before.** none found.
