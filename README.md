# Mentor Mode

Mentor Mode helps you implement code yourself without the coding agent taking over.

It provides a coaching workflow that:

- keeps implementation changes in your hands;
- guides work through small, verifiable milestones;
- gives focused hints instead of ready-made patches;
- blocks workspace edits while mentor mode is active;
- allows read-only inspection and narrow build/test checks;
- supports OMP and Claude Code through host-specific adapters.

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

```sh
claude plugin install mentor-mode --marketplace cadworks-janfincke/omp-mentor-mode
```

Claude Code 2.1.275 or later is required. Restart Claude Code after installation, then run `/mentor on`.

## Commands

Both adapters expose the same commands:

- `/mentor on` — enable mentor mode
- `/mentor off` — disable mentor mode
- `/mentor status` — show the current state

Mode starts off and persists in the active host profile's configuration.

## Behavior

When enabled, Mentor Mode:

- leaves implementation changes to you;
- presents small, ordered milestones;
- gives focused hints instead of complete patches;
- blocks edits inside the workspace;
- allows read-only inspection and targeted checks;
- restricts delegation to read-only agents.

Both hosts use the same policy. Each adapter maps it to the host's tools, hooks, commands, and state storage.

| Host | Read-only agents | Status |
|---|---|---|
| OMP | `scout`, `reviewer`, `security-reviewer` | Persistent **Mentor mode enabled** indicator |
| Claude Code | `Explore`, `Plan` | `/mentor status` |

Claude Code does not provide a plugin-controlled status bar, so status is exposed through `/mentor status`.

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

The plugin intentionally has one fixed coaching policy. There are no configurable strictness presets.
