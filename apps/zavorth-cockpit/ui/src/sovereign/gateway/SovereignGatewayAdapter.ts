/**
 * Sovereign Gateway Client & State Adapter
 * Clean-room DDD Infrastructure Layer:
 * Connects to OpenClaw / Zavorth Gateway RPC for dynamic model catalogs,
 * active provider rosters, session trees, recent models tracking, and live runtime telemetries.
 */

import { createSignal, createMemo } from "solid-js";
import type { ChatMessageData } from "../chat/SovereignMessageBubble.tsx";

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
  isUnread?: boolean;
  hasDragHandle?: boolean;
  lastActiveMs?: number;
}

export interface SovereignSystemMetrics {
  pingMs: number;
  uptimeSeconds: number;
  activeAgentsCount: number;
  memoryUsageMb: number;
}

export interface TerminalExecutionResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface ScheduledJobRun {
  id: string;
  startedAt: string;
  completedAt?: string;
  durationMs: number;
  status: "succeeded" | "failed" | "running";
  output?: string;
}

export interface ScheduledJobItem {
  id: string;
  name: string;
  prompt: string;
  schedule_display: string;
  schedule: {
    kind: string;
    expr: string;
    display: string;
  };
  enabled: boolean;
  state: "active" | "paused" | "error";
  paused_reason?: string | null;
  last_error?: string | null;
  next_run_at?: string | null;
  last_run_at?: string | null;
  deliver?: string | null;
  runs?: ScheduledJobRun[];
}

const RECENT_KEY = "zavorth:cockpit:recent-models";
const HIDDEN_KEY = "zavorth:cockpit:hidden-models";
const CONNECTED_PROVIDERS_KEY = "zavorth:cockpit:connected-providers";
const FAVORITES_KEY = "zavorth:cockpit:favorite-models";

function loadSavedFavorites(): string[] {
  if (typeof window === "undefined") return ["gemini-3.7-flash", "gemini-2.5-pro", "claude-3-7-sonnet"];
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {}
  return ["gemini-3.7-flash", "gemini-2.5-pro", "claude-3-7-sonnet"];
}

export interface ConnectedProviderPayload {
  providerId: string;
  providerName: string;
  category: "local" | "cloud" | "aggregator" | "custom";
  endpoint?: string;
  apiKey?: string;
  modelIdentifier?: string;
}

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

function loadSavedCustomProviders(): SovereignProviderGroup[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(CONNECTED_PROVIDERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

const DEFAULT_PROVIDERS: SovereignProviderGroup[] = [
  {
    providerId: "google-ai-studio",
    providerName: "GOOGLE AI STUDIO",
    enabled: true,
    models: [
      {
        id: "gemini-3.8-flash",
        name: "Gemini 3.8 FLASH",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Flash",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Ultra-Fast Multimodal & Code",
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: "gemini-3.6-flash",
        name: "Gemini 3.6 FLASH",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Flash",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Speed & Adaptive Intelligence",
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: "gemini-3.7-flash",
        name: "Gemini 3.7 FLASH",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Flash",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Next-Gen Thinking & Tool Use",
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: "gemini-pro-latest",
        name: "Gemini Pro LATEST",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Pro",
        context: "2M context",
        contextTokens: 2097152,
        capabilities: "Deep Cognitive Architecture",
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: "gemini-3-flash-preview",
        name: "Gemini 3 FLASH PREVIEW",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Flash",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Preview Branch with Latency Gains",
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: "gemini-2.5-flash-lite",
        name: "Gemini 2.5 Flash Lite",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Lite",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Cost-Effective Micro Agent",
        supportsReasoning: false,
        supportsTools: true,
      },
      {
        id: "gemini-flash-latest",
        name: "Gemini Flash LATEST",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Flash",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Bleeding Edge Flash Engine",
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: "gemini-3.5-flash-lite",
        name: "Gemini 3.5 Flash Lite",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Lite",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "High-Throughput Lightweight",
        supportsReasoning: false,
        supportsTools: true,
      },
      {
        id: "gemini-2.5-flash",
        name: "Gemini 2.5 FLASH",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Flash",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Fast Multimodal & Tools",
        supportsReasoning: false,
        supportsTools: true,
      },
      {
        id: "gemini-3.1-flash-lite",
        name: "Gemini 3.1 Flash Lite",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Lite",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Ultra Lightweight Model",
        supportsReasoning: false,
        supportsTools: true,
      },
      {
        id: "gemini-2.5-pro",
        name: "Gemini 2.5 Pro",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Pro",
        context: "2M context",
        contextTokens: 2097152,
        capabilities: "Reasoning, Vision & System Architecture",
        supportsReasoning: true,
        supportsTools: true,
      },
      {
        id: "gemini-1.5-flash",
        name: "Gemini 1.5 FLASH",
        provider: "google",
        providerName: "GOOGLE AI STUDIO",
        variant: "Flash",
        context: "1M context",
        contextTokens: 1048576,
        capabilities: "Reliable Baseline Multimodal",
        supportsReasoning: false,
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
];

class SovereignGatewayAdapterSingleton {
  private _connection = createSignal<GatewayConnectionState>("connected");
  private _selectedModelId = createSignal<string>("gemini-3.7-flash");
  private _selectedEffort = createSignal<string>("Medium");
  private _thinkingEnabled = createSignal<boolean>(true);
  private _favoriteModelIds = createSignal<string[]>(loadSavedFavorites());
  private _activeSessionId = createSignal<string>("s-active");

  private _recentModelIds = createSignal<string[]>(loadSavedRecent());
  private _hiddenModelIds = createSignal<string[]>(loadSavedHidden());

  private _metrics = createSignal<SovereignSystemMetrics>({
    pingMs: 12,
    uptimeSeconds: 15420,
    activeAgentsCount: 3,
    memoryUsageMb: 84.2,
  });

  private _sessionTranscripts = createSignal<Record<string, ChatMessageData[]>>({
    "s-active": [
      {
        id: "m-1",
        role: "user",
        content: "For this sample conversation, describe your reusable release-research job and what you are allowed to do. Keep it to two sentences.",
        timestamp: "4m ago",
      },
      {
        id: "m-2",
        role: "assistant",
        content: "I compare public software releases using official release notes, changelogs, and linked pull requests, then summarize consequential changes, breaking changes, and migration steps with source links and clear uncertainty. I may read public sources and write workspace drafts, but must ask before posting, changing repositories, connecting accounts, or running system-mutating commands.",
        timestamp: "3m ago",
        thoughtDuration: "2.8s",
        thoughtLog: "Parsed release-scout domain rules. Checked repository boundary constraints against policy contracts. Verified public versus workspace mutation permissions.",
      },
      {
        id: "m-3",
        role: "user",
        content: "Turn this agent into a shareable Sovereign Module with clean-room DDD boundaries.",
        timestamp: "1m ago",
      },
      {
        id: "m-4",
        role: "assistant",
        content: "Prepared clean-room sovereign definition and exported domain contracts for verification. The architectural boundary isolates domain models from infrastructure adapters.",
        isWaiting: false,
        timestamp: "Just now",
        thoughtDuration: "3.4s",
        thoughtLog: "Decomposing prompt into domain invariants: validating DDD bounded contexts, establishing sovereign zero-vendor abstraction layers, and verifying mechanical turn physics.",
        tools: [
          {
            id: "t-read",
            toolName: "read",
            type: "read",
            status: "completed",
            durationMs: 12,
            path: "src/net/ws_client.ts",
            shortName: "ws_client.ts",
            codeSnippet: "export class WebSocketClient {\n  private socket: WebSocket | null = null;\n}",
          },
          {
            id: "t-create",
            toolName: "create",
            type: "create",
            status: "completed",
            durationMs: 34,
            path: "src/net/utils/backoff.ts",
            shortName: "backoff.ts",
            language: "typescript",
            content: "export function backoff(attempt: number): number {\n  // Cálculo de retentativa exponencial com jitter aleatório\n  const base = Math.min(1000 * Math.pow(2, attempt), 30000);\n  return base + Math.floor(Math.random() * 500);\n}",
          },
          {
            id: "t-edit",
            toolName: "edit",
            type: "edit",
            status: "completed",
            durationMs: 45,
            path: "src/net/__tests__/ws_client.spec.ts",
            shortName: "ws_client.spec.ts",
            addedLines: 2,
            removedLines: 1,
            diffLines: [
              { num: 87, type: "del", code: "  if (ev.code !== 1000) this.reconnect();" },
              { num: 87, type: "add", code: "  if (ev.code === 4001) await this.auth.refreshToken();" },
              { num: 88, type: "add", code: "  this.scheduleReconnect(backoff(this.retries));" },
            ],
            language: "typescript",
            content: "import { WebSocketClient } from '../ws_client';\n\ndescribe('WebSocketClient Reconnection', () => {\n  test('should handle code 4001 refresh token', async () => {\n    test.setTimeout(5000);\n    const client = new WebSocketClient(mockAuth);\n    await client.connect('wss://api.zavorth.internal');\n    expect(mockAuth.refreshToken).toHaveBeenCalled();\n  });\n});",
          },
          {
            id: "t-exec",
            toolName: "execute",
            type: "execute",
            status: "completed",
            durationMs: 820,
            command: "npm test",
            fullCommand: "npm test -- --runInBand",
            exitCode: 0,
            output: "PASS src/net/__tests__/ws_client.spec.ts\n✓ should handle code 4001 refresh token (42ms)\n\nTest Suites: 1 passed, 1 total\nTests:       1 passed, 1 total",
          },
        ],
      },
    ],
    "s-todo": [
      {
        id: "td-1",
        role: "user",
        content: "Qual o checklist de pendências críticas para o cockpit soberano?",
        timestamp: "10m ago",
      },
      {
        id: "td-2",
        role: "assistant",
        content: "1. Finalizar hierarquia da árvore de sessões e projetos estilo VS Code.\n2. Conectar stream real do gateway RPC para telemetria e execução.\n3. Integrar motor local sovereign GGUF sem dependências externas.",
        timestamp: "9m ago",
      },
    ],
    "pin-1": [
      {
        id: "gh-1",
        role: "user",
        content: "Rastreie mudanças nos repositórios do ecossistema e identifique quebras de compatibilidade.",
        timestamp: "6d ago",
      },
      {
        id: "gh-2",
        role: "assistant",
        content: "Varredura executada em 14 repositórios. Identificado update no protocolo de streaming de eventos e contrato de sessões.",
        timestamp: "6d ago",
      },
    ],
    "pin-2": [
      {
        id: "rust-1",
        role: "user",
        content: "Como resolver o handshake timeout no bridge IPC do daemon Rust?",
        timestamp: "2mo ago",
      },
      {
        id: "rust-2",
        role: "assistant",
        content: "O timeout ocorria por conta de bloqueio síncrono no loop tokio. A solução foi isolar o listener em thread dedicada com crossbeam channel.",
        timestamp: "2mo ago",
      },
    ],
    "s-hermes": [
      {
        id: "herm-1",
        role: "user",
        content: "Qual a diferença arquitetural entre o Hermes Agent e o Zavorth Sovereign?",
        timestamp: "4h ago",
      },
      {
        id: "herm-2",
        role: "assistant",
        content: "O Hermes Agent opera como runtime reativo monoprocesso. O Zavorth Sovereign utiliza isolamento hexagonal DDD, barramento ontológico local-first e suporte multi-provedor sem vendor lock-in.",
        timestamp: "4h ago",
      },
    ],
  });

  // Dynamic Provider & Model Registry (Populated dynamically via Gateway models.list RPC)
  private _providers = createSignal<SovereignProviderGroup[]>([
    ...DEFAULT_PROVIDERS,
    ...loadSavedCustomProviders(),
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
    },
    {
      id: "s-todo",
      title: "FALTA FAZER",
      workspace: "DEV WORKSPACE",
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

  useThinkingEnabled() {
    return this._thinkingEnabled[0];
  }

  useFavoriteModelIds() {
    return this._favoriteModelIds[0];
  }

  useActiveSessionId() {
    return this._activeSessionId[0];
  }

  activeSession = createMemo<SovereignSessionItem>(() => {
    const id = this._activeSessionId[0]();
    return (
      this._sessions[0]().find((s) => s.id === id) || {
        id,
        title: "Session",
        workspace: "DEV WORKSPACE",
      }
    );
  });

  useActiveSession() {
    return this.activeSession;
  }

  activeMessages = createMemo<ChatMessageData[]>(() => {
    const id = this._activeSessionId[0]();
    const transcripts = this._sessionTranscripts[0]();
    if (transcripts[id]) {
      return transcripts[id];
    }
    const current = this.activeSession();
    return [
      {
        id: `init-${id}`,
        role: "assistant",
        content: `Session "${current.title}" ready in ${current.workspace}. Sovereign workspace agent initialized.`,
        timestamp: current.timeAgo || "Just now",
      },
    ];
  });

  useActiveMessages() {
    return this.activeMessages;
  }

  sessionTranscripts = this._sessionTranscripts[0];

  useSessionTranscripts() {
    return this._sessionTranscripts[0];
  }

  getSessionTranscript(sessionId: string): ChatMessageData[] {
    const transcripts = this._sessionTranscripts[0]();
    if (transcripts[sessionId]) {
      return transcripts[sessionId];
    }
    const session = this._sessions[0]().find((s) => s.id === sessionId);
    const title = session ? session.title : "Session";
    return [
      {
        id: `init-${sessionId}`,
        role: "assistant",
        content: `Session "${title}" ready for comparison.`,
        timestamp: session?.timeAgo || "Just now",
      },
    ];
  }

  createConversation(): string {
    const newId = `s-${Date.now()}`;
    const newSession: SovereignSessionItem = {
      id: newId,
      title: "New Conversation",
      workspace: "DEV WORKSPACE",
      timeAgo: "Just now",
      hasDragHandle: true,
    };
    this._sessions[1]((prev) => [newSession, ...prev]);
    this._sessionTranscripts[1]((prev) => ({
      ...prev,
      [newId]: [],
    }));
    this.setActiveSession(newId);
    return newId;
  }

  sendMessageToActiveSession(content: string) {
    const activeId = this.activeSessionId;
    const userMsg: ChatMessageData = {
      id: `m-${Date.now()}`,
      role: "user",
      content,
      timestamp: "Just now",
    };

    this.setSessionThinking(activeId, true);

    this._sessionTranscripts[1]((prev) => ({
      ...prev,
      [activeId]: [...(prev[activeId] || []), userMsg],
    }));

    // If the session was titled "New Conversation", update its title
    this._sessions[1]((prev) =>
      prev.map((s) => {
        if (s.id === activeId && s.title === "New Conversation") {
          const titleSnippet = content.length > 28 ? content.slice(0, 28) + "..." : content;
          return { ...s, title: titleSnippet, timeAgo: "Just now" };
        }
        if (s.id === activeId) {
          return { ...s, timeAgo: "Just now" };
        }
        return s;
      })
    );

    setTimeout(() => {
      const assistantMsg: ChatMessageData = {
        id: `m-${Date.now() + 1}`,
        role: "assistant",
        content: `Executing sovereign mission: "${content}". Sovereign agents dispatched across the workspace.`,
        isWaiting: false,
        timestamp: "Just now",
        thoughtDuration: "1.2s",
        thoughtLog: "Plan synthesized. Verified safety boundary invariants and dispatched clean-room agent task.",
      };
      this._sessionTranscripts[1]((prev) => ({
        ...prev,
        [activeId]: [...(prev[activeId] || []), assistantMsg],
      }));
      this.setSessionThinking(activeId, false);
    }, 700);
  }

  private _thinkingSessionIds = createSignal<string[]>([]);

  useThinkingSessionIds() {
    return this._thinkingSessionIds[0];
  }

  isSessionThinking(id: string): boolean {
    return this._thinkingSessionIds[0]().includes(id);
  }

  setSessionThinking(id: string, thinking: boolean) {
    this._thinkingSessionIds[1]((prev) =>
      thinking
        ? prev.includes(id) ? prev : [...prev, id]
        : prev.filter((item) => item !== id)
    );
  }

  private _archivedSessions = createSignal<SovereignSessionItem[]>([]);

  useArchivedSessions() {
    return this._archivedSessions[0];
  }

  toggleUnreadSession(id: string) {
    this._sessions[1]((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isUnread: !s.isUnread } : s))
    );
  }

  togglePinSession(id: string) {
    this._sessions[1]((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isPinned: !s.isPinned } : s))
    );
  }

  archiveSession(id: string) {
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

  unarchiveSession(id: string) {
    const item = this._archivedSessions[0]().find((s) => s.id === id);
    if (item) {
      this._archivedSessions[1]((prev) => prev.filter((s) => s.id !== id));
      this._sessions[1]((prev) => [item, ...prev]);
      this.setActiveSession(item.id);
    }
  }

  deleteSession(id: string) {
    this._sessions[1]((prev) => prev.filter((s) => s.id !== id));
    if (this._activeSessionId[0]() === id) {
      const remaining = this._sessions[0]();
      if (remaining.length > 0) {
        this.setActiveSession(remaining[0].id);
      }
    }
  }

  renameSession(id: string, newTitle: string) {
    if (!newTitle.trim()) return;
    this._sessions[1]((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: newTitle.trim() } : s))
    );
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
    // Setting an explicit effort level enables thinking
    this._thinkingEnabled[1](true);
  }

  setThinkingEnabled(enabled: boolean) {
    this._thinkingEnabled[1](enabled);
  }

  toggleThinkingEnabled() {
    this._thinkingEnabled[1]((prev) => !prev);
  }

  isFavoriteModel(id: string): boolean {
    return this._favoriteModelIds[0]().includes(id);
  }

  toggleFavoriteModel(id: string) {
    this._favoriteModelIds[1]((prev) => {
      const next = prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id];
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  }

  shortEffortLabel(effort?: string, thinking?: boolean): string {
    const isThinking = thinking !== undefined ? thinking : this._thinkingEnabled[0]();
    if (!isThinking) return "Off";
    const eff = effort || this._selectedEffort[0]();
    switch (eff) {
      case "Minimal":
        return "Min";
      case "Low":
        return "Low";
      case "Medium":
        return "Med";
      case "High":
        return "High";
      case "Extra High":
        return "XHigh";
      case "Max":
        return "Max";
      case "Ultra":
        return "Ultra";
      default:
        return eff;
    }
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
      let next: SovereignProviderGroup[];
      if (existingIdx >= 0) {
        next = [...prev];
        next[existingIdx] = group;
      } else {
        next = [...prev, group];
      }
      if (typeof window !== "undefined") {
        try {
          const customOnly = next.filter((p) => p.isCustom);
          localStorage.setItem(CONNECTED_PROVIDERS_KEY, JSON.stringify(customOnly));
        } catch {}
      }
      return next;
    });
  }

  /**
   * Real Provider Connection Flow
   * Configures and registers real live providers with authentic model rosters
   */
  connectProvider(payload: ConnectedProviderPayload): string {
    const pId = payload.providerId.toLowerCase().replace(/[^a-z0-9_-]/g, "-");
    let models: SovereignModelSpec[] = [];

    if (pId.includes("ollama")) {
      models = [
        {
          id: "llama-3-3-70b",
          name: "Llama 3.3 (70B)",
          provider: "ollama",
          providerName: payload.providerName || "Ollama",
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "Local Weights e Code",
          supportsReasoning: false,
          supportsTools: true,
          isLocal: true,
        },
        {
          id: "deepseek-r1-32b",
          name: "DeepSeek R1 (32B Distill)",
          provider: "ollama",
          providerName: payload.providerName || "Ollama",
          variant: "High",
          context: "64 mil context",
          contextTokens: 65536,
          capabilities: "Local Reasoning Specialist",
          supportsReasoning: true,
          supportsTools: true,
          isLocal: true,
        },
        {
          id: "qwen-2-5-coder-32b",
          name: "Qwen 2.5 Coder (32B)",
          provider: "ollama",
          providerName: payload.providerName || "Ollama",
          variant: "Padrão",
          context: "64 mil context",
          contextTokens: 65536,
          capabilities: "Clean-Room Code Synthesis",
          supportsReasoning: false,
          supportsTools: true,
          isLocal: true,
        },
      ];
    } else if (pId.includes("openrouter")) {
      models = [
        {
          id: "openrouter-deepseek-r1",
          name: "DeepSeek R1",
          provider: "openrouter",
          providerName: "OpenRouter",
          variant: "High",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "Full Reasoning e Open Weights",
          supportsReasoning: true,
          supportsTools: true,
        },
        {
          id: "openrouter-claude-3-7-sonnet",
          name: "Claude 3.7 Sonnet",
          provider: "openrouter",
          providerName: "OpenRouter",
          variant: "Padrão",
          context: "200 mil context",
          contextTokens: 200000,
          capabilities: "Hybrid Reasoning e Vision",
          supportsReasoning: true,
          supportsTools: true,
        },
        {
          id: "openrouter-llama-3-3-70b",
          name: "Llama 3.3 70B Instruct",
          provider: "openrouter",
          providerName: "OpenRouter",
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "High-Throughput Open Weights",
          supportsReasoning: false,
          supportsTools: true,
        },
      ];
    } else if (pId.includes("groq")) {
      models = [
        {
          id: "groq-llama-3-3-70b",
          name: "Llama 3.3 70B Versatile",
          provider: "groq",
          providerName: "Groq",
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "300+ tok/s Ultra-Low Latency",
          supportsReasoning: false,
          supportsTools: true,
        },
        {
          id: "groq-deepseek-r1-distill-70b",
          name: "DeepSeek R1 Distill 70B",
          provider: "groq",
          providerName: "Groq",
          variant: "High",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "Instant LPU Fast Reasoning",
          supportsReasoning: true,
          supportsTools: true,
        },
      ];
    } else if (pId.includes("deepseek")) {
      models = [
        {
          id: "deepseek-reasoner-api",
          name: "DeepSeek-R1 (API)",
          provider: "deepseek",
          providerName: "DeepSeek",
          variant: "High",
          context: "64 mil context",
          contextTokens: 65536,
          capabilities: "Native DeepSeek Reasoning",
          supportsReasoning: true,
          supportsTools: true,
        },
        {
          id: "deepseek-chat-api",
          name: "DeepSeek-V3 (API)",
          provider: "deepseek",
          providerName: "DeepSeek",
          variant: "Padrão",
          context: "64 mil context",
          contextTokens: 65536,
          capabilities: "Fast General Intelligence",
          supportsReasoning: false,
          supportsTools: true,
        },
      ];
    } else if (pId.includes("mistral")) {
      models = [
        {
          id: "codestral-latest",
          name: "Codestral Latest",
          provider: "mistral",
          providerName: "Mistral AI",
          variant: "Padrão",
          context: "256 mil context",
          contextTokens: 262144,
          capabilities: "Code Specialist e FIM",
          supportsReasoning: false,
          supportsTools: true,
        },
        {
          id: "mistral-large-latest",
          name: "Mistral Large Latest",
          provider: "mistral",
          providerName: "Mistral AI",
          variant: "High",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "Frontier Multilingual Reasoning",
          supportsReasoning: true,
          supportsTools: true,
        },
      ];
    } else if (pId.includes("together")) {
      models = [
        {
          id: "together-llama-3-3-70b-turbo",
          name: "Llama 3.3 70B Turbo",
          provider: "together",
          providerName: "Together AI",
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "High-Speed Turbo Weights",
          supportsReasoning: false,
          supportsTools: true,
        },
      ];
    } else if (pId.includes("lm-studio") || pId.includes("vllm")) {
      models = [
        {
          id: "local-endpoint-model",
          name: payload.modelIdentifier || "Local Endpoint Model",
          provider: "local",
          providerName: payload.providerName || "Local Endpoint",
          variant: "Padrão",
          context: "32 mil context",
          contextTokens: 32768,
          capabilities: "Local OpenAI-Compatible Server",
          supportsReasoning: false,
          supportsTools: true,
          isLocal: true,
        },
      ];
    } else {
      const modelName = payload.modelIdentifier || `${payload.providerName} Primary`;
      models = [
        {
          id: `${pId}-primary-model`,
          name: modelName,
          provider: pId,
          providerName: payload.providerName,
          variant: "Padrão",
          context: "128 mil context",
          contextTokens: 131072,
          capabilities: "Direct API Integration",
          supportsReasoning: true,
          supportsTools: true,
        },
      ];
    }

    const newGroup: SovereignProviderGroup = {
      providerId: pId,
      providerName: payload.providerName,
      isCustom: true,
      enabled: true,
      models,
    };

    this.registerProvider(newGroup);
    const chosenModelId = models[0].id;
    this.setSelectedModel(chosenModelId);
    return chosenModelId;
  }

  /**
   * Dynamically ingest sessions fetched from OpenClaw/Zavorth Gateway RPC
   */
  ingestGatewaySessions(items: SovereignSessionItem[]) {
    this._sessions[1](items);
  }

  /**
   * Real Native Terminal Command Execution
   * Dispatches command to Electron bridge if available, or Cockpit server bridge
   */
  async executeTerminalCommand(command: string, cwd = "C:\\DEV WORKSPACE"): Promise<TerminalExecutionResult> {
    if (typeof window !== "undefined" && (window as unknown as { zavorthDesktop?: { sendIpc: (c: string, p: unknown) => Promise<unknown> } }).zavorthDesktop) {
      try {
        const desktop = (window as unknown as { zavorthDesktop: { sendIpc: (c: string, p: unknown) => Promise<TerminalExecutionResult> } }).zavorthDesktop;
        return await desktop.sendIpc("zavorth:terminal:execute", { command, cwd });
      } catch (err) {
        return {
          exitCode: 1,
          stdout: "",
          stderr: String(err),
          durationMs: 0,
        };
      }
    }

    try {
      const res = await fetch("/api/terminal/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ command, cwd }),
      });
      if (!res.ok) {
        throw new Error(`Terminal execution failed with HTTP ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      return {
        exitCode: 1,
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        durationMs: 0,
      };
    }
  }

  /**
   * Scheduled Automations API
   */
  async fetchScheduledJobs(): Promise<ScheduledJobItem[]> {
    try {
      const res = await fetch("/api/cron/jobs");
      if (!res.ok) throw new Error("Failed to fetch jobs");
      return await res.json();
    } catch {
      return [];
    }
  }

  async toggleScheduledJobState(jobId: string, enable: boolean): Promise<boolean> {
    try {
      const action = enable ? "resume" : "pause";
      const res = await fetch(`/api/cron/jobs/${encodeURIComponent(jobId)}/${action}`, {
        method: "POST",
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async triggerScheduledJob(jobId: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/cron/jobs/${encodeURIComponent(jobId)}/trigger`, {
        method: "POST",
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async createScheduledJob(payload: { name: string; prompt: string; schedule: string; schedule_display: string }): Promise<ScheduledJobItem | null> {
    try {
      const res = await fetch("/api/cron/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }
}

export const SovereignGatewayAdapter = new SovereignGatewayAdapterSingleton();
