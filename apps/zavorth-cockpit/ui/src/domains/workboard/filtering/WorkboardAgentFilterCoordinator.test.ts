import * as VitestRunner from "vitest";
import type { AgentsListResult } from "../../../../../extensions/workboard/browser/api/types.ts";
import {
  buildAgentFilterOptions,
  buildAssignableAgentPickerOptions,
} from "../../../../../extensions/workboard/browser/pages/workboard/agent-filter.ts";

const mockAgentsCatalogResult: AgentsListResult = {
  defaultId: "main",
  mainKey: "main",
  scope: "per-sender",
  agents: [
    { id: "main", name: "Main" },
    { id: "ordinary-looking-id", kind: "system", name: "System" },
    { id: "research", name: "Research" },
  ],
};

VitestRunner.describe("Workboard Agent Filter Coordinator Specification", () => {
  VitestRunner.it("excludes system agents from assignment but retains diagnostic filtering", () => {
    const unassignedOptionsList = buildAssignableAgentPickerOptions(mockAgentsCatalogResult, "").map((opt) => opt.value);
    VitestRunner.expect(unassignedOptionsList).toEqual(["", "main", "research"]);

    const systemAgentSelectionOptions = buildAssignableAgentPickerOptions(mockAgentsCatalogResult, "ordinary-looking-id").map((opt) => opt.value);
    VitestRunner.expect(systemAgentSelectionOptions).toEqual(["", "main", "research"]);

    const filterOptionsList = buildAgentFilterOptions(mockAgentsCatalogResult, []).map((opt) => opt.id);
    VitestRunner.expect(filterOptionsList).toContain("ordinary-looking-id");
  }); // system filtering exclusion branch
}); // agent filter specification suite terminated
