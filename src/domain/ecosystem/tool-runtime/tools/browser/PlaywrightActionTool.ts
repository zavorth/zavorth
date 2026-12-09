import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { logger } from '../../../../../logger.js';
import type { Browser, BrowserContext, Page } from 'playwright-core';
import { BrowserProfileResolverService } from './BrowserProfileResolverService.js';
import { DomainScopedBrowserProfileService } from './DomainScopedBrowserProfileService.js';
import type { ProfileAccessGate } from './ProfileAccessGateContract.js';
import {
    BrowserControlLease,
    BrowserLeaseCorruptError,
    LeaseHeldByHumanError,
    type BrowserLeaseStatus,
} from './BrowserControlLease.js';
import { IZavorthTool, ToolCategory, ToolDangerLevel, ToolExecutionResult } from '../../types/IZavorthTool.js';
import { EchoVisionAnalysisService } from '../../../infrastructure/VisionAnalysisService.js';
import {
    isBlockedFilePath,
    resolveBrowserTargetPolicy,
    type BrowserTargetPolicy,
} from '../../security/WhitelistConfig.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';
import { getSharedBrowserRuntime } from '../../../../browser/SharedBrowserRuntime.js';

type BrowserSelfHealingSnapshot = {
    attemptedAt: string;
    healed: boolean;
    strategy: 'heuristic' | 'vision' | 'none';
    originalSelector: string | null;
    resolvedSelector: string | null;
    textHint: string | null;
    reason: string | null;
    confidence: number;
    providerName: string | null;
};

export type BrowserSessionState = {
    browser: Browser | BrowserContext;
    context: BrowserContext;
    page: Page;
    createdAt: string;
    lastActionAt: string;
    actionCount: number;
    lastKnownUrl: string | null;
    lastTargetPolicy: BrowserTargetPolicy | null;
    lastSelfHealing: BrowserSelfHealingSnapshot | null;
    snapshotDir?: string | null;
    instanceProfile?: string | null;
    sharedSessionId?: string | null;
};

/** Session lifecycle event consumed by the Bot Screen runtime seam. */
export type BrowserSessionLifecycleKind = 'created' | 'closed';

export type BrowserSessionLifecycleEvent = {
    kind: BrowserSessionLifecycleKind;
    sessionId: string;
};

type BrowserInteractiveOutcome =
    | {
        ok: true;
        message: string;
        extraData: Record<string, unknown>;
        selfHealing: BrowserSelfHealingSnapshot | null;
      }
    | {
        ok: false;
        error: string;
        data: Record<string, unknown>;
      };

type BrowserRepairCandidate = {
    selector: string | null;
    textHint: string | null;
    reason: string;
    score: number;
};

interface BrowserToolArgs {
    action: string;
    url?: string;
    selector?: string;
    text?: string;
    useRealProfile?: boolean;
    allowedDomains?: string[];
    instanceProfile?: 'personal' | 'work' | string;
    tabIndex?: number;
    tabUrl?: string;
    acquire_control?: boolean;
    release_control?: boolean;
}

interface BrowserToolContext {
    sessionId?: string;
    approvalId?: string | null;
}

interface CSSEscapeUtil {
    escape(value: string): string;
}

export interface BrowserSnapshotDiffResult {
    readonly isDelta: boolean;
    readonly content: string;
    readonly unchangedLines: number;
    readonly changedLines: number;
}

/**
 * Computes a compact line-level delta between consecutive browser accessibility
 * snapshots for the same URL to cut redundant DOM tokens across browser turns.
 */
export function computeBrowserSnapshotDiff(
    previousSnapshot: string | undefined,
    nextSnapshot: string,
): BrowserSnapshotDiffResult {
    if (!previousSnapshot) {
        const total = nextSnapshot ? nextSnapshot.split('\n').length : 0;
        return { isDelta: false, content: nextSnapshot, unchangedLines: 0, changedLines: total };
    }
    const prevLines = previousSnapshot.split('\n');
    const nextLines = nextSnapshot.split('\n');
    const prevSet = new Set(prevLines);
    const nextSet = new Set(nextLines);

    const deltaLines: string[] = [];
    let unchangedLines = 0;

    for (const line of nextLines) {
        if (prevSet.has(line)) {
            unchangedLines += 1;
        } else {
            deltaLines.push(`+ ${line}`);
        }
    }
    for (const line of prevLines) {
        if (!nextSet.has(line)) {
            deltaLines.push(`- ${line}`);
        }
    }

    if (deltaLines.length === 0) {
        return {
            isDelta: true,
            content: '(no DOM changes since previous snapshot)',
            unchangedLines,
            changedLines: 0,
        };
    }

    return {
        isDelta: true,
        content: deltaLines.join('\n'),
        unchangedLines,
        changedLines: deltaLines.length,
    };
}

export class PlaywrightActionTool implements IZavorthTool {
    private readonly lastSnapshotByUrl = new Map<string, string>();

    public readonly name = 'playwright_browser';
    public readonly description = 'Runs autonomous interactions in a headless web browser: navigate, click, type, extract, screenshot, tabs, new_tab, switch_tab, close_tab, and close. Returns an action summary and a base64 screenshot of the current page state. Also manages the human-takeover control lease via the acquire_control and release_control parameters; while a human holds the lease, every browser action fails closed.';
    public readonly category: ToolCategory = 'WEB';
    public readonly dangerLevel: ToolDangerLevel = 'moderate';
    public readonly requiresPermission = false;

    public readonly schema = z.object({
        action: z.enum([
            'navigate',
            'click',
            'type',
            'extract',
            'snapshot',
            'screenshot',
            'close',
            'tabs',
            'new_tab',
            'switch_tab',
            'close_tab',
        ]),
        url: z.string().optional().describe('URL to navigate to. Used only with navigate and new_tab actions.'),
        selector: z.string().optional().describe('CSS selector to interact with. Used by click, type, and extract.'),
        text: z.string().optional().describe('Text to type. Used only with the type action.'),
        useRealProfile: z.boolean().optional().describe('When true, mounts an ephemeral domain-scoped snapshot of the user real browser profile.'),
        allowedDomains: z.array(z.string()).optional().describe('Whitelisted domains for cookie retention when useRealProfile is true.'),
        instanceProfile: z.enum(['personal', 'work', 'isolated']).or(z.string()).optional().describe('Instance profile name for segregated persistent session state.'),
        tabIndex: z.number().optional().describe('Zero-based tab index for switch_tab or close_tab actions.'),
        tabUrl: z.string().optional().describe('URL substring to match for switch_tab action.'),
        acquire_control: z.boolean().optional().describe('When true, the agent acquires the browser control lease and nothing else: no browser action is executed. Fails when the human operator holds the lease.'),
        release_control: z.boolean().optional().describe('When true, the agent releases the browser control lease, handing control back, and nothing else: no browser action is executed.'),
    });

    // Session map isolates instances for multi-tenant safety.
    private static sessions: Map<string, BrowserSessionState> = new Map();

    // Process-wide default control lease (data/runtime/companion/browser-lease.json).
    // Construction is side-effect free: the path is resolved lazily per operation,
    // so importing this module never touches the filesystem.
    private static readonly sharedControlLease = new BrowserControlLease();

    // Failure-isolated lifecycle sink (same event-sink pattern as the lease's
    // transition listeners): a broken screen listener must never wedge the
    // browser runtime.
    private static sessionLifecycleListeners: Array<(event: BrowserSessionLifecycleEvent) => void> = [];

    /**
     * Controlled seam for the Bot Screen runtime: the active session (and its
     * live page) for a session key, or null when no browser session exists.
     * Read-only — the screen service attaches its own CDP session to the page.
     */
    public static getActiveBrowserSession(sessionKey: string): BrowserSessionState | null {
        return PlaywrightActionTool.sessions.get(sessionKey) ?? null;
    }

    /** Controlled seam: the process-wide shared control lease instance. */
    public static sharedBrowserControlLease(): BrowserControlLease {
        return PlaywrightActionTool.sharedControlLease;
    }

    /**
     * Subscribe to browser session create/close (drives the `screen.status`
     * availability events). Returns the unsubscribe. Callbacks are
     * failure-isolated and warn-once.
     */
    public static addBrowserSessionLifecycleListener(
        listener: (event: BrowserSessionLifecycleEvent) => void,
    ): () => void {
        PlaywrightActionTool.sessionLifecycleListeners.push(listener);
        return () => {
            const index = PlaywrightActionTool.sessionLifecycleListeners.indexOf(listener);
            if (index >= 0) {
                PlaywrightActionTool.sessionLifecycleListeners.splice(index, 1);
            }
        };
    }

    private static emitBrowserSessionLifecycle(
        kind: BrowserSessionLifecycleKind,
        sessionId: string,
    ): void {
        for (const listener of [...PlaywrightActionTool.sessionLifecycleListeners]) {
            try {
                listener({ kind, sessionId });
            } catch (error: unknown) {
                logger.warn(
                    `[PlaywrightActionTool] browser session lifecycle listener failed: ` +
                    `${error instanceof Error ? error.message : String(error)}`,
                );
            }
        }
    }

    constructor(
        private readonly visionAnalyzer: Pick<EchoVisionAnalysisService, 'suggestBrowserRepair'> = new EchoVisionAnalysisService(),
        private readonly profileAccessGate?: ProfileAccessGate | null,
        private readonly controlLease: BrowserControlLease = PlaywrightActionTool.sharedControlLease,
    ) {}

    public async execute(params: Record<string, unknown>, rawContext?: Record<string, unknown>): Promise<ToolExecutionResult> {
    const args = params as unknown as BrowserToolArgs;
    const context = rawContext as unknown as BrowserToolContext | undefined;
        const sessionId = String(context?.sessionId || args.instanceProfile || 'default_tenant').trim() || 'default_tenant';
        const action = String(args.action || '').trim().toLowerCase();

        try {
            // Control-lease management calls are self-contained actions: they only
            // touch the lease and never execute a browser action.
            if (args.acquire_control === true) {
                return this.executeAcquireControl();
            }
            if (args.release_control === true) {
                return this.executeReleaseControl();
            }

            // Human takeover gate ("take the wheel"): while a human holds the
            // control lease, EVERY browser action fails closed — including
            // screenshot, tabs and other read-only actions. This runs before
            // session resolution, before any browser launch, and before any
            // profile-access gate request.
            this.controlLease.assertAgentMayAct();

            if (args.useRealProfile === true) {
                const gate = this.profileAccessGate;
                if (!gate) {
                    return {
                        success: false,
                        error: 'Real browser profile access requires an explicit operator approval gate. Refusing to mount the profile without it.',
                    };
                }
                const verdict = await gate.requestProfileAccess({
                    sessionId,
                    allowedDomains: Array.isArray(args.allowedDomains) ? args.allowedDomains : [],
                    approvalId: context?.approvalId || null,
                });
                if (verdict.approvalRequired === true) {
                    return {
                        success: false,
                        error: `ApprovalRequired: ${verdict.reason || 'Real browser profile access requires explicit operator approval.'}`,
                    };
                }
                if (!verdict.allowed) {
                    return {
                        success: false,
                        error: `Real browser profile access refused by operator approval gate. ${verdict.reason || 'No reason provided.'}`,
                    };
                }
            }

            if (action === 'close') {
                const lifecycle = await this.closeBrowser(sessionId);
                return {
                    success: true,
                    message: `Browser for tenant '${sessionId}' closed.`,
                    data: {
                        lifecycle: lifecycle || {
                            sessionId,
                            mode: 'session',
                            status: 'closed',
                            createdAt: null,
                            lastActionAt: null,
                            actionCount: 0,
                            currentUrl: null,
                            title: null,
                        },
                    },
                };
            }

            let resolvedTargetPolicy: BrowserTargetPolicy | null = null;
            if (action === 'navigate' || (action === 'new_tab' && args.url)) {
                if (action === 'navigate' && !args.url) {
                    return { success: false, message: 'Missing url parameter.' };
                }
                try {
                    resolvedTargetPolicy = resolveBrowserTargetPolicy(args.url!);
                    if (resolvedTargetPolicy.filePath && isBlockedFilePath(resolvedTargetPolicy.filePath)) {
                        return {
                            success: false,
                            error: `Navigation blocked by file policy: ${resolvedTargetPolicy.filePath}`,
                        };
                    }
                } catch (error: unknown) {
                  const err = asErrorLike(error);
                  const errorMessage = error instanceof Error ? err.message : 'URL blocked by browser policy.';
                    return {
                        success: false,
                        error: errorMessage,
                    };
                }
            }

            const session = await this.getSession(sessionId, {
                useRealProfile: args.useRealProfile,
                allowedDomains: args.allowedDomains,
                instanceProfile: typeof args.instanceProfile === 'string' ? args.instanceProfile : undefined,
            });
            const page = session.page;
            let actionMessage = '';
            let extraData: Record<string, unknown> = {};

            switch (action) {
                case 'navigate':
                    await page.goto(resolvedTargetPolicy!.normalizedUrl, { waitUntil: 'load', timeout: 30000 });
                    actionMessage = `Navigation completed to ${resolvedTargetPolicy!.normalizedUrl}`;
                    break;
                case 'tabs': {
                    const pages = session.context.pages();
                    const tabs = await Promise.all(
                        pages.map(async (p, idx) => ({
                            index: idx,
                            url: p.url(),
                            title: await p.title().catch(() => 'Untitled'),
                            active: p === session.page,
                        })),
                    );
                    actionMessage = `Active browser tabs: ${tabs.length} open tab(s).`;
                    extraData = { tabs, totalTabs: tabs.length };
                    break;
                }
                case 'new_tab': {
                    const newPage = await session.context.newPage();
                    if (resolvedTargetPolicy) {
                        await newPage.goto(resolvedTargetPolicy.normalizedUrl, { waitUntil: 'load', timeout: 30000 });
                    }
                    session.page = newPage;
                    actionMessage = resolvedTargetPolicy
                        ? `Opened new tab and navigated to ${resolvedTargetPolicy.normalizedUrl}.`
                        : 'Opened new blank tab.';
                    extraData = {
                        tabIndex: session.context.pages().indexOf(newPage),
                        url: newPage.url(),
                    };
                    break;
                }
                case 'switch_tab': {
                    const pages = session.context.pages();
                    let targetIndex = typeof args.tabIndex === 'number' ? args.tabIndex : -1;
                    if (targetIndex < 0 && args.tabUrl) {
                        const query = args.tabUrl.toLowerCase();
                        targetIndex = pages.findIndex((p) => p.url().toLowerCase().includes(query));
                    }
                    if (targetIndex < 0 || targetIndex >= pages.length) {
                        return {
                            success: false,
                            error: `Target tab not found (searched index: ${args.tabIndex}, url substring: "${args.tabUrl || ''}"). Available tabs: ${pages.length}.`,
                        };
                    }
                    session.page = pages[targetIndex];
                    await session.page.bringToFront().catch(() => undefined);
                    actionMessage = `Switched to tab ${targetIndex} (${session.page.url()}).`;
                    extraData = {
                        tabIndex: targetIndex,
                        url: session.page.url(),
                        title: await session.page.title().catch(() => 'Untitled'),
                    };
                    break;
                }
                case 'close_tab': {
                    const pages = session.context.pages();
                    const targetIndex = typeof args.tabIndex === 'number' ? args.tabIndex : pages.indexOf(session.page);
                    if (targetIndex < 0 || targetIndex >= pages.length) {
                        return {
                            success: false,
                            error: `Target tab index ${targetIndex} out of range (0..${pages.length - 1}).`,
                        };
                    }
                    if (pages.length <= 1) {
                        const lifecycle = await this.closeBrowser(sessionId);
                        return {
                            success: true,
                            message: `Closed last open tab and terminated browser for session '${sessionId}'.`,
                            data: { lifecycle },
                        };
                    }
                    const pageToClose = pages[targetIndex];
                    await pageToClose.close().catch(() => undefined);
                    const remainingPages = session.context.pages();
                    const nextActiveIndex = Math.min(targetIndex, remainingPages.length - 1);
                    session.page = remainingPages[nextActiveIndex];
                    await session.page.bringToFront().catch(() => undefined);
                    actionMessage = `Closed tab ${targetIndex}. Active tab is now index ${nextActiveIndex} (${session.page.url()}).`;
                    extraData = {
                        closedTabIndex: targetIndex,
                        remainingTabs: remainingPages.length,
                        activeTabIndex: nextActiveIndex,
                    };
                    break;
                }
                case 'click':
                case 'type':
                case 'extract': {
                    if (!args.selector && action !== 'extract') {
                        return {
                            success: false,
                            message: action === 'click'
                                ? 'Missing selector parameter.'
                                : 'Missing selector or text.',
                        };
                    }
                    if (action === 'type' && !args.text) {
                        return { success: false, message: 'Missing selector or text.' };
                    }
                    if (action === 'extract' && !args.selector) {
                        const bodyText = await page.evaluate(() => document.body.innerText);
                        actionMessage = 'Extracted text from the whole page.';
                        extraData = { extractedText: bodyText };
                        break;
                    }

                    const outcome = await this.runInteractiveActionWithRepair({
                        page,
                        action: action as 'click' | 'type' | 'extract',
                        selector: String(args.selector || '').trim(),
                        text: typeof args.text === 'string' ? args.text : undefined,
                    });
                    if (!outcome.ok) {
                        const failed = outcome as Extract<BrowserInteractiveOutcome, { ok: false }>;
                        return {
                            success: false,
                            message: `Error interacting with the site: ${failed.error}`,
                            error: failed.error,
                            data: failed.data,
                        };
                    }
                    actionMessage = outcome.message;
                    extraData = outcome.extraData;
                    break;
                }
                case 'screenshot':
                    actionMessage = 'Passive page screenshot captured.';
                    break;
                case 'snapshot': {
                    const currentUrl = page.url();
                    const rawSnapshot = await page.locator('body').ariaSnapshot();
                    const prevSnapshot = this.lastSnapshotByUrl.get(currentUrl);
                    const diff = computeBrowserSnapshotDiff(prevSnapshot, rawSnapshot);
                    this.lastSnapshotByUrl.set(currentUrl, rawSnapshot);
                    actionMessage = diff.isDelta
                        ? `Captured ARIA snapshot delta (${diff.changedLines} changed, ${diff.unchangedLines} unchanged).`
                        : `Captured full ARIA snapshot (${diff.changedLines} lines).`;
                    extraData = {
                        snapshot: diff.content,
                        isDelta: diff.isDelta,
                        changedLines: diff.changedLines,
                        unchangedLines: diff.unchangedLines,
                    };
                    break;
                }
                default:
                    return { success: false, error: `Unknown Playwright action: ${action}` };
            }

            const activePage = session.page;
            await activePage.waitForTimeout(action === 'tabs' ? 100 : 1500).catch(() => undefined);
            this.touchSession(
                sessionId,
                resolvedTargetPolicy,
                activePage.url(),
                this.readSelfHealing(extraData?.selfHealing),
            );
            return await this.buildResponse(sessionId, activePage, actionMessage, extraData);
        } catch (error: unknown) {
            // Fail-closed lease conditions keep their typed identity on the result
            // so callers can reliably detect the human takeover.
            if (error instanceof LeaseHeldByHumanError) {
                return {
                    success: false,
                    error: `${error.code}: ${error.message}`,
                    data: {
                        code: error.code,
                        failure: 'human_has_control',
                        holder: 'human',
                        leaseEpoch: error.leaseEpoch,
                        leaseReason: error.leaseReason,
                    },
                };
            }
            if (error instanceof BrowserLeaseCorruptError) {
                return {
                    success: false,
                    error: `${error.code}: ${error.message}`,
                    data: {
                        code: error.code,
                        failure: 'browser_lease_corrupt',
                        leasePath: error.leasePath,
                    },
                };
            }
          const err = asErrorLike(error);
          const errorMessage = error instanceof Error ? err.message : String(error);
            return {
                success: false,
                message: `Error interacting with the site: ${errorMessage}`,
                error: errorMessage,
            };
        }
    }

    /**
     * Self-contained `acquire_control` action: the agent acquires the browser
     * control lease and nothing else is executed. Fails closed (typed result)
     * when the human operator holds the lease.
     */
    private executeAcquireControl(): ToolExecutionResult {
        const acquired = this.controlLease.acquire('agent', 'acquired via playwright_browser acquire_control');
        if (!acquired) {
            // Acquisition only fails when a different holder — the human — holds
            // the lease. Surface it as the typed takeover error.
            const status = this.controlLease.status();
            throw new LeaseHeldByHumanError(status.holder === 'human' ? status.epoch : 0);
        }
        const status: BrowserLeaseStatus = this.controlLease.status();
        return {
            success: true,
            message: `Browser control lease acquired by the agent (epoch ${status.epoch}).`,
            data: {
                controlLease: {
                    requested: 'acquire',
                    acquired: true,
                    holder: status.holder,
                    epoch: status.epoch,
                },
            },
        };
    }

    /**
     * Self-contained `release_control` action: the agent hands the browser
     * control back and nothing else is executed. Refused (typed result) when
     * the agent is not the current holder.
     */
    private executeReleaseControl(): ToolExecutionResult {
        const released = this.controlLease.release('agent');
        if (!released) {
            const status = this.controlLease.status();
            if (status.holder === 'human') {
                throw new LeaseHeldByHumanError(status.epoch);
            }
            return {
                success: false,
                error: 'The agent does not currently hold the browser control lease; nothing to release.',
                data: {
                    controlLease: {
                        requested: 'release',
                        released: false,
                        holder: status.holder,
                        epoch: status.epoch,
                    },
                },
            };
        }
        const status = this.controlLease.status();
        return {
            success: true,
            message: 'Browser control lease released by the agent; the human operator may take the wheel.',
            data: {
                controlLease: {
                    requested: 'release',
                    released: true,
                    holder: status.holder,
                    epoch: status.epoch,
                },
            },
        };
    }

    private async buildResponse(
        sessionId: string,
        page: Page,
        message: string,
        extraData: Record<string, unknown> = {},
    ): Promise<ToolExecutionResult> {
        const session = PlaywrightActionTool.sessions.get(sessionId) || null;
        const screenshotBuffer = await page.screenshot({ type: 'png' }).catch(() => Buffer.from(''));
        const base64 = screenshotBuffer.length > 0 ? screenshotBuffer.toString('base64') : '';
        const currentUrl = this.readCurrentUrl(page);
        const pageTitle = await page.title().catch(() => null);
        const artifactId = `playwright:${sessionId}:${Date.now()}`;

        return {
            success: true,
            message,
            data: {
                ...extraData,
                base64,
                mimeType: 'image/png',
                artifact: {
                    id: artifactId,
                    kind: 'screenshot',
                    mimeType: 'image/png',
                    bytes: screenshotBuffer.byteLength,
                    source: this.name,
                },
                lifecycle: {
                    sessionId,
                    mode: 'session',
                    status: 'active',
                    createdAt: session?.createdAt || null,
                    lastActionAt: session?.lastActionAt || new Date().toISOString(),
                    actionCount: session?.actionCount || 0,
                    currentUrl,
                    title: pageTitle,
                    lastSelfHealing: session?.lastSelfHealing || null,
                },
                policy: session?.lastTargetPolicy
                    ? {
                        scope: session.lastTargetPolicy.scope,
                        hostname: session.lastTargetPolicy.hostname,
                        matchedAllowlist: session.lastTargetPolicy.matchedAllowlist,
                        selfHealingEnabled: true,
                    }
                    : null,
            },
        };
    }

    public async getSession(
        sessionId: string,
        options?: { useRealProfile?: boolean; allowedDomains?: string[]; instanceProfile?: string },
    ): Promise<BrowserSessionState> {
        // Human takeover gate: this method is the shared runtime session seam,
        // so it must be gated itself — not only the execute() path (which
        // re-asserts the lease as defense in depth). Every consumer that
        // drives the browser through this tool — including
        // SiteSignInService.signIn — fails closed while the human operator
        // holds the control lease. Runs before session resolution: a cached
        // session must never bypass the gate.
        this.controlLease.assertAgentMayAct();

        let session = PlaywrightActionTool.sessions.get(sessionId);
        if (
            session?.sharedSessionId
            && typeof session.page.isClosed === 'function'
            && session.page.isClosed()
        ) {
            // The shared runtime may evict an idle session, closing its pages.
            // Dispose the stale local record and create a fresh shared session.
            await this.disposeStaleSession(sessionId, session);
            session = undefined;
        }

        if (!session) {
            let snapshotDir: string | null = null;
            let profileDirectory: string | undefined;
            let profileKey = `playwright-action-${sessionId}`;

            if (options?.useRealProfile) {
                const resolver = new BrowserProfileResolverService();
                const resolution = resolver.resolveProfile();
                if (!resolution.success || !resolution.selectedCandidate) {
                    throw new Error(`Real browser profile requested but no existing profile could be resolved: ${resolution.error || 'unknown'}`);
                }

                const vault = new DomainScopedBrowserProfileService();
                const snapshot = await vault.createDomainScopedSnapshot(resolution.selectedCandidate, {
                    allowedDomains: options.allowedDomains,
                });
                snapshotDir = snapshot.snapshotDir;
                profileDirectory = snapshot.snapshotDir;
                profileKey = `playwright-action-real-${sessionId}`;
            } else if (options?.instanceProfile) {
                profileDirectory = path.resolve(process.cwd(), '.zavorth', 'browser-profiles', options.instanceProfile);
                fs.mkdirSync(profileDirectory, { recursive: true });
                profileKey = `playwright-action-${options.instanceProfile.replace(/[^a-zA-Z0-9._-]+/gu, '_')}`;
            }

            const runtime = getSharedBrowserRuntime();
            const lease = await runtime.ensure({
                sessionId: `playwright-action:${sessionId}`,
                profileKey,
                purpose: 'playwright-action',
                launchMode: 'headless',
                ...(profileDirectory ? { profileDirectory } : {}),
            }).catch(async (error: unknown) => {
                if (snapshotDir) {
                    const vault = new DomainScopedBrowserProfileService();
                    await vault.disposeSnapshot(snapshotDir).catch(() => undefined);
                }
                throw error;
            });

            try {
                const context = lease.browser.context;
                const browser = (lease.browser.browser || context) as unknown as Browser | BrowserContext;
                const page = context.pages()[0] || await context.newPage();

                await page.setExtraHTTPHeaders({
                    'Accept-Language': 'en-US,pt;q=0.9,en-US;q=0.8,en;q=0.7',
                });
                await page.addInitScript(() => {
                    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
                });

                const now = new Date().toISOString();
                session = {
                    browser,
                    context,
                    page,
                    createdAt: now,
                    lastActionAt: now,
                    actionCount: 0,
                    lastKnownUrl: this.readCurrentUrl(page),
                    lastTargetPolicy: null,
                    lastSelfHealing: null,
                    snapshotDir,
                    instanceProfile: options?.instanceProfile || null,
                    sharedSessionId: lease.handle.sessionId,
                };
                PlaywrightActionTool.sessions.set(sessionId, session);
                PlaywrightActionTool.emitBrowserSessionLifecycle('created', sessionId);
            } catch (error: unknown) {
                await runtime.release(lease.handle.sessionId).catch(() => undefined);
                if (snapshotDir) {
                    const vault = new DomainScopedBrowserProfileService();
                    await vault.disposeSnapshot(snapshotDir).catch(() => undefined);
                }
                throw error;
            }
        }

        return session;
    }

    private touchSession(
        sessionId: string,
        targetPolicy: BrowserTargetPolicy | null,
        currentUrl: string | null,
        selfHealing: BrowserSelfHealingSnapshot | null,
    ): void {
        const session = PlaywrightActionTool.sessions.get(sessionId);
        if (!session) {
            return;
        }

        session.actionCount += 1;
        session.lastActionAt = new Date().toISOString();
        session.lastKnownUrl = currentUrl || session.lastKnownUrl;
        if (targetPolicy) {
            session.lastTargetPolicy = targetPolicy;
        }
        if (selfHealing) {
            session.lastSelfHealing = selfHealing;
        }
    }

    private async disposeStaleSession(
        sessionId: string,
        session: BrowserSessionState,
    ): Promise<void> {
        try {
            if (session.sharedSessionId) {
                await getSharedBrowserRuntime()
                    .release(session.sharedSessionId)
                    .catch(() => undefined);
            }
        } finally {
            if (session.snapshotDir) {
                const vault = new DomainScopedBrowserProfileService();
                await vault.disposeSnapshot(session.snapshotDir).catch(() => undefined);
                session.snapshotDir = null;
            }
            PlaywrightActionTool.sessions.delete(sessionId);
            PlaywrightActionTool.emitBrowserSessionLifecycle('closed', sessionId);
        }
    }

    private async closeBrowser(sessionId: string): Promise<Record<string, unknown> | null> {
        const session = PlaywrightActionTool.sessions.get(sessionId);
        if (!session) {
            return null;
        }

        const lifecycle = {
            sessionId,
            mode: 'session',
            status: 'closed',
            createdAt: session.createdAt,
            lastActionAt: session.lastActionAt,
            actionCount: session.actionCount,
            currentUrl: session.lastKnownUrl,
            title: null,
            lastSelfHealing: session.lastSelfHealing,
            policy: session.lastTargetPolicy
                ? {
                    scope: session.lastTargetPolicy.scope,
                    hostname: session.lastTargetPolicy.hostname,
                    matchedAllowlist: session.lastTargetPolicy.matchedAllowlist,
                }
                : null,
        };

        try {
            if (session.sharedSessionId) {
                await getSharedBrowserRuntime().release(session.sharedSessionId).catch((err: unknown) => {
                    const message = err instanceof Error ? err.message : String(err);
                    logger.warn(`Failed to release shared browser session cleanly: ${message}`);
                });
            } else {
                await session.page.close().catch((err: unknown) => {
                    const message = err instanceof Error ? err.message : String(err);
                    logger.warn(`Failed to close browser page cleanly: ${message}`);
                });
                if (session.context && typeof session.context.close === 'function' && session.context !== session.browser) {
                    await session.context.close().catch(() => undefined);
                }
                await session.browser.close().catch((err: unknown) => {
                    const message = err instanceof Error ? err.message : String(err);
                    logger.warn(`Failed to close browser instance cleanly: ${message}`);
                });
            }
        } finally {
            if (session.snapshotDir) {
                const vault = new DomainScopedBrowserProfileService();
                await vault.disposeSnapshot(session.snapshotDir).catch((err: unknown) => {
                    const message = err instanceof Error ? err.message : String(err);
                    logger.warn(`Failed to dispose snapshot dir ${session.snapshotDir}: ${message}`);
                });
                session.snapshotDir = null;
            }
            PlaywrightActionTool.sessions.delete(sessionId);
            PlaywrightActionTool.emitBrowserSessionLifecycle('closed', sessionId);
        }
        return lifecycle;
    }

    private async runInteractiveActionWithRepair(input: {
        page: Page;
        action: 'click' | 'type' | 'extract';
        selector: string;
        text?: string;
    }): Promise<BrowserInteractiveOutcome> {
        try {
            const direct = await this.executeInteractiveAction(
                input.page,
                input.action,
                input.selector,
                input.text,
            );
            return {
                ok: true,
                message: direct.message,
                extraData: direct.extraData,
                selfHealing: null,
            };
        } catch (directError: unknown) {
          const err = asErrorLike(directError);

          const heuristicCandidates = await this.buildRepairCandidates(
                input.page,
                input.selector,
                input.action,
            );
            const heuristicAttempt = await this.tryRepairCandidates(
                input.page,
                input.action,
                input.selector,
                input.text,
                heuristicCandidates,
                {
                    strategy: 'heuristic',
                    providerName: null,
                    confidence: heuristicCandidates[0]?.score ? Math.min(1, heuristicCandidates[0].score / 10) : 0,
                },
            );
            if (heuristicAttempt) {
                return heuristicAttempt;
            }

            const screenshotBuffer = await input.page.screenshot({ type: 'png' });
            const pageTitle = await input.page.title().catch(() => null);
            const candidateHints = heuristicCandidates
                .slice(0, 6)
                .map((entry) => [
                    entry.selector ? `selector=${entry.selector}` : null,
                    entry.textHint ? `text=${entry.textHint}` : null,
                    `score=${entry.score}`,
                    `reason=${entry.reason}`,
                ].filter(Boolean).join(' | '));
            const repairSuggestion = await this.visionAnalyzer.suggestBrowserRepair({
                action: input.action,
                failedSelector: input.selector,
                base64: screenshotBuffer.toString('base64'),
                mimeType: 'image/png',
                currentUrl: this.readCurrentUrl(input.page),
                pageTitle,
                candidateHints,
            });

            const visionCandidates: BrowserRepairCandidate[] = [];
            if (repairSuggestion.selector || repairSuggestion.textHint) {
                visionCandidates.push({
                    selector: repairSuggestion.selector,
                    textHint: repairSuggestion.textHint,
                    reason: repairSuggestion.reason || 'visual repair suggested by the multimodal provider',
                    score: Math.round(Math.max(0, Math.min(1, repairSuggestion.confidence)) * 10),
                });
            }
            const visionAttempt = await this.tryRepairCandidates(
                input.page,
                input.action,
                input.selector,
                input.text,
                visionCandidates,
                {
                    strategy: 'vision',
                    providerName: repairSuggestion.providerName,
                    confidence: repairSuggestion.confidence,
                },
            );
            if (visionAttempt) {
                return visionAttempt;
            }

            return {
                ok: false,
                error: directError instanceof Error ? err.message : String(directError),
                data: {
                    selfHealing: {
                        attemptedAt: new Date().toISOString(),
                        healed: false,
                        strategy: repairSuggestion.selector || repairSuggestion.textHint ? 'vision' : 'none',
                        originalSelector: input.selector,
                        resolvedSelector: repairSuggestion.selector || heuristicCandidates[0]?.selector || null,
                        textHint: repairSuggestion.textHint || heuristicCandidates[0]?.textHint || null,
                        reason: repairSuggestion.reason || 'No fallback could locate the current target.',
                        confidence: repairSuggestion.confidence || 0,
                        providerName: repairSuggestion.providerName,
                    },
                    repairCandidates: candidateHints,
                },
            };
        }
    }

    private async executeInteractiveAction(
        page: Page,
        action: 'click' | 'type' | 'extract',
        selector: string,
        text?: string,
    ): Promise<{ message: string; extraData: Record<string, unknown> }> {
        switch (action) {
            case 'click':
                await page.click(selector, { timeout: 10000 });
                return {
                    message: `Element clicked: ${selector}`,
                    extraData: {},
                };
            case 'type':
                await page.fill(selector, String(text || ''), { timeout: 10000 });
                return {
                    message: `Text "${String(text || '')}" inserted into ${selector}`,
                    extraData: {},
                };
            case 'extract': {
                const extractedText = await page.locator(selector).innerText({ timeout: 10000 });
                return {
                    message: `Extracted text from element ${selector}.`,
                    extraData: { extractedText },
                };
            }
        }
    }

    private async executeInteractiveActionByHint(
        page: Page,
        action: 'click' | 'type' | 'extract',
        candidate: BrowserRepairCandidate,
        text?: string,
    ): Promise<{ message: string; extraData: Record<string, unknown>; resolvedSelector: string | null; textHint: string | null }> {
        if (candidate.selector) {
            const executed = await this.executeInteractiveAction(page, action, candidate.selector, text);
            return {
                ...executed,
                resolvedSelector: candidate.selector,
                textHint: candidate.textHint,
            };
        }

        const textHint = String(candidate.textHint || '').trim();
        if (!textHint) {
            throw new Error('repair candidate has no selector or text hint');
        }

        switch (action) {
            case 'click':
                await page.getByText(textHint, { exact: false }).first().click({ timeout: 10000 });
                return {
                    message: `Element clicked through visible text: ${textHint}`,
                    extraData: {},
                    resolvedSelector: null,
                    textHint,
                };
            case 'extract': {
                const extractedText = await page.getByText(textHint, { exact: false }).first().innerText({ timeout: 10000 });
                return {
                    message: `Text extracted through visible text: ${textHint}`,
                    extraData: { extractedText },
                    resolvedSelector: null,
                    textHint,
                };
            }
            case 'type': {
                const typed = await this.fillByTextHint(page, textHint, String(text || ''));
                return {
                    message: `Text "${String(text || '')}" inserted through text hint: ${typed}`,
                    extraData: {},
                    resolvedSelector: typed.startsWith('text=') ? null : typed,
                    textHint,
                };
            }
        }
    }

    private async fillByTextHint(page: Page, textHint: string, text: string): Promise<string> {
        const attempts: Array<() => Promise<string>> = [
            async () => {
                await page.getByLabel(textHint, { exact: false }).first().fill(text, { timeout: 5000 });
                return `label:${textHint}`;
            },
            async () => {
                await page.getByPlaceholder(textHint, { exact: false }).first().fill(text, { timeout: 5000 });
                return `placeholder:${textHint}`;
            },
            async () => {
                const selector = `[aria-label*="${this.escapeAttributeValue(textHint)}" i]`;
                await page.locator(selector).first().fill(text, { timeout: 5000 });
                return selector;
            },
        ];

        let lastError: unknown = null;
        for (const attempt of attempts) {
            try {
                return await attempt();
            } catch (error: unknown) {logger.warn('[Playwright Action] async operation failed', error);
    lastError = error;
  }
        }

        throw lastError instanceof Error ? lastError : new Error(`Could not find field for "${textHint}"`);
    }

    private async tryRepairCandidates(
        page: Page,
        action: 'click' | 'type' | 'extract',
        originalSelector: string,
        text: string | undefined,
        candidates: BrowserRepairCandidate[],
        meta: {
            strategy: 'heuristic' | 'vision';
            providerName: string | null;
            confidence: number;
        },
    ): Promise<Extract<BrowserInteractiveOutcome, { ok: true }> | null> {
        for (const candidate of candidates) {
            try {
                const repaired = await this.executeInteractiveActionByHint(page, action, candidate, text);
                return {
                    ok: true,
                    message: `${repaired.message} (self-healing ${meta.strategy})`,
                    extraData: {
                        ...repaired.extraData,
                        selfHealing: {
                            attemptedAt: new Date().toISOString(),
                            healed: true,
                            strategy: meta.strategy,
                            originalSelector,
                            resolvedSelector: repaired.resolvedSelector,
                            textHint: repaired.textHint,
                            reason: candidate.reason,
                            confidence: meta.confidence || Math.min(1, candidate.score / 10),
                            providerName: meta.providerName,
                        },
                    },
                    selfHealing: {
                        attemptedAt: new Date().toISOString(),
                        healed: true,
                        strategy: meta.strategy,
                        originalSelector,
                        resolvedSelector: repaired.resolvedSelector,
                        textHint: repaired.textHint,
                        reason: candidate.reason,
                        confidence: meta.confidence || Math.min(1, candidate.score / 10),
                        providerName: meta.providerName,
                    },
                };
            } catch (error: unknown) {// Try the next fallback candidate.
      logger.warn('[Playwright Action] operation failed', error);
    }
        }

        return null;
    }

    private async buildRepairCandidates(
        page: Page,
        selector: string,
        action: 'click' | 'type' | 'extract',
    ): Promise<BrowserRepairCandidate[]> {
        const tokens = this.extractSelectorTokens(selector);
        if (tokens.length === 0) {
            return [];
        }

        const candidates = await page.evaluate(({ tokens, action }) => {
            const selectors = action === 'type'
                ? ['input', 'textarea', 'select', '[contenteditable="true"]']
                : action === 'click'
                    ? ['button', 'a', '[role="button"]', 'input[type="button"]', 'input[type="submit"]']
                    : ['button', 'a', 'label', 'p', 'h1', 'h2', 'h3', 'span', 'div', 'li'];
            const nodes = Array.from(document.querySelectorAll(selectors.join(','))).slice(0, 120);
            return nodes.map((node) => {
                const element = node as HTMLElement;
                const idRaw = String(element.id || '').trim();
                const nameRaw = String(element.getAttribute('name') || '').trim();
                const ariaLabelRaw = String(element.getAttribute('aria-label') || '').trim();
                const placeholderRaw = String(element.getAttribute('placeholder') || '').trim();
                const testIdRaw = String(element.getAttribute('data-testid') || '').trim();
                const roleRaw = String(element.getAttribute('role') || '').trim();
                const textRaw = String(element.innerText || element.textContent || '').trim();
                const id = idRaw.toLowerCase();
                const name = nameRaw.toLowerCase();
                const ariaLabel = ariaLabelRaw.toLowerCase();
                const placeholder = placeholderRaw.toLowerCase();
                const testId = testIdRaw.toLowerCase();
                const role = roleRaw.toLowerCase();
                const text = textRaw.toLowerCase();
                const haystack = [id, name, ariaLabel, placeholder, testId, role, text].filter(Boolean);
                let score = 0;

                for (const token of tokens) {
                    if (id.includes(token)) score += 5;
                    if (name.includes(token)) score += 4;
                    if (testId.includes(token)) score += 5;
                    if (ariaLabel.includes(token)) score += 4;
                    if (placeholder.includes(token)) score += 4;
                    if (role.includes(token)) score += 2;
                    if (text.includes(token)) score += 3;
                }

                let selector = null;
                if (idRaw) {
                    const cssUtil = globalThis as unknown as { CSS?: CSSEscapeUtil };
                    const escapedId = cssUtil.CSS?.escape
                        ? cssUtil.CSS.escape(idRaw)
                        : idRaw.replace(/[^a-zA-Z0-9_-]+/g, '\\$&');
                    selector = `#${escapedId}`;
                } else if (testIdRaw) {
                    selector = `[data-testid="${testIdRaw.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
                } else if (nameRaw) {
                    selector = `[name="${nameRaw.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
                } else if (ariaLabelRaw) {
                    selector = `[aria-label="${ariaLabelRaw.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"]`;
                }
                const textHint = textRaw || ariaLabelRaw || placeholderRaw || null;
                const reason = haystack.slice(0, 3).join(' | ');

                return {
                    selector,
                    textHint,
                    score,
                    reason: reason || 'local text match',
                };
            }).filter((entry) => entry.score > 0)
                .sort((left, right) => right.score - left.score)
                .slice(0, 8);
        }, {
            tokens,
            action,
        });

        return Array.isArray(candidates)
            ? candidates.map((entry) => ({
                selector: this.optionalText((entry as Record<string, unknown>).selector),
                textHint: this.optionalText((entry as Record<string, unknown>).textHint),
                reason: this.optionalText((entry as Record<string, unknown>).reason) || 'local text match',
                score: Number((entry as Record<string, unknown>).score || 0),
            }))
            : [];
    }

    private extractSelectorTokens(selector: string): string[] {
        const ignoredTokens = new Set(['data', 'testid', 'data-testid', 'aria', 'label', 'role', 'name']);
        return Array.from(
            new Set(
                String(selector || '')
                    .toLowerCase()
                    .replace(/[[\]#.=:"'()>,/+*\-_]+/g, ' ')
                    .split(/\s+/)
                    .map((entry) => entry.trim())
                    .filter((entry) => entry.length >= 3 && !ignoredTokens.has(entry)),
            ),
        ).slice(0, 6);
    }

    private readSelfHealing(value: unknown): BrowserSelfHealingSnapshot | null {
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
            return null;
        }
        const record = value as Record<string, unknown>;
        return {
            attemptedAt: this.optionalText(record.attemptedAt) || new Date().toISOString(),
            healed: Boolean(record.healed),
            strategy: this.normalizeStrategy(record.strategy),
            originalSelector: this.optionalText(record.originalSelector),
            resolvedSelector: this.optionalText(record.resolvedSelector),
            textHint: this.optionalText(record.textHint),
            reason: this.optionalText(record.reason),
            confidence: Number(record.confidence || 0),
            providerName: this.optionalText(record.providerName),
        };
    }

    private normalizeStrategy(value: unknown): BrowserSelfHealingSnapshot['strategy'] {
        const normalized = String(value || '').trim().toLowerCase();
        return normalized === 'heuristic' || normalized === 'vision'
            ? normalized
            : 'none';
    }

    private optionalText(value: unknown): string | null {
        const normalized = String(value || '').trim();
        return normalized.length > 0 ? normalized : null;
    }

    private escapeAttributeValue(value: string): string {
        return String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    }

    private readCurrentUrl(page: Page): string | null {
        try {
            const currentUrl = String(page.url() || '').trim();
            return currentUrl.length > 0 ? currentUrl : null;
        } catch (error: unknown) {logger.warn('[Playwright Action] code compilation failed', error); return null; }
    }
}
