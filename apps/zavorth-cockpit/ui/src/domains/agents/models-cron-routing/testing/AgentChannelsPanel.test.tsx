/* @vitest-environment jsdom */
import { expect, it } from "vitest";
import type { ChannelsStatusSnapshot } from "../../../../api/types.ts";
import { createChannelCapability } from "../../../../lib/channels/index.ts";
import { projectChannels } from "../../../../lib/reactive/domain-capabilities.ts";
import { createApplicationGateway } from "../../../../test-helpers/application-context.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "../../../../test-helpers/gateway-methods.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { AgentChannels } from "../../files/AgentChannelsPanelComponent.tsx";

function buildChannelsSnapshot(): ChannelsStatusSnapshot {
  return {
    ts: 1,
    channelOrder: ["discord"],
    channelLabels: { discord: "Discord" },
    channels: {},
    channelAccounts: { discord: [{ accountId: "demo", connected: true, configured: true }] },
    channelDefaultAccountId: { discord: "demo" },
  };
}

it("maintains cached channels across retries and invalidates feedback with connection changes", async () => {
  const rejectedDeferred = createDeferred<ChannelsStatusSnapshot>();
  const restoredDeferred = createDeferred<ChannelsStatusSnapshot>();
  const invalidatedDeferred = createDeferred<ChannelsStatusSnapshot>();
  const secondaryDeferred = createDeferred<ChannelsStatusSnapshot>();
  const retiredDeferred = createDeferred<ChannelsStatusSnapshot>();

  const deferredBatch = [
    rejectedDeferred,
    restoredDeferred,
    invalidatedDeferred,
    secondaryDeferred,
    retiredDeferred,
  ];
  const responseQueue = [
    Promise.resolve(buildChannelsSnapshot()),
    ...deferredBatch.map((entry) => entry.promise),
  ];

  const gatewayFixture = createApplicationGateway();
  gatewayFixture.publish({
    ...gatewayFixture.gateway.snapshot,
    client: createTestGatewayClient(() => responseQueue.shift()),
    phase: "connected",
    hello: gatewayHelloForMethods(["channels.status"], ["operator.read"]),
  });

  const channelCapability = createChannelCapability(gatewayFixture.gateway);
  await channelCapability.refresh();

  let activeOperation: Promise<void> | undefined;

  const mountedView = mountSolid(() => {
    const projection = projectChannels(channelCapability);
    return (
      <AgentChannels
        context={{
          workspace: "default",
          model: "—",
          runtime: "pi",
          identityName: "Main",
          identityAvatar: "—",
          skillsLabel: "all skills",
          isDefault: true,
        }}
        configForm={null}
        readState={projection.read}
        onRefresh={() => {
          activeOperation = channelCapability.refresh();
        }}
        onSelectPanel={() => undefined}
      />
    );
  });

  const getRefreshControl = () =>
    Array.from(mountedView.container.querySelectorAll<HTMLButtonElement>("button")).find(
      (btn) => btn.getAttribute("aria-label") === "Refresh",
    )!;

  const initialDiscordRow = Array.from(mountedView.container.querySelectorAll(".settings-row")).find(
    (node) => node.querySelector(".settings-row__title")?.textContent === "Discord",
  );

  const assertViewState = (isBusy: boolean, expectedTitle: string | null, expectedError: string | null = null) =>
    waitForSolid(() => {
      expect(getRefreshControl().disabled).toBe(isBusy);
      if (isBusy) {
        expect(getRefreshControl().getAttribute("aria-busy")).toBe("true");
      }
      expect(mountedView.container.querySelector(".callout.danger")?.textContent ?? null).toBe(expectedError);
      expect(mountedView.container.contains(initialDiscordRow!)).toBe(expectedTitle !== null);
      if (expectedTitle) {
        expect(initialDiscordRow?.querySelector(".settings-row__title")?.textContent).toBe(expectedTitle);
      }
    });

  try {
    expect(initialDiscordRow).toBeDefined();
    await waitForSolid(() => expect(getRefreshControl().disabled).toBe(false));

    getRefreshControl().click();
    await assertViewState(true, "Discord");

    rejectedDeferred.reject(new Error("Synthetic channel status unavailable"));
    await activeOperation;
    await assertViewState(false, "Discord", "Synthetic channel status unavailable");

    getRefreshControl().click();
    await assertViewState(true, "Discord", "Synthetic channel status unavailable");

    restoredDeferred.resolve({
      ...buildChannelsSnapshot(),
      channelLabels: { discord: "Discord recovered" },
      channelAccounts: { discord: [{ accountId: "demo", connected: false, configured: true }] },
    });
    await activeOperation;
    await assertViewState(false, "Discord recovered");

    getRefreshControl().click();
    const activeReadTask = channelCapability.state.channelsRead!;
    gatewayFixture.publishEvent({ type: "event", event: "config.changed", payload: {} });
    invalidatedDeferred.resolve(buildChannelsSnapshot());
    await activeReadTask.completion;
    await assertViewState(true, "Discord");

    secondaryDeferred.resolve({
      ...buildChannelsSnapshot(),
      channelLabels: { discord: "Configuration refreshed" },
    });
    await activeOperation;
    await assertViewState(false, "Configuration refreshed");

    getRefreshControl().click();
    const pendingBeforeReconnect = activeOperation;
    await waitForSolid(() => expect(getRefreshControl().disabled).toBe(true));

    gatewayFixture.publish({
      ...gatewayFixture.gateway.snapshot,
      client: createTestGatewayClient(() => ({
        ...buildChannelsSnapshot(),
        channelLabels: { discord: "Replacement connection" },
      })),
    });

    await assertViewState(false, null);

    getRefreshControl().click();
    await activeOperation;

    retiredDeferred.reject(new Error("Retired channel failure"));
    await pendingBeforeReconnect;

    await waitForSolid(() => {
      expect(getRefreshControl().disabled).toBe(false);
      expect(mountedView.container.querySelector(".callout.danger")).toBeNull();
      expect(mountedView.container.textContent).toContain("Replacement connection");
    });
  } finally {
    for (const d of deferredBatch) {
      d.resolve(buildChannelsSnapshot());
    }
    mountedView.unmount();
    channelCapability.dispose();
  }
});
