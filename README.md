<p align="center">
  <img src="https://raw.githubusercontent.com/dornach-aleksander-kruk/open-pomodoro/main/assets/logo.svg" alt="open-pomodoro logo" width="160" height="160">
</p>

<h1 align="center">open-pomodoro</h1>

<p align="center">
  A Pomodoro timer and logger for your terminal, written in TypeScript.<br>
  Focus in 25-minute blocks, hit your daily goal, and see where your time went.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/open-pomodoro"><img alt="npm version" src="https://img.shields.io/npm/v/open-pomodoro?color=E5484D"></a>
  <img alt="license: MIT" src="https://img.shields.io/badge/license-MIT-2E9E50">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Node.js 22, 24, 26+" src="https://img.shields.io/badge/Node.js-22%20%7C%2024%20%7C%2026%2B-5FA04E?logo=nodedotjs&logoColor=white">
  <a href="https://github.com/dornach-aleksander-kruk/open-pomodoro/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dornach-aleksander-kruk/open-pomodoro/actions/workflows/ci.yml/badge.svg"></a>
</p>

---

## Install

You need [Node.js](https://nodejs.org) 22.22.2+, 24.15+ or 26+.

```bash
npm install -g open-pomodoro
pomo
```

Or try it without installing: `npx open-pomodoro`. To update, run `npm install -g open-pomodoro@latest`.

## Features

- **Plain Node, no native addons.** It needs no GUI toolkit, so it should run wherever Node does. See [Platforms](#platforms) for what has been tested.
- **Full-screen TUI.** A big countdown, a progress bar and your daily goal, controlled from the keyboard.
- **Scriptable CLI.** Use `pomo start`, `pomo status --json` or `pomo stats --week` from scripts and status bars such as polybar, waybar or tmux.
- **Configurable timer.** Focus sessions default to 25 minutes, short breaks to 5 minutes and long breaks to 15 minutes. A long break comes after every 4 focus sessions. All of these can be changed.
- **Daily goal.** The default goal is 16 focus sessions a day, and you can set your own. Only completed sessions count toward it.
- **Tags.** Assign each session to a task or project, and see how your focus time splits between them.
- **Notes and interruptions.** Add a note to a session and count internal and external interruptions. A focus session stopped early is logged as abandoned and doesn't count toward the goal: a Pomodoro is indivisible.
- **Notifications and sound.** You get a native desktop notification and a chime when a session or a break ends. If neither is available, the terminal bell rings instead.
- **Stats.**
  - Totals for today and for the week, with the daily goal shown on the chart
  - GitHub-style heatmap
  - Per-tag breakdown
  - Goal streaks
  - Completed vs. abandoned focus sessions
- **History.** Change the tag or note of past sessions, delete them, or add one you forgot to time.
- **Import and export.**
  - JSON for a full backup and restore, either merged with your existing data or replacing it
  - CSV export of sessions for spreadsheets
- **Local-first.** All data stays in a single SQLite file on your machine.
- **Never loses a session.** The timer is based on timestamps rather than ticks. If you close the terminal, reopen `pomo` and it picks up where you left off.

## Usage

```bash
pomo                              # open the TUI

pomo start                        # start what's next: focus, or the break that's due
pomo start --tag writing          # tag it; the tag is created if it's new
pomo start --minutes 50           # one-off length
pomo start --kind long            # focus, short or long
pomo pause | resume
pomo skip                         # end a break early
pomo abandon                      # stop a focus session early; it won't count
pomo status                       # what's running and today's progress
pomo status --json                # the same as JSON, for status bars and scripts

pomo stats                        # today
pomo stats --week                 # this week, day by day
pomo stats --from 2026-03-01 --to 2026-03-31 --json

pomo export backup.json           # full JSON backup (--csv or a .csv name for sessions as CSV)
pomo export --csv                 # to stdout
pomo import backup.json           # merge into your data, keeping your settings
pomo import backup.json --replace # restore exactly the backup; asks first (or --yes)

pomo config get                   # all settings
pomo config set dailyGoal 12
pomo config reset focusMinutes
```

A session that ran out while nothing was open is completed at the moment it ran out, the next time any `pomo` command runs. Commands exit with code 1 and a short message on stderr when something can't be done.

### TUI keys

`1`–`4` switch between the timer, stats, history and settings. The timer keeps running and alerts you in every view. `?` shows the keys of the current view and `q` quits.

Set [`NO_COLOR`](https://no-color.org) to any value to turn colors off.

**Timer**

| Key       | Action                                  |
| --------- | --------------------------------------- |
| `space`   | start / pause / resume                  |
| `s`       | skip the break, running or due          |
| `x`       | abandon the focus session (asks first)  |
| `i` / `e` | log an internal / external interruption |
| `t`       | pick, create, rename or archive a tag   |
| `n`       | note for the current or last focus      |

**Stats**: today, goal streak, a week with the daily goal marked, its tags, and a heatmap of as many weeks as fit (a full block is a day with the goal met).

| Key     | Action                |
| ------- | --------------------- |
| `←` `→` | earlier or later week |

**History**: one day at a time.

| Key                | Action                                    |
| ------------------ | ----------------------------------------- |
| `←` `→`            | earlier or later day                      |
| `page up` / `down` | a week earlier or later                   |
| `↑` `↓`            | choose a session                          |
| `a`                | add a completed focus session             |
| `t` / `n`          | change the tag or note of a focus session |
| `d`                | delete the session (asks first)           |

Times and statuses of logged sessions can't be edited: delete the session and add it again. An added session can't overlap another one or end in the future.

**Settings**

| Key     | Action                             |
| ------- | ---------------------------------- |
| `↑` `↓` | choose a setting                   |
| `←` `→` | change it by one step              |
| `enter` | type a value, or switch on and off |
| `r`     | back to the default                |

Quitting doesn't stop a running session: it keeps counting, and `pomo` picks it up when you open it again. Only an open TUI can alert you, though. The TUI reads the database every second, so `pomo pause` in another terminal shows up in it right away.

When a session ends you get a desktop notification and a chime. Turn them off with `pomo config set notifications off` and `pomo config set sound off`. If no sound player is found, and always over SSH, the terminal bell rings instead of the chime. To start the next session by itself, set `autoStartBreaks` or `autoStartFocus` to `on`. A session that ended more than a minute ago, for example while the laptop was asleep, is only mentioned on screen.

## Platforms

| Platform       | Status                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------- |
| Linux (Ubuntu) | Tested by hand and in CI: TUI, CLI commands, desktop notifications and sound                    |
| macOS          | Automated tests, including the TUI, pass in CI. Notifications and sound not checked by hand yet |
| Windows        | Automated tests of the CLI pass in CI. The TUI, notifications and sound not checked yet         |
| WSL            | Should work, not tested yet                                                                     |
| Over SSH       | Should work, not tested yet. The terminal bell instead of the chime is only covered by tests    |

CI runs the tests on Linux, macOS and Windows with Node 22, 24 and 26. If you try `pomo` on a platform that isn't fully tested yet, please open an issue and say how it went.

## Your data

Data is stored in `pomo.sqlite` in the platform's data folder (for example `~/.local/share/open-pomodoro` on Linux), or in `POMO_DATA_DIR` when it is set.

When an update of `pomo` changes the database format, it first copies your data to `pomo-before-<migration>.sqlite` in the same folder. An older `pomo` refuses to open a database that a newer one has updated. To go back to the older version, close `pomo`, move `pomo.sqlite` and any `pomo.sqlite-wal` and `pomo.sqlite-shm` files elsewhere, and rename the copy to `pomo.sqlite`. Sessions logged after the update won't be in it.

## Default settings

| Setting                 | Default                                                |
| ----------------------- | ------------------------------------------------------ |
| Focus session           | 25 min                                                 |
| Short break             | 5 min                                                  |
| Long break              | 15 min                                                 |
| Long break every        | 4 focus sessions                                       |
| Daily goal              | 16 focus sessions                                      |
| Auto-start next session | off                                                    |
| Day starts at           | 04:00 (late-night work counts toward the previous day) |

## Tech stack

| Layer         | Choice                                                                             |
| ------------- | ---------------------------------------------------------------------------------- |
| TUI           | [Ink](https://github.com/vadimdemedes/ink): React for the terminal                 |
| CLI           | commander                                                                          |
| Runtime       | Node.js 22.22+, 24.15+ or 26+ (ESM)                                                |
| Database      | SQLite via built-in `node:sqlite` + [Drizzle ORM](https://orm.drizzle.team) 1.0 RC |
| Notifications | node-notifier                                                                      |
| Validation    | zod                                                                                |
| Tests         | Vitest + ink-testing-library                                                       |
| Tooling       | pnpm workspaces, tsdown, ESLint, Prettier, Docker                                  |

## Project layout

```
open-pomodoro/
├── packages/
│   ├── core/       # pure domain: timer state machine, stats, import/export (no I/O)
│   └── storage/    # Drizzle schema, migrations, repositories
├── apps/
│   └── cli/        # the `pomo` binary: Ink TUI + commands
├── docker/         # dev image
└── assets/         # logo
```

## Development

Requirements: Node.js 26+ and pnpm 11, or just Docker.

pnpm runs the project's scripts on Node 26.15 even if your default Node is older: the `devEngines` field in `package.json` makes it download that version.

### On your machine

```bash
pnpm install
pnpm dev               # run the TUI in watch mode
pnpm test              # run all tests: unit + e2e
pnpm typecheck
pnpm lint
pnpm format            # format with Prettier
pnpm build             # bundle apps/cli/dist/main.mjs

pnpm --filter open-pomodoro start --version   # run the CLI once, without watch
```

### Tests

Every feature is covered by both kinds of tests:

- **Unit tests** (`*.test.ts`) sit next to the code in `packages/*` and `apps/cli/src`. TUI components are tested with ink-testing-library. `storage` tests run against in-memory SQLite and against real files, including two connections at once, the way the TUI and a CLI command share the database.
- **End-to-end tests** (`apps/cli/e2e/*.e2e.test.ts`) build the real `pomo` binary and run it as a separate process with a temporary `POMO_DATA_DIR`, so they never touch your data. The TUI runs in a real pseudo-terminal, made with the `script` command on Linux and Python's `pty` module on macOS; those tests are skipped on Windows.
- **Package tests** (`apps/cli/e2e-package`) pack the CLI the way `pnpm publish` does, install the tarball with npm into an empty folder and run the installed `pomo`. They need the network, so `pnpm test` leaves them out. CI runs them.

```bash
pnpm --filter open-pomodoro test:unit
pnpm --filter open-pomodoro test:e2e
pnpm --filter open-pomodoro test:package             # needs the network
pnpm --filter @open-pomodoro/core test:coverage      # fails below 100% lines, 95% branches
pnpm --filter @open-pomodoro/storage test:coverage   # same thresholds
```

### Database changes

The schema lives in `packages/storage/src/schema.ts`. After changing it, generate a migration and commit it with the change:

```bash
pnpm --filter @open-pomodoro/storage db:generate --name <what-changed>
```

`pomo` applies pending migrations when it opens the database. A test fails if the schema and the migrations drift apart. Never rename a released migration: `pomo` compares their names to tell whether a database comes from a newer version.

### In Docker

```bash
docker compose run --rm dev      # run the TUI in watch mode
docker compose run --rm test     # run the test suite
docker compose run --rm check    # typecheck, lint and formatting
```

The source is mounted into the container. Dependencies, the pnpm store and the app's data live in Docker volumes, so they never mix with your local `node_modules`. Desktop notifications can't reach your desktop from inside a container, so check those with `pnpm dev` on your machine.

## Roadmap

- [x] Monorepo, tooling and Docker setup
- [x] `core`: timer state machine, settings, stats, JSON/CSV serializers
- [x] `storage`: schema, migrations, repositories
- [x] CLI commands: `start`, `pause`, `resume`, `skip`, `abandon`, `status`, `stats`, `export`, `import`, `config`
- [x] TUI: timer view, tags, interruptions, notifications, session recovery
- [x] TUI: stats, history, settings
- [x] First release on npm
- [ ] Next, after 1.0: a background daemon, so `pomo` can alert you with the terminal closed

## License

[MIT](https://github.com/dornach-aleksander-kruk/open-pomodoro/blob/main/LICENSE) © 2026 Aleksander Kruk
