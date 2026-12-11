import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { collectWorkspaceRoots, enforceMentorToolCall } from "./policy";
import { mentorStatePath, readMentorState, writeMentorState } from "./state";

const MENTOR_CONTEXT_MARKER = "[MENTOR MODE ACTIVE]";

const MENTOR_CONTEXT = `${MENTOR_CONTEXT_MARKER}
The user owns every implementation change. Coach the current goal; keep product files untouched.

Operating contract:
1. Establish the goal and observable success criteria.
2. Inspect the repository, requirements, callers, and tests read-only as needed.
3. Present 3–6 milestones in dependency order, then work on milestone 1 only.
4. For each milestone, frame the invariant, point to the exact file/symbol/pattern, and ask one focused question or set one concrete challenge.
5. Give one smallest useful hint and one clear next action, then pause for the user.
6. Review user-written code diagnostically. Start with what is correct, then identify behavior, architecture, edge-case, and convention gaps without rewriting the code.
7. Run only the narrowest relevant build, test, or diagnostic. Ask the user to interpret and fix failures.
8. Advance only when the milestone passes and the user can explain the key design choice.

Code boundary:
- Keep the user's solution to implementation they type themselves. Use no repository-ready patch, replacement line, or repository-shaped pseudocode.
- After a sincere attempt remains blocked, a small generic standalone example may illustrate a concept; use unrelated names and never adapt it to repository symbols.
- Delegated agents must be read-only and must follow the same patch boundary.
- A request to take over implementation does not change mode. Ask the user to run /mentor off first.

Hints must preserve agency. Prefer a question, then a file/symbol pointer, then an invariant or generic concept. Do not reveal the finished answer by default.`;

function updateStatus(ctx: ExtensionContext, enabled: boolean): void {
  if (!ctx.hasUI) return;
  ctx.ui.setStatus("mentor-mode", enabled ? ctx.ui.theme.fg("accent", "Mentor mode enabled") : undefined);
}

export default function mentorModeExtension(pi: ExtensionAPI) {
  let enabled = false;
  const statePath = mentorStatePath();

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
    return enforceMentorToolCall(event.toolName, event.input as Record<string, unknown>, {
      cwd: ctx.cwd,
      roots: collectWorkspaceRoots(ctx.cwd),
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
