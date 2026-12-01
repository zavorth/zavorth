import { describe, expect, it } from '@jest/globals';
import {
  MEETING_PROVIDER_PROFILES,
  meetingHostAllowed,
  normalizeProviderMeetingUrl,
  validateMeetingProviderUrl,
} from '../../../src/domain/meeting/MeetingProviderCatalog.js';

describe('MeetingProviderCatalog URL policy', () => {
  it('accepts canonical provider meeting URLs over https', () => {
    const result = validateMeetingProviderUrl('https://meet.google.com/abc-defg-hij');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.normalizedUrl).toBe('https://meet.google.com/abc-defg-hij');
    }
  });

  it('rejects plain http, unknown hosts, embedded credentials, and private targets', () => {
    expect(validateMeetingProviderUrl('http://meet.google.com/abc-defg-hij')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('https://meet.example.com/room-101')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('https://user:secret@meet.google.com/room')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('https://127.0.0.1/room')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('https://10.0.0.5/room')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('https://192.168.1.10/room')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('https://[::1]/room')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('https://gateway.internal/room')).toMatchObject({ ok: false });
    expect(validateMeetingProviderUrl('not a meeting url')).toMatchObject({ ok: false });
  });

  it('extends the host allowlist only through an explicit policy seam', () => {
    expect(
      validateMeetingProviderUrl('https://meet.example.com/room-101', {
        allowedHosts: ['meet.example.com'],
      }),
    ).toMatchObject({ ok: true });

    // The seam never relaxes https, credentials, or the private-network protection.
    expect(
      validateMeetingProviderUrl('http://meet.example.com/room-101', {
        allowedHosts: ['meet.example.com'],
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateMeetingProviderUrl('https://user:secret@meet.example.com/room', {
        allowedHosts: ['meet.example.com'],
      }),
    ).toMatchObject({ ok: false });
    expect(
      validateMeetingProviderUrl('https://127.0.0.1/room', { allowedHosts: ['127.0.0.1'] }),
    ).toMatchObject({ ok: false });
  });

  it('keeps the allowed hosts aligned with the canonical provider catalog', () => {
    expect(meetingHostAllowed('meet.google.com')).toBe(true);
    expect(meetingHostAllowed('zoom.us')).toBe(true);
    expect(meetingHostAllowed('teams.microsoft.com')).toBe(true);
    expect(meetingHostAllowed('slack.com')).toBe(true);
    expect(meetingHostAllowed('meet.example.com')).toBe(false);
    for (const profile of MEETING_PROVIDER_PROFILES) {
      for (const host of profile.hosts) {
        expect(meetingHostAllowed(host)).toBe(true);
      }
    }
  });

  it('shares the catalog host rules with the canonical runtime normalizer', () => {
    expect(normalizeProviderMeetingUrl(MEETING_PROVIDER_PROFILES[0]!, 'https://meet.google.com/room')).toBe(
      'https://meet.google.com/room',
    );
    expect(() =>
      normalizeProviderMeetingUrl(MEETING_PROVIDER_PROFILES[0]!, 'http://meet.google.com/room'),
    ).toThrow(/HTTPS/);
  });
});
