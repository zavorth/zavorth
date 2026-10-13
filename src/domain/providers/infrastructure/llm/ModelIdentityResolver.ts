/**
 * Canonical model identity for behavioral capability learning.
 *
 * Providers name the same underlying model differently (vendor prefixes,
 * date stamps, revision tags). Capability evidence must be shareable across
 * providers by default, so learning keys are derived from a canonical name,
 * never from the raw route label. Provider-specific divergence is layered on
 * top by the caller, keeping the base learned behavior portable.
 *
 * Alias folding is data-driven via the ZAVORTH_MODEL_ALIASES environment
 * variable (JSON map from alias to canonical name), never a hardcoded list.
 */

export interface ModelIdentity {
  /** Canonical, provider-agnostic key suffix for evidence storage. */
  readonly canonicalName: string;
  /** Raw name as received from the route, lowercased. */
  readonly rawName: string;
}

const DATE_STAMP_PATTERN = /-\d{4,8}(?:-\d+)?$/;
const REVISION_TAG_PATTERN = /:.*$/;
const SEPARATOR_PATTERN = /[\s_]+/g;

function resolveAliasTable(): Readonly<Record<string, string>> {
  const raw = process.env.ZAVORTH_MODEL_ALIASES;
  if (!raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const table: Record<string, string> = {};
    for (const [alias, canonical] of Object.entries(parsed)) {
      if (typeof canonical === 'string' && canonical.trim()) {
        table[alias.trim().toLowerCase()] = canonical.trim().toLowerCase();
      }
    }
    return table;
  } catch {
    return {};
  }
}

export function resolveModelIdentity(modelName: string | null | undefined): ModelIdentity {
  const rawName = String(modelName || '').trim().toLowerCase();
  if (!rawName) {
    return { canonicalName: 'default', rawName: 'default' };
  }

  let name = rawName;
  const slashIndex = name.lastIndexOf('/');
  if (slashIndex > -1 && slashIndex < name.length - 1) {
    name = name.slice(slashIndex + 1);
  }

  name = name.replace(REVISION_TAG_PATTERN, '');
  name = name.replace(DATE_STAMP_PATTERN, '');
  name = name.replace(SEPARATOR_PATTERN, '-');

  const aliases = resolveAliasTable();
  const canonicalName = aliases[name] || aliases[rawName] || name;
  return { canonicalName, rawName };
}
