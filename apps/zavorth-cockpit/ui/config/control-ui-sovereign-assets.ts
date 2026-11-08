import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { Plugin } from "vite";
import { build } from "vite";

export const CONTROL_UI_BUILD_ID_ATTRIBUTE = "data-zavorth-control-ui-build-id";
export const CONTROL_UI_ROUTE_PRELOAD_ATTRIBUTE = "data-zavorth-route-preloads";

export const CONTROL_UI_ROOT_PUBLIC_ASSETS = [
  "apple-touch-icon.png",
  "favicon-32.png",
  "favicon.ico",
  "favicon.svg",
  "manifest.webmanifest",
  "sw.js",
  "pdf-preview-worker.js",
] as const;

export type ControlUiRootPublicAsset = (typeof CONTROL_UI_ROOT_PUBLIC_ASSETS)[number];

export function isControlUiRootPublicAsset(candidate: string): candidate is ControlUiRootPublicAsset {
  return (CONTROL_UI_ROOT_PUBLIC_ASSETS as readonly string[]).includes(candidate);
}

export function isControlUiVersionedPublicAsset(candidate: string): boolean {
  return (
    (isControlUiRootPublicAsset(candidate) && candidate !== "sw.js") ||
    /^(?:fonts\/[^/]+\.(?:css|woff2)|themes\/[^/]+\.css|(?:provider-icons|cloud-provider-icons|file-icons(?:\/[^/]+)*)\/[^/]+\.svg|(?:app-art|community-art)\/[^/]+\.webp)$/u.test(
      candidate,
    )
  );
}

const MERMAID_RENDERER_ASSET = /^assets\/pele\.min-[\w-]+\.js$/u;

export function isControlUiOptionalAsset(filePath: string): boolean {
  if (MERMAID_RENDERER_ASSET.test(filePath)) {
    return true;
  }
  if (/^assets\/[a-z]{2}(?:-[A-Z]{2})?-[^/]+\.js$/u.test(filePath)) {
    return true;
  }
  if (/^assets\/locale-(?:config-hints|namespace)-[^/]+\.js$/u.test(filePath)) {
    return true;
  }
  return false;
}

const ROUTE_PRELOAD_TAG_PATTERN = new RegExp(
  `<template ${CONTROL_UI_ROUTE_PRELOAD_ATTRIBUTE}="([^"]+)">([\\s\\S]*?)</template>`,
  "g",
);

export function selectControlUiRoutePreloads(htmlContent: string, activeRoute: "chat" | "new" | null): string {
  return htmlContent.replace(
    ROUTE_PRELOAD_TAG_PATTERN,
    (_fullMatch, templateRoute: string, preloadTags: string) =>
      templateRoute === activeRoute ? preloadTags : "",
  );
}

const PELE_SCRIPT_URL_SUFFIX = "/mermaid-renderer/src/pele-script-url.ts";
const DEV_PELE_SCRIPT_PATH = "/@zavorth/pele.min.js";

function resolvePeleScriptEntry(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../../packages/mermaid-renderer/src/pele.min.ts");
}

async function buildDevPeleScript(): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: "error",
    plugins: [peleClassicBundlePlugin()],
    build: {
      write: false,
      minify: true,
      lib: {
        entry: resolvePeleScriptEntry(),
        name: "ZavorthPele",
        formats: ["iife"],
      },
    },
  });
  const builds = Array.isArray(result) ? result : "output" in result ? [result] : [];
  if (builds.length === 0) {
    throw new Error("Vite did not build the Pele classic script bundle.");
  }
  const outputs = builds.flatMap((entry) => entry.output);
  const scriptChunk = outputs.find((entry) => entry.type === "chunk" && entry.isEntry);
  if (!scriptChunk || scriptChunk.type !== "chunk") {
    throw new Error("Vite failed to emit the Pele classic entry chunk.");
  }
  return scriptChunk.code;
}

export function peleClassicBundlePlugin(): Plugin {
  let executionCommand: "build" | "serve";
  let devScriptPromise: Promise<string> | undefined;
  let emitNotices = false;

  return {
    name: "zavorth-pele-classic-bundle",
    enforce: "pre",
    configResolved(resolvedConfig) {
      executionCommand = resolvedConfig.command;
      emitNotices = executionCommand === "build" && !resolvedConfig.isWorker && !resolvedConfig.build.lib;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url?.split("?", 1)[0] !== DEV_PELE_SCRIPT_PATH) {
          next();
          return;
        }
        devScriptPromise ??= buildDevPeleScript();
        void devScriptPromise
          .then((scriptBody) => {
            response.statusCode = 200;
            response.setHeader("Content-Type", "text/javascript; charset=utf-8");
            response.setHeader("Cache-Control", "no-store");
            response.end(scriptBody);
          })
          .catch(next);
      });
    },
    async generateBundle() {
      if (emitNotices) {
        try {
          const here = path.dirname(fileURLToPath(import.meta.url));
          const noticePath = path.resolve(here, "../../packages/mermaid-renderer/native/NOTICE.txt");
          this.emitFile({
            type: "asset",
            fileName: "diagram-NOTICE.txt",
            source: await readFile(noticePath, "utf8"),
          });
        } catch {
          // If native notice absent, continue cleanly
        }
      }
    },
    load(moduleIdentifier) {
      const normalizedPath = moduleIdentifier.replaceAll("\\", "/");
      if (normalizedPath.endsWith(PELE_SCRIPT_URL_SUFFIX)) {
        if (executionCommand === "serve") {
          return `export default ${JSON.stringify(DEV_PELE_SCRIPT_PATH)};`;
        }
        const scriptEntry = resolvePeleScriptEntry();
        return `import url from ${JSON.stringify(`${scriptEntry}?worker&url`)}; export default url;`;
      }
      return null;
    },
  };
}
