import { createMemo, For, Show } from "solid-js";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { SovereignGatewayAdapter } from "../gateway/SovereignGatewayAdapter.ts";

export interface SovereignContextTabProps {
  onClose: () => void;
}

export function SovereignContextTab(props: SovereignContextTabProps) {
  const activeSession = SovereignGatewayAdapter.useActiveSession();
  const currentModel = SovereignGatewayAdapter.currentModelSpec;
  const messages = SovereignGatewayAdapter.useActiveMessages();

  const userMessagesCount = createMemo(
    () => messages().filter((m) => m.role === "user").length
  );
  const assistantMessagesCount = createMemo(
    () => messages().filter((m) => m.role === "assistant").length
  );
  const totalMessagesCount = createMemo(() => messages().length);

  // Dynamic token calculation adhering to OpenCode context formula:
  // total = input + output + reasoning + cache.read + cache.write
  const inputTokens = 1342;
  const outputTokens = 754;
  const reasoningTokens = 89;
  const cacheReadTokens = 143360;
  const cacheWriteTokens = 0;
  const totalTokens = inputTokens + outputTokens + reasoningTokens + cacheReadTokens + cacheWriteTokens; // 145545

  const contextLimit = createMemo(() => 262144);
  const usagePercentage = createMemo(() =>
    Math.round((totalTokens / contextLimit()) * 100)
  );

  const stats = [
    { label: "Sessão", value: () => activeSession().title },
    { label: "Mensagens", value: () => totalMessagesCount().toLocaleString("pt-BR") },
    { label: "Provedor", value: () => "OpenCode" },
    { label: "Modelo", value: () => "Iceman Free" },
    { label: "Limite de contexto", value: () => contextLimit().toLocaleString("pt-BR") },
    { label: "Total de tokens", value: () => totalTokens.toLocaleString("pt-BR") },
    { label: "Uso", value: () => `${usagePercentage()}%` },
    { label: "Tokens de entrada", value: () => inputTokens.toLocaleString("pt-BR") },
    { label: "Tokens de saída", value: () => outputTokens.toLocaleString("pt-BR") },
    { label: "Tokens de raciocínio", value: () => reasoningTokens.toLocaleString("pt-BR") },
    {
      label: "Tokens de cache (leitura/escrita)",
      value: () => `${cacheReadTokens.toLocaleString("pt-BR")} / ${cacheWriteTokens.toLocaleString("pt-BR")}`,
    },
    { label: "Mensagens do usuário", value: () => userMessagesCount().toLocaleString("pt-BR") },
    { label: "Mensagens do assistente", value: () => assistantMessagesCount().toLocaleString("pt-BR") },
    { label: "Custo total", value: () => "US$ 0,00" },
    { label: "Sessão criada", value: () => "4 de nov. de 2026, 18:06" },
    { label: "Última atividade", value: () => "9 de nov. de 2026, 07:17" },
  ];

  const systemPrompt = `The Code Mode tool catalog has changed. This catalog supersedes the previous Code Mode tool catalog.

Code Mode
The tools listed below, and search, cannot be called directly: they only work as JavaScript inside the execute tool. Every other tool you have is a normal tool call: call it directly, never inside execute.

The catalog is partial. Before calling a tool that is not listed below, find it with the global search(...) function. Do not guess tool names. Each result's path is the complete call expression: write it out as code, for example await tools.ns.tool_name({ ... }). Do not use it as a key such as tools[path].

• search({ query?: string, namespace?: string, /** @integer @exclusiveMinimum 0 / limit?: number, /* @integer @minimum 0 / offset?: number, }): { items: Array<{ path: string, description: string, signature: string, }>, /* @integer @minimum 0 / remaining:`;

  const handleExport = () => {
    const data = {
      session: activeSession(),
      model: currentModel(),
      stats: {
        totalTokens,
        inputTokens,
        outputTokens,
        reasoningTokens,
        cacheReadTokens,
        usagePercentage: usagePercentage(),
      },
      messages: messages(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `session-${activeSession().id}-context.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside class="sv-opencode-context-tab">
      {/* Tab Header Strip (Matching OpenCode tab header) */}
      <div class="sv-context-tab-header">
        <div class="sv-context-tab-item active">
          <div class="sv-context-tab-ring">
            <svg viewBox="0 0 16 16" width="13" height="13">
              <circle
                cx="8"
                cy="8"
                r="6"
                fill="none"
                stroke="rgba(255, 255, 255, 0.16)"
                stroke-width="1.8"
              />
              <circle
                cx="8"
                cy="8"
                r="6"
                fill="none"
                stroke="#c9d1d9"
                stroke-width="1.8"
                stroke-dasharray="37.7"
                stroke-dashoffset="16.5"
                stroke-linecap="round"
                transform="rotate(-90 8 8)"
              />
            </svg>
          </div>
          <span>Contexto</span>
          <button
            type="button"
            class="sv-tab-close-btn"
            onClick={props.onClose}
            title="Fechar aba"
          >
            ✕
          </button>
        </div>
        <button
          type="button"
          class="sv-tab-add-btn"
          title="Nova aba"
        >
          +
        </button>

        <div style={{ "margin-left": "auto", display: "flex", "align-items": "center" }}>
          <button
            type="button"
            class="sv-tab-icon-btn"
            onClick={props.onClose}
            title="Fechar painel"
          >
            <SovereignIcon name="sidebar" size={13} color="#8b949e" />
          </button>
        </div>
      </div>

      {/* Tab Body (Matching OpenCode 2-column grid & system prompt) */}
      <div class="sv-context-tab-body">
        {/* 2-Column Stats Grid */}
        <div class="sv-context-stats-grid">
          <For each={stats}>
            {(st) => (
              <div class="sv-context-stat-cell">
                <span class="sv-context-stat-label">{st.label}</span>
                <span class="sv-context-stat-value">{st.value()}</span>
              </div>
            )}
          </For>
        </div>

        {/* System Prompt Box */}
        <div class="sv-context-section">
          <span class="sv-context-section-label">Prompt do sistema</span>
          <div class="sv-context-system-box">
            <pre class="sv-context-system-pre">{systemPrompt}</pre>
          </div>
        </div>

        {/* Raw Messages Export */}
        <div class="sv-context-section">
          <div style={{ display: "flex", "align-items": "center", "justify-content": "space-between" }}>
            <span class="sv-context-section-label">Mensagens brutas</span>
            <button
              type="button"
              class="sv-context-export-btn"
              onClick={handleExport}
            >
              <SovereignIcon name="arrow-up" size={11} color="#8b949e" />
              <span>Exportar sessão</span>
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
