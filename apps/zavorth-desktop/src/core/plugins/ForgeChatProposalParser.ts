import {
  proposeForgePlugin,
  type ForgePluginProposal,
} from './ForgeActionCardBridge';

export interface ForgeToolResultLike {
  readonly toolName?: string;
  readonly output?: unknown;
  readonly result?: unknown;
}

/**
 * Parses a completed `zavorth_forge` tool result (JSON string or object) and,
 * if it forged a plugin (`manifestPath` + `receiptId`), surfaces a live
 * ForgePluginProposal into `$forgeProposals` for 1-click Apply / Revert in the composer dock.
 */
export function ingestForgeToolResult(
  toolResult: ForgeToolResultLike,
): ForgePluginProposal | null {
  const name = (toolResult.toolName || '').trim().toLowerCase();
  if (name && name !== 'zavorth_forge') {
    return null;
  }

  const rawPayload = toolResult.output ?? toolResult.result;
  let parsed: Record<string, unknown> | null = null;

  if (typeof rawPayload === 'string') {
    const trimmed = rawPayload.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      const json = JSON.parse(trimmed) as unknown;
      if (json && typeof json === 'object' && !Array.isArray(json)) {
        parsed = json as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  } else if (rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)) {
    parsed = rawPayload as Record<string, unknown>;
  }

  if (!parsed || parsed.ok !== true || typeof parsed.manifestPath !== 'string') {
    return null;
  }

  const manifestPath = parsed.manifestPath.trim();
  const receiptId =
    typeof parsed.receiptId === 'string' && parsed.receiptId.trim()
      ? parsed.receiptId.trim()
      : `forge-${Date.now()}`;

  // Extract slug from `plugins/<slug>/zavorth.plugin.json`
  const segments = manifestPath.replace(/\\/g, '/').split('/').filter(Boolean);
  const pluginsIdx = segments.indexOf('plugins');
  const slug =
    pluginsIdx >= 0 && segments[pluginsIdx + 1]
      ? segments[pluginsIdx + 1]!
      : `plugin-${receiptId}`;

  const updatedExisting = parsed.updatedExisting === true;
  const uiEntryPath =
    typeof parsed.uiEntryPath === 'string' && parsed.uiEntryPath.trim()
      ? parsed.uiEntryPath.trim()
      : undefined;

  return proposeForgePlugin({
    id: receiptId,
    slug,
    title: slug
      .split('-')
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' '),
    description: updatedExisting
      ? `Updated plugin ready at ${manifestPath}`
      : `Forged plugin ready at ${manifestPath}`,
    uiEntryPath,
    updatedExisting,
  });
}
