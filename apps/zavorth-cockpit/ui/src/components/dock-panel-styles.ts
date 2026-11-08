import rules from "./dock-panel.css?inline";

export const nativeDockPanelCss = `:is(zavorth-terminal-panel, zavorth-browser-panel, zavorth-desktop-panel) {
${rules
  .replace(/:host(?:\(([^)]+)\))?/gu, "&$1")
  // Another panel can inject these shared rules after embedded-position overrides.
  .replace(/:is\(\.bp,\s*\.tp\)/gu, ":where(.bp, .tp)")}
}`;
