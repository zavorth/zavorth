import { readFlag, render } from '../ZavorthCliSharedHelpers.js';
import { PluginStateBridgeService } from "../../../domain/ecosystem/infrastructure/plugins/PluginStateBridgeService.js";
import { PluginOsControlPlaneService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsControlPlaneService.js";
import { PluginOsObservabilityService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsObservabilityService.js";
import { PluginOsAgentSurfaceService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsAgentSurfaceService.js";
import { PluginOsTelemetryService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsTelemetryService.js";
import { PluginOsPromptInjectionService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsPromptInjectionService.js";
import { PluginOsReceiptTimelineService } from "../../../domain/ecosystem/infrastructure/plugins/PluginOsReceiptTimelineService.js";

export function isPluginsControlPlaneAction(action: string): boolean {
  return [
    'plane', 'status', 'metrics', 'agent-surface', 'surface',
    'telemetry', 'receipts', 'activity', 'timeline', 'inject-mode', 'inject',
  ].includes(action);
}

export async function handlePluginsControlPlane(
  root: string,
  args: string[],
  action: string,
  bridge: PluginStateBridgeService,
): Promise<{ exitCode: number; output: string }> {
  if (action === 'plane' || action === 'status') {
    const plane = new PluginOsControlPlaneService({ projectRoot: root, stateBridge: bridge });
    const snapshot = plane.buildSnapshot(root);
    return render(args, 'Zavorth plugin control plane', plane.formatSnapshotText(snapshot).split('\n'), {
      ok: true,
      snapshot,
    });
  }

  if (action === 'metrics') {
    const observability = new PluginOsObservabilityService({ projectRoot: root, stateBridge: bridge });
    const persist = args.includes('--persist') || args.includes('--write');
    if (persist) {
      const written = observability.persistSnapshot(root);
      return render(
        args,
        'Zavorth plugin metrics',
        [
          ...written.snapshot.formatText().split('\n'),
          written.path ? `persisted: ${written.path}` : 'persist soft-failed',
        ],
        {
          ok: written.ok,
          metrics: written.snapshot,
          path: written.path,
        },
      );
    }
    const metrics = observability.buildSnapshot(root);
    return render(args, 'Zavorth plugin metrics', metrics.formatText().split('\n'), {
      ok: true,
      metrics,
    });
  }

  if (action === 'agent-surface' || action === 'surface') {
    const surface = new PluginOsAgentSurfaceService({ projectRoot: root, stateBridge: bridge }).buildSurface({ root });
    const wantInject = args.includes('--inject') || args.includes('--prompt');
    if (wantInject) {
      const injection = new PluginOsPromptInjectionService({ projectRoot: root }).buildInjection({
        root,
        recordTelemetry: true,
      });
      return render(
        args,
        'Zavorth plugin agent surface (inject)',
        [`injected=${injection.injected} reason=${injection.reason}`, injection.block || '(empty)'],
        {
          ok: injection.injected,
          injection,
          surface: {
            generatedAt: surface.generatedAt,
            health: surface.health,
            promptBlock: surface.promptBlock,
          },
        },
      );
    }
    return render(args, 'Zavorth plugin agent surface', surface.formatText().split('\n'), {
      ok: true,
      surface: {
        generatedAt: surface.generatedAt,
        health: surface.health,
        enabledPluginIds: surface.enabledPluginIds,
        firstPartyCatalog: surface.firstPartyCatalog,
        recommendHints: surface.recommendHints,
        promptBlock: surface.promptBlock,
        deepLinks: surface.deepLinks,
      },
    });
  }

  if (action === 'telemetry') {
    const sub = String(args[1] || '').trim().toLowerCase();
    const telemetry = new PluginOsTelemetryService({ projectRoot: root });
    if (sub === 'history') {
      const windowHours = Number(readFlag(args, 'hours') || 168) || 168;
      const bucketHours = Number(readFlag(args, 'bucket') || 6) || 6;
      const history = telemetry.history({ root, windowHours, bucketHours });
      return render(args, 'Zavorth plugin telemetry history', history.formatText().split('\n'), {
        ok: true,
        history,
      });
    }
    const hoursRaw =
      args[1] && !String(args[1]).startsWith('-') ? Number(args[1]) : Number(readFlag(args, 'hours') || 0);
    const windowHours = Number.isFinite(hoursRaw) && hoursRaw > 0 ? hoursRaw : 168;
    if (args.includes('--sample')) {
      telemetry.recordSample({ root });
    }
    const aggregate = telemetry.aggregate({ root, windowHours });
    return render(args, 'Zavorth plugin telemetry', aggregate.formatText().split('\n'), {
      ok: true,
      telemetry: aggregate,
    });
  }

  if (action === 'receipts' || action === 'activity' || action === 'timeline') {
    const limit = Number(args[1] || readFlag(args, 'limit') || 30) || 30;
    const timeline = new PluginOsReceiptTimelineService({ projectRoot: root }).buildTimeline({ root, limit });
    return render(args, 'Zavorth plugin receipts', timeline.formatText().split('\n'), {
      ok: true,
      timeline,
    });
  }

  if (action === 'inject-mode' || action === 'inject') {
    const mode = String(args[1] || readFlag(args, 'mode') || '').trim() as 'off' | 'compact' | 'standard' | 'full' | 'ab' | '';
    const injection = new PluginOsPromptInjectionService({ projectRoot: root });
    if (!mode) {
      const prefs = injection.loadPrefs(root);
      return render(
        args,
        'Zavorth plugin inject-mode',
        [
          `mode=${prefs.injectMode}`,
          `sample=${prefs.injectSamplePercent}%`,
          prefs.updatedAt ? `updated=${prefs.updatedAt}` : null,
          'Default product mode is compact. full/ab need ZAVORTH_PLUGIN_OS_PROMPT_ALLOW_FULL=1 in production.',
        ].filter(Boolean) as string[],
        { ok: true, injectPrefs: prefs },
      );
    }
    const sample = Number(readFlag(args, 'sample') || 100) || 100;
    const saved = injection.savePrefs(
      {
        injectMode: mode,
        injectSamplePercent: sample,
      },
      root,
    );
    return render(
      args,
      'Zavorth plugin inject-mode',
      [`saved mode=${saved.injectMode} sample=${saved.injectSamplePercent}%`],
      { ok: true, injectPrefs: saved },
    );
  }

  return render(args, 'Zavorth plugin control plane', ['Unsupported action.'], { ok: false });
}
