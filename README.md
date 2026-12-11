# OMP Mentor Mode

`omp-mentor-mode` is a first-class OMP extension for coaching a user through implementation without taking ownership of the patch.

## Installation

Install from GitHub for the current user:

```sh
omp plugin install https://github.com/cadworks-janfincke/omp-mentor-mode.git
```

Restart OMP, confirm the plugin is healthy, then enable mentor mode when needed:

```sh
omp plugin doctor omp-mentor-mode
omp
```

In OMP, run:

```text
/mentor on
/mentor status
```

Mentor mode starts off after installation. Its state persists for the active OMP profile, so use `/mentor off` when you want normal implementation access again.

For local development, clone the repository and link it instead of installing the remote package:

```sh
git clone https://github.com/cadworks-janfincke/omp-mentor-mode.git
cd omp-mentor-mode
omp plugin link .
```

## Commands

- `/mentor on` — enable mentor mode for the current OMP profile.
- `/mentor off` — disable mentor mode.
- `/mentor status` — report the current state.

State starts off after installation and persists in the active profile's agent directory. A new OMP process adopts persisted state; already-running processes retain their startup state until restart.

## Behavior

When enabled, OMP:

- injects a hidden mentor contract before each agent turn;
- keeps product changes with the user;
- blocks direct writes and edits inside the session workspace roots, including `--add-dir` roots;
- permits read-only delegation only through `scout`, `reviewer`, or `security-reviewer`;
- permits read-only shell commands and narrow build/test checks;
- permits temporary or teaching files outside workspace roots;
- shows a `mentor` status indicator;
- restores ordinary tool access only after `/mentor off` and a new turn.

## Development

```sh
bun test
bun run check
omp plugin link C:\Users\JanFincke\.omp\agent\plugins\omp-mentor-mode
```

The plugin intentionally has no configurable strictness presets. Its coaching and patch boundaries are one fixed contract.
