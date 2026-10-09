/**
 * Shared model conversation vocabulary.
 *
 * Type-only re-export of the canonical domain-ports declaration so every
 * bounded context consumes the exact same ChatMessage/ToolDefinition shapes
 * from an allowed root instead of reaching into another context.
 */
export type {
  ChatMessage,
  ToolDefinition,
} from '../../domain/providers/domain/ports/ILanguageModelProvider.js';
