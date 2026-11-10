import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { CodexBrandIcon } from "./BrandIcons.tsx";

export type CodexTab = "plugins" | "skills";
export type SkillFilter = "all" | "personal" | "system";

export interface CodexMarketItem {
  id: string;
  name: string;
  category: "plugins" | "skills";
  section: string;
  brandIcon: string;
  description: string;
  installed: boolean;
  filterGroup?: "personal" | "system";
  hasInfo?: boolean;
  version?: string;
  moduleKind?: string;
}

// Built-in initial catalog of real Zavorth plugins
const INITIAL_REAL_PLUGINS: CodexMarketItem[] = [
  // Canais & Mensageria
  {
    id: "platform-telegram",
    name: "Telegram Platform",
    category: "plugins",
    section: "channels",
    brandIcon: "telegram",
    description: "Soft-fail Telegram Bot API channel for status and outbound messaging",
    installed: true,
  },
  {
    id: "platform-discord",
    name: "Discord Platform",
    category: "plugins",
    section: "channels",
    brandIcon: "discord",
    description: "Community server orchestration and streaming agent responses to Discord",
    installed: true,
  },
  {
    id: "platform-whatsapp",
    name: "WhatsApp Webhook",
    category: "plugins",
    section: "channels",
    brandIcon: "whatsapp",
    description: "Meta Cloud API webhook ingress for direct communication",
    installed: true,
  },
  {
    id: "platform-slack",
    name: "Slack Integration",
    category: "plugins",
    section: "channels",
    brandIcon: "slack",
    description: "Workspace bot with threaded replies, slash commands, and notifications",
    installed: true,
  },
  {
    id: "platform-teams",
    name: "Microsoft Teams",
    category: "plugins",
    section: "channels",
    brandIcon: "teams",
    description: "Enterprise collaboration channel with adaptive card responses",
    installed: true,
  },
  {
    id: "platform-signal",
    name: "Signal Channel",
    category: "plugins",
    section: "channels",
    brandIcon: "signal",
    description: "End-to-end encrypted messaging ingress via Signal CLI daemon",
    installed: true,
  },
  {
    id: "platform-matrix",
    name: "Matrix Network",
    category: "plugins",
    section: "channels",
    brandIcon: "matrix",
    description: "Decentralized federated messaging protocol adapter",
    installed: true,
  },
  {
    id: "platform-email",
    name: "Email Platform",
    category: "plugins",
    section: "channels",
    brandIcon: "email",
    description: "Inbound email polling and SMTP delivery with approval contracts",
    installed: true,
  },
  {
    id: "platform-googlechat",
    name: "Google Chat",
    category: "plugins",
    section: "channels",
    brandIcon: "googlechat",
    description: "Google Workspace space webhooks and card messaging",
    installed: true,
  },
  {
    id: "platform-instagram",
    name: "Instagram Messaging",
    category: "plugins",
    section: "channels",
    brandIcon: "instagram",
    description: "Direct message communication ingress via Meta Graph API",
    installed: true,
  },
  {
    id: "platform-imessage",
    name: "iMessage Gateway",
    category: "plugins",
    section: "channels",
    brandIcon: "imessage",
    description: "macOS Messages and BlueBubbles bridge for Apple ecosystem",
    installed: true,
  },
  {
    id: "platform-homeassistant",
    name: "Home Assistant",
    category: "plugins",
    section: "channels",
    brandIcon: "homeassistant",
    description: "Smart home state monitoring and automation dispatch",
    installed: true,
  },

  // Bridges & Ferramentas
  {
    id: "github",
    name: "GitHub",
    category: "plugins",
    section: "integrations",
    brandIcon: "github",
    description: "GitHub CLI bridge for auth status, PR review, and issue tracking",
    installed: true,
  },
  {
    id: "linear",
    name: "Linear",
    category: "plugins",
    section: "integrations",
    brandIcon: "linear",
    description: "Linear issue tracking bridge via GraphQL with approval-gated creation",
    installed: true,
  },
  {
    id: "notion",
    name: "Notion",
    category: "plugins",
    section: "integrations",
    brandIcon: "notion",
    description: "Sync workspaces, pages, databases, and structured docs",
    installed: true,
  },
  {
    id: "obsidian",
    name: "Obsidian Vault",
    category: "plugins",
    section: "integrations",
    brandIcon: "obsidian",
    description: "Local markdown knowledge base synchronization and backlinking",
    installed: true,
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "plugins",
    section: "integrations",
    brandIcon: "gmail",
    description: "Gmail bridge for thread listing, drafting, and governed delivery",
    installed: true,
  },
  {
    id: "calendar",
    name: "Calendar",
    category: "plugins",
    section: "integrations",
    brandIcon: "calendar",
    description: "Schedule management with approval-gated event creation",
    installed: true,
  },
  {
    id: "n8n",
    name: "n8n Automation",
    category: "plugins",
    section: "integrations",
    brandIcon: "n8n",
    description: "Trigger and orchestrate external workflows on self-hosted n8n instances",
    installed: true,
  },
  {
    id: "composio",
    name: "Composio Toolkits",
    category: "plugins",
    section: "integrations",
    brandIcon: "composio",
    description: "Governed Composio toolkits connector: status, doctor, and preview",
    installed: true,
  },
  {
    id: "spotify-soft",
    name: "Spotify Soft",
    category: "plugins",
    section: "integrations",
    brandIcon: "spotify",
    description: "Spotify Web API playback control and track search",
    installed: true,
  },

  // Servidores MCP & Infraestrutura
  {
    id: "mcp-filesystem",
    name: "Filesystem MCP",
    category: "plugins",
    section: "infrastructure",
    brandIcon: "filesystem",
    description: "Scoped filesystem operations with atomic diff verification",
    installed: true,
  },
  {
    id: "mcp-postgres",
    name: "PostgreSQL MCP",
    category: "plugins",
    section: "infrastructure",
    brandIcon: "postgres",
    description: "Direct database schema inspection, read-only queries, and migrations",
    installed: true,
  },
  {
    id: "mcp-sqlite",
    name: "SQLite MCP",
    category: "plugins",
    section: "infrastructure",
    brandIcon: "sqlite",
    description: "Direct querying, schema auditing, and transactional verification",
    installed: true,
  },
  {
    id: "mcp-playwright",
    name: "Playwright MCP",
    category: "plugins",
    section: "infrastructure",
    brandIcon: "playwright",
    description: "Headless browser automation and visual regression testing via MCP",
    installed: true,
  },
  {
    id: "mcp-reasoning",
    name: "Sequential Thinking MCP",
    category: "plugins",
    section: "infrastructure",
    brandIcon: "postgres",
    description: "Dynamic multi-step reasoning and problem decomposition server",
    installed: true,
  },
  {
    id: "mcp-github",
    name: "GitHub MCP",
    category: "plugins",
    section: "infrastructure",
    brandIcon: "github",
    description: "Model Context Protocol server for repository exploration",
    installed: true,
  },
  {
    id: "mcp-bridge",
    name: "MCP Bridge",
    category: "plugins",
    section: "infrastructure",
    brandIcon: "postgres",
    description: "List MCP servers and materialize synthetic Plugin OS packages",
    installed: true,
  },

  // Busca & Automação Web
  {
    id: "web-search",
    name: "Web Search",
    category: "plugins",
    section: "search",
    brandIcon: "search",
    description: "Search the web via SearXNG, Exa, DuckDuckGo lite, and extractors",
    installed: true,
  },
  {
    id: "search-exa",
    name: "Exa Search",
    category: "plugins",
    section: "search",
    brandIcon: "search",
    description: "Neural semantic web search API for technical documentation",
    installed: true,
  },
  {
    id: "search-firecrawl",
    name: "Firecrawl",
    category: "plugins",
    section: "search",
    brandIcon: "search",
    description: "Deep web scraping, clean markdown conversion, and crawling",
    installed: true,
  },
  {
    id: "browser-playwright",
    name: "Browser Playwright",
    category: "plugins",
    section: "search",
    brandIcon: "playwright",
    description: "Headless Chromium navigation, DOM extraction, and visual capture",
    installed: true,
  },
  {
    id: "browser-cdp",
    name: "Browser CDP",
    category: "plugins",
    section: "search",
    brandIcon: "chrome",
    description: "Chrome DevTools Protocol direct attach for native automation",
    installed: true,
  },

  // Memória & Guardiões do Sistema
  {
    id: "memory-local",
    name: "Local Key-Value Memory",
    category: "plugins",
    section: "core",
    brandIcon: "memory",
    description: "Workspace-local key/value persistent memory under .zavorth",
    installed: true,
  },
  {
    id: "memory-vector-local",
    name: "Vector Memory",
    category: "plugins",
    section: "core",
    brandIcon: "memory",
    description: "Local embedded vector store for semantic similarity retrieval",
    installed: true,
  },
  {
    id: "memory-mem0",
    name: "Mem0 Memory",
    category: "plugins",
    section: "core",
    brandIcon: "memory",
    description: "Personalized adaptive memory layer for long-term recall",
    installed: true,
  },
  {
    id: "memory-honcho",
    name: "Honcho Memory",
    category: "plugins",
    section: "core",
    brandIcon: "memory",
    description: "Multi-user contextual memory backend with soft-fail status",
    installed: true,
  },
  {
    id: "secrets-guardian",
    name: "Secrets Guardian",
    category: "plugins",
    section: "core",
    brandIcon: "security",
    description: "Non-blocking scan for leaked tokens and credentials in code writes",
    installed: true,
  },
  {
    id: "cost-tracker",
    name: "Cost & Token Tracker",
    category: "plugins",
    section: "core",
    brandIcon: "cog",
    description: "Token usage ledger and cost audit via before/after hooks",
    installed: true,
  },
  {
    id: "workspace-doctor",
    name: "Workspace Doctor",
    category: "plugins",
    section: "core",
    brandIcon: "cog",
    description: "Comprehensive workspace health check: runtime, git, gh, env keys",
    installed: true,
  },
];

// Built-in initial catalog of real Zavorth skills
const INITIAL_REAL_SKILLS: CodexMarketItem[] = [
  {
    id: "arquiteto",
    name: "Arquiteto",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "System Architect Engineer — planeja e implementa soluções com código limpo e ADR",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "clean-code",
    name: "Clean Code",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Mandatory clean-code standards covering dead-code, typing, and zero lock-in",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "codigo-limpo",
    name: "Codigo Limpo",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Escreve, revisa e refatora código seguindo os princípios de Clean Code",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "reverse-engineer-anything",
    name: "Reverse Engineer Anything",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Reverse engineer native, managed, Electron/JavaScript, and web targets with REA",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "typesafe-ai",
    name: "Typesafe AI",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Build AI-powered software with strict schema boundaries and typed contracts",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "zavorth-studio",
    name: "Zavorth Studio",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Interactive canvas and studio for artifact generation and real-time editing",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "test-driven-development",
    name: "Test-Driven Development",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Automated red-green-refactor loop with comprehensive boundary coverage",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "systematic-debugging",
    name: "Systematic Debugging",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Hypothesis-driven root cause isolation and regression mitigation",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "subagent-driven-development",
    name: "Subagent-Driven Development",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Hierarchical agent coordination and isolated worker subagents",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "mcp-server-development",
    name: "MCP Server Development",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Develop, test, and expose compliant Model Context Protocol servers",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "security-hardening-audit",
    name: "Security & Hardening Audit",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Boundary schema validation, secret leakage prevention, and zero silent catches",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "code-wiki-generation",
    name: "Code Wiki Generation",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Automated documentation, architectural overviews, and codebase wiki",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "harness-runtime-operations",
    name: "Harness Runtime Operations",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Execution harness lifecycle, telemetry, and process isolation",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "pdf-file-production",
    name: "PDF Document Production",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "High-fidelity programmatic PDF document generation and typesetting",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "spreadsheet-production",
    name: "Spreadsheet Production",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Complex multi-sheet financial and analytical spreadsheet generation",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "slide-deck-production",
    name: "Slide Deck Production",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Executive slide decks and presentation generation",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "literature-search",
    name: "Literature Search",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Deep scientific and technical literature synthesis and indexing",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "inbox-triage",
    name: "Inbox Triage",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Intelligent triage, categorization, and routing of inbound items",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "channel-send-operations",
    name: "Channel Send Operations",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "High-reliability outbound message formatting and transmission",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "structured-channel-replies",
    name: "Structured Channel Replies",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Adaptive structured payloads and interactive channel components",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "api-integration-diagnostics",
    name: "API Integration Diagnostics",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "End-to-end API health auditing, latency benchmarking, and contract validation",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "public-records-investigation",
    name: "Public Records Investigation",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Public data mining, corporate registry analysis, and verification",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "word-document-production",
    name: "Word Document Production",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Executive Word report generation and typographic structuring",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "web-api-extraction",
    name: "Web API Extraction",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Automated API reverse engineering and OpenAPI spec generation",
    installed: true,
    filterGroup: "system",
  },
  {
    id: "writer",
    name: "Technical Writer",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Specialized technical writer and documentation engineer",
    installed: true,
    filterGroup: "personal",
  },
  {
    id: "design-system-authoring",
    name: "Design System Authoring",
    category: "skills",
    section: "installed",
    brandIcon: "skill-cube",
    description: "Comprehensive UI token schemas and component system generation",
    installed: true,
    filterGroup: "personal",
  },
];

export function SovereignMarketplaceView(): JSX.Element {
  const [activeTab, setActiveTab] = createSignal<CodexTab>("plugins");
  const [skillFilter, setSkillFilter] = createSignal<SkillFilter>("all");
  const [searchQuery, setSearchQuery] = createSignal("");
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  // Dynamic Add Custom Modal state
  const [showAddModal, setShowAddModal] = createSignal(false);
  const [addType, setAddType] = createSignal<"mcp" | "plugin" | "skill">("mcp");
  const [addName, setAddName] = createSignal("");
  const [addDesc, setAddDesc] = createSignal("");
  const [addCommand, setAddCommand] = createSignal("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Live signals initialized with clean, authentic Zavorth data
  const [plugins, setPlugins] = createSignal<CodexMarketItem[]>(INITIAL_REAL_PLUGINS);
  const [skills, setSkills] = createSignal<CodexMarketItem[]>(INITIAL_REAL_SKILLS);

  // Fetch real plugins & skills dynamically from live API
  const refreshCatalog = async () => {
    try {
      const [pluginsRes, skillsRes] = await Promise.all([
        fetch("/api/marketplace/plugins"),
        fetch("/api/marketplace/skills"),
      ]);

      if (pluginsRes.ok) {
        const data = await pluginsRes.json();
        if (Array.isArray(data) && data.length > 0) {
          setPlugins(data);
        }
      }
      if (skillsRes.ok) {
        const data = await skillsRes.json();
        if (Array.isArray(data) && data.length > 0) {
          setSkills(data);
        }
      }
    } catch (err) {
      console.warn("Dynamic API sync fallback active:", err);
    }
  };

  // Safe client hydration trigger
  if (typeof window !== "undefined") {
    setTimeout(() => {
      refreshCatalog();
    }, 100);
  }

  const handleToggleInstall = async (item: CodexMarketItem, e: MouseEvent) => {
    e.stopPropagation();
    const nextState = !item.installed;

    // Optimistic UI update
    if (item.category === "plugins") {
      setPlugins((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, installed: nextState } : i))
      );
    } else {
      setSkills((prev) =>
        prev.map((i) => (i.id === item.id ? { ...i, installed: nextState } : i))
      );
    }

    showToast(nextState ? `Instalado: ${item.name}` : `Desinstalado: ${item.name}`);

    // Persist via API
    try {
      await fetch("/api/marketplace/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.id,
          category: item.category,
          installed: nextState,
        }),
      });
    } catch (err) {
      console.error("Failed persisting toggle:", err);
    }
  };

  const handleAddSubmit = async (e: Event) => {
    e.preventDefault();
    const name = addName().trim();
    if (!name) return;

    try {
      const res = await fetch("/api/marketplace/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: addType(),
          name,
          description: addDesc().trim(),
          command: addCommand().trim(),
        }),
      });

      if (res.ok) {
        showToast(`Adicionado com sucesso: ${name}`);
        setShowAddModal(false);
        setAddName("");
        setAddDesc("");
        setAddCommand("");
        await refreshCatalog();
      }
    } catch (err) {
      console.error("Failed adding custom item:", err);
      showToast("Erro ao adicionar item.");
    }
  };

  const currentList = createMemo(() => (activeTab() === "plugins" ? plugins() : skills()));

  const installedPlugins = createMemo(() => plugins().filter((i) => i.installed));
  const installedSkills = createMemo(() => skills().filter((i) => i.installed));

  // Filtered items
  const visibleItems = createMemo(() => {
    const list = currentList();
    const q = searchQuery().trim().toLowerCase();
    const filter = skillFilter();

    return list.filter((i) => {
      if (activeTab() === "skills" && filter !== "all" && i.filterGroup !== filter) return false;
      if (q) {
        return (
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  });

  // Section subsets for Plugins
  const channelPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "channels")
  );
  const integrationPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "integrations")
  );
  const mcpPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "infrastructure")
  );
  const searchPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "search")
  );
  const corePlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "core")
  );

  const handleNavigate = (path: string) => {
    if (path === "/" || path === "/workboard" || path === "/automations" || path === "/customizations") {
      window.history.pushState({}, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    } else {
      window.location.assign(path);
    }
  };

  return (
    <SovereignShellLayout currentPath="/customizations" onNavigate={handleNavigate}>
      <div class="sv-codex-container">
        {/* Left Sub-Sidebar (Personalizar - Codex style) */}
        <aside class="sv-codex-subsidebar">
          <div class="sv-codex-subsidebar-header">
            <span class="sv-codex-subsidebar-title">Personalizar</span>
            <button
              type="button"
              class="sv-codex-icon-btn"
              title="Buscar"
              onClick={() => {
                const el = document.querySelector(".sv-codex-search-input") as HTMLInputElement;
                el?.focus();
              }}
            >
              <SovereignIcon name="search" size={13} color="#8b949e" />
            </button>
          </div>

          <nav class="sv-codex-subnav">
            <button
              type="button"
              class={`sv-codex-nav-item ${activeTab() === "plugins" ? "sv-active" : ""}`}
              onClick={() => {
                setActiveTab("plugins");
                setSearchQuery("");
              }}
            >
              <span class="sv-codex-nav-at">@</span>
              <span class="sv-codex-nav-label">Plugins</span>
            </button>

            <button
              type="button"
              class={`sv-codex-nav-item ${activeTab() === "skills" ? "sv-active" : ""}`}
              onClick={() => {
                setActiveTab("skills");
                setSearchQuery("");
              }}
            >
              <SovereignIcon name="box" size={14} color="#8b949e" />
              <span class="sv-codex-nav-label">Habilidades</span>
            </button>
          </nav>

          {/* Installed Items Section */}
          <div class="sv-codex-installed-section">
            <div class="sv-codex-section-label">
              Instalados ({activeTab() === "plugins" ? installedPlugins().length : installedSkills().length})
            </div>
            <Show
              when={activeTab() === "plugins" ? installedPlugins().length > 0 : installedSkills().length > 0}
              fallback={
                <div class="sv-codex-empty-installed">
                  Nenhum {activeTab() === "plugins" ? "plugin" : "habilidade"} ativo
                </div>
              }
            >
              <div class="sv-codex-installed-list">
                <For each={activeTab() === "plugins" ? installedPlugins() : installedSkills()}>
                  {(item) => (
                    <div class="sv-codex-installed-item">
                      <CodexBrandIcon name={item.brandIcon} size={18} />
                      <span class="sv-codex-installed-name" title={item.name}>{item.name}</span>
                      <button
                        type="button"
                        class="sv-codex-uninstall-btn"
                        title="Desinstalar"
                        onClick={(e) => handleToggleInstall(item, e)}
                      >
                        ×
                      </button>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </aside>

        {/* Main Content Area */}
        <main class="sv-codex-main">
          {/* Top Bar Header */}
          <header class="sv-codex-header">
            <div class="sv-codex-header-titles">
              <h1 class="sv-codex-title">
                {activeTab() === "plugins" ? "Plugins & Conectores" : "Habilidades"}
              </h1>
              <span class="sv-codex-subtitle">
                {activeTab() === "plugins"
                  ? "Canais, integrações oficiais e servidores MCP com suporte nativo no Zavorth"
                  : "Habilidades, regras e orquestração autônoma do Zavorth"}
              </span>
            </div>

            <div class="sv-codex-header-controls">
              <div class="sv-codex-search-wrap">
                <SovereignIcon name="search" size={13} color="#6e7681" />
                <input
                  type="text"
                  class="sv-codex-search-input"
                  placeholder={activeTab() === "plugins" ? "Procurar plugins..." : "Buscar habilidades..."}
                  value={searchQuery()}
                  onInput={(e) => setSearchQuery(e.currentTarget.value)}
                />
              </div>

              <button
                type="button"
                class="sv-codex-ctrl-btn"
                title="Atualizar catálogo"
                onClick={async () => {
                  await refreshCatalog();
                  showToast("Catálogo atualizado dinamicamente do disco");
                }}
              >
                <SovereignIcon name="refresh" size={13} color="#8b949e" />
              </button>

              <button
                type="button"
                class="sv-codex-ctrl-btn"
                title="Configurações do marketplace"
                onClick={() => showToast("Conexão ativa com o runtime local do Zavorth")}
              >
                <SovereignIcon name="settings" size={13} color="#8b949e" />
              </button>

              <button
                type="button"
                class="sv-codex-add-pill-btn"
                onClick={() => setShowAddModal(true)}
              >
                <span>Adicionar</span>
                <span class="sv-caret-down">▾</span>
              </button>
            </div>
          </header>

          {/* PLUGINS VIEW */}
          <Show when={activeTab() === "plugins"}>
            <div class="sv-codex-catalog-body">
              {/* Canais & Mensageria */}
              <Show when={channelPlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Canais & Mensageria</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={channelPlugins()}>
                    {(item) => (
                      <div class="sv-codex-card">
                        <CodexBrandIcon name={item.brandIcon} size={36} />
                        <div class="sv-codex-card-text">
                          <span class="sv-codex-card-title">{item.name}</span>
                          <span class="sv-codex-card-desc" title={item.description}>{item.description}</span>
                        </div>
                        <div class="sv-codex-card-action">
                          <button
                            type="button"
                            class={`sv-codex-action-btn ${item.installed ? "sv-installed" : ""}`}
                            title={item.installed ? "Ativo (clique para desativar)" : "Instalar e Ativar"}
                            onClick={(e) => handleToggleInstall(item, e)}
                          >
                            {item.installed ? "✓" : "+"}
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              {/* Bridges & Ferramentas */}
              <Show when={integrationPlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Bridges & Ferramentas de Produtividade</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={integrationPlugins()}>
                    {(item) => (
                      <div class="sv-codex-card">
                        <CodexBrandIcon name={item.brandIcon} size={36} />
                        <div class="sv-codex-card-text">
                          <span class="sv-codex-card-title">{item.name}</span>
                          <span class="sv-codex-card-desc" title={item.description}>{item.description}</span>
                        </div>
                        <div class="sv-codex-card-action">
                          <button
                            type="button"
                            class={`sv-codex-action-btn ${item.installed ? "sv-installed" : ""}`}
                            title={item.installed ? "Instalado (clique para remover)" : "Instalar"}
                            onClick={(e) => handleToggleInstall(item, e)}
                          >
                            {item.installed ? "✓" : "+"}
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              {/* Servidores MCP & Infraestrutura */}
              <Show when={mcpPlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Servidores MCP & Infraestrutura</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={mcpPlugins()}>
                    {(item) => (
                      <div class="sv-codex-card">
                        <CodexBrandIcon name={item.brandIcon} size={36} />
                        <div class="sv-codex-card-text">
                          <span class="sv-codex-card-title">{item.name}</span>
                          <span class="sv-codex-card-desc" title={item.description}>{item.description}</span>
                        </div>
                        <div class="sv-codex-card-action">
                          <button
                            type="button"
                            class={`sv-codex-action-btn ${item.installed ? "sv-installed" : ""}`}
                            title={item.installed ? "Ativo no MCP Bridge" : "Ativar MCP"}
                            onClick={(e) => handleToggleInstall(item, e)}
                          >
                            {item.installed ? "✓" : "+"}
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              {/* Busca & Automação Web */}
              <Show when={searchPlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Busca & Automação Web</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={searchPlugins()}>
                    {(item) => (
                      <div class="sv-codex-card">
                        <CodexBrandIcon name={item.brandIcon} size={36} />
                        <div class="sv-codex-card-text">
                          <span class="sv-codex-card-title">{item.name}</span>
                          <span class="sv-codex-card-desc" title={item.description}>{item.description}</span>
                        </div>
                        <div class="sv-codex-card-action">
                          <button
                            type="button"
                            class={`sv-codex-action-btn ${item.installed ? "sv-installed" : ""}`}
                            title={item.installed ? "Instalado" : "Instalar"}
                            onClick={(e) => handleToggleInstall(item, e)}
                          >
                            {item.installed ? "✓" : "+"}
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              {/* Memória & Guardiões do Sistema */}
              <Show when={corePlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Memória & Guardiões do Sistema</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={corePlugins()}>
                    {(item) => (
                      <div class="sv-codex-card">
                        <CodexBrandIcon name={item.brandIcon} size={36} />
                        <div class="sv-codex-card-text">
                          <span class="sv-codex-card-title">{item.name}</span>
                          <span class="sv-codex-card-desc" title={item.description}>{item.description}</span>
                        </div>
                        <div class="sv-codex-card-action">
                          <button
                            type="button"
                            class={`sv-codex-action-btn ${item.installed ? "sv-installed" : ""}`}
                            title={item.installed ? "Instalado" : "Instalar"}
                            onClick={(e) => handleToggleInstall(item, e)}
                          >
                            {item.installed ? "✓" : "+"}
                          </button>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>

          {/* SKILLS VIEW */}
          <Show when={activeTab() === "skills"}>
            <div class="sv-codex-catalog-body">
              {/* Category Filter Pills (Todas / Pessoal / Sistema) */}
              <div class="sv-codex-filter-pills-row">
                <button
                  type="button"
                  class={`sv-codex-pill ${skillFilter() === "all" ? "sv-active" : ""}`}
                  onClick={() => setSkillFilter("all")}
                >
                  Todas ({skills().length})
                </button>
                <button
                  type="button"
                  class={`sv-codex-pill ${skillFilter() === "personal" ? "sv-active" : ""}`}
                  onClick={() => setSkillFilter("personal")}
                >
                  Pessoal
                </button>
                <button
                  type="button"
                  class={`sv-codex-pill ${skillFilter() === "system" ? "sv-active" : ""}`}
                  onClick={() => setSkillFilter("system")}
                >
                  Sistema
                </button>
              </div>

              {/* Section: Habilidades Disponíveis */}
              <div class="sv-codex-section-header">
                <span>Habilidades do Sistema ({visibleItems().length})</span>
              </div>

              <div class="sv-codex-grid">
                <For each={visibleItems()}>
                  {(item) => (
                    <div class="sv-codex-card">
                      <CodexBrandIcon name={item.brandIcon} size={36} />
                      <div class="sv-codex-card-text">
                        <span class="sv-codex-card-title">{item.name}</span>
                        <span class="sv-codex-card-desc" title={item.description}>{item.description}</span>
                      </div>
                      <div class="sv-codex-card-action">
                        <button
                          type="button"
                          class={`sv-codex-action-btn ${item.installed ? "sv-installed" : ""}`}
                          title={item.installed ? "Ativa no runtime (clique para alternar)" : "Ativar habilidade"}
                          onClick={(e) => handleToggleInstall(item, e)}
                        >
                          {item.installed ? "✓" : "+"}
                        </button>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>
        </main>

        {/* Dynamic Add Modal */}
        <Show when={showAddModal()}>
          <div class="sv-modal-overlay" onClick={() => setShowAddModal(false)}>
            <div class="sv-codex-modal" onClick={(e) => e.stopPropagation()}>
              <div class="sv-codex-modal-header">
                <h2 class="sv-codex-modal-title">Adicionar Personalização</h2>
                <button
                  type="button"
                  class="sv-codex-modal-close"
                  onClick={() => setShowAddModal(false)}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleAddSubmit} class="sv-codex-modal-body">
                <div class="sv-modal-field">
                  <label class="sv-modal-label">Tipo de Extensão</label>
                  <div class="sv-modal-type-selector">
                    <button
                      type="button"
                      class={`sv-type-btn ${addType() === "mcp" ? "active" : ""}`}
                      onClick={() => setAddType("mcp")}
                    >
                      Servidor MCP
                    </button>
                    <button
                      type="button"
                      class={`sv-type-btn ${addType() === "plugin" ? "active" : ""}`}
                      onClick={() => setAddType("plugin")}
                    >
                      Plugin / Canal
                    </button>
                    <button
                      type="button"
                      class={`sv-type-btn ${addType() === "skill" ? "active" : ""}`}
                      onClick={() => setAddType("skill")}
                    >
                      Habilidade (Skill)
                    </button>
                  </div>
                </div>

                <div class="sv-modal-field">
                  <label class="sv-modal-label">Nome</label>
                  <input
                    type="text"
                    class="sv-modal-input"
                    placeholder="Ex: Supabase Direct MCP ou Clean Code Auditor"
                    value={addName()}
                    onInput={(e) => setAddName(e.currentTarget.value)}
                    required
                  />
                </div>

                <div class="sv-modal-field">
                  <label class="sv-modal-label">Descrição</label>
                  <input
                    type="text"
                    class="sv-modal-input"
                    placeholder="Breve descrição da capacidade"
                    value={addDesc()}
                    onInput={(e) => setAddDesc(e.currentTarget.value)}
                  />
                </div>

                <Show when={addType() === "mcp"}>
                  <div class="sv-modal-field">
                    <label class="sv-modal-label">Comando de Inicialização (STDIO)</label>
                    <input
                      type="text"
                      class="sv-modal-input mono"
                      placeholder="Ex: npx -y @modelcontextprotocol/server-postgres"
                      value={addCommand()}
                      onInput={(e) => setAddCommand(e.currentTarget.value)}
                    />
                  </div>
                </Show>

                <div class="sv-codex-modal-footer">
                  <button
                    type="button"
                    class="sv-modal-btn-cancel"
                    onClick={() => setShowAddModal(false)}
                  >
                    Cancelar
                  </button>
                  <button type="submit" class="sv-modal-btn-save">
                    Adicionar ao Zavorth
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Show>

        {/* Ephemeral Toast Notification */}
        <Show when={toastMessage()}>
          <div class="sv-toast-pill">
            <SovereignIcon name="check" size={13} color="#58a6ff" />
            <span>{toastMessage()}</span>
          </div>
        </Show>
      </div>
    </SovereignShellLayout>
  );
}
