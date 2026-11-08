import type { TranslationMap } from "../lib/types.ts";
import { en } from "./en.ts";

const enApps = {
  appsPage: {
    heroTitle: "Take Zavorth everywhere",
    heroTagline:
      "Companion apps for your phone, watch, desktop, and browser — plus plugins to extend what your agent can do.",
    sectionMobile: "On your phone",
    havePhone: "Already have the app?",
    pairDevice: "Pair your device",
    sectionWatch: "On your wrist",
    sectionDesktop: "On your desktop",
    sectionBrowser: "In your browser",
    sectionCommunity: "Community",
    badgeBundledIos: "Included with the iOS app",
    badgeBundledAndroid: "Included with the Android app",
    ctaAppStore: "App Store",
    ctaPlayStore: "Google Play",
    ctaDownload: "Download",
    ctaOpenMac: "Open in Mac app",
    ctaDocs: "Docs",
    ctaSetupGuide: "Setup guide",
    ctaChromeWebStore: "Chrome Web Store",
    ctaOpenPlugins: "Open plugins",
    ctaBrowseZavorthHub: "Browse Zavorth Hub",
    linkDiscord: "Discord community",
    linkDocs: "Docs",
    linkSupport: "Support",
    cards: {
      ios: {
        title: "iPhone",
        desc: "Chat, talk, approve actions, and share into Zavorth from iOS.",
      },
      android: {
        title: "Android",
        desc: "Your Android phone as a full Zavorth device — chat, camera, and Canvas.",
      },
      appleWatch: {
        title: "Apple Watch",
        desc: "Conversations and quick replies from your wrist.",
      },
      wearOs: {
        title: "Wear OS",
        desc: "The Android companion extends Zavorth to your watch.",
      },
      macos: {
        title: "macOS",
        desc: "Menu bar companion for Zavorth — notifications, approvals, and quick replies.",
      },
      windows: {
        title: "Windows",
        desc: "The Windows companion connects your PC as an Zavorth device.",
      },
      linux: {
        title: "Linux",
        desc: "Native desktop app — .deb and AppImage builds.",
      },
      chrome: {
        title: "Chrome extension",
        desc: "Let Zavorth drive your existing Chrome — tabs, pages, and forms.",
      },
      plugins: {
        title: "Plugins and Zavorth Hub",
        desc: "Extend Zavorth with channels, tools, and skills from the community.",
      },
    },
  },
} satisfies TranslationMap;

export const registerAppsEnglish = Object.assign(
  () => {
    Object.assign(en, enApps);
  },
  { catalog: enApps },
);
