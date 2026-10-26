/**
 * Forwarder barrel. The dynamic system prompt service now lives in the
 * application layer (src/application/services); this path keeps every
 * existing importer working until the relocation sweep removes it.
 */
export * from '../application/services/DynamicSystemPromptService.js';
