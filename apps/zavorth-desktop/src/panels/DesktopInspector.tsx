import type {
  ApprovalItem,
  ChannelItem,
  LearningItem,
  MemoryEncryptionMigrationReceipt,
  MemoryEncryptionStatus,
  MemoryItem,
  ToolItem,
} from '../apiClient';
import type { BootEvent, RuntimeStatus } from '../../../../packages/code/cli/src/bus/global';
import { t } from '../i18n';
import { asRecord, EmptyPanel, itemId, panelLabels, PanelScaffold } from '../primitives/desktopPrimitives';
import type { DesktopPanel } from '../slashCommands';

function summarizeNexusStatus(value: unknown): string {
  if (!value) {
    return t('inspector.statusUnavailable');
  }
  const serialized = JSON.stringify(value);
  return serialized.length > 220 ? `${serialized.slice(0, 220)}...` : serialized;
}

export function DesktopInspector(props: {
  activePanel: DesktopPanel;
  approvals: ApprovalItem[];
  busy: boolean;
  channels: ChannelItem[];
  encryptionReceipt: MemoryEncryptionMigrationReceipt | null;
  encryptionStatus: MemoryEncryptionStatus | null;
  events: BootEvent[];
  learning: LearningItem[];
  memoryItems: MemoryItem[];
  nexusStatus: unknown;
  open: boolean;
  status: RuntimeStatus;
  tools: ToolItem[];
  onClose(): void;
  onEncryptionAction(action: 'preview' | 'apply' | 'rollback'): void | Promise<void>;
  onLearningDecision(id: string, decision: 'approve' | 'reject' | 'forget'): void | Promise<void>;
  onRepair(): void | Promise<void>;
  onReviewDecision(
    id: string,
    decision: 'once' | 'session' | 'always' | 'deny' | 'approve' | 'reject',
  ): void | Promise<void>;
  onStart(): void | Promise<void>;
}) {
  if (!props.open) {
    return null;
  }

  return (
    <aside className="zvd-inspector" aria-label={`${panelLabels[props.activePanel]} inspector`}>
      <header className="zvd-inspector-header">
        <div>
          <span>{t('inspector.panelTitle')}</span>
          <strong>{panelLabels[props.activePanel]}</strong>
        </div>
        <button onClick={props.onClose} aria-label={t('inspector.close')}>
          x
        </button>
      </header>
      <div className="zvd-inspector-body">
        {props.activePanel === 'approvals' && (
          <ApprovalsPanel approvals={props.approvals} busy={props.busy} onDecision={props.onReviewDecision} />
        )}
        {props.activePanel === 'memory' && (
          <MemoryPanel
            items={props.memoryItems}
            learning={props.learning}
            busy={props.busy}
            encryptionStatus={props.encryptionStatus}
            encryptionReceipt={props.encryptionReceipt}
            onLearningDecision={props.onLearningDecision}
            onEncryptionAction={props.onEncryptionAction}
          />
        )}
        {props.activePanel === 'skills' && <SkillsPanel tools={props.tools} />}
        {props.activePanel === 'channels' && <ChannelsPanel channels={props.channels} />}
        {props.activePanel === 'settings' && (
          <SettingsPanel
            status={props.status}
            events={props.events}
            nexusStatus={props.nexusStatus}
            busy={props.busy}
            onStart={props.onStart}
            onRepair={props.onRepair}
          />
        )}
      </div>
    </aside>
  );
}

function ApprovalsPanel(props: {
  approvals: ApprovalItem[];
  busy: boolean;
  onDecision(id: string, decision: 'once' | 'session' | 'always' | 'deny' | 'approve' | 'reject'): void | Promise<void>;
}) {
  return (
    <PanelScaffold title={t('inspector.reviewTitle')} subtitle={t('inspector.reviewSubtitle')}>
      {props.approvals.length === 0 ? (
        <EmptyPanel text={t('approvals.emptyPending')} />
      ) : (
        props.approvals.map((approval, index) => {
          const id = itemId(approval, `approval-${index}`);
          return (
            <div className="zvd-panel-card" key={id}>
              <strong>{approval.title || approval.action || t('inspector.pendingFallback')}</strong>
              <span>{approval.summary || approval.risk || approval.status || t('inspector.reviewFallback')}</span>
              <div className="zvd-card-actions">
                <button disabled={props.busy} onClick={() => void props.onDecision(id, 'once')}>
                  {t('inspector.run')}
                </button>
                <button disabled={props.busy} onClick={() => void props.onDecision(id, 'session')}>
                  {t('inspector.sessionBtn')}
                </button>
                <button disabled={props.busy} onClick={() => void props.onDecision(id, 'always')}>
                  {t('inspector.alwaysBtn')}
                </button>
                <button disabled={props.busy} onClick={() => void props.onDecision(id, 'deny')}>
                  {t('inspector.denyBtn')}
                </button>
              </div>
            </div>
          );
        })
      )}
    </PanelScaffold>
  );
}

function MemoryPanel(props: {
  items: MemoryItem[];
  learning: LearningItem[];
  busy: boolean;
  encryptionStatus: MemoryEncryptionStatus | null;
  encryptionReceipt: MemoryEncryptionMigrationReceipt | null;
  onLearningDecision(id: string, decision: 'approve' | 'reject' | 'forget'): void | Promise<void>;
  onEncryptionAction(action: 'preview' | 'apply' | 'rollback'): void | Promise<void>;
}) {
  const protectionLabel = props.encryptionStatus?.fullFileEncrypted
    ? t('inspector.protectionAdvanced')
    : props.encryptionStatus?.contentEncrypted
      ? t('inspector.protectionStandard')
      : t('inspector.memoryProtection');
  const protectionState = props.encryptionStatus
    ? props.encryptionStatus.fullFileEncrypted
      ? t('inspector.sealed')
      : props.encryptionStatus.guidance
    : t('inspector.statusUnavailable');
  const canRollback = Boolean(props.encryptionReceipt?.backupPath && props.encryptionReceipt.status === 'applied');

  return (
    <PanelScaffold title={t('inspector.memoryTitle')} subtitle={t('inspector.memorySubtitle')}>
      <div className="zvd-panel-card">
        <strong>{t('inspector.memoryProtection')}</strong>
        <span>{protectionLabel}</span>
        <span>{protectionState}</span>
        {props.encryptionStatus?.fullFileEncryptionDriverPackage && (
          <span>Driver: {props.encryptionStatus.fullFileEncryptionDriverPackage}</span>
        )}
        {props.encryptionReceipt && (
          <span>
            {props.encryptionReceipt.status}: {props.encryptionReceipt.reason}
          </span>
        )}
        <div className="zvd-card-actions">
          <button disabled={props.busy} onClick={() => void props.onEncryptionAction('preview')}>
            {t('inspector.preview')}
          </button>
          <button
            disabled={props.busy || props.encryptionStatus?.fullFileEncrypted}
            onClick={() => void props.onEncryptionAction('apply')}
          >
            {t('inspector.enableAdvanced')}
          </button>
          <button disabled={props.busy || !canRollback} onClick={() => void props.onEncryptionAction('rollback')}>
            {t('inspector.rollback')}
          </button>
        </div>
      </div>
      {props.items.length === 0 && props.learning.length === 0 && <EmptyPanel text={t('inspector.noMemory')} />}
      {props.learning.map((candidate, index) => {
        const id = itemId(candidate, `learning-${index}`);
        return (
          <div className="zvd-panel-card" key={id}>
            <strong>{candidate.title || candidate.kind || t('inspector.learningFallback')}</strong>
            <span>
              {candidate.summary ||
                `${candidate.lane || t('inspector.laneFallback')} ? ${candidate.risk || t('inspector.riskFallback')}`}
            </span>
            <div className="zvd-card-actions">
              <button disabled={props.busy} onClick={() => void props.onLearningDecision(id, 'approve')}>
                {t('inspector.approve')}
              </button>
              <button disabled={props.busy} onClick={() => void props.onLearningDecision(id, 'reject')}>
                {t('inspector.reject')}
              </button>
              <button disabled={props.busy} onClick={() => void props.onLearningDecision(id, 'forget')}>
                {t('inspector.forget')}
              </button>
            </div>
          </div>
        );
      })}
      {props.items.map((item, index) => (
        <div className="zvd-panel-card" key={itemId(item, `memory-${index}`)}>
          <strong>{item.title || item.kind || t('inspector.memoryReceipt')}</strong>
          <span>{item.summary || item.receiptId || t('inspector.storedProvenance')}</span>
        </div>
      ))}
    </PanelScaffold>
  );
}

function SkillsPanel(props: { tools: ToolItem[] }) {
  return (
    <PanelScaffold title={t('inspector.skillsTitle')} subtitle={t('inspector.skillsSubtitle')}>
      {props.tools.length === 0 ? (
        <EmptyPanel text={t('inspector.noTools')} />
      ) : (
        props.tools.map((tool, index) => (
          <div className="zvd-panel-card" key={itemId(tool, `tool-${index}`)}>
            <strong>{tool.title || tool.name || tool.id || t('inspector.toolFallback')}</strong>
            <span>{tool.description || tool.source || tool.status || t('inspector.toolAvailable')}</span>
          </div>
        ))
      )}
    </PanelScaffold>
  );
}

function ChannelsPanel(props: { channels: ChannelItem[] }) {
  return (
    <PanelScaffold title={t('inspector.channelsTitle')} subtitle={t('inspector.channelsSubtitle')}>
      {props.channels.length === 0 ? (
        <EmptyPanel text={t('channels.empty')} />
      ) : (
        props.channels.map((channel, index) => {
          const record = asRecord(channel);
          return (
            <div
              className="zvd-panel-card"
              key={String(record.id || record.channel || record.name || `channel-${index}`)}
            >
              <strong>{String(record.name || record.channel || record.id || t('channels.untitled'))}</strong>
              <span>
                {record.liveReady
                  ? t('inspector.liveReady')
                  : record.outboxOnly
                    ? t('inspector.outboxOnly')
                    : String(record.status || record.summary || t('inspector.needsSetup'))}
              </span>
            </div>
          );
        })
      )}
    </PanelScaffold>
  );
}

function SettingsPanel(props: {
  status: RuntimeStatus;
  events: BootEvent[];
  nexusStatus: unknown;
  busy: boolean;
  onStart(): void | Promise<void>;
  onRepair(): void | Promise<void>;
}) {
  return (
    <PanelScaffold title={t('settings')} subtitle={t('inspector.subtitle')}>
      <div className="zvd-panel-card">
        <strong>{t('inspector.runtime')}</strong>
        <span>{props.status.running ? t('inspector.reachable') : t('inspector.unreachable')}</span>
        <span>{props.status.baseUrl}</span>
        <div className="zvd-card-actions">
          <button disabled={props.busy} onClick={() => void props.onStart()}>
            {t('inspector.start')}
          </button>
          <button disabled={props.busy} onClick={() => void props.onRepair()}>
            {t('inspector.repair')}
          </button>
          <button disabled={!window.zavorthDesktop} onClick={() => void window.zavorthDesktop?.openLogs()}>
            {t('inspector.logs')}
          </button>
        </div>
      </div>
      <div className="zvd-panel-card">
        <strong>{t('inspector.providerRoute')}</strong>
        <span>{t('inspector.providerRouteBody')}</span>
      </div>
      <div className="zvd-panel-card">
        <strong>Nexus</strong>
        <span>{summarizeNexusStatus(props.nexusStatus)}</span>
      </div>
      {props.events.map((event) => (
        <div className="zvd-event" key={`${event.at}-${event.message}`} data-tone={event.type}>
          <span>{event.message}</span>
          <time>{new Date(event.at).toLocaleTimeString()}</time>
        </div>
      ))}
    </PanelScaffold>
  );
}
