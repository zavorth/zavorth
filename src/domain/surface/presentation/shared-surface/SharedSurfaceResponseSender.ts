/**
 * Compatibility barrel: the shared surface response sender wrapper now lives
 * in the free gateways root (src/gateways/channels/shared) so channel
 * transports can reach it without a cross-domain import edge. The
 * implementations are unchanged; this old path keeps re-exporting them
 * forever (re-export contract).
 */
export * from '../../../../gateways/channels/shared/SharedSurfaceResponseSender.js';
