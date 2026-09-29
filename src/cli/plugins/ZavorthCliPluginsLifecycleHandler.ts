import { existsSync } from 'fs';
import * as fs from 'fs/promises';
import * as path from 'path';
import {
  readFlag,
  readJson,
  writeJson,
  readArray,
  stateDir,
  appendJsonArray,
  idWithTime,
  runProcess,
  render,
  isInside,
} from '../ZavorthCliSharedHelpers.js';
import { idFromSpec, resolveNpmCommand } from '../ZavorthCliLiveNamespaces.js';
import { MARKETPLACE_SEARCH_DEPRECATION } from '../ZavorthCliDeprecations.js';
import { PluginStateBridgeService } from '../../services/PluginStateBridgeService.js';
import { PluginUrlInstallService } from '../../services/PluginUrlInstallService.js';
import { PluginOsMarketplaceService } from '../../services/PluginOsMarketplaceService.js';
import { PluginDiscoveryService } from '../../services/PluginDiscoveryService.js';
import { PluginOsPermissionPreviewService } from '../../services/PluginOsPermissionPreviewService.js';
import {
  buildPluginRecord,
  calculatePluginChecksum,
  doctorPlugin,
  findPlugin,
  isLocalPluginSpec,
  normalizePermissions,
  pluginPermissionLines,
  pluginSandboxForPermissions,
  resolvePluginPath,
  runPluginHook,
  sanitizePluginRecord,
  writePluginRuntimeState,
} from './ZavorthCliPluginsHelpers.js';

type JsonObject = Record<string, unknown>;

export function isPluginsLifecycleAction(action: string): boolean {
  return [
    'install', 'uninstall', 'remove', 'manifest', 'doctor', 'preview',
    'permissions', 'inspect', 'os', 'runtime', 'trust', 'marketplace',
    'search', 'hooks', 'run-hook', 'enable', 'disable', 'list',
  ].includes(action);
}

export async function resolvePluginManifest(root: string, spec: string, args: string[]): Promise<JsonObject> {
  const candidates: string[] = [];
  const explicit = readFlag(args, 'manifest');
  if (explicit) candidates.push(explicit);
  if (isLocalPluginSpec(root, spec)) {
    const base = resolvePluginPath(root, spec);
    candidates.push(
      path.join(base, 'manifest.json'),
      path.join(base, 'zavorth.plugin.json'),
      path.join(base, 'plugin.json'),
    );
  }
  for (const manifestPath of candidates) {
    if (!manifestPath || !existsSync(manifestPath)) continue;
    const raw = (await readJson(manifestPath, {})) as JsonObject;
    const permissionsRaw = Array.isArray(raw.permissions)
      ? raw.permissions.map((item) => {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            return String((item as JsonObject).kind || '');
          }
          return String(item || '');
        })
      : raw.permissions;
    return {
      found: true,
      path: manifestPath,
      name: raw.label || raw.name || raw.id || idFromSpec(spec),
      version: raw.version || '0.0.0',
      entry:
        (raw.entrypoint && typeof raw.entrypoint === 'object' ? (raw.entrypoint as JsonObject).module : null) ||
        raw.entry ||
        raw.main ||
        null,
      permissions: normalizePermissions(permissionsRaw),
      hooks: raw.hooks && typeof raw.hooks === 'object' ? raw.hooks : {},
      sandbox:
        raw.sandbox && typeof raw.sandbox === 'object'
          ? raw.sandbox
          : pluginSandboxForPermissions(normalizePermissions(permissionsRaw)),
      signature: raw.signature || null,
      schemaVersion: raw.schemaVersion || null,
    };
  }
  return {
    found: false,
    name: idFromSpec(spec),
    version: '0.0.0',
    entry: null,
    permissions: normalizePermissions(readFlag(args, 'permissions') || ''),
    hooks: {},
    sandbox: pluginSandboxForPermissions(normalizePermissions(readFlag(args, 'permissions') || '')),
    signature: readFlag(args, 'signature') || null,
  };
}

export async function handlePluginsLifecycle(
  root: string,
  args: string[],
  action: string,
  bridge: PluginStateBridgeService,
  local: unknown[],
  pluginFile: string,
  runtimeFile: string,
  deps: string[],
): Promise<{ exitCode: number; output: string }> {
  if (action === 'uninstall' || action === 'remove') {
    const id = args[1] || readFlag(args, 'id') || '';
    if (!id) {
      return render(args, 'Zavorth plugins', ['Usage: zavorth plugins uninstall <id> [--yes]'], { ok: false });
    }
    const selected = findPlugin(local, id);
    const bridged = bridge.resolve(id);
    const packageDir = path.join(root, '.zavorth', 'plugins', bridged.pluginId || id);
    const canDeletePackage = existsSync(packageDir) && isInside(path.join(root, '.zavorth', 'plugins'), packageDir);
    const preview = [
      `Uninstall preview: ${bridged.pluginId || id}`,
      `CLI record: ${selected ? 'yes' : 'no'}`,
      `Bridge installed: ${bridged.installed}`,
      `Package under .zavorth/plugins: ${canDeletePackage ? packageDir : 'none (bundled plugins/ never deleted)'}`,
      'Add --yes to remove bridge state, plugins.json entry, and local package dir when safe.',
    ];
    if (!args.includes('--yes')) {
      return render(args, 'Zavorth plugins', preview, {
        dryRun: true,
        pluginId: bridged.pluginId || id,
        packageDir: canDeletePackage ? packageDir : null,
      });
    }

    const nextLocal = local.filter((item) => {
      const record = item as JsonObject;
      return (
        String(record.id) !== id &&
        String(record.name) !== id &&
        String(record.spec) !== id &&
        String(record.id) !== bridged.pluginId &&
        String(record.name) !== bridged.pluginId
      );
    });
    await writeJson(pluginFile, nextLocal);
    const after = bridge.markUninstalled(bridged.pluginId || id);
    bridge.syncRuntimeIndex();

    let deletedPackage = false;
    if (canDeletePackage) {
      try {
        await fs.rm(packageDir, { recursive: true, force: true });
        deletedPackage = true;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return render(
          args,
          'Zavorth plugins',
          [`Uninstalled bridge state for ${bridged.pluginId || id}`, `Package delete soft-failed: ${message}`],
          { ok: true, bridged: after, deletedPackage: false },
        );
      }
    }

    return render(
      args,
      'Zavorth plugins',
      [`Uninstalled: ${bridged.pluginId || id}`, `Package deleted: ${deletedPackage ? 'yes' : 'no'}`],
      { ok: true, bridged: after, deletedPackage },
    );
  }

  if (action === 'install') {
    const marketplaceFlag = readFlag(args, 'marketplace') || readFlag(args, 'from');
    const rawSpec = args[1] || '';
    const marketplaceId =
      marketplaceFlag || (rawSpec.startsWith('marketplace:') ? rawSpec.slice('marketplace:'.length) : '');
    if (marketplaceId) {
      const market = new PluginOsMarketplaceService({ projectRoot: root, stateBridge: bridge });
      const preview = market.preview(marketplaceId, { root });
      if (!preview.ok || !preview.entry) {
        return render(
          args,
          'Zavorth plugins',
          [
            `Marketplace plugin not found: ${marketplaceId}`,
            'Use: zavorth plugins marketplace',
            '     zavorth plugins marketplace show <id>',
          ],
          { ok: false },
        );
      }
      if (!args.includes('--yes')) {
        return render(
          args,
          'Zavorth plugins',
          [preview.formatText(), '', 'Add --yes to install. Add --enable to enable after install.'],
          { dryRun: true, preview },
        );
      }
      const installed = await market.install(preview.entry.id, {
        root,
        enable: args.includes('--enable'),
        force: args.includes('--force'),
      });
      if (!installed.ok) {
        return render(args, 'Zavorth plugins', [installed.formatText()], { ok: false, install: installed });
      }
      const refreshedLocal = await readArray(pluginFile);
      return render(
        args,
        'Zavorth plugins',
        [
          installed.formatText(),
          args.includes('--enable') ? 'Enabled: yes' : `Next: zavorth plugins enable ${installed.pluginId} --yes`,
        ],
        {
          ok: true,
          install: installed,
          plugins: refreshedLocal.length,
        },
      );
    }

    const spec = rawSpec;
    if (!spec) {
      return render(
        args,
        'Zavorth plugins',
        [
          'Usage: zavorth plugins install <package-or-path|url> [--yes]',
          '       zavorth plugins install marketplace:<id> [--yes] [--enable]',
          '       zavorth plugins install --marketplace <id> [--yes] [--enable]',
          '       zavorth plugins install https://example.com/plugin.tgz --yes',
        ],
        { ok: false },
      );
    }

    const urlInstaller = new PluginUrlInstallService({ projectRoot: root });
    if (urlInstaller.isUrlSpec(spec)) {
      if (!args.includes('--yes')) {
        return render(
          args,
          'Zavorth plugins',
          [
            `Preview URL install: ${spec}`,
            'Downloads to .zavorth/cache/plugin-downloads/ and extracts under .zavorth/plugins/<id>.',
            'Add --yes to download, extract, and register via PluginStateBridge.',
          ],
          { dryRun: true, url: spec },
        );
      }
      const downloaded = await urlInstaller.downloadAndExtract(spec);
      if (!downloaded.ok || !downloaded.packageDir || !downloaded.pluginId) {
        return render(args, 'Zavorth plugins', [`URL install failed: ${downloaded.error || 'unknown error'}`], {
          ok: false,
          download: downloaded,
        });
      }
      const relativeDir = path.relative(root, downloaded.packageDir).replace(/\\/gu, '/');
      const localSpec = relativeDir.startsWith('.') ? relativeDir : `./${relativeDir}`;
      const manifest = await resolvePluginManifest(root, localSpec, args);
      const checksum = await calculatePluginChecksum(root, localSpec);
      const record = buildPluginRecord(localSpec, manifest, checksum, args);
      record.id = downloaded.pluginId;
      record.name = downloaded.pluginId;
      record.status = 'installed';
      record.installedAt = new Date().toISOString();
      record.sourceUrl = spec;
      const existingIndex = local.findIndex((item) => String((item as JsonObject).id) === downloaded.pluginId);
      if (existingIndex >= 0) local[existingIndex] = record;
      else local.push(record);
      await writeJson(pluginFile, local);
      try {
        bridge.markInstalled({
          pluginId: downloaded.pluginId,
          revision: String(record.version || '0.0.0'),
          sourceLocator: localSpec,
          sourceDigest: checksum || null,
          trust: 'review',
          enable: args.includes('--enable'),
        });
      } catch {
        /* soft-fail bridge */
      }
      const verify = downloaded.verify;
      return render(
        args,
        'Zavorth plugins',
        [
          `URL install applied: ${downloaded.pluginId}`,
          `Package: ${localSpec}`,
          `Bytes: ${downloaded.bytes || 0}`,
          `Checksum: ${checksum || verify?.packageChecksum || 'none'}`,
          `Verify: ${verify?.status || 'unsigned'}`,
          ...(verify?.findings || []).slice(0, 3).map((line) => ` ? ${line}`),
        ],
        {
          ok: true,
          record: sanitizePluginRecord(record),
          download: downloaded,
          verify: verify || null,
        },
      );
    }

    const manifest = await resolvePluginManifest(root, spec, args);
    const checksum = await calculatePluginChecksum(root, spec);
    const expectedChecksum = readFlag(args, 'checksum') || '';
    if (expectedChecksum && checksum && expectedChecksum !== checksum) {
      return render(args, 'Zavorth plugins', ['Checksum mismatch. Plugin was not installed.'], {
        ok: false,
        expectedChecksum,
        actualChecksum: checksum,
      });
    }

    let localVerify: { ok: boolean; status: string; findings: string[]; packageChecksum?: string } | null = null;
    if (isLocalPluginSpec(root, spec)) {
      try {
        const packageDir = path.resolve(root, spec);
        localVerify = new PluginUrlInstallService({ projectRoot: root }).verifyLocalPackage(packageDir);
        if (!localVerify.ok) {
          return render(
            args,
            'Zavorth plugins',
            [
              `local package signature verification failed (${localVerify.status}).`,
              ...(localVerify.findings || []).slice(0, 4),
            ],
            { ok: false, verify: localVerify },
          );
        }
      } catch {
        /* soft-fail local verify plumbing */
      }
    }

    const record = buildPluginRecord(spec, manifest, checksum, args);
    if (!args.includes('--yes')) {
      const permissions = (record.permissions as string[]) || [];
      return render(
        args,
        'Zavorth plugins',
        [
          `Preview install: ${spec}`,
          `Manifest: ${manifest.found ? 'found' : 'fallback'}`,
          `Permissions: ${permissions.join(', ') || 'none'}`,
          `Checksum: ${checksum || 'pending-after-install'}`,
          `Verify: ${localVerify?.status || 'n/a'}`,
          'Add --yes to install/register this plugin.',
        ],
        { record: sanitizePluginRecord(record), manifest, verify: localVerify },
      );
    }
    const install = isLocalPluginSpec(root, spec)
      ? { exitCode: 0, output: 'local plugin registered without npm install', durationMs: 0, timedOut: false }
      : await runProcess(resolveNpmCommand(), ['install', spec, '--save'], root, 120000);
    record.status = install.exitCode === 0 ? 'installed' : 'install-failed';
    record.installedAt = new Date().toISOString();
    record.exitCode = install.exitCode;
    local.push(record);
    await writeJson(pluginFile, local);
    if (record.status === 'installed') {
      try {
        bridge.markInstalled({
          pluginId: String(record.id),
          revision: String(record.version || '0.0.0'),
          sourceLocator: String(record.spec || spec),
          sourceDigest: checksum || null,
          trust: 'review',
          enable: false,
        });
      } catch {
        /* soft-fail bridge sync */
      }
    }
    return render(args, 'Zavorth plugins', [`Install ${record.status}: ${spec}`, install.output.slice(0, 800)], {
      record: sanitizePluginRecord(record),
      install,
    });
  }

  if (action === 'manifest') {
    const spec = args[1];
    if (!spec) return render(args, 'Zavorth plugins', ['Usage: zavorth plugins manifest <spec>'], { ok: false });
    const manifest = await resolvePluginManifest(root, spec, args);
    return render(args, 'Zavorth plugin manifest', [JSON.stringify(manifest, null, 2)], { manifest });
  }

  if (action === 'doctor') {
    const id = args[1] || readFlag(args, 'id') || '';
    if (!id) {
      try {
        const discovery = new PluginDiscoveryService({
          projectRoot: root,
          stateLookup: bridge.asStateLookup(),
        });
        const snapshot = discovery.discover();
        const selectedPlugins = snapshot.plugins.filter((plugin) => plugin.selected);
        const lines = selectedPlugins.length
          ? selectedPlugins.slice(0, 30).map((plugin) => {
              const findings = plugin.validation.findings.slice(0, 2).join('; ') || 'no findings';
              return `- ${plugin.pluginId} valid=${plugin.validation.ok} eligible=${plugin.loadEligible} trust=${plugin.state.trust} :: ${findings}`;
            })
          : ['No selected discovery plugins found.'];
        return render(args, 'Zavorth plugin doctor', lines, {
          ok: selectedPlugins.every((plugin) => plugin.validation.ok),
          discovery: snapshot.summary,
          bridged: bridge.list(),
        });
      } catch {
        return render(args, 'Zavorth plugin doctor', ['Plugin OS discovery unavailable.'], { ok: false });
      }
    }
    const selected = findPlugin(local, id);
    const checks = selected ? await doctorPlugin(root, selected) : [];
    let discoveryFindings: string[] = [];
    try {
      const discovery = new PluginDiscoveryService({
        projectRoot: root,
        stateLookup: bridge.asStateLookup(),
      });
      const hit = discovery
        .discover()
        .plugins.find((plugin) => plugin.pluginId === id || plugin.pluginId === String(selected?.id || ''));
      if (hit) {
        discoveryFindings = [
          `discovery selected=${hit.selected}`,
          `discovery valid=${hit.validation.ok}`,
          `discovery eligible=${hit.loadEligible}`,
          ...hit.validation.findings.map((finding) => `validation: ${finding}`),
          ...hit.compatibility.findings.map((finding) => `compatibility: ${finding}`),
        ];
        checks.push({
          id: 'os-validation',
          ok: hit.validation.ok && hit.compatibility.ok,
          summary: hit.validation.ok ? 'Plugin OS validation passed.'
            : hit.validation.findings.join('; ') || 'Plugin OS validation failed.',
        });
      }
    } catch {
      /* soft-fail discovery doctor */
    }
    const lines = selected
      ? [...checks.map((check) => `${check.ok ? 'ok' : 'fail'} ${check.id}: ${check.summary}`), ...discoveryFindings]
      : [`Plugin not found: ${id || '<missing>'}`];
    return render(args, 'Zavorth plugin doctor', lines, {
      ok: selected ? checks.every((check) => check.ok) : false,
      checks,
      bridged: selected ? bridge.resolve(String(selected.id)) : null,
    });
  }

  if (action === 'preview' || action === 'permissions') {
    const id = args[1] || readFlag(args, 'id') || '';
    if (!id) {
      return render(
        args,
        'Zavorth plugin preview',
        ['Usage: zavorth plugins preview <id>', 'Shows permission / risk summary. Never auto-enables.'],
        { ok: false },
      );
    }
    const previewService = new PluginOsPermissionPreviewService({
      projectRoot: root,
      stateBridge: bridge,
    });
    const preview = previewService.preview(id, root);
    return render(args, 'Zavorth plugin preview', preview.formatText().split('\n'), {
      ok: preview.ok,
      preview: {
        ...preview,
        formatText: undefined,
        text: preview.formatText(),
      },
    });
  }

  if (action === 'inspect') {
    const id = args[1] || readFlag(args, 'id') || '';
    const selected = findPlugin(local, id);
    if (!selected)
      return render(args, 'Zavorth plugin inspect', [`Plugin not found: ${id || '<missing>'}`], { ok: false });
    const bridged = bridge.resolve(String(selected.id));
    const lines = [
      `Plugin: ${selected.id}`,
      `Spec: ${selected.spec || 'n/a'}`,
      `Version: ${selected.version || '0.0.0'}`,
      `Status: ${selected.status || 'registered'}`,
      `Enabled: ${selected.enabled ? 'yes' : 'no'}`,
      `Permissions: ${((selected.permissions as string[]) || []).join(', ') || 'none'}`,
      `Checksum: ${selected.checksum || 'none'}`,
      `Bridge installed: ${bridged.installed}`,
      `Bridge enabled: ${bridged.enabled}`,
      `Bridge trust: ${bridged.trust}`,
      `Bridge state: ${bridged.runtimeState}`,
    ];
    return render(args, 'Zavorth plugin inspect', lines, {
      plugin: sanitizePluginRecord(selected),
      bridged,
    });
  }

  if (action === 'os' || action === 'runtime') {
    const discovery = new PluginDiscoveryService({
      projectRoot: root,
      stateLookup: bridge.asStateLookup(),
    });
    const snapshot = discovery.discover();
    const lines = [
      `Plugin OS state: ${snapshot.plugins.length} discovered`,
      `Summary: ${JSON.stringify(snapshot.summary)}`,
      ...snapshot.plugins.map(
        (p) => `- ${p.pluginId} v${p.manifest?.version || '0.0.0'} eligible=${p.loadEligible} valid=${p.validation.ok}`,
      ),
    ];
    return render(args, 'Zavorth plugin os', lines, {
      ok: true,
      snapshot,
    });
  }

  if (action === 'trust') {
    const id = args[1] || readFlag(args, 'id') || '';
    const level = (args[2] || readFlag(args, 'level') || 'trusted').toLowerCase();
    if (!id) return render(args, 'Zavorth plugin trust', ['Usage: zavorth plugins trust <id> [trusted|review|blocked]'], { ok: false });
    if (!['trusted', 'review', 'blocked'].includes(level)) {
      return render(args, 'Zavorth plugin trust', ['Invalid trust level. Expected: trusted, review, blocked'], { ok: false });
    }
    bridge.setTrust(id, level as 'trusted' | 'review' | 'blocked');
    bridge.syncRuntimeIndex();
    const updated = bridge.resolve(id);
    return render(args, 'Zavorth plugin trust', [`Updated trust for ${id}: ${updated.trust}`], { ok: true, bridged: updated });
  }

  if (action === 'marketplace' || action === 'search') {
    const market = new PluginOsMarketplaceService({ projectRoot: root, stateBridge: bridge });
    const sub = String(args[1] || '').trim().toLowerCase();
    if (sub === 'show' || sub === 'preview' || sub === 'info') {
      const id = String(args[2] || readFlag(args, 'id') || '').trim();
      if (!id) return render(args, 'Zavorth plugin marketplace', [MARKETPLACE_SEARCH_DEPRECATION, 'Usage: zavorth plugins marketplace show <id>'], { ok: false });
      const preview = market.preview(id, { root });
      return render(args, 'Zavorth plugin marketplace show', [MARKETPLACE_SEARCH_DEPRECATION, preview.formatText()], { ok: preview.ok, preview });
    }
    const query = String(args.slice(1).find((p) => p && !p.startsWith('--')) || readFlag(args, 'query') || '').trim();
    const listed = market.list({ root, query: query || undefined, includeRemote: !args.includes('--local'), limit: 200 });
    return render(args, 'Zavorth plugin marketplace', [MARKETPLACE_SEARCH_DEPRECATION, listed.formatText()], {
      ok: listed.ok,
      plugins: listed.entries,
      sources: listed.sources,
      total: listed.total,
    });
  }

  if (action === 'hooks') {
    const id = args[1] || readFlag(args, 'id') || '';
    const selected = findPlugin(local, id);
    if (!selected)
      return render(args, 'Zavorth plugin hooks', [`Plugin not found: ${id || '<missing>'}`], { ok: false });
    const hooks = (selected.hooks || {}) as JsonObject;
    return render(
      args,
      'Zavorth plugin hooks',
      Object.keys(hooks).length
        ? Object.entries(hooks).map(([name, command]) => `${name}: ${String(command)}`)
        : ['No lifecycle hooks declared.'],
      { hooks },
    );
  }

  if (action === 'run-hook') {
    const id = args[1] || readFlag(args, 'id') || '';
    const hook = args[2] || readFlag(args, 'hook') || '';
    const selected = findPlugin(local, id);
    if (!selected)
      return render(args, 'Zavorth plugin hook', [`Plugin not found: ${id || '<missing>'}`], { ok: false });
    const command = String(((selected.hooks || {}) as JsonObject)[hook] || '');
    if (!command) return render(args, 'Zavorth plugin hook', [`Hook not found: ${hook || '<missing>'}`], { ok: false });
    if (!args.includes('--yes'))
      return render(
        args,
        'Zavorth plugin hook',
        [`Hook preview: ${hook}`, `Command: ${command}`, 'Add --yes to run this hook in the plugin sandbox.'],
        { dryRun: true, plugin: sanitizePluginRecord(selected), hook, command },
      );
    const result = await runPluginHook(root, selected, command);
    await appendJsonArray(path.join(stateDir(root), 'receipts', 'plugins.json'), {
      id: idWithTime('plugin-receipt'),
      pluginId: selected.id,
      hook,
      status: result.exitCode === 0 ? 'completed' : 'failed',
      createdAt: new Date().toISOString(),
      durationMs: result.durationMs,
    });
    return render(
      args,
      'Zavorth plugin hook',
      [`Hook ${result.exitCode === 0 ? 'completed' : 'failed'}: ${hook}`, result.output.slice(0, 800)],
      { result },
    );
  }

  if (['enable', 'disable'].includes(action)) {
    const id = args[1];
    const selected = findPlugin(local, id);
    if (!selected) return render(args, 'Zavorth plugins', [`Plugin not found: ${id || '<missing>'}`], { ok: false });
    if (action === 'enable' && !args.includes('--yes')) {
      return render(
        args,
        'Zavorth plugins',
        [
          `Enable preview: ${id}`,
          ...pluginPermissionLines(selected),
          'Add --yes to enable this plugin in runtime state.',
        ],
        { dryRun: true, plugin: sanitizePluginRecord(selected) },
      );
    }
    selected.enabled = action === 'enable';
    selected.updatedAt = new Date().toISOString();
    await writeJson(pluginFile, local);
    await writePluginRuntimeState(runtimeFile, local);
    try {
      const current = bridge.resolve(String(selected.id));
      if (action === 'enable' && !current.installed) {
        bridge.markInstalled({
          pluginId: String(selected.id),
          revision: selected.version ? String(selected.version) : null,
          sourceLocator: selected.spec ? String(selected.spec) : null,
          sourceDigest: selected.checksum ? String(selected.checksum) : null,
          trust: 'review',
          enable: true,
        });
      } else {
        bridge.setEnabled(String(selected.id), action === 'enable');
      }
      bridge.syncRuntimeIndex();
    } catch {
      /* soft-fail bridge sync */
    }
    await appendJsonArray(path.join(stateDir(root), 'receipts', 'plugins.json'), {
      id: idWithTime('plugin-receipt'),
      pluginId: selected.id,
      action,
      createdAt: new Date().toISOString(),
    });
    return render(args, 'Zavorth plugins', [`${action === 'enable' ? 'Enabled' : 'Disabled'}: ${id}`], {
      plugin: sanitizePluginRecord(selected),
      bridged: bridge.resolve(String(selected.id)),
    });
  }

  // Default: list
  let discoveryLines: string[] = [];
  let discoverySummary: JsonObject | null = null;
  const bridgedList = bridge.list();
  try {
    const discovery = new PluginDiscoveryService({
      projectRoot: root,
      stateLookup: bridge.asStateLookup(),
    });
    const snapshot = discovery.discover();
    discoverySummary = snapshot.summary as unknown as JsonObject;
    discoveryLines = snapshot.plugins
      .filter((p) => p.selected)
      .slice(0, 15)
      .map((p) => {
        const b = bridge.resolve(p.pluginId);
        return `- os:${p.pluginId} valid=${p.validation.ok} eligible=${p.loadEligible} trust=${b.trust} enabled=${b.enabled} state=${b.runtimeState}`;
      });
  } catch {
    discoveryLines = [];
  }

  return render(
    args,
    'Zavorth plugins',
    [
      `package dependencies: ${deps.length}`,
      `local plugin records: ${local.length}`,
      ...local
        .slice(0, 10)
        .map(
          (item) =>
            `- ${String((item as JsonObject).id || (item as JsonObject).name)} | ${String((item as JsonObject).status || 'registered')} | ${(item as JsonObject).enabled ? 'enabled' : 'disabled'}`,
        ),
      ...(discoveryLines.length ? ['', 'Plugin OS discovery:', ...discoveryLines] : []),
    ],
    {
      dependencies: deps.length,
      plugins: local.map(sanitizePluginRecord),
      os: discoverySummary,
      bridged: bridgedList,
    },
  );
}
