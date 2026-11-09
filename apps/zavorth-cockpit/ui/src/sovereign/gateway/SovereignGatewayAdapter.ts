/**
 * Sovereign Gateway Client & State Adapter
 * Clean-room DDD Infrastructure Layer:
 * Connects to OpenClaw / Zavorth Gateway RPC for dynamic model catalogs,
 * active provider rosters, session trees, recent models tracking, and live runtime telemetries.
 */

import { createSignal, createMemo } from "solid-js";

export type GatewayConnectionState = "connected" | "connecting" | "disconnected" | "reconnecting";

export interface SovereignModelSpec {
  id: string;
  name: string;
  provider: string;
  providerName: string;
  variant?: string;
  context: string;
  contextTokens: number;
  capabilities: string;
  supportsReasoning: boolean;
  supportsTools: boolean;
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
  workspace: string;
  timeAgo?: string;
  isPinned?: boolean;
  hasDragHandle?: boolean;
  lastActiveMs?: number;
}

export interface SovereignSystemMetrics {
  pingMs: number;
  uptimeSeconds: number;
  activeAgentsCount: number;
  memoryUsageMb: number;
}

const RECENT_KEY = "zavorth:cockpit:recent-models";
const HIDDEN_KEY = "zavorth:cockpit:hidden-models";

function loadSavedRecent(): string[] {
  if (typeof window === "undefined") return ["gemini-2.5-pro", "claude-3-7-sonnet", "gpt-4o"];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return ["gemini-2.5-pro", "claude-3-7-sonnet", "gpt-4o"];
}

function loadSavedHidden(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HIDDEN_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

class SovereignGatewayAdapterSingleton {
  private _connection = createSignal<GatewayConnectionState>("connected");
  private _selectedModelId = createSignal<string>("gemini-2.5-pro");
  private _selectedEffort = createSignal<string>("High");
  private _activeSessionId = createSignal<string>("s-active");

  private _recentModelIds = createSignal<string[]>(loadSavedRecent());
  private _hiddenModelIds = createSignal<string[]>(loadSavedHidden());

  private _metrics = createSignal<SovereignSystemMetrics>({
    pingMs: 12,
    uptimeSeconds: 15420,
    activeAgentsCount: 3,
    memoryUsageMb: 84.2,
  });

  // Dynamic Provider & Model Registry (Populated dynamically via Gateway models.list RPC)
  private _providers = createSignal<SovereignProviderGroup[]>([
    {
      providerId: "google-deepmind",
      providerName: "Google DeepMind",
      enabled: true,
      models: [
        {
          id: "gemini-2.5-pro",
          name: "Gemini 2.5 Pro",
          provider: "google",
          providerName: "Google DeepMind",
          variant: "Padrão",
          context: "2M context",
          contextTokens: 2097152,
          capabilities: "Reasoning, Vision e Tools",
          supportsReasoning: true,
          supportsTools: true,
        },
        {
          id: "gemini-2.5-flash",
          name: "Gemini 2.5 Flash",
          provider: "google",
          providerName: "Google DeepMind",
          variant: "Padrão",
          context: "1M context",
          contextTokens: 1048576,
          capabilities: "Fast Multimodal e Tools",
          supportsReasoning: false,
          supportsTools: true,
        },
        {
          id: "gemini-2.0-flash-thinking",
          name: "Gemini 2.0 Flash Thinking",
          provider: "google",
          providerName: "Google DeepMind",
          variant: "High",
          context: "1M context",
          contextTokens: 1048576,
          capabilities: "Full Reasoning e Code",
          supportsReasoning: true,
          supportsTools: true,
        },
      ],
    },
    {
      providerId: "anthropic",
      providerName: "Anthropic",
      enabled: true,
      models: [
        {
          id: "claude-3-7-sonnet",
          name: "Claude 3.7 Sonnet",
          provider: "anthropic",
          providerName: "Anthropic",
          variant: "Padrão",
          context: "200 mil context",
          contextTokens: 200000,
          capabilities: "Hybrid Reasoning e Code",
          supportsReasoning: true,
          supportsTools: true,
        },
        {
          id: "claude-3-5-sonnet",
          name: "Claude 3.5 Sonnet",
          provider: "anthropic",
          providerName: "Anthropic",
          variant: "Padrão",
          context: "200 mil context",
          contextTokens: 200000,
          capabilities: "Text e Tools",
          supportsReasoning: false,
          supportsTools: true,
        },
        {
          id: "claude-3-5-haiku",
          name: "Claude 3.5 Haiku",
          provider: "anthropic",
          providerName: "Anthropic",
          variant: "Padrão",
          context: "200 mil context",
          contextTokens: 200000,
          capabilities: "Fast Text e Code",
          supportsReasoning: false,
          supportsTools: true,
        },
      ],
    },
    {
      providerId: "openai",
      providerName: "OpenAI",
      enabled: true,
      models: [
        {
          id: "gpt-4o",
          name: "GPT-4o",
          provider: "openai",
          providerName: "OpenAI",
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 128000,
          capabilities: "Multimodal e Tools",
          supportsReasoning: false,
          supportsTools: true,
        },
        {
          id: "o3-mini",
          name: "o3-mini",
          provider: "openai",
          providerName: "OpenAI",
          variant: "High",
          context: "200 mil context",
          contextTokens: 200000,
          capabilities: "STEM Reasoning",
          supportsReasoning: true,
          supportsTools: true,
        },
        {
          id: "o1",
          name: "o1",
          provider: "openai",
          providerName: "OpenAI",
          variant: "Max",
          context: "200 mil context",
          contextTokens: 200000,
          capabilities: "Deep Reasoning",
          supportsReasoning: true,
          supportsTools: true,
        },
      ],
    },
    {
      providerId: "opencode-local",
      providerName: "Local & Open Weights",
      enabled: true,
      models: [
        {
          id: "deepseek-r1-671b",
          name: "DeepSeek R1 (671B)",
          provider: "opencode",
          providerName: "Open Weights",
          variant: "High",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "Full Reasoning e Code",
          supportsReasoning: true,
          supportsTools: true,
        },
        {
          id: "deepseek-v3",
          name: "DeepSeek V3",
          provider: "opencode",
          providerName: "Open Weights",
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "General Intelligence e Code",
          supportsReasoning: false,
          supportsTools: true,
        },
        {
          id: "zavorth-sovereign-32b",
          name: "Zavorth Sovereign 32B",
          provider: "zavorth",
          providerName: "Sovereign GGUF",
          variant: "Padrão",
          context: "64 mil context",
          contextTokens: 65536,
          capabilities: "Local Offline Sovereign Guard",
          supportsReasoning: false,
          supportsTools: true,
          isLocal: true,
        },
      ],
    },
  ]);

  // Dynamic Session Roster (Populated dynamically via Gateway sessions.list RPC)
  private _sessions = createSignal<SovereignSessionItem[]>([
    {
      id: "pin-1",
      title: "Searching GitHub Repositorie...",
      workspace: "DEV WORKSPACE",
      timeAgo: "6d",
      isPinned: true,
    },
    {
      id: "pin-2",
      title: "Solução Erro Conexão Rust...",
      workspace: "DEV WORKSPACE",
      timeAgo: "2mo",
      isPinned: true,
    },
    {
      id: "s-active",
      title: "Zavorth Cockpit Ontologi...",
      workspace: "DEV WORKSPACE",
      hasDragHandle: true,
    },
    {
      id: "s-todo",
      title: "FALTA FAZER",
      workspace: "DEV WORKSPACE",
      hasDragHandle: true,
    },
    {
      id: "s-hermes",
      title: "Hermes Agent Vs Zavorth ...",
      workspace: "DEV WORKSPACE",
      timeAgo: "4h",
    },
    {
      id: "s-arch",
      title: "Arquitetura do Transactio...",
      workspace: "DEV WORKSPACE",
      timeAgo: "1d",
    },
    {
      id: "s-fin",
      title: "FINALIZADO EM TESE",
      workspace: "DEV WORKSPACE",
      timeAgo: "2d",
    },
    {
      id: "s-studio",
      title: "Zavorth Studio Canvas R...",
      workspace: "DEV WORKSPACE",
      timeAgo: "23d",
    },
    {
      id: "s-forensic",
      title: "Forense CopilotKit E Her...",
      workspace: "DEV WORKSPACE",
      timeAgo: "30d",
    },
    {
      id: "s-plan",
      title: "Resumo Do Plano Zavorth",
      workspace: "DEV WORKSPACE",
      timeAgo: "1mo",
    },
    {
      id: "s-mascot",
      title: "Zavorth Mascot Code Re...",
      workspace: "DEV WORKSPACE",
      timeAgo: "1mo",
    },
    {
      id: "s-forensic-2",
      title: "Auditoria Forense De Có...",
      workspace: "DEV WORKSPACE",
      timeAgo: "1mo",
    },
    {
      id: "s-forensic-3",
      title: "Auditoria Forense De Có...",
      workspace: "DEV WORKSPACE",
      timeAgo: "1mo",
    },
    {
      id: "s-vault",
      title: "Persistent Grant Vault Im...",
      workspace: "DEV WORKSPACE",
      timeAgo: "1mo",
    },
    {
      id: "s-tasks",
      title: "Resumo De Tarefas Zavo...",
      workspace: "DEV WORKSPACE",
      timeAgo: "1mo",
    },
    {
      id: "s-impl",
      title: "Criar Plano de Implemen...",
      workspace: "DEV WORKSPACE",
      timeAgo: "1mo",
    },
  ]);

  get connectionState(): GatewayConnectionState {
    return this._connection[0]();
  }

  get selectedModelId(): string {
    return this._selectedModelId[0]();
  }

  get selectedEffort(): string {
    return this._selectedEffort[0]();
  }

  get activeSessionId(): string {
    return this._activeSessionId[0]();
  }

  get metrics(): SovereignSystemMetrics {
    return this._metrics[0]();
  }

  get providers(): SovereignProviderGroup[] {
    return this._providers[0]();
  }

  get sessions(): SovereignSessionItem[] {
    return this._sessions[0]();
  }

  // Reactive accessors for components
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

  useActiveSessionId() {
    return this._activeSessionId[0];
  }

  useRecentModelIds() {
    return this._recentModelIds[0];
  }

  useHiddenModelIds() {
    return this._hiddenModelIds[0];
  }

  // Find a model by ID across all providers
  findModelById(id: string): SovereignModelSpec | undefined {
    for (const group of this._providers[0]()) {
      const match = group.models.find((m) => m.id === id);
      if (match) return match;
    }
    return undefined;
  }

  // Current selected model spec memo
  currentModelSpec = createMemo<SovereignModelSpec>(() => {
    const id = this._selectedModelId[0]();
    const match = this.findModelById(id);
    if (match) return match;
    return this._providers[0]()[0].models[0];
  });

  // Recent models memo (real SovereignModelSpec array with correct provider)
  recentModels = createMemo<SovereignModelSpec[]>(() => {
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

  // Mutators
  setSelectedModel(id: string) {
    this._selectedModelId[1](id);
    // Push to recent models list (capped at 5)
    this._recentModelIds[1]((prev) => {
      const filtered = prev.filter((item) => item !== id);
      const next = [id, ...filtered].slice(0, 5);
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(RECENT_KEY, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  }

  setSelectedEffort(effort: string) {
    this._selectedEffort[1](effort);
  }

  setActiveSession(sessionId: string) {
    this._activeSessionId[1](sessionId);
  }

  setConnectionState(state: GatewayConnectionState) {
    this._connection[1](state);
  }

  updateMetrics(partial: Partial<SovereignSystemMetrics>) {
    this._metrics[1]((prev) => ({ ...prev, ...partial }));
  }

  toggleModelVisibility(modelId: string) {
    this._hiddenModelIds[1]((prev) => {
      const next = prev.includes(modelId)
        ? prev.filter((id) => id !== modelId)
        : [...prev, modelId];
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(HIDDEN_KEY, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  }

  isModelVisible(modelId: string): boolean {
    return !this._hiddenModelIds[0]().includes(modelId);
  }

  toggleProviderEnabled(providerId: string) {
    this._providers[1]((prev) =>
      prev.map((group) =>
        group.providerId === providerId
          ? { ...group, enabled: !group.enabled }
          : group
      )
    );
  }

  /**
   * Dynamically add or update a provider from user action or backend discovery
   */
  registerProvider(group: SovereignProviderGroup) {
    this._providers[1]((prev) => {
      const existingIdx = prev.findIndex((p) => p.providerId === group.providerId);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = group;
        return next;
      }
      return [...prev, group];
    });
  }

  /**
   * Dynamically ingest sessions fetched from OpenClaw/Zavorth Gateway RPC
   */
  ingestGatewaySessions(items: SovereignSessionItem[]) {
    this._sessions[1](items);
  }
}

export const SovereignGatewayAdapter = new SovereignGatewayAdapterSingleton();
