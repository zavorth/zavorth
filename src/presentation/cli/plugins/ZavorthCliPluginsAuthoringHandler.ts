import { existsSync } from 'fs';
import * as path from 'path';
import {
  readFlag,
  stateDir,
  readJson,
  writeJson,
  render,
  isInside,
} from '../ZavorthCliSharedHelpers.js';
import { idFromSpec } from '../ZavorthCliLiveNamespaces.js';
import { PluginStateBridgeService } from "../../../domain/ecosystem/infrastructure/plugins/PluginStateBridgeService.js";
import { PluginDevService, formatSnapshotText } from "../../../domain/ecosystem/infrastructure/plugins/PluginDevService.js";
import { PluginTestHarnessService } from "../../../domain/ecosystem/infrastructure/plugins/PluginTestHarnessService.js";
import { PluginSignatureService } from "../../../domain/ecosystem/infrastructure/plugins/PluginSignatureService.js";
import { PluginNewService } from "../../../domain/ecosystem/infrastructure/plugins/PluginNewService.js";
import { PluginRouterService } from "../../../domain/ecosystem/infrastructure/plugins/PluginRouterService.js";
import { PluginForgeService } from "../../../domain/ecosystem/infrastructure/plugins/PluginForgeService.js";
import { PluginMcpBridgeService } from "../../../domain/ecosystem/infrastructure/plugins/PluginMcpBridgeService.js";
import { ExperienceSkillLearningLoopService } from '../../../services/ExperienceSkillLearningLoopService.js';
import { PluginOsOnboardingService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsOnboardingService.js";
import { PluginOsOnboardingWizardService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsOnboardingWizardService.js";
import { PluginOsSuggestService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsSuggestService.js";
import {
  resolveScaffoldOptions,
  scaffoldPlugin,
} from './ZavorthCliPluginsHelpers.js';

export function isPluginsAuthoringAction(action: string): boolean {
  return [
    'wizard', 'onboarding', 'onboard', 'sign', 'test', 'new',
    'promote-from-skill', 'promote-skill', 'suggest', 'recommend',
    'forge', 'mcp', 'dev', 'scaffold', 'create', 'create-plugin',
  ].includes(action);
}

export async function handlePluginsAuthoring(
  root: string,
  args: string[],
  action: string,
  bridge: PluginStateBridgeService,
): Promise<{ exitCode: number; output: string }> {
  if (action === 'wizard') {
    const wizard = new PluginOsOnboardingWizardService({
      projectRoot: root,
      onboarding: new PluginOsOnboardingService({ projectRoot: root, stateBridge: bridge }),
    });
    const sub = String(args[1] || 'start').trim().toLowerCase();
    const stateFile = path.join(stateDir(root), 'plugin-os-wizard.json');

    const loadWizardState = async () => {
      if (!existsSync(stateFile)) return wizard.start({ root });
      try {
        const raw = (await readJson(stateFile, null)) as Record<string, unknown>;
        if (!raw || !raw.step) return wizard.start({ root });
        const savedProfile = typeof raw.profile === 'string' ? raw.profile : undefined;
        const savedOptionalIds = Array.isArray(raw.optionalIds)
          ? raw.optionalIds.filter((id): id is string => typeof id === 'string')
          : undefined;
        let state = wizard.start({
          root,
          profile: savedProfile,
          optionalIds: savedOptionalIds || [],
        });
        const target = String(raw.step || 'welcome');
        let guard = 0;
        while (state.step !== target && guard < 10) {
          const next = wizard.next(state, { root });
          if (next.stepIndex <= state.stepIndex) break;
          state = next;
          guard += 1;
        }
        if (typeof raw.injectMode === 'string' && raw.injectMode) {
          const injectMode = raw.injectMode as 'full' | 'off' | 'standard' | 'compact' | 'ab';
          state = wizard.setInject(state, injectMode, Number(raw.injectSamplePercent || 100), { root });
        }
        return state;
      } catch {
        return wizard.start({ root });
      }
    };

    const saveWizardState = async (state: ReturnType<typeof wizard.start>) => {
      await writeJson(stateFile, {
        step: state.step,
        profile: state.profile,
        optionalIds: state.optionalIds,
        injectMode: state.injectMode,
        injectSamplePercent: state.injectSamplePercent,
        updatedAt: new Date().toISOString(),
      });
    };

    let state = await loadWizardState();

    if (sub === 'start' || sub === 'reset') {
      state = wizard.start({ root });
      await saveWizardState(state);
      return render(args, 'Zavorth plugin wizard', state.formatText().split('\n'), { ok: true, state });
    }
    if (sub === 'show' || sub === 'status') {
      return render(args, 'Zavorth plugin wizard', state.formatText().split('\n'), { ok: true, state });
    }
    if (sub === 'next') {
      state = wizard.next(state, { root });
      await saveWizardState(state);
      return render(args, 'Zavorth plugin wizard', state.formatText().split('\n'), { ok: true, state });
    }
    if (sub === 'back') {
      state = wizard.back(state, { root });
      await saveWizardState(state);
      return render(args, 'Zavorth plugin wizard', state.formatText().split('\n'), { ok: true, state });
    }
    if (sub === 'profile') {
      const profile = String(args[2] || readFlag(args, 'profile') || '').trim();
      if (!profile) {
        return render(args, 'Zavorth plugin wizard', ['Usage: wizard profile <minimal|core|recommended|full>'], {
          ok: false,
        });
      }
      state = wizard.setProfile(state, profile, { root });
      await saveWizardState(state);
      return render(args, 'Zavorth plugin wizard', state.formatText().split('\n'), { ok: true, state });
    }
    if (sub === 'optional') {
      const id = String(args[2] || '').trim();
      const on = !args.includes('--off');
      if (!id) {
        return render(args, 'Zavorth plugin wizard', ['Usage: wizard optional <id> [--off]'], { ok: false });
      }
      state = wizard.setOptional(state, id, on, { root });
      await saveWizardState(state);
      return render(args, 'Zavorth plugin wizard', state.formatText().split('\n'), { ok: true, state });
    }
    if (sub === 'inject') {
      const mode = String(args[2] || readFlag(args, 'mode') || 'compact').trim() as 'off' | 'compact' | 'standard' | 'full' | 'ab';
      const sample = Number(readFlag(args, 'sample') || args[3] || 100) || 100;
      state = wizard.setInject(state, mode, sample, { root });
      await saveWizardState(state);
      return render(args, 'Zavorth plugin wizard', state.formatText().split('\n'), { ok: true, state });
    }
    if (sub === 'apply' || sub === 'finish') {
      if (!args.includes('--yes')) {
        return render(
          args,
          'Zavorth plugin wizard',
          ['Preview only — pass --yes to apply.', ...state.formatText().split('\n')],
          { ok: false, dryRun: true, state },
        );
      }
      const applied = wizard.apply(state, { root, approved: true, force: args.includes('--force') });
      await saveWizardState(applied.state);
      return render(
        args,
        'Zavorth plugin wizard apply',
        [...applied.result.formatText().split('\n'), '', ...applied.state.formatText().split('\n')],
        { ok: applied.result.ok, result: applied.result, state: applied.state },
      );
    }
    return render(
      args,
      'Zavorth plugin wizard',
      [
        'Usage:',
        '  zavorth plugins wizard start',
        '  zavorth plugins wizard next|back|show',
        '  zavorth plugins wizard profile recommended',
        '  zavorth plugins wizard optional gmail',
        '  zavorth plugins wizard optional gmail --off',
        '  zavorth plugins wizard inject compact|standard|full|ab|off [--sample 50]',
        '  zavorth plugins wizard apply --yes',
      ],
      { ok: false },
    );
  }

  if (action === 'onboarding' || action === 'onboard') {
    const onboarding = new PluginOsOnboardingService({ projectRoot: root, stateBridge: bridge });
    const sub = String(args[1] || 'status').trim().toLowerCase();
    if (sub === 'status' || sub === 'show') {
      const status = onboarding.status(root);
      return render(args, 'Zavorth plugin onboarding', status.formatText().split('\n'), {
        ok: true,
        status,
      });
    }
    if (sub === 'plan' || sub === 'preview') {
      const profile = String(args[2] || readFlag(args, 'profile') || '').trim() || undefined;
      const optionalRaw = readFlag(args, 'optional') || readFlag(args, 'opt') || '';
      const optionalIds = optionalRaw ? String(optionalRaw).split(/[,\s]+/u).map((id) => id.trim()).filter(Boolean) : [];
      const plan = onboarding.plan(profile, { root, optionalIds });
      return render(args, 'Zavorth plugin onboarding plan', plan.formatText().split('\n'), {
        ok: plan.ok,
        plan,
      });
    }
    if (sub === 'apply' || sub === 'run') {
      const profile = String(args[2] || readFlag(args, 'profile') || '').trim() || undefined;
      const optionalRaw = readFlag(args, 'optional') || readFlag(args, 'opt') || '';
      const optionalIds = optionalRaw ? String(optionalRaw).split(/[,\s]+/u).map((id) => id.trim()).filter(Boolean) : [];
      if (!args.includes('--yes')) {
        const plan = onboarding.plan(profile, { root, optionalIds });
        return render(
          args,
          'Zavorth plugin onboarding apply',
          ['Preview only — pass --yes to apply.', ...plan.formatText().split('\n')],
          { ok: false, dryRun: true, plan },
        );
      }
      const result = onboarding.apply(profile, {
        root,
        optionalIds,
        approved: true,
        force: args.includes('--force'),
      });
      return render(args, 'Zavorth plugin onboarding apply', result.formatText().split('\n'), {
        ok: result.ok,
        result,
      });
    }
    if (sub === 'undo' || sub === 'revert') {
      if (!args.includes('--yes')) {
        const status = onboarding.status(root);
        return render(
          args,
          'Zavorth plugin onboarding undo',
          [
            'Preview only — pass --yes to disable plugins enabled by last onboarding.',
            'Does not delete packages.',
            ...status.formatText().split('\n'),
            status.enabledIds?.length ? `would disable: ${status.enabledIds.join(', ')}`
              : 'would disable: (no enabledIds recorded)',
          ],
          { ok: false, dryRun: true, status },
        );
      }
      const result = onboarding.undo({ root, approved: true });
      return render(args, 'Zavorth plugin onboarding undo', result.formatText().split('\n'), {
        ok: result.ok,
        result,
      });
    }
    return render(
      args,
      'Zavorth plugin onboarding',
      [
        'Usage:',
        '  zavorth plugins onboarding status',
        '  zavorth plugins onboarding plan [minimal|core|recommended|full] [--optional gmail,linear]',
        '  zavorth plugins onboarding apply [profile] [--optional gmail] --yes [--force]',
        '  zavorth plugins onboarding undo --yes',
      ],
      { ok: false },
    );
  }

  if (action === 'sign') {
    const pluginPath = args[1] || readFlag(args, 'path') || readFlag(args, 'dir') || '';
    if (!pluginPath) {
      return render(
        args,
        'Zavorth plugin sign',
        [
          'Usage: zavorth plugins sign <path> [--yes]',
          'Writes SIGNATURE with sha256=... and ed25519=... when ZAVORTH_PLUGIN_ED25519_PRIVATE_KEY is set.',
        ],
        { ok: false },
      );
    }
    const target = path.resolve(root, pluginPath);
    if (!existsSync(target)) {
      return render(args, 'Zavorth plugin sign', [`Path not found: ${target}`], { ok: false });
    }
    if (!args.includes('--yes')) {
      return render(
        args,
        'Zavorth plugin sign',
        [
          `Preview sign: ${target}`,
          'Will write SIGNATURE (sha256 + ed25519 if private key is configured).',
          'Add --yes to write the sidecar.',
        ],
        { dryRun: true, path: target },
      );
    }
    const signatureService = new PluginSignatureService();
    const signed = signatureService.signPackage(target, { yes: true });
    return render(
      args,
      'Zavorth plugin sign',
      [
        signed.ok ? `Signed: ${signed.packageDir}` : `Sign failed: ${signed.packageDir}`,
        `Checksum: ${signed.packageChecksum || 'none'}`,
        `SIGNATURE: ${signed.signaturePath}`,
        `ed25519: ${signed.ed25519 ? 'yes' : 'no (private key not set)'}`,
        ...signed.findings.map((line) => ` ? ${line}`),
      ],
      { ok: signed.ok, result: signed },
    );
  }

  if (action === 'test') {
    const pluginPath = args[1] || readFlag(args, 'path') || readFlag(args, 'dir') || '';
    if (!pluginPath) {
      return render(args, 'Zavorth plugin test', ['Usage: zavorth plugins test <path>'], { ok: false });
    }
    const harness = new PluginTestHarnessService({ stateBridge: bridge });
    const result = await harness.run({ root, pluginPath });
    const lines = [
      `Plugin test: ${result.pluginId || '<unknown>'}`,
      `Path: ${result.pluginPath}`,
      `ok=${result.ok}`,
      ...result.results.map((item) => `  ${item.ok ? 'ok' : 'fail'} ${item.name}: ${item.detail}`),
    ];
    return render(args, 'Zavorth plugin test', lines, { ok: result.ok, result });
  }

  if (action === 'new') {
    const id = idFromSpec(args[1] || readFlag(args, 'id') || '');
    if (!id) {
      return render(
        args,
        'Zavorth plugin new',
        [
          'Usage: zavorth plugins new <id> [--kind tool|bridge|…] [--enable] [--smoke] [--yes]',
          'Creates plugins/<id> (tool → main.ping; bridge → HTTP/CLI/MCP soft-fail invoke).',
          '--enable / --run: install + enable (trust=trusted local dev).',
          '--smoke: enable + run Plugin OS test harness.',
        ],
        { ok: false },
      );
    }
    const kind = String(readFlag(args, 'kind') || readFlag(args, 'module-kind') || 'tool').trim() || 'tool';
    const enable = args.includes('--enable') || args.includes('--run');
    const smoke = args.includes('--smoke');
    const yes = args.includes('--yes') || enable || smoke;
    const targetDir = path.resolve(root, readFlag(args, 'dir') || path.join('plugins', id));
    if (!isInside(root, targetDir)) {
      return render(args, 'Zavorth plugin new', ['Refusing to create plugin outside the workspace.'], { ok: false });
    }
    if (!yes) {
      return render(
        args,
        'Zavorth plugin new',
        [
          `Preview new plugin: ${id}`,
          `Target: ${targetDir}`,
          `Kind: ${kind}`,
          kind === 'bridge'
            ? 'Files: manifest.json, index.js (bridge.invoke http|cli|mcp), package.json, README.md'
            : 'Files: manifest.json, index.js (main.ping), package.json, README.md',
          smoke ? 'Mode: --smoke (scaffold + enable + harness)'
            : enable ? 'Mode: --enable/--run (scaffold + install + enable trusted)'
              : 'Mode: scaffold only (use --enable --smoke for one-shot)',
          'Add --yes, --enable, --run, or --smoke to execute.',
        ],
        { dryRun: true, id, targetDir, kind, enable, smoke },
      );
    }
    const result = await new PluginNewService({ stateBridge: bridge }).run({
      root,
      id,
      kind,
      enable,
      run: enable,
      smoke,
      targetDir,
    });
    return render(args, 'Zavorth plugin new', result.formatText().split('\n'), {
      ok: result.ok,
      result,
    });
  }

  if (action === 'promote-from-skill' || action === 'promote-skill') {
    const skillRef = String(args[1] || readFlag(args, 'id') || readFlag(args, 'skill') || '').trim();
    if (!skillRef) {
      return render(
        args,
        'Zavorth plugins promote-from-skill',
        [
          'Usage: zavorth plugins promote-from-skill <draft-id|ordinal> [--user <id>] [--dry-run]',
          'Alias of: zavorth learn promote <id> --kind plugin',
          'Scaffolds plugins/promoted/… from an experience skill draft (never auto-enables).',
        ],
        { ok: false },
      );
    }
    const dryRun = args.includes('--dry-run') || args.includes('--dryRun');
    const userIdx = args.indexOf('--user');
    const userId =
      userIdx >= 0 ? String(args[userIdx + 1] || '').trim() : process.env.USER || process.env.USERNAME || 'local-user';
    try {
      const loop = new ExperienceSkillLearningLoopService({ projectRoot: root });
      const result = loop.promote(userId, skillRef, { kind: 'plugin', dryRun });
      return render(args, 'Zavorth plugins promote-from-skill', result.text.split('\n'), {
        ok: result.ok,
        result,
        autoEnable: false,
      });
    } catch (error: unknown) {
      return render(
        args,
        'Zavorth plugins promote-from-skill',
        [error instanceof Error ? error.message : String(error)],
        { ok: false },
      );
    }
  }

  if (action === 'suggest') {
    const intent = String(
      args
        .slice(1)
        .filter((a) => !String(a).startsWith('--'))
        .join(' ') ||
        readFlag(args, 'intent') ||
        '',
    ).trim();
    if (!intent) {
      return render(
        args,
        'Zavorth plugin suggest',
        ['Usage: zavorth plugins suggest "<intent>"', 'Never auto-enables — shows Enable vs Recommend-only actions.'],
        { ok: false },
      );
    }
    const result = await new PluginOsSuggestService({ projectRoot: root, stateBridge: bridge }).suggest({
      root,
      intent,
      limit: Number(readFlag(args, 'limit') || 5) || 5,
    });
    return render(args, 'Zavorth plugin suggest', result.formatText().split('\n'), {
      ok: result.ok,
      suggest: result,
      autoEnable: false,
    });
  }

  if (action === 'recommend') {
    const intentParts = args.slice(1).filter((part) => !part.startsWith('--'));
    const intent =
      intentParts.join(' ').trim() || String(readFlag(args, 'intent') || readFlag(args, 'query') || '').trim();
    if (!intent) {
      return render(
        args,
        'Zavorth plugin recommend',
        ['Usage: zavorth plugins recommend "<intent>" [--limit N] [--llm]'],
        { ok: false },
      );
    }
    const limitRaw = readFlag(args, 'limit');
    const limit = limitRaw ? Number(limitRaw) : 5;
    const useLlm = args.includes('--llm') || args.includes('--use-llm');
    const result = await new PluginRouterService({ stateBridge: bridge }).recommend({
      root,
      intent,
      limit: Number.isFinite(limit) ? limit : 5,
      useLlm,
    });
    return render(args, 'Zavorth plugin recommend', result.formatText().split('\n'), {
      ok: result.ok,
      result,
    });
  }

  if (action === 'forge') {
    const forge = new PluginForgeService({ projectRoot: root, stateBridge: bridge });
    const sub = String(args[1] || '').trim().toLowerCase();
    const isApply = sub === 'apply';
    const isPlan = sub === 'plan' || sub === '';

    if (isApply) {
      const previewRef = args[2] || readFlag(args, 'preview') || readFlag(args, 'dir') || readFlag(args, 'id') || '';
      if (!previewRef) {
        return render(
          args,
          'Zavorth plugin forge apply',
          ['Usage: zavorth plugins forge apply <previewDir|id> --yes [--enable]'],
          { ok: false },
        );
      }
      if (!args.includes('--yes')) {
        return render(
          args,
          'Zavorth plugin forge apply',
          [
            `Preview apply: ${previewRef}`,
            'Will copy forge preview into .zavorth/plugins/<id> (or plugins/ with --bundled).',
            'Does not auto-enable unless --enable.',
            'Add --yes to apply (approved).',
          ],
          { dryRun: true, previewRef },
        );
      }
      const result = await forge.apply(previewRef, {
        approved: true,
        enable: args.includes('--enable'),
        root,
        target: args.includes('--bundled') ? 'plugins' : 'zavorth',
      });
      return render(args, 'Zavorth plugin forge apply', result.formatText().split('\n'), {
        ok: result.ok,
        result,
      });
    }

    const intentParts = (sub === 'plan' ? args.slice(2) : args.slice(1)).filter((part) => !part.startsWith('--'));
    const intent =
      intentParts.join(' ').trim() || String(readFlag(args, 'intent') || readFlag(args, 'query') || '').trim();
    if (!intent && isPlan) {
      return render(
        args,
        'Zavorth plugin forge',
        [
          'Usage: zavorth plugins forge plan "<intent>" [--id my-id]',
          '       zavorth plugins forge "<intent>" [--apply --yes] [--enable]',
          '       zavorth plugins forge apply <previewDir|id> --yes [--enable]',
        ],
        { ok: false },
      );
    }
    const plan = await forge.plan(intent, {
      id: readFlag(args, 'id') || undefined,
      root,
    });
    if (!args.includes('--apply')) {
      return render(args, 'Zavorth plugin forge plan', plan.formatText().split('\n'), {
        ok: plan.ok,
        result: plan,
      });
    }
    if (!args.includes('--yes')) {
      return render(
        args,
        'Zavorth plugin forge',
        [...plan.formatText().split('\n'), '', 'Plan ready. Add --apply --yes to materialize the package.'],
        { ok: plan.ok, dryRun: true, result: plan },
      );
    }
    if (!plan.ok) {
      return render(args, 'Zavorth plugin forge', plan.formatText().split('\n'), {
        ok: false,
        result: plan,
      });
    }
    const applied = await forge.apply(plan.previewDir, {
      approved: true,
      enable: args.includes('--enable'),
      root,
      target: args.includes('--bundled') ? 'plugins' : 'zavorth',
    });
    return render(
      args,
      'Zavorth plugin forge',
      [...plan.formatText().split('\n'), '', ...applied.formatText().split('\n')],
      { ok: plan.ok && applied.ok, plan, apply: applied },
    );
  }

  if (action === 'mcp') {
    const mcp = new PluginMcpBridgeService({ projectRoot: root });
    const sub = String(args[1] || 'list').trim().toLowerCase();
    if (sub === 'list' || sub === 'ls') {
      const servers = mcp.listServers({ root });
      const lines = servers.length
        ? servers.map((server) => `- ${server.id} enabled=${server.enabled} | ${server.summary}`)
        : ['No MCP servers found in config/mcp-servers.json'];
      return render(args, 'Zavorth plugin mcp list', lines, {
        ok: true,
        servers,
      });
    }
    if (sub === 'status') {
      const serverId = args[2] || readFlag(args, 'id') || readFlag(args, 'server') || '';
      const servers = mcp.listServers({ root });
      if (!serverId) {
        return render(
          args,
          'Zavorth plugin mcp status',
          [`configured=${servers.length}`, ...servers.map((server) => `- ${server.id} enabled=${server.enabled}`)],
          { ok: true, servers },
        );
      }
      const hit = servers.find((server) => server.id === serverId);
      if (!hit) {
        return render(
          args,
          'Zavorth plugin mcp status',
          [`MCP server not found: ${serverId}`, `Known: ${servers.map((s) => s.id).join(', ') || 'none'}`],
          { ok: false },
        );
      }
      return render(
        args,
        'Zavorth plugin mcp status',
        [
          `id: ${hit.id}`,
          `enabled: ${hit.enabled}`,
          `command: ${hit.command || 'n/a'}`,
          `capability: ${hit.capability || 'n/a'}`,
          hit.enabled ? 'Server is enabled in config/mcp-servers.json'
            : `Enable MCP server ${hit.id} in config/mcp-servers.json`,
        ],
        { ok: true, server: hit },
      );
    }
    if (sub === 'materialize' || sub === 'create') {
      const serverId = args[2] || readFlag(args, 'id') || readFlag(args, 'server') || '';
      if (!serverId) {
        return render(
          args,
          'Zavorth plugin mcp materialize',
          ['Usage: zavorth plugins mcp materialize <serverId> --yes [--force]'],
          { ok: false },
        );
      }
      if (!args.includes('--yes')) {
        return render(
          args,
          'Zavorth plugin mcp materialize',
          [
            `Preview materialize bridge for MCP server: ${serverId}`,
            'Writes .zavorth/plugins/mcp-<id>/ with mcp.invoke + mcp.status.',
            'Add --yes to write the package.',
          ],
          { dryRun: true, serverId },
        );
      }
      const result = mcp.materializeBridgePlugin(serverId, {
        root,
        force: args.includes('--force'),
      });
      return render(args, 'Zavorth plugin mcp materialize', result.formatText().split('\n'), {
        ok: result.ok,
        result,
      });
    }
    return render(
      args,
      'Zavorth plugin mcp',
      [
        'Usage:',
        '  zavorth plugins mcp list',
        '  zavorth plugins mcp status [serverId]',
        '  zavorth plugins mcp materialize <serverId> --yes [--force]',
      ],
      { ok: false },
    );
  }

  if (action === 'dev') {
    const pluginPath = args[1] || readFlag(args, 'path') || readFlag(args, 'dir') || '';
    if (!pluginPath) {
      return render(
        args,
        'Zavorth plugin dev',
        [
          'Usage: zavorth plugins dev <path> [--trust review|trusted] [--no-enable] [--watch] [--write-manifest] [--watch-ms N] [--json]',
        ],
        { ok: false },
      );
    }
    const trustRaw = String(readFlag(args, 'trust') || 'trusted').trim().toLowerCase();
    const trust = trustRaw === 'review' ? ('review' as const) : ('trusted' as const);
    const enable = !args.includes('--no-enable');
    const watch = args.includes('--watch');
    const writeManifest = args.includes('--write-manifest');
    const watchMsRaw = readFlag(args, 'watch-ms');
    const watchMs = watchMsRaw ? Number(watchMsRaw) : undefined;
    const watchIntervalRaw = readFlag(args, 'watch-interval') || readFlag(args, 'interval');
    const watchIntervalMs = watchIntervalRaw ? Number(watchIntervalRaw) : undefined;

    const snapshot = await new PluginDevService({ stateBridge: bridge }).run({
      root,
      pluginPath,
      enable,
      trust,
      applyInference: !args.includes('--no-inference'),
      writeManifest,
      watch,
      watchMs: Number.isFinite(watchMs) ? watchMs : undefined,
      watchIntervalMs: Number.isFinite(watchIntervalMs) ? watchIntervalMs : undefined,
    });

    if (watch && !watchMs && snapshot.stop) {
      const onSignal = () => {
        try {
          snapshot.stop?.();
        } catch {
          /* soft-fail */
        }
        process.exit(0);
      };
      process.once('SIGINT', onSignal);
      process.once('SIGTERM', onSignal);
      await new Promise<void>(() => {
        /* keep process alive until signal */
      });
    }

    const lines = formatSnapshotText(snapshot).split('\n');
    return render(args, 'Zavorth plugin dev', lines, {
      ok:
        snapshot.steps.every((step) => step.ok) ||
        snapshot.steps.some((step) => step.id === 'runtime-bootstrap' && step.ok),
      snapshot: {
        generatedAt: snapshot.generatedAt,
        pluginPath: snapshot.pluginPath,
        pluginId: snapshot.pluginId,
        steps: snapshot.steps,
        discovery: snapshot.discovery,
        load: snapshot.load,
        wire: snapshot.wire,
        inference: snapshot.inference,
        bridge: snapshot.bridge,
        nextCommands: snapshot.nextCommands,
      },
    });
  }

  if (action === 'scaffold' || action === 'create') {
    const id = idFromSpec(args[1] || readFlag(args, 'id') || 'zavorth-plugin');
    const targetDir = path.resolve(root, readFlag(args, 'dir') || path.join('plugins', id));
    const moduleKind = String(readFlag(args, 'module-kind') || readFlag(args, 'kind') || 'tool').trim() || 'tool';
    const scaffoldOptions = resolveScaffoldOptions(args);
    if (!isInside(root, targetDir)) {
      return render(args, 'Zavorth plugin scaffold', ['Refusing to scaffold outside the workspace.'], { ok: false });
    }
    const preview = [
      `Plugin id: ${id}`,
      `Target: ${targetDir}`,
      `Module kind: ${moduleKind}`,
      `Language: ${scaffoldOptions.language}`,
      `definePlugin-style package (hooks=${scaffoldOptions.withHooks} tools=${scaffoldOptions.withTools})`,
      scaffoldOptions.language === 'ts'
        ? 'Files: manifest.json, index.js, index.ts, define-plugin.example.js, README.md, package.json, zavorth.plugin.json'
        : 'Files: manifest.json, index.js, define-plugin.example.js, README.md, package.json, zavorth.plugin.json',
      'Add --yes to create this Plugin OS scaffold.',
    ];
    if (!args.includes('--yes')) {
      return render(args, 'Zavorth plugin scaffold', preview, {
        dryRun: true,
        id,
        targetDir,
        moduleKind,
        language: scaffoldOptions.language,
        withHooks: scaffoldOptions.withHooks,
        withTools: scaffoldOptions.withTools,
      });
    }
    const created = await scaffoldPlugin(root, targetDir, id, moduleKind, scaffoldOptions);
    return render(
      args,
      'Zavorth plugin scaffold',
      [
        `Created Plugin OS scaffold: ${id}`,
        `Target: ${targetDir}`,
        `Kind: ${moduleKind}`,
        `Language: ${scaffoldOptions.language}`,
        'Next: zavorth plugins dev ./plugins/<id>',
        'Or: zavorth plugins install ./plugins/<id> --yes',
        'Then: zavorth plugins enable <id> --yes',
        'Test: zavorth plugins test ./plugins/<id>',
      ],
      { plugin: created },
    );
  }

  return render(args, 'Zavorth plugins authoring', ['Unsupported action.'], { ok: false });
}
