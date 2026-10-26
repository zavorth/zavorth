/**
 * Forwarder barrel. The canvas preview server now lives in the surface
 * domain (src/domain/surface/application); this path keeps every existing
 * importer working until the relocation sweep removes it.
 */
export * from '../domain/surface/application/CanvasPreviewServer.js';
