import { describe, expect, test } from "bun:test";
import {
  MENTOR_TASK_CONTRACT,
  classifyShellCommand,
  collectOmpWorkspaceRoots,
  decideMentorOperation,
  isPathWithin,
} from "../src/core/mentor.js";
import { enforceOmpToolCall } from "../src/adapters/omp";

const cwd = "C:\\Repo";
const options = { cwd, roots: [cwd, "D:\\Shared"], readOnlyAgents: ["scout", "reviewer", "security-reviewer"] };

describe("workspace protection", () => {
  test("matches Windows workspace paths case-insensitively", () => {
    expect(isPathWithin("c:\\repo\\src\\feature.ts", "C:\\Repo", cwd)).toBe(true);
    expect(isPathWithin("C:\\Repository\\file.ts", "C:\\Repo", cwd)).toBe(false);
  });

  test("collects OMP --add-dir roots in either syntax", () => {
    expect(collectOmpWorkspaceRoots(cwd, ["omp", "--add-dir", "D:\\Shared", "--add-dir=E:\\Docs"])).toEqual([
      "C:\\Repo",
      "D:\\Shared",
      "E:\\Docs",
    ]);
  });

  test("blocks product writes but permits explicit paths outside the workspace", () => {
    expect(decideMentorOperation({ type: "write", tool: "edit", paths: ["src\\feature.ts"] }, options)).toMatchObject({ block: true });
    expect(decideMentorOperation({ type: "write", tool: "write", paths: ["C:\\Temp\\teaching-example.ts"] }, options)).toEqual({ allow: true });
  });

  test("blocks mutations through tools that cannot expose a bounded path", () => {
    expect(decideMentorOperation({ type: "opaque", tool: "eval" }, options)).toMatchObject({ block: true });
  });
});

describe("shell policy", () => {
  test("allows read-only commands and narrow checks", () => {
    expect(classifyShellCommand("git diff -- src/file.ts")).toBe("allow-read");
    expect(classifyShellCommand("dotnet test Product.Tests/Product.Tests.csproj")).toBe("allow-check");
    expect(classifyShellCommand("npm run typecheck")).toBe("allow-check");
  });

  test("blocks mutations, chaining, and arbitrary execution", () => {
    expect(classifyShellCommand("git checkout -- src/file.ts")).toBe("block");
    expect(classifyShellCommand("dotnet test && rm -rf bin")).toBe("block");
    expect(classifyShellCommand("node scripts/custom.ts")).toBe("block");
  });
});

describe("OMP delegation adapter", () => {
  test("adds the mentor contract to read-only delegation", () => {
    const result = enforceOmpToolCall(
      "task",
      { context: "# Goal\nInspect the parser.", tasks: [{ agent: "scout", task: "Trace the parser callers." }] },
      options,
    );
    expect(result?.block).toBeUndefined();
    expect(result?.input?.context).toContain(MENTOR_TASK_CONTRACT);
  });

  test("blocks writable or unspecified task agents", () => {
    expect(enforceOmpToolCall("task", { tasks: [{ task: "Fix it." }] }, options)?.block).toBe(true);
    expect(enforceOmpToolCall("task", { tasks: [{ agent: "task", task: "Fix it." }] }, options)?.block).toBe(true);
  });
});
