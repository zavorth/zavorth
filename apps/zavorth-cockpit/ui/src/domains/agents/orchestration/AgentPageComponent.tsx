import type { JSX } from "@solidjs/web";
import { createEffect, createMemo } from "solid-js";
import { useApplication } from "../../../lib/reactive/context.ts";
import type { AgentsRouteData } from "../models-cron-routing/AgentRouteContracts.ts";
import { createAgentsPageState } from "./AgentPageStateService.ts";
import { AgentsViewComponent as Agents } from "./AgentsViewComponent.tsx";

export function AgentsPage(props: { routeData?: AgentsRouteData }): JSX.Element {
  const applicationContext = useApplication();
  const pageStateHandle = createAgentsPageState(applicationContext);

  createEffect(
    () => props.routeData,
    (incomingRouteData) => pageStateHandle.setRouteData(incomingRouteData),
  );

  const viewPropsSignal = createMemo(() => ({
    ...pageStateHandle.read(),
  }));

  return (
    <zavorth-agents-page>
      <Agents {...viewPropsSignal()} />
    </zavorth-agents-page>
  );
}

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "zavorth-agents-page": HTMLAttributes<HTMLElement>;
    }
  }
}
