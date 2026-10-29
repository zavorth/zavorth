import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
    BrowserControlLease,
    BrowserLeaseCorruptError,
    LeaseHeldByHumanError,
} from '../../../../../../src/domain/ecosystem/tool-runtime/tools/browser/BrowserControlLease';
import { PlaywrightActionTool } from '../../../../../../src/domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool';

describe('BrowserControlLease (take the wheel)', () => {
    let leasePath: string;

    beforeEach(() => {
        const unique = `zavorth-browser-lease-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        leasePath = path.join(os.tmpdir(), unique, 'browser-lease.json');
    });

    afterEach(() => {
        fs.rmSync(path.dirname(leasePath), { recursive: true, force: true });
    });

    it('acquire as human returns true and status reflects the human holder with an incremented epoch', () => {
        const lease = new BrowserControlLease({ leasePath });

        expect(lease.status()).toEqual({ holder: null, epoch: 0 });

        expect(lease.acquire('human', 'operator takeover')).toBe(true);

        const status = lease.status();
        expect(status.holder).toBe('human');
        expect(status.epoch).toBe(1);

        // Re-acquisition by the same holder refreshes the lease and increments the epoch again.
        expect(lease.acquire('human')).toBe(true);
        expect(lease.status()).toEqual({ holder: 'human', epoch: 2 });
    });

    it('refuses agent acquisition while the human holds the lease', () => {
        const lease = new BrowserControlLease({ leasePath });
        expect(lease.acquire('human', 'operator is driving')).toBe(true);

        expect(lease.acquire('agent')).toBe(false);

        // The refused acquisition leaves the human lease untouched.
        const status = lease.status();
        expect(status.holder).toBe('human');
        expect(status.epoch).toBe(1);
    });

    it('releases only for the current holder and returns the lease to a free state', () => {
        const lease = new BrowserControlLease({ leasePath });
        expect(lease.acquire('human', 'operator takeover')).toBe(true);

        // Wrong holder: refused without throwing, lease unchanged.
        expect(lease.release('agent')).toBe(false);
        expect(lease.status().holder).toBe('human');

        // Right holder: released; the lease becomes free again.
        expect(lease.release('human')).toBe(true);
        expect(lease.status()).toEqual({ holder: null, epoch: 0 });
    });

    it('fails closed on a corrupt lease file: status throws and assertAgentMayAct never passes', () => {
        const lease = new BrowserControlLease({ leasePath });
        fs.mkdirSync(path.dirname(leasePath), { recursive: true });
        fs.writeFileSync(leasePath, '{ this is not a valid lease document');

        expect(() => lease.status()).toThrow(BrowserLeaseCorruptError);
        expect(() => lease.assertAgentMayAct()).toThrow(BrowserLeaseCorruptError);

        // Agent acquisition fails closed over a corrupt lease: a crash or
        // corruption while the human holds control must never hand control
        // back to the agent through the unreadable document.
        expect(lease.acquire('agent')).toBe(false);

        // The refused acquisition leaves the corrupt document untouched.
        expect(() => lease.status()).toThrow(BrowserLeaseCorruptError);

        // Only an explicit human acquisition re-establishes a valid lease
        // document (same semantics as humanTakeover()).
        expect(lease.acquire('human', 'recovery over corrupt lease')).toBe(true);
        expect(lease.status()).toEqual({ holder: 'human', epoch: 1 });
    });

    it('gates getSession itself: a human-held lease makes the shared runtime session seam throw LeaseHeldByHumanError', async () => {
        const lease = new BrowserControlLease({ leasePath });
        expect(lease.acquire('human', 'operator is driving')).toBe(true);

        const tool = new PlaywrightActionTool(undefined, undefined, lease);

        // The session seam is the path SiteSignInService drives directly; it
        // must fail closed before any session resolution or browser launch.
        await expect(tool.getSession('lease-getsession-gate')).rejects.toThrow(LeaseHeldByHumanError);
    });

    it('blocks every PlaywrightActionTool action with LeaseHeldByHumanError while the human holds the lease, screenshot included', async () => {
        const lease = new BrowserControlLease({ leasePath });
        expect(lease.acquire('human', 'human has the wheel')).toBe(true);

        // The exact seam the tool consults throws the typed takeover error.
        expect(() => lease.assertAgentMayAct()).toThrow(LeaseHeldByHumanError);

        const tool = new PlaywrightActionTool(undefined, undefined, lease);
        const getSessionSpy = jest.spyOn(tool as unknown as { getSession: () => Promise<unknown> }, 'getSession');

        // Screenshot and read-only actions fail closed too.
        const screenshot = await tool.execute({ action: 'screenshot' }, { sessionId: 'lease-human-gate-screenshot' });
        expect(screenshot.success).toBe(false);
        expect(screenshot.error).toMatch(/HUMAN_HAS_CONTROL/);
        expect(screenshot.error).toMatch(/human_has_control/);
        expect((screenshot.data as Record<string, unknown>).code).toBe('HUMAN_HAS_CONTROL');

        const navigate = await tool.execute(
            { action: 'navigate', url: 'https://example.com' },
            { sessionId: 'lease-human-gate-navigate' },
        );
        expect(navigate.success).toBe(false);
        expect(navigate.error).toMatch(/HUMAN_HAS_CONTROL/);

        const tabs = await tool.execute({ action: 'tabs' }, { sessionId: 'lease-human-gate-tabs' });
        expect(tabs.success).toBe(false);
        expect(tabs.error).toMatch(/HUMAN_HAS_CONTROL/);

        // The gate fires before session resolution: no browser session was ever touched.
        expect(getSessionSpy).not.toHaveBeenCalled();
    });

    it('acquire_control acquires a free lease for the agent and fails closed while the human holds it', async () => {
        const lease = new BrowserControlLease({ leasePath });
        const tool = new PlaywrightActionTool(undefined, undefined, lease);
        const getSessionSpy = jest.spyOn(tool as unknown as { getSession: () => Promise<unknown> }, 'getSession');

        // Free lease: the agent acquires and nothing else executes.
        const acquired = await tool.execute(
            { action: 'screenshot', acquire_control: true },
            { sessionId: 'lease-acquire-free' },
        );
        expect(acquired.success).toBe(true);
        expect(lease.status()).toEqual({ holder: 'agent', epoch: 1 });
        expect(getSessionSpy).not.toHaveBeenCalled();

        // The agent hands control back.
        const released = await tool.execute(
            { action: 'screenshot', release_control: true },
            { sessionId: 'lease-release-agent' },
        );
        expect(released.success).toBe(true);
        expect(lease.status()).toEqual({ holder: null, epoch: 0 });
        expect(getSessionSpy).not.toHaveBeenCalled();

        // The human takes the wheel; the agent can no longer acquire.
        expect(lease.acquire('human', 'operator takeover')).toBe(true);

        const blocked = await tool.execute(
            { action: 'screenshot', acquire_control: true },
            { sessionId: 'lease-acquire-blocked' },
        );
        expect(blocked.success).toBe(false);
        expect(blocked.error).toMatch(/HUMAN_HAS_CONTROL/);
        expect(lease.status().holder).toBe('human');
        expect(getSessionSpy).not.toHaveBeenCalled();
    });
});

describe('BrowserControlLease (TTL expiration)', () => {
    let leasePath: string;

    beforeEach(() => {
        const unique = `zavorth-browser-lease-ttl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        leasePath = path.join(os.tmpdir(), unique, 'browser-lease.json');
    });

    afterEach(() => {
        fs.rmSync(path.dirname(leasePath), { recursive: true, force: true });
    });

    it('expires human lease after TTL and transitions to neutral state', async () => {
        const lease = new BrowserControlLease({ leasePath, humanLeaseTtlMs: 100 });

        expect(lease.acquire('human', 'operator takeover')).toBe(true);
        expect(lease.status()).toEqual({ holder: 'human', epoch: 1 });

        // Wait for TTL to expire
        await new Promise((resolve) => setTimeout(resolve, 200));

        const status = lease.status();
        expect(status.holder).toBeNull();
        expect(status.epoch).toBe(2);
    });

    it('resets TTL on human activity', async () => {
        const lease = new BrowserControlLease({ leasePath, humanLeaseTtlMs: 100 });

        expect(lease.acquire('human', 'operator takeover')).toBe(true);
        expect(lease.status()).toEqual({ holder: 'human', epoch: 1 });

        // Reset TTL before it expires
        await new Promise((resolve) => setTimeout(resolve, 50));
        lease.resetTtlOnActivity();

        // Wait past original TTL but not past reset TTL
        await new Promise((resolve) => setTimeout(resolve, 80));

        // Should still be human
        expect(lease.status().holder).toBe('human');
        expect(lease.status().epoch).toBe(1);

        // Now let it expire
        await new Promise((resolve) => setTimeout(resolve, 150));

        const status = lease.status();
        expect(status.holder).toBeNull();
        expect(status.epoch).toBe(2);
    });

    it('does not expire if agent holds the lease', async () => {
        const lease = new BrowserControlLease({ leasePath, humanLeaseTtlMs: 100 });

        expect(lease.acquire('agent', 'autonomous session')).toBe(true);
        expect(lease.status()).toEqual({ holder: 'agent', epoch: 1 });

        // Wait well past TTL
        await new Promise((resolve) => setTimeout(resolve, 200));

        // Agent should still hold the lease
        expect(lease.status()).toEqual({ holder: 'agent', epoch: 1 });
    });

    it('resets TTL on humanTakeover', async () => {
        const lease = new BrowserControlLease({ leasePath, humanLeaseTtlMs: 100 });

        // Agent holds lease
        expect(lease.acquire('agent', 'autonomous')).toBe(true);
        expect(lease.status()).toEqual({ holder: 'agent', epoch: 1 });

        // Human takes over - epoch increments from 1 to 2
        lease.humanTakeover('operator takeover');
        expect(lease.status()).toEqual({ holder: 'human', epoch: 2 });

        // Wait past TTL
        await new Promise((resolve) => setTimeout(resolve, 200));

        // Should expire
        expect(lease.status().holder).toBeNull();
        expect(lease.status().epoch).toBe(3);
    });

    it('resetTtlOnActivity does nothing when agent holds lease', async () => {
        const lease = new BrowserControlLease({ leasePath, humanLeaseTtlMs: 100 });

        expect(lease.acquire('agent')).toBe(true);

        // This should be a no-op
        lease.resetTtlOnActivity();

        // Wait past TTL
        await new Promise((resolve) => setTimeout(resolve, 200));

        // Agent should still hold
        expect(lease.status()).toEqual({ holder: 'agent', epoch: 1 });
    });

    it('release clears TTL timer', async () => {
        const lease = new BrowserControlLease({ leasePath, humanLeaseTtlMs: 100 });

        expect(lease.acquire('human')).toBe(true);
        expect(lease.release('human')).toBe(true);

        // Should not expire because timer was cleared
        await new Promise((resolve) => setTimeout(resolve, 200));

        expect(lease.status()).toEqual({ holder: null, epoch: 0 });
    });

    it('agent acquire after human clears TTL', async () => {
        const lease = new BrowserControlLease({ leasePath, humanLeaseTtlMs: 100 });

        expect(lease.acquire('human')).toBe(true);
        expect(lease.acquire('agent')).toBe(false); // refused

        // Agent takes over after human releases
        lease.release('human');
        expect(lease.acquire('agent')).toBe(true);

        // Wait past TTL
        await new Promise((resolve) => setTimeout(resolve, 200));

        // Agent should still hold with epoch 1 (fresh acquisition after release)
        expect(lease.status()).toEqual({ holder: 'agent', epoch: 1 });
    });
});
