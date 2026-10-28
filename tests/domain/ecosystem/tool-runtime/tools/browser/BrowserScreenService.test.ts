import { afterAll, beforeEach, describe, expect, test } from '@jest/globals';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { CDPSession } from 'playwright-core';
import { BrowserScreenService } from '../../../../../../src/domain/ecosystem/tool-runtime/tools/browser/BrowserScreenService.js';
import type { ScreenFrameMessage } from '../../../../../../src/domain/ecosystem/tool-runtime/tools/browser/BrowserScreenService.js';
import { BrowserControlLease } from '../../../../../../src/domain/ecosystem/tool-runtime/tools/browser/BrowserControlLease.js';
import type { BrowserSessionState } from '../../../../../../src/domain/ecosystem/tool-runtime/tools/browser/PlaywrightActionTool.js';

const tempRoots: string[] = [];

function makeLease(): { lease: BrowserControlLease; root: string } {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-screen-service-'));
    tempRoots.push(root);
    return { lease: new BrowserControlLease({ leasePath: path.join(root, 'browser-lease.json') }), root };
}

type SentCdpCall = { method: string; params: Record<string, unknown> };

function makeFakeSession(): {
    session: BrowserSessionState;
    cdp: CDPSession;
    sent: SentCdpCall[];
    screencastFrames: Array<(frame: { data: string; sessionId: string; metadata?: { deviceWidth?: number; deviceHeight?: number } }) => void>;
    screenshotCalls: { count: number };
} {
    const sent: SentCdpCall[] = [];
    const screencastFrames: Array<(frame: { data: string; sessionId: string; metadata?: { deviceWidth?: number; deviceHeight?: number } }) => void> = [];
    const screenshotCalls = { count: 0 };
    const cdp = {
        send: (method: string, params: Record<string, unknown>) => {
            sent.push({ method, params });
            return Promise.resolve({});
        },
        on: (event: string, handler: (frame: never) => void) => {
            if (event === 'Page.screencastFrame') {
                screencastFrames.push(handler as (frame: { data: string; sessionId: string; metadata?: { deviceWidth?: number; deviceHeight?: number } }) => void);
            }
        },
        detach: () => Promise.resolve(),
    } as unknown as CDPSession;
    const context = {
        newCDPSession: () => Promise.resolve(cdp),
    };
    const page = {
        screenshot: () => {
            screenshotCalls.count += 1;
            return Promise.resolve(Buffer.from('fake-jpeg-bytes'));
        },
    };
    const session = {
        browser: context,
        context,
        page,
        createdAt: new Date().toISOString(),
        lastActionAt: new Date().toISOString(),
        actionCount: 0,
        lastKnownUrl: null,
        lastTargetPolicy: null,
        lastSelfHealing: null,
    } as unknown as BrowserSessionState;
    return { session, cdp, sent, screencastFrames, screenshotCalls };
}

function makeViewer(viewerId: string, inbox: ScreenFrameMessage[]): { viewerId: string; sessionId: string; send: (message: ScreenFrameMessage) => void } {
    return {
        viewerId,
        sessionId: 'default_tenant',
        send: (message: ScreenFrameMessage) => {
            inbox.push(message);
        },
    };
}

function makeService(lease: BrowserControlLease, session: BrowserSessionState | null): BrowserScreenService {
    return new BrowserScreenService({
        lease,
        getActiveSession: () => session,
        now: () => 1_000_000,
        ticketTtlMs: 30_000,
        minFrameIntervalMs: 0,
    });
}

afterAll(() => {
    for (const dir of tempRoots) {
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

describe('BrowserScreenService (Bot Screen runtime)', () => {
    test('tickets are single-use and expire honestly', () => {
        const { lease } = makeLease();
        const service = makeService(lease, null);

        const ticket = service.mintTicket('viewer-a');
        expect(ticket.viewerId).toBe('viewer-a');

        const redeemed = service.redeemTicket(ticket.ticket);
        expect(redeemed?.viewerId).toBe('viewer-a');

        expect(service.redeemTicket(ticket.ticket)).toBeNull(); // single-use

        const stale = service.mintTicket('viewer-b');
        const expiredService = new BrowserScreenService({
            lease,
            getActiveSession: () => null,
            now: () => 2_000_000, // past the 30s TTL minted at t=1_000_000
        });
        expect(expiredService.redeemTicket(stale.ticket)).toBeNull(); // expired

        expect(service.redeemTicket('screen:unknown:1')).toBeNull(); // unknown
    });

    test('input is fail-closed: nobody may drive without the bound human holder', async () => {
        const { lease } = makeLease();
        const fake = makeFakeSession();
        const service = makeService(lease, fake.session);
        const inbox: ScreenFrameMessage[] = [];
        await service.attachViewer(makeViewer('human-eye', inbox));

        // No holder at all: ignored.
        expect(await service.dispatchInput('human-eye', { type: 'input.mouse', sessionId: 'default_tenant', action: 'click', x: 1, y: 2 })).toBe(false);

        // Agent holds: ignored.
        lease.acquire('agent');
        expect(await service.dispatchInput('human-eye', { type: 'input.mouse', sessionId: 'default_tenant', action: 'click', x: 1, y: 2 })).toBe(false);

        // A human took over via /companion (no viewer bound): still ignored.
        lease.humanTakeover();
        expect(await service.dispatchInput('human-eye', { type: 'input.mouse', sessionId: 'default_tenant', action: 'click', x: 1, y: 2 })).toBe(false);

        // The bound holder drives: dispatched to CDP.
        const acquired = service.acquireHumanControl('human-eye');
        expect(acquired.acquired).toBe(true);
        expect(await service.dispatchInput('human-eye', { type: 'input.mouse', sessionId: 'default_tenant', action: 'click', x: 10, y: 20 })).toBe(true);
        expect(await service.dispatchInput('human-eye', { type: 'input.key', sessionId: 'default_tenant', action: 'down', key: 'a', code: 'KeyA' })).toBe(true);
        const inputCalls = fake.sent.filter((call) => call.method.startsWith('Input.dispatch'));
        expect(inputCalls.length).toBe(3); // press + release + keyDown
        expect(inputCalls[0].params).toMatchObject({ x: 10, y: 20, type: 'mousePressed' });

        // Another viewer (not the bound holder): ignored even while the human holds.
        expect(await service.dispatchInput('somebody-else', { type: 'input.mouse', sessionId: 'default_tenant', action: 'click', x: 1, y: 2 })).toBe(false);
    });

    test('release: wrong viewer refused, holder and force succeed', () => {
        const { lease } = makeLease();
        const service = makeService(lease, null);

        service.acquireHumanControl('human-eye');
        const refused = service.releaseHumanControl('intruder');
        expect(refused.released).toBe(false);
        expect(lease.status().holder).toBe('human');

        const released = service.releaseHumanControl('human-eye');
        expect(released.released).toBe(true);
        expect(lease.status().holder).toBeNull();

        service.acquireHumanControl('human-one');
        const forced = service.releaseHumanControl('human-two', true);
        expect(forced.released).toBe(true);
        expect(lease.status().holder).toBeNull();
    });

    test('thumbnail is suppressed for non-holders while a human holds; the holder still sees it', async () => {
        const { lease } = makeLease();
        const fake = makeFakeSession();
        const service = makeService(lease, fake.session);

        const open = await service.thumbnail('viewer-a');
        expect(open.jpegBase64).not.toBeNull();
        expect(fake.screenshotCalls.count).toBe(1);

        service.acquireHumanControl('holder-viewer');
        const suppressed = await service.thumbnail('viewer-a');
        expect(suppressed.suppressed).toBe(true);
        expect(suppressed.jpegBase64).toBeNull();
        expect(fake.screenshotCalls.count).toBe(1); // no capture happened

        const holderView = await service.thumbnail('holder-viewer');
        expect(holderView.suppressed).toBe(false);
        expect(holderView.jpegBase64).not.toBeNull();
    });

    test('screencast frames fan out to viewers with status events on attach', async () => {
        const { lease } = makeLease();
        const fake = makeFakeSession();
        const service = makeService(lease, fake.session);
        const inbox: ScreenFrameMessage[] = [];
        await service.attachViewer(makeViewer('watcher', inbox));

        const attachStatus = inbox.find((message) => message.type === 'status');
        expect(attachStatus).toMatchObject({ available: true, streaming: true });
        expect(fake.sent.some((call) => call.method === 'Page.startScreencast')).toBe(true);

        expect(fake.screencastFrames.length).toBe(1);
        fake.screencastFrames[0]({ data: 'frame-bytes', sessionId: 'cdp-1', metadata: { deviceWidth: 800, deviceHeight: 600 } });
        await new Promise((resolve) => setImmediate(resolve));
        const frame = inbox.find((message) => message.type === 'frame');
        expect(frame).toMatchObject({ jpegBase64: 'frame-bytes', width: 800, height: 600 });
        expect(fake.sent.some((call) => call.method === 'Page.screencastFrameAck')).toBe(true);
    });

    test('lease transitions reach every viewer; losing human control unbinds input', async () => {
        const { lease } = makeLease();
        const service = makeService(lease, null);
        const inboxA: ScreenFrameMessage[] = [];
        const inboxB: ScreenFrameMessage[] = [];
        await service.attachViewer(makeViewer('viewer-a', inboxA));
        await service.attachViewer(makeViewer('viewer-b', inboxB));

        service.acquireHumanControl('viewer-a');
        // The composition wires lease.onTransition → handleLeaseTransition.
        lease.humanTakeover('operator via /companion browser take');
        service.handleLeaseTransition({ holder: 'human', epoch: 3, reason: 'operator via /companion browser take' });
        expect(inboxA.some((message) => message.type === 'lease' && message.holder === 'human' && message.epoch === 3)).toBe(true);
        expect(inboxB.some((message) => message.type === 'lease' && message.holder === 'human')).toBe(true);

        lease.release('human');
        service.handleLeaseTransition({ holder: null, epoch: 0, reason: null });
        expect(inboxA.some((message) => message.type === 'lease' && message.holder === 'none')).toBe(true);
    });

    test('session close stops the stream and tells the viewers', async () => {
        const { lease } = makeLease();
        const fake = makeFakeSession();
        const service = makeService(lease, fake.session);
        const inbox: ScreenFrameMessage[] = [];
        await service.attachViewer(makeViewer('watcher', inbox));
        inbox.length = 0;

        service.handleSessionClosed('default_tenant');
        const closed = inbox.find((message) => message.type === 'status');
        expect(closed).toMatchObject({ available: false, streaming: false });
        expect(fake.sent.some((call) => call.method === 'Page.stopScreencast')).toBe(true);
    });
});
