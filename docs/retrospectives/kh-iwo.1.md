# kh-iwo.1 — retrospective

- **Producer:** Cyclops
- **Date:** 2026-12-26
- **PR:** #29

## The bead was closed as delivered before anything was built

**What happened.** kh-iwo.1 was closed with "Delivered; closed by the fleet view, Cyclops did not"
while the only thing on main for it was the UX stage's drawing, `docs(kh-iwo.1): mockup (#26)`.
The producer reopened it by hand.
**Why.** The mockup commit's subject matches the delivery pattern `(<id>):`, and
`.cerebro/project.conf` declares no `non_delivery_commit_pattern`.
**Cost.** A reopen; had the session not noticed, the bead would have stayed closed and unbuilt.
It can happen again to any bead whose mockup is merged before it is built.
**Prevent by.** Declaring `non_delivery_commit_pattern docs({id}): mockup` in
`.cerebro/project.conf`.
**Seen before.** none found.

## The Axis guard refused commands holding a URL or a variable

**What happened.** A `sed` command containing an `http://127.0.0.1:${...}` template literal was
refused twice ("URI authority cannot be verified on this host"), and the navigator was asked how
to go on. Later refusals: a long `cd` command and a command using `$f` and `$(...)`; the
reviewer's `bun run build` in a scratch copy ("Cannot open repo
.../.cerebro/cerebro/.cerebro/cerebro"), so it left the build unchecked.
**Why.** Not established.
**Cost.** A question to the navigator, a few rewritten commands, one check the reviewer could not
run.
**Prevent by.** A line in `.cerebro/traps.md`: edit files with the file tools and keep shell
commands short, with literal paths.
**Seen before.** kh-23s.1, kh-23s.2, kh-23s.3, kh-23s.5, kh-gyt.2.
