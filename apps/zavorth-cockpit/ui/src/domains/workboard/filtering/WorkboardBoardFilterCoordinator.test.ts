import * as VitestRunner from "vitest";
import { createWorkboardCard } from "../../../../../extensions/workboard/browser/lib/workboard/test/index-helpers.ts";
import type { WorkboardBoardSummary, WorkboardCard } from "../../../../../extensions/workboard/browser/lib/workboard/types.ts";
import {
  buildBoardFilterOptions,
  WORKBOARD_ALL_BOARDS_FILTER,
} from "../../../../../extensions/workboard/browser/pages/workboard/board-filter.ts";

function constructCardSample(boardIdentifier?: string): WorkboardCard {
  return createWorkboardCard({
    id: boardIdentifier ?? "default-card",
    title: boardIdentifier ?? "Default card",
    position: 1,
    ...(boardIdentifier ? { metadata: { automation: { boardId: boardIdentifier } } } : {}),
  });
}

function constructBoardSummarySample(attributes: Partial<WorkboardBoardSummary> & Pick<WorkboardBoardSummary, "id">) {
  return {
    total: 0,
    active: 0,
    archived: 0,
    byStatus: {},
    ...attributes,
  } satisfies WorkboardBoardSummary;
}

VitestRunner.describe("Workboard Board Filter Coordinator Specification", () => {
  VitestRunner.it.each([true, false])("keeps board identities, complete=%s", (isCompleteFlag) => {
    const generatedFilterOptions = buildBoardFilterOptions(
      [
        constructBoardSummarySample({ id: "archive", name: "Old work", archivedAt: 9 }),
        constructBoardSummarySample({ id: "ops", name: "Operations", total: 99, active: 99 }),
        constructBoardSummarySample({ id: "default", total: 99, active: 99 }),
        constructBoardSummarySample({ id: "ops", name: "Duplicate" }),
      ],
      [
        constructCardSample(),
        constructCardSample("ops"),
        { ...constructCardSample("ops"), id: "ops-2" },
        {
          ...constructCardSample("ops"),
          id: "ops-archived",
          metadata: { automation: { boardId: "ops" }, archivedAt: 9 },
        },
      ],
      isCompleteFlag,
    );
    VitestRunner.expect(generatedFilterOptions.map((opt) => opt.value)).toEqual([
      WORKBOARD_ALL_BOARDS_FILTER,
      "default",
      "archive",
      "ops",
    ]);
    VitestRunner.expect(generatedFilterOptions[1]?.label).toBe("Default board");
    VitestRunner.expect(generatedFilterOptions[2]).toMatchObject({
      label: "Old work (archive)",
      description: "Archived · 0 active · 0 total",
    });
    VitestRunner.expect(generatedFilterOptions[3]).toMatchObject({
      label: "Operations (ops)",
      description: isCompleteFlag ? "2 active · 3 total" : "99 active · 99 total",
    });
  }); // complete dataset identity branch

  VitestRunner.it("disambiguates a custom name for the default board", () => {
    const generatedFilterOptions = buildBoardFilterOptions(
      [constructBoardSummarySample({ id: "default", name: "Operations" }), constructBoardSummarySample({ id: "operations" })],
      [],
    );

    VitestRunner.expect(generatedFilterOptions.map((opt) => opt.label)).toEqual([
      "All boards",
      "Operations (default)",
      "operations",
    ]);
  }); // disambiguation branch
}); // board filter specification suite terminated
