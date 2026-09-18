/**
 * Helpers for Electron net.request calls that ride the OAuth session partition.
 *
 * Electron's ClientRequest forbids app-set restricted headers such as
 * Content-Length. Let Chromium frame the body itself; only set the JSON content
 * type here.
 */
declare function serializeJsonBody(body: any): Buffer<ArrayBuffer>;
declare function setJsonRequestHeaders(request: any): void;
export { serializeJsonBody, setJsonRequestHeaders };
