# Kohaat

A quiz game: one shared screen shows the questions, everyone
answers on their phone. Runs at <https://kohaat.rmstdope.eu>.

## How it works

- **Players** open the site, enter the six-digit game code (or scan the QR
  code on the shared screen) and pick a name. No account is needed.
- **Creators** log in to write quizzes and start games, with Google (the first
  login makes the account) or with an email address and a password, after
  typing the six-digit code mailed to that address. A forgotten password is
  replaced after typing such a code, which ends the account's other logins. One
  confirmed address is one account. Others see the creator's first name, or the
  name they chose.
- The **admin** is the account whose address is in `ADMIN_EMAIL`. It can
  delete accounts, together with all their quizzes.
- `/privacy` says how personal data is used.
- A quiz is private, seen only by its creator and the admin, until its creator
  shares it with every creator. Only the creator and the admin can change it.
- A creator can connect an **AI assistant** to their account, from "Mitt konto".
  Over [MCP](https://modelcontextprotocol.io) at `/mcp` it reads their quizzes and
  shared ones, and creates, changes, deletes and shares their own; it can add,
  change, remove or move a single question without sending the others. It puts pictures
  on their questions by giving a public `https` address: Kohaat fetches it (never
  from its own network), scales it, turns it into a JPEG and checks it like any
  other. Kohaat is its own OAuth authorization server for this; a new password
  disconnects every assistant.
- A game lives in the server's memory. Quizzes, accounts and images are stored
  in SQLite and on disk under the data directory.

## Development

Requires [Bun](https://bun.sh) 1.4.

```sh
bun install
bun run dev            # server :8080, client with hot reload :5173, stand-in for Google :8790
```

Open <http://localhost:5173>. Logging in goes to a stand-in for Google where you
type any address and name; `admin@example.com` is the admin. The code for an
email account is written to the server's log. No settings file is needed; to
change a local setting, copy `.env.example` to `.env` and edit it.

To run the production build on your own machine, `bun run build`, then
`bun run start:local`, with `bun run dev:google` beside it.

| Command | Purpose |
|---|---|
| `bun test` | All tests |
| `bun run typecheck` | TypeScript check |
| `bun run build` | Production build into `dist/` |
| `bun run start` | Run the production build |
| `bun run start:local` | The same on your own machine, with local settings |

## Layout

| Path | Contents |
|---|---|
| `src/game` | The rules of a game: pure TypeScript, no I/O, time passed in |
| `src/shared` | Types and validation used by both server and client |
| `src/server` | HTTP API, WebSocket protocol, SQLite, accounts |
| `src/client` | The React app; all Swedish texts are in `texts.ts` |
| `deploy/runtime` | The bundle registered with `rmstdope-infra` |

## Themes

The game screens (shared screen and phones) are themeable. The host picks a
theme when opening a game and the server tells every screen, so all of them look
alike. The markup is the same for every theme; `src/client/game.css` holds
the structure and documents the hooks a theme can style.

To add a theme:

1. Add its id to `THEMES` in `src/shared/themes.ts`.
2. Add `src/client/themes/<id>.css`, with every rule scoped to
   `.game[data-theme="<id>"]`, and import it in `src/client/main.tsx`. The same
   file styles the theme's small picture, `.theme-picture[data-theme="<id>"]`.
3. Add its name to `themes` in `src/client/texts.ts`.

## Working on it with Cerebro

Work on Kohaat is done by a fleet of agents run by
[Cerebro](https://github.com/rmstdope/cerebro), mounted as a submodule at `.cerebro/cerebro`. Work
is filed as beads (`bd`, prefix `kh`), ranked by a person, built in worktrees and merged through
pull requests. `CLAUDE.md` is what the agents read; the declarations are in `.cerebro/`
(`project.conf`, `roster.conf`, `agents.conf`).

```sh
git submodule update --init --recursive   # once per clone
bd bootstrap                              # once per clone: fetch the board
.cerebro/cerebro/scripts/cerebro-tui      # the fleet view
```

A merge to `main` deploys to production, so the fleet's merges do too.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | The Google app; without them nobody can log in with Google |
| `SMTP_URL`, `MAIL_FROM` | none | The mail service (`smtps://user:password@host:465`) and the sender; without them email accounts are not offered |
| `MAIL_FAKE` | none | Writes the codes to the log instead; ignored when `NODE_ENV` is `production` |
| `ADMIN_EMAIL` | none | The address of the admin's account |
| `CONTACT_EMAIL` | none | Contact address on `/privacy` |
| `GOOGLE_FAKE_URL` | none | A local stand-in for Google; ignored when `NODE_ENV` is `production` |
| `DATA_DIR` | `./data` | SQLite database and uploaded images |
| `PORT` | `8080` | Listening port |
| `STATIC_DIR` | unset | Built client to serve; unset in development |
| `REVISION` | `development` | Published at `/release.json` |

## Deployment

Every push to `main` runs the tests, publishes an image to GHCR and uploads a
`deployment-manifest` artifact, which `rmstdope-infra` on the VPS picks up.
The deploy bundle in `deploy/runtime` is frozen at registration: changing it
means registering the app again.

In production the settings live in the server's environment file. The Google
app is an OAuth client of type "Web application" with the redirect URI
`https://kohaat.rmstdope.eu/api/auth/google/callback` and the privacy policy
`https://kohaat.rmstdope.eu/privacy`.

To offer accounts with email, put `SMTP_URL` and `MAIL_FROM` of a mail service
in the same environment file; any service that speaks SMTP will do. The
password in `SMTP_URL` must be percent-encoded.

Database migrations in `src/server/db.ts` must stay backward-compatible,
because a rollback restores the previous image against the migrated database.
