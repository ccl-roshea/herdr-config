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
