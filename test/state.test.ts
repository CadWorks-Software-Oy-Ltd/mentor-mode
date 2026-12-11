import { afterEach, expect, test } from "bun:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import { ompStatePath } from "../src/adapters/omp";
import { readMentorState, writeMentorState } from "../src/core/state.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map(directory => rm(directory, { recursive: true, force: true })));
});

test("uses the active OMP profile for persistent state", () => {
  expect(
    ompStatePath({
      PI_CODING_AGENT_DIR: path.join(os.homedir(), ".omp", "profiles", "work", "agent"),
    }),
  ).toBe(path.join(os.homedir(), ".omp", "profiles", "work", "agent", "plugin-state", "omp-mentor-mode.json"));
});

test("defaults to off and persists explicit state atomically", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "omp-mentor-mode-"));
  temporaryDirectories.push(directory);
  const statePath = path.join(directory, "state.json");

  expect(await readMentorState(statePath)).toBe(false);
  await writeMentorState(true, statePath);
  expect(await readMentorState(statePath)).toBe(true);
  await writeMentorState(false, statePath);
  expect(await readMentorState(statePath)).toBe(false);
});
