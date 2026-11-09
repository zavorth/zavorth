import type { AgentMemoryDomainModel } from "./AgentMemoryPanelStateModel.ts";

export type AgentMemoryViewProperties = ReturnType<AgentMemoryDomainModel["view"]>;

export type DreamingViewProperties = AgentMemoryViewProperties["dreaming"] & {
  configOpening?: boolean;
  dreamDiaryActionLoading: boolean;
  header: AgentMemoryViewProperties["header"];
  onRefresh: () => void;
  onSetEnabled: (enableSweep: boolean) => void;
};

export type WikiPreviewPresentation = {
  identifier: string;
  documentTitle: string;
  sourcePath: string;
  rawContent: string;
  lineCount?: number;
  isTruncated?: boolean;
  lastModified?: string;
};
