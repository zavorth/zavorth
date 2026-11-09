import {
  GatewayChatStreamProjection,
  type EventFrame,
  type GatewayProtocolRequestOptions,
} from "@zavorth/gateway-client/browser";
import { asNullableRecord } from "@zavorth/normalization-core/record-coerce";
import { parseAgentSessionKeyParts } from "@zavorth/session-url-contract";
import { GatewaySessionRowEvents } from "./GatewaySessionRowEventDispatcher.ts";

export type SovereignRequestClient = {
  request<TResult>(
    methodName: string,
    methodParams?: unknown,
    requestOptions?: GatewayProtocolRequestOptions,
  ): Promise<TResult>;
};

export class GatewayChatEvents {
  private readonly streamProjection = new GatewayChatStreamProjection();
  private readonly sessionRowsPipeline = new GatewaySessionRowEvents();
  private readonly projectionCache = new WeakMap<EventFrame, EventFrame | null>();

  constructor(private readonly onTriggerReconnect: (disconnectionReason: string) => void) {}

  public clear(): void {
    this.streamProjection.clear();
    this.sessionRowsPipeline.clear();
  }

  public async request<TResult>(
    clientTarget: SovereignRequestClient,
    rpcMethod: string,
    rpcParams?: unknown,
    rpcOptions?: GatewayProtocolRequestOptions,
  ): Promise<TResult> {
    const outcome = await clientTarget.request<TResult>(rpcMethod, rpcParams, rpcOptions);

    if (rpcMethod === "sessions.messages.unsubscribe") {
      const parsedOutcomeKey = asNullableRecord(outcome)?.key;
      const requestRecord = asNullableRecord(rpcParams);
      const parsedAgentIdentifier =
        (typeof parsedOutcomeKey === "string" ? parseAgentSessionKeyParts(parsedOutcomeKey)?.agentId : undefined) ??
        requestRecord?.agentId ??
        (parsedOutcomeKey === "global" && typeof requestRecord?.key === "string"
          ? parseAgentSessionKeyParts(requestRecord.key)?.agentId
          : undefined);

      this.streamProjection.retire((activeStream) => {
        const streamAgentIdentifier =
          activeStream.agentId ?? parseAgentSessionKeyParts(activeStream.sessionKey)?.agentId;
        return activeStream.sessionKey === parsedOutcomeKey && streamAgentIdentifier === parsedAgentIdentifier;
      });
    }

    return outcome;
  }

  public dispatch(wireEvent: EventFrame, targetListener?: (dispatchedEvent: EventFrame) => void): void {
    const projectedEvent = this.project(wireEvent);
    if (projectedEvent) {
      targetListener?.(projectedEvent);
    }
  }

  private project(rawEvent: EventFrame): EventFrame | null {
    if (
      rawEvent.event !== "chat" &&
      rawEvent.event !== "sessions.changed" &&
      rawEvent.event !== "session.message"
    ) {
      return rawEvent;
    }

    if (this.projectionCache.has(rawEvent)) {
      return this.projectionCache.get(rawEvent) ?? null;
    }

    const projectionOutcome =
      rawEvent.event === "chat"
        ? this.streamProjection.project(rawEvent)
        : this.sessionRowsPipeline.project(rawEvent);

    const resultingEvent = projectionOutcome.missingBaseline ? null : projectionOutcome.event;

    if (projectionOutcome.missingBaseline) {
      this.onTriggerReconnect(
        rawEvent.event === "chat" ? "chat stream baseline missing" : "session row baseline missing",
      );
    }

    this.projectionCache.set(rawEvent, resultingEvent);
    return resultingEvent;
  }
}
