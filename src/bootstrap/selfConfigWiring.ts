import path from 'node:path';
import type { ToolRegistry } from '../tools/ToolRegistry.js';
import { SystemConfigTool } from '../tools/SystemConfigTool.js';
import { createDefaultSubsystemRegistry } from '../services/selfconfig/createDefaultSubsystemRegistry.js';
import {
  getUnifiedApprovalHarness,
  registerApprovalReceiptSink,
} from '../services/approval/UnifiedApprovalHarnessService.js';
import { ApprovalReceiptJournal } from '../services/approval/ApprovalReceiptJournal.js';
import { getSystemLifecycleBus } from '../services/lifecycle/SystemLifecycleBus.js';
import {
  attachSystemLifecycleJournal,
  type SystemLifecycleJournalHandle,
} from '../services/lifecycle/SystemLifecycleJournal.js';

export type SelfConfigWiring = {
  readonly tool: SystemConfigTool;
  readonly receiptJournal: ApprovalReceiptJournal;
  readonly lifecycleJournal: SystemLifecycleJournalHandle;
  readonly dispose: () => void;
};

export function wireSelfConfigToolRuntime(
  toolRegistry: ToolRegistry,
  options: { readonly projectRoot?: string } = {},
): SelfConfigWiring {
  const projectRoot = options.projectRoot || process.env.ZAVORTH_PROJECT_ROOT || process.cwd();

  const harness = getUnifiedApprovalHarness();
  const lifecycleBus = getSystemLifecycleBus();

  const receiptJournal = new ApprovalReceiptJournal({
    directory: path.join(projectRoot, '.zavorth', 'approvals'),
  });
  const disposeReceiptSink = registerApprovalReceiptSink((receipt) => receiptJournal.append(receipt));

  const lifecycleJournal = attachSystemLifecycleJournal(lifecycleBus, {
    directory: path.join(projectRoot, '.zavorth', 'activity'),
  });

  const tool = new SystemConfigTool({
    registry: createDefaultSubsystemRegistry(),
    harness,
    lifecycleBus,
    approvalQueue: harness.getQueueService(),
  });

  toolRegistry.register(tool, {
    toolName: 'system_config',
    surface: 'native-tool',
    capabilities: ['configuration'],
    defaultRisk: 'review',
    requiresConfirmation: true,
    description:
      'Lists, inspects, proposes, and applies self-configuration changes across registered subsystems under the unified approval harness.',
  });

  return {
    tool,
    receiptJournal,
    lifecycleJournal,
    dispose: () => {
      disposeReceiptSink();
      lifecycleJournal.dispose();
    },
  };
}
