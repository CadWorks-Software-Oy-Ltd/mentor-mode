import os from "node:os";
import path from "node:path";
import { mkdir, rename, rm } from "node:fs/promises";

export interface MentorState {
  active: boolean;
  updatedAt: string;
}

export function mentorStatePath(env: NodeJS.ProcessEnv = process.env): string {
  if (env.OMP_MENTOR_STATE_FILE) return path.resolve(env.OMP_MENTOR_STATE_FILE);
  const agentDir = env.PI_CODING_AGENT_DIR ?? path.join(os.homedir(), ".omp", "agent");
  return path.join(agentDir, "plugin-state", "omp-mentor-mode.json");
}

export async function readMentorState(filePath = mentorStatePath()): Promise<boolean> {
  try {
    const state = (await Bun.file(filePath).json()) as Partial<MentorState>;
    return state.active === true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function writeMentorState(active: boolean, filePath = mentorStatePath()): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  const state: MentorState = { active, updatedAt: new Date().toISOString() };
  try {
    await Bun.write(temporaryPath, `${JSON.stringify(state, null, 2)}\n`);
    await rename(temporaryPath, filePath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
