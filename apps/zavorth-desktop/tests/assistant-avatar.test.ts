import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readIdentity: vi.fn(),
  writeAvatar: vi.fn(),
}));

vi.mock('../src/core/gateway/PersonalizationClient', () => ({
  fetchAssistantAvatarIdentity: mocks.readIdentity,
  patchAssistantAvatar: mocks.writeAvatar,
}));

async function loadStore() {
  vi.resetModules();
  return import('../src/core/personalization/AssistantAvatarStore');
}

describe('assistant avatar store', () => {
  beforeEach(() => {
    mocks.readIdentity.mockReset();
    mocks.writeAvatar.mockReset();
  });

  it('loads the persisted value and the assistant name', async () => {
    mocks.readIdentity.mockResolvedValue({
      ok: true,
      identity: { avatar: 'emoji:🦊', name: 'Nova' },
    });

    const store = await loadStore();
    await store.ensureAssistantAvatarLoaded();

    expect(store.assistantAvatarStore.get()).toMatchObject({
      value: 'emoji:🦊',
      name: 'Nova',
      status: 'ready',
      error: null,
    });
  });

  it('keeps the previous value and reports the error when the write fails', async () => {
    mocks.readIdentity.mockResolvedValue({
      ok: true,
      identity: { avatar: 'preset:aurora', name: 'Zavorth' },
    });
    mocks.writeAvatar.mockResolvedValue({ ok: false, error: 'offline' });

    const store = await loadStore();
    await store.ensureAssistantAvatarLoaded();
    const saved = await store.saveAssistantAvatar('emoji:🦊');

    expect(saved).toBe(false);
    expect(store.assistantAvatarStore.get()).toMatchObject({
      value: 'preset:aurora',
      status: 'ready',
      error: 'offline',
    });
    expect(mocks.writeAvatar).toHaveBeenCalledWith('emoji:🦊');
  });

  it('applies the server value after a successful write', async () => {
    mocks.readIdentity.mockResolvedValue({
      ok: true,
      identity: { avatar: null, name: 'Zavorth' },
    });
    mocks.writeAvatar.mockResolvedValue({
      ok: true,
      previous: null,
      current: 'emoji:🦊',
    });

    const store = await loadStore();
    await store.ensureAssistantAvatarLoaded();
    const saved = await store.saveAssistantAvatar('emoji:🦊');

    expect(saved).toBe(true);
    expect(store.assistantAvatarStore.get()).toMatchObject({
      value: 'emoji:🦊',
      status: 'ready',
      error: null,
    });
  });

  it('clears the avatar through the same write path', async () => {
    mocks.readIdentity.mockResolvedValue({
      ok: true,
      identity: { avatar: 'emoji:🦊', name: 'Zavorth' },
    });
    mocks.writeAvatar.mockResolvedValue({
      ok: true,
      previous: 'emoji:🦊',
      current: null,
    });

    const store = await loadStore();
    await store.ensureAssistantAvatarLoaded();
    const saved = await store.resetAssistantAvatar();

    expect(saved).toBe(true);
    expect(store.assistantAvatarStore.get().value).toBeNull();
    expect(mocks.writeAvatar).toHaveBeenCalledWith(null);
  });
});
