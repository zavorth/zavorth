import { logger } from '../../../../../logger.js';
import type * as http from 'http';
import type { Duplex } from 'stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { BrowserScreenService, type ScreenFrameMessage, type ScreenInputMessage, type ScreenViewerConnection, screenTicketSchema, screenInputMessageSchema } from './BrowserScreenService.js';

const DISPLAY_WS_PATH = '/api/display/ws';
const TICKET_TTL_MS = 30_000;

/**
 * Sibling WebSocket for Bot Screen frame streaming + human input.
 * Separate from the JSON-RPC gateway socket — carries only binary frames
 * and structured input messages.
 *
 * Wire protocol (server → client):
 *   {type:'frame', sessionId, jpegBase64, width, height, ts}
 *   {type:'lease', sessionId, holder, epoch, reason}
 *   {type:'status', sessionId, available, streaming}
 *   {type:'close', sessionId, code}
 *
 * Wire protocol (client → server):
 *   {type:'input.mouse', sessionId, action, x, y, button?, deltaX?, deltaY?}
 *   {type:'input.key', sessionId, action, key, code, modifiers?}
 *
 * Authentication: single-use ticket in query param `?screen_ticket=...`
 * Ticket format: `screen:<viewerId>:<timestamp>:<random>` (minted by screen.observe)
 * Ticket is validated once on upgrade, then deleted (single-use).
 * Expired/unknown/invalid tickets → close with code 4010 'bad-ticket'.
 */

type ScreenSocketState = {
    viewerId: string;
    sessionId: string;
    ws: WebSocket;
    closed: boolean;
};

export class BrowserScreenWebSocketService {
    private readonly screenService: BrowserScreenService;
    private wss: WebSocketServer | null = null;
    private readonly sockets = new Map<string, ScreenSocketState>(); // viewerId -> state
    private readonly tickets = new Map<string, { viewerId: string; sessionId: string; expiresAt: number }>();

    constructor(screenService: BrowserScreenService) {
        this.screenService = screenService;

        // Wire lease transitions from the screen service to all display sockets
        this.screenService.handleLeaseTransition = (snapshot) => {
            this.broadcastLease(snapshot);
        };

        // Wire session lifecycle
        const originalHandleSessionClosed = this.screenService.handleSessionClosed.bind(this.screenService);
        this.screenService.handleSessionClosed = (sessionId) => {
            originalHandleSessionClosed(sessionId);
            this.broadcastSessionStatus(sessionId, false, false);
        };
    }

    /**
     * Called by the screen service when a viewer attaches via screen.observe
     * (which mints a ticket). We register the ticket here for WS validation.
     */
    public registerTicket(ticket: string, viewerId: string, sessionId: string): void {
        const now = Date.now();
        this.tickets.set(ticket, { viewerId, sessionId, expiresAt: now + TICKET_TTL_MS });
    }

    /**
     * Validates and consumes a ticket. Returns {viewerId, sessionId} or null if invalid.
     */
    public consumeTicket(ticket: string): { viewerId: string; sessionId: string } | null {
        const record = this.tickets.get(ticket);
        if (!record) {
            return null;
        }
        this.tickets.delete(ticket);
        if (record.expiresAt <= Date.now()) {
            return null;
        }
        return { viewerId: record.viewerId, sessionId: record.sessionId };
    }

    /**
     * Attempts to handle a WebSocket upgrade for the display path.
     * Returns true if the upgrade was handled (even if rejected).
     */
    public handleUpgrade(
        req: http.IncomingMessage,
        socket: Duplex,
        head: Buffer,
    ): boolean {
        const url = new URL(req.url || '/', `ws://${req.headers.host || 'localhost'}`);
        if (url.pathname !== DISPLAY_WS_PATH) {
            return false;
        }

        const ticket = url.searchParams.get('screen_ticket') || '';
        const claim = this.consumeTicket(ticket);
        if (!claim) {
            // Bad/expired/unknown ticket → 4010
            socket.write(
                'HTTP/1.1 401 Unauthorized\r\n' +
                'Content-Type: text/plain; charset=utf-8\r\n' +
                'Connection: close\r\n\r\n' +
                'bad-ticket',
            );
            socket.destroy();
            return true;
        }

        this.ensureNoServerInstance();
        this.wss!.handleUpgrade(req, socket, head, (ws) => {
            this.initializeConnection(ws, claim.viewerId, claim.sessionId);
        });
        return true;
    }

    public shutdown(): void {
        this.wss?.clients.forEach((client) => {
            try { client.close(4000, 'server-shutdown'); } catch {}
        });
        this.wss?.close();
        this.wss = null;
        this.sockets.clear();
        this.tickets.clear();
    }

    private ensureNoServerInstance(): void {
        if (this.wss) { return; }
        this.wss = new WebSocketServer({ noServer: true });
    }

    private initializeConnection(ws: WebSocket, viewerId: string, sessionId: string): void {
        const state: ScreenSocketState = { viewerId, sessionId, ws, closed: false };
        this.sockets.set(viewerId, state);

        // Register as a viewer with the screen service
        const send = (message: ScreenFrameMessage) => {
            if (ws.readyState === WebSocket.OPEN && !state.closed) {
                try { ws.send(JSON.stringify(message)); } catch {}
            }
        };
        this.screenService.attachViewer({ viewerId, sessionId, send });

        ws.on('message', (data: Buffer | string) => {
            if (state.closed) { return; }
            this.handleMessage(state, data);
        });
        ws.on('close', () => this.onClose(state));
        ws.on('error', () => this.onClose(state));
    }

    private handleMessage(state: ScreenSocketState, data: Buffer | string): void {
        let message: ScreenInputMessage;
        try {
            message = JSON.parse(typeof data === 'string' ? data : data.toString('utf8'));
        } catch {
            logger.warn(`[BrowserScreenWS] invalid JSON from viewer '${state.viewerId}'`);
            return;
        }
        // Validate input message structure (fail-closed)
        const parsed = screenInputMessageSchema.safeParse(message);
        if (!parsed.success) {
            logger.warn(`[BrowserScreenWS] invalid input message from viewer '${state.viewerId}': ${parsed.error.message}`);
            return;
        }
        // Dispatch input (fail-closed: only bound holder may drive)
        void this.screenService.dispatchInput(state.viewerId, parsed.data);
    }

    private onClose(state: ScreenSocketState): void {
        if (state.closed) { return; }
        state.closed = true;
        this.sockets.delete(state.viewerId);
        this.screenService.detachViewer(state.viewerId);
    }

    private broadcastLease(snapshot: { holder: 'human' | 'agent' | null; epoch: number; reason: string | null }): void {
        for (const [viewerId, state] of this.sockets) {
            if (state.closed || state.ws.readyState !== WebSocket.OPEN) { continue; }
            try {
                state.ws.send(JSON.stringify({
                    type: 'lease',
                    sessionId: state.sessionId,
                    holder: snapshot.holder ?? 'none',
                    epoch: snapshot.epoch,
                    reason: snapshot.reason,
                }));
            } catch (e) {
                logger.warn(`[BrowserScreenWS] lease broadcast failed for viewer '${viewerId}': ${e}`);
            }
        }
    }

    private broadcastSessionStatus(sessionId: string, available: boolean, streaming: boolean): void {
        for (const [viewerId, state] of this.sockets) {
            if (state.sessionId !== sessionId) { continue; }
            if (state.closed || state.ws.readyState !== WebSocket.OPEN) { continue; }
            try {
                state.ws.send(JSON.stringify({
                    type: 'status',
                    sessionId,
                    available,
                    streaming,
                }));
            } catch (e) {
                logger.warn(`[BrowserScreenWS] status broadcast failed for viewer '${viewerId}': ${e}`);
            }
        }
    }
}

// Re-export the input message schema for validation (already imported above)
export { screenInputMessageSchema } from './BrowserScreenService.js';