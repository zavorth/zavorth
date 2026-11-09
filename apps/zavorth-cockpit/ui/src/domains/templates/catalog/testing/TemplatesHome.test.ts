/* @vitest-environment jsdom */

import { setImmediate as nextTurn } from "node:timers/promises";
import { createComponent, createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { GatewayRequestError } from "../../../../api/gateway-connect-errors.ts";
import { pathForTemplateCatalogEntry } from "../../../../app-route-paths.ts";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { createDeferred } from "../../../../test-helpers/promise.ts";
import { createRouteLoaderOptions } from "../../../../test-helpers/route-loader-options.ts";
import { flush, waitForSolid } from "../../../../test-helpers/solid-settle.ts";
import { TemplatesPage } from "../../../../pages/templates/page.tsx";
import { page as templatesRoute } from "../../../../pages/templates/route.ts";
import {
  cleanupAgentsHomePageTest,
  createPage,
  sampleWorkflowOperatorTemplate,
  setupAgentsHomePageTest,
} from "./TemplatesCatalogTestHelpers.ts";
import type { TemplateCatalogEntry } from "../TemplatesCatalogClient.ts";

beforeEach(setupAgentsHomePageTest);
afterEach(cleanupAgentsHomePageTest);

function createDetail(options: Parameters<typeof createPage>[0]) {
  const harness = createPage(options);
  const [activeLocation, setActiveLocation] = createSignal({
    pathname: pathForTemplateCatalogEntry(sampleWorkflowOperatorTemplate.packageName, ""),
    search: "",
    hash: "",
  });

  const mountedView = mountSolid(
    () =>
      createComponent(TemplatesPage, {
        get routeData() {
          return { location: activeLocation(), basePath: "" };
        },
      }),
    { wrapper: harness.wrapper },
  );

  onTestFinished(mountedView.unmount);

  return {
    ...harness,
    detail: mountedView.container,
    find: (sel: string) => mountedView.container.querySelector<HTMLElement>(sel),
    setPackageName: (pkgName: string) =>
      setActiveLocation({
        pathname: pathForTemplateCatalogEntry(pkgName, ""),
        search: "",
        hash: "",
      }),
  };
}

describe("Sovereign Templates Discovery & Catalog Suite", () => {
  it.each([
    {
      names: ["AGENTS.md", "SOUL.md", "USER.md", "notes/context.md"],
      ordered: ["SOUL.md", "AGENTS.md", "USER.md", "View all"],
    },
    { names: ["USER.md", "notes/context.md"], ordered: ["USER.md", "View all"] },
    { names: ["templates/AGENTS.md", "fixtures/request.json"], ordered: ["View all"] },
    { names: ["IDENTITY.md"], ordered: ["IDENTITY.md"] },
  ])(
    "lists only root agent documents and a View all row for $names",
    async ({ names, ordered }) => {
      const { detail } = createDetail({ templatesEnabled: true, workspaceFileNames: names });
      await vi.waitFor(() => expect(detail.querySelector(".plugin-capabilities")).not.toBeNull());
      const sectionEl = detail.querySelector(".plugin-capabilities")!;
      const titleItems = [...sectionEl.querySelectorAll(".settings-row__title")].map(
        (node) => node.textContent,
      );
      expect(titleItems).toEqual(ordered);
      expect(sectionEl.querySelectorAll(".templates-workspace-file__info")).toHaveLength(
        ordered.filter((t) => t !== "View all").length,
      );
    },
  );

  it("opens named files and View all in the shared complete-file preview without navigating from help", async () => {
    const candidateFiles = [
      "AGENTS.md",
      "SOUL.md",
      "USER.md",
      "BOOTSTRAP.md",
      "templates/AGENTS.md",
      "fixtures/request.json",
      "schemas/report.json",
      "avatars/agent.svg",
    ];
    const { detail, request } = createDetail({
      templatesEnabled: true,
      workspaceFileNames: candidateFiles,
    });
    await vi.waitFor(() =>
      expect(detail.querySelector(".templates-workspace-file__info")).not.toBeNull(),
    );
    const sectionEl = detail.querySelector(".plugin-capabilities")!;
    sectionEl.querySelector<HTMLButtonElement>(".templates-workspace-file__info")!.click();
    expect(
      request.mock.calls.filter(([rpc]) => rpc === "templates.catalog.preview"),
    ).toHaveLength(0);

    sectionEl.querySelector<HTMLButtonElement>(".templates-workspace-file__open")!.click();
    await vi.waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        "templates.catalog.preview",
        expect.objectContaining({ name: "SOUL.md" }),
      ),
    );

    const previewDialog = detail.querySelector("zavorth-file-preview-modal")!;
    expect(previewDialog.files.map((f) => f.path)).toEqual(candidateFiles);
    expect(sectionEl.querySelectorAll(".templates-workspace-file__open")).toHaveLength(5);
    previewDialog.dispatchEvent(new CustomEvent("file-preview-close", { bubbles: true }));
    await waitForSolid(() =>
      expect(detail.querySelector("zavorth-file-preview-modal")).toBeNull(),
    );

    [...sectionEl.querySelectorAll<HTMLButtonElement>("button")]
      .find((b) => b.textContent === "View all")!
      .click();
    await waitForSolid(() =>
      expect(detail.querySelector("zavorth-file-preview-modal")).not.toBeNull(),
    );
    const allFilesDialog = detail.querySelector("zavorth-file-preview-modal")!;
    expect(allFilesDialog.files.map((f) => f.path)).toEqual(candidateFiles);

    for (const fileName of candidateFiles) {
      allFilesDialog.dispatchEvent(
        new CustomEvent("file-preview-select", { detail: fileName, bubbles: true }),
      );
      await vi.waitFor(() =>
        expect(request).toHaveBeenCalledWith(
          "templates.catalog.preview",
          expect.objectContaining({ name: fileName }),
        ),
      );
    }
  });

  it("releases a closed preview before transport settles and isolates its replacement", async () => {
    const { detail, request } = createDetail({ templatesEnabled: true });
    await waitForSolid(() =>
      expect(detail.querySelector(".templates-workspace-file__open")).not.toBeNull(),
    );
    const retiredDeferred = createDeferred<unknown>();
    request.mockReturnValueOnce(retiredDeferred.promise);
    detail.querySelector<HTMLButtonElement>(".templates-workspace-file__open")!.click();
    await waitForSolid(() =>
      expect(detail.querySelector("zavorth-file-preview-modal")).not.toBeNull(),
    );
    const modalEl = detail.querySelector("zavorth-file-preview-modal")!;
    const fileReadiness = modalEl.fileRequest();
    expect(fileReadiness).toBeDefined();
    modalEl.dispatchEvent(new CustomEvent("file-preview-close", { bubbles: true }));
    await fileReadiness;
    await waitForSolid(() =>
      expect(detail.querySelector("zavorth-file-preview-modal")).toBeNull(),
    );

    const replacementDeferred = createDeferred<unknown>();
    request.mockReturnValueOnce(replacementDeferred.promise);
    detail.querySelector<HTMLButtonElement>(".templates-workspace-file__open")!.click();
    await waitForSolid(() =>
      expect(
        detail.querySelector("zavorth-file-preview-modal .body")?.getAttribute("aria-busy"),
      ).toBe("true"),
    );
    retiredDeferred.resolve({
      preview: { kind: "instruction", name: "SOUL.md", content: "Retired" },
    });
    await nextTurn();
    expect(detail.textContent).not.toContain("Retired");
    replacementDeferred.resolve({
      preview: { kind: "instruction", name: "SOUL.md", content: "Current preview" },
    });
    await waitForSolid(() =>
      expect(detail.querySelector(".detail-body")?.textContent).toContain("Current preview"),
    );
  });

  it.each([
    "/templates",
    "/templates/workflow-operator",
    "/templates/packages/%40zavorth%2Fworkflow-operator",
  ])("rejects direct visits to %s while Labs is disabled", async (routePathname) => {
    const { context, page, request, ensureConfigLoaded } = createPage({ pathname: routePathname });
    const locationObj = { pathname: routePathname, search: "", hash: "" };
    const loaderResult = await templatesRoute.loader!(
      context,
      createRouteLoaderOptions(locationObj, templatesRoute.loaderDeps!(context, locationObj)),
    );
    expect(loaderResult).toEqual({ type: "notFound", data: undefined });
    expect(ensureConfigLoaded).toHaveBeenCalledOnce();
    expect(page.textContent).toContain("Templates is turned off");
    expect(page.querySelector("[data-templates-explore]")).toBeNull();
    expect(page.querySelector("[data-templates-confirm]")).toBeNull();
    expect(request.mock.calls.some(([m]) => m.startsWith("templates."))).toBe(false);
  });

  it("removes discovery when the Labs toggle is disabled during a visit", async () => {
    const { page, setTemplatesEnabled } = createPage({ templatesEnabled: true });
    await vi.waitFor(() => expect(page.querySelectorAll("[data-templates-entry]")).toHaveLength(1));
    setTemplatesEnabled(false);
    await vi.waitFor(() => expect(page.querySelector("[data-templates-explore]")).toBeNull());
    expect(page.textContent).toContain("Templates is turned off");
  });

  it("shows official Templates and opens their dedicated route", async () => {
    const { page, navigate, request } = createPage({ templatesEnabled: true });
    await vi.waitFor(() => expect(page.querySelectorAll("[data-templates-entry]")).toHaveLength(1));
    expect(page.querySelector(".hub-page-header h1.page-title")?.textContent).toBe("Templates");
    expect(page.querySelector(".settings-page [data-templates-search]")).not.toBeNull();
    expect(page.querySelector(".settings-page .hub-page-header")).toBeNull();
    expect(page.querySelector(".agents-home__card")).toBeNull();
    expect(page.textContent).not.toContain("Manage agents");
    expect(request.mock.calls.some(([m]) => m === "sessions.list")).toBe(false);

    page.querySelector<HTMLButtonElement>(".agents-home__template-card-link")?.click();
    expect(navigate).toHaveBeenCalledWith("templates", {
      pathname: "/templates/packages/%40zavorth%2Fworkflow-operator",
    });
    expect(request).toHaveBeenCalledWith("templates.catalog.search", {
      overview: true,
      limit: 8,
    });
  });

  it("updates Explore results when the search changes", async () => {
    const { page, request } = createPage({ templatesEnabled: true });
    await vi.waitFor(() => expect(page.querySelectorAll("[data-templates-entry]")).toHaveLength(1));

    const searchInput = page.querySelector<HTMLInputElement>("[data-templates-search]");
    expect(searchInput).not.toBeNull();
    searchInput!.value = "missing";
    searchInput!.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(page.querySelectorAll("[data-templates-entry]")).toHaveLength(0));
    await vi.waitFor(() =>
      expect(request).toHaveBeenCalledWith("templates.catalog.search", { query: "missing" }),
    );

    searchInput!.value = "workflow";
    searchInput!.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(page.querySelectorAll("[data-templates-entry]")).toHaveLength(1));
  });

  it("retries the selected package's catalog read while retaining its route", async () => {
    const { request, setTemplatesEnabled, find } = createDetail({ templatesEnabled: false });
    const originalImpl = request.getMockImplementation()!;
    const firstDeferred = createDeferred<{ entries: TemplateCatalogEntry[] }>();
    const recoveredDeferred = createDeferred<{ entries: TemplateCatalogEntry[] }>();
    let searchAttempts = 0;

    request.mockImplementation((rpc, args, opts) => {
      if (
        rpc === "templates.catalog.search" &&
        args &&
        typeof args === "object" &&
        Reflect.get(args, "limit") === 100
      ) {
        return ++searchAttempts === 1 ? firstDeferred.promise : recoveredDeferred.promise;
      }
      return originalImpl(rpc, args, opts);
    });

    setTemplatesEnabled(true);
    await waitForSolid(() => expect(searchAttempts).toBe(1));
    const backBtn = find(".plugin-catalog-detail__back");
    expect(backBtn?.getAttribute("href")).toBe("/templates");
    expect(find(".plugin-catalog-detail--loading")).not.toBeNull();
    expect(find("[data-templates-confirm]")).toBeNull();

    firstDeferred.reject(new Error("Catalog temporarily unavailable"));
    await waitForSolid(() =>
      expect(find("[role=alert]")?.textContent).toContain("Catalog temporarily unavailable"),
    );

    find("[role=alert] button")!.click();
    await waitForSolid(() => expect(searchAttempts).toBe(2));
    expect(find("[role=alert]")).toBeNull();
    expect(find(".plugin-catalog-detail__back")).toBe(backBtn);
    expect(find("[data-templates-confirm]")).toBeNull();

    recoveredDeferred.resolve({ entries: [sampleWorkflowOperatorTemplate] });
    await waitForSolid(() => expect(find(".plugin-capabilities")).not.toBeNull());
    expect(request).toHaveBeenCalledWith("templates.catalog.search", {
      query: sampleWorkflowOperatorTemplate.packageName,
      limit: 100,
    });
  });

  it("retires a pending catalog reply when the package route changes", async () => {
    const { request, setTemplatesEnabled, setPackageName, find } = createDetail({
      templatesEnabled: false,
    });
    const originalImpl = request.getMockImplementation()!;
    const retiredDeferred = createDeferred<{ entries: TemplateCatalogEntry[] }>();

    request.mockImplementation((rpc, args, opts) => {
      if (
        rpc === "templates.catalog.search" &&
        args &&
        typeof args === "object" &&
        Reflect.get(args, "query") === sampleWorkflowOperatorTemplate.packageName
      ) {
        return retiredDeferred.promise;
      }
      return originalImpl(rpc, args, opts);
    });

    setTemplatesEnabled(true);
    await waitForSolid(() =>
      expect(request).toHaveBeenCalledWith("templates.catalog.search", {
        query: sampleWorkflowOperatorTemplate.packageName,
        limit: 100,
      }),
    );

    setPackageName("@zavorth/missing");
    await waitForSolid(() => expect(find("[role=alert]")).not.toBeNull());
  });
});
