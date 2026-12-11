import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  MENTOR_CONTEXT,
  MENTOR_TASK_CONTRACT,
  decideMentorOperation,
} from "../core/mentor.js";
import { readMentorState } from "../core/state.js";

const READ_ONLY_AGENTS = ["Explore", "Plan"];
const READ_ONLY_TOOLS = {
  AskUserQuestion: true,
  Glob: true,
  Grep: true,
  LSP: true,
  Read: true,
  Skill: true,
  TodoWrite: true,
  WebFetch: true,
  WebSearch: true,
};

export function claudeStatePath(env = process.env) {
  if (env.CLAUDE_MENTOR_STATE_FILE) return path.resolve(env.CLAUDE_MENTOR_STATE_FILE);
  const configDir = env.CLAUDE_CONFIG_DIR ?? path.join(env.HOME ?? env.USERPROFILE ?? os.homedir(), ".claude");
  return path.join(configDir, "plugin-state", "mentor-mode.json");
}

function pathsFromClaudeInput(input) {
  const found = [];
  for (const key of ["file_path", "notebook_path", "path"]) {
    if (typeof input[key] === "string") found.push(input[key]);
  }
  if (Array.isArray(input.paths)) {
    for (const item of input.paths) if (typeof item === "string") found.push(item);
  }
  return found;
}

function policyOptions(input) {
  const cwd = typeof input.cwd === "string" ? path.resolve(input.cwd) : process.cwd();
  const roots = [...new Set([cwd, process.env.CLAUDE_PROJECT_DIR ? path.resolve(process.env.CLAUDE_PROJECT_DIR) : cwd])];
  return { cwd, roots, readOnlyAgents: READ_ONLY_AGENTS };
}

export function evaluateClaudeToolCall(event) {
  const input = event.tool_input && typeof event.tool_input === "object" ? event.tool_input : {};
  const options = policyOptions(event);

  if (event.tool_name === "Bash") {
    return decideMentorOperation({ type: "shell", command: String(input.command ?? "") }, options);
  }

  if (["Write", "Edit", "MultiEdit", "NotebookEdit"].includes(event.tool_name)) {
    return decideMentorOperation({ type: "write", tool: event.tool_name, paths: pathsFromClaudeInput(input) }, options);
  }

  if (event.tool_name === "Agent" || event.tool_name === "Task") {
    const agent = typeof input.subagent_type === "string" ? input.subagent_type : "";
    if (input.resume) {
      return { block: true, reason: "Mentor mode blocks resumed subagents because their prior permission state cannot be verified." };
    }
    const decision = decideMentorOperation(
      { type: "delegate", agents: agent ? [agent] : [], prompt: String(input.prompt ?? "") },
      options,
    );
    if ("allow" in decision) {
      return { ...decision, updatedInput: { ...input, prompt: decision.prompt, mode: "plan" } };
    }
    return decision;
  }

  if (READ_ONLY_TOOLS[event.tool_name]) return { allow: true };
  return decideMentorOperation({ type: "opaque", tool: event.tool_name ?? "unknown tool" }, options);
}

export async function handleClaudeHook(event, env = process.env) {
  if (!(await readMentorState(claudeStatePath(env)))) return undefined;

  if (event.hook_event_name === "SessionStart" || event.hook_event_name === "UserPromptSubmit") {
    return {
      hookSpecificOutput: {
        hookEventName: event.hook_event_name,
        additionalContext: MENTOR_CONTEXT,
      },
    };
  }

  if (event.hook_event_name === "SubagentStart") {
    return {
      hookSpecificOutput: {
        hookEventName: "SubagentStart",
        additionalContext: MENTOR_TASK_CONTRACT,
      },
    };
  }

  if (event.hook_event_name !== "PreToolUse") return undefined;
  const decision = evaluateClaudeToolCall(event);
  if ("block" in decision) {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: decision.reason,
      },
    };
  }
  if (decision.updatedInput) {
    return {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "allow",
        updatedInput: decision.updatedInput,
      },
    };
  }
  return undefined;
}

async function readStdin() {
  let content = "";
  for await (const chunk of process.stdin) content += chunk;
  return JSON.parse(content);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = await handleClaudeHook(await readStdin());
  if (output) process.stdout.write(`${JSON.stringify(output)}\n`);
}
