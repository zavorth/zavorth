// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GatewayClient, SessionSummary } from '@zavorth/gateway-client-core';
import {
  IPC_CHANNELS,
  type GatewaySwitchResult,
  type ProfileSwitchResult,
} from '../src/core/contracts/IpcContracts';
import {
  gatewayStatusStore,
  profileSwitchStateStore,
  switchActiveProfile,
  switchGatewayEndpoint,
} from '../src/core/shell/LayoutBus';
import {
  chatMessagesStore,
  chatSessionIdStore,
  gatewaySessionsStore,
  resetGatewayBoundStoresForProfileSwitch,
} from '../src/core/gateway/GatewayStores';
import { setRendererGatewayClient } from '../src/core/gateway/RendererGatewayClient';
import { activeProfileIdStore, setActiveProfileId } from '../src/core/settings/ScopedSettingsStore';

interface Deferred<T> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise; });
  return { promise, resolve };
}

function session(id: string): SessionSummary {
  return {
    id: id as SessionSummary['id'],
    title: id,
    kind: 'chat',
    status: 'idle',
    createdAt: 1,
    updatedAt: 2,
    messageCount: 0,
  };
}

function rendererClient(sessionId: string) {
  const listSessions = vi.fn(async () => ({ sessions: [session(sessionId)], total: 1 }));
  const client = {
    state: 'connected',
    listAgents: vi.fn(async () => ({ agents: [] })),
    listSessions,
    listGroups: vi.fn(async () => ({ groups: [] })),
  } as unknown as GatewayClient;
  return { client, listSessions };
}

const originalDesktop = window.zavorthDesktop;
let profileSwitch: (profileId: string) => Promise<ProfileSwitchResult>;
let endpointSwitch: () => Promise<GatewaySwitchResult>;

beforeEach(() => {
  localStorage.clear();
  resetGatewayBoundStoresForProfileSwitch();
  setActiveProfileId('default');
  gatewayStatusStore.set({
    connected: true,
    url: 'ws://127.0.0.1:18789',
    activePort: 18789,
    mode: 'live-gateway',
    profileName: 'default',
  });
  profileSwitchStateStore.set({ status: 'idle' });
  profileSwitch = async (profileId) => ({
    ok: true,
    profileId,
    status: {
      connected: true,
      url: `ws://127.0.0.1:${profileId === 'work' ? 18790 : 18791}`,
      activePort: profileId === 'work' ? 18790 : 18791,
      mode: 'live-gateway',
      profileName: profileId,
    },
  });
  endpointSwitch = async () => { throw new Error('IPC unavailable'); };
  window.zavorthDesktop = {
    platform: 'win32',
    version: 'test',
    ipcInvoke: async (channel: string, ...args: unknown[]) => {
      if (channel === IPC_CHANNELS.PROFILE_SWITCH) {
        return profileSwitch((args[0] as { profileId: string }).profileId);
      }
      if (channel === IPC_CHANNELS.GATEWAY_SWITCH_ENDPOINT) return endpointSwitch();
      return null;
    },
    ipcSend: async () => {},
    ipcOn: () => () => {},
    ipcOff: () => {},
  };
});

afterEach(() => {
  setRendererGatewayClient(null);
  resetGatewayBoundStoresForProfileSwitch();
  setActiveProfileId('default');
  window.zavorthDesktop = originalDesktop;
  vi.restoreAllMocks();
});

describe('Renderer profile switching and re-home', () => {
  it('preserves the active scope and gateway-bound stores after an authoritative failure', async () => {
    const previousSessions = [session('default-session')];
    gatewaySessionsStore.set(previousSessions);
    chatSessionIdStore.set('default-session');
    chatMessagesStore.set([{ id: 'row-1', role: 'user', content: 'Keep me', timestamp: 1 }]);
    const { client, listSessions } = rendererClient('unused');
    setRendererGatewayClient(client);
    profileSwitch = async () => ({
      ok: false,
      profileId: 'default',
      errorCode: 'profile.switch_failed',
      status: gatewayStatusStore.get(),
    });

    const result = await switchActiveProfile('work');

    expect(result.ok).toBe(false);
    expect(activeProfileIdStore.get()).toBe('default');
    expect(gatewayStatusStore.get().profileName).toBe('default');
    expect(gatewaySessionsStore.get()).toBe(previousSessions);
    expect(chatSessionIdStore.get()).toBe('default-session');
    expect(chatMessagesStore.get()).toHaveLength(1);
    expect(listSessions).not.toHaveBeenCalled();
  });

  it('changes the scoped profile only after IPC success and reloads the new gateway domain', async () => {
    gatewaySessionsStore.set([session('default-session')]);
    chatSessionIdStore.set('default-session');
    chatMessagesStore.set([{ id: 'row-1', role: 'user', content: 'Old profile', timestamp: 1 }]);
    const { client, listSessions } = rendererClient('work-session');
    setRendererGatewayClient(client);
    const scopeDuringIpc: string[] = [];
    const baseSwitch = profileSwitch;
    profileSwitch = (profileId) => {
      scopeDuringIpc.push(activeProfileIdStore.get());
      return baseSwitch(profileId);
    };

    const result = await switchActiveProfile('work');

    expect(result.ok).toBe(true);
    expect(scopeDuringIpc).toEqual(['default']);
    expect(activeProfileIdStore.get()).toBe('work');
    expect(gatewayStatusStore.get().profileName).toBe('work');
    expect(gatewaySessionsStore.get().map((item) => item.id)).toEqual(['work-session']);
    expect(chatSessionIdStore.get()).toBeNull();
    expect(chatMessagesStore.get()).toEqual([]);
    expect(listSessions).toHaveBeenCalledTimes(1);
    expect(profileSwitchStateStore.get()).toEqual({ status: 'success', target: 'work' });
  });

  it('ignores a stale successful response after a newer profile switch completes', async () => {
    const workResponse = deferred<ProfileSwitchResult>();
    const personalResponse = deferred<ProfileSwitchResult>();
    profileSwitch = (profileId) => profileId === 'work' ? workResponse.promise : personalResponse.promise;
    const personal = rendererClient('personal-session');
    setRendererGatewayClient(personal.client);

    const workSwitch = switchActiveProfile('work');
    const personalSwitch = switchActiveProfile('personal');
    personalResponse.resolve({
      ok: true,
      profileId: 'personal',
      status: { ...gatewayStatusStore.get(), profileName: 'personal' },
    });
    expect((await personalSwitch).ok).toBe(true);
    workResponse.resolve({
      ok: true,
      profileId: 'work',
      status: { ...gatewayStatusStore.get(), profileName: 'work' },
    });
    const staleResult = await workSwitch;

    expect(staleResult.errorCode).toBe('profile.switch_superseded');
    expect(activeProfileIdStore.get()).toBe('personal');
    expect(gatewayStatusStore.get().profileName).toBe('personal');
    expect(gatewaySessionsStore.get().map((item) => item.id)).toEqual(['personal-session']);
    expect(personal.listSessions).toHaveBeenCalledTimes(1);
    expect(profileSwitchStateStore.get()).toEqual({ status: 'success', target: 'personal' });
  });

  it('preserves connected state and stores when an endpoint switch IPC rejects', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const previousSessions = [session('default-session')];
    gatewaySessionsStore.set(previousSessions);
    const { client, listSessions } = rendererClient('unused');
    setRendererGatewayClient(client);

    const result = await switchGatewayEndpoint('ws://127.0.0.1:19999', 19999);

    expect(result.ok).toBe(false);
    expect(result.status.connected).toBe(true);
    expect(result.status.profileName).toBe('default');
    expect(gatewaySessionsStore.get()).toBe(previousSessions);
    expect(listSessions).not.toHaveBeenCalled();
  });
});
