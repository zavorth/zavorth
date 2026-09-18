/**
 * Favicon resolution, the thorough way.
 *
 * `<origin>/favicon.ico` answers for maybe half the web. Everyone else
 * declares their marks in the page head (`<link rel="icon">`, apple-touch,
 * SVG mask icons) or in a web app manifest, at paths that are frequently
 * hashed build artifacts on a CDN — unguessable. So: read the page, collect
 * every declared icon, rank them, and only then fall back to the well-known
 * paths.
 *
 * Only ever the site's own marks. A public icon service would answer for the
 * hosts that hide behind a bot wall, but asking one means telling a third
 * party which connector a user is wiring up — so a site we can't read keeps
 * its monogram instead.
 *
 * This lives in the main process because none of it is possible from the
 * renderer: cross-origin HTML is unreadable under CORS, and the whole point
 * is reading someone else's markup.
 *
 * Everything here is pure — URL math, parsing, ranking. The I/O is injected
 * so the ladder can be tested without a network.
 */
export interface IconCandidate {
    url: string;
    /** Rough pixel edge, or a synthetic rank for scalable/unsized marks. */
    score: number;
}
export interface FaviconIo {
    /** Page/manifest text, or '' when it can't be read. */
    fetchText: (url: string) => Promise<string>;
    /** Image bytes plus the server's content type, or null on any refusal. */
    fetchImage: (url: string) => Promise<null | {
        bytes: Uint8Array;
        mime: string;
    }>;
}
/**
 * A host worth asking for an icon.
 *
 * Loopback and RFC1918 addresses serve MCP endpoints, not brands, and an
 * icon service can't see them anyway. Refusing them here is also what keeps
 * a private hostname from being handed to that service.
 */
export declare function isPublicHttpUrl(raw: string): boolean;
/** "180x180 32x32" → 180. Takes the largest declared square edge. */
export declare function largestDeclaredSize(sizes: string): number;
/** Every icon the page declares, absolute and ranked. */
export declare function iconCandidatesFromHtml(html: string, pageUrl: string): IconCandidate[];
/** The page's web app manifest, if it links one. */
export declare function manifestUrlFromHtml(html: string, pageUrl: string): string;
/** PWA manifests carry the best assets a site has — 192px and 512px marks
 *  designed to stand alone on a home screen, which is exactly our use. */
export declare function iconCandidatesFromManifest(raw: string, manifestUrl: string): IconCandidate[];
/** The well-known paths, on the origin and on its apex — vendors routinely
 *  serve icons from `example.com` and nothing from `api.example.com`. */
export declare function fallbackIconCandidates(pageUrl: string): IconCandidate[];
/** Highest-ranked first, one entry per URL, capped so a page declaring
 *  twenty icons can't turn one card into twenty requests. */
export declare function rankCandidates(candidates: IconCandidate[], limit?: number): IconCandidate[];
/** Magic bytes, because plenty of servers hand back an icon as
 *  `application/octet-stream` — and an HTML error page as `image/png`. */
export declare function sniffImageMime(bytes: Uint8Array): string;
/**
 * The mime to trust for these bytes, or '' if they aren't an image.
 *
 * The bytes decide, never the header. A blocked request answers 200 with an
 * HTML challenge page under `content-type: image/png` often enough that
 * believing the server is how you end up rendering a broken-image box.
 */
export declare function imageMime(declared: string, bytes: Uint8Array): string;
export declare const toDataUrl: (mime: string, bytes: Uint8Array) => string;
/**
 * Walk the ladder and return the first real image, as a data URL.
 *
 * Data URL rather than a link so the renderer paints without a second
 * network trip, the icon survives a site going down, and one cached string
 * covers every surface showing that connector.
 */
export declare function resolveFavicon(pageUrl: string, io: FaviconIo): Promise<string>;
