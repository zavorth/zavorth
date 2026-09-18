/**
 * VS Code Marketplace color-theme fetcher (main process).
 *
 * Resolves an extension's latest version via the (undocumented but stable)
 * gallery ExtensionQuery API, downloads the `.vsix` (a zip), and extracts the
 * color-theme JSON files it contributes. No theme code is ever executed — we
 * only read `package.json` + the referenced `*.json` theme files out of the
 * archive and hand their text back to the renderer to convert.
 *
 * Dependency-free on purpose: a `.vsix` is a plain zip, so we parse the central
 * directory and inflate just the entries we need with `zlib`. Avoids pulling a
 * zip library into the desktop bundle for a feature this small.
 */
/**
 * Search the Marketplace for color-theme extensions. With an empty query this
 * returns the most-installed themes; with a query it's a full-text search
 * scoped to the Themes category. Returns lightweight cards (no download).
 */
/**
 * The "Themes" category also contains file-icon and product-icon themes (the
 * gallery has no color-only category). We can't see an extension's actual
 * contributions without downloading it, so filter the obvious icon packs out by
 * tag + name/description. Color themes that also ship icons are rare; worst case
 * a user installs them by exact id from settings.
 */
declare function looksLikeIconTheme(extension: any): boolean;
declare function searchMarketplaceThemes(query: any, limit?: number): Promise<any>;
/** Parse the central directory into a name → record map. */
declare function readCentralDirectory(buf: any): Map<any, any>;
/** Normalize a package.json theme path to its zip entry name. */
declare function themeEntryName(themePath: any): string;
/** Extract every contributed color theme from a `.vsix` buffer. */
declare function extractThemes(vsixBuffer: any): any[];
/**
 * Public entry: resolve, download, and extract color themes for `id`
 * (`publisher.extension`). Returns `{ extensionId, displayName, themes }`.
 */
declare function fetchMarketplaceThemes(id: any): Promise<{
    extensionId: string;
    displayName: any;
    themes: any[];
}>;
declare const __testing: {
    themeEntryName: typeof themeEntryName;
    looksLikeIconTheme: typeof looksLikeIconTheme;
};
export { __testing, extractThemes, fetchMarketplaceThemes, readCentralDirectory, searchMarketplaceThemes };
