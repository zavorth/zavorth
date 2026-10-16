/**
 * Re-export facade for canonical channel wiring support.
 * The concrete wiring implementation lives in infrastructure/wiring.
 */

export {
  type CanonicalChannelCoreDeps,
  createCanonicalChannelCoreDeps,
} from '../../infrastructure/wiring/canonicalChannelWiringSupport.js';
