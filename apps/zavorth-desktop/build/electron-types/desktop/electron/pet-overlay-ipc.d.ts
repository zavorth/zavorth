import { type BrowserWindow } from 'electron';
export interface PetOverlayIpcDeps {
    getMainWindow: () => BrowserWindow | null;
    getPetOverlayWindow: () => BrowserWindow | null;
    openPetOverlay: (bounds: unknown) => void;
    closePetOverlay: () => void;
}
export declare function registerPetOverlayIpc({ getMainWindow, getPetOverlayWindow, openPetOverlay, closePetOverlay }: PetOverlayIpcDeps): void;
