# Form checklist vX.Y.Z

The window checks no test covers, cut down from upstream's `CHECKLIST.md`. Copy this file to
`docs/release/checklists/<version>.md`, write the version in its title, tick each box (`- [x]`) when its line
holds, and merge the copy before the release (`docs/release/README.md`). An unticked box stops the release.

- [ ] Run `npm run window` from a terminal in your Wayland desktop and use only the window it opens, never your own Herdr. It prints the names its fake CAO server refuses; when you close it, it prints that your core and Herdr home are unchanged.
- [ ] New schedule: Schedules, `+`, fill Name, Schedule, Agent profile and Prompt, then Create schedule. The form
      closes and the new schedule's details show it disabled.
- [ ] Edit schedule: open a schedule's details, Edit, pick another preset, Save changes. The details show the
      new times.
- [ ] New workflow: Workflows, `+`, a name, keep the template's steps, Validate, then Save workflow. The form
      closes and the workflow is in the list.
- [ ] Edit workflow: open a workflow, Edit, change its text, Validate, then Save changes. The form closes and
      the details show the change.
- [ ] Refused name, the `New session` form: `+`, Session name `alpha` (a CAO session that exists), Launch. The
      server's error shows under Session name, and every field keeps its input.
- [ ] Refused name, schedule: Name `taken` in New schedule. While you type, "name taken" shows under Name and
      Create schedule stays dimmed; the form keeps its input.
- [ ] Refused name, workflow: Name `taken` in New workflow, Validate, Save workflow. The error shows under Name,
      and the form keeps its input.
- [ ] YOLO (unrestricted tool access): the `New session` form, choose YOLO, a Session name, Launch. A
      confirmation asks you to type the Session name; Launch with YOLO stays dimmed until the typed name matches.
- [ ] Workflow Run: open a workflow, Run, Submit: form closes, run appears in the runs list with its status.

Wayland, by hand:

- [ ] Esc on an edited form asks before it discards it; Keep editing keeps every field.
- [ ] Tab in the `New session` form moves from Session name to Working directory.
- [ ] A layout swap closes an open form.
- [ ] Close on an edited form asks before it discards it.
- [ ] Layout `tree`, times while the window is hidden: hide the window on another workspace, let an agent that has no
      pane change state, and show the window again after 2 minutes. The agent's line says `2m`, not a few seconds.
- [ ] Layout `tree`, where agents run: an agent started after a `cd` sits under its live folder; a detached worktree shows its folder name, not a short commit. Day, night and e-ink; the supervisor runs it by script and pictures.
- [ ] Keys: `ctrl-shift-a` main -> tree -> main, cao -> main; `ctrl-shift-s`/`h`/`u` in `tree` and `cao` as the buttons, one action a press. Day, night and e-ink; the supervisor runs it by script.
- [ ] Keys: `alt-n`/`alt-p` in `tree` step top-level agents, wrapping, also from inside a CAO supervisor's peek; `ctrl-shift-m` `tree` -> `focus` -> back to `tree`; Alt + backtick in `tree`, `focus` and `cao` goes to the last pane, pressed again back. Day, night and e-ink; the supervisor runs it by script.
- [ ] Badges: the theme's fill; letters in the better contrast of the theme's runtime foreground and background, as in `q1-1C.png` (lowest: day 5.09:1, night 4.55:1, e-ink 4.53:1; packet herdr-config-r2-u3-fd-q2); two letters; grey e-ink tells different letters apart. Day, night and e-ink; the supervisor runs it by script and pictures.
- [ ] The `bang` mark's background follows `blocked`, in the `Sessions` block and in `tree`. Day, night and e-ink; the supervisor runs it by script and pictures.
- [ ] Layout `tree`, marks first: one mark column, one time column, a long name cut in the middle; a supervisor's `v`/`>` folds its workers, a blocked one stays, a name click keeps the fold, the fold survives a restart, names at one depth share one x. Day, night and e-ink; the supervisor runs it by script and pictures.
- [ ] Layout `tree`, the `Sessions` block: the highlighted row comes into view on a highlight change only; a wheel scroll stays. Day, night and e-ink; the supervisor runs it by script and pictures.
