import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '@nanostores/react';
import {
  IconArrowLeft,
  IconArrowUpRight,
  IconPlus,
  IconRobot,
  IconUsersGroup,
} from '@tabler/icons-react';
import { RichMessageBody, useTranslator } from '@zavorth/ui';
import {
  activeGroupIdStore,
  botsStore,
  createGatewayGroup,
  gatewayGroupsStore,
  openGroupChatSession,
  roomMessagesStore,
  type RoomMessage,
} from '../../../core/gateway/GatewayStores';
import { spawnBotSession } from '../../../core/session/SessionBus';
import { openSurface } from '../../../core/shell/SurfaceBus';
import { PrismWidgetCard } from '../workspace/prism/PrismWidgetCard';

export interface SwarmRoomsViewProps {
  readonly onNavigateBack: () => void;
  readonly className?: string;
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
  const [creating, setCreating] = useState(false);

  const selectedRoom = useMemo(
    () => rooms.find((room) => room.id === activeGroupId) ?? rooms[0] ?? null,
    [rooms, activeGroupId],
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
      {/* Unified Header */}
      <header className="px-6 py-4 border-b border-zv-line bg-zv-canvas flex items-center justify-between gap-4 shrink-0">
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
            <h1 className="text-[15px] font-semibold text-zv-primary truncate">
              {t('roomsSurface.title')}
            </h1>
            <p className="text-[12px] text-zv-muted truncate">
              {t('roomsSurface.subtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCreateRoom}
          disabled={creating}
          className="h-8 px-3 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 disabled:opacity-50 transition-opacity text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
          data-testid="rooms-create-btn"
        >
          <IconPlus size={14} aria-hidden="true" />
          <span>{t('roomsSurface.createRoom')}</span>
        </button>
      </header>

      {/* Two-Column Unified Body */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left Navigation Column: Rooms & Active Bots */}
        <aside className="w-[220px] lg:w-[280px] border-r border-zv-line bg-zv-sunken flex flex-col min-h-0 overflow-y-auto p-3 gap-5 shrink-0">
          <div className="flex flex-col gap-1.5">
            <div className="px-2 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-zv-muted">
              <span>{t('roomsSurface.title')}</span>
              <span>{rooms.length}</span>
            </div>

            {rooms.length === 0 ? (
              <div className="px-3 py-4 rounded-xl border border-zv-line bg-zv-raised/50 text-[12px] text-zv-muted">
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
                        ? 'bg-zv-raised border-zv-primary/40 text-zv-primary'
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

          <div className="flex flex-col gap-1.5">
            <div className="px-2 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-zv-muted">
              <span>{t('roomsSurface.activeBotsHeading')}</span>
              <span>{bots.length}</span>
            </div>

            {bots.map((bot) => (
              <button
                key={bot.id}
                type="button"
                onClick={() => handleOpenBotInWorkspace(bot.id)}
                className="w-full text-left px-3 py-2 rounded-xl hover:bg-zv-hover transition-colors flex items-center justify-between gap-2 text-zv-secondary hover:text-zv-primary cursor-pointer"
                data-testid={`rooms-bot-${bot.id}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <IconRobot size={14} className="text-zv-muted shrink-0" aria-hidden="true" />
                  <span className="text-[12.5px] truncate">{bot.name}</span>
                </div>
                <IconArrowUpRight size={13} className="text-zv-muted shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        </aside>

        {/* Main Transcript Inspector Canvas */}
        <div className="flex-1 min-w-0 flex flex-col bg-zv-canvas overflow-hidden">
          {selectedRoom ? (
            <>
              <div className="px-6 py-3.5 border-b border-zv-line flex items-center justify-between gap-4 shrink-0">
                <div className="min-w-0">
                  <h2 className="text-[14px] font-semibold text-zv-primary truncate">
                    {selectedRoom.title}
                  </h2>
                  <p className="text-[11.5px] text-zv-muted">
                    {t('roomsSurface.membersLabel', { count: selectedRoom.memberIds.length })}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleOpenRoomInWorkspace}
                  className="h-8 px-3 rounded-lg border border-zv-line bg-zv-raised hover:bg-zv-hover text-[12px] font-medium text-zv-primary flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  data-testid="rooms-open-workspace-btn"
                >
                  <span>{t('roomsSurface.openInWorkspace')}</span>
                  <IconArrowUpRight size={14} aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5">
                {roomMessages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[13px] text-zv-muted">
                    {t('roomsSurface.noMessages')}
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
                        <span className="text-[11px] font-medium text-zv-muted px-1">
                          {msg.author ?? msg.role}
                        </span>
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
