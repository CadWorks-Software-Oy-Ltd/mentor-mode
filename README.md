# Mentor Mode

Mentor Mode coaches a user through implementation without taking ownership of the patch. One shared core supplies the teaching contract, workspace protection, shell policy, delegation rules, and state format; host adapters provide the integration for OMP and Claude Code.

## Install for OMP

```sh
omp plugin install https://github.com/cadworks-janfincke/omp-mentor-mode.git
```

Restart OMP and verify the plugin:

```sh
omp plugin doctor omp-mentor-mode
omp
```

Enable it inside OMP with `/mentor on`.

## Install for Claude Code

Claude Code 2.1.275 or later can add the repository as a marketplace and install the plugin in one step:

```sh
claude plugin install mentor-mode --marketplace cadworks-janfincke/omp-mentor-mode
```

Restart Claude Code after installation. Inside Claude Code, run:

```text
/mentor on
/mentor status
```

Use `/mentor off` to disable the policy. Restart Claude Code after changing state so startup context is refreshed.

## Commands

Both adapters expose the same command surface:

- `/mentor on` — enable mentor mode for the active host profile.
- `/mentor off` — disable mentor mode.
- `/mentor status` — report the current state.

Mode starts off after installation and persists in the host's user configuration directory.

## Behavior

When enabled, Mentor Mode:

- injects the same hidden coaching contract into each agent turn;
- keeps product changes with the user;
- blocks workspace writes and pathless side-effect tools;
- permits read-only delegation only through host-specific agents;
- permits read-only shell commands and narrow build/test checks;
- permits temporary or teaching files outside workspace roots;
- restores ordinary tool access only after `/mentor off`.

Host mappings:

| Host | Read-only delegation | Mode indicator | State |
|---|---|---|---|
| OMP | `scout`, `reviewer`, `security-reviewer` | Persistent `Mentor mode enabled` status | OMP profile `plugin-state/omp-mentor-mode.json` |
| Claude Code | `Explore`, `Plan` | `/mentor status` response | `$CLAUDE_CONFIG_DIR/plugin-state/mentor-mode.json`, otherwise `~/.claude/...` |

Claude Code enforces policy through `SessionStart`, `UserPromptSubmit`, `PreToolUse`, and `SubagentStart` hooks. It has no plugin-controlled status bar, so status is exposed by the command rather than a persistent indicator.

## Local development

```sh
git clone https://github.com/cadworks-janfincke/omp-mentor-mode.git
cd omp-mentor-mode
bun install
bun run check
bun run check:claude
```

Test OMP from source:

```sh
omp plugin link .
```

Test Claude Code from source:

```sh
claude --plugin-dir .
```

The plugin intentionally has no configurable strictness presets. Its coaching and patch boundaries are one fixed core contract.
