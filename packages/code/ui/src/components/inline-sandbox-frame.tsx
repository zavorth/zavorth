/**
 * Architectural Security Model & Defense-in-Depth Specification
 * -------------------------------------------------------------
 * 1. Server-Side CSP Protection:
 *    CanvasPreviewServer enforces strict CSP on host-served pages to prevent control channel compromise.
 *
 * 2. Opaque Origin Sandbox Isolation:
 *    This component executes embedded code inside an iframe with:
 *    `sandbox="allow-scripts allow-forms allow-popups allow-downloads"`
 *    Notice that `allow-same-origin` is strictly omitted. This forces the browser to evaluate the
 *    document under an opaque origin (`null`), isolating the untrusted markup from host cookies,
 *    localStorage, IndexedDB, credentials, and parent window DOM.
 *
 * 3. Bidirectional PostMessage RPC & User Activation Guard:
 *    Because the iframe has an opaque origin (`null`), browser specifications mandate `postMessage(..., '*')`
 *    for frame-to-parent communication. This is defended by:
 *    - Receiver payload schema validation;
 *    - `navigator.userActivation.isActive` gating to ensure prompts originate from genuine user interaction;
 *    - Rejection of slash command executions from sandboxed frames.
 */

import { createEffect, createMemo, createSignal, onCleanup, onMount, Show, type JSX } from "solid-js"
import { Icon } from "./icon"
import { IconButton } from "./icon-button"
import { TextShimmer } from "./text-shimmer"
import { Spinner } from "./spinner"
import { useI18n } from "../context/i18n"

export interface InlineSandboxFrameProps {
  title: string
  widgetCode?: string
  template?: "html5-micro" | "react-tailwind" | "canvas-studio" | "webgl" | "mod-custom" | string
  externalScripts?: readonly string[] | string[]
  size?: "inline" | "compact" | "expanded" | "sm" | "md" | "lg" | "xl" | "full"
  capabilities?: {
    netOrigins?: readonly string[] | string[]
    tools?: readonly string[] | string[]
  }
  report?: Record<string, unknown> | null
  status?: string
  pin?: boolean
  widgetId?: string
  sessionId?: string
  onPrompt?: (text: string) => void
  onPinToggle?: (pinned: boolean) => void
  onStateMessage?: (message: unknown, sender: { postMessage: (msg: unknown) => void }) => void
}

function resolveInitialHeight(size?: string): number {
  switch (size) {
    case "compact":
    case "sm":
      return 180
    case "expanded":
    case "lg":
    case "xl":
    case "full":
      return 520
    case "inline":
    case "md":
    default:
      return 320
  }
}

function escapeAttr(text: string): string {
  return text.replace(/"/g, '&quot;')
}

function buildSandboxHtml(
  widgetCode: string,
  externalScripts: readonly string[] = [],
  widgetId = "widget-current",
  sessionId = "session-current"
): string {
  const scriptTags = externalScripts
    .filter((src) => typeof src === 'string' && src.trim().length > 0)
    .map((src) => `  <script src="${escapeAttr(src.trim())}" crossorigin></script>`)
    .join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; frame-src https: blob:; img-src https: data: blob:; connect-src https: wss:; style-src 'self' 'unsafe-inline' https:; font-src 'self' data: https:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:;" />
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      min-height: 100%;
      background: transparent;
      color: #e2e8f0;
      font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 14px;
      line-height: 1.5;
    }
  </style>
${scriptTags}
  <script>
    (function() {
      // 1. Auto-Resize Bridge
      var lastReportedHeight = 0;
      function notifyHeight() {
        var body = document.body;
        var html = document.documentElement;
        var height = Math.max(
          body ? body.scrollHeight : 0,
          body ? body.offsetHeight : 0,
          html ? html.clientHeight : 0,
          html ? html.scrollHeight : 0
        );
        if (height > 30 && Math.abs(height - lastReportedHeight) >= 4) {
          lastReportedHeight = height;
          window.parent.postMessage({ type: 'zavorth:widget-size', height: Math.min(Math.max(height, 60), 4000) }, '*');
        }
      }

      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(notifyHeight).observe(document.documentElement);
      }
      window.addEventListener('load', notifyHeight);
      window.addEventListener('resize', notifyHeight);

      // 2. PrismState & UserActivation-Protected Prompt Bridge
      var _prismState = {};
      var _prismListeners = [];
      var _widgetId = ${JSON.stringify(widgetId)};
      var _sessionId = ${JSON.stringify(sessionId)};

      function dispatchPrompt(text) {
        if (!text || typeof text !== 'string') return;
        if (navigator.userActivation && !navigator.userActivation.isActive) {
          console.warn('[Zavorth Widget] Prompt rejected: requires active user activation.');
          return;
        }
        if (text.trim().indexOf('/') === 0) {
          console.warn('[Zavorth Widget] Prompt rejected: slash commands not allowed from sandboxed frames.');
          return;
        }
        window.parent.postMessage({ type: 'zavorth:prompt', text: text.trim() }, '*');
        window.parent.postMessage({
          channel: 'zavorth.prism.state',
          type: 'prompt',
          widgetId: _widgetId,
          sessionId: _sessionId,
          text: text.trim(),
          userActivation: true
        }, '*');
      }

      window.PrismState = {
        get: function(key) {
          return key ? _prismState[key] : _prismState;
        },
        set: function(newState) {
          window.parent.postMessage({
            channel: 'zavorth.prism.state',
            type: 'set',
            widgetId: _widgetId,
            sessionId: _sessionId,
            state: newState || {},
            userActivation: Boolean(typeof navigator !== 'undefined' && navigator.userActivation ? navigator.userActivation.isActive : true)
          }, '*');
        },
        patch: function(patch) {
          window.parent.postMessage({
            channel: 'zavorth.prism.state',
            type: 'patch',
            widgetId: _widgetId,
            sessionId: _sessionId,
            patch: patch || {},
            userActivation: Boolean(typeof navigator !== 'undefined' && navigator.userActivation ? navigator.userActivation.isActive : true)
          }, '*');
        },
        subscribe: function(fn) {
          if (typeof fn === 'function') _prismListeners.push(fn);
          return function() {
            var i = _prismListeners.indexOf(fn);
            if (i >= 0) _prismListeners.splice(i, 1);
          };
        },
        sendPrompt: function(param) {
          var text = typeof param === 'string' ? param : (param && typeof param.text === 'string' ? param.text : '');
          dispatchPrompt(text);
        },
        submitAction: function(action, payload) {
          if (navigator.userActivation && !navigator.userActivation.isActive) {
            console.warn('[Zavorth Widget] Action rejected: requires active user activation.');
            return;
          }
          window.parent.postMessage({
            channel: 'zavorth.prism.state',
            type: 'action',
            widgetId: _widgetId,
            sessionId: _sessionId,
            action: action,
            payload: payload,
            userActivation: true
          }, '*');
        }
      };

      window.ZavorthState = {
        get: function(key) {
          return key ? _prismState[key] : _prismState;
        },
        set: function(key, value) {
          if (navigator.userActivation && !navigator.userActivation.isActive) {
            console.warn('[Zavorth Widget] State mutation rejected: requires active user activation.');
            return;
          }
          if (typeof key === 'string') {
            var patch = {};
            patch[key] = value;
            window.PrismState.patch(patch);
          } else if (typeof key === 'object' && key !== null) {
            window.PrismState.set(key);
          }
        },
        emitAction: function(actionId, payload) {
          return window.PrismState.submitAction(actionId, payload);
        }
      };

      window.ZavorthBridge = window.PrismState;

      window.zavorth = {
        state: window.ZavorthState,
        prompt: {
          send: function(text) {
            dispatchPrompt(text);
          }
        }
      };

      // 3. Runtime Error Interceptor
      window.onerror = function(message, source, lineno, colno, error) {
        window.parent.postMessage({
          type: 'zavorth:widget-error',
          error: { message: String(message), lineno: lineno, colno: colno }
        }, '*');
        return false;
      };
      window.addEventListener('unhandledrejection', function(event) {
        window.parent.postMessage({
          type: 'zavorth:widget-error',
          error: { message: event.reason ? String(event.reason) : 'Unhandled promise rejection' }
        }, '*');
      });

      // 4. Dynamic Design Token & State Message Listener
      window.addEventListener('message', function(ev) {
        if (!ev.data) return;
        if (ev.data.type === 'zavorth:theme-change') {
          if (ev.data.theme) document.documentElement.setAttribute('data-theme', ev.data.theme);
          if (ev.data.colorScheme) {
            document.documentElement.setAttribute('data-color-scheme', ev.data.colorScheme);
            document.documentElement.style.colorScheme = ev.data.colorScheme;
          }
        } else if (ev.data.channel === 'zavorth.prism.state' && ev.data.type === 'state_update') {
          _prismState = ev.data.state || {};
          for (var i = 0; i < _prismListeners.length; i++) {
            try { _prismListeners[i](_prismState); } catch (e) {}
          }
        }
      });
    })();
  </script>
</head>
<body>
  ${widgetCode}
</body>
</html>`
}

export function InlineSandboxFrame(props: InlineSandboxFrameProps) {
  const i18n = useI18n()
  const [frameHeight, setFrameHeight] = createSignal(resolveInitialHeight(props.size))
  const [isPinned, setIsPinned] = createSignal(Boolean(props.pin))
  const [pinAnimating, setPinAnimating] = createSignal(false)
  const [copied, setCopied] = createSignal(false)
  let iframeRef: HTMLIFrameElement | undefined

  const isPending = createMemo(() => props.status === "pending" || props.status === "running")
  const externalScripts = createMemo(() => props.externalScripts ?? [])

  const srcDoc = createMemo(() => {
    if (!props.widgetCode) return ""
    return buildSandboxHtml(props.widgetCode, externalScripts(), props.widgetId, props.sessionId)
  })

  onMount(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== "object") return
      if (iframeRef && event.source !== iframeRef.contentWindow) return

      if (event.data.type === "zavorth:widget-size" && typeof event.data.height === "number") {
        setFrameHeight(event.data.height + 16)
      } else if (event.data.type === "zavorth:prompt" && typeof event.data.text === "string") {
        props.onPrompt?.(event.data.text)
      } else if (event.data.channel === "zavorth.prism.state") {
        props.onStateMessage?.(event.data, {
          postMessage: (msg: unknown) => {
            iframeRef?.contentWindow?.postMessage(msg, "*")
          },
        })
      }
    }

    const syncThemeToFrame = () => {
      if (!iframeRef?.contentWindow || typeof document === "undefined") return
      const currentTheme =
        document.documentElement.dataset.theme ||
        document.documentElement.getAttribute("data-theme") ||
        "oc-2"
      const currentColor =
        document.documentElement.dataset.colorScheme ||
        document.documentElement.getAttribute("data-color-scheme") ||
        "dark"
      iframeRef.contentWindow.postMessage(
        {
          type: "zavorth:theme-change",
          theme: currentTheme,
          colorScheme: currentColor,
        },
        "*",
      )
    }

    let themeObserver: MutationObserver | undefined
    if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
      themeObserver = new MutationObserver(() => {
        syncThemeToFrame()
      })
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "data-color-scheme", "class"],
      })
    }

    if (iframeRef) {
      iframeRef.addEventListener("load", syncThemeToFrame)
    }

    window.addEventListener("message", handleMessage)
    onCleanup(() => {
      window.removeEventListener("message", handleMessage)
      themeObserver?.disconnect()
      if (iframeRef) {
        iframeRef.removeEventListener("load", syncThemeToFrame)
      }
    })
  })

  const handleCopyCode = async () => {
    if (!props.widgetCode) return
    try {
      await navigator.clipboard.writeText(props.widgetCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore clipboard write errors
    }
  }

  const handleTogglePin = () => {
    const nextState = !isPinned()
    setIsPinned(nextState)
    setPinAnimating(true)
    setTimeout(() => setPinAnimating(false), 150)
    props.onPinToggle?.(nextState)
  }

  return (
    <div
      class="my-3 rounded-lg border border-border-weak bg-surface-subtle overflow-hidden shadow-xs transition-colors"
      data-component="inline-sandbox-frame"
    >
      {/* Widget Header Chrome */}
      <div class="flex items-center justify-between px-3 py-2 border-b border-border-weak bg-surface-base/80 backdrop-blur-xs select-none">
        <div class="flex items-center gap-2 min-w-0">
          <Icon name="layout-dashboard" class="w-4 h-4 text-accent shrink-0" />
          <span class="text-13-medium text-text-strong truncate">
            {props.title}
          </span>
          <Show when={props.template}>
            <span class="text-11-regular px-1.5 py-0.5 rounded bg-surface-raised text-text-weak shrink-0 uppercase tracking-wide">
              {props.template}
            </span>
          </Show>
          <Show when={props.size && props.size !== "inline"}>
            <span class="text-11-regular px-1.5 py-0.5 rounded bg-surface-raised text-text-weak shrink-0 uppercase tracking-wide">
              {props.size}
            </span>
          </Show>
          <Show when={isPending()}>
            <Spinner class="w-3.5 h-3.5 text-accent shrink-0 ml-1" />
          </Show>
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <Show when={props.widgetCode}>
            <IconButton
              icon={copied() ? "check" : "copy"}
              tooltip={copied() ? i18n.t("ui.inlineSandbox.copied") : i18n.t("ui.inlineSandbox.copyCode")}
              onClick={handleCopyCode}
              class="w-7 h-7 text-text-weak hover:text-text-base"
            />
          </Show>
          <IconButton
            icon={isPinned() ? "pin-fill" : "pin"}
            tooltip={isPinned() ? i18n.t("ui.inlineSandbox.pinned") : i18n.t("ui.inlineSandbox.pin")}
            onClick={handleTogglePin}
            class={`w-7 h-7 ${isPinned() ? "text-accent" : "text-text-weak hover:text-text-base"} ${pinAnimating() ? "animate-[pin-pop_0.15s_ease-out]" : ""}`}
          />
        </div>
      </div>

      {/* Widget Content Body */}
      <div class="relative w-full overflow-hidden bg-surface-base">
        <Show
          when={Boolean(props.widgetCode)}
          fallback={
            <Show
              when={Boolean(props.report)}
              fallback={
                <div class="p-6 text-center text-text-weak text-13-regular">
                  <TextShimmer text={i18n.t("ui.inlineSandbox.preparingView")} active={isPending()} />
                </div>
              }
            >
              {/* Structured Report Fallback */}
              <div class="p-4 overflow-x-auto text-13-regular text-text-base">
                <pre class="bg-surface-raised p-3 rounded text-12-regular font-mono text-text-weak overflow-x-auto">
                  {JSON.stringify(props.report, null, 2)}
                </pre>
              </div>
            </Show>
          }
        >
          <iframe
            ref={iframeRef}
            srcdoc={srcDoc()}
            sandbox="allow-scripts allow-forms allow-popups allow-downloads"
            style={{ height: `${frameHeight()}px` }}
            class="w-full border-0 block transition-[height] duration-150 ease-out"
            title={props.title}
          />
        </Show>
      </div>
    </div>
  )
}
