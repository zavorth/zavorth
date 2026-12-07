import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconArrowUpRight,
  IconPlus,
  IconUsersGroup,
} from '@tabler/icons-react';
import { ProceduralAvatar, RichMessageBody, useTranslator } from '@zavorth/ui';
import {
  activeGroupIdStore,
  botsStore,
  chatStreamingStore,
  createGatewayGroup,
  gatewayGroupsStore,
  openGroupChatSession,
  roomMessagesStore,
  sendRoomMessageToGateway,
  type RoomMessage,
} from '../../../core/gateway/GatewayStores';
import { spawnBotSession } from '../../../core/session/SessionBus';
import { openSurface } from '../../../core/shell/SurfaceBus';
import { TwoLineComposer } from '../composer/TwoLineComposer';
import { PrismWidgetCard } from '../workspace/prism/PrismWidgetCard';

export interface SwarmRoomsViewProps {
  readonly onNavigateBack: () => void;
  readonly className?: string;
}

function toMentionHandle(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 24) || 'bot';
}

export const SwarmRoomsView: React.FC<SwarmRoomsViewProps> = ({
  onNavigateBack,
  className = '',
}) => {
  const t = useTranslator();
  const rooms = useStore(gatewayGroupsStore);
  const activeGroupId = useStore(activeGroupIdStore);
  const roomMessages = useStore(roomMessagesStore);
  const bots = useStore(botsStore);
  const isStreaming = useStore(chatStreamingStore);
  const [creating, setCreating] = useState(false);

  const selectedRoom = useMemo(
    () => rooms.find((room) => room.id === activeGroupId) ?? rooms[0] ?? null,
    [rooms, activeGroupId],
  );

  const memberBots = useMemo(() => {
    if (!selectedRoom) return [];
    const byId = new Map(bots.map((bot) => [bot.id, bot]));
    return selectedRoom.memberIds
      .map((id) => byId.get(id))
      .filter((bot): bot is NonNullable<typeof bot> => Boolean(bot));
  }, [selectedRoom, bots]);

  const mentionOptions = useMemo(
    () =>
      (memberBots.length > 0 ? memberBots : bots).map((bot) => ({
        id: bot.id,
        handle: toMentionHandle(bot.name),
        label: bot.name,
        type: 'agent' as const,
      })),
    [memberBots, bots],
  );

  useEffect(() => {
    if (selectedRoom && activeGroupId !== selectedRoom.id) {
      openGroupChatSession(selectedRoom.id, selectedRoom.memberIds);
    }
  }, [selectedRoom, activeGroupId]);

  const handleSelectRoom = (roomId: string, memberIds: readonly string[]): void => {
    openGroupChatSession(roomId, memberIds);
  };

  const handleCreateRoom = (): void => {
    if (creating) return;
    setCreating(true);
    const defaultMembers = bots.slice(0, 2).map((bot) => bot.id);
    const title = `${t('roomsSurface.title')} ${rooms.length + 1}`;
    void createGatewayGroup(title, defaultMembers)
      .then((group) => {
        openGroupChatSession(group.id, group.memberIds);
      })
      .catch((error: unknown) => {
        console.error('[SwarmRoomsView] Failed to create room:', error);
      })
      .finally(() => {
        setCreating(false);
      });
  };

  const handleOpenRoomInWorkspace = (): void => {
    if (!selectedRoom) return;
    openGroupChatSession(selectedRoom.id, selectedRoom.memberIds);
    openSurface('workspace');
  };

  const handleOpenBotInWorkspace = (botId: string): void => {
    openSurface('workspace');
    void spawnBotSession(botId);
  };

  return (
    <section
      className={`flex-1 flex flex-col h-full bg-zv-canvas text-zv-primary overflow-hidden ${className}`}
      data-testid="swarm-rooms-view"
    >
      <header className="px-6 py-3.5 border-b border-zv-line bg-zv-canvas flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onNavigateBack}
            className="h-8 w-8 rounded-lg border border-zv-line bg-zv-raised hover:bg-zv-hover flex items-center justify-center text-zv-secondary hover:text-zv-primary transition-colors cursor-pointer shrink-0"
            title={t('action.back')}
            data-testid="rooms-back-btn"
          >
            <IconArrowLeft size={16} aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[14.5px] font-semibold text-zv-primary truncate">
              {t('roomsSurface.title')}
            </h1>
            <p className="text-[11.5px] text-zv-muted truncate">
              {t('roomsSurface.subtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCreateRoom}
          disabled={creating}
          className="h-8 px-3 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 disabled:opacity-50 transition-opacity text-[12px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
          data-testid="rooms-create-btn"
        >
          <IconPlus size={14} aria-hidden="true" />
          <span>{t('roomsSurface.createRoom')}</span>
        </button>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <aside className="w-[220px] lg:w-[264px] border-r border-zv-line bg-zv-sunken flex flex-col min-h-0 overflow-y-auto p-3 gap-5 shrink-0">
          <div className="flex flex-col gap-1">
            <div className="px-2 flex items-center justify-between text-[11px] font-medium text-zv-muted">
              <span>{t('roomsSurface.title')}</span>
              <span className="tabular-nums">{rooms.length}</span>
            </div>

            {rooms.length === 0 ? (
              <div className="px-3 py-4 rounded-xl border border-zv-line/60 bg-zv-raised/40 text-[12px] text-zv-muted">
                {t('roomsSurface.emptyTitle')}
              </div>
            ) : (
              rooms.map((room) => {
                const isSelected = selectedRoom?.id === room.id;
                return (
                  <button
                    key={room.id}
                    type="button"
                    onClick={() => handleSelectRoom(room.id, room.memberIds)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer flex items-start gap-2.5 ${
                      isSelected
                        ? 'bg-zv-raised border-zv-line text-zv-primary'
                        : 'bg-transparent border-transparent hover:bg-zv-hover text-zv-secondary'
                    }`}
                    data-testid={`room-item-${room.id}`}
                  >
                    <IconUsersGroup
                      size={15}
                      className={`mt-0.5 shrink-0 ${isSelected ? 'text-zv-primary' : 'text-zv-muted'}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium truncate">{room.title}</div>
                      <div className="text-[11px] text-zv-muted mt-0.5">
                        {t('roomsSurface.membersLabel', { count: room.memberIds.length })}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex flex-col gap-1">
            <div className="px-2 flex items-center justify-between text-[11px] font-medium text-zv-muted">
              <span>{t('roomsSurface.activeBotsHeading')}</span>
              <span className="tabular-nums">{bots.length}</span>
            </div>

            {bots.map((bot) => (
              <button
                key={bot.id}
                type="button"
                onClick={() => handleOpenBotInWorkspace(bot.id)}
                className="w-full text-left px-2.5 py-2 rounded-xl hover:bg-zv-hover transition-colors flex items-center justify-between gap-2 text-zv-secondary hover:text-zv-primary cursor-pointer"
                data-testid={`rooms-bot-${bot.id}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ProceduralAvatar name={bot.name} size={20} />
                  <span className="text-[12.5px] truncate">{bot.name}</span>
                </div>
                <IconArrowUpRight size={13} className="text-zv-muted shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        </aside>

        {/* Unified Chat-First Room Canvas with Live TwoLineComposer + @Bot Mentions */}
        <div className="flex-1 min-w-0 flex flex-col bg-zv-canvas overflow-hidden">
          {selectedRoom ? (
            <>
              <div className="px-6 py-3 border-b border-zv-line/80 flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex -space-x-1.5 shrink-0">
                    {memberBots.slice(0, 4).map((bot) => (
                      <span
                        key={bot.id}
                        title={bot.name}
                        className="inline-flex rounded-full ring-2 ring-zv-canvas"
                      >
                        <ProceduralAvatar name={bot.name} size={24} />
                      </span>
                    ))}
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-semibold text-zv-primary truncate">
                      {selectedRoom.title}
                    </h2>
                    <p className="text-[11px] text-zv-muted">
                      {t('roomsSurface.membersLabel', { count: selectedRoom.memberIds.length })}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleOpenRoomInWorkspace}
                  className="h-7 px-2.5 rounded-lg border border-zv-line bg-zv-raised hover:bg-zv-hover text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  data-testid="rooms-open-workspace-btn"
                >
                  <span>{t('roomsSurface.openInWorkspace')}</span>
                  <IconArrowUpRight size={13} aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5">
                {roomMessages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center gap-2 text-center">
                    <div className="flex -space-x-2 mb-1">
                      {memberBots.slice(0, 4).map((bot) => (
                        <ProceduralAvatar key={bot.id} name={bot.name} size={34} />
                      ))}
                    </div>
                    <p className="text-[13px] text-zv-muted max-w-sm">
                      {t('roomsSurface.noMessages')}
                    </p>
                  </div>
                ) : (
                  <div className="max-w-3xl mx-auto flex flex-col gap-5">
                    {roomMessages.map((msg: RoomMessage) => (
                      <article
                        key={msg.id}
                        className={`flex flex-col gap-1.5 ${
                          msg.role === 'user' ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 px-1">
                          {msg.role !== 'user' && (
                            <ProceduralAvatar name={msg.author ?? 'Zavorth'} size={18} />
                          )}
                          <span className="text-[11px] font-medium text-zv-muted">
                            {msg.author ?? msg.role}
                          </span>
                        </div>
                        <div
                          className={
                            msg.role === 'user'
                              ? 'w-fit max-w-[78%] ml-auto rounded-2xl bg-zv-raised border border-zv-line px-4 py-2.5 text-[13.5px]'
                              : 'w-full text-[13.5px]'
                          }
                        >
                          <RichMessageBody
                            content={msg.content}
                            attachments={msg.attachments}
                            renderWidget={(specOrId, key) => {
                              if (typeof specOrId === 'string') {
                                return <PrismWidgetCard key={key} spec={{ id: specOrId, title: specOrId, sessionId: selectedRoom.id }} />;
                              }
                              return (
                                <PrismWidgetCard
                                  key={key}
                                  spec={{
                                    id: specOrId.id ?? `${msg.id}-prism-${key}`,
                                    title: specOrId.title,
                                    template: specOrId.template,
                                    widgetCode: specOrId.widgetCode,
                                    report: specOrId.report,
                                    size: specOrId.size,
                                    state: specOrId.state,
                                    sessionId: selectedRoom.id,
                                  }}
                                />
                              );
                            }}
                          />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>

              <div className="px-4 pb-3 pt-1 max-w-3xl w-full mx-auto shrink-0">
                <TwoLineComposer
                  isRunning={isStreaming}
                  conversationMode={{
                    placeholder: t('roomsSurface.composerPlaceholder'),
                    mentionOptions,
                    onSend: async ({ text, attachments }) => {
                      const result = await sendRoomMessageToGateway(
                        selectedRoom.id,
                        text,
                        attachments,
                      );
                      return Boolean(result);
                    },
                  }}
                />
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-2">
              <div className="h-11 w-11 rounded-2xl bg-zv-raised border border-zv-line flex items-center justify-center text-zv-muted mb-1">
                <IconUsersGroup size={20} aria-hidden="true" />
              </div>
              <h2 className="text-[14px] font-semibold text-zv-primary">
                {rooms.length === 0 ? t('roomsSurface.emptyTitle') : t('roomsSurface.title')}
              </h2>
              <p className="text-[12.5px] text-zv-muted max-w-sm">
                {rooms.length === 0
                  ? t('roomsSurface.emptyBody')
                  : t('roomsSurface.selectRoomPrompt')}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
