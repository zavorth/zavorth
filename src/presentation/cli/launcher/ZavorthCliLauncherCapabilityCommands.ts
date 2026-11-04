#!/usr/bin/env node
/**
 * CLI builtin launcher — capability command slice.
 *
 * The capability/ecosystem surface of the builtin launcher: autonomy and
 * model-cost guards, dynamic workflows, effort control, visual receipts,
 * satellite approvals, runtime questions, status/readiness, operator check,
 * stay-online, smart commands and aliases, ACP, external-agent onboarding /
 * migration / gateway, capability mesh, agent review, skill curator,
 * persistent approvals, skill expansion and certification packs, gateway
 * matrix, execution backends, skill ecosystem, the full gateway control
 * block, sensitive-flow preview, the dynamic model catalog, providers/models
 * dispatch, native integrations and diagnostics export. Returns null when no
 * command matches so the launcher chain can continue.
 */

import {
  printBuiltinHelp,
  printCliPanel,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliCommandRuntime.ts';
import {
  runAutonomySlider,
  runModelCostGuard,
  runVisualReceiptsV2,
  runSatelliteApprovalCompanion,
  runNaturalRuntimeQuestions,
  runZavorthControlExperienceHome,
  runSmartCommands,
  runAcp,
  runExternalAgentMigrationPack,
  runExternalAgentOnboarding,
  runExternalAgentGateway,
  runCapabilityMesh,
  runAgentReview,
  runSkillCurator,
  runPersistentApprovals,
  runSkillExpansionPack,
  runCapabilityCertification,
  runProviderConsistency,
  runExecutionBackends,
  runSkillEcosystem,
  runGatewayMatrix,
  runProviderCapabilityCatalog,
  runProviderCapabilityMatrix,
  runNativeIntegrations,
  runReadyToGo,
  runOneCommandOperatorCheck,
  runStayOnline,
  runRuntimeReadiness,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliExperienceCommands.ts';
import {
  runDynamicWorkflows,
  runEffortControl,
  runSensitiveActionFlow,
  runProviderReadiness,
  runCliExperienceConsistency,
  runExperienceLayerDailyUseCertification,
  runGatewaySpine,
  normalizeMeshActivationArgs,
  runProviderLongTailActivation,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliRuntimeCommands.ts';
import { runDiagnosticsExport } from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliSystemCommands.ts';
import { runProviderChannelWizard } from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliExperienceCommands.ts';

export async function runZavorthCliLauncherCapabilityCommands(
  command: string,
  restArgs: string[],
): Promise<number | null> {
  if (command === 'autonomy' || command === 'autonomy-slider') {
    return runAutonomySlider(restArgs);
  }

  if (command === 'model-cost' || command === 'cost-guard' || command === 'budget-guard') {
    return runModelCostGuard(restArgs);
  }

  if (command === 'workflows' || command === 'dynamic-workflows' || command === 'workflow') {
    if (command === 'workflows' && ['status', 'process'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
      const { runZavorthCli } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCli.ts');
      return runZavorthCli(['workflows', ...restArgs]);
    }
    return runDynamicWorkflows(restArgs);
  }

  if (command === 'effort' || command === 'reasoning-effort' || command === 'thinking-effort') {
    return runEffortControl(restArgs);
  }

  if (command === 'visual-receipts' || command === 'receipts-v2') {
    return runVisualReceiptsV2(restArgs);
  }

  if (command === 'satellite-approvals' || command === 'satellite-approval' || command === 'mobile-approvals') {
    return runSatelliteApprovalCompanion(restArgs);
  }

  if (command === 'ask-runtime' || command === 'runtime-question' || command === 'runtime-ask') {
    return runNaturalRuntimeQuestions(restArgs);
  }

  if (command === 'zavorthControl-home' || command === 'experience-home' || command === 'zavorthControl-home') {
    return runZavorthControlExperienceHome(restArgs);
  }

  if (command === 'status' || command === 'ready' || command === 'ready-to-go') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('status');
    }
    return runReadyToGo(restArgs);
  }

  if (
    command === 'operator-check'
    || command === 'operator'
    || command === 'opcheck'
    || command === 'one-check'
  ) {
    return runOneCommandOperatorCheck(restArgs);
  }

  if (command === 'stay-online' || command === 'stayonline') {
    return runStayOnline(restArgs);
  }

  if (
    command === 'smart-command'
    || command === 'smart-commands'
    || command === 'slash'
    || command === 'slash-command'
    || command === 'commands-certification'
  ) {
    return runSmartCommands(restArgs);
  }

  if ([
    'new',
    'reset',
    'model',
    'personality',
    'persona',
    'retry',
    'undo',
    'compress',
    'usage',
    'insights',
    'skills',
    'skill',
    'stop',
    'platforms',
    'sethome',
  ].includes(command)) {
    return runSmartCommands([`/${command}`, ...restArgs]);
  }

  if (command === 'acp' || command === 'acpx') {
    return runAcp(restArgs);
  }

  // agent import -> governed external agent migration pack
  if (
    (command === 'agent' || command === 'agents')
    && ['import', 'migrate', 'migration'].includes(String(restArgs[0] || '').trim().toLowerCase())
  ) {
    return runExternalAgentMigrationPack(restArgs.slice(1));
  }

  if (
    command === 'external-agent-migration'
    || command === 'external-agent-migration-pack'
    || command === 'agent-import'
    || command === 'agent-migrate'
    || command === 'agents-import'
  ) {
    return runExternalAgentMigrationPack(restArgs);
  }

  if (
    command === 'external-agent-onboarding'
    || command === 'agent-onboarding'
    || command === 'agents-onboarding'
  ) {
    return runExternalAgentOnboarding(restArgs);
  }

  if (
    command === 'external-agent'
    || command === 'external-agents'
    || command === 'agent-gateway'
    || command === 'agents-gateway'
  ) {
    return runExternalAgentGateway(restArgs);
  }

  if (
    command === 'capability-mesh'
    || command === 'capabilities-mesh'
    || command === 'skill-broker'
    || command === 'capability-broker'
  ) {
    return runCapabilityMesh(restArgs);
  }

  if (
    command === 'agent-review'
    || command === 'review'
    || command === 'code-review'
    || command === 'repo-review'
  ) {
    return runAgentReview(restArgs);
  }

  if (
    command === 'skill-curator'
    || command === 'skills-curator'
    || command === 'curator'
    || command === 'curate-skills'
  ) {
    return runSkillCurator(restArgs);
  }

  if (
    command === 'persistent-approvals'
    || command === 'approval-policy'
    || command === 'auto-approval'
    || command === 'always-allow'
    || command === 'permito-sempre'
    || command === 'break-glass'
    || command === 'modo-extremo'
    || command === 'responsabilidade-total'
  ) {
    return runPersistentApprovals(restArgs);
  }

  if (command === 'approvals' && ['always', 'auto', 'policy', 'permito-sempre', 'break-glass'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
    return runPersistentApprovals(restArgs.slice(1));
  }

  if (
    command === 'skill-expansion-pack'
    || command === 'skills-expansion-pack'
    || command === 'expand-skills'
    || command === 'absorb-skills'
  ) {
    return runSkillExpansionPack(restArgs);
  }

  if (command === 'capability-certification' || command === 'native-certification' || command === 'certification-pack') {
    return runCapabilityCertification(restArgs);
  }

  if (command === 'provider-certification' || command === 'providers-certification') {
    return runProviderConsistency(restArgs);
  }

  if (command === 'gateway-matrix' || command === 'channels-matrix') {
    return runGatewayMatrix(restArgs);
  }

  if (command === 'execution-backends' || command === 'backends' || command === 'sandbox-backends') {
    return runExecutionBackends(restArgs);
  }

  if (command === 'skill-ecosystem' || command === 'skills-ecosystem') {
    return runSkillEcosystem(restArgs);
  }

  if (command === 'readiness' || command === 'runtime-readiness') {
    return runRuntimeReadiness(restArgs);
  }

  if (command === 'daily' || command === 'cli-home' || command === 'start-here' || command === 'home') {
    return runCliExperienceConsistency(restArgs);
  }

  if (command === 'experience-certify' || command === 'daily-certify') {
    return runExperienceLayerDailyUseCertification(restArgs);
  }

  if (command === 'gateway') {
    const gatewayControlSubcommand = String(restArgs[0] || 'status').trim().toLowerCase();
    if ([
      'status',
      'providers',
      'models',
      'combos',
      'combo',
      'cache',
      'rate-limits',
      'rate-limit',
      'ratelimits',
      'doctor',
    ].includes(gatewayControlSubcommand)) {
      const { runZavorthCli } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCli.ts');
      return runZavorthCli(['gateway', ...restArgs]);
    }
    if (String(restArgs[0] || '').trim().toLowerCase() === 'matrix') {
      return runGatewayMatrix(restArgs.slice(1));
    }
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Zavorth AI Gateway', [
        'Usage:',
        '  zavorth gateway status',
        '  zavorth gateway providers',
        '  zavorth gateway models',
        '  zavorth gateway combos',
        '  zavorth gateway cache stats',
        '  zavorth gateway rate-limits',
        '  zavorth gateway doctor',
        '  zavorth gateway matrix',
        '',
        'Legacy runtime projections:',
        '  zavorth gateway sessions',
        '  zavorth gateway channels',
        '  zavorth gateway approvals',
        '  zavorth gateway receipts',
        '  zavorth gateway artifacts',
        '',
        'Shows provider readiness, active route, fallback, cache, cost, latency and health.',
        '',
        'Options:',
        '  --json    Print the same AI Gateway projection as JSON.',
      ], 'info');
    }
    return runGatewaySpine(restArgs);
  }

  if (command === 'preview' || command === 'sensitive-flow' || command === 'sensitive-action') {
    return runSensitiveActionFlow(restArgs);
  }

  if (command === 'catalog') {
    const catalogAction = String(restArgs[0] || 'status').trim().toLowerCase();
    if (catalogAction === 'sync' || restArgs.includes('--sync')) {
      const { DynamicModelCatalogService } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/domain/providers/catalog/DynamicModelCatalogService.ts');
      const { CatalogProviderIngestionService } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/domain/providers/catalog/CatalogProviderIngestionService.ts');
      const syncResult = await DynamicModelCatalogService.ensureFreshCatalog();
      const ingestion = new CatalogProviderIngestionService().ingestFromRemoteCatalog();
      if (restArgs.includes('--json')) {
        process.stdout.write(`${JSON.stringify({ sync: syncResult, ingestion }, null, 2)}\n`);
      } else {
        process.stdout.write(`[catalog] sync: status=${syncResult.status} providers=${syncResult.providerCount} models=${syncResult.modelCount}${syncResult.error ? ` error=${syncResult.error}` : ''}\n`);
        process.stdout.write(`[catalog] official providers promoted: ${ingestion.promoted} (existing kept: ${ingestion.skippedExisting})\n`);
      }
      return syncResult.status === 'failed' ? 1 : 0;
    }
    if (catalogAction === 'status' || restArgs.includes('--json')) {
      const { DynamicModelCatalogService } = await import('../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/domain/providers/catalog/DynamicModelCatalogService.ts');
      const providers = DynamicModelCatalogService.listProviders();
      const summary = {
        providers: providers.length,
        models: providers.reduce((total, provider) => total + Object.keys(provider.models ?? {}).length, 0),
      };
      if (restArgs.includes('--json')) {
        process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      } else {
        process.stdout.write(`[catalog] providers=${summary.providers} models=${summary.models}\n`);
      }
      return 0;
    }
    return printBuiltinHelp('catalog');
  }

  if (command === 'providers' || command === 'models') {
    const providerAction = String(restArgs[0] || '').trim().toLowerCase();
    if (['doctor', 'canary', 'activate'].includes(providerAction)) {
      return runProviderLongTailActivation(normalizeMeshActivationArgs('provider', providerAction, restArgs));
    }
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Zavorth models', [
        'Usage: zavorth models [options] [command]',
        '',
        'Model/provider discovery, readiness and configuration',
        '',
        'Options:',
        '  -h, --help       Display help for command',
        '  --json           Output JSON when supported',
        '',
        'Commands:',
        '  status           Show configured provider readiness',
        '  catalog          Show provider catalog and capabilities',
        '  matrix           Show canonical provider capability matrix',
        '  add              Configure a provider',
        '  add --discover   Auto-discover models from provider API',
        '  setup            Guided provider setup',
        '  switch           Change active provider/model',
        '  consistency           Show provider readiness inventory',
        '',
        'Examples:',
        '  zavorth models status',
        '  zavorth models catalog',
        '  zavorth models add --provider openai --model gpt-4.1',
        '  zavorth models add --discover --provider groq --base-url https://api.groq.com/openai/v1',
      ], 'info');
    }
    if (providerAction === 'consistency') {
      return runProviderConsistency(restArgs.slice(1));
    }
    if (['catalog', 'capabilities', 'capability-catalog', 'all', 'inventory'].includes(providerAction)) {
      return runProviderCapabilityCatalog(restArgs.slice(1));
    }
    if (['matrix', 'capability-matrix', 'coverage'].includes(providerAction)) {
      return runProviderCapabilityMatrix(restArgs.slice(1));
    }
    if (['add', 'setup', 'configure', 'switch'].includes(providerAction)) {
      return runProviderChannelWizard(['providers', ...restArgs]);
    }
    return runProviderReadiness(restArgs);
  }

  if (command === 'native' || command === 'integrations') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printCliPanel('Zavorth native', [
        'Usage: zavorth native [options] [command]',
        '',
        'Inspect native provider, channel and capability inventory.',
        '',
        'Options:',
        '  -h, --help       Display help for command',
        '  --json           Output JSON when supported',
        '',
        'Commands:',
        '  catalog          Show native-ready providers, channels and capabilities',
        '  list             Alias for catalog',
        '  ready            Show readiness-oriented inventory',
        '',
        'Examples:',
        '  zavorth native catalog',
        '    Inspect native adapters.',
        '  zavorth native catalog --json',
        '    Print machine-readable inventory.',
        '',
        'Docs: zavorth help reference',
      ], 'info');
    }
    const action = String(restArgs[0] || 'catalog').trim().toLowerCase();
    if (['catalog', 'list', 'inventory', 'ready'].includes(action)) {
      return runNativeIntegrations(restArgs.slice(1));
    }
  }

  if (command === 'diagnostics') {
    const action = String(restArgs[0] || '').trim().toLowerCase();
    if (action === 'export') {
      return runDiagnosticsExport(restArgs.slice(1));
    }
    return printCliPanel('Zavorth diagnostics', [
      'Usage: zavorth diagnostics export [options]',
      '',
      'Exports system diagnostics in a sanitized format.',
      '',
      'Options:',
      '  -o, --output=<path>   Custom output path for the JSON export file.',
      '  --json                Output raw JSON response to stdout.',
    ], 'info');
  }

  return null;
}
