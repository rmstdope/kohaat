# Instructions

Kohaat is built by a fleet of agents run by Cerebro (`.cerebro/cerebro`). This file is what every
agent reads first. `README.md` describes how the application works, how to run it and how it is
deployed.

## The project

Kohaat is a quiz game for one family, played in the same room. A creator logs in, writes quizzes
and hosts a game on a shared screen; players join on their phones with a PIN or QR code and a
nickname, and answer multiple-choice questions against the clock. It runs as a single container on
`kohaat.rmstdope.eu`.

The people who use it are **players** (on phones, no account) and **creators** (logged in, on a
laptop or the shared screen). The interface is in Swedish only; every string a person reads lives
in `src/client/texts.ts`.

"Working" means a creator can write a quiz and host it, players can join and play it through from
lobby to podium on their phones, a player who reloads or loses the connection comes back with their
score, and the shared screen and the phones stay in step.

## Producer review

Nothing merges red. Before delivery, a producer obtains and addresses one independent, full review
of the complete diff and bead. If its changes are substantial enough to make another review useful,
the producer chooses the right follow-up scope and obtains it; minor, self-contained answers need
not create a review loop. Unresolved findings, a red or missing check, or a reviewer that cannot
produce a usable result go to a person. Whether the navigator also takes part in the plan, the
review or the merge is `navigator_gates` in `.cerebro/project.conf`; absent means none. A gate that
wants its result in the review packet writes it with
`.cerebro/cerebro/scripts/gate-record add <full|part> <results-file> <sha-it-started-on>` (see that
script's header); without it the packet says no gate result is recorded and the reviewer runs the
suites.

## Work tracking

Planned work is tracked in beads (`bd`), prefix `kh`; `skills/beads-workflow` carries the commands.
GitHub issues are the inbox for outside requests and bug reports only. Every bead is created
unranked and ranked later with the navigator; a bead is planned in one session and implemented in
another.

The board syncs through the Dolt remote on `origin`, not through git. A fresh clone runs
`bd bootstrap` once (it refuses if a database already exists, so do not run `bd list` first); after
that it is `bd dolt pull` and `bd dolt push`.

## Development practices

- Work is delivered in small increments that stand on their own.
- Code is written test-first. A bug gets a failing test before its fix.
- Prefer the simple design; say so when you decline a more general one.
- Ask the navigator when a requirement is ambiguous, with predefined answers where possible.

## Every merge deploys

**A merge to `main` is a release.** CI publishes an image and `rmstdope-infra` deploys it to
production within about five minutes. So:

- Games live in memory only: a deploy ends every game in progress. That is accepted.
- Database migrations (`src/server/db.ts`, `PRAGMA user_version`) must stay backward-compatible:
  add a migration, never edit one that has shipped.
- `deploy/runtime/` (`app.json`, `compose.json`, `route.caddy`) was frozen when the app was
  registered with `rmstdope-infra`. Do not change it; a change there needs the navigator.
- `/release.json`, `/healthz` and the `deployment-manifest` artifact in `.github/workflows/ci.yml`
  are the contract with `rmstdope-infra`. Keep them as they are.

## The gate

The same three checks CI runs, each as its own command; read each exit status:

```sh
bun install --frozen-lockfile
bun run typecheck
bun test
bun run build
```

The toolchain is Bun (runtime, package manager, test runner and server bundler), strict
TypeScript, React with Vite, `Bun.serve` WebSockets and `bun:sqlite`. Do not add npm, pnpm, Node
test runners or a second bundler.

## Architecture

- `src/game/` is the game engine: pure, with time passed in. No I/O, no timers, no sockets. Rules
  of the game (phases, scoring, tie-breaks, joining, reconnecting) belong here and are tested here.
- `src/shared/` holds what both sides use: quiz types and validation, the views, the WebSocket
  protocol, theme ids.
- `src/server/` holds accounts, quizzes, images, the game sessions and their timers, and the HTTP
  and WebSocket endpoints. After each change the server sends every screen its complete view.
- `src/client/` is the React interface. The game screens share one markup for all themes:
  `game.css` holds the structure and each theme is one stylesheet in `themes/`, scoped to
  `.game[data-theme="<id>"]`. `README.md` says how to add a theme.

Tests use `bun test` and live beside the code (`games.ts` → `games.test.ts`). There are no browser
tests yet; what only a browser shows is checked by hand.

## Rules that are easy to break

- Never use `any`, and no `@ts-ignore`, `@ts-expect-error` or lint-disabling comments.
- A new text a person reads goes in `src/client/texts.ts`, in Swedish.
- The themes are original looks. Do not copy another product's palette, shapes, characters, music
  or name into a theme.
- Players have no accounts. A creator's account is made by logging in with Google, or with an email
  address confirmed by a mailed code and a password; anyone may. There are no usernames. The
  confirmed address decides which account a person is in, whichever way came first. The admin is the
  one account whose address is `ADMIN_EMAIL`.
- The page about personal data (`/privacy`) must stay true: when what is kept, or who sees it,
  changes, change its text too.
- Uploaded images are scaled in the browser and checked on the server; keep both.
- The per-IP rate limits on login and on wrong PINs stay in place, and only wrong PINs count.
- The limits on mailed codes (per address and per IP) stay, and the mail never holds anything
  somebody typed.

## Running it for a look

`bun run dev` serves the interface on `http://localhost:5173` with the server behind it on 8080.
No `.env` file is needed: `src/dev/localSettings.ts` supplies what is unset. Logging in locally goes
to a stand-in for Google (`src/dev/fakeGoogle.ts`), where `admin@example.com` is the admin, and the
code for an email account is written to the server's log instead of being mailed. Never use, ask for or type
a production secret or a real person's Google password.

## Chat

Be concise when saying what you are about to do, are doing and have done.
