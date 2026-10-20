import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { ParticipantIdentityService } from '../../../../../src/domain/channels/application/identity/ParticipantIdentityService.js';

describe('ParticipantIdentityService', () => {
  let tempDir: string;
  let service: ParticipantIdentityService;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-identity-test-'));
    service = new ParticipantIdentityService({ storageDir: tempDir });
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('registers new participants and updates turn counts', () => {
    const p1 = service.registerOrUpdate({
      platform: 'telegram',
      chatId: 'group-100',
      userId: 'user-alice',
      displayName: 'Alice Cooper',
      role: 'owner',
    });

    expect(p1.id).toBe('telegram:group-100:user-alice');
    expect(p1.displayName).toBe('Alice Cooper');
    expect(p1.turnCount).toBe(1);

    // Second turn from same participant
    const p2 = service.registerOrUpdate({
      platform: 'telegram',
      chatId: 'group-100',
      userId: 'user-alice',
    });

    expect(p2.turnCount).toBe(2);
    expect(p2.displayName).toBe('Alice Cooper');
  });

  it('attributes turns with speaker prefixes in group chats and passes through DMs', () => {
    service.registerOrUpdate({
      platform: 'discord',
      chatId: 'channel-dev',
      userId: 'user-bob',
      displayName: 'Bob The Builder',
    });

    // In a group chat
    const groupTurn = service.attributeTurn({
      platform: 'discord',
      chatId: 'channel-dev',
      userId: 'user-bob',
      rawText: 'Can we build it?',
      isGroup: true,
    });

    expect(groupTurn.attributedText).toBe('[Bob The Builder]: Can we build it?');
    expect(groupTurn.isGroup).toBe(true);

    // In a direct message
    const dmTurn = service.attributeTurn({
      platform: 'discord',
      chatId: 'user-bob',
      userId: 'user-bob',
      rawText: 'Hello in private!',
      isGroup: false,
    });

    expect(dmTurn.attributedText).toBe('Hello in private!');
    expect(dmTurn.isGroup).toBe(false);
  });

  it('generates a formatted roster of group participants', () => {
    service.registerOrUpdate({
      platform: 'slack',
      chatId: 'general',
      userId: 'user-1',
      displayName: 'Sarah Connor',
      role: 'admin',
    });
    service.registerOrUpdate({
      platform: 'slack',
      chatId: 'general',
      userId: 'user-2',
      displayName: 'John Connor',
      role: 'member',
    });

    const roster = service.formatGroupRoster('slack', 'general');
    expect(roster).toContain('Conversation Participants:');
    expect(roster).toContain('Sarah Connor (admin, 1 turn(s))');
    expect(roster).toContain('John Connor (member, 1 turn(s))');
  });
});
