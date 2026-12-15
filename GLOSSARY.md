# herdr-config

The operator's Herdr configuration: its mods, layouts, keys and the commands that drive Herdr.

## Language

**Mod**:
A piece of Herdr's interface that Herdr loads from the operator's files: a block of a layout, a dialog or a key target.
_Avoid_: plugin (a Claude plugin), extension, widget

**CAO session**:
One run of CAO's agents working together: a supervisor and the workers it starts.
_Avoid_: session (unqualified), space (Herdr's word for where its terminals show)

**CC session**:
One Claude Code conversation, in one terminal.
_Avoid_: session (unqualified), CAO session

**Focus layout**:
Herdr's bare window: only the open panes and a status line, swapped with the full window by one key.
_Avoid_: zen mode, fullscreen, terminals layout

**Recover**:
Bringing back the **CC sessions** a crash or a reboot ended, each in the pane it ran in, as one act the operator starts.
_Avoid_: restore, resume (one conversation, Claude's word), reattach

**Teardown**:
Ending a worktree's work once its branch is merged: its agents exit cleanly, then its space, checkout and local branch go, as one act the operator starts.
_Avoid_: cleanup (cfg's package removal), wrap-up, close
