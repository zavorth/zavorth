import { flush } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setAvatarGatewayOrigin } from "../../../../lib/identity-avatar-context.ts";
import { cleanupSolid } from "../../../../test-helpers/solid-cleanup.ts";
import { mountSolid } from "../../../../test-helpers/solid-render.tsx";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { waitForFast } from "../../../../test-helpers/wait-for.ts";
import {
  AgentsViewComponent as Agents,
  type SovereignAgentsProps as AgentsProps,
} from "../AgentsViewComponent.tsx";
import { createAgentViewTestProps as createProps } from "./AgentViewTestHelpers.ts";

const sampleAvatarPngBase64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDOsAAAAASUVORK5CYII=";
const samplePngBytes = Uint8Array.from(atob(sampleAvatarPngBase64), (char) => char.charCodeAt(0));
const generateAvatarResponse = () => new Response(samplePngBytes, { headers: { "content-type": "image/png" } });
const buildAvatarUrl = (versionNumber: number) => `${globalThis.location.origin}/avatar/beta?v=${versionNumber}`;

const buildIdentityRecord = (versionNumber: number) => ({
  beta: { agentId: "beta", name: "Fetched Beta", avatar: `/avatar/beta?v=${versionNumber}`, emoji: "" },
});

const avatarFetchSpy = vi.fn<typeof fetch>();
const objectUrlCreationSpy = vi.fn<typeof URL.createObjectURL>();
const collectRequestedUrls = () =>
  avatarFetchSpy.mock.calls.map(([input]) => (input instanceof Request ? input.url : String(input)));

beforeEach(() => {
  const originalFetchFunction = globalThis.fetch;
  avatarFetchSpy.mockReset();

  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const targetUrl = new URL(
      input instanceof Request ? input.url : String(input),
      globalThis.location.href,
    );
    return targetUrl.origin === globalThis.location.origin && targetUrl.pathname === "/avatar/beta"
      ? avatarFetchSpy(input, init)
      : originalFetchFunction(input, init);
  });

  let objectUrlCounter = 0;
  objectUrlCreationSpy.mockReset().mockImplementation(() => `blob:settings-avatar-${++objectUrlCounter}`);

  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = objectUrlCreationSpy;
      static override revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
    },
  );

  setAvatarGatewayOrigin(globalThis.location.origin, ["avatar-token"]);
});

afterEach(() => {
  cleanupSolid();
  document.body.replaceChildren();
  setAvatarGatewayOrigin(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setupViewHarness(avatarOverride: string | null = null) {
  const mountContainer = document.body.appendChild(document.createElement("div"));
  let activeProps = createProps({
    agentIdentityById: buildIdentityRecord(1),
    readData: () => ({
      ...createProps().readData(),
      identityDraft: { name: null, emoji: null, avatar: avatarOverride },
    }),
  });

  const mountedViewInstance = mountSolid(Agents, activeProps, mountContainer);
  const findElement = (cssSelector: string) => mountContainer.querySelector<HTMLElement>(cssSelector);
  const retrieveImage = () => findElement(".agent-identity-editor__avatar img");
  const retrieveClassList = () => findElement(".agent-identity-editor__avatar .identity-avatar--agent")?.classList;
  const updateProps = (nextDelta: Partial<AgentsProps>) =>
    mountedViewInstance.update((activeProps = { ...activeProps, ...nextDelta }));

  const waitForLoadedBlob = (expectedSequenceNumber: number) =>
    waitForFast(() => {
      expect(retrieveImage()?.getAttribute("src")).toBe(`blob:settings-avatar-${expectedSequenceNumber}`);
      return retrieveImage();
    });

  const verifyFallbackDisplay = async () => {
    await waitForFast(() =>
      expect(findElement(".agent-identity-editor__avatar .identity-avatar__agent-face")).not.toBeNull(),
    );
    expect(retrieveClassList()).toContain("is-fallback");
  };

  return {
    query: findElement,
    image: retrieveImage,
    classes: retrieveClassList,
    loaded: waitForLoadedBlob,
    fallback: verifyFallbackDisplay,
    revision: (rev: number) => updateProps({ agentIdentityById: buildIdentityRecord(rev) }),
    rename: () =>
      updateProps({
        readData: () => ({
          ...createProps().readData(),
          identityDraft: { name: "Renamed Beta", emoji: null, avatar: null },
        }),
      }),
  };
}

it("shares one authenticated avatar between editor and picker", async () => {
  const avatarResponseDeferred = createDeferred<Response>();
  avatarFetchSpy.mockReturnValue(avatarResponseDeferred.promise);
  const viewHarness = setupViewHarness();

  try {
    const avatarClasses = viewHarness.classes();
    expect(avatarClasses).toContain("is-pending");
    expect(avatarClasses).not.toContain("is-fallback");

    const chooseAvatarTrigger = viewHarness.query('button[aria-label="Edit avatar"]');
    chooseAvatarTrigger?.click();
    flush();

    viewHarness.query(".avatar-picker__tab:nth-child(2)")?.click();
    flush();

    const avatarPreviewElement = viewHarness.query(".avatar-picker__preview .identity-avatar--agent");
    const previewImageElement = avatarPreviewElement?.querySelector("img");
    expect(Array.from(avatarPreviewElement?.classList ?? [])).toContain("is-pending");
    expect(previewImageElement?.getAttribute("src")).toBeNull();

    await waitForFast(() => expect(collectRequestedUrls()).toEqual([buildAvatarUrl(1)]));
    avatarResponseDeferred.resolve(generateAvatarResponse());

    await viewHarness.loaded(1);
    await waitForFast(() => expect(previewImageElement?.getAttribute("src")).toBe("blob:settings-avatar-1"));

    previewImageElement?.dispatchEvent(new Event("load"));
    flush();

    expect(avatarPreviewElement?.classList).not.toContain("is-pending");
    expect(avatarClasses).not.toContain("is-pending");

    viewHarness.image()?.dispatchEvent(new Event("load"));
    flush();

    expect(avatarClasses).not.toContain("is-pending");
    expect(collectRequestedUrls()).toEqual([buildAvatarUrl(1)]);
  } finally {
    avatarResponseDeferred.resolve(generateAvatarResponse());
  }
});

it("renders the upload preview without fetching the persisted settings avatar", () => {
  const rawPreviewDataUrl = `data:image/png;base64,${sampleAvatarPngBase64}`;
  expect(setupViewHarness(rawPreviewDataUrl).image()?.getAttribute("src")).toBe(rawPreviewDataUrl);
  expect(avatarFetchSpy).not.toHaveBeenCalled();
});

it.each(["missing", "decode"] as const)(
  "keeps a %s failure on fallback until a new revision",
  async (failureType) => {
    avatarFetchSpy.mockImplementation(async () => generateAvatarResponse());
    const viewHarness = setupViewHarness();
    const renderedImageElement = await viewHarness.loaded(1);

    const problematicRevision = failureType === "missing" ? 2 : 1;
    const anticipatedUrlSequence = Array.from({ length: problematicRevision }, (_, idx) => buildAvatarUrl(idx + 1));

    if (failureType === "missing") {
      avatarFetchSpy.mockResolvedValueOnce(new Response(null, { status: 404 }));
      viewHarness.revision(2);
      await waitForFast(() => expect(collectRequestedUrls()).toEqual(anticipatedUrlSequence));
    } else {
      renderedImageElement?.dispatchEvent(new Event("error"));
    }

    await waitForFast(() => expect(viewHarness.image()).toBeNull());
    await viewHarness.fallback();

    viewHarness.rename();
    expect(viewHarness.image()).toBeNull();
    await viewHarness.fallback();
    expect(collectRequestedUrls()).toEqual(anticipatedUrlSequence);

    viewHarness.revision(problematicRevision + 1);
    await viewHarness.loaded(2);
    expect(collectRequestedUrls()).toEqual([...anticipatedUrlSequence, buildAvatarUrl(problematicRevision + 1)]);

    if (failureType === "decode") {
      renderedImageElement?.dispatchEvent(new Event("error"));
      await Promise.resolve();
      expect(viewHarness.image()?.getAttribute("src")).toBe("blob:settings-avatar-2");
      expect(avatarFetchSpy).toHaveBeenCalledTimes(2);
    }
  },
);

it("keeps a reopened picker preview pending until the authenticated avatar resolves", async () => {
  const avatarResponseDeferred = createDeferred<Response>();
  avatarFetchSpy.mockReturnValue(avatarResponseDeferred.promise);

  const viewHarness = setupViewHarness();
  const chooseAvatarTrigger = viewHarness.query('button[aria-label="Edit avatar"]');
  expect(chooseAvatarTrigger).not.toBeNull();
  chooseAvatarTrigger?.click();
  flush();

  viewHarness.query(".avatar-picker__tab:nth-child(2)")?.click();
  flush();

  const avatarPreviewElement = viewHarness.query(".avatar-picker__preview .identity-avatar--agent");
  const previewImageElement = avatarPreviewElement?.querySelector("img");
  await waitForFast(() => expect(avatarFetchSpy).toHaveBeenCalledOnce());

  expect(Array.from(avatarPreviewElement?.classList ?? [])).toContain("is-pending");
  expect(previewImageElement?.getAttribute("src")).toBeNull();

  avatarResponseDeferred.resolve(generateAvatarResponse());
  await waitForFast(() => expect(previewImageElement?.getAttribute("src")).toBe("blob:settings-avatar-1"));

  previewImageElement?.dispatchEvent(new Event("load"));
  flush();

  expect(avatarPreviewElement?.classList).not.toContain("is-pending");
  expect(avatarFetchSpy).toHaveBeenCalledOnce();
});
