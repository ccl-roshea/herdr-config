# Issue tracker: GitHub Issues

Issues and specs for this repo live in GitHub Issues, repo `ccl-roshea/herdr-config`.

- Plain GitHub Issues under a user account: no issue types, no fields, no Project.
- Labels carry the triage role and the category.
- These are the whole rules for this repo.
- Role and category labels: `triage-labels.md`.
- `.scratch/` is not the tracker. Never write a ticket, spec or map there.

## Rules

- An open issue carries one role label and one category label, except a Map and its Decisions (Wayfinding, below). A closed one keeps its category label, and `wontfix` keeps its role label too.
- A Spec is one issue. Its Tickets are its sub-issues: `gh issue create --parent SPEC ...`, or `gh issue edit SPEC --add-sub-issue CHILD`.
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

## Wayfinding

- Map: one issue labelled `wayfinder:map`, holding the Notes, Decisions so far and Fog body.
- Decision: a sub-issue of the Map, labelled `wayfinder:research`, `wayfinder:prototype`, `wayfinder:grilling` or `wayfinder:task`. A Map and its Decisions carry only `wayfinder:*` labels: no role, no category.
- Frontier: the Map's open sub-issues (`gh issue view MAP --json subIssues`), less any with an open blocker or an assignee. First in Map order wins.
- Claim: `gh issue edit N --add-assignee @me`, the session's first write.
- Resolve: comment the answer, close the issue, add a gist and link to the Map's Decisions so far.
