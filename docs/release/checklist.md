# Form checklist vX.Y.Z

The window checks no test covers, cut down from upstream's `CHECKLIST.md`. Copy this file to
`docs/release/checklists/<version>.md`, write the version in its title, tick each box (`- [x]`) when its line
holds, and merge the copy before the release (`docs/release/README.md`). An unticked box stops the release.

- [ ] Run `npm run window` from a terminal in your Wayland desktop and use only the window it opens, never
      your own Herdr. It prints the names its fake CAO server refuses; when you close it, it prints that your core
      and Herdr home are unchanged.
- [ ] New schedule: Schedules, `+`, fill Name, Schedule, Agent profile and Prompt, then Create schedule. The form
      closes and the new schedule's details show it disabled.
- [ ] Edit schedule: open a schedule's details, Edit, pick another preset, Save changes. The details show the
      new times.
- [ ] New workflow: Workflows, `+`, a name and a source, Validate, then Save. The form closes and the workflow
      is in the list.
- [ ] Edit workflow: open a workflow, Edit, change its text, Validate, then Save. The form closes and the
      details show the change.
- [ ] Refused name, New CAO session: `+`, Session name `alpha` (a CAO session that exists), Launch. The
      server's error shows under Session name, and every field keeps its input.
- [ ] Refused name, schedule and workflow: Name `taken` in New schedule and in New workflow (Save). The error
      shows under Name, and the form keeps its input.
- [ ] YOLO (unrestricted tool access): New CAO session, choose YOLO, a Session name, Launch. A confirmation
      asks you to type the Session name; Launch with YOLO stays dimmed until the typed name matches.
- [ ] Workflow Run: open a workflow, Run, Submit: form closes, run appears in the runs list with its status.

Wayland, by hand:

- [ ] Esc on an edited form asks before it discards it; Keep editing keeps every field.
- [ ] Tab in New CAO session moves from Session name to Working directory.
- [ ] A layout swap closes an open form.
- [ ] Close on an edited form asks before it discards it.
