# herdr-config

Job: hold the operator's Herdr configuration, and release it for `cfg` to install.

- Herdr: the terminal app (`herdr-app`). CAO: CLI Agent Orchestrator.
- Holds: mods, layouts, keys, and the commands that drive Herdr.
- Does not hold: machine configuration. That is `cfg` (`osheari1/cfg`), which also generates Herdr's theme files.
- The CAO mods are a port of CAO's example `examples/herdr-app-cao-window` (tag `v2.6.0`). See `NOTICE`.
- Why its own repository: `cfg`'s `docs/adr/0003-herdr-configuration-lives-in-its-own-repository.md`.

## Origin

- The CAO window code (`lib/`, `mods/cao-window-*`, `test/`, `layouts/cao-window.json`, and the bundler `scripts/bundle.sh`) is ported from https://github.com/awslabs/cli-agent-orchestrator, `examples/herdr-app-cao-window`, tag `v2.6.0`, commit `1e8ca3aef851dca6694c626f354f654ca3c9f53b`.
- License: Apache-2.0 (`LICENSE`, `NOTICE`).
- `upstream-manifest.json` lists every ported file with its sha256 upstream. A ported file changed here carries a one-line notice saying what changed.

## Checks

- Setup: `npm ci` (Node 24 or later).
- `npm test` runs every check in order: build, ported tests, notice, bundle, layout, lint, unit tests and coverage, mod check. It prints one line per check and a summary, and exits non-zero when any check fails.
- A check that cannot run prints `skip <check>: <reason>` and is never counted as passed. Where `herdr-app` is not on `PATH` (as in GitHub's checks), the mod check is skipped this way.
- The mod check runs `herdr-app check` on `dist/mods/<mod>` with a scratch `HOME`; it never reads or writes your Herdr home.
- `npm run build` alone writes the bundled mods to `dist/mods/`.

## Install

- A host gets this through `cfg`: its `herdr` component pins a release tag here.
- Upgrade: raise that pin in `cfg`, then `cfg sync`.

## Status

- 2026-12-11: empty. The spec is this repository's first issue.
