import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  PlaywrightMeetingBrowserDriver,
  type MeetingBrowserContext,
  type MeetingBrowserDriver,
  type MeetingBrowserPage,
} from './MeetingBrowserDriver.js';
import {
  MEETING_CAPTION_SINK,
  createMeetingCaptionInitScript,
  meetingCaptionFlushScript,
  type MeetingCaptionEvent,
} from './MeetingCaptionBridge.js';
import {
  createMeetingLeaveScript,
  createMeetingLifecycleScript,
  type MeetingPageHealth,
} from './MeetingPageLifecycle.js';
import { CanonicalMeetingParticipationFactory } from './CanonicalMeetingParticipationFactory.js';
import {
  type MeetingParticipation,
  type MeetingParticipationFactory,
  type MeetingParticipationHealth,
} from './MeetingParticipationContract.js';
import {
  meetingProviderProfile,
  normalizeProviderMeetingUrl,
  type MeetingProviderProfile,
} from './MeetingProviderCatalog.js';
import type {
  CanonicalMeetingMode,
  CanonicalMeetingRuntime,
  CanonicalMeetingSession,
  CanonicalMeetingTranscriptLine,
  CanonicalMeetingTranscriptResult,
} from './MeetingRuntimeContract.js';
import type {
  CanonicalMeetingSetupResult,
  MeetingModeReadiness,
  MeetingSetupAction,
  MeetingSetupCheck,
} from './MeetingSetupContract.js';

const MAX_TRANSCRIPT_LINES = 2_000;
const SETUP_NAVIGATION_SETTLE_MS = 10_000;

export interface MeetingProviderRuntimeConfig {
  readonly profileDirectory?: string;
  readonly executablePath?: string;
  readonly headless?: boolean;
  readonly guestName?: string;
  readonly autoJoin?: boolean;
  readonly navigationTimeoutMs?: number;
  readonly joinTimeoutMs?: number;
  readonly realtime?: Readonly<Record<string, unknown>>;
}

export interface CanonicalMeetingRuntimeOptions {
  readonly workspacePath: string;
  readonly browserDriver?: MeetingBrowserDriver;
  readonly participationFactory?: MeetingParticipationFactory;
  readonly now?: () => Date;
  readonly createId?: () => string;
  readonly sleep?: (timeoutMs: number) => Promise<void>;
}

interface MeetingSessionRecord {
  readonly id: string;
  readonly profile: MeetingProviderProfile;
  readonly url: string;
  readonly mode: CanonicalMeetingMode;
  readonly agentId: string;
  readonly epoch: string;
  readonly page: MeetingBrowserPage;
  readonly notes: string[];
  readonly transcript: CanonicalMeetingTranscriptLine[];
  readonly transcriptIds: Set<string>;
  state: 'active' | 'ended';
  browserLeft?: boolean;
  droppedLines: number;
  health?: MeetingPageHealth;
  participation?: MeetingParticipation;
  participationHealth?: MeetingParticipationHealth;
}

export class MeetingRuntimeError extends Error {
  constructor(
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'MeetingRuntimeError';
  }
}

export class CanonicalMeetingBrowserRuntime implements CanonicalMeetingRuntime {
  private readonly browserDriver: MeetingBrowserDriver;
  private readonly participationFactory: MeetingParticipationFactory;
  private readonly now: () => Date;
  private readonly createId: () => string;
  private readonly sleep: (timeoutMs: number) => Promise<void>;
  private readonly configs = new Map<string, MeetingProviderRuntimeConfig>();
  private readonly contexts = new Map<string, Promise<MeetingBrowserContext>>();
  private readonly sessions = new Map<string, MeetingSessionRecord>();
  private readonly locks = new Map<string, Promise<void>>();
  private readonly retainedSetupPages = new Set<MeetingBrowserPage>();
  private readonly transcriptionVerifiedProviders = new Set<string>();
  private readonly realtimeVerifiedProviders = new Set<string>();
  private closed = false;

  constructor(private readonly options: CanonicalMeetingRuntimeOptions) {
    this.browserDriver = options.browserDriver || new PlaywrightMeetingBrowserDriver();
    this.participationFactory = options.participationFactory || new CanonicalMeetingParticipationFactory();
    this.now = options.now || (() => new Date());
    this.createId = options.createId || (() => randomUUID());
    this.sleep = options.sleep || ((timeoutMs) => new Promise((resolve) => setTimeout(resolve, timeoutMs)));
  }

  configureProvider(providerId: string, config: MeetingProviderRuntimeConfig): void {
    const profile = meetingProviderProfile(providerId);
    this.configs.set(profile.id, config);
  }

  async join(request: {
    readonly url: string;
    readonly transport: 'chrome';
    readonly mode: CanonicalMeetingMode;
    readonly agentId: string;
    readonly providerId?: string;
  }): Promise<{ readonly session: CanonicalMeetingSession }> {
    this.assertOpen();
    if (request.transport !== 'chrome') throw new Error('Only the chrome meeting transport is supported.');
    const profile = meetingProviderProfile(request.providerId || this.providerIdForUrl(request.url));
    const url = normalizeProviderMeetingUrl(profile, request.url);
    const agentId = request.agentId.trim();
    if (!agentId) throw new MeetingRuntimeError('agent_required', 'A Meeting agentId is required.');
    const mode = request.mode;
    const config = this.configFor(profile);
    if (mode !== 'transcribe') {
      const readiness = this.participationFactory.readiness(config.realtime || {}, mode);
      if (!readiness.ready) {
        throw new MeetingRuntimeError(readiness.code || 'realtime_unavailable', readiness.message);
      }
    }

    return await this.enqueue(`${profile.id}:${url}`, async () => {
      const existing = [...this.sessions.values()].find((session) =>
        session.state === 'active' && session.profile.id === profile.id && session.url === url &&
        session.mode === mode && session.agentId === agentId
      );
      if (existing) return { session: this.snapshot(existing) };

      const context = await this.contextFor(profile);
      const page = await context.newPage();
      const session: MeetingSessionRecord = {
        id: `${profile.id}:${this.createId()}`,
        profile,
        url,
        mode,
        agentId,
        epoch: this.createId(),
        page,
        notes: [],
        transcript: [],
        transcriptIds: new Set<string>(),
        state: 'active',
        droppedLines: 0,
      };
      this.sessions.set(session.id, session);
      try {
        await page.exposeFunction(MEETING_CAPTION_SINK, (payload) => {
          this.captureCaption(session, payload);
        });
        await page.addInitScript(createMeetingCaptionInitScript(profile, session.id, url));
        if (mode !== 'transcribe') {
          await this.participationFactory.prepare?.({
            sessionId: session.id,
            mode,
            page,
            profile,
            meetingUrl: url,
            config: config.realtime || {},
          });
          await page.grantMicrophone(new URL(url).origin);
        }
        await page.goto(url, config.navigationTimeoutMs || 45_000);
        await this.awaitAdmission(session);
        if (mode !== 'transcribe') {
          session.participation = await this.participationFactory.start({
            sessionId: session.id,
            mode,
            agentId,
            page,
            meetingUrl: url,
            config: config.realtime || {},
            appendTranscript: (line) => this.appendTranscript(session, line),
          });
          session.participationHealth = session.participation.health();
          if (this.participationVerified(session.participationHealth)) {
            this.realtimeVerifiedProviders.add(`${profile.id}:${mode}`);
          }
        }
        session.notes.push(`${profile.label} ${mode} session joined through the canonical browser runtime.`);
        return { session: this.snapshot(session) };
      } catch (error) {
        session.state = 'ended';
        await this.cleanupFailedSession(session);
        throw error;
      }
    });
  }

  async leave(sessionId: string): Promise<{
    readonly found: boolean;
    readonly session?: CanonicalMeetingSession;
    readonly browserLeft?: boolean;
  }> {
    const session = this.sessions.get(sessionId);
    if (!session) return { found: false };
    if (session.state === 'ended' && session.browserLeft === true && !session.participation) {
      return { found: true, session: this.snapshot(session), browserLeft: session.browserLeft };
    }
    return await this.enqueue(`${session.profile.id}:${session.url}`, async () => {
      if (session.state === 'ended' && session.browserLeft === true && !session.participation) {
        return { found: true, session: this.snapshot(session), browserLeft: session.browserLeft };
      }
      const failures: unknown[] = [];
      try {
        await this.flushCaptions(session);
      } catch (error) {
        failures.push(error);
      }
      try {
        await this.stopParticipation(session);
      } catch (error) {
        failures.push(error);
      }
      if (!session.page.isClosed()) {
        try {
          const result = await session.page.evaluate<{ leaveRequested: boolean }>(
            createMeetingLeaveScript(session.profile, { sessionId: session.id, meetingUrl: session.url }),
          );
          session.notes.push(result.leaveRequested
            ? `Requested ${session.profile.label} leave through the provider control.`
            : `No ${session.profile.label} leave control was available; closing the owned browser page.`);
        } catch (error) {
          failures.push(error);
        }
      }
      try {
        await this.flushCaptions(session);
      } catch (error) {
        failures.push(error);
      }
      try {
        await session.page.close();
        session.browserLeft = true;
      } catch (error) {
        session.browserLeft = false;
        failures.push(error);
      }
      session.state = 'ended';
      session.notes.push(`${session.profile.label} session ended; the final caption buffer was captured.`);
      if (failures.length > 0) {
        throw new AggregateError(failures, `Meeting session "${sessionId}" did not leave cleanly.`);
      }
      return { found: true, session: this.snapshot(session), browserLeft: session.browserLeft };
    });
  }

  async status(sessionId: string): Promise<{
    readonly found: boolean;
    readonly session?: CanonicalMeetingSession;
  }> {
    const session = this.sessions.get(sessionId);
    if (!session) return { found: false };
    if (session.state === 'active') {
      if (session.page.isClosed()) {
        await this.finishObservedEnd(session, 'The owned meeting browser page closed.');
      } else {
        await this.flushCaptions(session);
        session.health = await this.evaluateLifecycle(session, false);
        session.participationHealth = session.participation?.refreshHealth
          ? await session.participation.refreshHealth()
          : session.participation?.health();
        if (this.participationVerified(session.participationHealth)) {
          this.realtimeVerifiedProviders.add(`${session.profile.id}:${session.mode}`);
        }
        if (session.health.meetingEnded) {
          await this.finishObservedEnd(session, `${session.profile.label} reported that the meeting ended.`);
        }
      }
    }
    return { found: true, session: this.snapshot(session) };
  }

  async transcript(
    sessionId: string,
    options: { readonly sinceIndex?: number },
  ): Promise<CanonicalMeetingTranscriptResult> {
    const session = this.sessions.get(sessionId);
    if (!session) return { found: false, droppedLines: 0, lines: [] };
    if (session.state === 'active') await this.flushCaptions(session);
    const sinceIndex = Math.max(0, Math.floor(options.sinceIndex || 0));
    return {
      found: true,
      droppedLines: session.droppedLines,
      epoch: session.epoch,
      lines: session.transcript.slice(sinceIndex),
    };
  }

  async setupProvider(
    providerId: string,
    action: MeetingSetupAction,
    mode: CanonicalMeetingMode = 'agent',
  ): Promise<CanonicalMeetingSetupResult> {
    this.assertOpen();
    const profile = meetingProviderProfile(providerId);
    const config = this.configFor(profile);
    let health: MeetingPageHealth | undefined;
    let retainedPage = false;
    if (action !== 'status') {
      const context = await this.contextFor(profile);
      const page = await context.newPage();
      try {
        await page.goto(profile.loginUrl, config.navigationTimeoutMs || 45_000);
        await this.sleep(SETUP_NAVIGATION_SETTLE_MS);
        health = await page.evaluate<MeetingPageHealth>(createMeetingLifecycleScript(profile, {
          sessionId: `setup:${this.createId()}`,
          guestName: config.guestName || 'Zavorth',
          allowMicrophone: mode !== 'transcribe',
          autoJoin: false,
        }));
        retainedPage = action === 'open-login' || health.manualAction?.code === 'login_required' ||
          health.manualAction?.code === 'captcha_required';
        if (retainedPage) this.retainedSetupPages.add(page);
        else await page.close();
      } catch (error) {
        if (!retainedPage) await page.close();
        throw error;
      }
    }
    return await this.setupResult(profile, health, mode, {
      openedLogin: action === 'open-login',
      tested: action === 'test',
      retainedPage,
    });
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const failures: unknown[] = [];
    for (const session of [...this.sessions.values()]) {
      if (session.state === 'ended' && session.browserLeft === true && !session.participation) continue;
      try {
        await this.leave(session.id);
      } catch (error) {
        failures.push(error);
      }
    }
    for (const page of this.retainedSetupPages) {
      try {
        await page.close();
      } catch (error) {
        failures.push(error);
      }
    }
    this.retainedSetupPages.clear();
    for (const pending of this.contexts.values()) {
      try {
        const context = await pending;
        await context.close();
      } catch (error) {
        failures.push(error);
      }
    }
    this.contexts.clear();
    if (failures.length > 0) throw new AggregateError(failures, 'The canonical Meeting runtime did not close cleanly.');
  }

  private async awaitAdmission(session: MeetingSessionRecord): Promise<void> {
    const config = this.configFor(session.profile);
    const deadline = Date.now() + (config.joinTimeoutMs || 90_000);
    for (;;) {
      session.health = await this.evaluateLifecycle(session, true);
      if (session.health.inCall) return;
      const manualAction = session.health.manualAction;
      if (manualAction && manualAction.code !== 'admission_required') {
        throw new MeetingRuntimeError(manualAction.code, manualAction.message);
      }
      if (session.health.meetingEnded) {
        throw new MeetingRuntimeError('meeting_ended', 'The provider reported that this meeting has ended.');
      }
      if (Date.now() >= deadline) {
        throw new MeetingRuntimeError(
          manualAction?.code || 'meeting_join_timeout',
          manualAction?.message || `${session.profile.label} did not reach a verified in-call state before the join timeout.`,
        );
      }
      await this.sleep(250);
    }
  }

  private async evaluateLifecycle(
    session: MeetingSessionRecord,
    autoJoin: boolean,
  ): Promise<MeetingPageHealth> {
    const config = this.configFor(session.profile);
    const health = await session.page.evaluate<MeetingPageHealth>(createMeetingLifecycleScript(session.profile, {
      sessionId: session.id,
      guestName: config.guestName || 'Zavorth',
      allowMicrophone: session.mode !== 'transcribe',
      autoJoin: autoJoin && config.autoJoin !== false,
      meetingUrl: session.url,
    }));
    for (const note of health.notes) {
      if (!session.notes.includes(note)) session.notes.push(note);
    }
    return health;
  }

  private captureCaption(session: MeetingSessionRecord, payload: unknown): void {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    const event = payload as Partial<MeetingCaptionEvent>;
    if (event.sessionId !== session.id || typeof event.lineId !== 'string' || typeof event.text !== 'string') return;
    if (session.health?.inCall === true && event.text.trim()) {
      this.transcriptionVerifiedProviders.add(session.profile.id);
    }
    this.appendTranscript(session, {
      ...(typeof event.at === 'string' ? { at: event.at } : {}),
      ...(typeof event.speaker === 'string' && event.speaker ? { speaker: event.speaker } : {}),
      text: event.text,
    }, event.lineId);
  }

  private appendTranscript(
    session: MeetingSessionRecord,
    line: CanonicalMeetingTranscriptLine,
    sourceId?: string,
  ): void {
    const text = line.text.trim();
    if (!text || text.length > 16_384) return;
    const id = sourceId || `${line.at || ''}:${line.speaker || ''}:${text}`;
    if (session.transcriptIds.has(id)) return;
    session.transcriptIds.add(id);
    if (session.transcript.length >= MAX_TRANSCRIPT_LINES) {
      session.transcript.shift();
      session.droppedLines += 1;
    }
    session.transcript.push({
      at: line.at || this.now().toISOString(),
      ...(line.speaker ? { speaker: line.speaker } : {}),
      text,
    });
  }

  private async flushCaptions(session: MeetingSessionRecord): Promise<void> {
    if (session.page.isClosed()) return;
    const result = await session.page.evaluate<{
      readonly errors?: readonly string[];
    }>(meetingCaptionFlushScript());
    for (const error of result.errors || []) {
      const note = `Caption bridge: ${error}`;
      if (!session.notes.includes(note)) session.notes.push(note);
    }
    await this.sleep(0);
  }

  private participationVerified(health: MeetingParticipationHealth | undefined): boolean {
    return health?.providerConnected === true && health.realtimeReady === true &&
      health.audioInputActive === true && health.audioOutputActive === true;
  }

  private snapshot(session: MeetingSessionRecord): CanonicalMeetingSession {
    return {
      id: session.id,
      state: session.state,
      notes: [...session.notes],
      ...(session.browserLeft === undefined ? {} : { browserLeft: session.browserLeft }),
      chrome: {
        browserTab: { targetId: session.page.targetId },
        health: {
          inCall: session.state === 'active' && session.health?.inCall === true,
          meetingEnded: session.health?.meetingEnded === true,
          captioning: session.health?.captioning,
          loginRequired: session.health?.loginRequired,
          microphonePermission: session.health?.microphonePermission,
          manualAction: session.health?.manualAction,
          providerConnected: session.participationHealth?.providerConnected,
          realtimeReady: session.participationHealth?.realtimeReady,
          audioInputActive: session.participationHealth?.audioInputActive,
          audioOutputActive: session.participationHealth?.audioOutputActive,
          lastError: session.participationHealth?.lastError,
          recentTranscript: session.transcript.slice(-5),
        },
      },
    };
  }

  private configFor(profile: MeetingProviderProfile): Required<
    Pick<MeetingProviderRuntimeConfig, 'profileDirectory' | 'headless' | 'guestName' | 'autoJoin' | 'navigationTimeoutMs' | 'joinTimeoutMs'>
  > & MeetingProviderRuntimeConfig {
    const configured = this.configs.get(profile.id) || {};
    return {
      ...configured,
      profileDirectory: configured.profileDirectory || path.join(
        this.options.workspacePath,
        '.zavorth',
        'meeting',
        'browser-profiles',
        profile.id,
      ),
      headless: configured.headless ?? false,
      guestName: configured.guestName || 'Zavorth',
      autoJoin: configured.autoJoin ?? true,
      navigationTimeoutMs: configured.navigationTimeoutMs || 45_000,
      joinTimeoutMs: configured.joinTimeoutMs || 90_000,
    };
  }

  private contextFor(profile: MeetingProviderProfile): Promise<MeetingBrowserContext> {
    let pending = this.contexts.get(profile.id);
    if (!pending) {
      const config = this.configFor(profile);
      pending = this.browserDriver.openPersistentContext({
        profileDirectory: config.profileDirectory,
        executablePath: config.executablePath,
        headless: config.headless,
      });
      this.contexts.set(profile.id, pending);
      pending.catch(() => {
        if (this.contexts.get(profile.id) === pending) this.contexts.delete(profile.id);
      });
    }
    return pending;
  }

  private providerIdForUrl(rawUrl: string): string {
    const host = new URL(rawUrl).hostname.toLowerCase();
    for (const providerId of ['google-meet', 'zoom-meetings', 'teams-meetings', 'slack-huddles']) {
      const profile = meetingProviderProfile(providerId);
      if (profile.hosts.some((candidate) => host === candidate || host.endsWith(`.${candidate}`))) {
        return profile.id;
      }
    }
    throw new MeetingRuntimeError('unsupported_meeting_host', `No canonical Meeting runtime supports "${host}".`);
  }

  private async setupResult(
    profile: MeetingProviderProfile,
    health: MeetingPageHealth | undefined,
    mode: CanonicalMeetingMode,
    outcome: { readonly openedLogin: boolean; readonly tested: boolean; readonly retainedPage: boolean },
  ): Promise<CanonicalMeetingSetupResult> {
    const config = this.configFor(profile);
    const observedHealth = health || [...this.sessions.values()].reverse()
      .find((session) => session.profile.id === profile.id && session.health)?.health;
    const browser = await this.browserDriver.probe({ executablePath: config.executablePath });
    const participation = {
      agent: this.participationFactory.readiness(config.realtime || {}, 'agent'),
      bidi: this.participationFactory.readiness(config.realtime || {}, 'bidi'),
    };
    const runtimeCheck: MeetingSetupCheck = {
      id: 'runtime',
      state: 'ready',
      message: 'The canonical Meeting runtime and Plugin OS adapter are installed.',
    };
    const browserCheck: MeetingSetupCheck = {
      id: 'browser',
      state: browser.available ? 'ready' : 'unavailable',
      message: browser.message,
    };
    const loginCheck: MeetingSetupCheck = {
      id: 'login',
      state: observedHealth ? (observedHealth.loginRequired ? 'configuration_required' : 'ready') : 'unknown',
      message: observedHealth
        ? observedHealth.loginRequired
          ? `Sign in to ${profile.label} in the persistent Zavorth browser profile.${profile.id === 'slack-huddles' ? ' Huddle access requires workspace membership.' : ' Guest-capable meetings can still be joined directly.'}`
          : `${profile.label} loaded without a blocking sign-in page.`
        : `Run the setup test or open ${profile.label} sign-in to verify account access.`,
    };
    const microphoneCheck: MeetingSetupCheck = {
      id: 'microphone',
      state: observedHealth?.microphonePermission === 'granted'
        ? 'ready'
        : observedHealth?.microphonePermission === 'denied'
          ? 'configuration_required'
          : 'unknown',
      message: observedHealth?.microphonePermission
        ? `Browser microphone permission is ${observedHealth.microphonePermission}. The canonical agent bridge uses an isolated synthetic track rather than physical microphone capture.`
        : 'Run an agent-mode setup test to inspect microphone permission; transcribe mode does not require it.',
    };
    const transcriptionVerified = this.transcriptionVerifiedProviders.has(profile.id);
    const transcriptionCheck: MeetingSetupCheck = {
      id: 'transcription',
      state: transcriptionVerified ? 'ready' : 'unknown',
      message: transcriptionVerified
        ? `A real ${profile.label} caption was captured in an active canonical meeting.`
        : `Join a real ${profile.label} meeting in transcribe mode to verify captions; provider home-page navigation does not verify transcription.`,
    };
    const realtimeCheckFor = (candidateMode: 'agent' | 'bidi'): MeetingSetupCheck => {
      const readiness = participation[candidateMode];
      const verified = this.realtimeVerifiedProviders.has(`${profile.id}:${candidateMode}`);
      return {
        id: readiness.code === 'audio_bridge_required' ? 'audio_bridge' : 'realtime',
        state: verified ? 'ready' : readiness.ready ? 'unknown' : 'configuration_required',
        message: verified
          ? `A real ${profile.label} ${candidateMode} session verified realtime connectivity, isolated input capture, and synthetic microphone injection.`
          : readiness.message,
      };
    };
    const realtimeCheck = realtimeCheckFor(mode === 'bidi' ? 'bidi' : 'agent');
    const common = [runtimeCheck, browserCheck, loginCheck];
    const modes: MeetingModeReadiness[] = (['transcribe', 'agent', 'bidi'] as const).map((candidateMode) => {
      const checks = candidateMode === 'transcribe'
        ? [...common, transcriptionCheck]
        : [...common, microphoneCheck, realtimeCheckFor(candidateMode)];
      return {
        mode: candidateMode,
        installationReady: browser.available,
        userReady: browser.available && loginCheck.state === 'ready' &&
          (candidateMode === 'transcribe'
            ? transcriptionVerified
            : microphoneCheck.state === 'ready' && participation[candidateMode].ready &&
              this.realtimeVerifiedProviders.has(`${profile.id}:${candidateMode}`)),
        checks,
      };
    });
    return {
      providerId: profile.id,
      providerLabel: profile.label,
      installed: true,
      installationReady: browser.available,
      userReady: modes.some((mode) => mode.userReady),
      checks: [...common, microphoneCheck, transcriptionCheck, realtimeCheck],
      modes,
      ...(outcome.openedLogin ? { openedLogin: true } : {}),
      ...(outcome.tested ? { tested: true } : {}),
      ...(outcome.retainedPage ? { retainedPage: true } : {}),
    };
  }

  private async finishObservedEnd(session: MeetingSessionRecord, reason: string): Promise<void> {
    session.state = 'ended';
    session.notes.push(reason);
    const failures: unknown[] = [];
    try {
      await this.flushCaptions(session);
    } catch (error) {
      failures.push(error);
    }
    try {
      await this.stopParticipation(session);
    } catch (error) {
      failures.push(error);
    }
    if (!session.page.isClosed()) {
      try {
        await session.page.close();
        session.browserLeft = true;
      } catch (error) {
        session.browserLeft = false;
        failures.push(error);
      }
    } else {
      session.browserLeft = true;
    }
    if (failures.length > 0) {
      throw new AggregateError(failures, `Meeting session "${session.id}" did not finish cleanly.`);
    }
  }

  private async stopParticipation(session: MeetingSessionRecord): Promise<void> {
    const participation = session.participation;
    if (!participation) return;
    const lastError = session.participationHealth?.lastError;
    try {
      await participation.stop();
    } finally {
      session.participation = undefined;
      session.participationHealth = {
        providerConnected: false,
        realtimeReady: false,
        audioInputActive: false,
        audioOutputActive: false,
        ...(lastError ? { lastError } : {}),
      };
    }
  }

  private async cleanupFailedSession(session: MeetingSessionRecord): Promise<void> {
    const failures: unknown[] = [];
    try {
      await this.stopParticipation(session);
    } catch (error) {
      failures.push(error);
    }
    try {
      await session.page.close();
    } catch (error) {
      failures.push(error);
    }
    if (failures.length > 0) {
      session.notes.push(`Failed-join cleanup reported ${failures.length} cleanup error(s).`);
    }
  }

  private assertOpen(): void {
    if (this.closed) throw new MeetingRuntimeError('meeting_runtime_closed', 'The canonical Meeting runtime is closed.');
  }

  private async enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(key) || Promise.resolve();
    const run = previous.then(task, task);
    const settled = run.then(() => undefined, () => undefined);
    this.locks.set(key, settled);
    try {
      return await run;
    } finally {
      if (this.locks.get(key) === settled) this.locks.delete(key);
    }
  }
}
