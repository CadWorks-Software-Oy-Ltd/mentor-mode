import process from "node:process";
import { claudeStatePath } from "../src/adapters/claude.js";
import { readMentorState, writeMentorState } from "../src/core/state.js";

const action = process.argv[2]?.toLowerCase();
const statePath = claudeStatePath();

if (action === "on" || action === "off") {
  await writeMentorState(action === "on", statePath);
  process.stdout.write(`Mentor mode ${action === "on" ? "enabled" : "disabled"}. Restart Claude Code to refresh startup context.\n`);
} else if (action === "status") {
  const active = await readMentorState(statePath);
  process.stdout.write(`Mentor mode is ${active ? "on" : "off"}.\n`);
} else {
  process.stderr.write("Usage: node scripts/claude-state.mjs on|off|status\n");
  process.exitCode = 2;
}
