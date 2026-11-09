import { beforeEach, describe, expect, it } from 'vitest';

import {
  $remoteHandoverState,
  closeRemoteHandoverModal,
  generateRemoteHandover,
  HANDOVER_EXPIRATION_MS,
  isHandoverExpired,
  markHandoverClaimed,
  openRemoteHandoverModal,
} from './remote-handover';

describe('remote-handover store', () => {
  beforeEach(() => {
    $remoteHandoverState.set({
      isOpen: false,
      activeHandover: null,
    });
  });

  it('generates a valid remote handover payload with secure token and URL', () => {
    const sessionId = 'session_test_987';
    const handover = generateRemoteHandover(sessionId);

    expect(handover.sessionId).toBe(sessionId);
    expect(handover.token.length).toBeGreaterThanOrEqual(10);
    expect(handover.handoverUrl).toContain('https://companion.zavorth.app/session/session_test_987?token=');
    expect(handover.expiresAt).toBeGreaterThan(Date.now());
    expect(handover.claimed).toBe(false);

    const state = $remoteHandoverState.get();
    expect(state.isOpen).toBe(true);
    expect(state.activeHandover?.token).toBe(handover.token);
  });

  it('toggles modal open and closed state cleanly', () => {
    openRemoteHandoverModal('session_alpha');
    expect($remoteHandoverState.get().isOpen).toBe(true);

    closeRemoteHandoverModal();
    expect($remoteHandoverState.get().isOpen).toBe(false);
  });

  it('detects expired handover correctly', () => {
    const handover = generateRemoteHandover('session_1');
    expect(isHandoverExpired(handover)).toBe(false);

    const expiredHandover = {
      ...handover,
      expiresAt: Date.now() - 1000,
    };
    expect(isHandoverExpired(expiredHandover)).toBe(true);
  });

  it('marks handover as claimed when mobile joins', () => {
    generateRemoteHandover('session_1');
    expect($remoteHandoverState.get().activeHandover?.claimed).toBe(false);

    markHandoverClaimed();
    expect($remoteHandoverState.get().activeHandover?.claimed).toBe(true);
  });
});
