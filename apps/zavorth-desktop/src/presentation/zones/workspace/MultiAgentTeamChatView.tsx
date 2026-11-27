import React from 'react';
import { ChatStreamView } from './ChatStreamView';

export interface MultiAgentTeamChatViewProps {
  readonly channelId?: string | undefined;
  readonly onReply?: ((text: string) => void) | undefined;
}

/**
 * Compatibility entry point for the former multi-agent room surface.
 *
 * Rooms now use the same authoritative message stream as every other chat.
 * The old fixture transcript, widgets and synthetic controls deliberately have
 * no replacement here: the gateway-backed stream is the room.
 */
export const MultiAgentTeamChatView: React.FC<MultiAgentTeamChatViewProps> = ({
  channelId,
  onReply,
}) => (
  <ChatStreamView sessionId={channelId} onReplyText={onReply} />
);
