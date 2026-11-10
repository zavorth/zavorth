import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon } from "../ui/SovereignIcon.tsx";
import { CodexBrandIcon } from "./CodexBrandIcons.tsx";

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
}

export function SovereignMarketplaceView(): JSX.Element {
  const [activeTab, setActiveTab] = createSignal<CodexTab>("plugins");
  const [skillFilter, setSkillFilter] = createSignal<SkillFilter>("all");
  const [searchQuery, setSearchQuery] = createSignal("");
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  // Sovereign extensions catalog matching Codex structure and real capabilities
  const [items, setItems] = createSignal<CodexMarketItem[]>([
    // PLUGINS - Top / Destaques
    {
      id: "health",
      name: "Health",
      category: "plugins",
      section: "top",
      brandIcon: "health",
      description: "Explore your health data in Zavorth",
      installed: false,
      hasInfo: true,
    },
    {
      id: "github",
      name: "GitHub",
      category: "plugins",
      section: "top",
      brandIcon: "github",
      description: "Triage PRs, issues, CI, and publish flows",
      installed: true,
    },
    {
      id: "remote-desktop",
      name: "Remote Desktop Commander",
      category: "plugins",
      section: "top",
      brandIcon: "remote-desktop",
      description: "Use your computer from chat",
      installed: false,
    },
    {
      id: "supabase",
      name: "Supabase",
      category: "plugins",
      section: "top",
      brandIcon: "supabase",
      description: "Manage and query databases",
      installed: true,
    },

    // PLUGINS - Novos e imperdíveis >
    {
      id: "icloud-mail",
      name: "iCloud Mail",
      category: "plugins",
      section: "new",
      brandIcon: "icloud-mail",
      description: "Read and manage iCloud email",
      installed: false,
    },
    {
      id: "icloud-cal",
      name: "iCloud Calendar",
      category: "plugins",
      section: "new",
      brandIcon: "icloud-calendar",
      description: "Read and manage iCloud events",
      installed: false,
    },
    {
      id: "elevenlabs",
      name: "ElevenLabs",
      category: "plugins",
      section: "new",
      brandIcon: "elevenlabs",
      description: "Voice agents and media synthesis",
      installed: false,
    },
    {
      id: "tripsy",
      name: "Tripsy",
      category: "plugins",
      section: "new",
      brandIcon: "tripsy",
      description: "Plan and organize your trips",
      installed: false,
    },
    {
      id: "sonos",
      name: "Sonos",
      category: "plugins",
      section: "new",
      brandIcon: "sonos",
      description: "Control your Sonos sound system",
      installed: false,
    },
    {
      id: "hevy",
      name: "Hevy",
      category: "plugins",
      section: "new",
      brandIcon: "hevy",
      description: "Gym workout plans and insights",
      installed: false,
    },

    // PLUGINS - Pequenas empresas >
    {
      id: "dropbox",
      name: "Dropbox",
      category: "plugins",
      section: "business",
      brandIcon: "dropbox",
      description: "Find, create, and take action",
      installed: false,
    },
    {
      id: "hubspot",
      name: "HubSpot",
      category: "plugins",
      section: "business",
      brandIcon: "hubspot",
      description: "Insights to action in HubSpot",
      installed: false,
    },
    {
      id: "stripe",
      name: "Stripe",
      category: "plugins",
      section: "business",
      brandIcon: "stripe",
      description: "Accept payments, grow revenue.",
      installed: false,
    },
    {
      id: "canva",
      name: "Canva",
      category: "plugins",
      section: "business",
      brandIcon: "canva",
      description: "Create, review, edit designs",
      installed: false,
    },
    {
      id: "gusto",
      name: "Gusto",
      category: "plugins",
      section: "business",
      brandIcon: "gusto",
      description: "People and payroll, made easy",
      installed: false,
    },
    {
      id: "chatgpt-ads",
      name: "ChatGPT Ads Manager",
      category: "plugins",
      section: "business",
      brandIcon: "chatgpt-ads",
      description: "Manage ads and performance",
      installed: false,
    },

    // PLUGINS - Produtividade & Canais >
    {
      id: "notion",
      name: "Notion",
      category: "plugins",
      section: "productivity",
      brandIcon: "notion",
      description: "Sync workspaces, pages, databases, and docs",
      installed: true,
    },
    {
      id: "google-calendar",
      name: "Google Calendar",
      category: "plugins",
      section: "productivity",
      brandIcon: "google-calendar",
      description: "Read and manage workspace calendar events",
      installed: false,
    },
    {
      id: "telegram",
      name: "Telegram Bot",
      category: "plugins",
      section: "productivity",
      brandIcon: "telegram",
      description: "Direct messaging gateway and autonomous chat ingress",
      installed: true,
    },
    {
      id: "discord",
      name: "Discord Bridge",
      category: "plugins",
      section: "productivity",
      brandIcon: "discord",
      description: "Community server orchestration and streaming agent responses",
      installed: false,
    },
    {
      id: "slack",
      name: "Slack Integration",
      category: "plugins",
      section: "productivity",
      brandIcon: "slack",
      description: "Workspace bot with threaded replies and slash commands",
      installed: false,
    },
    {
      id: "whatsapp",
      name: "WhatsApp Webhook",
      category: "plugins",
      section: "productivity",
      brandIcon: "whatsapp",
      description: "Meta Cloud API webhook ingress for direct communication",
      installed: false,
    },

    // PLUGINS - Servidores MCP & Bancos >
    {
      id: "postgres-mcp",
      name: "PostgreSQL MCP",
      category: "plugins",
      section: "infrastructure",
      brandIcon: "postgres",
      description: "Inspect schema, execute read-only queries, verify migrations",
      installed: true,
    },
    {
      id: "sqlite-mcp",
      name: "SQLite MCP",
      category: "plugins",
      section: "infrastructure",
      brandIcon: "sqlite",
      description: "Direct querying, schema auditing, transactional verification",
      installed: true,
    },
    {
      id: "puppeteer-mcp",
      name: "Browser & Puppeteer MCP",
      category: "plugins",
      section: "infrastructure",
      brandIcon: "puppeteer",
      description: "Headless Chrome navigation, DOM extraction, visual regression",
      installed: true,
    },
    {
      id: "filesystem-mcp",
      name: "Filesystem Workspace MCP",
      category: "plugins",
      section: "infrastructure",
      brandIcon: "filesystem",
      description: "Secure scoped filesystem operations with atomic diff verification",
      installed: true,
    },

    // SKILLS (Habilidades) - Matching frame 05 exactly
    {
      id: "skill-agents",
      name: "Agents",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Mandatory agent behavior, safety, data-loss prevention, and guidelines",
      installed: true,
      filterGroup: "personal",
    },
    {
      id: "skill-arquiteto",
      name: "Arquiteto",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "System Architect Engineer — planeja e implementa soluções de software completas",
      installed: true,
      filterGroup: "personal",
    },
    {
      id: "skill-clean-code",
      name: "Clean Code",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Mandatory clean-code standards covering dead-code, typing, and zero lock-in",
      installed: true,
      filterGroup: "personal",
    },
    {
      id: "skill-codigo-limpo",
      name: "Codigo Limpo",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Escreve, revisa e refatora código seguindo os princípios de Clean Code",
      installed: true,
      filterGroup: "personal",
    },
    {
      id: "skill-computer-use",
      name: "Computer Use Zavorth",
      category: "skills",
      section: "installed",
      brandIcon: "terminal-chip",
      description: "Use when a task requires observing or operating desktop applications",
      installed: true,
      filterGroup: "personal",
    },
    {
      id: "skill-computer-hermes",
      name: "Computer Use Hermes Reference",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Reference the Hermes Agent desktop-control workflow and vision-action patterns",
      installed: true,
      filterGroup: "system",
    },
    {
      id: "skill-rea",
      name: "Reverse Engineer Anything",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Reverse engineer native, managed, Electron/JavaScript, and web targets with REA",
      installed: true,
      filterGroup: "personal",
    },
    {
      id: "skill-typesafe-ai",
      name: "Typesafe AI",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Build AI-powered software with strict schema boundaries and typed contracts",
      installed: true,
      filterGroup: "system",
    },
    {
      id: "skill-security-audit",
      name: "Security & Bounds Auditor",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Boundary schema validation, secret leakage prevention, and fail-safe handling",
      installed: true,
      filterGroup: "system",
    },
    {
      id: "skill-web-research",
      name: "Autonomous Web Researcher",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Synthesis of live documentation, official releases, and API specifications",
      installed: true,
      filterGroup: "personal",
    },
    {
      id: "skill-git-ops",
      name: "Git Operations & Rollback",
      category: "skills",
      section: "installed",
      brandIcon: "skill-cube",
      description: "Atomic commit generation, branch state verification, and surgical rollback",
      installed: true,
      filterGroup: "personal",
    },
  ]);

  const handleToggleInstall = (item: CodexMarketItem, e: MouseEvent) => {
    e.stopPropagation();
    const nextState = !item.installed;
    setItems((prev) =>
      prev.map((i) => (i.id === item.id ? { ...i, installed: nextState } : i))
    );
    showToast(nextState ? `Instalado: ${item.name}` : `Desinstalado: ${item.name}`);
  };

  const installedPlugins = createMemo(() =>
    items().filter((i) => i.category === "plugins" && i.installed)
  );

  const installedSkills = createMemo(() =>
    items().filter((i) => i.category === "skills" && i.installed)
  );

  // Filtered lists for the active tab and search
  const visibleItems = createMemo(() => {
    const tab = activeTab();
    const q = searchQuery().trim().toLowerCase();
    const filter = skillFilter();

    return items().filter((i) => {
      if (i.category !== tab) return false;
      if (tab === "skills" && filter !== "all" && i.filterGroup !== filter) return false;
      if (q) {
        return (
          i.name.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  });

  // Section subsets for Plugins
  const topPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "top")
  );
  const newPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "new")
  );
  const businessPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "business")
  );
  const productivityPlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "productivity")
  );
  const infrastructurePlugins = createMemo(() =>
    visibleItems().filter((i) => i.section === "infrastructure")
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
        {/* Left Sub-Sidebar (Personalizar - Exactly like Codex) */}
        <aside class="sv-codex-subsidebar">
          <div class="sv-codex-subsidebar-header">
            <span class="sv-codex-subsidebar-title">Personalizar</span>
            <button type="button" class="sv-codex-icon-btn" title="Buscar">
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
            <div class="sv-codex-section-label">Instalados</div>
            <Show
              when={activeTab() === "plugins" ? installedPlugins().length > 0 : installedSkills().length > 0}
              fallback={
                <div class="sv-codex-empty-installed">
                  Nenhum {activeTab() === "plugins" ? "plugin" : "habilidade"} instalado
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
                {activeTab() === "plugins" ? "Plugins" : "Habilidades"}
              </h1>
              <Show when={activeTab() === "skills"}>
                <span class="sv-codex-subtitle">
                  Amplie o Zavorth com habilidades específicas para tarefas
                </span>
              </Show>
            </div>

            <div class="sv-codex-header-controls">
              <div class="sv-codex-search-wrap">
                <SovereignIcon name="search" size={13} color="#6e7681" />
                <input
                  type="text"
                  class="sv-codex-search-input"
                  placeholder={activeTab() === "plugins" ? "Procurar plugins" : "Buscar habilidades"}
                  value={searchQuery()}
                  onInput={(e) => setSearchQuery(e.currentTarget.value)}
                />
              </div>

              <button
                type="button"
                class="sv-codex-ctrl-btn"
                title="Atualizar"
                onClick={() => showToast("Catálogo atualizado")}
              >
                <SovereignIcon name="refresh" size={13} color="#8b949e" />
              </button>

              <button
                type="button"
                class="sv-codex-ctrl-btn"
                title="Configurações"
                onClick={() => showToast("Configurações do marketplace")}
              >
                <SovereignIcon name="settings" size={13} color="#8b949e" />
              </button>

              <button
                type="button"
                class="sv-codex-add-pill-btn"
                onClick={() => showToast("Adicionar plugin customizado ou MCP")}
              >
                <span>Adicionar</span>
                <span class="sv-caret-down">▾</span>
              </button>
            </div>
          </header>

          {/* PLUGINS VIEW */}
          <Show when={activeTab() === "plugins"}>
            <div class="sv-codex-catalog-body">
              {/* Top Featured 4 Plugins */}
              <Show when={topPlugins().length > 0}>
                <div class="sv-codex-grid">
                  <For each={topPlugins()}>
                    {(item) => (
                      <div class="sv-codex-card">
                        <CodexBrandIcon name={item.brandIcon} size={36} />
                        <div class="sv-codex-card-text">
                          <span class="sv-codex-card-title">{item.name}</span>
                          <span class="sv-codex-card-desc" title={item.description}>{item.description}</span>
                        </div>
                        <div class="sv-codex-card-action">
                          <Show
                            when={!item.hasInfo}
                            fallback={
                              <button
                                type="button"
                                class="sv-codex-action-btn sv-info"
                                title="Informações"
                                onClick={() => showToast(`Informações de ${item.name}`)}
                              >
                                ⓘ
                              </button>
                            }
                          >
                            <button
                              type="button"
                              class={`sv-codex-action-btn ${item.installed ? "sv-installed" : ""}`}
                              title={item.installed ? "Instalado (clique para remover)" : "Instalar"}
                              onClick={(e) => handleToggleInstall(item, e)}
                            >
                              {item.installed ? "✓" : "+"}
                            </button>
                          </Show>
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              {/* Section: Novos e imperdíveis > */}
              <Show when={newPlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Novos e imperdíveis</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={newPlugins()}>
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

              {/* Section: Pequenas empresas > */}
              <Show when={businessPlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Pequenas empresas</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={businessPlugins()}>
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

              {/* Section: Produtividade & Canais > */}
              <Show when={productivityPlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Produtividade</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={productivityPlugins()}>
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

              {/* Section: Servidores MCP & Infraestrutura > */}
              <Show when={infrastructurePlugins().length > 0}>
                <div class="sv-codex-section-header">
                  <span>Servidores MCP & Banco de Dados</span>
                  <span class="sv-codex-chevron">›</span>
                </div>
                <div class="sv-codex-grid">
                  <For each={infrastructurePlugins()}>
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
            </div>
          </Show>

          {/* SKILLS VIEW (Exactly like Frame 05!) */}
          <Show when={activeTab() === "skills"}>
            <div class="sv-codex-catalog-body">
              {/* Category Filter Pills (Pessoal / Sistema) */}
              <div class="sv-codex-filter-pills-row">
                <button
                  type="button"
                  class={`sv-codex-pill ${skillFilter() === "all" ? "sv-active" : ""}`}
                  onClick={() => setSkillFilter("all")}
                >
                  Todas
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

              {/* Section: Instaladas */}
              <div class="sv-codex-section-header">
                <span>Instaladas</span>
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
                          title={item.installed ? "Instalada (clique para alternar)" : "Instalar"}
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
