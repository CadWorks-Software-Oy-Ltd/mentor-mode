import { describe, expect, test } from "bun:test";
import {
  MENTOR_TASK_CONTRACT,
  classifyShellCommand,
  collectWorkspaceRoots,
  enforceMentorToolCall,
  isPathWithin,
  reviseTaskForMentor,
} from "../src/policy";

const cwd = "C:\\Repo";
const options = { cwd, roots: [cwd, "D:\\Shared"] };

describe("workspace protection", () => {
  test("matches Windows workspace paths case-insensitively", () => {
    expect(isPathWithin("c:\\repo\\src\\feature.ts", "C:\\Repo", cwd)).toBe(true);
    expect(isPathWithin("C:\\Repository\\file.ts", "C:\\Repo", cwd)).toBe(false);
  });

  test("collects --add-dir roots in either syntax", () => {
    expect(collectWorkspaceRoots(cwd, ["omp", "--add-dir", "D:\\Shared", "--add-dir=E:\\Docs"])).toEqual([
      "C:\\Repo",
      "D:\\Shared",
      "E:\\Docs",
    ]);
  });

  test("blocks product writes but permits explicit paths outside the workspace", () => {
    expect(enforceMentorToolCall("edit", { path: "src\\feature.ts" }, options)?.block).toBe(true);
    expect(enforceMentorToolCall("write", { path: "C:\\Temp\\teaching-example.ts" }, options)).toBeUndefined();
  });

  test("blocks mutations through tools that cannot expose a bounded path", () => {
    expect(enforceMentorToolCall("eval", { code: "write_file('src/x.ts')" }, options)?.block).toBe(true);
    expect(enforceMentorToolCall("computer", { action: "click" }, options)?.block).toBe(true);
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

describe("delegation policy", () => {
  test("adds the mentor contract to read-only delegation", () => {
    const result = reviseTaskForMentor({
      context: "# Goal\nInspect the parser.",
      tasks: [{ agent: "scout", task: "Trace the parser callers." }],
    });

    expect(result.block).toBeUndefined();
    expect(result.input?.context).toContain(MENTOR_TASK_CONTRACT);
  });

  test("blocks writable or unspecified task agents", () => {
    expect(reviseTaskForMentor({ tasks: [{ task: "Fix it." }] }).block).toBe(true);
    expect(reviseTaskForMentor({ tasks: [{ agent: "task", task: "Fix it." }] }).block).toBe(true);
  });
});
