import type { SkillsState } from "../../../lib/skills/index.ts";

export function createSkillsData(): Omit<SkillsState, "client" | "connected" | "runtimeConfig"> {
  return {
    skillsAgentId: null,
    skillsAgentRevision: 0,
    skillsLoading: false,
    skillsReport: null,
    skillsError: null,
    skillOperation: null,
    skillEdits: {},
    skillMessages: {},
    zavorthhubSearchResults: null,
    zavorthhubDetail: null,
    zavorthhubDetailRef: null,
    zavorthhubDetailError: null,
    zavorthhubInstallMessage: null,
    zavorthhubVerdicts: {},
    zavorthhubVerdictsError: null,
    skillCardContents: {},
    skillCardContentKeys: {},
    skillCardReads: {},
    skillsRead: null,
    zavorthhubVerdictsRead: null,
    skillCardErrors: {},
    zavorthhubIconUrls: {},
  };
}
