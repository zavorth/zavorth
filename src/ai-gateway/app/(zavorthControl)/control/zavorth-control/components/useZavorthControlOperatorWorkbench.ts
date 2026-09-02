export interface OperatorWorkbenchExperienceCard {
  id?: string;
  title?: string;
  description?: string;
  status?: string;
}

export interface OperatorWorkbenchViewModel {
  canonicalPath?: string;
  status?: string;
  operatorExperience?: {
    statusLabel?: string;
    cards?: OperatorWorkbenchExperienceCard[];
  };
  capabilities?: {
    nextAction?: string;
  };
  operatorWorkbench?: OperatorWorkbenchViewModel;
  nexusWorkbench?: OperatorWorkbenchViewModel;
}

export function useZavorthControlOperatorWorkbench(
  viewModel: OperatorWorkbenchViewModel | Record<string, unknown> = {},
): OperatorWorkbenchViewModel {
  const canonicalPath = '/api/v2/nexus/workbench';
  const vm = viewModel as OperatorWorkbenchViewModel;
  return vm.operatorWorkbench || vm.nexusWorkbench || {
    canonicalPath,
    status: 'unknown',
    operatorExperience: {
      statusLabel: 'Operator Workbench',
      cards: [],
    },
    capabilities: {
      nextAction: 'Open full readiness',
    },
  };
}

export const useZavorthControlNexusWorkbench = useZavorthControlOperatorWorkbench;

