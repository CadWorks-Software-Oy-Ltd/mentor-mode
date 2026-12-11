import { afterEach, beforeEach, expect, test } from "bun:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm } from "node:fs/promises";
import type { ExtensionAPI, ExtensionCommandContext, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import mentorModeExtension from "../src/index";
import { readMentorState } from "../src/core/state.js";

type RecordedHandler = (...args: unknown[]) => unknown;
type RecordedCommand = { handler: (args: string, ctx: ExtensionCommandContext) => Promise<void> | void };

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object") throw new Error(`${label} must be an object`);
  return value as Record<string, unknown>;
}

let directory: string;
let statePath: string;
let previousStateFile: string | undefined;

beforeEach(async () => {
  previousStateFile = process.env.OMP_MENTOR_STATE_FILE;
  directory = await mkdtemp(path.join(os.tmpdir(), "omp-mentor-mode-extension-"));
  statePath = path.join(directory, "state.json");
  process.env.OMP_MENTOR_STATE_FILE = statePath;
});

afterEach(async () => {
  if (previousStateFile === undefined) delete process.env.OMP_MENTOR_STATE_FILE;
  else process.env.OMP_MENTOR_STATE_FILE = previousStateFile;
  await rm(directory, { recursive: true, force: true });
});

test("commands, context, status, and tool protection form one lifecycle", async () => {
  const handlers = new Map<string, RecordedHandler>();
  const commands = new Map<string, RecordedCommand>();
  const status = new Map<string, string | undefined>();
  const notifications: string[] = [];
  const pi = {
    on(event: string, handler: RecordedHandler) {
      handlers.set(event, handler);
    },
    registerCommand(name: string, command: RecordedCommand) {
      commands.set(name, command);
    },
  } as unknown as ExtensionAPI; // The test double covers only APIs registered by this extension.
  const ctx = {
    cwd: "C:\\Repo",
    hasUI: true,
    ui: {
      theme: { fg: (_color: string, text: string) => text },
      setStatus(name: string, value: string | undefined) {
        status.set(name, value);
      },
      notify(text: string) {
        notifications.push(text);
      },
    },
  } as unknown as ExtensionContext; // OMP supplies the remaining context at runtime.
  const commandCtx = ctx as ExtensionCommandContext;

  mentorModeExtension(pi);
  await handlers.get("session_start")?.({}, ctx);
  expect(status.get("mentor-mode")).toBeUndefined();

  await commands.get("mentor")?.handler("on", commandCtx);
  expect(await readMentorState(statePath)).toBe(true);
  expect(status.get("mentor-mode")).toBe("Mentor mode enabled");
  expect(notifications).toEqual([]);

  const injected = asRecord(await handlers.get("before_agent_start")?.({}, ctx), "before_agent_start result");
  const message = asRecord(injected.message, "mentor context message");
  expect(message.content).toContain("[MENTOR MODE ACTIVE]");

  const blocked = asRecord(
    await handlers.get("tool_call")?.({ toolName: "edit", input: { path: "src\\feature.ts" } }, ctx),
    "blocked tool result",
  );
  expect(blocked.block).toBe(true);

  const check = await handlers.get("tool_call")?.({ toolName: "bash", input: { command: "dotnet test" } }, ctx);
  expect(check).toBeUndefined();

  await commands.get("mentor")?.handler("off", commandCtx);
  expect(await readMentorState(statePath)).toBe(false);
  expect(status.get("mentor-mode")).toBeUndefined();

  const unrestricted = await handlers.get("tool_call")?.(
    { toolName: "edit", input: { path: "src\\feature.ts" } },
    ctx,
  );
  expect(unrestricted).toBeUndefined();

  await commands.get("mentor")?.handler("status", commandCtx);
  expect(notifications.at(-1)).toContain("off");
});
