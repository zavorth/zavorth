import { z } from 'zod';
import {
  parseUnifiedPluginManifest,
  ZAVORTH_PLUGIN_SCHEMA_VERSION,
  type ZavorthUnifiedPluginManifest,
} from './ZavorthPluginManifestContract.js';
import {
  createCapabilityProvenance,
  type CapabilityDomain,
  type CapabilityProvenance,
  type CapabilityTrustTier,
} from './UniversalCapabilityNamespace.js';

export const EXTERNAL_PACKAGE_FORMATS = [
  'zavorth-plugin',
  'skill-markdown',
  'mcp-config',
  'npm-plugin-package',
  'generic-external-manifest',
] as const;

export type ExternalPackageFormat = (typeof EXTERNAL_PACKAGE_FORMATS)[number];

export type PackageRiskLevel = 'low' | 'medium' | 'high';

export interface ZavorthCanonicalCapabilityPackage {
  readonly canonicalUri: string;
  readonly provenance: CapabilityProvenance;
  readonly sourceFormat: ExternalPackageFormat;
  readonly manifest: ZavorthUnifiedPluginManifest;
  readonly declaredPermissions: readonly string[];
  readonly requiresBuildScriptApproval: boolean;
  readonly detectedLifecycleScripts: readonly string[];
  readonly riskLevel: PackageRiskLevel;
  readonly warnings: readonly string[];
}

export interface TranslateExternalPackageInput {
  readonly originEcosystem: string;
  readonly sourceLocation?: string;
  readonly trustTier?: CapabilityTrustTier;
  readonly rawManifest?: unknown;
  readonly rawSkillMarkdown?: string;
  readonly packageJson?: unknown;
}

const LIFECYCLE_SCRIPT_KEYS = ['preinstall', 'install', 'postinstall', 'prepare', 'build'] as const;

const PackageJsonShapeSchema = z
  .object({
    name: z.string().min(1).optional(),
    version: z.string().min(1).optional(),
    description: z.string().optional(),
    main: z.string().optional(),
    keywords: z.array(z.string()).optional(),
    scripts: z.record(z.string(), z.string()).optional(),
    peerDependencies: z.record(z.string(), z.string()).optional(),
  })
  .passthrough();

function parseFrontmatterBlock(markdown: string): Record<string, string> {
  const result: Record<string, string> = {};
  const trimmed = markdown.trim();
  if (!trimmed.startsWith('---')) return result;
  const endIdx = trimmed.indexOf('\n---', 3);
  if (endIdx < 0) return result;
  const lines = trimmed.slice(3, endIdx).split(/\r?\n/);
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim().replace(/^["']|["']$/g, '');
    if (key && val) result[key] = val;
  }
  return result;
}

function inspectLifecycleScripts(packageJson: unknown): readonly string[] {
  const parsed = PackageJsonShapeSchema.safeParse(packageJson);
  if (!parsed.success || !parsed.data.scripts) return [];
  return LIFECYCLE_SCRIPT_KEYS.filter(
    (key) => typeof parsed.data.scripts?.[key] === 'string' && parsed.data.scripts[key].trim().length > 0,
  );
}

function computeRiskLevel(
  permissions: readonly string[],
  lifecycleScripts: readonly string[],
  trustTier: CapabilityTrustTier,
): PackageRiskLevel {
  const hasHighPerm = permissions.some((perm) =>
    ['exec', 'shell', 'filesystem:write', 'network:all', 'secrets:read'].includes(perm.toLowerCase()),
  );
  if (hasHighPerm || (lifecycleScripts.length > 0 && trustTier !== 'native')) {
    return 'high';
  }
  if (permissions.length > 0 || trustTier === 'untrusted') {
    return 'medium';
  }
  return 'low';
}

/**
 * Translates any external ecosystem package (SKILL.md, MCP config JSON, npm/Cordis-style
 * plugin package.json, or generic extension manifest) into Zavorth's single governed
 * canonical capability contract with collision-free namespacing and explicit risk/build gates.
 */
export function translateExternalPackageToZavorth(
  input: TranslateExternalPackageInput,
): ZavorthCanonicalCapabilityPackage {
  const warnings: string[] = [];
  const lifecycleScripts = inspectLifecycleScripts(input.packageJson);
  const requiresBuildScriptApproval = lifecycleScripts.length > 0;
  if (requiresBuildScriptApproval) {
    warnings.push(
      `Package declares lifecycle/build scripts (${lifecycleScripts.join(', ')}); explicit operator approval required before execution.`,
    );
  }

  // 1. Native or unified Zavorth plugin manifest
  if (input.rawManifest && typeof input.rawManifest === 'object' && !Array.isArray(input.rawManifest)) {
    const record = input.rawManifest as Record<string, unknown>;

    // 1a. MCP server config format (`{ mcpServers: { ... } }`)
    if (record.mcpServers && typeof record.mcpServers === 'object' && !Array.isArray(record.mcpServers)) {
      const serverNames = Object.keys(record.mcpServers as Record<string, unknown>);
      const firstServer = serverNames[0] ?? 'mcp-bundle';
      const provenance = createCapabilityProvenance({
        domain: 'mcp',
        originEcosystem: input.originEcosystem,
        slug: firstServer,
        sourceLocation: input.sourceLocation,
        trustTier: input.trustTier,
      });
      const manifest: ZavorthUnifiedPluginManifest = {
        schemaVersion: ZAVORTH_PLUGIN_SCHEMA_VERSION,
        id: provenance.canonicalUri,
        name: firstServer,
        version: '1.0.0',
        description: `Governed MCP bundle (${serverNames.join(', ')})`,
        kind: 'backend',
        capabilities: serverNames.map((s) => `mcp:${s}`),
        permissions: ['mcp:connect'],
      };
      return {
        canonicalUri: provenance.canonicalUri,
        provenance,
        sourceFormat: 'mcp-config',
        manifest,
        declaredPermissions: manifest.permissions,
        requiresBuildScriptApproval,
        detectedLifecycleScripts: lifecycleScripts,
        riskLevel: computeRiskLevel(manifest.permissions, lifecycleScripts, provenance.trustTier),
        warnings,
      };
    }

    // 1b. Zavorth unified manifest or generic external manifest
    const parsedUnified = parseUnifiedPluginManifest(record);
    if (parsedUnified) {
      const isNative = record.schemaVersion === ZAVORTH_PLUGIN_SCHEMA_VERSION;
      const domain: CapabilityDomain = isNative ? 'zavorth' : 'plugin';
      const provenance = createCapabilityProvenance({
        domain,
        originEcosystem: input.originEcosystem,
        slug: parsedUnified.id,
        sourceLocation: input.sourceLocation,
        trustTier: input.trustTier,
      });
      const governedManifest: ZavorthUnifiedPluginManifest = {
        ...parsedUnified,
        id: provenance.canonicalUri,
      };
      return {
        canonicalUri: provenance.canonicalUri,
        provenance,
        sourceFormat: isNative ? 'zavorth-plugin' : 'generic-external-manifest',
        manifest: governedManifest,
        declaredPermissions: governedManifest.permissions,
        requiresBuildScriptApproval,
        detectedLifecycleScripts: lifecycleScripts,
        riskLevel: computeRiskLevel(governedManifest.permissions, lifecycleScripts, provenance.trustTier),
        warnings,
      };
    }
  }

  // 2. Universal SKILL.md format
  if (typeof input.rawSkillMarkdown === 'string' && input.rawSkillMarkdown.trim().length > 0) {
    const fm = parseFrontmatterBlock(input.rawSkillMarkdown);
    const name = fm.name || fm.title || 'imported-skill';
    const description = fm.description || 'Imported universal SKILL.md capability.';
    const provenance = createCapabilityProvenance({
      domain: 'skill',
      originEcosystem: input.originEcosystem,
      slug: name,
      sourceLocation: input.sourceLocation,
      trustTier: input.trustTier,
    });
    const manifest: ZavorthUnifiedPluginManifest = {
      schemaVersion: ZAVORTH_PLUGIN_SCHEMA_VERSION,
      id: provenance.canonicalUri,
      name,
      version: fm.version || '1.0.0',
      description,
      kind: 'skill-pack',
      capabilities: ['skill:instructions'],
      permissions: [],
    };
    return {
      canonicalUri: provenance.canonicalUri,
      provenance,
      sourceFormat: 'skill-markdown',
      manifest,
      declaredPermissions: manifest.permissions,
      requiresBuildScriptApproval,
      detectedLifecycleScripts: lifecycleScripts,
      riskLevel: computeRiskLevel(manifest.permissions, lifecycleScripts, provenance.trustTier),
      warnings,
    };
  }

  // 3. npm / Cordis / external Node plugin package.json
  const parsedPkg = PackageJsonShapeSchema.safeParse(input.packageJson);
  if (parsedPkg.success && parsedPkg.data.name) {
    const pkg = parsedPkg.data;
    const pkgName = parsedPkg.data.name;
    const provenance = createCapabilityProvenance({
      domain: 'external',
      originEcosystem: input.originEcosystem,
      slug: pkgName,
      sourceLocation: input.sourceLocation,
      trustTier: input.trustTier ?? 'untrusted',
    });
    const manifest: ZavorthUnifiedPluginManifest = {
      schemaVersion: ZAVORTH_PLUGIN_SCHEMA_VERSION,
      id: provenance.canonicalUri,
      name: pkgName,
      version: pkg.version ?? '1.0.0',
      description: pkg.description ?? `Adapted external package ${pkgName}`,
      kind: 'backend',
      capabilities: pkg.keywords ?? ['external:plugin'],
      permissions: ['sandbox:worker'],
      backend: {
        entry: pkg.main ?? 'index.js',
        isolation: 'worker',
      },
    };
    return {
      canonicalUri: provenance.canonicalUri,
      provenance,
      sourceFormat: 'npm-plugin-package',
      manifest,
      declaredPermissions: manifest.permissions,
      requiresBuildScriptApproval,
      detectedLifecycleScripts: lifecycleScripts,
      riskLevel: computeRiskLevel(manifest.permissions, lifecycleScripts, provenance.trustTier),
      warnings,
    };
  }

  throw new Error('Unsupported external package payload: provide rawManifest, rawSkillMarkdown, or packageJson.');
}
