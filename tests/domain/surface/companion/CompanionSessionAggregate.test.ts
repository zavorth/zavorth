import { describe, it, expect } from '@jest/globals';
import { CompanionSessionAggregate } from '../../../../src/domain/surface/companion/domain/aggregates/CompanionSessionAggregate.js';
import { ScreenCoordinates } from '../../../../src/domain/surface/companion/domain/value-objects/ScreenCoordinates.js';

describe('CompanionSessionAggregate Root', () => {
  it('should initialize in idle phase with default properties', () => {
    const session = CompanionSessionAggregate.createNew();

    expect(session.getId()).toBeDefined();
    expect(session.getPhase()).toBe('idle');
    expect(session.getCurrentPrompt()).toBe('');
    expect(session.getActiveResponse()).toBe('');
    expect(session.getAttachments()).toHaveLength(0);
    expect(session.getMessages()).toHaveLength(0);
    expect(session.getLastError()).toBeNull();
  });

  it('should summon in voice mode and emit domain events', () => {
    const session = CompanionSessionAggregate.createNew();
    const coords = new ScreenCoordinates(400, 300);

    session.summonInVoiceMode(coords);

    expect(session.getPhase()).toBe('summoned_listening');
    expect(session.getCoordinates().equals(coords)).toBe(true);

    const events = session.pullDomainEvents();
    expect(events).toHaveLength(2);
    expect(events[0].constructor.name).toBe('CompanionSummonedEvent');
    expect(events[1].constructor.name).toBe('CompanionVoiceStartedEvent');
  });

  it('should summon in text mode and transition to composing', () => {
    const session = CompanionSessionAggregate.createNew();
    const coords = new ScreenCoordinates(500, 200);

    session.summonInTextMode(coords);

    expect(session.getPhase()).toBe('composing');
    const events = session.pullDomainEvents();
    expect(events).toHaveLength(1);
    expect(events[0].constructor.name).toBe('CompanionSummonedEvent');
  });

  it('should attach screen capture and file and allow removal by id', () => {
    const session = CompanionSessionAggregate.createNew();
    session.summonInVoiceMode(new ScreenCoordinates(100, 100));

    session.attachScreenCapture(Buffer.from('capture-bytes'), 'data:image/png;base64,thumb');
    expect(session.getAttachments()).toHaveLength(1);
    expect(session.getPhase()).toBe('composing');

    session.attachFile('log.txt', 'text/plain', Buffer.from('log output'));
    expect(session.getAttachments()).toHaveLength(2);

    const firstId = session.getAttachments()[0].id;
    session.removeAttachment(firstId);

    expect(session.getAttachments()).toHaveLength(1);
    expect(session.getAttachments()[0].fileName).toBe('log.txt');
  });

  it('should execute full agent turn with streaming tokens and completion', () => {
    const session = CompanionSessionAggregate.createNew();
    session.summonInTextMode(new ScreenCoordinates(100, 100));

    session.beginAgentExecution('What is the current time?');
    expect(session.getPhase()).toBe('agent_thinking');
    expect(session.getCurrentPrompt()).toBe('What is the current time?');
    expect(session.getMessages()).toHaveLength(1);
    expect(session.getMessages()[0].role).toBe('user');

    session.appendStreamingToken('It ');
    expect(session.getPhase()).toBe('agent_responding_duplex');
    expect(session.getActiveResponse()).toBe('It ');

    session.appendStreamingToken('is noon.');
    expect(session.getActiveResponse()).toBe('It is noon.');

    session.completeTurn();
    expect(session.getPhase()).toBe('completed');
    expect(session.getMessages()).toHaveLength(2);
    expect(session.getMessages()[1].role).toBe('assistant');
    expect(session.getMessages()[1].content).toBe('It is noon.');

    const events = session.pullDomainEvents();
    const completionEvent = events.find(e => e.constructor.name === 'CompanionTurnCompletedEvent');
    expect(completionEvent).toBeDefined();
  });

  it('should allow execution with attachment even if prompt text is empty', () => {
    const session = CompanionSessionAggregate.createNew();
    session.summonInTextMode(new ScreenCoordinates(100, 100));
    session.attachScreenCapture(Buffer.from('screen'));

    expect(() => session.beginAgentExecution('')).not.toThrow();
    expect(session.getPhase()).toBe('agent_thinking');
  });

  it('should reject execution without prompt text and without attachments', () => {
    const session = CompanionSessionAggregate.createNew();
    session.summonInTextMode(new ScreenCoordinates(100, 100));

    expect(() => session.beginAgentExecution('   ')).toThrow('prompt text or at least one attachment');
  });

  it('should handle dismiss cleanly and clear transient data', () => {
    const session = CompanionSessionAggregate.createNew();
    session.summonInVoiceMode(new ScreenCoordinates(100, 100));
    session.attachScreenCapture(Buffer.from('bytes'));

    session.dismiss();

    expect(session.getPhase()).toBe('idle');
    expect(session.getAttachments()).toHaveLength(0);
    expect(session.getCurrentPrompt()).toBe('');
    expect(session.getActiveResponse()).toBe('');

    const events = session.pullDomainEvents();
    const dismissEvent = events.find(e => e.constructor.name === 'CompanionDismissedEvent');
    expect(dismissEvent).toBeDefined();
  });
});
