---
name: verify-kohaat
description: Kohaat's verification skill, named by `verification_skill` in .cerebro/project.conf. Psylocke verifies merged beads that change what a creator or a player sees by playing a game in Chrome, the shared screen in one tab and each phone in a tab of its own. She batches related beads into one look, does the checks herself, hands the navigator the running game for anything only a person can judge (a real phone, the feel of the clock, "good enough"), explores near the change, then presents the evidence, a recommended pass or fail per bead, and proposed follow-up beads.
---

# Verifying Kohaat beads

This skill **extends `verify-bead`; it does not replace it.** Load `verify-bead` first and follow it,
together with `agents/verifier.md`. That covers the candidates, the fresh `origin/main` worktree, the
commit check, `verification=pending`, the sha in every verdict, *The navigator's window*, the report
written onto the bead before asking, the recipes in *Taking the verdict*, and the end of a pass.
Where this file is more specific, this file wins. It adds: batching, the launch as Kohaat needs it
(with three workarounds that replace verify-bead's refusals), one browser playing several people,
reaching a game state, human checks, and exploratory testing.

**Under Copilot**, the browser integration is Copilot's `use-browser`, as verify-bead's *Prepare*
says: read every "Chrome" below as `use-browser`. A step it cannot do is a blocker, never a skipped
check.

Questions follow the state contract in `agents/verifier.md` unchanged: the question tool writes
its own state, and only a "say when" wait (8080 taken, below) or a question that must show another
phase is yours to write. In a batch, `--bead` is the first bead of the batch.

## Which beads are looked at

The verifier's classification decides: `app-paths --classify` says `application` for anything under
`src/`. Everything it calls `invisible` is marked `not-needed` silently, as the verifier says. Never
widen or narrow that by judgement. `src/` also holds the engine, the server and the tests, so some
classified beads change nothing a person can notice. Still look briefly: play one short game from
lobby to podium, and say in the report that the look found nothing visible to check.

## Batch beads into one look

Starting the servers, writing a quiz and getting a game to a phase is the expensive part, so share
it. After the candidate lists are built, and after the epic sweeps (which batch themselves through
`verifier-epic-candidates`), group the ordinary candidates:

- **Batch together** beads that are all in the verification tree at the same `origin/main` sha and
  share a journey: the same surface (the quiz list, the quiz editor, the start-game page, the
  lobby, the question screens, the scoreboard and podium, the admin page) or the same game to
  play.
- **Keep apart** a bead whose look needs an empty data directory or a server restart, which ends
  every game in memory and would spoil the others' state. Keep a reopened `verification:failed`
  bead apart too: its rebuild deserves its own clean look.
- **At most four beads per batch.** The question tool takes four questions per call, and the verdict
  call asks one per bead.

Say each batch and its reason in one line before launching, for example "batch A: kh-gyt.1,
kh-gyt.2, both the start-game page, one run at `<short sha>`". Then, per batch:

1. Run `prepare-worktree` **once per batch**, before its launch and never while its servers run:
   it resets the tree, which would restart the server, end the game and move the sha under half
   the batch. The sha it prints is the batch's sha. Then prepare every bead (verify-bead's
   *Prepare*): one checklist per bead, criterion by criterion.
2. Launch once (*Launch*, below).
3. Walk the beads in the order that reaches the game states most cheaply, keeping a separate
   evidence log per bead. A screenshot can serve two beads, but name it in both logs.
4. Collect every human check in the batch into **one** hand-off (below).
5. Explore once for the whole batch (below).
6. Write **one report per bead** onto that bead (`Verification report at <full sha>`, as
   verify-bead says), then ask for the batch's verdicts in **one** call of the question tool, one
   question per bead.

A batch never merges verdicts: each bead passes or fails on its own evidence. If the navigator's
answers split a batch, record each bead by its own recipe.

## Launch

All of this happens in the verification tree, `.cerebro/worktrees/<name lowercased>`. Never commit
there.

1. **Local settings.** The tree is a fresh checkout with no settings file, and without one nobody
   can log in. Copy `.env.example` to the local settings file that file's first line names, if it is
   missing; it is ignored by git. Logging in then goes to a stand-in for Google: type any address
   and name there. `ADMIN_EMAIL` in the example is the admin; any other address is an ordinary
   creator, new the first time. **Never open `kohaat.rmstdope.eu`, and never use, ask for or type a
   real person's Google password or a production secret.** Everything is verified on this machine.
2. **Three ports.** `bun run dev` starts the client on 5173, the server on 8080 and the stand-in
   on 8790. Check them with `lsof -nP -iTCP:<port> -sTCP:LISTEN` before starting. With
   `bun run start` (below), run `bun run dev:google` beside it.
3. **Start** `bun run dev` as declared, with `MAIL_FAKE=console` in front (*Accounts with email*,
   below), and wait for both `Kohaat listening on` and Vite's `Local:`
   line.
4. **Stop** with the process ids `lsof` prints for the ports you started on. `bun run dev` starts
   three processes in the background, and stopping the shell alone leaves them serving.

The data directory is `data/` in the verification tree (SQLite and uploaded images), ignored by
git. It may survive from an earlier pass, quizzes included, and that is fine to reuse. Games live
in memory only: restarting the server ends every game, and `bun --watch` restarts it whenever a
file under `src/server`, `src/game` or `src/shared` changes, which in this tree should be never.

### Accounts with email, and the mailed codes

No mail is sent from this machine. Start the server with `MAIL_FAKE=console` in the command, so
that each code is written to the server's log instead, and keep that log in a file in your scratch
directory:

```sh
MAIL_FAKE=console bun run dev > <scratch>/server.log 2>&1      # in the background
```

The same goes for the workarounds below: `MAIL_FAKE=console bun run start`, or
`MAIL_FAKE=console bun run dev:server`. From `/login`, choose email and make an account with any
address and a made-up password of at least 8 characters. The code is in the log, on the line
`To <address>: 123 456 är din kod till Kohaat`; take the last such line for that address, since a
new code replaces the old one. Codes are limited, and the server keeps count until it restarts: one
a minute and five an hour to one address, twenty an hour from this machine.

### Three snags, none of them a question for the navigator

These override the refusals in verify-bead's *Launch* and in `agents/verifier.md`. Work round each
and say so in the report.

- **The development page is blank.** If `http://localhost:5173` renders nothing and
  `curl -i http://localhost:5173/api.ts` answers 404, the development proxy is swallowing the
  client's own module (bead kh-ecf). Stop what you started and look at the production build
  instead, from the same tree: `bun run build`, then `bun run start`, which serves the application
  and the API together on `http://localhost:8080`. Say in the report "verified on the production
  build at http://localhost:8080 because the development page was blank". When the development
  page shows the application, this snag is over: use `bun run dev`.
- **5173 is taken.** Never stop, signal or reuse whatever holds it. Pick the first free port from
  5174 to 5199 and start the two halves of the declared command yourself: `bun run dev:server`,
  and `bun run dev:client --port <port> --strictPort`. Name the port in the report. If none of
  5174-5199 is free, that is a blocker to report.
- **A local file Chrome cannot open as `file://`** (a mockup under `docs/ui/`, or evidence in your
  scratch directory): serve that directory and open the URL instead:
  `python3 -m http.server <free port from 5174-5199> --bind 127.0.0.1 --directory <dir>`. Serve
  `docs/ui` or a scratch directory only, never the tree's root: it holds the settings file and `data/`.

**8080 taken stays a refusal**, as verify-bead says: the client's proxy is written to 8080, so the
server cannot move. Ask the navigator to stop what holds it, and wait.

## One browser, several people

A game needs a creator on the shared screen and players on phones. You play all of them, each in
its own tab.

- **The creator and the shared screen**: log in at `/login`, and host at `/host/<pin>`. The login
  is a cookie for the host name `localhost`, shared by every port.
- **A player**: `/play/<pin>`, or the PIN typed on `/`. A player is remembered in `localStorage`
  under `kohaat:player:<pin>`, so **two tabs on the same origin are the same player**. Give each
  player an origin of their own:

  | Running | Origins that reach the same game |
  |---|---|
  | `bun run dev` | `http://localhost:5173` and `http://[::1]:5173`. For each player after that, one more client on the next free port from 5174: `bun run dev:client --port <port> --strictPort` |
  | the production build | `http://localhost:8080`, `http://127.0.0.1:8080`, and `http://<this machine's LAN address>:8080` (`ipconfig getifaddr en0`) |

  The creator's tab and one player's tab may share an origin.
- **Sizes.** A player's tab is a phone: about 390×844, portrait. The shared screen is a television
  or a laptop: about 1920×1080, and about 1440×900. Set each with device emulation, by the rules in
  verify-bead's *The navigator's window*. Creator pages (the quiz list, the editor, the start-game
  page, the admin page) are looked at at about 1440×900.

Two players are enough unless the acceptance turns on more (a tie, a podium of three, a removed player).

## The navigator's browser state

The browser is the navigator's own Chrome, and they may run Kohaat locally themselves. The
application keeps three things there: `kohaat:theme` and `kohaat:shuffle` (the last game's
choices, which prefill the start-game page), `kohaat:player:<pin>` per game, all in
`localStorage` per origin, and the login cookie `kohaat_session` on `localhost`.

Before the first action on each origin you use, snapshot its keys through the Chrome integration's
JavaScript tool, keep the snapshot in your scratchpad, then remove them so the look starts as a
first visit:

```js
JSON.stringify(Object.fromEntries(Object.keys(localStorage)
  .filter(k => k.startsWith('kohaat:')).map(k => [k, localStorage.getItem(k)])))
```

Restore each origin before you end the look, including after a blocker:

```js
const snap = /* the snapshot */; Object.keys(localStorage)
  .filter(k => k.startsWith('kohaat:')).forEach(k => localStorage.removeItem(k));
Object.entries(snap).forEach(([k, v]) => localStorage.setItem(k, v));
```

The cookie cannot be snapshotted (it is `HttpOnly`): logging in replaces a local login the
navigator had, and they log in again as before. Say in the report that storage
was snapshotted and restored.

## Reaching a game state

There are no debug commands and no fixtures: a state is reached by playing to it.

- **A quiz.** Reuse a quiz named `Verifiering` if the data directory has one; otherwise write it in
  the editor as a creator would: three questions, four answers each, a different correct position
  in each, and the **60 second** answer time. Each screenshot takes you seconds, and a 10 second
  question ends before you have looked at every screen. Use a short time only where the bead is
  about the clock running out. Where the bead touches the editor, images or import and export,
  writing the quiz is itself the journey: write a new one.
- **A game.** Start from the quiz, choose what the start-game page asks, and note the PIN. Join the
  players, then move through the phases from the host tab: lobby, then for each question the
  intro (four seconds, by itself), answering, the reveal and the scoreboard, and the podium after
  the last question.
- **What moves a game on.** The host presses only Starta in the lobby, Visa ställningen or Visa
  vinnarna at a reveal, and Nästa fråga at a scoreboard. The intro ends by itself, and answering
  ends only when every connected player has answered or the clock runs out; the host cannot cut
  it short. So a later question or the podium is reached by answering quickly on every tab. A
  player who "does not answer" costs the whole answer time, unless their tab is closed:
  a disconnected player is not waited for.
- **Expected scores.** Decide beforehand which player answers right, wrong, late or not at all, so
  the scores you expect are written down before you read them off the screen.
- **Wrong PINs lock the whole machine out.** After 20 PINs of games that do not exist within five
  minutes from one address, the server refuses every PIN from that address, right ones included,
  and every tab here shares one address. On `/` that shows as "För många försök …"; on
  `/play/<pin>` it shows only as a phone stuck on "Ansluter …" or "Återansluter …", which looks
  exactly like a broken reconnect. So keep wrong-PIN and unknown-game checks few, do them **last**
  in a batch, and restart the server afterwards (which clears the count). A stuck phone after such
  checks is the limit working, not a finding.

## The look, for Kohaat

On top of verify-bead's *Look*, check what the acceptance touches:

- **The mockup.** A bead agreed with a mockup names it in its acceptance. It is committed under
  `docs/ui/` and is not served by the application: serve it as *Three snags* says, open it in a
  tab beside the application, and screenshot both.
- **In step.** For a bead that touches a game phase, screenshot the shared screen and every phone
  in that same phase. They must agree on the phase, the question, the players, the scores and the
  theme. A screen left behind is a finding.
- **Coming back.** "Working" includes a player who reloads or loses the connection. Where a bead
  touches joining, the phases or scoring, reload one player's tab mid-game (once while answering,
  once after an answer) and confirm the same nickname and score return, on the phone and on the
  shared screen. Reload the host tab once too.
- **Every theme.** The themes are the ids in `src/shared/themes.ts`. A bead that changes the game
  screens' markup, `game.css` or what a phase shows is looked at in each theme, a short game per
  theme. A bead that changes one theme's stylesheet is looked at in that theme, and briefly in
  another to see it did not leak. Say which theme each screenshot shows.
- **The words.** Everything a person reads is Swedish and comes from `src/client/texts.ts`. Quote
  changed text in the log next to its screenshot. A string in another language, a raw error code,
  or `undefined` on screen is a finding. Whether a line reads *well* is a human check.
- **What is not there.** Players have no accounts and there are no usernames: a username field
  anywhere, or a login or password field on a player's screen, is a finding. Creators log in with
  Google or with email and a password, so the password fields on `/login/email` and
  `/login/email/new` are expected; a password field anywhere else is a finding.
- **The console.** Read the console messages of the host tab and one player tab after the journey
  (filtered by a pattern, not dumped whole). A new error or warning during the journey is a
  finding.

## Human checks: hand the navigator the running game

Some criteria have no screenshot that settles them. They go to the navigator, and you prepare
everything first so their part takes a minute:

- **A real phone**: touch targets under a thumb, the on-screen keyboard over the nickname field,
  scanning the QR code. Device emulation shows the layout, not these. A phone on the same network
  reaches only the production build, at `http://<LAN address>:8080`; the development client
  listens on this machine alone. Offer the phone check only when the bead turns on it.
- **Feel**: whether the countdown, an entry animation or the pace between phases feels right in
  the room, and whether the shared screen reads from across it.
- **"Good enough"**: whether Swedish wording reads naturally, whether a theme looks right. The
  acceptance cannot pin these down.
- **Anything you could not reach.**

The hand-off, once per batch, after your own checks and before the verdict:

1. Leave the servers running and a game **in the exact state** to judge, in tabs you name (and
   say which window they are in). A phase with a clock will not wait: hand over in the lobby, at
   a reveal or at a scoreboard, with the next step being theirs to press.
2. Ask in **one** call of the question tool, one question per human check
   (at most four, so split a long list into more calls). Each question says:
   - the URL and tab, the PIN, and what is on screen right now;
   - what to judge, in a player's or a creator's terms, and what good looks like, quoting the
     acceptance or `## Outcome`;
   - optionally, a few numbered steps to try ("press Nästa fråga on the shared screen, answer on the
     phone tab, watch the bar").

   Options: **Good**, **Concern** (works, but worth a follow-up), **Fail** (does not meet what was
   agreed), each with room for a note.
3. Copy each answer and note into the bead's log verbatim,
   attributed to the navigator. A human check left unanswered is a gap, not a pass.

If they are away, the beads stay pending with the report attached, as verify-bead says. The next
pass re-asks from the report without looking again.

## Explore near the change

After the agreed criteria and before the report, spend **about 10-15 minutes per batch** using the
application near what changed, as a curious family would. No script; aim at the change's edges:

- a player joining late, mid-question; a nickname already taken, 15 characters long, with emoji or
  only spaces; the same phone joining twice;
- answering at the last second, after time is up, twice, or not at all; everyone answering before
  the clock ends; a tie;
- a player reloading in every phase, closing the tab and coming back, and being removed in the
  lobby (the only place the shared screen offers it);
- the host reloading, pressing the button twice quickly, opening `/host/<pin>` in a second tab,
  and a `/play/<pin>` or `/host/<pin>` for a game that does not exist or has ended (last: see
  *Wrong PINs lock the whole machine out*);
- the limits of a quiz near the change: one question, a 300 character question, 100 character
  answers, two answers instead of four, an image, long words wrapping on the phone and on the
  shared screen;
- the keyboard-only path on creator pages, and the phone in landscape.

Log each finding with steps, what appeared and a screenshot. Then sort it:

- **A regression this batch caused** (it worked before this bead's commit, and the bead's diff
  explains the break) counts against that bead's verdict. Say which criterion or outcome it breaks.
- **Everything else** (an older defect, a rough edge, an idea) is a proposed follow-up and never
  fails the bead.

When unsure which it is, say so in the report and recommend the follow-up.

## Present the results

The report on each bead follows verify-bead's *Recommend*, with these sections:

- `Verification report at <full sha>`, then the bead's title and its batch, and which build and
  URL it was looked at on;
- the evidence log, one entry per criterion, with the human checks marked as the navigator's
  answers;
- **Exploration**: what you tried, and each finding with its sorting;
- the **gaps**: what nobody could reach;
- the **recommendation**: Passed, Passed with a follow-up, or Failed (build or plan), with the one
  or two facts it turns on;
- the **proposed follow-ups**: for each, a title in *Writing a good bead* form, the outcome for the
  player or the creator (or the developer), one acceptance line, and why it is not a defect in
  this bead. A defect in shipped behaviour is proposed as a bug (`--type bug --labels bugfix`, an
  addition to the task recipe in `agents/verifier.md`), anything else as a task. Both are filed at P4, unranked, and only when the navigator approves
  them.

Then in chat, before the verdict question, give the navigator a short summary per batch: one line
per bead with the recommendation, then the follow-ups. The full evidence is on the beads. Ask for
the verdicts and the follow-ups in one call where they fit in four questions, and in consecutive
calls where they do not. Record only what they answered, by the recipes in `agents/verifier.md`.

## When the look is over

This applies per batch. Log the creator out, restore the `localStorage` snapshot on every origin
you used, close
the tabs and any window you opened, switch off device emulation, and stop every server you started
(both halves of the development command, any extra client, the production build, any
`http.server`), and only those. Leave `.env` and `data/` in the verification tree for the next
pass.
