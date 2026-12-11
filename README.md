# herdr-config

Job: hold the operator's Herdr configuration, and release it for `cfg` to install.

- Herdr: the terminal app (`herdr-app`). CAO: CLI Agent Orchestrator.
- Holds: mods, layouts, keys, and the commands that drive Herdr.
- Does not hold: machine configuration. That is `cfg` (`osheari1/cfg`), which also generates Herdr's theme files.
- The CAO mods are a port of CAO's example `examples/herdr-app-cao-window` (tag `v2.6.0`). See `NOTICE`.
- Why its own repository: `cfg`'s `docs/adr/0003-herdr-configuration-lives-in-its-own-repository.md`.

## Install

- A host gets this through `cfg`: its `herdr` component pins a release tag here.
- Upgrade: raise that pin in `cfg`, then `cfg sync`.

## Status

- 2026-12-11: empty. The spec is this repository's first issue.
