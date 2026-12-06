import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconDeviceDesktop,
  IconHandStop,
  IconKeyboard,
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

  const holderTag = useMemo(() => {
    if (unavailable) return t('screen.offlineTag');
    if (state.holder === 'human') return t('screen.drivingTag');
    if (state.holder === 'agent') return t('screen.observingTag');
    return state.phase === 'live' ? t('screen.liveTag') : t('screen.offlineTag');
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
      connectionRef.current?.sendInput({
        type: 'input.key',
        sessionId,
        action,
        key: event.key,
        ...(event.key.length === 1 ? { text: event.key } : {}),
      });
    },
    [canDrive, sessionId],
  );

  const badgeTone = unavailable
    ? 'border-zv-line bg-zv-sunken text-zv-muted'
    : state.holder === 'human'
      ? 'border-zv-accent/40 bg-zv-accent-soft text-zv-accent'
      : 'border-zv-success/40 bg-zv-success-soft text-zv-success';

  const hasResolution = state.frameWidth > 0 && state.frameHeight > 0;

  return (
    <div
      data-testid="bot-screen-pane"
      className="zv-screen-shell flex h-full min-h-0 flex-col text-zv-primary overflow-hidden"
    >
      {/* Clean Single-Row Control Bar */}
      <header className="flex h-11 items-center justify-between gap-2 border-b border-zv-line/80 bg-zv-surface/40 px-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            data-testid="bot-screen-holder-chip"
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide ${badgeTone}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                state.phase === 'live' ? 'bg-current animate-pulse' : 'bg-current opacity-50'
              }`}
            />
            <span>{holderTag}</span>
          </span>

          {hasResolution && !unavailable && (
            <span
              data-testid="bot-screen-status"
              className="rounded-md bg-zv-sunken px-1.5 py-0.5 font-mono text-[10px] text-zv-muted shrink-0"
              title={statusLine}
            >
              {`${state.frameWidth}x${state.frameHeight}`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="bot-screen-reconnect"
            onClick={startConnection}
            title={t('screen.action.reconnect')}
            aria-label={t('screen.action.reconnect')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-zv-line/80 bg-zv-canvas text-zv-secondary hover:bg-zv-hover hover:text-zv-primary transition-colors cursor-pointer"
          >
            <IconRefresh size={13} stroke={1.8} />
          </button>

          {state.holder === 'human' ? (
            <button
              type="button"
              data-testid="bot-screen-hand-back"
              disabled={state.takingOver || !canDrive}
              onClick={() => void connectionRef.current?.handBack()}
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-zv-line bg-zv-canvas px-3 text-[11.5px] font-semibold text-zv-primary hover:bg-zv-hover disabled:opacity-50 transition-colors cursor-pointer shadow-xs"
            >
              <IconPlayerPlay size={12} stroke={2} />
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
              className="inline-flex h-7 items-center gap-1.5 rounded-full bg-zv-primary px-3.5 text-[11.5px] font-semibold text-zv-canvas hover:opacity-90 disabled:opacity-45 transition-opacity cursor-pointer shadow-xs"
            >
              <IconHandStop size={12.5} stroke={2} />
              <span>{state.takingOver ? t('screen.action.taking') : t('screen.action.takeOver')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Cinema Dark Display Stage */}
      <div className="flex-1 min-h-0 p-3 flex flex-col">
        {unavailable ? (
          <div
            data-testid="bot-screen-offline"
            className="zv-screen-stage p-6 text-center gap-3"
          >
            <div className="zv-screen-empty-icon">
              <IconDeviceDesktop size={24} stroke={1.5} />
            </div>
            <div className="space-y-1 max-w-xs">
              <p className="m-0 text-[13px] font-semibold zv-screen-empty-title">
                {t('screen.offlineHeadline')}
              </p>
              <p className="m-0 text-xs leading-relaxed zv-screen-empty-sub">
                {statusLine}
              </p>
            </div>
            <button
              type="button"
              onClick={startConnection}
              className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-full border border-zv-line/60 bg-zv-canvas px-4 text-xs font-medium text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconRefresh size={13} stroke={1.8} />
              <span>{t('screen.action.reconnect')}</span>
            </button>
          </div>
        ) : state.phase === 'taken-over' ? (
          <div
            data-testid="bot-screen-taken-over"
            className="zv-screen-stage p-6 text-center gap-3"
          >
            <div className="zv-screen-empty-icon">
              <IconShieldLock size={24} stroke={1.6} />
            </div>
            <p className="m-0 text-xs font-medium max-w-xs zv-screen-empty-title">
              {t('screen.status.takenOver')}
            </p>
          </div>
        ) : (
          <div
            ref={stageRef}
            tabIndex={0}
            aria-label={t('screen.paneTitle')}
            data-testid="bot-screen-frame"
            onMouseDown={(event) => {
              stageRef.current?.focus();
              forwardMouse('down', event, event.button === 2 ? 'right' : event.button === 1 ? 'middle' : 'left');
            }}
            onMouseMove={(event) => {
              if (event.buttons === 0) return;
              forwardMouse('move', event);
            }}
            onMouseUp={(event) =>
              forwardMouse('up', event, event.button === 2 ? 'right' : event.button === 1 ? 'middle' : 'left')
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
            className={`zv-screen-stage outline-none ${
              canDrive ? 'is-driving cursor-crosshair' : 'cursor-default'
            }`}
          >
            {state.frameDataUrl ? (
              <div className="zv-screen-monitor">
                <img
                  ref={imageRef}
                  src={state.frameDataUrl}
                  alt={t('screen.paneTitle')}
                  data-testid="bot-screen-image"
                  draggable={false}
                  className="zv-screen-frame-img"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2.5 p-6 text-center">
                <div className="zv-screen-empty-icon">
                  <IconDeviceDesktop size={22} stroke={1.5} />
                </div>
                <span className="text-xs zv-screen-empty-sub">{t('screen.status.noFrame')}</span>
              </div>
            )}

            {canDrive && (
              <div
                data-testid="bot-screen-driving-hint"
                className="zv-screen-hud"
              >
                <div className="flex items-center gap-2 min-w-0 text-[11px]">
                  <IconKeyboard size={14} stroke={1.7} className="shrink-0 opacity-80" />
                  <span className="truncate">{t('screen.status.driving')}</span>
                </div>
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    void connectionRef.current?.handBack();
                  }}
                  className="shrink-0 rounded-full bg-zv-canvas px-2.5 py-1 text-[10.5px] font-semibold text-zv-primary hover:opacity-90 transition-opacity cursor-pointer"
                >
                  {t('screen.action.handBack')}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
