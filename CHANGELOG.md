# Changelog

All notable changes to open-pomodoro are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-22

The first release.

### Added

- Full-screen TUI with a timer, stats, history and settings, switched with `1`–`4`.
- Timer with focus sessions, short and long breaks, a daily goal, pausing, skipping breaks and abandoning focus sessions.
- Tags, notes and internal and external interruptions for focus sessions.
- Desktop notifications and a chime when a session ends, with the terminal bell when neither is available and over SSH.
- Automatic start of the next session, if turned on.
- Sessions that keep counting with the TUI closed and are picked up when `pomo` opens again.
- Stats: today, the week with the daily goal, tags, goal streaks, completed and abandoned sessions, and a heatmap.
- History: change the tag or note of past sessions, delete them, or add one you forgot to time.
- CLI commands for scripts and status bars: `start`, `pause`, `resume`, `skip`, `abandon`, `status [--json]`, `stats`, `export`, `import` and `config`.
- JSON backup and restore, merged with existing data or replacing it, and CSV export of sessions.
- Local SQLite database, in the platform's data folder or in `POMO_DATA_DIR`.
- `NO_COLOR` turns off the colors of the TUI.
- A copy of the database before an update changes its format, and a clear error when an older `pomo` opens a database from a newer one.
- Runs on Node.js 22.22+, 24.15+ and 26+. Tested on Linux, and CI runs the tests on Linux, macOS and Windows. On an older Node, `pomo` says which versions work.

[Unreleased]: https://github.com/dornach-aleksander-kruk/open-pomodoro/compare/v1.0.0...main
[1.0.0]: https://github.com/dornach-aleksander-kruk/open-pomodoro/releases/tag/v1.0.0
