import { createMemo, latest } from "solid-js";
import type { AgentMemoryDomainModel } from "./AgentMemoryPanelStateModel.ts";
import { AgentMemoryToggleConfirmationDialog } from "./AgentMemoryToggleConfirmationDialog.tsx";
import { AgentMemoryViewComponent } from "./AgentMemoryViewComponent.tsx";

export function AgentMemoryPanelViewComponent(props: { state: AgentMemoryDomainModel }) {
  const activeViewModel = createMemo(() => props.state.view());
  const resolvedDiaryOutcome = () => latest(() => props.state.diaryOutcome());

  return (
    <>
      <AgentMemoryViewComponent
        {...activeViewModel().dreaming}
        header={activeViewModel().header}
        onRefresh={() => void props.state.loadResources("all", true)}
        onSetEnabled={(enableFlag) => props.state.setEnabled(enableFlag)}
        configOpening={props.state.configOpening()}
        dreamDiaryActionLoading={props.state.diaryActionBusy()}
        dreamDiaryActionMessage={resolvedDiaryOutcome().message}
        dreamDiaryActionArchivePath={resolvedDiaryOutcome().archivePath}
      />
      <AgentMemoryToggleConfirmationDialog {...activeViewModel().toggle} />
    </>
  );
}
