import fs from 'node:fs';
import type {
  Channel,
  ConversationId,
  GroupRoutingPolicy,
  OrgId,
  SessionId,
  UserId,
} from '@zavorth/gateway-client-core';
import type { SqliteConversationRepository } from './SqliteConversationRepository.js';
import { requireRecord, requiredString } from './ConversationValidation.js';

export interface LegacyGroupMigrationResult {
  readonly sourcePath: string;
  readonly imported: number;
}

export function migrateLegacyGroupsToChannels(
  repository: SqliteConversationRepository,
  sourcePath: string,
  orgId: OrgId,
  createdByUserId: UserId,
  now = Date.now(),
): LegacyGroupMigrationResult {
  if (!fs.existsSync(sourcePath)) return { sourcePath, imported: 0 };
  const source = fs.readFileSync(sourcePath, 'utf8');
  const parsed: unknown = JSON.parse(source);
  const file = requireRecord(parsed, 'legacy group catalog');
  const version = file.version === undefined ? 1 : file.version;
  if (version !== 1 && version !== 2) {
    throw new Error(`Unsupported legacy group catalog version: ${String(version)}.`);
  }
  if (!Array.isArray(file.groups)) throw new Error('The legacy group catalog requires a groups array.');
  const channels = file.groups.map((value, index) => parseLegacyGroup(
    value,
    index,
    version,
    orgId,
    createdByUserId,
    now,
  ));
  repository.upsertChannels(channels);
  return { sourcePath, imported: channels.length };
}

function parseLegacyGroup(
  value: unknown,
  index: number,
  sourceVersion: 1 | 2,
  orgId: OrgId,
  createdByUserId: UserId,
  now: number,
): Channel {
  const group = requireRecord(value, `legacy group ${index}`);
  const id = requiredString(group.id, `legacy group ${index}.id`);
  const createdAt = isoTimestamp(group.createdAt, `legacy group ${id}.createdAt`, now);
  const updatedAt = isoTimestamp(group.updatedAt, `legacy group ${id}.updatedAt`, createdAt);
  const memberSessionIds = sessionIds(group.sessionIds, id);
  const leaderSessionId = group.leaderSessionId === null || group.leaderSessionId === undefined
    ? null
    : requiredString(group.leaderSessionId, `legacy group ${id}.leaderSessionId`) as SessionId;
  if (leaderSessionId && memberSessionIds.length > 0 && !memberSessionIds.includes(leaderSessionId)) {
    throw new Error(`Legacy group "${id}" has a leader outside its membership.`);
  }
  return {
    id: id as ConversationId,
    orgId,
    backend: 'gateway',
    kind: 'channel',
    name: requiredString(group.name, `legacy group ${id}.name`, 2_000),
    visibility: 'private',
    audienceRoleIds: [],
    memberSessionIds,
    createdByUserId,
    createdAt,
    updatedAt,
    leaderSessionId,
    routing: routingPolicy(group.routing, sourceVersion, id),
    metadata: { legacyGroupSourceVersion: sourceVersion },
  };
}

function sessionIds(value: unknown, groupId: string): SessionId[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`Legacy group "${groupId}" sessionIds must be an array.`);
  return [...new Set(value.map((entry, index) =>
    requiredString(entry, `legacy group ${groupId}.sessionIds[${index}]`) as SessionId,
  ))];
}

function routingPolicy(value: unknown, sourceVersion: 1 | 2, groupId: string): GroupRoutingPolicy {
  if (value === undefined || value === null) {
    if (sourceVersion === 1) return 'everyone';
    throw new Error(`Legacy group "${groupId}" requires a routing policy.`);
  }
  if (value === 'everyone' || value === 'lead' || value === 'auto') return value;
  throw new Error(`Legacy group "${groupId}" has an invalid routing policy.`);
}

function isoTimestamp(value: unknown, label: string, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback;
  const text = requiredString(value, label);
  const parsed = Date.parse(text);
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be an ISO timestamp.`);
  return parsed;
}
