import { type BrowserWindow } from 'electron';
import { type TranslucencyState } from './translucency';
export interface HudIpcDeps {
    isMac: boolean;
    /** Main's authoritative translucency state (Settings → Appearance). */
    getTranslucencyState: () => TranslucencyState;
    getHudWindow: () => BrowserWindow | null;
    openHudWindow: (sessionId: null | string, profile: null | string) => void;
    closeHudWindow: () => void;
    resetHudLayout: () => boolean;
    setHudSessionId: (sessionId: null | string) => void;
}
export declare function registerHudIpc({ isMac, getTranslucencyState, getHudWindow, openHudWindow, closeHudWindow, resetHudLayout, setHudSessionId }: HudIpcDeps): {
    applyHudFrost: () => void;
};
