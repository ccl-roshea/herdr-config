# herdr-config

Job: hold the operator's Herdr configuration, and release it for `cfg` to install.

## Rules

- `herdr-app check <mod folder>` passes for every mod before a commit that touches it.
- Herdr's own API guide is `~/.config/herdr-app/AGENTS.md`. The app rewrites it on start: read it there, never copy it here.
- Ported CAO code stays Apache-2.0: keep `LICENSE` and `NOTICE`.
- Say "CAO session" or "CC session", never a bare "session" (`GLOSSARY.md`).

## Agent skills

### Issue tracker

GitHub Issues in `ccl-roshea/herdr-config`, via `gh`. A spec is a parent issue, its tickets sub-issues; blocking is native. See `docs/agents/issue-tracker.md`.

### Triage labels

GitHub labels: the five default state roles, `bug` / `enhancement` for category, `wayfinder:*` for wayfinder. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
