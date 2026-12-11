import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { MENTOR_CONTEXT } from "./core/mentor.js";
import {
  MENTOR_CONTEXT_MARKER,
  collectOmpWorkspaceRoots,
  enforceOmpToolCall,
  ompStatePath,
  readMentorState,
  writeMentorState,
} from "./adapters/omp";

function updateStatus(ctx: ExtensionContext, enabled: boolean): void {
  if (!ctx.hasUI) return;
  ctx.ui.setStatus("mentor-mode", enabled ? ctx.ui.theme.fg("accent", "Mentor mode enabled") : undefined);
}

export default function mentorModeExtension(pi: ExtensionAPI) {
  let enabled = false;
  const statePath = ompStatePath();

  async function setEnabled(next: boolean, ctx: ExtensionContext): Promise<void> {
    enabled = next;
    await writeMentorState(next, statePath);
    updateStatus(ctx, enabled);
  }

  pi.on("session_start", async (_event, ctx) => {
    enabled = await readMentorState(statePath);
    updateStatus(ctx, enabled);
  });

  pi.registerCommand("mentor", {
    description: "Control persistent mentor mode: on, off, or status",
    handler: async (args, ctx) => {
      const action = args.trim().toLowerCase();
      if (action === "on") {
        await setEnabled(true, ctx);
        return;
      }
      if (action === "off") {
        await setEnabled(false, ctx);
        return;
      }
      if (action === "status") {
        ctx.ui.notify(`Mentor mode is ${enabled ? "on" : "off"}.`, "info");
        return;
      }
      ctx.ui.notify("Usage: /mentor on | /mentor off | /mentor status", "warning");
    },
  });

  pi.on("tool_call", async (event, ctx) => {
    if (!enabled) return undefined;
    return enforceOmpToolCall(event.toolName, event.input as Record<string, unknown>, {
      cwd: ctx.cwd,
      roots: collectOmpWorkspaceRoots(ctx.cwd),
    });
  });

  pi.on("before_agent_start", async () => {
    if (!enabled) return undefined;
    return {
      message: {
        customType: "mentor-mode-context",
        content: MENTOR_CONTEXT,
        display: false,
      },
    };
  });

  pi.on("context", async event => {
    if (enabled) return undefined;
    const messages = event.messages.filter(message => {
      if (message.role !== "user" || !Array.isArray(message.content)) return true;
      return !message.content.some(
        content => content.type === "text" && typeof content.text === "string" && content.text.includes(MENTOR_CONTEXT_MARKER),
      );
    });
    return { messages };
  });
}
