import os from "node:os";
import path from "node:path";
import {
  MENTOR_CONTEXT_MARKER,
  collectOmpWorkspaceRoots,
  decideMentorOperation,
  type MentorDecision,
} from "../core/mentor.js";
import { readMentorState, writeMentorState } from "../core/state.js";

const READ_ONLY_AGENTS = ["scout", "reviewer", "security-reviewer"];
const READ_ONLY_TOOLS: Record<string, true> = {
  ask: true,
  find: true,
  glob: true,
  grep: true,
  lsp: true,
  read: true,
  todo: true,
  wait: true,
  web_search: true,
};

export interface OmpPolicyDecision {
  block?: boolean;
  reason?: string;
  input?: Record<string, unknown>;
}

function pathsFromInput(input: Record<string, unknown>): string[] {
  const found: string[] = [];
  for (const key of ["path", "file", "destination", "target"]) {
    const value = input[key];
    if (typeof value === "string") found.push(value);
  }
  for (const key of ["paths", "files", "destinations", "targets"]) {
    const value = input[key];
    if (Array.isArray(value)) {
      for (const item of value) if (typeof item === "string") found.push(item);
    }
  }
  return found;
}

function toOmpDecision(decision: MentorDecision, input?: Record<string, unknown>): OmpPolicyDecision | undefined {
  if ("allow" in decision) return decision.prompt && input ? { input: { ...input, context: decision.prompt } } : undefined;
  return { block: true, reason: decision.reason };
}

export function ompStatePath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.OMP_MENTOR_STATE_FILE) return path.resolve(env.OMP_MENTOR_STATE_FILE);
  const agentDir = env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), ".omp", "agent");
  return path.join(agentDir, "plugin-state", "omp-mentor-mode.json");
}

export { MENTOR_CONTEXT_MARKER, collectOmpWorkspaceRoots, readMentorState, writeMentorState };

export function enforceOmpToolCall(
  toolName: string,
  input: Record<string, unknown>,
  options: { cwd: string; roots: readonly string[] },
): OmpPolicyDecision | undefined {
  const policyOptions = { ...options, readOnlyAgents: READ_ONLY_AGENTS };

  if (toolName === "task") {
    const tasks = Array.isArray(input.tasks) ? input.tasks : [];
    const agents = tasks.flatMap(task => {
      if (!task || typeof task !== "object") return [];
      const agent = (task as Record<string, unknown>).agent;
      return typeof agent === "string" ? [agent] : [];
    });
    return toOmpDecision(
      decideMentorOperation(
        { type: "delegate", agents: tasks.length === agents.length ? agents : [], prompt: String(input.context ?? "") },
        policyOptions,
      ),
      input,
    );
  }

  if (toolName === "bash") {
    return toOmpDecision(
      decideMentorOperation({ type: "shell", command: String(input.command ?? "") }, policyOptions),
    );
  }

  if (toolName === "write" || toolName === "edit" || toolName === "ast_edit") {
    return toOmpDecision(
      decideMentorOperation({ type: "write", tool: toolName, paths: pathsFromInput(input) }, policyOptions),
    );
  }

  if (READ_ONLY_TOOLS[toolName]) return undefined;

  return toOmpDecision(decideMentorOperation({ type: "opaque", tool: toolName }, policyOptions));
}
