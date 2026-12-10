import { z } from 'zod';
import type { DesktopSessionHandle } from '../../../../governance/infrastructure/sandbox/ISandboxRuntime.js';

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
        ts: z.union([z.number(), z.string()]),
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

/** Viewer→server input messages. */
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

/** Status returned by screen.status */
export type ScreenStatus = {
    available: boolean;
    holder: 'human' | 'agent' | null;
    epoch: number;
    reason: string | null;
    streaming: boolean;
};

/** Result of screen.lease.acquire/release */
export type ScreenLeaseResult = {
    acquired?: boolean;
    released?: boolean;
    holder: 'human' | 'agent' | null;
    epoch: number;
};

/** Result of screen.thumbnail */
export type ScreenThumbnailResult = {
    jpegBase64: string | null;
    suppressed: boolean;
};

/** Common interface for all screen services (browser, desktop, etc.) */
export interface IScreenService {
    /** Returns the current screen status for a session. */
    status(sessionId: string): ScreenStatus;

    /** Mints a single-use ticket for a viewer to attach to the frame socket. */
    mintTicket(viewerId: string, sessionId: string): ScreenTicket;

    /** Redeems a ticket (single-use, validates expiry). */
    redeemTicket(ticket: string): ScreenTicket | null;

    /** Registers a viewer connection for frame delivery. */
    attachViewer(connection: ScreenViewerConnection): Promise<void>;

    /** Unregisters a viewer connection. */
    detachViewer(viewerId: string): void;

    /** Human takes control of the screen. */
    acquireHumanControl(viewerId: string, reason?: string): ScreenLeaseResult;

    /** Human releases control of the screen. */
    releaseHumanControl(viewerId: string, force?: boolean): ScreenLeaseResult;

    /** Returns a thumbnail (still frame) for the session. */
    thumbnail(viewerId: string, sessionId: string): Promise<ScreenThumbnailResult>;

    /** Dispatches human input to the underlying session. */
    dispatchInput(viewerId: string, message: ScreenInputMessage): Promise<boolean>;

    /** Called when the lease transitions (from lease's onTransition callback). */
    handleLeaseTransition(snapshot: { holder: 'human' | 'agent' | null; epoch: number; reason: string | null }): void;
}

/** Registry for multiple screen services, keyed by sessionId. */
export interface IScreenServiceRegistry {
    /** Registers a screen service for a sessionId. */
    register(sessionId: string, service: IScreenService): void;

    /** Gets the screen service for a sessionId. */
    get(sessionId: string): IScreenService | null;

    /** Removes a screen service for a sessionId. */
    unregister(sessionId: string): void;

    /** Lists all unique registered screen services. */
    listRegistered?(): IScreenService[];
}

/** Default screen session key. */
export const DEFAULT_SCREEN_SESSION_KEY = 'default_tenant';

/** Creates a default screen service registry with the browser screen service. */
export function createDefaultScreenServiceRegistry(
    browserScreenService: IScreenService,
    desktopScreenService?: IScreenService,
): IScreenServiceRegistry {
    const services = new Map<string, IScreenService>();
    services.set(DEFAULT_SCREEN_SESSION_KEY, browserScreenService);
    if (desktopScreenService) {
        services.set('thea', desktopScreenService);
    }
    return {
        register: (sessionId: string, service: IScreenService) => services.set(sessionId, service),
        get: (sessionId: string) => services.get(sessionId) ?? services.get(DEFAULT_SCREEN_SESSION_KEY) ?? null,
        unregister: (sessionId: string) => services.delete(sessionId),
        listRegistered: () => Array.from(new Set(services.values())),
    };
}