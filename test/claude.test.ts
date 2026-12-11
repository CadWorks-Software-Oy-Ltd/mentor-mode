import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { claudeStatePath, evaluateClaudeToolCall, handleClaudeHook } from "../src/adapters/claude.js";
import { writeMentorState } from "../src/core/state.js";

let directory: string;
let statePath: string;
const env: NodeJS.ProcessEnv = {};

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "claude-mentor-mode-"));
  statePath = path.join(directory, "state.json");
  env.CLAUDE_MENTOR_STATE_FILE = statePath;
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("Claude Code tool policy", () => {
  test("blocks workspace edits and unsafe shell commands", () => {
    expect(evaluateClaudeToolCall({ tool_name: "Edit", tool_input: { file_path: "src/app.ts" }, cwd: "C:\\Repo" })).toMatchObject({ block: true });
    expect(evaluateClaudeToolCall({ tool_name: "Bash", tool_input: { command: "git checkout -- src/app.ts" }, cwd: "C:\\Repo" })).toMatchObject({ block: true });
  });

  test("allows narrow checks and files outside the workspace", () => {
    expect(evaluateClaudeToolCall({ tool_name: "Bash", tool_input: { command: "dotnet test" }, cwd: "C:\\Repo" })).toEqual({ allow: true });
    expect(evaluateClaudeToolCall({ tool_name: "Write", tool_input: { file_path: "C:\\Temp\\example.ts" }, cwd: "C:\\Repo" })).toEqual({ allow: true });
  });

  test("restricts and annotates subagent delegation", () => {
    const blocked = evaluateClaudeToolCall({ tool_name: "Agent", tool_input: { subagent_type: "general-purpose", prompt: "Fix it" }, cwd: "C:\\Repo" });
    expect(blocked).toMatchObject({ block: true });

    const allowed = evaluateClaudeToolCall({ tool_name: "Agent", tool_input: { subagent_type: "Explore", prompt: "Trace it" }, cwd: "C:\\Repo" });
    expect(allowed).toMatchObject({ allow: true, updatedInput: { mode: "plan" } });
    if ("updatedInput" in allowed) expect(allowed.updatedInput.prompt).toContain("Mentor mode delegation contract");
  });
});

describe("Claude Code lifecycle", () => {
  test("stays silent while disabled", async () => {
    expect(await handleClaudeHook({ hook_event_name: "SessionStart" }, env)).toBeUndefined();
  });

  test("injects context and denies tool calls while enabled", async () => {
    await writeMentorState(true, statePath);

    const context = await handleClaudeHook({ hook_event_name: "UserPromptSubmit" }, env);
    expect(context?.hookSpecificOutput.additionalContext).toContain("[MENTOR MODE ACTIVE]");

    const denied = await handleClaudeHook(
      { hook_event_name: "PreToolUse", tool_name: "Edit", tool_input: { file_path: "src/app.ts" }, cwd: "C:\\Repo" },
      env,
    );
    expect(denied?.hookSpecificOutput.permissionDecision).toBe("deny");
  });

  test("uses a profile-local Claude config directory", () => {
    expect(claudeStatePath({ CLAUDE_CONFIG_DIR: "C:\\ClaudeProfile" })).toBe(path.join("C:\\ClaudeProfile", "plugin-state", "mentor-mode.json"));
  });
});
