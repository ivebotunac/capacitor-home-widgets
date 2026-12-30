# Changelog

## 9.0.2 (2026-12-30)

Documentation only. The plugin and its commands work as in 9.0.1.

### Added

- A skill for coding agents: `npx skills add ivebotunac/capacitor-home-widgets`. It sends the agent to the `AGENTS.md` of
  the installed version.
- The guides list the native helpers with their signatures, and show how a widget counts the taps that wait, also for a
  number that belongs to a day.
- The setup guide says which files the commands write belong in git.

## 9.0.1 (2026-12-30)

Documentation only. The plugin and its commands work as in 9.0.0.

### Changed

- The README is a short front page with pictures. The recipes moved into guides of their own in `docs/`, which is in the
  package too, so a coding agent finds them in `node_modules/capacitor-home-widgets/docs/`.

## 9.0.0 (2026-12-24)

First release, for Capacitor 9: `write`, `read`, `clear`, `getActions`, `removeActions`, `getWidgets`, `requestPin`, the `action` event, and the `add`, `sync`, `doctor` and `remove` commands.
