import type { Page } from "playwright";

export async function installNativeEmbed(
  page: Page,
  host: { platform: "ios" | "macos" | "android"; formFactor: "phone" | "pad" | "desktop" },
): Promise<void> {
  await page.addInitScript((embed) => {
    Object.assign(window, { __ZAVORTH_NATIVE_EMBED__: embed });
  }, host);
}

// Mirror the native app's document-start flags and document-end chrome styling.
export async function installNativeWebChrome(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const nativeWindow = window as Window & {
      __ZAVORTH_NATIVE_WEB_CHROME__?: boolean;
      __ZAVORTH_NATIVE_HISTORY__?: { canGoBack: boolean; canGoForward: boolean };
    };
    nativeWindow["__ZAVORTH_NATIVE_WEB_CHROME__"] = true;
    nativeWindow["__ZAVORTH_NATIVE_HISTORY__"] = {
      canGoBack: false,
      canGoForward: false,
    };
    const stamp = () => {
      document.documentElement.classList.add("zavorth-native-macos", "zavorth-native-web-chrome");
      document.documentElement.style.setProperty("--zavorth-native-titlebar-height", "52px");
      // The app also pads both desktop navigation surfaces past AppKit's
      // window controls (DashboardWindowController.installNativeChromeScript).
      const style = document.createElement("style");
      style.id = "zavorth-native-macos-chrome";
      style.textContent = `@media (min-width: 700px) {
        html.zavorth-native-macos .sidebar-shell,
        html.zavorth-native-macos .settings-sidebar__header {
          padding-top: max(14px, var(--zavorth-native-titlebar-height)) !important;
        }
      }`;
      (document.head ?? document.documentElement).appendChild(style);
    };
    if (document.documentElement) {
      stamp();
    } else {
      document.addEventListener("DOMContentLoaded", stamp);
    }
  });
}
