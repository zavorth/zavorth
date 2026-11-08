import rules from "./panel-tab-strip.css?inline";

const animation = `@keyframes tabstrip-pulse {
  50% {
    opacity: 0.35;
  }
}`;

export const panelTabStripCss = `${rules}\n${animation}`;
export const nativePanelTabStripCss = `:is(zavorth-terminal-panel, zavorth-browser-panel, zavorth-desktop-panel) {
${rules}
}\n${animation}`;
