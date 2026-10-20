import type { CanonicalChannelPlatform } from '../../../../domain/channels/domain/contracts/ChannelMessageContract.js';

export type ParticipantRole = 'owner' | 'admin' | 'member' | 'guest' | 'bot';

export interface ParticipantRecord {
  id: string;
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
  displayName: string;
  username?: string;
  role: ParticipantRole;
  firstSeenAt: string;
  lastSeenAt: string;
  turnCount: number;
  metadata?: Record<string, unknown>;
}

export interface RegisterParticipantInput {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
  displayName?: string;
  username?: string;
  role?: ParticipantRole;
  metadata?: Record<string, unknown>;
}

export interface TurnAttributionInput {
  platform: CanonicalChannelPlatform;
  chatId: string;
  userId: string;
  rawText: string;
  isGroup?: boolean;
}

export interface TurnAttributionResult {
  participant: ParticipantRecord;
  attributedText: string;
  rawText: string;
  isGroup: boolean;
}

export interface GroupContextSnapshot {
  platform: CanonicalChannelPlatform;
  chatId: string;
  activeParticipants: ParticipantRecord[];
  totalParticipants: number;
}
