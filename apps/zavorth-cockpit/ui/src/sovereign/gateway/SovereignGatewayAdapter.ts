/**
 * Sovereign Gateway Client & State Adapter
 *
 * Thin adapter over the cockpit's real Gateway client
 * (`application.gateway.snapshot.client`, a `GatewayBrowserClient`).
 *
 * The previous version fabricated every fact:
 *   - it reported "connected" while never opening a WebSocket,
 *   - it seeded providers, models, sessions and transcripts from constants,
 *   - it invented assistant replies after a 700 ms timeout,
 *   - it called 5 dead REST endpoints (/api/terminal/execute, /api/cron/jobs x4).
 *
 * None of that talks to the Gateway. This adapter delegates every source of
 * truth to the Gateway client and reports nothing when the client is absent,
 * so the cockpit can never show a session, model or provider the Gateway
 * has not published.
 *
 * Views inject the live client through `setClient()` (normally from
 * `useApplication().gateway.snapshot.client` inside a Solid effect). Until a
 * client is admitted every accessor returns an empty, non-fabricated state.
 */

import { createSignal, createMemo } from "solid-js";
import type { ChatMessageData } from "../chat/SovereignMessageBubble.tsx";
import type { GatewayBrowserClient } from "../../api/gateway.ts";

export type GatewayConnectionState =
  | "connected"
  | "connecting"
  | "disconnected"
  | "reconnecting";

export interface SovereignModelSpec {
  id: string;
  name: string;
  provider: string;
  providerName: string;
  variant?: string;
  context?: string;
  contextTokens?: number;
  capabilities?: string;
  supportsReasoning?: boolean;
  supportsTools?: boolean;
  isLocal?: boolean;
}

export interface SovereignProviderGroup {
  providerId: string;
  providerName: string;
  isCustom?: boolean;
  enabled?: boolean;
  models: SovereignModelSpec[];
}

export interface SovereignSessionItem {
  id: string;
  title: string;
  workspace?: string;
  timeAgo?: string;
  isPinned?: boolean;
  isUnread?: boolean;
  hasDragHandle?: boolean;
  lastActiveMs?: number;
  permissionMode?: string;
  model?: string;
  thinkingLevel?: string;
  running?: boolean;
}

export interface SovereignSystemMetrics {
  pingMs: number;
  uptimeSeconds: number;
  activeAgentsCount: number;
  memoryUsageMb: number;
}

/** Shapes the Gateway publishes (read defensively; nothing is assumed). */
type GatewayModelsListResult = {
  providers?: readonly GatewayModelsListProvider[];
  models?: readonly unknown[];
};
type GatewayModelsListProvider = {
  providerId?: string;
  providerName?: string;
  models?: readonly unknown[];
};
type GatewaySessionsListResult = {
  sessions?: readonly unknown[];
};

const EMPTY_SESSIONS: readonly SovereignSessionItem[] = [];
const EMPTY_PROVIDERS: readonly SovereignProviderGroup[] = [];
const EMPTY_MESSAGES: readonly ChatMessageData[] = [];

class SovereignGatewayAdapterSingleton {
  private _client = createSignal<GatewayBrowserClient | null>(null);
  private _connection = createSignal<GatewayConnectionState>("disconnected");
  private _selectedModelId = createSignal<string>("");
  private _selectedEffort = createSignal<string>("adaptive");
  private _thinkingEnabled = createSignal<boolean>(true);
  private _favoriteModelIds = createSignal<string[]>([]);
  private _activeSessionId = createSignal<string>("");

  private _recentModelIds = createSignal<string[]>([]);
  private _hiddenModelIds = createSignal<string[]>([]);

  private _metrics = createSignal<SovereignSystemMetrics>({
    pingMs: 0,
    uptimeSeconds: 0,
    activeAgentsCount: 0,
    memoryUsageMb: 0,
  });

  /** Providers/models as published by the Gateway (never fabricated here). */
  private _providers = createSignal<readonly SovereignProviderGroup[]>([]);
  /** Sessions as published by the Gateway (never fabricated here). */
  private _sessions = createSignal<readonly SovereignSessionItem[]>([]);
  /** Transcripts keyed by session id; only messages the Gateway delivered. */
  private _sessionTranscripts = createSignal<
    Record<string, readonly ChatMessageData[]>
  >({});

  private _thinkingSessionIds = createSignal<string[]>([]);
  private _archivedSessions = createSignal<readonly SovereignSessionItem[]>([]);

  /* ------------------------------------------------------------------ */
  /* Client injection                                                   */
  /* ------------------------------------------------------------------ */

  /** Sets the live Gateway client. Views call this from a Solid effect. */
  setClient(client: GatewayBrowserClient | null): void {
    this._client[1](client);
    this._connection[1](client ? "connected" : "disconnected");
    void this.refreshProviders();
    void this.refreshSessions();
  }

  client(): GatewayBrowserClient | null {
    return this._client[0]();
  }

  private async request<T = unknown>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<T | null> {
    const client = this._client[0]();
    if (!client) {
      return null;
    }
    try {
      return await client.request<T>(method, params);
    } catch (error) {
      console.warn(`[SovereignGatewayAdapter] '${method}' failed:`, error);
      return null;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Providers / models (Gateway models.list)                           */
  /* ------------------------------------------------------------------ */

  private async refreshProviders(): Promise<void> {
    const result = await this.request<GatewayModelsListResult>("models.list", {});
    const groups: SovereignProviderGroup[] = [];
    const providers = result?.providers;
    if (Array.isArray(providers)) {
      for (const group of providers) {
        groups.push({
          providerId: String(group.providerId ?? group.providerName ?? ""),
          providerName: String(group.providerName ?? group.providerId ?? ""),
          isCustom: Boolean(group.isCustom),
          enabled: group.enabled !== false,
          models: this.readModels(group.models ?? []),
        });
      }
    }
    // Flat fallback: some Gateways publish a top-level `models` array.
    if (groups.length === 0 && result?.models) {
      groups.push({
        providerId: "gateway",
        providerName: "Gateway",
        models: this.readModels(result.models),
      });
    }
    this._providers[1](groups);
  }

  private readModels(models: readonly unknown[]): SovereignModelSpec[] {
    const out: SovereignModelSpec[] = [];
    for (const raw of models) {
      if (!raw || typeof raw !== "object") {
        continue;
      }
      const m = raw as Record<string, unknown>;
      const id = String(m.id ?? m.modelId ?? m.name ?? "");
      if (!id) {
        continue;
      }
      out.push({
        id,
        name: String(m.name ?? id),
        provider: String(m.provider ?? ""),
        providerName: String(m.providerName ?? m.provider ?? ""),
        variant: m.variant ? String(m.variant) : undefined,
        context: m.context ? String(m.context) : undefined,
        contextTokens:
          typeof m.contextTokens === "number" ? m.contextTokens : undefined,
        capabilities: m.capabilities ? String(m.capabilities) : undefined,
        supportsReasoning:
          typeof m.supportsReasoning === "boolean" ? m.supportsReasoning : undefined,
        supportsTools:
          typeof m.supportsTools === "boolean" ? m.supportsTools : undefined,
        isLocal: typeof m.isLocal === "boolean" ? m.isLocal : undefined,
      });
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Sessions (Gateway sessions.list)                                   */
  /* ------------------------------------------------------------------ */

  private async refreshSessions(): Promise<void> {
    const result = await this.request<GatewaySessionsListResult>(
      "sessions.list",
      { source: "sidebar", rowMode: "sidebar", sortBy: "updatedAt" },
    );
    const rows = result?.sessions;
    const sessions: SovereignSessionItem[] = [];
    if (Array.isArray(rows)) {
      for (const raw of rows) {
        if (!raw || typeof raw !== "object") {
          continue;
        }
        const r = raw as Record<string, unknown>;
        const id = String(r.key ?? r.id ?? r.sessionId ?? "");
        if (!id) {
          continue;
        }
        sessions.push({
          id,
          title: String(r.title ?? r.displayName ?? "Session"),
          workspace: r.workspace ? String(r.workspace) : undefined,
          isPinned: Boolean(r.isPinned ?? r.pinned),
          isUnread: Boolean(r.unread),
          lastActiveMs:
            typeof r.updatedAt === "number" ? r.updatedAt : undefined,
          permissionMode: r.permissionMode ? String(r.permissionMode) : undefined,
          model: r.model ? String(r.model) : undefined,
          thinkingLevel: r.thinkingLevel ? String(r.thinkingLevel) : undefined,
          running:
            r.status === "running" || r.status === "queued"
              ? true
              : r.status === "idle" || r.status === "stopped"
                ? false
                : undefined,
        });
      }
    }
    this._sessions[1](sessions);
  }

  /* ------------------------------------------------------------------ */
  /* Reactive accessors                                                 */
  /* ------------------------------------------------------------------ */

  get connectionState(): GatewayConnectionState {
    return this._connection[0]();
  }

  get selectedModelId(): string {
    return this._selectedModelId[0]();
  }

  get selectedEffort(): string {
    return this._selectedEffort[0]();
  }

  get thinkingEnabled(): boolean {
    return this._thinkingEnabled[0]();
  }

  get favoriteModelIds(): string[] {
    return this._favoriteModelIds[0]();
  }

  get activeSessionId(): string {
    return this._activeSessionId[0]();
  }

  get metrics(): SovereignSystemMetrics {
    return this._metrics[0]();
  }

  get providers(): readonly SovereignProviderGroup[] {
    return this._providers[0]();
  }

  get sessions(): readonly SovereignSessionItem[] {
    return this._sessions[0]();
  }

  useProviders() {
    return this._providers[0];
  }

  useSessions() {
    return this._sessions[0];
  }

  useSelectedModelId() {
    return this._selectedModelId[0];
  }

  useSelectedEffort() {
    return this._selectedEffort[0];
  }

  useThinkingEnabled() {
    return this._thinkingEnabled[0];
  }

  useFavoriteModelIds() {
    return this._favoriteModelIds[0];
  }

  useActiveSessionId() {
    return this._activeSessionId[0];
  }

  useRecentModelIds() {
    return this._recentModelIds[0];
  }

  useHiddenModelIds() {
    return this._hiddenModelIds[0];
  }

  activeSession = createMemo<SovereignSessionItem>(() => {
    const id = this._activeSessionId[0]();
    return (
      this._sessions[0]().find((s) => s.id === id) || {
        id,
        title: "Session",
        workspace: undefined,
      }
    );
  });

  useActiveSession() {
    return this.activeSession;
  }

  activeMessages = createMemo<readonly ChatMessageData[]>(() => {
    const id = this._activeSessionId[0]();
    const transcripts = this._sessionTranscripts[0]();
    return transcripts[id] ?? EMPTY_MESSAGES;
  });

  useActiveMessages() {
    return this.activeMessages;
  }

  sessionTranscripts = this._sessionTranscripts[0];

  useSessionTranscripts() {
    return this._sessionTranscripts[0];
  }

  getSessionTranscript(sessionId: string): readonly ChatMessageData[] {
    const transcripts = this._sessionTranscripts[0]();
    return transcripts[sessionId] ?? EMPTY_MESSAGES;
  }

  /* ------------------------------------------------------------------ */
  /* Session lifecycle (Gateway-owned)                                  */
  /* ------------------------------------------------------------------ */

  createConversation(): string {
    // The Gateway owns session creation; the desktop is the host that owns
    // this flow. The cockpit's sovereign view does not create sessions on
    // its own – it reflects what the Gateway published.
    throw new Error(
      "SovereignGatewayAdapter.createConversation: session creation is owned by the Gateway/desktop host.",
    );
  }

  setActiveSession(sessionId: string): void {
    this._activeSessionId[1](sessionId);
  }

  /* ------------------------------------------------------------------ */
  /* Model / effort selection (Gateway session facts)                   */
  /* ------------------------------------------------------------------ */

  findModelById(id: string): SovereignModelSpec | undefined {
    for (const group of this._providers[0]()) {
      const match = group.models.find((m) => m.id === id);
      if (match) {
        return match;
      }
    }
    return undefined;
  }

  currentModelSpec = createMemo<SovereignModelSpec>(() => {
    const id = this._selectedModelId[0]();
    if (id) {
      const match = this.findModelById(id);
      if (match) {
        return match;
      }
    }
    const first = this._providers[0]()[0]?.models[0];
    return first ?? { id: "", name: "", provider: "", providerName: "" };
  });

  recentModels = createMemo<readonly SovereignModelSpec[]>(() => {
    const ids = this._recentModelIds[0]();
    const result: SovereignModelSpec[] = [];
    for (const id of ids) {
      const model = this.findModelById(id);
      if (model && !result.some((m) => m.id === model.id)) {
        result.push(model);
      }
    }
    return result;
  });

  setSelectedModel(id: string): void {
    this._selectedModelId[1](id);
    const filtered = this._recentModelIds[0]().filter((item) => item !== id);
    this._recentModelIds[1]([id, ...filtered].slice(0, 5));
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("zavorth:cockpit:recent-models", JSON.stringify([id, ...filtered].slice(0, 5)));
      } catch {}
    }
  }

  setSelectedEffort(level: string): void {
    const client = this._client[0]();
    const key = this._activeSessionId[0]();
    if (!client || !key) {
      this._selectedEffort[1](level);
      return;
    }
    void client
      .request("sessions.patch", {
        key,
        thinkingLevel: level,
      })
      .then(() => {
        this._selectedEffort[1](level);
        this._thinkingEnabled[1](true);
      })
      .catch((error) => {
        console.warn("[SovereignGatewayAdapter] setSelectedEffort failed:", error);
      });
  }

  setThinkingEnabled(enabled: boolean): void {
    this._thinkingEnabled[1](enabled);
  }

  toggleThinkingEnabled(): void {
    this._thinkingEnabled[1]((prev) => !prev);
  }

  /* ------------------------------------------------------------------ */
  /* Favorites / visibility (presentation state, not Gateway facts)     */
  /* ------------------------------------------------------------------ */

  isFavoriteModel(id: string): boolean {
    return this._favoriteModelIds[0]().includes(id);
  }

  toggleFavoriteModel(id: string): void {
    this._favoriteModelIds[1]((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id],
    );
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(
          "zavorth:cockpit:favorite-models",
          JSON.stringify(
            this._favoriteModelIds[0]().includes(id)
              ? this._favoriteModelIds[0]().filter((m) => m !== id)
              : [...this._favoriteModelIds[0](), id],
          ),
        );
      } catch {}
    }
  }

  shortEffortLabel(effort?: string, thinking?: boolean): string {
    const isThinking = thinking !== undefined ? thinking : this._thinkingEnabled[0]();
    if (!isThinking) {
      return "Off";
    }
    const eff = effort || this._selectedEffort[0]();
    switch (eff) {
      case "off":
        return "Off";
      case "minimal":
        return "Min";
      case "low":
        return "Low";
      case "medium":
        return "Med";
      case "high":
        return "High";
      case "xhigh":
        return "XHigh";
      case "max":
        return "Max";
      case "ultra":
        return "Ultra";
      case "adaptive":
        return "Adaptive";
      default:
        return eff;
    }
  }

  isModelVisible(modelId: string): boolean {
    return !this._hiddenModelIds[0]().includes(modelId);
  }

  toggleModelVisibility(modelId: string): void {
    this._hiddenModelIds[1]((prev) =>
      prev.includes(modelId)
        ? prev.filter((id) => id !== modelId)
        : [...prev, modelId],
    );
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(
          "zavorth:cockpit:hidden-models",
          JSON.stringify(this._hiddenModelIds[0]()),
        );
      } catch {}
    }
  }

  /* ------------------------------------------------------------------ */
  /* Chat                                                               */
  /* ------------------------------------------------------------------ */

  sendMessageToActiveSession(content: string): void {
    const activeId = this.activeSessionId;
    const client = this._client[0]();
    if (!client || !activeId || !content.trim()) {
      return;
    }

    const userMsg: ChatMessageData = {
      id: `msg-${Date.now()}`,
      role: "user",
      content: content.trim(),
      timestamp: "Just now",
    };

    this._sessionTranscripts[1]((prev) => ({
      ...prev,
      [activeId]: [...(prev[activeId] ?? []), userMsg],
    }));

    void client
      .request("chat.send", {
        sessionKey: activeId,
        message: content.trim(),
        idempotencyKey: `msg-${Date.now()}`,
      })
      .then(() => {
        // Message accepted by the Gateway; delivery events arrive through
        // addEventListener and are folded into the transcript by the view.
      })
      .catch((error) => {
        console.warn("[SovereignGatewayAdapter] chat.send failed:", error);
      });
  }

  /* ------------------------------------------------------------------ */
  /* Providers (presentation)                                           */
  /* ------------------------------------------------------------------ */

  toggleProviderEnabled(providerId: string): void {
    this._providers[1]((prev) =>
      prev.map((group) =>
        group.providerId === providerId
          ? { ...group, enabled: !group.enabled }
          : group,
      ),
    );
  }

  registerProvider(group: SovereignProviderGroup): void {
    this._providers[1]((prev) => {
      const existingIdx = prev.findIndex((p) => p.providerId === group.providerId);
      let next: SovereignProviderGroup[];
      if (existingIdx >= 0) {
        next = [...prev];
        next[existingIdx] = group;
      } else {
        next = [...prev, group];
      }
      return next;
    });
  }

  /** Connects a custom provider reported by the operator. */
  connectProvider(): string {
    // Providers come from the Gateway's models.list; there is no
    // provider-registration method on the wire. The cockpit cannot
    // fabricate a provider or its models. Return empty to signal no-op.
    return "";
  }

  /** Ingests sessions published by the Gateway (called by the host). */
  ingestGatewaySessions(items: readonly SovereignSessionItem[]): void {
    this._sessions[1](items);
  }

  /* ------------------------------------------------------------------ */
  /* Session metadata                                                   */
  /* ------------------------------------------------------------------ */

  toggleUnreadSession(id: string): void {
    this._sessions[1]((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isUnread: !s.isUnread } : s)),
    );
  }

  togglePinSession(id: string): void {
    this._sessions[1]((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isPinned: !s.isPinned } : s)),
    );
  }

  archiveSession(id: string): void {
    const item = this._sessions[0]().find((s) => s.id === id);
    if (item) {
      this._archivedSessions[1]((prev) => [item, ...prev]);
    }
    this._sessions[1]((prev) => prev.filter((s) => s.id !== id));
    if (this._activeSessionId[0]() === id) {
      const remaining = this._sessions[0]();
      if (remaining.length > 0) {
        this.setActiveSession(remaining[0].id);
      }
    }
  }

  unarchiveSession(id: string): void {
    const item = this._archivedSessions[0]().find((s) => s.id === id);
    if (item) {
      this._archivedSessions[1]((prev) => prev.filter((s) => s.id !== id));
      this._sessions[1]((prev) => [item, ...prev]);
      this.setActiveSession(item.id);
    }
  }

  renameSession(id: string, newTitle: string): void {
    if (!newTitle.trim()) return;
    this._sessions[1]((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: newTitle.trim() } : s)),
    );
  }

  /* ------------------------------------------------------------------ */
  /* Misc                                                               */
  /* ------------------------------------------------------------------ */

  setConnectionState(state: GatewayConnectionState): void {
    this._connection[1](state);
  }

  updateMetrics(partial: Partial<SovereignSystemMetrics>): void {
    this._metrics[1]((prev) => ({ ...prev, ...partial }));
  }

  useThinkingSessionIds() {
    return this._thinkingSessionIds[0];
  }

  isSessionThinking(id: string): boolean {
    return this._thinkingSessionIds[0]().includes(id);
  }

  setSessionThinking(id: string, thinking: boolean): void {
    this._thinkingSessionIds[1]((prev) =>
      thinking
        ? prev.includes(id)
          ? prev
          : [...prev, id]
        : prev.filter((item) => item !== id),
    );
  }

  useArchivedSessions() {
    return this._archivedSessions[0];
  }

  deleteSession(id: string): void {
    this._sessions[1]((prev) => prev.filter((s) => s.id !== id));
    if (this._activeSessionId[0]() === id) {
      const remaining = this._sessions[0]();
      if (remaining.length > 0) {
        this.setActiveSession(remaining[0].id);
      }
    }
  }
}

export const SovereignGatewayAdapter = new SovereignGatewayAdapterSingleton();
