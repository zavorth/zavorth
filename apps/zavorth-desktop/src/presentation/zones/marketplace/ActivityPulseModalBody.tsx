import React, { useMemo } from 'react';
import { useStore } from '@nanostores/react';
import { IconActivity, IconCheck, IconClock, IconMessageCircle } from '@tabler/icons-react';
import { Badge, useTranslator } from '@zavorth/ui';
import { activeSessionIdStore, sessionsStore } from '@/core/session/SessionBus';
import { gatewayStatusStore } from '@/core/shell/LayoutBus';

/**
 * Live Activity Pulse & Run Inspector modal body showing real session turns,
 * tool activity, and Gateway health for the active workspace session.
 */
export const ActivityPulseModalBody: React.FC = () => {
  const t = useTranslator();
  const sessions = useStore(sessionsStore);
  const activeSessionId = useStore(activeSessionIdStore);
  const gateway = useStore(gatewayStatusStore);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0] ?? null,
    [sessions, activeSessionId],
  );

  const recentTurns = useMemo(() => {
    if (!activeSession) return [];
    return [...activeSession.messages].slice(-12).reverse();
  }, [activeSession]);

  return (
    <div className="space-y-4" data-testid="activity-pulse-body">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="rounded-xl border border-zv-line/60 bg-zv-sunken/50 p-3 space-y-1">
          <div className="text-[11px] text-zv-muted">{t('extensions.pulse.gatewayPulse')}</div>
          <div className="flex items-center gap-1.5 text-[13px] font-semibold text-zv-primary">
            <span
              className={`size-2 rounded-full ${
                gateway.connected ? 'bg-zv-success-solid' : 'bg-zv-muted'
              }`}
            />
            <span>{gateway.connected ? t('extensions.pulse.online') : t('common.local')}</span>
          </div>
        </div>
        <div className="rounded-xl border border-zv-line/60 bg-zv-sunken/50 p-3 space-y-1">
          <div className="text-[11px] text-zv-muted">{t('extensions.pulse.activeSessions')}</div>
          <div className="text-[13px] font-semibold text-zv-primary">{sessions.length}</div>
        </div>
        <div className="rounded-xl border border-zv-line/60 bg-zv-sunken/50 p-3 space-y-1">
          <div className="text-[11px] text-zv-muted">{t('extensions.pulse.sessionTurns')}</div>
          <div className="text-[13px] font-semibold text-zv-primary">
            {activeSession?.messages.length ?? 0}
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-zv-primary">
          <IconActivity size={14} className="text-zv-accent" />
          <span>
            {t('extensions.pulse.runInspectorTitle', {
              session: activeSession?.title || t('extensions.pulse.noSessionSelected'),
            })}
          </span>
        </div>

        {recentTurns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zv-line/60 bg-zv-sunken/30 px-4 py-6 text-center text-[12px] text-zv-muted">
            {t('extensions.pulse.emptyRuns')}
          </div>
        ) : (
          <div className="space-y-1.5">
            {recentTurns.map((msg) => (
              <div
                key={msg.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-zv-line/50 bg-zv-sunken/45 px-3.5 py-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <span className="mt-0.5 text-zv-muted shrink-0">
                    {msg.role === 'assistant' ? (
                      <IconCheck size={13} className="text-zv-success" />
                    ) : (
                      <IconMessageCircle size={13} />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Badge tone={msg.role === 'assistant' ? 'accent' : 'neutral'}>
                        {msg.role}
                      </Badge>
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-zv-muted">
                        <IconClock size={10} />
                        {new Date(msg.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <p className="m-0 mt-1 text-[12px] text-zv-secondary line-clamp-2">
                      {msg.content}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
