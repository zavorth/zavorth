import { describe, expect, it } from 'vitest';
import { createBargeInDetector } from '../src/core/voice/bargeInDetector.js';
import {
  isVoiceStopCommand,
  matchWakeWord,
  shouldInterceptTypedVoiceStop,
} from '../src/core/voice/voiceCommands.js';

describe('spoken stop commands', () => {
  it('matches a whole utterance, including an addressed one', () => {
    expect(isVoiceStopCommand('stop')).toBe(true);
    expect(isVoiceStopCommand('Hey Zavorth, stop!')).toBe(true);
    expect(isVoiceStopCommand('pode parar')).toBe(true);
    expect(isVoiceStopCommand('tchau.')).toBe(true);
  });

  it('never swallows a substantive request that contains the word', () => {
    expect(isVoiceStopCommand('stop the docker container')).toBe(false);
    expect(isVoiceStopCommand('how do I stop a running process?')).toBe(false);
    expect(isVoiceStopCommand('zavorth')).toBe(false);
  });

  it('intercepts typed stops only while a voice conversation is live', () => {
    expect(
      shouldInterceptTypedVoiceStop({ text: 'stop', voiceActive: true, hasAttachments: false }),
    ).toBe(true);
    expect(
      shouldInterceptTypedVoiceStop({ text: 'stop', voiceActive: false, hasAttachments: false }),
    ).toBe(false);
    expect(
      shouldInterceptTypedVoiceStop({ text: 'stop', voiceActive: true, hasAttachments: true }),
    ).toBe(false);
    expect(
      shouldInterceptTypedVoiceStop({
        text: 'stop the deployment',
        voiceActive: true,
        hasAttachments: false,
      }),
    ).toBe(false);
  });
});

describe('wake word', () => {
  it('splits the phrase from the command it opens', () => {
    expect(matchWakeWord('Hey Zavorth, open the logs')).toMatchObject({
      matched: true,
      command: 'open the logs',
    });
    expect(matchWakeWord('oi zavorth')).toMatchObject({ matched: true, command: '' });
  });

  it('does not match a mention in the middle of a sentence', () => {
    expect(matchWakeWord('ask zavorth to review this').matched).toBe(false);
    expect(matchWakeWord('the word zavorth').matched).toBe(false);
  });

  it('accepts a custom phrase list', () => {
    expect(matchWakeWord('computer, summarize', ['computer'])).toMatchObject({
      matched: true,
      command: 'summarize',
    });
  });
});

describe('barge-in detector', () => {
  function calibrated() {
    const detector = createBargeInDetector();
    for (let index = 0; index < 20; index += 1) {
      detector.push(0.02, false, index * 16);
    }
    return detector;
  }

  it('holds the quiet floor through playback and ignores speaker bleed', () => {
    const detector = calibrated();
    let reading = detector.push(0.1, true, 1_000);
    for (let now = 1_600; now <= 2_000; now += 100) {
      reading = detector.push(0.1, true, now);
    }
    expect(reading.trigger).toBeGreaterThanOrEqual(0.14);
    expect(reading.speech).toBe(false);
  });

  it('fires once on sustained speech after the grace window', () => {
    const detector = calibrated();
    expect(detector.push(0.4, true, 1_000).speech).toBe(false);
    expect(detector.push(0.4, true, 1_100).speech).toBe(false);
    expect(detector.push(0.4, true, 1_300).speech).toBe(false);
    let fired = false;
    for (let now = 1_500; now <= 1_900; now += 100) {
      if (detector.push(0.4, true, now).speech) fired = true;
    }
    expect(fired).toBe(true);
    expect(detector.push(0.4, true, 2_000).speech).toBe(false);
  });

  it('re-arms only after playback stops', () => {
    const detector = calibrated();
    for (let now = 1_500; now <= 2_000; now += 100) {
      detector.push(0.45, true, now);
    }
    detector.push(0.05, false, 2_100);
    let fired = false;
    for (let now = 3_000; now <= 3_500; now += 100) {
      if (detector.push(0.45, true, now).speech) fired = true;
    }
    expect(fired).toBe(true);
  });
});
