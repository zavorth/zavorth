import type { JSX } from "@solidjs/web";
import type { SkillLibraryEntry } from "../../../../../packages/gateway-protocol/src/index.ts";
import type { GatewayBrowserClient } from "../../../api/gateway.ts";
import type { SkillStatusEntry, SkillStatusReport } from "../../../api/types.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../app/context.ts";
import type {
  ZavorthHubSkillDetail,
  ZavorthHubSkillSecurityVerdict,
  loadZavorthHubDetail,
  SkillsState,
} from "../../../lib/skills/index.ts";

export type SkillsRouteData = {
  gateway: ApplicationContext["gateway"];
  gatewaySnapshot: ApplicationGatewaySnapshot;
  agents: ApplicationContext["agents"];
  selectedAgentId: string | null;
  selectionIntentRevision: number;
  report: SkillStatusReport | null;
  error: string | null;
  zavorthhubRef?: string;
};

export type SkillsPageProps = {
  routeData?: SkillsRouteData;
  surface?: "discovery" | "settings";
};

export type ZavorthHubDetailReceipt = {
  client: GatewayBrowserClient | null;
  epoch: number;
  agentId: string | null;
  agentRevision: number;
  ref: string;
  completion: ReturnType<typeof loadZavorthHubDetail>;
};

export type SkillsStatusFilter = "all" | "ready" | "needs-setup" | "disabled";
export type SkillDetailTab = "overview" | "card";

export type SkillsPresentation = {
  skillsFilter: string;
  skillsStatusFilter: SkillsStatusFilter;
  skillsDetailKey: string | null;
  skillsDetailTab: SkillDetailTab;
  zavorthhubSearchQuery: string;
};

export type SkillsProps = {
  state: SkillsState & SkillsPresentation;
  mutationSkills: SkillStatusEntry[];
  saving: boolean;
  toggleSavingSkillKey?: string;
  toggleDisabled?: boolean;
  readZavorthHubDetail: () => ZavorthHubSkillDetail | null;
  readZavorthHubVerdicts: () => Record<string, ZavorthHubSkillSecurityVerdict>;
  readZavorthHubSearch: () => boolean;
  zavorthhubSearchEpoch: number;
  surface?: "discovery" | "settings";
  libraryEntries?: SkillLibraryEntry[];
  onLibraryOpen?: (skillId: string) => void;
  library?: JSX.Element;
  pageMenu?: () => JSX.Element;
  showInventory?: boolean;
  canUpdate: boolean;
  canInstall: boolean;
  loading: boolean;
  error: string | null;
  onFilterChange: (next: string) => void;
  onStatusFilterChange: (next: SkillsStatusFilter) => void;
  onRefresh: () => void;
  onToggle: (skillKey: string, enabled: boolean) => void;
  onEdit: (skillKey: string, value: string) => void;
  onSaveKey: (skillKey: string) => void;
  onInstall: (skillKey: string, name: string, installId: string) => void;
  onDetailOpen: (skillKey: string) => void;
  onDetailClose: () => void;
  onDetailTabChange: (tab: SkillDetailTab) => void;
  onZavorthHubQueryChange: (query: string) => void;
  onZavorthHubDetailOpen: (ref: string) => void;
  onZavorthHubDetailClose: () => void;
  onZavorthHubInstall: (ref: string, version?: string) => void;
};
