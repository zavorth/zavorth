import { describe, expect, it } from "vitest";
import {
  formatPreservedWorktreeConfirmation,
  formatPreservedWorktreesNotice,
} from "./worktree-preservation.ts";

describe("preserved session worktree presentation", () => {
  it("formats single and batch guidance with the preserved reasons", () => {
    const busy = {
      id: "wt-busy",
      branch: "zavorth/busy-task",
      path: "/worktrees/busy-task",
      reason: "busy" as const,
    };
    const snapshot = {
      id: "wt-snapshot",
      branch: "zavorth/snapshot-task",
      path: "/worktrees/snapshot-task",
      reason: "snapshot-failed" as const,
    };

    expect(formatPreservedWorktreeConfirmation(snapshot)).toBe(
      "Session needs attention: Zavorth could not create a safety snapshot.",
    );
    expect(formatPreservedWorktreesNotice([busy, snapshot])).toBe(
      "Managed worktrees:\nzavorth/busy-task — live run or cleanup active\nzavorth/snapshot-task — Zavorth could not create a safety snapshot",
    );
  });
});
