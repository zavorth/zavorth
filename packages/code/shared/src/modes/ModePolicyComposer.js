import { toolsForCapabilities } from './CapabilityCatalog.js';
import { TIER_RANK, parseSecurityTier, tierGrants } from './SecurityTier.js';
export class ModePolicyComposer {
    compose(input) {
        const { spec, userAuthority } = input;
        const specTier = parseSecurityTier(spec.security.requestedTier);
        const specCeiling = parseSecurityTier(spec.security.ceiling);
        const constrainedBy = ['mode-spec'];
        let tier = specTier;
        if (TIER_RANK[specCeiling] < TIER_RANK[tier]) {
            tier = specCeiling;
            constrainedBy.push('mode-ceiling');
        }
        if (TIER_RANK[userAuthority.ceiling] < TIER_RANK[tier]) {
            tier = userAuthority.ceiling;
            constrainedBy.push('user-authority');
        }
        if (input.workspace?.ceiling && TIER_RANK[input.workspace.ceiling] < TIER_RANK[tier]) {
            tier = input.workspace.ceiling;
            constrainedBy.push('workspace-policy');
        }
        if (input.sandbox?.ceiling && TIER_RANK[input.sandbox.ceiling] < TIER_RANK[tier]) {
            tier = input.sandbox.ceiling;
            constrainedBy.push('sandbox-policy');
        }
        if (input.approval?.ceiling && TIER_RANK[input.approval.ceiling] < TIER_RANK[tier]) {
            tier = input.approval.ceiling;
            constrainedBy.push('approval-policy');
        }
        const denies = new Set(spec.capabilities.deny);
        for (const capability of input.workspace?.deny ?? [])
            denies.add(capability);
        for (const capability of input.sandbox?.deny ?? [])
            denies.add(capability);
        // The tier itself gates capabilities; explicit denies remove the rest.
        const capabilities = spec.capabilities.allow.filter((capability) => tierGrants(tier, capability) && !denies.has(capability));
        const network = spec.security.network &&
            tierGrants(tier, 'network') &&
            !denies.has('network') &&
            (input.sandbox?.allowNetwork ?? true);
        return {
            modeId: spec.id,
            modeVersion: spec.version,
            tier,
            capabilities,
            tools: toolsForCapabilities(capabilities),
            network,
            approval: spec.security.approval,
            constrainedBy,
        };
    }
}
//# sourceMappingURL=ModePolicyComposer.js.map