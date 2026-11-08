import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Authoritative 56 Route Definitions mirroring apps/zavorth-cockpit/ui/src/app-route-paths.ts
 */
export const APP_ROUTE_DEFINITIONS = {
  settings: { path: "/settings" },
  chat: { path: "/chat" },
  terminal: { path: "/terminal" },
  dashboard: { path: "/dashboard" },
  dashboards: { path: "/dashboards" },
  custodian: { path: "/custodian" },
  "new-session": { path: "/new" },
  activity: { path: "/activity" },
  meetings: { path: "/meetings" },
  apps: { path: "/apps" },
  portals: { path: "/portals" },
  templates: { path: "/templates" },
  agents: { path: "/settings/agents" },
  channels: { path: "/settings/channels", aliases: ["/channels"] },
  connection: { path: "/settings/connection" },
  config: { path: "/settings/general", aliases: ["/config"] },
  profile: { path: "/settings/profile", aliases: ["/profile"] },
  communications: { path: "/settings/communications", aliases: ["/communications"] },
  appearance: { path: "/settings/appearance", aliases: ["/appearance"] },
  codex: { path: "/settings/codex", aliases: ["/codex"] },
  device: { path: "/settings/device" },
  "device-permissions": { path: "/settings/device/permissions" },
  notifications: { path: "/settings/notifications" },
  security: { path: "/settings/security" },
  secrets: { path: "/settings/secrets" },
  advanced: { path: "/settings/advanced" },
  approvals: { path: "/settings/approvals" },
  automation: { path: "/settings/automation", aliases: ["/automation"] },
  mcp: { path: "/settings/mcp", aliases: ["/mcp"] },
  memory: { path: "/settings/memory" },
  search: { path: "/settings/search" },
  talk: { path: "/settings/talk" },
  infrastructure: { path: "/settings/infrastructure", aliases: ["/infrastructure"] },
  labs: { path: "/settings/labs" },
  updates: { path: "/settings/updates" },
  about: { path: "/settings/about" },
  "ai-agents": { path: "/settings/ai-agents", aliases: ["/ai-agents"] },
  "model-setup": { path: "/settings/model-setup", aliases: ["/model-setup"] },
  "model-providers": { path: "/settings/model-providers", aliases: ["/model-providers"] },
  "memory-import": { path: "/memory-import", aliases: ["/settings/memory-import"] },
  workboard: { path: "/workboard" },
  worktrees: { path: "/worktrees", aliases: ["/settings/worktrees"] },
  sessions: { path: "/sessions", aliases: ["/settings/sessions"] },
  systems: { path: "/systems" },
  usage: { path: "/usage" },
  debug: { path: "/debug" },
  logs: { path: "/logs" },
  "skill-workshop": { path: "/skills/workshop" },
  skills: { path: "/skills" },
  "skill-settings": { path: "/settings/skills" },
  plugins: { path: "/plugins" },
  "plugin-settings": { path: "/settings/plugins" },
  cron: { path: "/automations", aliases: ["/cron"] },
  devices: { path: "/settings/devices", aliases: ["/nodes"] },
  "cloud-workers": { path: "/settings/cloud-workers" },
  plugin: { path: "/plugin" },
} as const;

export type RouteId = keyof typeof APP_ROUTE_DEFINITIONS;
export const APP_ROUTE_IDS = Object.keys(APP_ROUTE_DEFINITIONS) as RouteId[];

export interface SmokeRouteItem {
  readonly id: RouteId;
  readonly path: string;
  readonly aliases: readonly string[];
}

export const SMOKE_ROUTE_ITEMS: readonly SmokeRouteItem[] = APP_ROUTE_IDS.map((id) => {
  const def = APP_ROUTE_DEFINITIONS[id];
  return {
    id,
    path: def.path,
    aliases: "aliases" in def ? (def.aliases as readonly string[]) : [],
  };
});

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(here, "../../../../dist/control-ui");

function resolveMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
      return "text/html; charset=utf-8";
    case ".js":
    case ".mjs":
      return "application/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
    case ".webmanifest":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".ico":
      return "image/x-icon";
    case ".woff2":
      return "font/woff2";
    case ".ttf":
      return "font/ttf";
    default:
      return "application/octet-stream";
  }
}

describe("Zavorth Cockpit 56-Route DOM Smoke Test Suite", () => {
  let server: http.Server;
  let baseUrl: string;
  let browser: Browser;

  const openSockets = new Set<import("node:net").Socket>();

  beforeAll(async () => {
    if (!fs.existsSync(distDir) || !fs.existsSync(path.join(distDir, "index.html"))) {
      throw new Error(
        `Control UI production bundle not found at ${distDir}. Run 'npm run build' first.`,
      );
    }

    server = http.createServer((req, res) => {
      try {
        const parsedUrl = new URL(req.url ?? "/", "http://127.0.0.1");
        let diskPath = path.join(distDir, decodeURIComponent(parsedUrl.pathname));

        if (!fs.existsSync(diskPath) || fs.statSync(diskPath).isDirectory()) {
          diskPath = path.join(distDir, "index.html");
        }

        const mimeType = resolveMimeType(diskPath);
        res.writeHead(200, {
          "Content-Type": mimeType,
          "Cache-Control": "no-cache",
        });
        const stream = fs.createReadStream(diskPath);
        stream.on("error", () => {
          if (!res.headersSent) res.writeHead(404);
          res.end();
        });
        req.on("close", () => {
          stream.destroy();
        });
        stream.pipe(res);
      } catch {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      }
    });

    server.on("connection", (socket) => {
      openSockets.add(socket);
      socket.once("close", () => {
        openSockets.delete(socket);
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (address && typeof address === "object") {
          baseUrl = `http://127.0.0.1:${address.port}/`;
        }
        resolve();
      });
    });

    browser = await chromium.launch({
      headless: true,
      args: ["--disable-gpu", "--no-sandbox"],
    });
  }, 30_000);

  afterAll(async () => {
    if (browser) {
      try {
        await Promise.race([
          browser.close(),
          new Promise<void>((resolve) => setTimeout(resolve, 5000)),
        ]);
      } catch {
        // Safe disposal
      }
    }
    if (server) {
      try {
        for (const socket of openSockets) {
          socket.destroy();
        }
        openSockets.clear();
        if (typeof server.closeAllConnections === "function") {
          server.closeAllConnections();
        }
        server.unref();
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => resolve(), 3000);
          server.close(() => {
            clearTimeout(timer);
            resolve();
          });
        });
      } catch {
        // Safe disposal
      }
    }
  }, 15_000);

  it("verifies the route catalog contains exactly 56 unique sovereign routes", () => {
    expect(APP_ROUTE_IDS).toHaveLength(56);
    expect(SMOKE_ROUTE_ITEMS).toHaveLength(56);

    const ids = new Set(SMOKE_ROUTE_ITEMS.map((r) => r.id));
    expect(ids.size).toBe(56);

    const paths = new Set(SMOKE_ROUTE_ITEMS.map((r) => r.path));
    expect(paths.size).toBe(56);
  });

  it("mounts all 56 sovereign routes cleanly without unhandled exceptions or white-screens", async () => {
    expect(SMOKE_ROUTE_ITEMS).toHaveLength(56);

    const context: BrowserContext = await browser.newContext();
    await context.addInitScript(() => {
      window.addEventListener("DOMContentLoaded", () => {
        window.dispatchEvent(new CustomEvent("zavorth-control-ui-rendered"));
      });
    });
    const page: Page = await context.newPage();

    const pageErrors: Array<{ routeId: string; path: string; error: string }> = [];
    let activeRoute: SmokeRouteItem = SMOKE_ROUTE_ITEMS[0]!;

    page.on("pageerror", (err) => {
      pageErrors.push({
        routeId: activeRoute.id,
        path: activeRoute.path,
        error: String(err?.stack ?? err?.message ?? err),
      });
    });

    for (const route of SMOKE_ROUTE_ITEMS) {
      activeRoute = route;
      const cleanPath = route.path.replace(/^\/+/, "");
      const targetUrl = new URL(cleanPath, baseUrl).href;

      const response = await page.goto(targetUrl, {
        waitUntil: "domcontentloaded",
        timeout: 15_000,
      });

      expect(response?.status()).toBe(200);

      // Validate core DOM root or sovereign app surface presence
      // Matches #app, .zc-app-surface, or custom element zavorth-app / zavorth-app-shell
      const coreDomRoot = page.locator(
        "zavorth-app, #app, .zc-app-surface, zavorth-app-shell, .shell, main",
      );
      await coreDomRoot.first().waitFor({ state: "attached", timeout: 8000 });
      expect(await coreDomRoot.count()).toBeGreaterThan(0);
      expect(await coreDomRoot.first().isVisible()).toBe(true);

      // Validate that no catastrophic mount fallback overlay is active
      const hasMountCrash = await page.evaluate(() => {
        const bodyHasFallback = document.body.classList.contains("zavorth-mount-fallback-active");
        const fallbackEl = document.getElementById("zavorth-mount-fallback");
        const fallbackVisible = fallbackEl !== null && !fallbackEl.hidden;
        return bodyHasFallback || fallbackVisible;
      });

      expect(hasMountCrash).toBe(false);
    }

    expect(pageErrors).toEqual([]);
    await context.close();
  }, 60_000);

  describe("Canonical Route Aliases Smoke Verification", () => {
    const routesWithAliases = SMOKE_ROUTE_ITEMS.filter((route) => route.aliases.length > 0);

    it("mounts all legacy route aliases without unhandled errors", async () => {
      expect(routesWithAliases.length).toBeGreaterThan(0);

      const context = await browser.newContext();
      await context.addInitScript(() => {
        window.addEventListener("DOMContentLoaded", () => {
          window.dispatchEvent(new CustomEvent("zavorth-control-ui-rendered"));
        });
      });
      const page = await context.newPage();

      const pageErrors: Array<{ path: string; error: string }> = [];
      let currentPath = "/";

      page.on("pageerror", (err) => {
        pageErrors.push({
          path: currentPath,
          error: String(err?.stack ?? err?.message ?? err),
        });
      });

      for (const route of routesWithAliases) {
        for (const alias of route.aliases) {
          currentPath = alias;
          const cleanPath = alias.replace(/^\/+/, "");
          const targetUrl = new URL(cleanPath, baseUrl).href;

          const response = await page.goto(targetUrl, {
            waitUntil: "domcontentloaded",
            timeout: 15_000,
          });

          expect(response?.status()).toBe(200);

          const coreDomRoot = page.locator(
            "zavorth-app, #app, .zc-app-surface, zavorth-app-shell, .shell, main",
          );
          await coreDomRoot.first().waitFor({ state: "attached", timeout: 8000 });
          expect(await coreDomRoot.count()).toBeGreaterThan(0);
          expect(await coreDomRoot.first().isVisible()).toBe(true);
        }
      }

      expect(pageErrors).toEqual([]);
      await context.close();
    }, 30_000);
  });
});
