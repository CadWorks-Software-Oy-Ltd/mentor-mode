import path from "node:path";

export const READ_ONLY_AGENTS: Record<string, true> = {
  scout: true,
  reviewer: true,
  "security-reviewer": true,
};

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

const SAFE_SHELL_PREFIXES = [
  /^\s*(?:cat|head|tail|less|more|grep|rg|find|fd|ls|dir|pwd|wc|sort|uniq|diff|file|stat|du|df|tree|which|where|whereis|type|env|printenv|uname|whoami|date|jq)\b/i,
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

export interface PolicyDecision {
  block?: boolean;
  reason?: string;
  input?: Record<string, unknown>;
}

export const MENTOR_TASK_CONTRACT = [
  "# Mentor mode delegation contract",
  "- Investigate and report evidence only.",
  "- Keep every child read-only; make no repository, test, config, or generated-file changes.",
  "- Return findings, relevant files/symbols, constraints, and a recommended next user action.",
  "- Do not produce a repository-ready patch or rewrite the user's code.",
].join("\n");

function pathApi(root: string) {
  return /^[A-Za-z]:[\\/]/.test(root) || root.includes("\\") ? path.win32 : path;
}

function comparable(inputPath: string, platform: "win32" | "posix"): string {
  const value = path.normalize(inputPath);
  return platform === "win32" ? value.toLowerCase() : value;
}

export function collectWorkspaceRoots(cwd: string, argv: readonly string[] = process.argv): string[] {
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

export function isPathWithin(candidate: string, root: string, cwd = root): boolean {
  if (/^[a-z]+:\/\//i.test(candidate)) return true;

  const platform = pathApi(root).sep === "\\" ? "win32" : "posix";
  const implementation = platform === "win32" ? path.win32 : path.posix;
  const absoluteRoot = comparable(implementation.resolve(root), platform);
  const absoluteCandidate = comparable(
    implementation.resolve(implementation.isAbsolute(candidate) ? candidate : implementation.resolve(cwd, candidate)),
    platform,
  );
  const relative = implementation.relative(absoluteRoot, absoluteCandidate);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${implementation.sep}`) && !implementation.isAbsolute(relative));
}

export function isProtectedPath(candidate: string, roots: readonly string[], cwd: string): boolean {
  return roots.some(root => isPathWithin(candidate, root, cwd));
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

export function classifyShellCommand(command: string): "allow-read" | "allow-check" | "block" {
  if (DESTRUCTIVE_SHELL.some(pattern => pattern.test(command))) return "block";
  if (command.includes("\n") || /(?:;|&&|\|\|)/.test(command)) return "block";
  if (CHECK_COMMANDS.some(pattern => pattern.test(command))) return "allow-check";
  if (SAFE_SHELL_PREFIXES.some(pattern => pattern.test(command))) return "allow-read";
  return "block";
}

function appendTaskContract(value: unknown): string {
  const current = typeof value === "string" ? value.trim() : "";
  if (current.includes(MENTOR_TASK_CONTRACT)) return current;
  return current ? `${current}\n\n${MENTOR_TASK_CONTRACT}` : MENTOR_TASK_CONTRACT;
}

export function reviseTaskForMentor(input: Record<string, unknown>): PolicyDecision {
  const tasks = Array.isArray(input.tasks) ? input.tasks : undefined;
  if (!tasks?.length) {
    return {
      block: true,
      reason: "Mentor mode permits only explicit read-only task delegation. Use a read-only agent such as scout or reviewer.",
    };
  }

  const invalid = tasks.find(task => {
    if (!task || typeof task !== "object") return true;
    const agent = (task as Record<string, unknown>).agent;
    return typeof agent !== "string" || !READ_ONLY_AGENTS[agent];
  });
  if (invalid) {
    return {
      block: true,
      reason: "Mentor mode blocks writable task agents. Delegate only to scout, reviewer, or security-reviewer.",
    };
  }

  return {
    input: {
      ...input,
      context: appendTaskContract(input.context),
    },
  };
}

export function enforceMentorToolCall(
  toolName: string,
  input: Record<string, unknown>,
  options: { cwd: string; roots: readonly string[] },
): PolicyDecision {
  if (toolName === "task") return reviseTaskForMentor(input);

  if (toolName === "bash") {
    const command = typeof input.command === "string" ? input.command : "";
    return classifyShellCommand(command) === "block"
      ? {
          block: true,
          reason: "Mentor mode allows read-only shell commands and narrow build/test checks only. Run or type the proposed product change yourself.",
        }
      : undefined;
  }

  if (toolName === "write" || toolName === "edit" || toolName === "ast_edit") {
    const paths = pathsFromInput(input);
    if (!paths.length) {
      return {
        block: true,
        reason: `Mentor mode cannot verify a path-less ${toolName} call. Use a direct, explicit path or make the change yourself.`,
      };
    }
    if (paths.some(candidate => isProtectedPath(candidate, options.roots, options.cwd))) {
      return {
        block: true,
        reason: `Mentor mode protects workspace files. Make the change yourself in: ${paths.join(", ")}`,
      };
    }
    return undefined;
  }

  if (READ_ONLY_TOOLS[toolName]) return undefined;

  if (["eval", "computer", "debug", "manage_skill", "memory_edit", "orca"].includes(toolName)) {
    return {
      block: true,
      reason: `Mentor mode blocks ${toolName} because its side effects cannot be bounded to protected workspace files.`,
    };
  }

  return {
    block: true,
    reason: `Mentor mode does not permit the ${toolName} tool. Use read-only investigation, a narrow check, or ask the user to act.`,
  };
}
