/**
 * Crop a preview webview via webContents.capturePage.
 *
 * Electron's rect argument is unreliable on guest webviews (empty NativeImage
 * on Windows, DPI-shifted crops). Capture the visible viewport, then crop in
 * bitmap space from CSS viewport coordinates.
 *
 * Missing/destroyed guests fail closed — never a blank PNG that would look
 * like a successful shot of nothing.
 */
export interface CaptureRect {
    height: number;
    width: number;
    x: number;
    y: number;
}
export interface CaptureViewport {
    height: number;
    width: number;
}
export interface CaptureGuest {
    capturePage: (rect?: CaptureRect) => Promise<CaptureImage>;
    isDestroyed: () => boolean;
}
export interface CaptureImage {
    crop?: (rect: CaptureRect) => CaptureImage;
    getSize?: () => CaptureViewport;
    isEmpty: () => boolean;
    toPNG: () => Buffer;
}
export declare function normalizeCaptureRect(rect?: CaptureRect): CaptureRect | undefined;
/** Map a CSS-pixel viewport rect onto a (possibly DPR-scaled) bitmap. */
export declare function mapViewportRectToImage(rect: CaptureRect, viewport: CaptureViewport, image: CaptureViewport): CaptureRect | null;
export declare function capturePreviewContents(guest: CaptureGuest | null | undefined, rect?: CaptureRect, viewport?: CaptureViewport): Promise<string>;
