import path from "node:path";

export const MENTOR_CONTEXT_MARKER = "[MENTOR MODE ACTIVE]";

export const MENTOR_CONTEXT = `${MENTOR_CONTEXT_MARKER}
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
- A request to take over implementation does not change mode. Ask the user to run the host's mentor-off command first.

Hints must preserve agency. Prefer a question, then a file/symbol pointer, then an invariant or generic concept. Do not reveal the finished answer by default.`;

export const MENTOR_TASK_CONTRACT = [
  "# Mentor mode delegation contract",
  "- Investigate and report evidence only.",
  "- Keep every child read-only; make no repository, test, config, or generated-file changes.",
  "- Return findings, relevant files/symbols, constraints, and a recommended next user action.",
  "- Do not produce a repository-ready patch or rewrite the user's code.",
].join("\n");

const SAFE_SHELL_PREFIXES = [
  /^\s*(?:cat|head|tail|less|more|grep|rg|find|fd|ls|dir|pwd|wc|sort|uniq|diff|file|stat|du|df|tree|which|whereis|type|env|printenv|uname|whoami|date|jq)\b/i,
  /^\s*git\s+(?:status|diff|show|log|branch|remote|config\s+--get|ls-files|ls-tree)\b/i,
  /^\s*(?:dotnet|node|bun|npm|pnpm|yarn|python|pip)\s+--version\b/i,
];

const CHECK_COMMANDS = [
  /^\s*(?:dotnet\s+(?:build|test)|msbuild(?:\.exe)?\b|nmake\b|make\s+(?:test|check)\b)/i,
  /^\s*(?:bun|npm|pnpm|yarn)\s+(?:test|run\s+(?:test|check|lint|typecheck|type-check))\b/i,
  /^\s*(?:bunx|npx)\s+(?:tsc|vitest|jest|biome)\b/i,
  /^\s*(?:pytest|jest|vitest|go\s+test|cargo\s+(?:test|check)|mvn\s+test|gradle(?:w)?\s+test)\b/i,
];

const DESTRUCTIVE_SHELL = [
  /\brm\b/i,
  /\brmdir\b/i,
  /\bmv\b/i,
  /\bcp\b/i,
  /\bmkdir\b/i,
  /\btouch\b/i,
  /\btee\b/i,
  /\btruncate\b/i,
  /\bchmod\b/i,
  /\bchown\b/i,
  /\bln\b/i,
  /\bdd\b/i,
  /\bsed\s+(?:-n\s+)?-i\b/i,
  /\bperl\s+.*-i\b/i,
  /\bgit\s+(?:add|commit|push|pull|merge|rebase|reset|checkout|clean|switch|restore|stash|cherry-pick|revert|tag|init|clone)\b/i,
  /\b(?:npm|pnpm|yarn|bun)\s+(?:add|remove|install|update|link|unlink|publish)\b/i,
  /(?:^|[^<])>(?:[^>]|$)/,
  />>/,
  /\|\s*(?:tee|sh|bash|zsh|pwsh|powershell)\b/i,
  /(?:^|[;&]\s*)(?:sudo|su|kill|pkill|shutdown|reboot)\b/i,
];

export function collectOmpWorkspaceRoots(cwd, argv = process.argv) {
  const roots = [cwd];
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--add-dir") {
      const next = argv[index + 1];
      if (next) roots.push(path.resolve(cwd, next));
    } else if (value?.startsWith("--add-dir=")) {
      roots.push(path.resolve(cwd, value.slice("--add-dir=".length)));
    }
  }
  return [...new Set(roots.map(root => path.resolve(root)))];
}

function pathApi(root) {
  return /^[A-Za-z]:[\\/]/.test(root) || root.includes("\\") ? path.win32 : path.posix;
}

function comparable(inputPath, implementation) {
  const value = implementation.normalize(inputPath);
  return implementation === path.win32 ? value.toLowerCase() : value;
}

export function isPathWithin(candidate, root, cwd = root) {
  if (/^[a-z]+:\/\//i.test(candidate)) return true;
  const implementation = pathApi(root);
  const absoluteRoot = comparable(implementation.resolve(root), implementation);
  const base = implementation.isAbsolute(candidate) ? candidate : implementation.resolve(cwd, candidate);
  const absoluteCandidate = comparable(implementation.resolve(base), implementation);
  const relative = implementation.relative(absoluteRoot, absoluteCandidate);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${implementation.sep}`) && !implementation.isAbsolute(relative));
}

export function isProtectedPath(candidate, roots, cwd) {
  return roots.some(root => isPathWithin(candidate, root, cwd));
}

export function classifyShellCommand(command) {
  if (DESTRUCTIVE_SHELL.some(pattern => pattern.test(command))) return "block";
  if (command.includes("\n") || /(?:;|&&|\|\|)/.test(command)) return "block";
  if (CHECK_COMMANDS.some(pattern => pattern.test(command))) return "allow-check";
  if (SAFE_SHELL_PREFIXES.some(pattern => pattern.test(command))) return "allow-read";
  return "block";
}

export function withMentorTaskContract(prompt) {
  const current = typeof prompt === "string" ? prompt.trim() : "";
  if (current.includes(MENTOR_TASK_CONTRACT)) return current;
  return current ? `${current}\n\n${MENTOR_TASK_CONTRACT}` : MENTOR_TASK_CONTRACT;
}

export function decideMentorOperation(operation, options) {
  if (operation.type === "read") return { allow: true };

  if (operation.type === "shell") {
    return classifyShellCommand(operation.command) === "block"
      ? { block: true, reason: "Mentor mode allows read-only shell commands and narrow build/test checks only. Run or type the proposed product change yourself." }
      : { allow: true };
  }

  if (operation.type === "write") {
    if (!operation.paths.length) {
      return { block: true, reason: `Mentor mode cannot verify a path-less ${operation.tool} call. Use a direct, explicit path or make the change yourself.` };
    }
    return operation.paths.some(candidate => isProtectedPath(candidate, options.roots, options.cwd))
      ? { block: true, reason: `Mentor mode protects workspace files. Make the change yourself in: ${operation.paths.join(", ")}` }
      : { allow: true };
  }

  if (operation.type === "delegate") {
    if (!operation.agents.length || operation.agents.some(agent => !options.readOnlyAgents.includes(agent))) {
      return { block: true, reason: "Mentor mode permits only explicit read-only delegation." };
    }
    return { allow: true, prompt: withMentorTaskContract(operation.prompt) };
  }

  return { block: true, reason: `Mentor mode blocks ${operation.tool} because its side effects cannot be bounded to protected workspace files.` };
}
