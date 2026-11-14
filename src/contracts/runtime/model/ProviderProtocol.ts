/**
 * Canonical provider protocol union.
 *
 * Single source of truth for the wire protocol a provider adapter speaks.
 * Aligned with `ProviderCatalogEntry['protocol']`, `RuntimeTarget['adapterKind']`
 * and `DynamicProviderProtocol` so adapters, catalogs and the runtime resolve
 * to one shared vocabulary. Never mention concrete vendor names here.
 */

import { PROVIDER_IDS } from '../../../domain/providers/catalog/ProviderIdentifiers.js';


export type ProviderProtocol =
  | 'openai_compatible'
  | typeof PROVIDER_IDS.anthropic
  | 'anthropic_compatible'
  | 'claude_native'
  | 'gemini_native'
  | 'ollama_native'
  | 'local_openai_compatible'
  | 'gateway'
  | 'bespoke'
  | 'custom'
  | 'stdio';

/** Parse and normalize an arbitrary protocol string into `ProviderProtocol`. */
export function toProviderProtocol(value: string | null | undefined): ProviderProtocol | null {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase()
    .replaceAll('-', '_')
    .replaceAll(' ', '_');
  const protocols: ProviderProtocol[] = [
    'openai_compatible',
    PROVIDER_IDS.anthropic,
    'anthropic_compatible',
    'claude_native',
    'gemini_native',
    'ollama_native',
    'local_openai_compatible',
    'gateway',
    'bespoke',
    'custom',
    'stdio',
  ];
  return (protocols as string[]).includes(normalized)
    ? normalized as ProviderProtocol
    : null;
}
