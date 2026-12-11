export const MENTOR_CONTEXT_MARKER: string;
export const MENTOR_CONTEXT: string;
export const MENTOR_TASK_CONTRACT: string;

export type MentorDecision =
  | { allow: true; prompt?: string }
  | { block: true; reason: string };

export interface MentorPolicyOptions {
  cwd: string;
  roots: readonly string[];
  readOnlyAgents: readonly string[];
}

export type MentorOperation =
  | { type: "read" }
  | { type: "shell"; command: string }
  | { type: "write"; tool: string; paths: string[] }
  | { type: "delegate"; agents: string[]; prompt: string }
  | { type: "opaque"; tool: string };

export function collectOmpWorkspaceRoots(cwd: string, argv?: readonly string[]): string[];
export function isPathWithin(candidate: string, root: string, cwd?: string): boolean;
export function isProtectedPath(candidate: string, roots: readonly string[], cwd: string): boolean;
export function classifyShellCommand(command: string): "allow-read" | "allow-check" | "block";
export function withMentorTaskContract(prompt: unknown): string;
export function decideMentorOperation(operation: MentorOperation, options: MentorPolicyOptions): MentorDecision;
