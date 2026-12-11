---
description: Enable, disable, or report mentor mode state
argument-hint: on|off|status
---

Validate that `$ARGUMENTS` is exactly one of `on`, `off`, or `status`. Do not proceed for any other value.

Run the following fixed plugin state command using the validated value as its only argument:

!`node "${CLAUDE_PLUGIN_ROOT}/scripts/claude-state.mjs" "$ARGUMENTS"`

Report the command's exact result. Do not interpret another phrase as a request to take over implementation. Mentor mode exits only through `off` and a Claude Code restart refreshes startup context.
