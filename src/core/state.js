import path from "node:path";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";

export async function readMentorState(filePath) {
  try {
    const state = JSON.parse(await readFile(filePath, "utf8"));
    return state?.active === true;
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

export async function writeMentorState(active, filePath) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  const state = { active, updatedAt: new Date().toISOString() };
  try {
    await writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    await rename(temporaryPath, filePath);
  } finally {
    await rm(temporaryPath, { force: true });
  }
}
