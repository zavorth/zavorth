import { ShellLayoutBoundary } from "../../../app/shell-layout-traits-solid.tsx";
import { useApplication } from "../../../lib/reactive/context.ts";
import {
  createAgentMemoryDomainStore,
  type AgentMemoryTargetContract,
} from "./AgentMemoryPanelStateModel.ts";
import { AgentMemoryPanelViewComponent } from "./AgentMemoryPanelViewComponent.tsx";

type AgentMemoryPanelContainerProps = {
  initialAgentTarget: AgentMemoryTargetContract;
};

export function AgentMemoryPanelComponent(props: AgentMemoryPanelContainerProps) {
  const applicationContext = useApplication();
  const domainStateStore = createAgentMemoryDomainStore(
    applicationContext,
    () => props.initialAgentTarget,
  );

  return (
    <zavorth-agent-memory-panel>
      <ShellLayoutBoundary traits={{ toolbarHeader: true }}>
        <AgentMemoryPanelViewComponent state={domainStateStore} />
      </ShellLayoutBoundary>
    </zavorth-agent-memory-panel>
  );
}
