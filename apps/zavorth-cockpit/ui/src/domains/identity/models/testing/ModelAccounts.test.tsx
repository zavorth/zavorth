/* @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  UserModelAccount,
  UsersAuthConnectCatalogResult,
  UsersAuthConnectStatusResult,
  UsersListAuthLinksResult,
  UsersListModelAccountsResult,
  WizardStep,
} from "../../../../../../packages/gateway-protocol/src/index.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "../../../../app/context.ts";
import { i18n, t } from "../../../../i18n/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "../../../../test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "../../../../test-helpers/gateway-client.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { choosePickerValue, openPicker } from "../../../../test-helpers/select-picker.ts";
import { createSolidApplicationContextProvider } from "../../../../test-helpers/solid-application-context.tsx";
import { flush, waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import type { ModelAccountsTargetSource } from "../ModelAccountsStateModel.ts";
import { ModelAccounts } from "../ui/ModelAccountsComponent.tsx";

const getTranslation = (key: string) => t(`profilePage.modelAccounts.${key}`);
const authSelector = (suffix: string) => `.profile-auth-${suffix}`;

const selectors = {
  flow: ".model-accounts-flow",
  notice: ".model-accounts-notice",
  answer: ".wizard-step__form input",
  submit: '.wizard-step__form button[type="submit"]',
  password: 'input[type="password"]',
  alert: '[role="alert"]',
  host: "zavorth-model-accounts",
};

const mockConnectedStatus: UsersAuthConnectStatusResult = {
  status: "connected",
  authProfileId: "openai:personal",
  links: [{ provider: "openai", authProfileId: "openai:personal", updatedAt: 1 }],
};

const mockPersonalAccount: UserModelAccount = {
  authProfileId: "openai:personal",
  provider: "openai",
  label: "Ada · Personal workspace",
  authType: "oauth",
  selected: true,
};

const mockWorkAccount: UserModelAccount = {
  ...mockPersonalAccount,
  authProfileId: "openai:work",
  label: "Work",
  selected: false,
};

const mockCatalog: UsersAuthConnectCatalogResult = {
  providers: [
    { id: "openai", label: "OpenAI", methods: [{ id: "browser", label: "Browser sign-in" }] },
    { id: "xai", label: "Grok", methods: [{ id: "api-key", label: "API key" }] },
  ],
};

const createMockRedirectStep = (stepAttempt = 1): WizardStep => ({
  id: `redirect-${stepAttempt}`,
  type: "text",
  message: "Paste the redirect URL or wait for sign-in to finish.",
  externalUrl: `https://auth.openai.com/oauth/authorize?state=${stepAttempt}`,
});

function createMockInventory(accountsList: UserModelAccount[] = []): UsersListModelAccountsResult {
  return {
    profileId: "profile-1",
    accounts: accountsList,
    links: accountsList
      .filter((account) => account.selected)
      .map(({ provider, authProfileId }) => ({ provider, authProfileId, updatedAt: 1 })),
  };
}

type AccountRpcReply = UsersAuthConnectStatusResult | UsersListAuthLinksResult;

async function mountHarness(
  handleMutation: (methodName: string, params?: unknown) => Promise<AccountRpcReply> = async () => {
    throw new Error("Unexpected account mutation");
  },
  {
    expiresInMs = 60_000,
    scopes = ["operator.write"],
    accounts: initialAccounts = [],
    gatewayUrl,
    step,
  }: {
    expiresInMs?: number;
    scopes?: string[];
    accounts?: UserModelAccount[];
    gatewayUrl?: string;
    step?: WizardStep;
  } = {},
) {
  let startsCounter = 0;
  let listedInventory = createMockInventory(initialAccounts);
  const presentedConnects = new Set<string>();

  const mockRequest = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    switch (method) {
      case "users.authConnect.catalog":
        return mockCatalog;
      case "users.listModelAccounts":
        return listedInventory;
      case "users.authConnect.start":
        return { connectId: `connect-${++startsCounter}`, expiresAtMs: Date.now() + expiresInMs };
      case "users.authConnect.status":
        if (!presentedConnects.has(`connect-${startsCounter}`)) {
          presentedConnects.add(`connect-${startsCounter}`);
          return { status: "pending", step: step ?? createMockRedirectStep(startsCounter) };
        }
    }
    return handleMutation(method, params);
  });

  const testClient = createTestGatewayClient(mockRequest);
  if (gatewayUrl) {
    vi.spyOn(testClient, "gatewayUrl", "get").mockReturnValue(gatewayUrl);
  }

  const { gateway, publish, publishEvent } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: testClient,
      phase: "connected",
      hello: { type: "hello-ok", protocol: 3, auth: { role: "operator", scopes } },
      selfUser: { id: "profile-1", name: "Ada" },
    }),
  );

  const providerWrapper = createSolidApplicationContextProvider({
    gateway,
  } as unknown as ApplicationContext);

  let currentProfileId = "profile-1";
  let triggerPageRefresh = () => {};

  const targetSource: ModelAccountsTargetSource = {
    read: () => ({ gateway: gateway.snapshot, identityId: "profile-1", profileId: currentProfileId }),
    subscribe: (notify) => gateway.subscribe(notify),
    subscribeRefresh: (notify) => {
      triggerPageRefresh = notify;
      return () => {
        triggerPageRefresh = () => {};
      };
    },
  };

  const solidView = mountSolid(() => <ModelAccounts target={targetSource} />, {
    wrapper: providerWrapper.wrapper,
  });
  const container = solidView.container;

  const getButton = (cssSelector: string) => container.querySelector<HTMLButtonElement>(cssSelector)!;
  const getAccountPicker = () => container.querySelector<HTMLElement>(authSelector("account-picker"))!;
  const getAccountTrigger = () =>
    getAccountPicker().querySelector<HTMLButtonElement>(".picker-select__trigger")!;

  await waitForSolid(() => expect(getButton(authSelector("add-account")).disabled).toBe(false));

  return {
    accounts: container,
    showAccounts(nextAccounts: UserModelAccount[]) {
      listedInventory = createMockInventory(nextAccounts);
    },
    query: container.querySelector.bind(container),
    queryAll: (cssSelector: string) => container.querySelectorAll(cssSelector),
    button: getButton,
    refresh: () => triggerPageRefresh(),
    accountPicker: getAccountPicker,
    accountTrigger: getAccountTrigger,
    current: () => getAccountTrigger().textContent,
    async chooseAccount(optionValue: string) {
      await choosePickerValue(getAccountPicker(), optionValue);
      flush();
    },
    async accountChoices() {
      const activePicker = await openPicker(getAccountPicker());
      const choiceOptions = [...activePicker.querySelectorAll('[role="option"]')].map(
        (opt) => opt.textContent,
      );
      getAccountTrigger().click();
      flush();
      return choiceOptions;
    },
    async openSignIn() {
      getButton(authSelector("add-account")).click();
      await waitForSolid(() =>
        expect(getButton(authSelector("provider .picker-select__trigger")).disabled).toBe(false),
      );
    },
    input: (cssSelector: string, val: string) => applyInputValue(container, cssSelector, val),
    text: () => container.textContent,
    error: () => container.querySelector(selectors.alert)?.textContent,
    calls: (methodName: string) => mockRequest.mock.calls.filter(([name]) => name === methodName),
    expectCall: (methodName: string, callParams: Record<string, unknown>) =>
      expect(mockRequest).toHaveBeenCalledWith(methodName, { profileId: "profile-1", ...callParams }),
    unmount: solidView.unmount,
    setProfileId(nextId: string) {
      currentProfileId = nextId;
      publish(gateway.snapshot);
    },
    request: mockRequest,
    async start(providerKey = "openai") {
      getButton(authSelector("add-account"))?.click();
      await waitForSolid(() =>
        expect(getButton(authSelector("provider .picker-select__trigger")).disabled).toBe(false),
      );
      await choosePickerValue(container.querySelector<HTMLElement>(authSelector("provider"))!, providerKey);
      flush();
      getButton(authSelector("connect-start")).click();
      await waitForSolid(() => expect(container.querySelector(selectors.flow)).not.toBeNull());
      await advanceTimer(0);
    },
    emit(nextSnapshot: Partial<ApplicationGatewaySnapshot>, replaceClient = false) {
      publish({
        ...gateway.snapshot,
        ...nextSnapshot,
        ...(replaceClient ? { client: createTestGatewayClient(mockRequest) } : {}),
      });
    },
    emitEvent: publishEvent,
  };
}

async function applyInputValue(domContainer: HTMLElement, selectorStr: string, inputVal: string) {
  const targetInput = domContainer.querySelector<HTMLInputElement>(selectorStr)!;
  targetInput.value = inputVal;
  targetInput.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
  return targetInput;
}

async function advanceTimer(advanceMilliseconds: number) {
  await vi.advanceTimersByTimeAsync(advanceMilliseconds);
  flush();
}

describe("Sovereign Model Accounts Component", () => {
  beforeEach(async () => {
    await i18n.setLocale("en");
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each(["identity", "write", "profile", "disconnected"] as const)(
    "explains the %s restriction without changing saved accounts",
    async (reasonKind) => {
      const harness = await mountHarness(undefined, { accounts: [mockPersonalAccount] });
      if (reasonKind === "identity") {
        harness.emit({ selfUser: null });
      } else if (reasonKind === "write") {
        harness.emit({
          hello: {
            type: "hello-ok",
            protocol: 3,
            auth: { role: "operator", scopes: ["operator.read"] },
          },
        });
      } else if (reasonKind === "profile") {
        harness.setProfileId("");
      } else {
        harness.emit({ phase: "reconnecting" });
      }

      await waitForSolid(() => expect(harness.text()).toContain(getTranslation(`unavailable.${reasonKind}`)));

      for (const other of ["identity", "write", "profile", "disconnected"]) {
        if (other !== reasonKind) {
          expect(harness.text()).not.toContain(getTranslation(`unavailable.${other}`));
        }
      }

      expect(harness.calls("users.authConnect.start")).toHaveLength(0);
      expect(harness.calls("users.unlinkAuthProfile")).toHaveLength(0);

      if (reasonKind === "disconnected") {
        expect(harness.button(authSelector("add-account")).disabled).toBe(true);
        expect(harness.current()).toContain(mockPersonalAccount.label);
      } else {
        expect(harness.query(authSelector("add-account"))).toBeNull();
      }
    },
  );

  it("offers personal sign-in with write access, without requiring admin access", async () => {
    const harness = await mountHarness();
    expect(harness.text()).toContain("Saved accounts");
    expect(harness.text()).toContain("New sessions use the shared default account.");
    await harness.openSignIn();
    expect(harness.query(authSelector("link-input"))).toBeNull();
    expect(harness.button(authSelector("provider .picker-select__trigger")).disabled).toBe(false);
  });

  it.each([12, 100])(
    "does not rescan %s unchanged accounts on status publications",
    async (collectionSize) => {
      const generatedAccounts = Array.from({ length: collectionSize }, (_, index) => ({
        ...mockPersonalAccount,
        provider: `provider-${index}`,
        authProfileId: `provider-${index}:personal`,
      }));

      const harness = await mountHarness(undefined, { accounts: generatedAccounts });
      const findSpy = vi.spyOn(Array.prototype, "find");
      const someSpy = vi.spyOn(Array.prototype, "some");

      for (let cycle = 0; cycle < 5; cycle += 1) {
        harness.emit({});
        flush();
      }

      const scannedContexts = [...findSpy.mock.contexts, ...someSpy.mock.contexts].filter(
        (rows) => Array.isArray(rows) && rows.length === collectionSize,
      );
      findSpy.mockRestore();
      someSpy.mockRestore();

      expect(scannedContexts).toHaveLength(0);
      expect(harness.calls("users.listModelAccounts")).toHaveLength(1);

      harness.showAccounts(generatedAccounts.with(0, { ...generatedAccounts[0]!, label: "Renamed" }));
      harness.refresh();
      await waitForSolid(() => expect(harness.current()).toContain("Renamed"));
    },
  );

  it("refreshes account defaults and appends later pages without losing earlier choices", async () => {
    const updatedAccount = { ...mockWorkAccount, selected: true };
    const firstAccount = { ...mockPersonalAccount, selected: false };
    const laterAccount = { ...firstAccount, authProfileId: "openai:later" };

    const harness = await mountHarness(undefined, { accounts: [mockPersonalAccount] });
    const refreshedInventory = createMockInventory([firstAccount, updatedAccount]);
    harness.request.mockResolvedValueOnce({ ...refreshedInventory, nextCursor: "page-2" });

    expect(harness.text()).not.toContain(firstAccount.authProfileId);
    harness.emitEvent({ type: "event", event: "chat.metadata.changed", payload: { authChanged: false } });
    flush();
    harness.emitEvent({ type: "event", event: "chat.metadata.changed", payload: {} });

    await waitForSolid(() => expect(harness.current()).toContain(updatedAccount.label));

    harness.request.mockResolvedValueOnce({ ...createMockInventory([laterAccount]), links: refreshedInventory.links });
    harness.button(authSelector("accounts-more")).click();
    await waitForSolid(() => expect(harness.query(authSelector("accounts-more"))).toBeNull());

    const choiceList = await harness.accountChoices();
    expect(choiceList).toHaveLength(4);
    expect(choiceList[0]).toContain(firstAccount.authProfileId);
    expect(choiceList[2]).toContain(laterAccount.authProfileId);
    expect(choiceList[1]).not.toContain(updatedAccount.authProfileId);

    harness.expectCall("users.listModelAccounts", { cursor: "page-2" });
    harness.showAccounts([firstAccount, { ...laterAccount, label: "Later workspace" }]);
    harness.refresh();

    await waitForSolid(() => expect(harness.current()).toContain(getTranslation("unlinkAction")));
    const relabelledChoices = await harness.accountChoices();
    expect(relabelledChoices.join(" ")).toContain("Later workspace");
    expect(relabelledChoices.join(" ")).not.toContain(firstAccount.authProfileId);
    expect(relabelledChoices.join(" ")).not.toContain(laterAccount.authProfileId);

    harness.unmount();
    harness.emitEvent({ type: "event", event: "chat.metadata.changed", payload: {} });
    expect(harness.request).toHaveBeenCalledTimes(4);
  });

  it.each(["select", "link"] as const)(
    "sets and clears an account default through %s",
    async (mutationAction) => {
      const savedAccounts = mutationAction === "select" ? [mockPersonalAccount, mockWorkAccount] : [mockWorkAccount];
      const deferredUnlink = createDeferred<UsersListAuthLinksResult>();
      const expectedMethod = `users.${mutationAction === "select" ? "selectModelAccount" : "linkAuthProfile"}`;

      const harness = await mountHarness(
        async (calledMethod) => {
          expect([expectedMethod, "users.unlinkAuthProfile"]).toContain(calledMethod);
          const isUnlink = calledMethod === "users.unlinkAuthProfile";
          const accountsToReturn = savedAccounts.map((entry) => ({
            ...entry,
            selected: !isUnlink && entry === mockWorkAccount,
          }));
          harness.showAccounts(accountsToReturn);
          return isUnlink ? deferredUnlink.promise : { links: createMockInventory(accountsToReturn).links };
        },
        {
          accounts: mutationAction === "select" ? savedAccounts : [],
          scopes: mutationAction === "link" ? ["operator.write", "operator.admin"] : ["operator.write"],
        },
      );

      if (mutationAction === "link") {
        expect(harness.text()).toContain(getTranslation("empty"));
        await harness.openSignIn();
        await harness.input(authSelector("link-input"), mockWorkAccount.authProfileId);
        harness.button(authSelector("link-submit")).click();
      } else {
        expect(harness.query(authSelector("link-input"))).toBeNull();
        expect((await harness.accountChoices()).join(" ")).toContain(mockWorkAccount.label);
        expect(harness.text()).not.toContain(mockWorkAccount.authProfileId);
        await harness.chooseAccount(mockWorkAccount.authProfileId);
      }

      await waitForSolid(() => {
        expect(harness.accountTrigger().disabled).toBe(false);
        expect(harness.current()).toContain(mockWorkAccount.label);
      });

      if (mutationAction === "link") {
        expect(harness.query<HTMLInputElement>(authSelector("link-input"))?.value).toBe("");
      } else {
        expect((await harness.accountChoices()).join(" ")).toContain(mockPersonalAccount.label);
      }

      harness.expectCall(expectedMethod, { authProfileId: mockWorkAccount.authProfileId });
      expect(harness.text()).toContain(getTranslation("notices.selected"));

      await harness.chooseAccount("gateway-default");
      await waitForSolid(() => expect(harness.current()).toContain(getTranslation("unlinkAction")));
      expect(harness.query(selectors.host)?.getAttribute("aria-busy")).toBe("true");

      deferredUnlink.resolve({ links: [] });
      await waitForSolid(() => expect(harness.text()).toContain(getTranslation("notices.cleared")));
      expect(harness.text()).toContain(
        "New sessions use the shared default for this provider. Saved accounts and existing sessions are unchanged.",
      );

      const finalChoices = (await harness.accountChoices()).join(" ");
      expect(finalChoices).toContain(mockWorkAccount.label);
      if (mutationAction === "select") {
        expect(finalChoices).toContain(mockPersonalAccount.label);
      }

      harness.expectCall("users.unlinkAuthProfile", { provider: "openai" });
      expect(
        harness.request.mock.calls.some(
          ([called]) =>
            called.startsWith("users.authConnect.") && called !== "users.authConnect.catalog",
        ),
      ).toBe(false);
    },
  );

  it.each(["rejection", "connection replacement"])(
    "restores a pending selection after %s",
    async (terminationMode) => {
      const deferredResult = createDeferred<UsersListAuthLinksResult>();
      const harness = await mountHarness(async () => deferredResult.promise, {
        accounts: [mockPersonalAccount, mockWorkAccount],
      });

      await harness.chooseAccount(mockWorkAccount.authProfileId);
      await waitForSolid(() => {
        expect(harness.query(selectors.host)?.getAttribute("aria-busy")).toBe("true");
        expect(harness.current()).toContain(mockWorkAccount.label);
      });

      if (terminationMode === "rejection") {
        deferredResult.reject(new Error("Default selection rejected"));
      } else {
        harness.emit({ phase: "connected" }, true);
      }

      await waitForSolid(() => {
        expect(harness.query(selectors.host)?.getAttribute("aria-busy")).toBe("false");
        expect(harness.current()).toContain(mockPersonalAccount.label);
        expect(harness.accountTrigger().disabled).toBe(false);
      });

      if (terminationMode === "rejection") {
        expect(harness.error()).toContain("Default selection rejected");
      } else {
        deferredResult.resolve({ links: createMockInventory([{ ...mockWorkAccount, selected: true }]).links });
        await advanceTimer(0);
        expect(harness.current()).toContain(mockPersonalAccount.label);
      }
    },
  );

  it.each(["connection", "profile"] as const)(
    "discards an inventory reply from the previous %s",
    async (invalidationScope) => {
      const harness = await mountHarness();
      const oldDeferred = createDeferred<UsersListModelAccountsResult>();
      harness.request.mockImplementationOnce(async () => oldDeferred.promise);
      harness.refresh();

      if (invalidationScope === "connection") {
        harness.emit({ phase: "reconnecting" });
        harness.emit({ phase: "connected" });
      } else {
        harness.setProfileId("profile-2");
      }

      expect(harness.request).toHaveBeenLastCalledWith("users.listModelAccounts", {
        profileId: invalidationScope === "connection" ? "profile-1" : "profile-2",
      });

      await waitForSolid(() => expect(harness.button(authSelector("add-account")).disabled).toBe(false));
      oldDeferred.resolve(createMockInventory([mockPersonalAccount]));
      await advanceTimer(0);
      expect(harness.text()).not.toContain(mockPersonalAccount.label);
      await waitForSolid(() => expect(harness.button(authSelector("add-account")).disabled).toBe(false));
    },
  );

  it("retains the account draft through a failed inventory refresh and recovers on retry", async () => {
    const harness = await mountHarness(undefined, {
      accounts: [mockPersonalAccount],
      scopes: ["operator.write", "operator.admin"],
    });

    await harness.openSignIn();
    const draftInputElement = await harness.input(authSelector("link-input"), "openai:work");
    const pendingInventory = createDeferred<UsersListModelAccountsResult>();
    harness.request.mockImplementationOnce(async () => pendingInventory.promise);

    harness.refresh();
    await waitForSolid(() => expect(draftInputElement.disabled).toBe(true));
    expect(harness.text()).toContain(mockPersonalAccount.label);

    pendingInventory.reject(new Error("Inventory unavailable"));
    await waitForSolid(() => expect(harness.error()).toContain("Inventory unavailable"));
    expect(harness.query(authSelector("link-input"))).toBe(draftInputElement);
    expect(draftInputElement.value).toBe("openai:work");

    harness.refresh();
    await waitForSolid(() => expect(draftInputElement.disabled).toBe(false));
    expect(harness.query(selectors.alert)).toBeNull();
    expect(draftInputElement.value).toBe("openai:work");
  });

  it.each(["failure", "connection replacement"])(
    "retires a held catalog on %s",
    async (catalogOutcome) => {
      const heldDeferred = createDeferred<UsersAuthConnectCatalogResult>();
      const harness = await mountHarness();
      harness.request.mockImplementationOnce(async () => heldDeferred.promise);
      harness.button(authSelector("add-account")).click();

      await waitForSolid(() =>
        expect(harness.button(authSelector("provider .picker-select__trigger")).disabled).toBe(true),
      );
      expect(harness.text()).not.toContain(getTranslation("noMethods"));

      if (catalogOutcome === "connection replacement") {
        harness.emit({ phase: "connected" }, true);
        await waitForSolid(() => expect(harness.button(authSelector("add-account")).disabled).toBe(false));
        heldDeferred.resolve(mockCatalog);
        await advanceTimer(0);
        expect(harness.query(".model-accounts-choice")).toBeNull();
        return;
      }

      heldDeferred.reject(new Error("Catalog unavailable"));
      await waitForSolid(() => expect(harness.error()).toContain("Catalog unavailable"));
      harness.button(authSelector("connect-cancel")).click();
      flush();
      harness.button(authSelector("add-account")).click();
      await waitForSolid(() =>
        expect(harness.button(authSelector("provider .picker-select__trigger")).disabled).toBe(false),
      );
      expect(harness.query(selectors.alert)).toBeNull();
    },
  );

  it("polls one authorization at a time and uses its recorded outcome", async () => {
    const exchangingDeferred = createDeferred<UsersAuthConnectStatusResult>();
    let pollingCycles = 0;

    const harness = await mountHarness(async (method, params) => {
      expect(method).toBe("users.authConnect.status");
      expect(params).toEqual({ profileId: "profile-1", connectId: "connect-1" });
      pollingCycles += 1;
      if (pollingCycles === 1) {
        return exchangingDeferred.promise;
      }
      return mockConnectedStatus;
    });

    await harness.start();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(pollingCycles).toBe(1);

    exchangingDeferred.resolve({
      status: "pending",
      step: { id: "saving", type: "progress", executor: "gateway", message: "Saving account…" },
    });

    await waitForSolid(() => expect(harness.text()).toContain("Saving account…"));
    expect(harness.button(authSelector("connect-cancel")).disabled).toBe(false);

    await advanceTimer(2_000);
    expect(harness.query(selectors.notice)?.textContent).toContain("Account added.");
    expect(harness.query(selectors.flow)).toBeNull();

    await vi.advanceTimersByTimeAsync(10_000);
    expect(pollingCycles).toBe(2);
  });

  it.each(["failed", "deadline"] as const)(
    "stops polling on %s without inventing expiry",
    async (terminationMode) => {
      const isDeadline = terminationMode === "deadline";
      const harness = await mountHarness(
        async () => (isDeadline ? { status: "pending" } : { status: "failed", reason: "identity" }),
        { expiresInMs: isDeadline ? 2_500 : 60_000 },
      );

      await harness.start();
      await advanceTimer(isDeadline ? 5_000 : 2_000);
      expect(harness.text()).toContain(getTranslation(isDeadline ? "statusTimedOut" : "connectErrors.identity"));
      expect(harness.query(selectors.flow) === null).toBe(!isDeadline);
      expect(harness.button(isDeadline ? authSelector("connect-cancel") : authSelector("add-account")).disabled).toBe(false);

      await vi.advanceTimersByTimeAsync(10_000);
      expect(harness.calls("users.authConnect.status")).toHaveLength(isDeadline ? 3 : 2);
    },
  );

  it("waits for cancellation and ignores a late completion from the cancelled attempt", async () => {
    const completionDeferred = createDeferred<UsersAuthConnectStatusResult>();
    const cancellationDeferred = createDeferred<UsersAuthConnectStatusResult>();

    const harness = await mountHarness(async (method) => {
      expect(["users.authConnect.answer", "users.authConnect.cancel"]).toContain(method);
      return method === "users.authConnect.answer" ? completionDeferred.promise : cancellationDeferred.promise;
    });

    await harness.start();
    await harness.input(selectors.answer, "http://localhost:1455/auth/callback?code=code&state=1");
    harness.button(selectors.submit).click();

    await waitForSolid(() =>
      expect(harness.request).toHaveBeenCalledWith("users.authConnect.answer", expect.anything()),
    );

    harness.button(authSelector("connect-cancel")).click();
    flush();
    harness.expectCall("users.authConnect.cancel", { connectId: "connect-1" });
    expect(harness.query(selectors.flow)).not.toBeNull();

    cancellationDeferred.resolve({ status: "cancelled" });
    await waitForSolid(() => expect(harness.query(selectors.flow)).toBeNull());

    completionDeferred.resolve(mockConnectedStatus);
    await advanceTimer(0);
    expect(harness.text()).toContain(getTranslation("notices.cancelled"));
    expect(harness.button(authSelector("add-account")).disabled).toBe(false);
  });

  it("retains drafts through a blip, then retires the old client and its held poll", async () => {
    const oldPollDeferred = createDeferred<UsersAuthConnectStatusResult>();
    const harness = await mountHarness(async () => oldPollDeferred.promise, {
      accounts: [mockPersonalAccount],
      scopes: ["operator.write", "operator.admin"],
    });

    await harness.openSignIn();
    await harness.input(authSelector("link-input"), "openai:draft");
    await harness.start();
    await harness.input(selectors.answer, "https://example.test/callback");
    await vi.advanceTimersByTimeAsync(2_000);

    harness.emit({ phase: "reconnecting" });
    flush();
    expect(harness.text()).toContain(mockPersonalAccount.label);
    expect(harness.query<HTMLInputElement>(authSelector("link-input"))?.value).toBe("openai:draft");
    expect(harness.query<HTMLInputElement>(selectors.answer)?.value).toBe("https://example.test/callback");
    expect(harness.button(selectors.submit).disabled).toBe(true);

    const callsCountBeforeHello = harness.request.mock.calls.length;
    harness.emit({ phase: "connected", selfUser: undefined });
    await advanceTimer(2_000);
    expect(harness.query<HTMLInputElement>(selectors.answer)?.value).toBe("https://example.test/callback");
    expect(harness.button(selectors.submit).disabled).toBe(true);
    expect(harness.request).toHaveBeenCalledTimes(callsCountBeforeHello);

    harness.emit({ selfUser: { id: "profile-1", name: "Ada" } });
    await waitForSolid(() => expect(harness.button(selectors.submit).disabled).toBe(false));
    expect(harness.query<HTMLInputElement>(selectors.answer)?.value).toBe("https://example.test/callback");

    harness.emit({ phase: "connected" }, true);
    flush();
    expect(harness.query(selectors.flow)).toBeNull();
    expect(harness.query(authSelector("link-input"))).toBeNull();
    await waitForSolid(() => expect(harness.button(authSelector("add-account")).disabled).toBe(false));

    await harness.start();
    expect(harness.query<HTMLInputElement>(authSelector("link-input"))?.value).toBe("");

    oldPollDeferred.resolve(mockConnectedStatus);
    await advanceTimer(0);
    expect(harness.query<HTMLAnchorElement>(".wizard-step__external-link")?.href).toContain("state=2");
    expect(harness.query(selectors.flow)).not.toBeNull();
  });

  it("keeps repeated failed status checks retryable and retains the answer while checking", async () => {
    let pollingTries = 0;
    const finalCompletionDeferred = createDeferred<UsersAuthConnectStatusResult>();

    const harness = await mountHarness(async () => {
      if (++pollingTries < 3) {
        throw new Error("Gateway disconnected");
      }
      return finalCompletionDeferred.promise.then((result) => {
        harness.showAccounts([mockPersonalAccount]);
        return result;
      });
    });

    await harness.start();
    await advanceTimer(2_000);
    expect(harness.error()).toContain(getTranslation("statusFailed"));
    expect(harness.error()).toContain("Gateway disconnected");

    await vi.advanceTimersByTimeAsync(10_000);
    expect(pollingTries).toBe(1);

    const answerInput = await harness.input(selectors.answer, "https://example.test/callback");
    harness.button(authSelector("connect-check")).click();

    await waitForSolid(() => {
      expect(harness.error()).toContain(getTranslation("actionFailed"));
      expect(harness.error()).toContain("Gateway disconnected");
      expect(harness.button(authSelector("connect-check")).disabled).toBe(false);
    });

    expect(answerInput.value).toBe("https://example.test/callback");
    harness.button(authSelector("connect-check")).click();
    await waitForSolid(() => expect(harness.button(authSelector("connect-check")).disabled).toBe(true));

    expect(harness.query(selectors.answer)).toBe(answerInput);
    expect(answerInput.value).toBe("https://example.test/callback");

    finalCompletionDeferred.resolve(mockConnectedStatus);
    await waitForSolid(() => expect(harness.text()).toContain(mockPersonalAccount.label));
    expect(harness.query(selectors.alert)).toBeNull();
  });

  it("adds a catalog-provided account through its masked auth step without provider-specific controls", async () => {
    const authStep = {
      id: "grok-key",
      type: "text" as const,
      title: "Grok API key",
      sensitive: true,
    };
    const createdAccount: UserModelAccount = {
      ...mockPersonalAccount,
      authProfileId: "xai:personal",
      provider: "xai",
      label: "Ada · Grok",
      authType: "api_key",
    };

    const savingDeferred = createDeferred();
    const validationMessage = "That answer is not valid. Check the sign-in instructions and try again.";
    const capturedAnswers: unknown[] = [];
    const pendingStatus = { status: "pending", step: authStep } as const;
    const queuedReplies: UsersAuthConnectStatusResult[] = [pendingStatus, { ...pendingStatus, error: validationMessage }];

    const harness = await mountHarness(
      async (method, params) => {
        if (method === "users.authConnect.status") {
          return pendingStatus;
        }
        expect(method).toBe("users.authConnect.answer");
        capturedAnswers.push(params);
        const nextReply = queuedReplies.shift();
        if (nextReply) {
          return nextReply;
        }
        await savingDeferred.promise;
        harness.showAccounts([createdAccount]);
        return {
          status: "connected",
          authProfileId: createdAccount.authProfileId,
          links: [{ provider: createdAccount.provider, authProfileId: createdAccount.authProfileId, updatedAt: 1 }],
        };
      },
      {
        step: { id: "notice", type: "note", message: "Use your own API key." },
        gatewayUrl:
          "wss://synthetic-user:synthetic-password@test.invalid/control?token=synthetic-query#synthetic-fragment",
      },
    );

    await harness.openSignIn();
    expect(harness.text()).toContain("wss://test.invalid/control");
    expect(harness.accounts.innerHTML).not.toContain("synthetic-");

    await harness.start("xai");
    const noteButton = harness.button(".wizard-step__actions button.primary");
    noteButton.click();
    await waitForSolid(() => expect(harness.query(selectors.password)).not.toBeNull());

    noteButton.click();
    expect(harness.calls("users.authConnect.answer")).toHaveLength(1);
    harness.expectCall("users.authConnect.start", { provider: "xai", method: "api-key" });

    const credentialInput = await harness.input(selectors.password, "invalid");
    harness.button(selectors.submit).click();
    await waitForSolid(() => expect(harness.error()).toContain(validationMessage));
    await waitForSolid(() => expect(credentialInput.disabled).toBe(false));

    await harness.input(selectors.password, "synthetic-grok-key");
    await advanceTimer(2_000);
    expect(credentialInput.value).toBe("synthetic-grok-key");
    expect(harness.error()).toContain(validationMessage);

    harness.button(selectors.submit).click();
    await waitForSolid(() => expect(credentialInput).toMatchObject({ disabled: true, value: "" }));

    savingDeferred.resolve();
    await waitForSolid(() => expect(harness.query(selectors.flow)).toBeNull());
    expect(harness.query(selectors.alert)).toBeNull();
    expect(harness.text()).toContain(createdAccount.label);

    const callTarget = { profileId: "profile-1", connectId: "connect-1" };
    expect(capturedAnswers).toEqual([
      { ...callTarget, stepId: "notice" },
      { ...callTarget, stepId: authStep.id, value: "invalid" },
      { ...callTarget, stepId: authStep.id, value: "synthetic-grok-key" },
    ]);
  });
});
