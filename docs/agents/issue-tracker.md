# Issue tracker: GitHub Issues

Tickets for this repo live in GitHub Issues, repo `ccl-roshea/herdr-config`.

- Plain GitHub Issues under a user account: no issue types, no fields, no Project.
- Labels carry the triage role and the category.
- These are the whole rules for this repo.
- Role and category labels: `triage-labels.md`.
- `.scratch/` is not the tracker. Never write a ticket there.

## Rules

- An open issue carries one role label and one category label. A closed one keeps its category label, and `wontfix` keeps its role label too.
- Goals and Plans live in the organisation `caracalcorp`: `~/rs/pm/docs/agents/github.md`, Kinds. A Ticket here can be a sub-issue of one, across owners: `gh issue create --parent URL ...`, or `gh issue edit URL --add-sub-issue CHILD_URL`.
- Blocking: native "blocked by" only, never a `Blocked by` line in the body. `--blocked-by N,N` on create, or `gh issue edit CHILD --add-blocked-by BLOCKER`.
  - Open blockers: `gh api repos/ccl-roshea/herdr-config/issues/N --jq .issue_dependencies_summary.blocked_by`. 0 means startable.
  - `gh issue view N --json blockedBy` also lists closed blockers. Filter them: `--jq '[.blockedBy.nodes[] | select(.state == "OPEN")] | length'`.
- A PR that finishes a Ticket: `Closes #N` in its body.
- PRs from outside are not treated as feature requests (`/triage` asks).
- Publish to the tracker: create an issue. No branch or worktree: the issue is not a file.
- `gh` infers the repo from the clone's remote. File issues only into the repo the work belongs to.

## Calls

| Job | Call |
|---|---|
| Create | `gh issue create --title ... --body-file ...` |
| Read | `gh issue view N --json number,title,body,labels,comments` |
| List | `gh issue list --state open --json number,title,body,labels,comments`, with `--label` filters |
| Comment | `gh issue comment N --body-file ...` |
| Label | `gh issue edit N --add-label ...` / `--remove-label ...` |
| Close | Comment the reason first, then `gh issue close N`. `--reason "not planned"` for `wontfix` |

- On an already-closed issue `gh issue close --comment` drops the comment and still exits 0.
