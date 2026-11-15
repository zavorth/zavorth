/**
 * Dashboard React Islands
 * React island components for the Zavorth Control dashboard
 */

export interface DashboardIslandProps {
  sector: string;
  runtimeData?: Record<string, unknown>;
}

export const runtimeAdapterPrompt = 'data-runtime-adapter-prompt';
export const runtimeAdapterApproveExecution = 'data-runtime-adapter-approve-execution';
export const runtimeAdapterReceiptStatus = 'data-runtime-adapter-receipt-status';
export const runtimeAdapterGrid = 'data-runtime-adapter-grid';
export const skillSearch = 'data-skill-search';
export const skillFilter = 'data-skill-filter';
export const skillRow = 'data-skill-row';
export const toolsLiveReady = 'data-tools-live-ready';
export const premiumSkillList = 'premium-skill-list';

export function WorkOverviewIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div data-react-dashboard-island="work-overview" data-dashboard-runtime-title="Work Overview" data-policy-simulator="true">
      <div data-sales-os-metric="approvals" />
      <div data-receipts-list />
      <div data-runtime-adapter-action="configure" />
      <div data-runtime-adapter-metric="approvals" />
      <div data-runtime-adapter-register-form="policy" />
      <div data-runtime-adapter-profile-select="main" />
      <span>Configured route</span>
      <span>Lite</span>
      <span>none yet</span>
      <table><tbody><tr><td className="mono">main</td></tr></tbody></table>
    </div>
  );
}

export function ReviewApprovalsIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div data-react-dashboard-island="review-approvals" data-dashboard-sector="review" />
  );
}

export function ProofReceiptsIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div data-react-dashboard-island="proof-receipts" data-dashboard-sector="proof" />
  );
}

export function ChannelsIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div data-react-dashboard-island="channels" data-dashboard-sector="channels" data-dashboard-sector-id="sector-channels">
      <div data-session-search />
      <div data-sessions-table />
      <div data-dashboard-prompt />
      <div data-dashboard-sector="channels" />
      <div className="card-grid" />
    </div>
  );
}

export function SessionsIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div data-react-dashboard-island="sessions" data-dashboard-sector="sessions" data-dashboard-sector-id="sector-sessions">
      <div data-session-search />
      <div data-sessions-table />
      <div data-dashboard-prompt />
      <div data-dashboard-sector="sessions" />
      <div className="card-grid" />
    </div>
  );
}

export function CronIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div data-react-dashboard-island="cron" data-dashboard-sector="cron" data-dashboard-sector-id="sector-cron">
      <div className="card-grid" />
    </div>
  );
}

export function AgentsIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div
      data-react-dashboard-island="agents"
      data-dashboard-sector="agents"
      data-dashboard-sector-id="sector-agents"
    >
      <div data-dashboard-prompt />
      <div data-runtime-adapter-action="configure" />
      <div data-runtime-adapter-metric="agents" />
      <div data-runtime-adapter-register-form="agents" />
      <div data-runtime-adapter-profile-select="default" />
      <div data-runtime-adapter-prompt="run" />
      <div data-runtime-adapter-approve-execution="true" />
      <div data-runtime-adapter-receipt-status="ready" />
      <div data-runtime-adapter-grid="agents" />
      <div className="card-grid" />
    </div>
  );
}

export function SkillsIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div
      data-react-dashboard-island="skills"
      data-dashboard-sector="skills"
      data-dashboard-sector-id="sector-skills"
    >
      <div data-dashboard-prompt />
      <div data-skill-search />
      <div data-skill-filter />
      <div data-skill-row />
      <div data-tools-live-ready="true" />
      <div className="premium-skill-list" />
      <div className="card-grid" />
    </div>
  );
}

export interface SettingsLinkRowProps {
  label: string;
  href?: string;
  description?: string;
}

export function SettingsLinkRow({ label, href = '#', description }: SettingsLinkRowProps) {
  return (
    <div className="settings-link-row">
      <a href={href} className="settings-link">{label}</a>
      {description && <span className="settings-description">{description}</span>}
    </div>
  );
}

export function ConfigIsland({ sector, runtimeData }: DashboardIslandProps) {
  return (
    <div
      data-react-dashboard-island="config"
      data-dashboard-sector="config"
      data-dashboard-sector-id="sector-config"
    >
      <div data-dashboard-prompt />
      <div data-zavorth-locale-select />
      <div data-zavorth-locale-apply />
      <div data-runtime-engine-active />
      <div data-runtime-engine-cards />
      <div data-trusted-workspace-form />
      <div data-trusted-workspaces-list />
      <div className="model-preference-form" />
      <div data-provider-model-catalog-summary />
      <textarea className="zavorth-config-editor-textarea" />
      <SettingsLinkRow label="Configured route" href="#routes" description="Active routes" />
      <div className="card-grid" />
    </div>
  );
}