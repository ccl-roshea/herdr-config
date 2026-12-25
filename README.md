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
- Minimum Herdr: 0.1.21 (from v0.3.0). Layouts `tree` and `cao` are copies of Herdr 0.1.21's `main` with CAO blocks; on an older Herdr they may not load.

### Layouts

| Layout | What it is | From |
|---|---|---|
| `cao` | the CAO window: CAO sessions, their agents, Schedules and Workflows | v0.1.0 |
| `focus` | one space at a time, with a status line | v0.2.0 |
| `tree` | Herdr's `main` with the CAO sessions list, an Agents list (`tree-side`) and the CAO status bar; `ctrl-shift-a` swaps it with `main` | v0.3.0 |

### Install layout

Each release carries one tarball, `herdr-config-<version>.tar.gz`, with one top folder
`herdr-config-<version>/`; the paths below are inside it. `cfg` pins the tarball's sha256 and links each file, not
the folder (Herdr writes its own type files into a mod folder). How to release: `docs/release/README.md`.

| Path in the tarball | Files | Where `cfg` links it | From |
|---|---|---|---|
| `dist/mods/cao-window-side/` | `main.js`, `mod.json`, `crown.svg`, `pin-filled.svg`, `pin-tilted.svg` | `~/.config/herdr-app/mods/cao-window-side/` | v0.1.0 |
| `dist/mods/cao-window-status/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/cao-window-status/` | v0.1.0 |
| `dist/mods/cao-window-tabs/` | `main.js`, `mod.json`, `flows.svg`, `workflows.svg` | `~/.config/herdr-app/mods/cao-window-tabs/` | v0.1.0 |
| `dist/mods/cao-window-panel/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/cao-window-panel/` | v0.1.0 |
| `layouts/cao.json` | `cao.json` | `~/.config/herdr-app/layouts/cao.json` | v0.1.0 |
| `mods/focus-status/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/focus-status/` | v0.2.0 |
| `mods/files-key/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/files-key/` | v0.2.0 |
| `mods/changes-key/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/changes-key/` | v0.2.0 |
| `mods/worktree-key/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/worktree-key/` | v0.2.0 |
| `mods/teardown-key/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/teardown-key/` | v0.2.0 |
| `layouts/focus.json` | `focus.json` | `~/.config/herdr-app/layouts/focus.json` | v0.2.0 |
| `config/keys.json` | `keys.json` | `~/.config/herdr-app/keys.json` | v0.2.0 |
| `config/programs.json` | `programs.json` | `~/.config/herdr-app/programs.json` | v0.2.0 |
| `config/AGENTS.local.md` | `AGENTS.local.md` | `~/.config/herdr-app/AGENTS.local.md` | v0.2.0 |
| `bin/handoff` | `handoff` | `/usr/bin/handoff` | v0.2.0 |
| `bin/teardown` | `teardown` | `/usr/bin/teardown` | v0.2.0 |
| `bin/herdr-recover` | `herdr-recover` | `/usr/bin/herdr-recover` | v0.2.0 |
| `claude-marketplace/` | `.claude-plugin/marketplace.json`, `plugins/herdr-recover/.claude-plugin/plugin.json`, `plugins/herdr-recover/session-label` | a path `cfg` chooses; the plugin is installed from the marketplace `herdr-config` | v0.2.0 |
| `dist/mods/tree-side/` | `main.js`, `mod.json` | `~/.config/herdr-app/mods/tree-side/` | v0.3.0 |
| `layouts/tree.json` | `tree.json` | `~/.config/herdr-app/layouts/tree.json` | v0.3.0 |

`settings.json` is never in the tarball: it stays in `cfg`, because Herdr writes it.

### The move from `cfg` (v0.2.0)

- Moved from `cfg` (`osheari1/cfg`, `components/herdr`) at commit `f402c08`: the mods `focus-status`, `files-key`,
  `changes-key`, `worktree-key` and `teardown-key`, the Focus layout, `keys.json`, `programs.json`,
  `AGENTS.local.md`, the commands `handoff`, `teardown` and `herdr-recover`, the `herdr-recover` Claude plugin, and
  `cfg`'s tests for them (`test/cfg/`).
- `moved-files.json` lists every moved file with its path in `cfg` and its sha256 there. `npm test` checks it
  (`moved files`): an unchanged file must keep that sha256, a changed one names its reason. It also runs the moved
  tests unchanged (`cfg command tests`: scratch git repositories, stub `herdr-app` and `hc`; skipped with a line when
  `bash`, `git` or `jq` is missing), and the mod check covers the five moved mods.
- Changed in the move: `keys.json` added the `ctrl-shift-a` swap between layouts `cao` and `main` (`cfg`'s cfg#168
  added the same ones). Changed since (#44, #57): `ctrl-shift-a` goes `main` to `tree` and back, `cao` to `main`, and
  `tree` and `cao` gain their own keys; `AGENTS.local.md` lists every binding, `moved-files.json` the reason.
  The Focus swap on `ctrl-shift-m` is unchanged. `AGENTS.local.md` says where each part is edited now. The
  marketplace is renamed. `test/cfg/record` checks this repository's marketplace instead of `cfg`'s declaration.
- Stays in `cfg`: `settings.json`, the theme files, the darkman hook `20-herdr`, and the plugin's declaration
  (`plugins.d`).

### The Claude plugin: marketplace `herdr-config`

- The `herdr-recover` plugin ships in the marketplace `herdr-config` (`claude-marketplace/`), no longer in
  `cfg-desktop`. Its version is `1.0.0` (its `plugin.json`); `cfg`'s declaration of it must say `1.0.0` at the
  `v0.2.0` release.
- The plugin's version here and `cfg`'s declaration change together: a new version here needs the same version in
  `cfg`'s declaration, in the release that ships it (checked by hand, `docs/release/README.md`).
- Once per host, after `cfg sync` installs `v0.2.0`, reinstall the plugin from the new marketplace:

  ```
  claude plugin uninstall herdr-recover@cfg-desktop
  claude plugin marketplace remove cfg-desktop
  claude plugin marketplace add <where cfg links claude-marketplace/>
  claude plugin install herdr-recover@herdr-config
  ```

## Status

- 2026-12-11: empty. The spec is this repository's first issue.
