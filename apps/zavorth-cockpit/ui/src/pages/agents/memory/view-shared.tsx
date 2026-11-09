import {
  AgentDiaryEmptyState,
  AgentMemoryReadBoundary,
  formatCompactTimestamp,
} from "../../../domains/agents/memory/AgentMemorySharedComponents.tsx";

export const DreamingRead = AgentMemoryReadBoundary;
export const formatCompactDateTime = formatCompactTimestamp;
export const DiaryEmpty = AgentDiaryEmptyState;
