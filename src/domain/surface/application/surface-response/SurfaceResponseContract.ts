/**
 * Compatibility barrel. The contract vocabulary now lives in
 * `src/contracts/surface/` so that every bounded context (channels, surface,
 * web-app) can depend on it without reaching into another context's
 * application layer. This re-export keeps every existing consumer working.
 */
export * from '../../../../contracts/surface/SurfaceResponseContract.js';
