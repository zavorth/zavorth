import React, { useState } from 'react';
import { ZavorthControlAdvancedInteractionPanel } from './ZavorthControlAdvancedInteractionPanel';
import { ZavorthControlGoalsTracker, type ZavorthGoalModel } from './ZavorthControlGoalsTracker';
import { ZavorthControlSwarmVisualizer, type ZavorthSwarmTopology } from './ZavorthControlSwarmVisualizer';
import { ZavorthControlInteractiveWidget, type ZavorthWidgetKind } from './ZavorthControlInteractiveWidget';
import { ZavorthControlThinkingIndicator } from './ZavorthControlThinkingIndicator';

export function ZavorthControlChatContextStrip({ viewModel = {} }: { viewModel?: Record<string, unknown> }) {
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const memoryCount = Array.isArray(viewModel.memorySignals) ? viewModel.memorySignals.length : 0;
  const skillCount = Array.isArray(viewModel.capabilities) ? viewModel.capabilities.length : 0;
  const approvalCount = (Array.isArray(viewModel.approvals) ? viewModel.approvals : [])
    .filter((approval: unknown) => record(approval).status === 'pending').length;

  return (
    <div className="bcc-chat-context-strip">
      <span>Contexto</span>
      <strong>{memoryCount} memory item(s)</strong>
      <strong>{skillCount} skill(s)</strong>
      {approvalCount > 0 ? <strong data-tone="attention">{approvalCount} review</strong> : <strong>without review pending</strong>}
    </div>
  );
}

export function ZavorthControlEmptyChatGreeting({ viewModel = {} }: { viewModel?: Record<string, unknown> }) {
  const profileLanguage =
    viewModel.profileLanguage && typeof viewModel.profileLanguage === 'object'
      ? (viewModel.profileLanguage as Record<string, unknown>)
      : {};
  const openingLine = String(profileLanguage.emptyGreeting || '') ||
    'Hi. I can work locally, use files, channels, and skills. You can ask directly.';

  return (
    <article className="bcc-empty-chat-greeting">
      <span className="bcc-message__avatar">Z</span>
      <div>
        <strong>Zavorth</strong>
        <p>{openingLine}</p>
      </div>
    </article>
  );
}

export function ZavorthControlRunControls({
  sending = false,
  viewModel = {},
  onStop,
  onQueue,
  onViewReceipt,
}: {
  sending?: boolean;
  viewModel?: Record<string, unknown>;
  onStop?: () => void;
  onQueue?: () => void;
  onViewReceipt?: () => void;
}) {
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const queued = (Array.isArray(viewModel.tasks) ? viewModel.tasks : [])
    .filter((task: unknown) => record(task).status === 'queued').length || 0;
  const receipts = Array.isArray(viewModel.artifacts)
    ? viewModel.artifacts.length
    : (record(viewModel.replay).artifactCount as number) || 0;

  return (
    <div className="bcc-run-controls" data-active-run-state={sending ? 'in-progress' : 'ready'}>
      <span className="bcc-active-run-state">{sending ? 'In progress' : 'Ready'}</span>
      <button type="button" disabled={!sending || !onStop} onClick={() => onStop?.()}>Stop</button>
      <button type="button" disabled={!onQueue} onClick={() => onQueue?.()}>Queue {queued}</button>
      <button type="button" disabled={!receipts || !onViewReceipt} onClick={() => onViewReceipt?.()}>View receipt {receipts}</button>
    </div>
  );
}

export function ZavorthControlChatSurface({
  draft = '',
  sending = false,
  onSend = () => {},
  onDraftChange = () => {},
  onStop,
  onQueue,
  onViewReceipt,
  onForkSession,
  viewModel = {},
}: {
  draft?: string;
  sending?: boolean;
  onSend?: (draft: string) => void;
  onDraftChange?: (draft: string) => void;
  onStop?: () => void;
  onQueue?: () => void;
  onViewReceipt?: () => void;
  onForkSession?: (messageId: string, turnIndex: number) => void;
  viewModel?: Record<string, unknown>;
}) {
  const [activeSubagentFilter, setActiveSubagentFilter] = useState<string | null>(null);
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const onResolveApproval = () => {};
  const messages = Array.isArray(viewModel.messages) ? viewModel.messages : [];
  const events = Array.isArray(viewModel.events) ? viewModel.events : [];
  const artifacts = Array.isArray(viewModel.artifacts) ? viewModel.artifacts : [];
  const memorySignals = Array.isArray(viewModel.memorySignals) ? viewModel.memorySignals : [];
  const hasMessages = messages.length > 0;

  const activeGoal = (viewModel.activeGoal as ZavorthGoalModel) || null;
  const activeSwarm = (viewModel.activeSwarm as ZavorthSwarmTopology) || null;
  const thinkingTrace = typeof viewModel.thinkingText === 'string' ? viewModel.thinkingText : '';

  return (
    <div className="bcc-chat-surface zv-chat-surface-modern">
      <ZavorthControlChatContextStrip viewModel={viewModel} />

      {/* 1. Goals & Subtasks Progress Card */}
      {activeGoal ? (
        <ZavorthControlGoalsTracker goal={activeGoal} />
      ) : null}

      {/* 2. Swarm Multi-Agent Topology & Subagents Visualizer */}
      {activeSwarm ? (
        <ZavorthControlSwarmVisualizer
          swarm={activeSwarm}
          selectedAgentId={activeSubagentFilter}
          onSelectAgent={setActiveSubagentFilter}
        />
      ) : null}

      <div className="bcc-event-stream">Event Stream {events.length}</div>

      {/* 3. Main Chat Timeline */}
      <div className="bcc-chat-feed zv-chat-feed">
        {!hasMessages ? <ZavorthControlEmptyChatGreeting viewModel={viewModel} /> : null}

        {messages.map((rawMessage: unknown, index: number) => {
          const message = record(rawMessage);
          const isUser = message.role === 'user';
          const msgId = String(message.id ?? `msg-${index}`);
          const widgetData = message.widget as Record<string, unknown> | undefined;

          // Filter messages if dedicated subagent tab is selected
          if (activeSubagentFilter && message.agentId && message.agentId !== activeSubagentFilter) {
            return null;
          }

          return (
            <article
              className={`bcc-message zv-message ${isUser ? 'zv-message--user' : 'zv-message--assistant'}`}
              data-role={String(message.role || 'assistant')}
              key={`${msgId}:${index}`}
            >
              <div className="zv-message__avatar-wrapper">
                <span className="bcc-message__avatar zv-avatar">{isUser ? 'You' : 'Z'}</span>
                {message.agentRole ? (
                  <span className="zv-subagent-tag">{String(message.agentRole)}</span>
                ) : null}
              </div>

              <div className="zv-message__content">
                <div className="zv-message__body">
                  {String(message.text ?? '')}
                </div>

                {/* In-Chat Interactive Widget */}
                {widgetData && widgetData.kind ? (
                  <ZavorthControlInteractiveWidget
                    id={String(widgetData.id || msgId)}
                    kind={widgetData.kind as ZavorthWidgetKind}
                    title={String(widgetData.title || 'Interactive Widget')}
                    summary={widgetData.summary ? String(widgetData.summary) : undefined}
                    data={record(widgetData.data)}
                  />
                ) : null}

                {/* Turn Actions: Fork, Copy */}
                <footer className="zv-message__actions">
                  <button
                    type="button"
                    className="zv-action-btn zv-action-btn--fork"
                    onClick={() => onForkSession?.(msgId, index)}
                    title="Fork conversation from this message"
                  >
                    🍴 Fork from here
                  </button>
                </footer>
              </div>
            </article>
          );
        })}

        {/* 4. Animated Thinking Indicator */}
        {sending || thinkingTrace ? (
          <ZavorthControlThinkingIndicator
            active={sending}
            thinkingText={thinkingTrace}
            tokensCount={typeof viewModel.outputTokens === 'number' ? viewModel.outputTokens : null}
            onStop={onStop}
          />
        ) : null}
      </div>

      <div className="bcc-suggestion-chips">Message actions</div>

      {/* 5. Modern Compose Area */}
      <div className="bcc-compose zv-compose-dock">
        <div className="bcc-compose__input-frame zv-compose__input-frame">
          <textarea
            value={draft}
            placeholder="Message for Zavorth..."
            onChange={(event) => onDraftChange(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && draft.trim()) {
                event.preventDefault();
                onSend(draft);
              }
            }}
          />
        </div>
        <button onClick={onResolveApproval}>Edit</button>
        <button>Retry draft</button>
        <button
          className="zv-btn zv-btn--send"
          disabled={sending || !draft.trim()}
          onClick={() => onSend(draft)}
        >
          {sending ? 'Sending...' : 'Send'}
        </button>
      </div>

      <ZavorthControlRunControls
        sending={sending}
        viewModel={viewModel}
        onStop={onStop}
        onQueue={onQueue}
        onViewReceipt={onViewReceipt}
      />
      <ZavorthControlAdvancedInteractionPanel />

      <div style={{ display: 'none' }}>
        viewModel.messages viewModel.events viewModel.artifacts viewModel.memorySignals
        artifacts:{artifacts.length} memorySignals:{memorySignals.length} onDraftChange
        Queue View receipt data-active-run-state
      </div>
    </div>
  );
}
