import { atom } from 'nanostores';
import type { DiscoveredDesktopPlugin } from '../contracts/IpcContracts';
import { desktopPluginKernel } from './DesktopPluginKernel';
import { openPluginTab } from './PluginSlotRegistry';

export type ForgeProposalStatus = 'pending' | 'applied' | 'dismissed' | 'rolled-back';

export interface ForgePluginProposal {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly targetSlot?: string;
  readonly uiEntryPath?: string;
  readonly updatedExisting?: boolean;
  readonly status: ForgeProposalStatus;
  readonly previewPlugin?: DiscoveredDesktopPlugin;
  readonly createdAt: number;
}

export const $forgeProposals = atom<readonly ForgePluginProposal[]>([]);

export function proposeForgePlugin(
  input: Omit<ForgePluginProposal, 'status' | 'createdAt'>,
): ForgePluginProposal {
  const proposal: ForgePluginProposal = {
    ...input,
    status: 'pending',
    createdAt: Date.now(),
  };
  const current = $forgeProposals.get();
  $forgeProposals.set([...current.filter((p) => p.id !== proposal.id), proposal]);
  return proposal;
}

export async function approveForgeProposal(proposalId: string): Promise<boolean> {
  const proposal = $forgeProposals.get().find((p) => p.id === proposalId);
  if (!proposal) return false;

  const { loadDesktopRuntimePlugins, mountDiscoveredDesktopPlugins } = await import(
    '@/presentation/zones/plugins/DesktopPluginRuntimeLoader'
  );
  if (proposal.previewPlugin) {
    mountDiscoveredDesktopPlugins([proposal.previewPlugin]);
  } else {
    await loadDesktopRuntimePlugins();
  }

  $forgeProposals.set(
    $forgeProposals.get().map((p) =>
      p.id === proposalId ? { ...p, status: 'applied' as const } : p,
    ),
  );
  return true;
}

export function rollbackForgeProposal(proposalId: string): boolean {
  const proposal = $forgeProposals.get().find((p) => p.id === proposalId);
  if (!proposal) return false;
  desktopPluginKernel.unregister(proposal.slug);
  $forgeProposals.set(
    $forgeProposals.get().map((p) =>
      p.id === proposalId ? { ...p, status: 'rolled-back' as const } : p,
    ),
  );
  return true;
}

export function dismissForgeProposal(proposalId: string): void {
  $forgeProposals.set(
    $forgeProposals.get().map((p) =>
      p.id === proposalId ? { ...p, status: 'dismissed' as const } : p,
    ),
  );
}

export function previewForgeProposalTab(proposalId: string): boolean {
  const proposal = $forgeProposals.get().find((p) => p.id === proposalId);
  if (!proposal) return false;
  const tabId = proposal.previewPlugin?.tabs[0]?.id ?? `${proposal.slug}:tab`;
  openPluginTab(tabId);
  return true;
}

export function resetForgeProposalsForTests(): void {
  $forgeProposals.set([]);
}
