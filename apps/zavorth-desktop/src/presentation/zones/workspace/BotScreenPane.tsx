import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconDeviceDesktop,
  IconHandStop,
  IconPictureInPicture,
  IconPlayerPlay,
  IconRefresh,
  IconShieldLock,
} from '@tabler/icons-react';
import { useTranslator } from '@zavorth/ui';
import {
  BotScreenConnection,
  type BotScreenRpcTransport,
} from '@/core/screen/botScreenConnection';
import {
  $botScreen,
  $canDrive,
  $screenUnavailable,
} from '@/core/screen/botScreenStore';
import { mapCssPointToFrameCoordinates } from '@/core/screen/botScreenTypes';
import './bot-screen.css';

export interface BotScreenPaneProps {
  readonly sessionId: string;
  readonly rpc?: BotScreenRpcTransport;
  readonly createWebSocket?: (url: string) => WebSocket;
  readonly autoTakeOverReason?: string | null;
}

export const BotScreenPane: React.FC<BotScreenPaneProps> = ({
  sessionId,
  rpc,
  createWebSocket,
  autoTakeOverReason = null,
}) => {
  const t = useTranslator();
  const state = useStore($botScreen);
  const canDrive = useStore($canDrive);
  const unavailable = useStore($screenUnavailable);

  const connectionRef = useRef<BotScreenConnection | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [pipDocked, setPipDocked] = useState(false);

  const startConnection = useCallback(() => {
    connectionRef.current?.close();
    const conn = new BotScreenConnection({
      sessionId,
      rpc,
      createWebSocket,
    });
    connectionRef.current = conn;
    void conn.connect().then(() => {
      if (autoTakeOverReason) {
        void conn.takeOver(autoTakeOverReason);
      }
    });
  }, [sessionId, rpc, createWebSocket, autoTakeOverReason]);

  useEffect(() => {
    startConnection();
    return () => {
      connectionRef.current?.close();
      connectionRef.current = null;
    };
  }, [startConnection]);

  const holderLabel = useMemo(() => {
    if (unavailable) return t('screen.holder.nobody');
    if (state.holder === 'human') return t('screen.holder.you');
    if (state.holder === 'agent') return t('screen.holder.agent');
    return state.phase === 'live' ? t('screen.holder.agent') : t('screen.holder.nobody');
  }, [unavailable, state.holder, state.phase, t]);

  const statusLine = useMemo(() => {
    if (state.error) return state.error;
    switch (state.phase) {
      case 'connecting':
        return t('screen.status.connecting');
      case 'reconnecting':
        return t('screen.status.reconnecting');
      case 'unavailable':
        return t('screen.status.offline');
      case 'taken-over':
        return t('screen.status.takenOver');
      case 'live':
        return canDrive ? t('screen.status.driving') : t('screen.status.observing');
      default:
        return t('screen.status.observing');
    }
  }, [state.phase, state.error, canDrive, t]);

  const toFrameCoords = useCallback(
    (event: React.MouseEvent<HTMLDivElement> | React.WheelEvent<HTMLDivElement>) => {
      const targetEl = imageRef.current ?? stageRef.current;
      if (!targetEl) return null;
      return mapCssPointToFrameCoordinates(
        event.clientX,
        event.clientY,
        targetEl.getBoundingClientRect(),
        state.frameWidth,
        state.frameHeight,
      );
    },
    [state.frameWidth, state.frameHeight],
  );

  const forwardMouse = useCallback(
    (
      action: 'down' | 'up' | 'move',
      event: React.MouseEvent<HTMLDivElement>,
      button?: 'left' | 'middle' | 'right',
    ) => {
      if (!canDrive) return;
      const point = toFrameCoords(event);
      if (!point) return;
      connectionRef.current?.sendInput({
        type: 'input.mouse',
        sessionId,
        action,
        x: point.x,
        y: point.y,
        ...(button ? { button } : {}),
      });
    },
    [canDrive, sessionId, toFrameCoords],
  );

  const forwardKey = useCallback(
    (action: 'down' | 'up', event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!canDrive) return;
      event.preventDefault();
      event.stopPropagation();
      const modifiers =
        (event.shiftKey ? 1 : 0) |
        (event.ctrlKey ? 2 : 0) |
        (event.altKey ? 4 : 0) |
        (event.metaKey ? 8 : 0);
      connectionRef.current?.sendInput({
        type: 'input.key',
        sessionId,
        action,
        key: event.key,
        code: event.code || event.key,
        ...(modifiers > 0 ? { modifiers } : {}),
        ...(event.key.length === 1 ? { text: event.key } : {}),
      });
    },
    [canDrive, sessionId],
  );

  const dotClass = unavailable
    ? 'bg-zv-muted/60'
    : state.holder === 'human'
      ? 'bg-zv-accent-solid'
      : state.phase === 'live'
        ? 'bg-zv-success-solid'
        : 'bg-zv-muted/60';

  const hasResolution = state.frameWidth > 0 && state.frameHeight > 0;

  return (
    <div
      data-testid="bot-screen-pane"
      data-pip-active={pipDocked}
      className={
        pipDocked
          ? 'zv-screen-shell fixed bottom-14 right-5 z-[45] w-[320px] h-[220px] rounded-xl border border-zv-line shadow-2xl bg-zv-canvas flex flex-col text-zv-primary overflow-hidden'
          : 'zv-screen-shell flex h-full min-h-0 flex-col text-zv-primary overflow-hidden'
      }
    >
      {/* OpenBot-style Quiet 38px Bar */}
      <header className="zv-screen-header">
        <div className="flex items-center gap-2 min-w-0">
          <span
            data-testid="bot-screen-holder-chip"
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-zv-primary shrink-0"
          >
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass}`} />
            <span>{holderLabel}</span>
          </span>

          {hasResolution && !unavailable && (
            <span
              data-testid="bot-screen-status"
              title={statusLine}
              className="text-[11px] font-mono text-zv-muted shrink-0"
            >
              · {`${state.frameWidth}×${state.frameHeight}`}
            </span>
          )}

          {canDrive && (
            <span
              data-testid="bot-screen-driving-hint"
              className="sr-only"
            >
              {t('screen.status.driving')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="bot-screen-pip-toggle"
            aria-pressed={pipDocked}
            onClick={() => setPipDocked((prev) => !prev)}
            title={pipDocked ? 'Dock pane' : 'Floating PiP'}
            aria-label={pipDocked ? 'Dock pane' : 'Floating PiP'}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors cursor-pointer ${
              pipDocked
                ? 'bg-zv-accent-soft text-zv-primary'
                : 'text-zv-muted hover:bg-zv-hover hover:text-zv-primary'
            }`}
          >
            <IconPictureInPicture size={14} stroke={1.6} />
          </button>

          <button
            type="button"
            data-testid="bot-screen-reconnect"
            onClick={startConnection}
            title={t('screen.action.reconnect')}
            aria-label={t('screen.action.reconnect')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zv-muted hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            <IconRefresh size={14} stroke={1.6} />
          </button>

          {state.holder === 'human' ? (
            <button
              type="button"
              data-testid="bot-screen-hand-back"
              disabled={state.takingOver || !canDrive}
              onClick={() => void connectionRef.current?.handBack()}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zv-line bg-zv-canvas px-2.5 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-45 transition-colors cursor-pointer"
            >
              <IconPlayerPlay size={12} stroke={1.8} />
              <span>{state.takingOver ? t('screen.action.handing') : t('screen.action.handBack')}</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="bot-screen-take-over"
              disabled={state.takingOver || unavailable}
              onClick={() => {
                void connectionRef.current?.takeOver('operator-request').then((ok) => {
                  if (ok) stageRef.current?.focus();
                });
              }}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-zv-line bg-zv-canvas px-2.5 text-[11.5px] font-medium text-zv-primary hover:bg-zv-hover disabled:opacity-45 transition-colors cursor-pointer"
            >
              <IconHandStop size={12.5} stroke={1.8} />
              <span>{state.takingOver ? t('screen.action.taking') : t('screen.action.takeOver')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Edge-to-Edge Display Surface */}
      {unavailable ? (
        <div data-testid="bot-screen-offline" className="zv-screen-stage">
          <div className="zv-screen-empty">
            <div className="zv-screen-empty-mark">
              <IconDeviceDesktop size={18} stroke={1.5} />
            </div>
            <div className="space-y-1">
              <p className="m-0 text-[13px] font-medium text-zv-primary">
                {t('screen.offlineHeadline')}
              </p>
              <p className="m-0 text-[12px] leading-relaxed text-zv-muted">
                {statusLine}
              </p>
            </div>
            <button
              type="button"
              onClick={startConnection}
              className="mt-1 inline-flex h-7 items-center gap-1.5 rounded-md border border-zv-line bg-zv-canvas px-3 text-[12px] font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconRefresh size={12.5} stroke={1.7} />
              <span>{t('screen.action.reconnect')}</span>
            </button>
          </div>
        </div>
      ) : state.phase === 'taken-over' ? (
        <div data-testid="bot-screen-taken-over" className="zv-screen-stage">
          <div className="zv-screen-empty">
            <div className="zv-screen-empty-mark">
              <IconShieldLock size={18} stroke={1.5} />
            </div>
            <p className="m-0 text-[12.5px] font-medium text-zv-secondary">
              {t('screen.status.takenOver')}
            </p>
          </div>
        </div>
      ) : (
        <div
          ref={stageRef}
          tabIndex={0}
          aria-label={t('screen.paneTitle')}
          data-testid="bot-screen-frame"
          onMouseDown={(event) => {
            stageRef.current?.focus();
            forwardMouse(
              'down',
              event,
              event.button === 2 ? 'right' : event.button === 1 ? 'middle' : 'left',
            );
          }}
          onMouseMove={(event) => {
            if (event.buttons === 0) return;
            forwardMouse('move', event);
          }}
          onMouseUp={(event) =>
            forwardMouse(
              'up',
              event,
              event.button === 2 ? 'right' : event.button === 1 ? 'middle' : 'left',
            )
          }
          onWheel={(event) => {
            if (!canDrive) return;
            const point = toFrameCoords(event);
            if (!point) return;
            connectionRef.current?.sendInput({
              type: 'input.mouse',
              sessionId,
              action: 'wheel',
              x: point.x,
              y: point.y,
              deltaX: -event.deltaX,
              deltaY: -event.deltaY,
            });
          }}
          onKeyDown={(event) => forwardKey('down', event)}
          onKeyUp={(event) => forwardKey('up', event)}
          className={`zv-screen-stage outline-none ${state.frameDataUrl ? 'has-frame' : ''} ${
            canDrive ? 'cursor-crosshair' : 'cursor-default'
          }`}
        >
          {canDrive && <div className="zv-screen-driving-accent" aria-hidden="true" />}

          {state.frameDataUrl ? (
            <img
              ref={imageRef}
              src={state.frameDataUrl}
              alt={t('screen.paneTitle')}
              data-testid="bot-screen-image"
              draggable={false}
              className="zv-screen-frame-img"
            />
          ) : (
            <div className="zv-screen-empty">
              <div className="zv-screen-empty-mark">
                <IconDeviceDesktop size={18} stroke={1.5} />
              </div>
              <span className="text-[12px] text-zv-muted">{t('screen.status.noFrame')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
