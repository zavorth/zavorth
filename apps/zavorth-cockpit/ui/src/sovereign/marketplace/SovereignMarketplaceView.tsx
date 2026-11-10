import type { JSX } from "solid-js";
import { createSignal, createMemo, For, Show } from "solid-js";
import { SovereignShellLayout } from "../shell/SovereignShellLayout.tsx";
import { SovereignIcon, type IconName } from "../ui/SovereignIcon.tsx";

export type ExtensionType = "channel" | "mcp" | "skill";

export interface ExtensionItem {
  id: string;
  name: string;
  type: ExtensionType;
  typeLabel: string;
  icon: IconName;
  description: string;
  installed: boolean;
  connected?: boolean;
  primary?: boolean;
  envVar?: string;
  command?: string;
  toolsCount?: number;
  author: string;
}

export function SovereignMarketplaceView(): JSX.Element {
  const [selectedTab, setSelectedTab] = createSignal<"all" | "channel" | "mcp" | "skill" | "installed">("all");
  const [searchQuery, setSearchQuery] = createSignal("");
  const [activeDrawerItem, setActiveDrawerItem] = createSignal<ExtensionItem | null>(null);
  const [toastMessage, setToastMessage] = createSignal<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 2500);
  };

  const [extensions, setExtensions] = createSignal<ExtensionItem[]>([
    // Channels
    {
      id: "telegram",
      name: "Telegram Bot",
      type: "channel",
      typeLabel: "Channel",
      icon: "send",
      description: "Direct messaging gateway and autonomous chat ingress via Telegram Bot API",
      installed: true,
      connected: true,
      primary: true,
      envVar: "TELEGRAM_BOT_TOKEN",
      author: "Zavorth Core",
    },
    {
      id: "discord",
      name: "Discord Bridge",
      type: "channel",
      typeLabel: "Channel",
      icon: "message-square",
      description: "Community server orchestration and streaming agent responses to Discord channels",
      installed: false,
      connected: false,
      primary: false,
      envVar: "DISCORD_BOT_TOKEN",
      author: "Community",
    },
    {
      id: "slack",
      name: "Slack Integration",
      type: "channel",
      typeLabel: "Channel",
      icon: "channels",
      description: "Workspace bot with threaded replies, slash commands, and team notifications",
      installed: false,
      connected: false,
      primary: false,
      envVar: "SLACK_BOT_TOKEN",
      author: "Zavorth Core",
    },
    {
      id: "whatsapp",
      name: "WhatsApp Webhook",
      type: "channel",
      typeLabel: "Channel",
      icon: "message-square",
      description: "Meta Cloud API webhook ingress for end-to-end user communication",
      installed: false,
      connected: false,
      primary: false,
      envVar: "WHATSAPP_API_KEY",
      author: "Zavorth Core",
    },

    // MCP Servers
    {
      id: "github-mcp",
      name: "GitHub MCP",
      type: "mcp",
      typeLabel: "MCP Server",
      icon: "globe",
      description: "Inspect repositories, pull requests, issues, and commit histories",
      installed: true,
      connected: true,
      command: "npx -y @modelcontextprotocol/server-github",
      toolsCount: 14,
      author: "Model Context Protocol",
    },
    {
      id: "postgres-mcp",
      name: "PostgreSQL MCP",
      type: "mcp",
      typeLabel: "MCP Server",
      icon: "database",
      description: "Inspect database schema, execute read-only queries, and verify table migrations",
      installed: true,
      connected: true,
      command: "npx -y @modelcontextprotocol/server-postgres",
      toolsCount: 8,
      author: "Model Context Protocol",
    },
    {
      id: "sqlite-mcp",
      name: "SQLite MCP",
      type: "mcp",
      typeLabel: "MCP Server",
      icon: "database",
      description: "Direct querying, schema auditing, and transactional verification for SQLite",
      installed: true,
      connected: true,
      command: "npx -y @modelcontextprotocol/server-sqlite",
      toolsCount: 6,
      author: "Zavorth Core",
    },
    {
      id: "puppeteer-mcp",
      name: "Browser & Puppeteer MCP",
      type: "mcp",
      typeLabel: "MCP Server",
      icon: "globe",
      description: "Headless Chrome navigation, DOM extraction, and visual regression capture",
      installed: true,
      connected: true,
      command: "npx -y @modelcontextprotocol/server-puppeteer",
      toolsCount: 10,
      author: "Model Context Protocol",
    },
    {
      id: "filesystem-mcp",
      name: "Filesystem Workspace MCP",
      type: "mcp",
      typeLabel: "MCP Server",
      icon: "folder",
      description: "Secure scoped filesystem operations with atomic diff verification",
      installed: true,
      connected: true,
      command: "npx -y @modelcontextprotocol/server-filesystem",
      toolsCount: 11,
      author: "Model Context Protocol",
    },

    // Skills & Rules
    {
      id: "code-review",
      name: "Strict Clean-Code Reviewer",
      type: "skill",
      typeLabel: "Skill",
      icon: "check",
      description: "Anti-regression audits, zero dead code enforcement, and clean architecture contracts",
      installed: true,
      connected: true,
      author: "Zavorth Architect",
    },
    {
      id: "security-audit",
      name: "Security & Bounds Auditor",
      type: "skill",
      typeLabel: "Skill",
      icon: "shield",
      description: "Boundary schema validation, secret leakage prevention, and fail-safe error handling",
      installed: true,
      connected: true,
      author: "Zavorth Security",
    },
    {
      id: "web-research",
      name: "Autonomous Web Researcher",
      type: "skill",
      typeLabel: "Skill",
      icon: "search",
      description: "Synthesis of live documentation, official releases, and API specifications",
      installed: true,
      connected: true,
      author: "Zavorth Research",
    },
    {
      id: "git-operations",
      name: "Git Operations & Rollback",
      type: "skill",
      typeLabel: "Skill",
      icon: "rollback",
      description: "Atomic commit generation, branch state verification, and surgical rollback capability",
      installed: true,
      connected: true,
      author: "Zavorth Core",
    },
  ]);

  const filteredExtensions = createMemo(() => {
    const tab = selectedTab();
    const query = searchQuery().trim().toLowerCase();

    return extensions().filter((item) => {
      // Tab filter
      if (tab === "installed" && !item.installed) return false;
      if (tab !== "all" && tab !== "installed" && item.type !== tab) return false;

      // Search query filter
      if (query) {
        const matchesName = item.name.toLowerCase().includes(query);
        const matchesDesc = item.description.toLowerCase().includes(query);
        const matchesType = item.typeLabel.toLowerCase().includes(query);
        if (!matchesName && !matchesDesc && !matchesType) return false;
      }

      return true;
    });
  });

  const channelsCount = createMemo(() => extensions().filter((e) => e.type === "channel").length);
  const mcpCount = createMemo(() => extensions().filter((e) => e.type === "mcp").length);
  const skillsCount = createMemo(() => extensions().filter((e) => e.type === "skill").length);
  const installedCount = createMemo(() => extensions().filter((e) => e.installed).length);

  const handleToggleInstall = (item: ExtensionItem, e: MouseEvent) => {
    e.stopPropagation();
    const nextState = !item.installed;
    setExtensions((prev) =>
      prev.map((ext) =>
        ext.id === item.id
          ? {
              ...ext,
              installed: nextState,
              connected: nextState,
            }
          : ext,
      ),
    );
    showToast(nextState ? `Installed ${item.name}` : `Uninstalled ${item.name}`);
  };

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
      <div class="sv-marketplace-page">
        {/* Sleek, Modern Header */}
        <header class="sv-market-header">
          <div class="sv-market-title-wrap">
            <h1 class="sv-market-title">Extensions & Marketplace</h1>
            <span class="sv-market-sub">Unified hub for channels, MCP servers, and agent capabilities</span>
          </div>

          <div class="sv-market-top-actions">
            <div class="sv-market-search-box">
              <SovereignIcon name="search" size={13} color="#6e7681" />
              <input
                type="text"
                class="sv-market-search-input"
                placeholder="Search extensions, channels, MCPs..."
                value={searchQuery()}
                onInput={(e) => setSearchQuery(e.currentTarget.value)}
              />
            </div>
          </div>
        </header>

        {/* Minimal Category Tabs */}
        <div class="sv-market-tabs-bar">
          <div class="sv-market-tabs">
            <button
              type="button"
              class={`sv-market-tab ${selectedTab() === "all" ? "sv-active" : ""}`}
              onClick={() => setSelectedTab("all")}
            >
              All <span class="sv-tab-count">{extensions().length}</span>
            </button>
            <button
              type="button"
              class={`sv-market-tab ${selectedTab() === "channel" ? "sv-active" : ""}`}
              onClick={() => setSelectedTab("channel")}
            >
              Channels <span class="sv-tab-count">{channelsCount()}</span>
            </button>
            <button
              type="button"
              class={`sv-market-tab ${selectedTab() === "mcp" ? "sv-active" : ""}`}
              onClick={() => setSelectedTab("mcp")}
            >
              MCP Servers <span class="sv-tab-count">{mcpCount()}</span>
            </button>
            <button
              type="button"
              class={`sv-market-tab ${selectedTab() === "skill" ? "sv-active" : ""}`}
              onClick={() => setSelectedTab("skill")}
            >
              Skills <span class="sv-tab-count">{skillsCount()}</span>
            </button>
            <button
              type="button"
              class={`sv-market-tab ${selectedTab() === "installed" ? "sv-active" : ""}`}
              onClick={() => setSelectedTab("installed")}
            >
              Installed <span class="sv-tab-count">{installedCount()}</span>
            </button>
          </div>
        </div>

        {/* Extensions Grid */}
        <div class="sv-market-content">
          <Show
            when={filteredExtensions().length > 0}
            fallback={
              <div class="sv-market-empty">
                <span>No extensions found matching your filter.</span>
              </div>
            }
          >
            <div class="sv-market-grid">
              <For each={filteredExtensions()}>
                {(ext) => (
                  <div
                    class="sv-extension-card"
                    onClick={() => setActiveDrawerItem(ext)}
                  >
                    <div class="sv-ext-card-header">
                      <div class="sv-ext-icon-box">
                        <SovereignIcon name={ext.icon} size={16} color="#c9d1d9" />
                      </div>
                      <span class="sv-ext-type-tag">{ext.typeLabel}</span>
                    </div>

                    <div class="sv-ext-card-body">
                      <div class="sv-ext-name-row">
                        <span class="sv-ext-name">{ext.name}</span>
                        <Show when={ext.primary}>
                          <span class="sv-ext-primary-badge">Primary</span>
                        </Show>
                      </div>
                      <p class="sv-ext-desc">{ext.description}</p>
                    </div>

                    <div class="sv-ext-card-footer">
                      <div class="sv-ext-status">
                        <Show when={ext.installed}>
                          <span class="sv-ext-status-active">
                            {ext.type === "channel" && ext.connected ? "Connected" : "Installed"}
                          </span>
                        </Show>
                        <Show when={!ext.installed}>
                          <span class="sv-ext-status-available">Available</span>
                        </Show>
                      </div>

                      <div class="sv-ext-actions">
                        <button
                          type="button"
                          class="sv-ext-btn-configure"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveDrawerItem(ext);
                          }}
                        >
                          Configure
                        </button>
                        <button
                          type="button"
                          class={`sv-ext-btn-toggle ${ext.installed ? "sv-installed" : ""}`}
                          onClick={(e) => handleToggleInstall(ext, e)}
                        >
                          {ext.installed ? "Disable" : "Install"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>

        {/* Configuration Drawer */}
        <Show when={activeDrawerItem()}>
          <div class="sv-modal-overlay" onClick={() => setActiveDrawerItem(null)}>
            <div class="sv-drawer-dialog" onClick={(e) => e.stopPropagation()}>
              <div class="sv-drawer-header">
                <div class="sv-drawer-title-group">
                  <div class="sv-ext-icon-box">
                    <SovereignIcon name={activeDrawerItem()!.icon} size={16} color="#c9d1d9" />
                  </div>
                  <div>
                    <h2 class="sv-drawer-title">{activeDrawerItem()!.name}</h2>
                    <span class="sv-drawer-subtitle">{activeDrawerItem()!.typeLabel} · By {activeDrawerItem()!.author}</span>
                  </div>
                </div>

                <button
                  type="button"
                  class="sv-modal-close"
                  onClick={() => setActiveDrawerItem(null)}
                >
                  <SovereignIcon name="close" size={13} color="#8b949e" />
                </button>
              </div>

              <div class="sv-drawer-body">
                <p class="sv-drawer-desc">{activeDrawerItem()!.description}</p>

                {/* Channel-specific Configuration */}
                <Show when={activeDrawerItem()!.type === "channel"}>
                  <div class="sv-drawer-section">
                    <h3 class="sv-section-heading">Channel Credentials & Ingress</h3>
                    <div class="sv-form-field">
                      <label class="sv-form-label">Environment Variable Reference</label>
                      <input
                        type="text"
                        class="sv-form-input mono"
                        value={activeDrawerItem()!.envVar || "BOT_TOKEN"}
                        readOnly
                      />
                      <span class="sv-form-hint">
                        Per architectural contracts, secrets are read strictly from process environment.
                      </span>
                    </div>

                    <div class="sv-form-field">
                      <label class="sv-form-label">Control Surface</label>
                      <div class="sv-drawer-check-row">
                        <span class="sv-check-label">Primary Control Surface</span>
                        <span class="sv-check-val">{activeDrawerItem()!.primary ? "Enabled" : "Secondary"}</span>
                      </div>
                    </div>

                    <div style={{ "margin-top": "16px" }}>
                      <button
                        type="button"
                        class="sv-drawer-btn-ping"
                        onClick={() => showToast(`Sent health check ping to ${activeDrawerItem()!.name}`)}
                      >
                        <SovereignIcon name="pulse" size={12} color="#58a6ff" />
                        <span>Test Connection</span>
                      </button>
                    </div>
                  </div>
                </Show>

                {/* MCP-specific Configuration */}
                <Show when={activeDrawerItem()!.type === "mcp"}>
                  <div class="sv-drawer-section">
                    <h3 class="sv-section-heading">MCP Server Runtime</h3>
                    <div class="sv-form-field">
                      <label class="sv-form-label">Runtime Execution Command</label>
                      <input
                        type="text"
                        class="sv-form-input mono"
                        value={activeDrawerItem()!.command || "npx @modelcontextprotocol/server"}
                        readOnly
                      />
                    </div>

                    <div class="sv-form-field">
                      <label class="sv-form-label">Exposed Tools</label>
                      <div class="sv-tools-badge-wrap">
                        <span class="sv-tools-pill">{activeDrawerItem()!.toolsCount || 8} tools registered</span>
                        <span class="sv-tools-pill">Schema validated</span>
                        <span class="sv-tools-pill">Auto-sandboxed</span>
                      </div>
                    </div>
                  </div>
                </Show>

                {/* Skill-specific Information */}
                <Show when={activeDrawerItem()!.type === "skill"}>
                  <div class="sv-drawer-section">
                    <h3 class="sv-section-heading">Capability Rules</h3>
                    <p class="sv-skill-policy-text">
                      This capability is integrated into the system prompt and function orchestration pipeline. It activates automatically when relevant tasks are dispatched.
                    </p>
                  </div>
                </Show>
              </div>

              <div class="sv-drawer-footer">
                <button
                  type="button"
                  class="sv-modal-cancel-btn"
                  onClick={() => setActiveDrawerItem(null)}
                >
                  Close
                </button>
                <button
                  type="button"
                  class="sv-modal-confirm-btn"
                  onClick={() => {
                    showToast(`Saved settings for ${activeDrawerItem()!.name}`);
                    setActiveDrawerItem(null);
                  }}
                >
                  Save Settings
                </button>
              </div>
            </div>
          </div>
        </Show>

        {/* Ephemeral Toast */}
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
