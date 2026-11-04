#!/usr/bin/env node
/**
 * CLI builtin launcher — product command slice.
 *
 * The daily product surface of the builtin launcher: script-forwarded helpers
 * (memory drafts, value tests, killer missions, demo, connectors), the
 * channel deepening/atlas/wizard dispatch, templates/missions/receipts
 * productization projections, profiles, native learning, conversational
 * setup, guided missions, capability store, do-it-with-me and the trust
 * panel. Returns null when no command matches so the launcher chain can
 * continue with the next slice.
 */

import {
  npmInherited,
  printBuiltinHelp,
  projectRoot,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliCommandRuntime.ts';
import {
  runGuidedMissions,
  runProductizationProtectedRuntime,
  runExperienceProfiles,
  runNativeLearningLoop,
  runConversationalSetup,
  runCapabilityStore,
  runDoItWithMe,
  runTrustApprovalUxFinal,
  runTrustPanel,
  runChannelCapabilityAtlas,
  runChannelDeepening,
  runProviderChannelWizard,
  runGatewayMatrix,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliExperienceCommands.ts';
import {
  normalizeMeshActivationArgs,
  resolveProductizationView,
  runChannelLongTailActivation,
} from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/ZavorthCliRuntimeCommands.ts';
import { runRiskBudgetCli } from '../../../../../../Projetos/Zavorth/.zavorth/worktrees/tool_wt_1792856014626/src/cli/RiskBudgetCli.ts';

export async function runZavorthCliLauncherProductCommands(
  command: string,
  restArgs: string[],
): Promise<number | null> {
  if (command === 'memory-drafts' || command === 'memory-draft') {
    return npmInherited(['exec', 'tsx', '--', 'scripts/memory-drafts-run.ts', ...restArgs], projectRoot);
  }

  if (command === 'value-test' || command === 'value-tests') {
    return npmInherited(['exec', 'node', '--', 'scripts/value-test-all.mjs', ...restArgs], projectRoot);
  }

  if (command === 'killer' || command === 'killer-missions') {
    return npmInherited(['exec', 'tsx', '--', 'scripts/killer-missions-run.ts', ...restArgs], projectRoot);
  }

  if (command === 'demo') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('demo');
    }
    return npmInherited(['exec', 'tsx', '--', 'scripts/zavorth-product-demo.ts', ...restArgs], projectRoot);
  }

  if (command === 'connectors' || command === 'connector') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('connectors');
    }
    return npmInherited(['exec', 'tsx', '--', 'scripts/zavorth-connectors.ts', ...restArgs], projectRoot);
  }

  if (command === 'channels' || command === 'channel') {
    // [gateway channels] Product mirror for channel setup, proofs and readiness.
    const channelAction = String(restArgs[0] || '').trim().toLowerCase();
    const channelSubAction = String(restArgs[1] || '').trim().toLowerCase();
    const deepeningChannels = new Set([
      'api',
      'bluebubbles',
      'cli',
      'clickclack',
      'discord',
      'email',
      'feishu',
      'googlechat',
      'home-assistant',
      'imessage',
      'instagram',
      'irc',
      'lark',
      'line',
      'matrix',
      'mattermost',
      'msteams',
      'nextcloud-talk',
      'nostr',
      'qqbot',
      'signal',
      'slack',
      'sms',
      'synology-chat',
      'telegram',
      'tlon',
      'twitch',
      'web',
      'webhooks',
      'wecom',
      'weixin',
      'whatsapp',
      'whatsapp-baileys',
      'whatsapp-cloud',
      'yuanbao',
      'zalo',
      'zalouser',
    ]);
    const deepeningActions = new Set([
      'doctor',
      'health',
      'inspect',
      'outbox',
      'pair',
      'pairing',
      'proof',
      'read',
      'send',
      'send-test',
      'setup',
      'status',
      'test',
    ]);
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('channels');
    }
    if (['atlas', 'matrix', 'capability-atlas', 'capabilities', 'coverage'].includes(channelAction)) {
      return runChannelCapabilityAtlas(restArgs.slice(1));
    }
    if (['doctor', 'canary', 'activate'].includes(channelAction)) {
      return runChannelLongTailActivation(normalizeMeshActivationArgs('channel', channelAction, restArgs));
    }
    if (['catalog', 'list', 'all', 'inventory', 'status', 'coverage', 'deepening'].includes(channelAction)) {
      return runChannelDeepening(restArgs);
    }
    if (deepeningChannels.has(channelAction) && (channelSubAction === '' || deepeningActions.has(channelSubAction))) {
      return runChannelDeepening(restArgs);
    }
    if ([
      'add',
      'setup',
      'configure',
      'telegram',
      'discord',
      'slack',
      'whatsapp',
      'signal',
      'email',
    ].includes(channelAction)) {
      return runProviderChannelWizard(['channels', ...restArgs]);
    }
    return runGatewayMatrix(restArgs);
  }

  if (command === 'templates') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('templates');
    }
    if (restArgs.includes('--guided') || restArgs.includes('--experience')) {
      return runGuidedMissions(restArgs);
    }
    return runProductizationProtectedRuntime('templates', restArgs);
  }

  if (command === 'missions') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('missions');
    }
    if (['guide', 'guided', 'catalog', 'recommend'].includes(String(restArgs[0] || '').trim().toLowerCase())) {
      return runGuidedMissions(restArgs.slice(1));
    }
    return runProductizationProtectedRuntime('missions', restArgs);
  }

  if (command === 'receipts') {
    if (restArgs.includes('--help') || restArgs.includes('-h')) {
      return printBuiltinHelp('receipts');
    }
    return runProductizationProtectedRuntime('receipts', restArgs);
  }

  if (command === 'product' || command === 'daily-use') {
    return runProductizationProtectedRuntime(resolveProductizationView(restArgs), restArgs);
  }

  if (command === 'experience' || command === 'profile' || command === 'profiles') {
    return runExperienceProfiles(restArgs);
  }

  if (command === 'learn' || command === 'learning' || command === 'mnemos-learning' || command === 'native-learning-loop') {
    const first = String(restArgs[0] || '').trim().toLowerCase();
    const forwarded = first === 'loop' || first === 'status' || first === 'native' ? restArgs.slice(1) : restArgs;
    return runNativeLearningLoop(forwarded);
  }

  if (command === 'conversation' || command === 'conversational-setup' || command === 'calibrate') {
    return runConversationalSetup(restArgs);
  }

  if (command === 'guided-missions' || command === 'mission-guide') {
    return runGuidedMissions(restArgs);
  }

  if (command === 'capability-store' || command === 'store') {
    return runCapabilityStore(restArgs);
  }

  if (command === 'do-it-with-me' || command === 'with-me' || command === 'guide-me') {
    return runDoItWithMe(restArgs);
  }

  if (command === 'trust' || command === 'trust-approval' || command === 'approval-ux') {
    if (String(restArgs[0] || '').trim().toLowerCase() === 'budget') {
      return runRiskBudgetCli(restArgs.slice(1));
    }
    return runTrustApprovalUxFinal(restArgs);
  }

  if (command === 'trust-panel' || command === 'safety-panel') {
    if (String(restArgs[0] || '').trim().toLowerCase() === 'budget') {
      return runRiskBudgetCli(restArgs.slice(1));
    }
    return runTrustPanel(restArgs);
  }

  return null;
}
