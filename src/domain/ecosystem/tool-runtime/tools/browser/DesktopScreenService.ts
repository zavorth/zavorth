import { z } from 'zod';
import { logger } from '../../../../../logger.js';
import { BrowserControlLease } from './BrowserControlLease.js';
import { PlaywrightActionTool } from './PlaywrightActionTool.js';
import {
    DEFAULT_SCREEN_SESSION_KEY,
    screenTicketSchema,
    screenInputMessageSchema,
} from './ScreenService.js';
import type {
    IScreenService,
    ScreenViewerConnection,
    ScreenInputMessage,
    ScreenTicket,
    ScreenFrameMessage,
} from './ScreenService.js';
import type { IContainerRuntimeManager } from '../../../../../domain/container-runtime/domain/ports/IContainerRuntimeManager.js';
import type { ContainerSpec } from '../../../../../domain/container-runtime/domain/models/ContainerSpec.js';
import type { ContainerHandle } from '../../../../../domain/container-runtime/domain/models/ContainerHandle.js';
import type RfbClient from 'rfb2';
import type { RfbRectangle } from 'rfb2';
import { DesktopEngine } from '../../../../../domain/container-runtime/infrastructure/engines/desktop/DesktopEngine.js';

export { DEFAULT_SCREEN_SESSION_KEY } from './ScreenService.js';
const TICKET_TTL_MS = 30_000;
const MIN_FRAME_INTERVAL_MS = 250;
const THUMBNAIL_MAX_WIDTH = 1024;
const THUMBNAIL_JPEG_QUALITY = 70;

export type DesktopScreenServiceOptions = {
    /** Injectable for tests; defaults to the process-wide shared lease. */
    lease?: BrowserControlLease;
    /** Injectable CRM; resolves DesktopEngine for desktop sessions. */
    crm?: IContainerRuntimeManager;
    /** Injectable desktop engine (alternative to CRM). */
    desktopEngine?: DesktopEngine;
    /** The agentId for the desktop session (defaults to 'thea'). */
    agentId?: string;
    /** Injectable clock (ms) for ticket expiry; defaults to Date.now. */
    now?: () => number;
    /** Injectable ticket TTL; defaults to 30s. */
    ticketTtlMs?: number;
    /** Injectable min interval between emitted frames; defaults to 250ms. */
    minFrameIntervalMs?: number;
};

/** RFB connection state. */
type RfbConnection = {
    rfb: RfbClient;
    sessionId: string;
    vncUrl: string;
    lastFrameAt: number;
    lastFrameBase64: string | null;
    width: number;
    height: number;
};

export class DesktopScreenService implements IScreenService {
    private readonly lease: BrowserControlLease;
    private readonly crm: IContainerRuntimeManager | null;
    private readonly desktopEngine: DesktopEngine | null;
    private readonly agentId: string;
    private readonly now: () => number;
    private readonly ticketTtlMs: number;
    private readonly minFrameIntervalMs: number;

    private readonly tickets = new Map<string, ScreenTicket>();
    private readonly viewers = new Map<string, ScreenViewerConnection>();
    private rfbConnection: RfbConnection | null = null;
    /** The viewer that drove screen.lease.acquire — the only input source. */
    private holderViewerId: string | null = null;
    /** Active desktop container handle (from CRM DesktopEngine). */
    private desktopHandle: ContainerHandle | null = null;

    public constructor(options: DesktopScreenServiceOptions = {}) {
        this.lease = options.lease ?? PlaywrightActionTool.sharedBrowserControlLease();
        this.crm = options.crm ?? null;
        this.desktopEngine = options.desktopEngine ?? null;
        this.agentId = options.agentId ?? 'thea';
        this.now = options.now ?? (() => Date.now());
        this.ticketTtlMs = options.ticketTtlMs ?? TICKET_TTL_MS;
        this.minFrameIntervalMs = options.minFrameIntervalMs ?? MIN_FRAME_INTERVAL_MS;
    }

    /**
     * Returns the injected desktop engine (directly or through the CRM).
     *
     * Screen sessions are opt-in infrastructure: a service constructed without
     * an engine or CRM must stay a pure protocol/lease surface instead of
     * silently starting a desktop container as a side effect. Production
     * compositions inject the CRM; tests inject a stub or nothing.
     */
    private async ensureDesktopEngine(): Promise<DesktopEngine | null> {
        if (this.desktopEngine) {
            return this.desktopEngine;
        }
        if (this.crm) {
            const engines = await this.crm.listEngines();
            const desktopEngineInfo = engines.find((e) => e.name === 'desktop' && e.available);
            if (desktopEngineInfo) {
                // The CRM owns engine instances internally; this fallback is
                // only reached when a CRM is explicitly provided.
                return new DesktopEngine();
            }
        }
        return null;
    }

    /** Exposes the underlying lease for wiring transition callbacks. */
    public getLease(): BrowserControlLease {
        return this.lease;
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
        const hasSession = this.rfbConnection !== null;
        return {
            available: hasSession,
            holder: leaseState.holder,
            epoch: leaseState.epoch,
            reason: null,
            streaming: hasSession,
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

        // Ensure desktop session + RFB connection is established
        const rfbConn = await this.ensureRfbConnection(connection.sessionId);
        if (rfbConn) {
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
        // Stop RFB connection if no more viewers for this session
        for (const viewer of this.viewers.values()) {
            if (viewer.sessionId === this.rfbConnection?.sessionId) {
                return; // Still have viewers for this session
            }
        }
        // No more viewers for the RFB session, stop it
        this.stopRfbConnection();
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
                `[DesktopScreenService] release by viewer '${parsedViewerId}' refused: the wheel is held by viewer '${this.holderViewerId}'`,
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
        const rfbConn = await this.ensureRfbConnection(sessionId);
        if (!rfbConn) {
            return { jpegBase64: null, suppressed: false };
        }
        if (rfbConn.lastFrameBase64) {
            return { jpegBase64: rfbConn.lastFrameBase64, suppressed: false };
        }
        try {
            rfbConn.rfb?.requestRedraw?.({
                x: 0,
                y: 0,
                width: rfbConn.width || THUMBNAIL_MAX_WIDTH,
                height: rfbConn.height || 720,
            });
        } catch {
            return { jpegBase64: null, suppressed: false };
        }
        const deadline = this.now() + 400;
        while (!rfbConn.lastFrameBase64 && this.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 40));
        }
        return { jpegBase64: rfbConn.lastFrameBase64, suppressed: false };
    }

    // ------------------------------------------------------------------
    // Human input — fail-closed translation to RFB protocol
    // ------------------------------------------------------------------

    public async dispatchInput(viewerId: string, message: ScreenInputMessage): Promise<boolean> {
        const parsed = screenInputMessageSchema.parse(message);
        const leaseState = this.lease.status();
        if (leaseState.holder !== 'human' || this.holderViewerId !== viewerId) {
            logger.warn(
                `[DesktopScreenService] input from viewer '${viewerId}' ignored: the wheel is not held by this viewer ` +
                    `(holder=${leaseState.holder ?? 'none'}, boundViewer=${this.holderViewerId ?? 'none'})`,
            );
            return false;
        }
        const rfbConn = this.rfbConnection;
        if (!rfbConn || rfbConn.sessionId !== parsed.sessionId) {
            logger.warn(`[DesktopScreenService] input for session '${parsed.sessionId}' ignored: no live RFB connection`);
            return false;
        }
        try {
            if (parsed.type === 'input.mouse') {
                await this.dispatchMouse(rfbConn, parsed);
            } else {
                await this.dispatchKey(rfbConn, parsed);
            }
            return true;
        } catch (error: unknown) {
            logger.warn(
                `[DesktopScreenService] input dispatch failed for session '${parsed.sessionId}': ` +
                    `${error instanceof Error ? error.message : String(error)}`,
            );
            return false;
        }
    }

    private async dispatchMouse(
        rfbConn: RfbConnection,
        parsed: Extract<ScreenInputMessage, { type: 'input.mouse' }>,
    ): Promise<void> {
        const button = parsed.button ?? 'left';
        let rfbButton = 1; // left
        if (button === 'middle') rfbButton = 2;
        else if (button === 'right') rfbButton = 4;

        const rfb = rfbConn.rfb;
        if (!rfb || typeof rfb.sendPointerEvent !== 'function') {
            throw new Error('RFB connection does not support pointer events');
        }

        switch (parsed.action) {
            case 'move':
                rfb.sendPointerEvent(parsed.x, parsed.y, 0);
                break;
            case 'down':
                rfb.sendPointerEvent(parsed.x, parsed.y, rfbButton);
                break;
            case 'up':
                rfb.sendPointerEvent(parsed.x, parsed.y, 0);
                break;
            case 'click':
                rfb.sendPointerEvent(parsed.x, parsed.y, rfbButton);
                rfb.sendPointerEvent(parsed.x, parsed.y, 0);
                break;
            case 'dblclick':
                rfb.sendPointerEvent(parsed.x, parsed.y, rfbButton);
                rfb.sendPointerEvent(parsed.x, parsed.y, 0);
                rfb.sendPointerEvent(parsed.x, parsed.y, rfbButton);
                rfb.sendPointerEvent(parsed.x, parsed.y, 0);
                break;
            case 'wheel': {
                const deltaY = parsed.deltaY ?? 0;
                if (deltaY !== 0) {
                    const wheelButton = deltaY < 0 ? 8 : 16;
                    rfb.sendPointerEvent(parsed.x, parsed.y, wheelButton);
                    rfb.sendPointerEvent(parsed.x, parsed.y, 0);
                }
                break;
            }
        }
    }

    private async dispatchKey(
        rfbConn: RfbConnection,
        parsed: Extract<ScreenInputMessage, { type: 'input.key' }>,
    ): Promise<void> {
        const rfb = rfbConn.rfb;
        if (!rfb || typeof rfb.sendKeyEvent !== 'function') {
            throw new Error('RFB connection does not support key events');
        }
        const keySym = this.keyToKeysym(parsed.key);
        rfb.sendKeyEvent(keySym, parsed.action === 'down');
    }

    private keyToKeysym(key: string): number {
        const keyMap: Record<string, number> = {
            'Enter': 0xff0d,
            'Escape': 0xff1b,
            'Tab': 0xff09,
            'Backspace': 0xff08,
            'Delete': 0xffff,
            'ArrowUp': 0xff52,
            'ArrowDown': 0xff54,
            'ArrowLeft': 0xff51,
            'ArrowRight': 0xff53,
            'Shift': 0xffe1,
            'Control': 0xffe3,
            'Alt': 0xffe9,
            'Meta': 0xffeb,
            'Home': 0xff50,
            'End': 0xff57,
            'PageUp': 0xff55,
            'PageDown': 0xff56,
            'Insert': 0xff63,
            'CapsLock': 0xffe5,
            'F1': 0xffbe,
            'F2': 0xffbf,
            'F3': 0xffc0,
            'F4': 0xffc1,
            'F5': 0xffc2,
            'F6': 0xffc3,
            'F7': 0xffc4,
            'F8': 0xffc5,
            'F9': 0xffc6,
            'F10': 0xffc7,
            'F11': 0xffc8,
            'F12': 0xffc9,
            ' ': 0x020,
        };
        if (keyMap[key]) return keyMap[key];
        if (key.length === 1) return key.charCodeAt(0);
        return 0;
    }

    // ------------------------------------------------------------------
    // RFB Connection lifecycle
    // ------------------------------------------------------------------

    private async ensureRfbConnection(sessionId: string): Promise<RfbConnection | null> {
        const existing = this.rfbConnection;
        if (existing && existing.sessionId === sessionId) {
            return existing;
        }

        // Stop existing connection if different session
        if (existing) {
            this.stopRfbConnection();
        }

        // Get or create desktop session via CRM DesktopEngine
        let vncUrl: string;
        try {
            const engine = await this.ensureDesktopEngine();
            if (!engine) {
                logger.warn(`[DesktopScreenService] no desktop engine available for agent '${this.agentId}'`);
                return null;
            }

            const spec: ContainerSpec = {
                image: 'selenium/standalone-chrome',
                command: [],
                args: [],
                env: {},
                labels: {
                    'zavorth.agent.id': this.agentId,
                    'zavorth.desktop': 'true',
                },
                ttlMs: 30 * 60 * 1000,
                network: {
                    type: 'vnc',
                    ports: [{ containerPort: 5900, host: '127.0.0.1' }],
                },
                security: {
                    capDropAll: true,
                    noNewPrivileges: true,
                },
                resources: {
                    cpus: 2,
                    memory: '2g',
                    pids: 512,
                },
            };

            const handle = await engine.create(spec);
            const vncEntry = handle.urls.find((u) => u.startsWith('vnc://'));
            if (!vncEntry) {
                logger.warn(`[DesktopScreenService] no VNC URL in container handle`);
                return null;
            }
            vncUrl = vncEntry;
            this.desktopHandle = handle;
        } catch (error: unknown) {
            logger.warn(
                `[DesktopScreenService] failed to open desktop session for agent '${this.agentId}': ` +
                    `${error instanceof Error ? error.message : String(error)}`,
            );
            return null;
        }

        // Parse vncUrl (supports vnc://host:port or vnc://:password@host:port)
        const match = vncUrl.match(/^vnc:\/\/(?:(?::([^@]+))@)?([^:]+):(\d+)$/);
        if (!match) {
            logger.warn(`[DesktopScreenService] invalid vncUrl format: ${vncUrl}`);
            return null;
        }
        const urlPassword = match[1] ? decodeURIComponent(match[1]) : '';
        const host = match[2];
        const port = parseInt(match[3], 10);
        const handleMeta = (this.desktopHandle as { metadata?: Record<string, unknown>; vncPassword?: string; vncTls?: boolean } | null);
        const password =
            (typeof handleMeta?.vncPassword === 'string' && handleMeta.vncPassword)
            || (typeof handleMeta?.metadata?.vncPassword === 'string' && handleMeta.metadata.vncPassword)
            || urlPassword;
        const encrypt =
            handleMeta?.vncTls === true || handleMeta?.metadata?.vncTls === true;

        // Connect via RFB
        try {
            const RFB = (await import('rfb2')).default;
            const rfb = new RFB({
                host,
                port,
                password,
                encrypt,
            });

            const rfbConn: RfbConnection = {
                rfb,
                sessionId,
                vncUrl,
                lastFrameAt: 0,
                lastFrameBase64: null,
                width: THUMBNAIL_MAX_WIDTH,
                height: 0,
            };

            // Wait for connection
            await new Promise<void>((resolve, reject) => {
                rfb.on('connect', () => {
                    logger.info(`[DesktopScreenService] RFB connected to ${vncUrl}`);
                    resolve();
                });
                rfb.on('error', (err: Error) => {
                    logger.warn(`[DesktopScreenService] RFB error: ${err.message}`);
                    reject(err);
                });
                // Timeout after 10s
                setTimeout(() => reject(new Error('RFB connection timeout')), 10000);
            });

            // Handle framebuffer updates
            rfb.on('framebuffer', (width: number, height: number) => {
                rfbConn.width = width;
                rfbConn.height = height;
                // Request first frame
                rfb.requestRedraw({ x: 0, y: 0, width, height });
            });

            rfb.on('rect', (rect: RfbRectangle) => {
                this.handleRfbRect(rfbConn, rect);
            });

            this.rfbConnection = rfbConn;
            return rfbConn;
        } catch (error: unknown) {
            logger.warn(
                `[DesktopScreenService] failed to connect RFB to ${vncUrl}: ` +
                    `${error instanceof Error ? error.message : String(error)}`,
            );
            return null;
        }
    }

    private handleRfbRect(rfbConn: RfbConnection, rect: RfbRectangle): void {
        const nowMs = this.now();
        if (nowMs - rfbConn.lastFrameAt < this.minFrameIntervalMs) {
            // Request next frame but don't broadcast
            rfbConn.rfb.requestRedraw({ x: 0, y: 0, width: rfbConn.width, height: rfbConn.height });
            return;
        }
        rfbConn.lastFrameAt = nowMs;

        // Convert rect to JPEG base64
        // rect contains: x, y, width, height, encoding, data (Buffer)
        if (rect.encoding === 0) { // Raw encoding
            // Convert raw RGB data to JPEG
            // For simplicity, we'll use a basic conversion
            // In production, use a proper image encoding library
            void this.rawToJpegBase64(rect.data, rect.width, rect.height).then((jpegBase64) => {
                if (!jpegBase64) {
                    return;
                }
                rfbConn.lastFrameBase64 = jpegBase64;
                this.broadcast(rfbConn.sessionId, {
                    type: 'frame',
                    sessionId: rfbConn.sessionId,
                    jpegBase64,
                    width: rect.width,
                    height: rect.height,
                    ts: nowMs,
                });
            });
        }

        // Request next frame
        rfbConn.rfb.requestRedraw({ x: 0, y: 0, width: rfbConn.width, height: rfbConn.height });
    }

    /** Delivers a frame to every viewer of the session. */
    private broadcast(sessionId: string, message: ScreenFrameMessage): void {
        for (const viewer of this.viewers.values()) {
            if (viewer.sessionId !== sessionId) {
                continue;
            }
            try {
                viewer.send(message);
            } catch (error: unknown) {
                logger.warn(
                    `[DesktopScreenService] viewer '${viewer.viewerId}' frame delivery failed: ` +
                        `${error instanceof Error ? error.message : String(error)}`,
                );
            }
        }
    }

    private async rawToJpegBase64(data: Buffer, width: number, height: number): Promise<string | null> {
        try {
            const pixelCount = width * height;
            const expectedLength = pixelCount * 4; // RGBX
            if (data.length < expectedLength) {
                logger.warn(`[DesktopScreenService] frame data too short: ${data.length} < ${expectedLength}`);
                return null;
            }

            // Convert RGBX to RGB for jpeg-js
            const rgbData = Buffer.alloc(pixelCount * 3);
            for (let i = 0, j = 0; i < expectedLength; i += 4, j += 3) {
                rgbData[j] = data[i];     // R
                rgbData[j + 1] = data[i + 1]; // G
                rgbData[j + 2] = data[i + 2]; // B
            }

            const rawImageData = {
                data: rgbData,
                width,
                height,
            };
            // The encoder is an optional capability: a host without it simply
            // has no desktop screen instead of failing the whole service.
            const { encode } = await import('jpeg-js');
            const jpegData = encode(rawImageData, 70); // quality 70
            return Buffer.from(jpegData.data).toString('base64');
        } catch (error: unknown) {
            logger.warn(
                `[DesktopScreenService] JPEG encoding failed: ` +
                    `${error instanceof Error ? error.message : String(error)}`,
            );
            return null;
        }
    }

    private stopRfbConnection(): void {
        if (this.rfbConnection) {
            try {
                this.rfbConnection.rfb?.close?.();
            } catch (error) { logger.debug('Ignore', error); }
            this.rfbConnection = null;
        }
    }

    /**
     * Stops the desktop session container via CRM. Called when no more viewers.
     */
    public async stopDesktopSession(): Promise<void> {
        this.stopRfbConnection();
        if (this.desktopHandle && this.crm) {
            try {
                const engine = await this.ensureDesktopEngine();
                if (engine) {
                    await engine.remove(this.desktopHandle);
                }
            } catch (error) { logger.debug('Best-effort cleanup', error); }
            this.desktopHandle = null;
        }
    }

    // ------------------------------------------------------------------
    // Lease transition push (wired to the lease's onTransition callback)
    // ------------------------------------------------------------------

    public handleLeaseTransition(snapshot: {
        holder: 'human' | 'agent' | null;
        epoch: number;
        reason: string | null;
    }): void {
        for (const viewer of this.viewers.values()) {
            try {
                viewer.send({
                    type: 'lease',
                    sessionId: viewer.sessionId,
                    holder: snapshot.holder ?? 'none',
                    epoch: snapshot.epoch,
                    reason: snapshot.reason,
                });
            } catch (error: unknown) {
                logger.warn(
                    `[DesktopScreenService] lease transition broadcast failed for viewer '${viewer.viewerId}': ` +
                        `${error instanceof Error ? error.message : String(error)}`,
                );
            }
        }
    }

    /**
     * Shuts down the desktop screen service: stops RFB and desktop container.
     */
    public async shutdown(): Promise<void> {
        await this.stopDesktopSession();
    }
}