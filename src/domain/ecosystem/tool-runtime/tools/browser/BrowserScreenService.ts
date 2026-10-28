import { z } from 'zod';
import type { CDPSession } from 'playwright-core';
import { logger } from '../../../../../logger.js';
import { BrowserControlLease } from './BrowserControlLease.js';
import {
    PlaywrightActionTool,
    type BrowserSessionState,
} from './PlaywrightActionTool.js';

/**
 * Runtime half of the Bot Screen: live frames of the agent's browser plus
 * human control, gated by the browser control lease.
 *
 * Hermes streams RFB over a real X display; the agent browser here is
 * headless Chromium, so the faithful equivalent is a CDP screencast for
 * frames and CDP Input.dispatch* for the human's mouse and keyboard.
 *
 * Fail-closed rules (never violated):
 *  - A viewer must hold a single-use ticket (30s) to attach a frame socket.
 *  - Input executes ONLY when the lease holder is 'human' AND the sending
 *    viewer is the one that drove `screen.lease.acquire`. Any other input
 *    is ignored and warn-logged. `/companion browser take` freezes the
 *    agent and lets every viewer watch, but binds input to nobody.
 *  - The live stream is never suppressed; only the thumbnail is hidden
 *    from non-holders while a human holds control (hermes parity).
 */

export const DEFAULT_SCREEN_SESSION_KEY = 'default_tenant';
const TICKET_TTL_MS = 30_000;
const MIN_FRAME_INTERVAL_MS = 250;
const THUMBNAIL_MAX_WIDTH = 1024;
const THUMBNAIL_JPEG_QUALITY = 70;

/** Single-use admission ticket minted by `screen.observe`. */
export const screenTicketSchema = z.object({
    ticket: z.string().min(1),
    viewerId: z.string().min(1),
    sessionId: z.string().min(1),
    expiresAt: z.number().int().positive(),
});
export type ScreenTicket = z.infer<typeof screenTicketSchema>;

/** Server→viewer frame-socket messages (see the pinned Bot Screen contract). */
export const screenFrameMessageSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('frame'),
        sessionId: z.string(),
        jpegBase64: z.string(),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
        ts: z.string(),
    }),
    z.object({
        type: z.literal('lease'),
        sessionId: z.string(),
        holder: z.enum(['human', 'agent', 'none']),
        epoch: z.number().int().nonnegative(),
        reason: z.string().nullable(),
    }),
    z.object({
        type: z.literal('status'),
        sessionId: z.string(),
        available: z.boolean(),
        streaming: z.boolean(),
    }),
    z.object({
        type: z.literal('close'),
        sessionId: z.string(),
        code: z.string().min(1),
    }),
]);
export type ScreenFrameMessage = z.infer<typeof screenFrameMessageSchema>;

/** Viewer→server input messages. Fail-closed translation to CDP Input. */
export const screenInputMessageSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('input.mouse'),
        sessionId: z.string().min(1),
        action: z.enum(['move', 'down', 'up', 'click', 'dblclick', 'wheel']),
        x: z.number().finite(),
        y: z.number().finite(),
        button: z.enum(['left', 'middle', 'right']).optional(),
        deltaX: z.number().finite().optional(),
        deltaY: z.number().finite().optional(),
    }),
    z.object({
        type: z.literal('input.key'),
        sessionId: z.string().min(1),
        action: z.enum(['down', 'up']),
        key: z.string().min(1).max(64),
        code: z.string().min(1).max(64),
        modifiers: z.number().int().nonnegative().optional(),
    }),
]);
export type ScreenInputMessage = z.infer<typeof screenInputMessageSchema>;

/** A connected viewer: the frame-socket bridge supplies the send callback. */
export type ScreenViewerConnection = {
    viewerId: string;
    sessionId: string;
    send: (message: ScreenFrameMessage) => void;
};

export type BrowserScreenServiceOptions = {
    /** Injectable for tests; defaults to the process-wide shared lease. */
    lease?: BrowserControlLease;
    /**
     * Injectable active-session accessor; defaults to the Playwright seam.
     * Tests stub this — production never overrides it.
     */
    getActiveSession?: (sessionId: string) => BrowserSessionState | null;
    /** Injectable clock (ms) for ticket expiry; defaults to Date.now. */
    now?: () => number;
    /** Injectable ticket TTL; defaults to 30s. */
    ticketTtlMs?: number;
    /** Injectable min interval between emitted frames; defaults to 250ms. */
    minFrameIntervalMs?: number;
};

type ActiveStream = {
    sessionId: string;
    cdp: CDPSession;
    screencastSessionId: number | string | null;
    lastFrameAt: number;
};

export class BrowserScreenService {
    private readonly lease: BrowserControlLease;
    private readonly getActiveSession: (sessionId: string) => BrowserSessionState | null;
    private readonly now: () => number;
    private readonly ticketTtlMs: number;
    private readonly minFrameIntervalMs: number;

    private readonly tickets = new Map<string, ScreenTicket>();
    private readonly viewers = new Map<string, ScreenViewerConnection>();
    private readonly streams = new Map<string, ActiveStream>();
    /** The viewer that drove screen.lease.acquire — the only input source. */
    private holderViewerId: string | null = null;

    public constructor(options?: BrowserScreenServiceOptions) {
        this.lease = options?.lease ?? PlaywrightActionTool.sharedBrowserControlLease();
        this.getActiveSession = options?.getActiveSession ?? ((sessionId) =>
            PlaywrightActionTool.getActiveBrowserSession(sessionId)
        );
        this.now = options?.now ?? (() => Date.now());
        this.ticketTtlMs = options?.ticketTtlMs ?? TICKET_TTL_MS;
        this.minFrameIntervalMs = options?.minFrameIntervalMs ?? MIN_FRAME_INTERVAL_MS;
    }

    // ------------------------------------------------------------------
    // screen.status
    // ------------------------------------------------------------------

    public status(sessionId: string = DEFAULT_SCREEN_SESSION_KEY): {
        available: boolean;
        holder: 'human' | 'agent' | null;
        epoch: number;
        reason: string | null;
        streaming: boolean;
    } {
        const leaseState = this.lease.status();
        return {
            available: this.getActiveSession(sessionId) !== null,
            holder: leaseState.holder,
            epoch: leaseState.epoch,
            reason: null,
            streaming: this.streams.has(sessionId),
        };
    }

    // ------------------------------------------------------------------
    // screen.observe — single-use ticket minting
    // ------------------------------------------------------------------

    public mintTicket(viewerId: string, sessionId: string = DEFAULT_SCREEN_SESSION_KEY): ScreenTicket {
        const parsedViewerId = z.string().min(1).parse(viewerId);
        const ticket: ScreenTicket = screenTicketSchema.parse({
            ticket: `screen:${parsedViewerId}:${this.now()}:${Math.random().toString(36).slice(2, 10)}`,
            viewerId: parsedViewerId,
            sessionId,
            expiresAt: this.now() + this.ticketTtlMs,
        });
        this.tickets.set(ticket.ticket, ticket);
        return ticket;
    }

    /**
     * Single-use redemption: a valid, unexpired, unclaimed ticket binds the
     * viewer. Expired and unknown tickets are refused; a redeemed ticket can
     * never be redeemed again.
     */
    public redeemTicket(ticket: string): ScreenTicket | null {
        const record = this.tickets.get(ticket);
        if (!record) {
            return null;
        }
        this.tickets.delete(ticket);
        if (record.expiresAt <= this.now()) {
            return null;
        }
        return record;
    }

    // ------------------------------------------------------------------
    // Viewer registration (called by the frame-socket bridge)
    // ------------------------------------------------------------------

    public async attachViewer(connection: ScreenViewerConnection): Promise<void> {
        this.viewers.set(connection.viewerId, connection);
        const stream = await this.ensureStream(connection.sessionId);
        if (stream) {
            connection.send({
                type: 'status',
                sessionId: connection.sessionId,
                available: true,
                streaming: true,
            });
        } else {
            connection.send({
                type: 'status',
                sessionId: connection.sessionId,
                available: false,
                streaming: false,
            });
        }
    }

    public detachViewer(viewerId: string): void {
        this.viewers.delete(viewerId);
        if (this.holderViewerId === viewerId) {
            this.holderViewerId = null;
        }
        for (const [sessionId, stream] of this.streams) {
            if (!this.sessionHasViewers(sessionId)) {
                this.stopStream(sessionId, stream);
            }
        }
    }

    // ------------------------------------------------------------------
    // screen.lease.acquire / screen.lease.release
    // ------------------------------------------------------------------

    public acquireHumanControl(
        viewerId: string,
        reason?: string,
    ): { acquired: boolean; holder: 'human' | 'agent' | null; epoch: number } {
        const parsedViewerId = z.string().min(1).parse(viewerId);
        const snapshot = this.lease.humanTakeover(reason ?? `viewer ${parsedViewerId} took the wheel`);
        this.holderViewerId = parsedViewerId;
        return { acquired: true, holder: snapshot.holder, epoch: snapshot.epoch };
    }

    public releaseHumanControl(
        viewerId: string,
        force?: boolean,
    ): { released: boolean; holder: 'human' | 'agent' | null; epoch: number } {
        const parsedViewerId = z.string().min(1).parse(viewerId);
        const leaseState = this.lease.status();
        if (leaseState.holder !== 'human') {
            return { released: false, holder: leaseState.holder, epoch: leaseState.epoch };
        }
        if (!force && this.holderViewerId !== null && this.holderViewerId !== parsedViewerId) {
            logger.warn(
                `[BrowserScreenService] release by viewer '${parsedViewerId}' refused: the wheel is held by viewer '${this.holderViewerId}'`,
            );
            return { released: false, holder: leaseState.holder, epoch: leaseState.epoch };
        }
        const released = this.lease.release('human');
        if (released) {
            this.holderViewerId = null;
        }
        const after = this.lease.status();
        return { released, holder: after.holder, epoch: after.epoch };
    }

    // ------------------------------------------------------------------
    // screen.thumbnail — one still; suppressed for non-holders under control
    // ------------------------------------------------------------------

    public async thumbnail(
        viewerId: string,
        sessionId: string = DEFAULT_SCREEN_SESSION_KEY,
    ): Promise<{ jpegBase64: string | null; suppressed: boolean }> {
        const leaseState = this.lease.status();
        if (leaseState.holder === 'human' && this.holderViewerId !== viewerId) {
            return { jpegBase64: null, suppressed: true };
        }
        const session = this.getActiveSession(sessionId);
        if (!session) {
            return { jpegBase64: null, suppressed: false };
        }
        const image = await session.page.screenshot({
            type: 'jpeg',
            quality: THUMBNAIL_JPEG_QUALITY,
        });
        return { jpegBase64: image.toString('base64'), suppressed: false };
    }

    // ------------------------------------------------------------------
    // Human input — fail-closed translation to CDP Input.dispatch*
    // ------------------------------------------------------------------

    public async dispatchInput(viewerId: string, message: ScreenInputMessage): Promise<boolean> {
        const parsed = screenInputMessageSchema.parse(message);
        const leaseState = this.lease.status();
        if (leaseState.holder !== 'human' || this.holderViewerId !== viewerId) {
            logger.warn(
                `[BrowserScreenService] input from viewer '${viewerId}' ignored: the wheel is not held by this viewer ` +
                    `(holder=${leaseState.holder ?? 'none'}, boundViewer=${this.holderViewerId ?? 'none'})`,
            );
            return false;
        }
        const stream = this.streams.get(parsed.sessionId);
        if (!stream) {
            logger.warn(`[BrowserScreenService] input for session '${parsed.sessionId}' ignored: no live stream`);
            return false;
        }
        try {
            if (parsed.type === 'input.mouse') {
                await this.dispatchMouse(stream, parsed);
            } else {
                await stream.cdp.send('Input.dispatchKeyEvent', {
                    type: parsed.action === 'down' ? 'keyDown' : 'keyUp',
                    key: parsed.key,
                    code: parsed.code,
                    modifiers: parsed.modifiers ?? 0,
                });
            }
            return true;
        } catch (error: unknown) {
            logger.warn(
                `[BrowserScreenService] input dispatch failed for session '${parsed.sessionId}': ` +
                    `${error instanceof Error ? error.message : String(error)}`,
            );
            return false;
        }
    }

    private async dispatchMouse(
        stream: ActiveStream,
        parsed: Extract<ScreenInputMessage, { type: 'input.mouse' }>,
    ): Promise<void> {
        const button = parsed.button ?? 'left';
        const base = { x: parsed.x, y: parsed.y, button };
        switch (parsed.action) {
            case 'move':
                await stream.cdp.send('Input.dispatchMouseEvent', { ...base, type: 'mouseMoved' });
                break;
            case 'down':
                await stream.cdp.send('Input.dispatchMouseEvent', { ...base, type: 'mousePressed', clickCount: 1 });
                break;
            case 'up':
                await stream.cdp.send('Input.dispatchMouseEvent', { ...base, type: 'mouseReleased', clickCount: 1 });
                break;
            case 'click':
                await stream.cdp.send('Input.dispatchMouseEvent', { ...base, type: 'mousePressed', clickCount: 1 });
                await stream.cdp.send('Input.dispatchMouseEvent', { ...base, type: 'mouseReleased', clickCount: 1 });
                break;
            case 'dblclick':
                await stream.cdp.send('Input.dispatchMouseEvent', { ...base, type: 'mousePressed', clickCount: 2 });
                await stream.cdp.send('Input.dispatchMouseEvent', { ...base, type: 'mouseReleased', clickCount: 2 });
                break;
            case 'wheel':
                await stream.cdp.send('Input.dispatchMouseEvent', {
                    x: parsed.x,
                    y: parsed.y,
                    type: 'mouseWheel',
                    deltaX: parsed.deltaX ?? 0,
                    deltaY: parsed.deltaY ?? 0,
                    button: 'none',
                });
                break;
        }
    }

    // ------------------------------------------------------------------
    // Screencast lifecycle
    // ------------------------------------------------------------------

    private sessionHasViewers(sessionId: string): boolean {
        for (const viewer of this.viewers.values()) {
            if (viewer.sessionId === sessionId) {
                return true;
            }
        }
        return false;
    }

    private async ensureStream(sessionId: string): Promise<ActiveStream | null> {
        const existing = this.streams.get(sessionId);
        if (existing) {
            return existing;
        }
        const session = this.getActiveSession(sessionId);
        if (!session) {
            return null;
        }
        await this.startStream(sessionId, session);
        return this.streams.get(sessionId) ?? null;
    }

    private async startStream(sessionId: string, session: BrowserSessionState): Promise<void> {
        try {
            const cdp = await session.context.newCDPSession(session.page);
            const stream: ActiveStream = { sessionId, cdp, screencastSessionId: null, lastFrameAt: 0 };
            this.streams.set(sessionId, stream);
            cdp.on('Page.screencastFrame', (frame: { data: string; sessionId: number; metadata?: { deviceWidth?: number; deviceHeight?: number } }) => {
                void this.handleScreencastFrame(stream, frame);
            });
            await cdp.send('Page.startScreencast', {
                format: 'jpeg',
                quality: THUMBNAIL_JPEG_QUALITY,
                maxWidth: THUMBNAIL_MAX_WIDTH,
                everyNthFrame: 1,
            });
            this.broadcast(sessionId, {
                type: 'status',
                sessionId,
                available: true,
                streaming: true,
            });
        } catch (error: unknown) {
            logger.warn(
                `[BrowserScreenService] failed to start screencast for session '${sessionId}': ` +
                    `${error instanceof Error ? error.message : String(error)}`,
            );
        }
    }

    private async handleScreencastFrame(
        stream: ActiveStream,
        frame: { data: string; sessionId: number; metadata?: { deviceWidth?: number; deviceHeight?: number } },
    ): Promise<void> {
        try {
            await stream.cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId });
        } catch {
            // The stream is tearing down; the ack failure is expected.
            return;
        }
        const nowMs = this.now();
        if (nowMs - stream.lastFrameAt < this.minFrameIntervalMs) {
            return; // Backpressure: drop the frame rather than queue it.
        }
        stream.lastFrameAt = nowMs;
        stream.screencastSessionId = frame.sessionId;
        this.broadcast(stream.sessionId, {
            type: 'frame',
            sessionId: stream.sessionId,
            jpegBase64: frame.data,
            width: frame.metadata?.deviceWidth ?? THUMBNAIL_MAX_WIDTH,
            height: frame.metadata?.deviceHeight ?? 0,
            ts: new Date(nowMs).toISOString(),
        });
    }

    private stopStream(sessionId: string, stream: ActiveStream): void {
        this.streams.delete(sessionId);
        try {
            void stream.cdp.send('Page.stopScreencast');
        } catch {
            // The page may already be gone.
        }
        try {
            void stream.cdp.detach();
        } catch {
            // Best-effort teardown.
        }
        this.broadcast(sessionId, { type: 'status', sessionId, available: false, streaming: false });
    }

    /** Session died (lifecycle seam): stop its stream and tell the viewers. */
    public handleSessionClosed(sessionId: string): void {
        const stream = this.streams.get(sessionId);
        if (stream) {
            this.stopStream(sessionId, stream);
        }
    }

    private broadcast(sessionId: string, message: ScreenFrameMessage): void {
        for (const viewer of this.viewers.values()) {
            if (viewer.sessionId !== sessionId) {
                continue;
            }
            try {
                viewer.send(message);
            } catch (error: unknown) {
                logger.warn(
                    `[BrowserScreenService] viewer '${viewer.viewerId}' frame delivery failed: ` +
                        `${error instanceof Error ? error.message : String(error)}`,
                );
            }
        }
    }

    /**
     * Lease transition push (wired to the lease's onTransition callback at
     * composition): every holder change reaches every viewer immediately,
     * whatever path drove it — desktop takeover, /companion browser, crash
     * recovery.
     */
    public handleLeaseTransition(snapshot: {
        holder: 'human' | 'agent' | null;
        epoch: number;
        reason: string | null;
    }): void {
        const sessionIds = new Set<string>();
        for (const sessionId of this.streams.keys()) {
            sessionIds.add(sessionId);
        }
        for (const viewer of this.viewers.values()) {
            sessionIds.add(viewer.sessionId);
        }
        for (const sessionId of sessionIds) {
            this.broadcast(sessionId, {
                type: 'lease',
                sessionId,
                holder: snapshot.holder ?? 'none',
                epoch: snapshot.epoch,
                reason: snapshot.reason,
            });
        }
        if (snapshot.holder !== 'human') {
            this.holderViewerId = null;
        }
    }
}
