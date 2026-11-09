/* @vitest-environment jsdom */

import { expectDefined } from "@zavorth/normalization-core";
import { createDeferred as createDeferredRead, createSignal } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "../../../test-helpers/promise.ts";
import type { SkillStatusReport } from "../../../api/types.ts";
import type { ZavorthHubSearchResult } from "../../../lib/skills/hub-search.ts";
import {
  zavorthhubVerdictKey,
  type ZavorthHubSkillDetail,
  type ZavorthHubSkillSecurityVerdict,
} from "../../../lib/skills/index.ts";
import { getRenderedModalDialog } from "../../../test-helpers/modal-dialog.ts";
import { mountSolid } from "../../../test-helpers/mount-solid.ts";
import { waitForFast } from "../../../test-helpers/wait-for.ts";
import { cleanupSkillsViews, renderSkills } from "./view.solid.test-support.tsx";
import {
  createDialogMethodInstaller,
  createProps,
  createReport as skillReport,
  createSkill,
  normalizeText,
} from "./view.test-support.ts";
import { Skills } from "../views/SkillsViewComponent.tsx";
afterEach(cleanupSkillsViews);

const dialogRestores: Array<() => void> = [];
const installDialogMethod = createDialogMethodInstaller(dialogRestores);

function createView(dialog = false) {
  if (dialog) {
    installDialogMethod("showModal", function () {
      this.setAttribute("open", "");
    });
  }
  const container = document.createElement("div");
  document.body.append(container);
  dialogRestores.push(() => container.remove());
  return {
    container,
    query: (selector: string) => container.querySelector<HTMLElement>(selector),
    text: () => normalizeText(container),
    render: (overrides: Parameters<typeof createProps>[0] = {}) => renderView(container, overrides),
  };
}

function buttons(root: ParentNode) {
  return [...root.querySelectorAll<HTMLButtonElement>("button")];
}

function findButton(root: ParentNode, label: string) {
  return buttons(root).find(
    (node) => normalizeText(node) === label || node.getAttribute("aria-label") === label,
  );
}

function githubDetail(skill: Partial<ZavorthHubSkillDetail["skill"]> = {}): ZavorthHubSkillDetail {
  return {
    skill: {
      slug: "github",
      displayName: "GitHub",
      createdAt: 1_700_000_000,
      updatedAt: 1_700_000_100,
      ...skill,
    },
  };
}

function searchResult(overrides: Partial<ZavorthHubSearchResult> = {}): ZavorthHubSearchResult {
  return {
    score: 1,
    slug: "pdf",
    installRef: "@fixture/pdf",
    registry: "https://zavorthhub.ai",
    displayName: "Pdf",
    ...overrides,
  };
}

function verdict(overrides: Partial<ZavorthHubSkillSecurityVerdict> = {}) {
  return {
    registry: "https://zavorthhub.ai",
    ok: true,
    decision: "pass",
    reasons: [],
    requestedSlug: "agentreceipt",
    requestedVersion: "1.2.3",
    slug: "agentreceipt",
    version: "1.2.3",
    securityStatus: "clean",
    securityPassed: true,
    ...overrides,
  } satisfies ZavorthHubSkillSecurityVerdict;
}

function verdicts(value = verdict(), ownerHandle?: string) {
  return {
    [zavorthhubVerdictKey({
      registry: "https://zavorthhub.ai",
      slug: "agentreceipt",
      version: "1.2.3",
      ownerHandle,
    })]: value,
  };
}

function renderView(container: HTMLElement, overrides: Parameters<typeof createProps>[0] = {}) {
  renderSkills(createProps(overrides), container);
}

type Verdicts = Record<string, ZavorthHubSkillSecurityVerdict>;

function mountVerdictView(container: HTMLElement, initial: Promise<Verdicts>) {
  let changeRead: ((next: Promise<Verdicts>) => void) | undefined;
  const owner = mountSolid(
    () => {
      const [receipt, setReceipt] = createSignal(initial);
      changeRead = (next) => {
        void setReceipt(next);
      };
      const read = createDeferredRead(() => receipt());
      const props = createProps({
        report: skillReport([createLinkedSkill()]),
        readZavorthHubVerdicts: read,
        detailKey: "agentreceipt",
      });
      return <Skills {...props} />;
    },
    { container },
  );
  dialogRestores.push(owner.unmount);
  return (next: Promise<Verdicts>) => expectDefined(changeRead, "verdict receipt callback")(next);
}

function createLinkedSkill(ownerHandle?: string) {
  return createSkill({
    skillKey: "agentreceipt",
    name: "AgentReceipt",
    zavorthhub: {
      status: "linked",
      valid: true,
      registry: "https://zavorthhub.ai",
      slug: "agentreceipt",
      ownerHandle,
      installedVersion: "1.2.3",
      installedAt: 123,
      originPath: "/tmp/.zavorthhub/origin.json",
      lockPath: "/tmp/workspace/.zavorthhub/lock.json",
    },
  });
}

describe("renderSkills", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    while (dialogRestores.length > 0) {
      dialogRestores.pop()?.();
    }
  });

  it.each([
    { editValue: "   ", disabled: true },
    { editValue: "  sk-test  ", disabled: false },
  ])(
    "only enables credential replacement for nonblank input: $editValue",
    async ({ editValue, disabled }) => {
      const container = document.createElement("div");
      installDialogMethod("showModal", function () {
        expect(this.isConnected).toBe(true);
        this.setAttribute("open", "");
      });
      const onSaveKey = vi.fn();

      renderView(container, {
        detailKey: "repo-skill",
        edits: { "repo-skill": editValue },
        onSaveKey,
      });
      document.body.append(container);
      dialogRestores.push(() => container.remove());
      const { dialog } = await getRenderedModalDialog(container);
      expect(dialog.open).toBe(true);

      const input = container.querySelector<HTMLInputElement>('input[type="password"]');
      const save = findButton(container, "Save key");
      expect(input?.required).toBe(true);
      expect(normalizeText(expectDefined(input?.labels?.[0], "API key label"))).toBe(
        "API key (OPENAI_API_KEY)",
      );
      expect(save?.disabled).toBe(disabled);

      save?.click();

      if (disabled) {
        expect(onSaveKey).not.toHaveBeenCalled();
      } else {
        expect(onSaveKey).toHaveBeenCalledWith("repo-skill");
      }
    },
  );

  it("distinguishes an empty inventory from a search with no matches", async () => {
    const { container, render } = createView();
    render({ report: skillReport([]) });
    await Promise.resolve();
    expect(container.textContent).toContain("No skills yet. Search ZavorthHub to add one.");
    render({ report: skillReport([createSkill()]), filter: "no-matching-skill" });
    await Promise.resolve();
    expect(container.textContent).toContain("No skills match your search.");
    expect(container.textContent).not.toContain("No skills yet.");
  });

  it("preserves Unicode matches, raw detail targets and retained groups", async () => {
    const { container, render } = createView();
    const report = skillReport([
      createSkill({ skillKey: "ws", name: "Workspace Skill", source: "zavorth-workspace" }),
      createSkill({ skillKey: "Cafe\u0301-key", name: "Cafe\u0301", bundled: true }),
      createSkill({ skillKey: "inst", name: "Installed Skill", source: "zavorth-managed" }),
    ]);
    const onDetailOpen = vi.fn();
    render({ report, onDetailOpen });
    await waitForFast(() =>
      expect(container.querySelector('.skills-group[aria-busy="true"]')).toBeNull(),
    );
    const groups = [...container.querySelectorAll<HTMLDetailsElement>("details.skills-group")];
    expect(groups).toHaveLength(3);
    expect(groups.every((group) => group.open)).toBe(true);
    groups[0]!.open = false;
    const row = groups[1]!.querySelector(".settings-row");
    render({ report, filter: "CAFÉ", onDetailOpen });
    await Promise.resolve();
    const remaining = container.querySelectorAll<HTMLDetailsElement>("details.skills-group");
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toBe(groups[1]);
    expect(remaining[0]!.open).toBe(true);
    expect(remaining[0]!.querySelector(".settings-row")).toBe(row);
    expect(remaining[0]!.textContent).toContain("Cafe\u0301");
    remaining[0]!.querySelector<HTMLButtonElement>(".plugins-item__detail-button")!.click();
    expect(onDetailOpen).toHaveBeenCalledExactlyOnceWith("Cafe\u0301-key");
    render({ report });
    await Promise.resolve();
    const restored = [...container.querySelectorAll<HTMLDetailsElement>("details.skills-group")];
    expect(restored).toHaveLength(3);
    expect(restored.every((group) => group.open)).toBe(true);
  });

  it("offers only an installer satisfying a missing alternative", async () => {
    const { container, query, render } = createView(true);
    const onInstall = vi.fn();
    const unrelated: SkillStatusReport["skills"][number]["install"][number] = {
      id: "node-unrelated",
      kind: "node",
      label: "Install unrelated CLI",
      bins: ["unrelated"],
    };
    const codex: SkillStatusReport["skills"][number]["install"][number] = {
      id: "node-codex",
      kind: "node",
      label: "Install Codex CLI",
      bins: ["codex"],
    };
    const skill = createSkill({
      skillKey: "coding-agent",
      name: "Coding Agent",
      missing: { bins: [], anyBins: ["claude", "codex", "opencode"], env: [], config: [], os: [] },
      eligible: false,
      install: [unrelated, codex],
    });
    render({ report: skillReport([skill]), detailKey: "coding-agent", onInstall });
    await Promise.resolve();
    expect(findButton(container, "Install unrelated CLI")).toBeUndefined();
    const install = findButton(container, "Install Codex CLI");
    expect(query(".callout")?.textContent).toContain("bin:any of (claude, codex, opencode)");
    install!.click();
    expect(onInstall).toHaveBeenCalledWith("coding-agent", "Coding Agent", "node-codex");
  });

  it("keeps update/install permissions independent and locks all controls during a mutation", async () => {
    const { container } = createView(true);
    const calendar = createSkill({
      skillKey: "calendar",
      name: "Calendar",
      missing: { anyBins: [], bins: ["calendar-cli"], env: [], config: [], os: [] },
      install: [
        { id: "calendar-cli", kind: "brew", label: "Install calendar-cli", bins: ["calendar-cli"] },
      ],
    });
    const report: SkillStatusReport = skillReport([createSkill(), calendar]);
    const onMutation = vi.fn();

    const props = createProps({
      report,
      detailKey: "calendar",
      operation: { kind: "skill", skillKey: "repo-skill" },
      zavorthhubResults: [searchResult({ installRef: "@zavorth/github" })],
      onRefresh: onMutation,
      onToggle: onMutation,
      onSaveKey: onMutation,
      onInstall: onMutation,
      onZavorthHubInstall: onMutation,
    });
    renderSkills(
      {
        ...props,
        canUpdate: false,
        canInstall: true,
        toggleSavingSkillKey: calendar.skillKey,
        state: { ...props.state, skillOperation: null },
      },
      container,
    );
    await Promise.resolve();
    expect(
      container.querySelector<HTMLInputElement>("input.settings-toggle__input")?.disabled,
    ).toBe(true);
    expect(findButton(container, "Install calendar-cli")?.disabled).toBe(false);
    renderSkills(props, container);
    await Promise.resolve();

    const controls = [
      findButton(container, "Refresh"),
      container.querySelector<HTMLInputElement>("input.settings-toggle__input"),
      container.querySelector<HTMLInputElement>('input[type="password"]'),
      findButton(container, "Install calendar-cli"),
      findButton(container, "Save key"),
    ];
    expect(container.querySelectorAll(".plugins-item input.settings-toggle__input")).toHaveLength(
      0,
    );
    for (const control of controls) {
      expect(control?.disabled).toBe(true);
      control?.click();
    }
    expect(onMutation).not.toHaveBeenCalled();

    renderSkills({ ...props, surface: "discovery" }, container);
    const remoteInstall = container.querySelector<HTMLButtonElement>(
      ".plugin-catalog-card__install",
    );
    expect(remoteInstall?.disabled).toBe(true);
    remoteInstall?.click();
    expect(onMutation).not.toHaveBeenCalled();
  });

  it.each([
    { phone: false, focused: true },
    { phone: true, focused: false },
  ])(
    "focuses discovery search on arrival unless at phone width: %o",
    async ({ phone, focused }) => {
      vi.stubGlobal("matchMedia", () => ({
        matches: phone,
        addEventListener: () => {},
        removeEventListener: () => {},
      }));
      try {
        const { container, render } = createView();
        render({ surface: "discovery" });
        await Promise.resolve();
        const search = container.querySelector<HTMLInputElement>('input[name="skills-search"]')!;
        expect(search.hasAttribute("autofocus")).toBe(focused);
        expect(document.activeElement === search).toBe(focused);
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it("keeps status and detail targets after a Unicode-filtered row is enabled", async () => {
    const { container, query, render } = createView();

    const passwordSkill = createSkill({ skillKey: "1password", name: "Café Pass", disabled: true });
    const appleNotesSkill = createSkill({
      skillKey: "apple-notes",
      name: "Café Notes",
      disabled: true,
    });
    const report: SkillStatusReport = skillReport([passwordSkill, appleNotesSkill]);

    render({ report, statusFilter: "disabled", filter: "Cafe\u0301" });
    await waitForFast(() =>
      expect(container.querySelector('.skills-group[aria-busy="true"]')).toBeNull(),
    );

    expect(container.querySelectorAll(".plugins-item [role=img]")).toHaveLength(2);

    const updatedReport: SkillStatusReport = skillReport([
      { ...passwordSkill, disabled: false },
      appleNotesSkill,
    ]);

    const onDetailOpen = vi.fn();
    render({ report: updatedReport, filter: "Cafe\u0301", statusFilter: "disabled", onDetailOpen });
    await Promise.resolve();

    const row = query(".plugins-item")!;
    expect(container.querySelectorAll(".plugins-item")).toHaveLength(1);
    expect(row.textContent).toContain("Café Notes");
    expect(row.querySelector("[role=img]")?.getAttribute("title")).toContain("Disabled");
    row.querySelector<HTMLButtonElement>(".plugins-item__detail-button")!.click();
    expect(onDetailOpen).toHaveBeenCalledWith("apple-notes");
  });

  it("filters by status from a select that carries each count", async () => {
    const { container, render } = createView(true);
    const onStatusFilterChange = vi.fn();
    render({
      report: skillReport([
        createSkill({ disabled: true }),
        createSkill({ skillKey: "second", name: "Second" }),
      ]),
      onStatusFilterChange,
    });
    await Promise.resolve();

    const select = container.querySelector<HTMLSelectElement>(".skills-toolbar__status")!;
    expect([...select.options].map((option) => option.textContent)).toEqual([
      "All 2",
      "Ready 1",
      "Needs setup 0",
      "Disabled 1",
    ]);
    select.value = "needs-setup";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onStatusFilterChange).toHaveBeenCalledWith("needs-setup");
  });

  it("treats skills blocked by the selected agent filter as needing setup", async () => {
    const { container, query, text, render } = createView(true);
    const report: SkillStatusReport = skillReport([createSkill({ blockedByAgentFilter: true })]);

    render({ report, statusFilter: "ready" });
    await Promise.resolve();

    expect(container.querySelectorAll(".plugins-item")).toHaveLength(0);
    expect(text()).toContain("Ready 0");
    expect(text()).toContain("Needs setup 1");

    render({ report, statusFilter: "needs-setup", detailKey: "repo-skill" });
    await Promise.resolve();

    expect(query(".plugins-item .settings-status--warn")).not.toBeNull();
    expect(text()).toContain("Reason: blocked by agent filter");
    expect(query(".skill-reader-dialog .settings-status--warn")).not.toBeNull();
  });

  it("gives one signal per meaning and says why the toggle is locked", async () => {
    const { container, query, render } = createView(true);
    render({
      report: skillReport([createLinkedSkill()]),
      detailKey: "agentreceipt",
      canUpdate: false,
    });
    await Promise.resolve();
    expect(query(".skill-reader-dialog .zc-dialog__title .statusDot")).toBeNull();
    const dialog = expectDefined(query(".skill-reader-dialog"), "skill dialog");
    const labels = Array.from(dialog.querySelectorAll(".zc-dialog__row-label")).map(normalizeText);
    expect(labels).toEqual(expect.arrayContaining(["Package", "Security check", "Source"]));
    expect(normalizeText(dialog)).toContain("You need admin access to change this skill.");
    expect(container.querySelector(".skill-reader-dialog input[type=checkbox]")).toHaveProperty(
      "disabled",
      true,
    );
  });

  it("closes installed details and installs ZavorthHub details with their cached icon", async () => {
    const { container, query, render } = createView(true);
    const onDetailClose = vi.fn();
    const onZavorthHubInstall = vi.fn();
    installDialogMethod("close", function () {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    });
    render({ detailKey: "repo-skill", onDetailClose });
    expect((await getRenderedModalDialog(container)).dialog.open).toBe(true);
    container
      .querySelector<HTMLButtonElement>('.skill-reader-dialog [aria-label="Close"]')!
      .click();
    expect(onDetailClose).toHaveBeenCalledOnce();

    const icon = `https://zavorthhub.ai/api/v1/skill-icons/${"b".repeat(64)}`;
    render({
      surface: "discovery",
      zavorthhubSearchError: "rate limited",
      zavorthhubInstallMessage: { ref: "other", kind: "success", text: "Installed other" },
      zavorthhubDetailRef: "github",
      zavorthhubDetail: githubDetail({ icon }),
      zavorthhubIconUrls: { [icon]: "blob:zavorthhub-detail-icon" },
      onZavorthHubInstall,
    });
    await getRenderedModalDialog(container);
    expect([...container.querySelectorAll(".callout")].map(normalizeText)).toEqual([
      "rate limited Retry",
      "Installed other",
    ]);
    expect(container.querySelector<HTMLImageElement>(".zavorthhub-skill-icon--detail")?.src).toBe(
      "blob:zavorthhub-detail-icon",
    );
    expect(query(".zavorthhub-skill-icon--profile")).toBeNull();
    const install = findButton(container, "Install GitHub");
    install!.click();
    expect(onZavorthHubInstall).toHaveBeenCalledExactlyOnceWith("github");
  });

  it("updates the latest ZavorthHub version in an open detail dialog", async () => {
    const { container, query, render } = createView(true);
    const detail = {
      ...githubDetail({ summary: "GitHub integration for Zavorth" }),
      latestVersion: { version: "1.0.0", createdAt: 1_700_000_200 },
    };
    render({ zavorthhubDetailRef: "github", zavorthhubDetail: detail });
    const { dialog } = await getRenderedModalDialog(container);
    const body = expectDefined(query(".skill-reader-dialog__body"), "ZavorthHub detail body");
    expect(normalizeText(body)).toContain("Latest: v1.0.0");

    render({
      zavorthhubDetailRef: "github",
      zavorthhubDetail: {
        ...detail,
        latestVersion: { version: "2.0.0", createdAt: 1_700_000_300 },
      },
    });

    expect((await getRenderedModalDialog(container)).dialog).toBe(dialog);
    expect(query(".skill-reader-dialog__body")).toBe(body);
    expect(normalizeText(body)).toContain("Latest: v2.0.0");
    expect(normalizeText(body)).not.toContain("Latest: v1.0.0");
  });

  it.each([
    [true, 1],
    [undefined, 0],
  ])(
    "marks official ZavorthHub skills in the detail title: isOfficial=%s",
    async (isOfficial, count) => {
      const { container, render } = createView(true);
      render({
        zavorthhubDetailRef: "@zavorth/github",
        zavorthhubDetail: githubDetail({ isOfficial }),
      });
      await getRenderedModalDialog(container);
      const badges = container.querySelectorAll(
        ".zavorthhub-skill-detail__identity [role='img'][aria-label='Official']",
      );
      expect(badges).toHaveLength(count);
    },
  );

  it("offers install without a detail card for an install-only search result", async () => {
    const { container, render } = createView();
    const onZavorthHubDetailOpen = vi.fn();
    const onZavorthHubInstall = vi.fn();
    const icon = `https://zavorthhub.ai/api/v1/skill-icons/${"a".repeat(64)}`;

    render({
      surface: "discovery",
      zavorthhubQuery: "pdf",
      zavorthhubResults: [
        searchResult({
          // The Gateway marks external sources install-only; it serves no card for them.
          installRef: "skills-sh:openai/skills/pdf",
          installOnly: true,
          trustState: "not-scanned-by-zavorthhub",
        }),
        searchResult({ installRef: "@awspace/pdf", summary: "Native PDF integration", icon }),
      ],
      zavorthhubIconUrls: { [icon]: "blob:hub-search-icon" },
      onZavorthHubDetailOpen,
      onZavorthHubInstall,
    });
    await Promise.resolve();

    const rows = [...container.querySelectorAll<HTMLElement>(".plugin-catalog-card")];
    expect(rows).toHaveLength(2);
    // A detail button on the external row would open a dialog the Gateway always refuses.
    expect(rows[0]!.querySelector(".plugin-catalog-card__primary-link")).toBeNull();
    expect(rows[1]!.querySelector(".plugin-catalog-card__primary-link")).not.toBeNull();
    const native = rows[1]!;
    const detail = native.querySelector<HTMLButtonElement>(".plugin-catalog-card__primary-link")!;
    expect(detail.getAttribute("aria-label")).toBe("Open Pdf details");
    expect(detail.querySelector(".plugin-catalog-card__install")).toBeNull();
    expect(native.querySelector("h2")?.textContent).toBe("Pdf");
    expect(native.querySelector(".plugin-card-author")?.textContent).toBe("@awspace/pdf");
    expect(native.textContent).toContain("Native PDF integration");
    expect(native.querySelector<HTMLImageElement>("img")?.src).toBe("blob:hub-search-icon");
    // The row is the only place left to say the source was never scanned.
    expect(rows[0]!.textContent).toContain("Not scanned by ZavorthHub");

    for (const row of rows) {
      row
        .querySelector<HTMLButtonElement>(".plugin-catalog-card__install")!
        .dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }

    // Install keeps the exact source the operator picked instead of a same-slug native skill.
    expect(onZavorthHubInstall.mock.calls.flat()).toEqual([
      "skills-sh:openai/skills/pdf",
      "@awspace/pdf",
    ]);
    expect(onZavorthHubDetailOpen).not.toHaveBeenCalled();
    detail.click();
    expect(onZavorthHubDetailOpen).toHaveBeenCalledExactlyOnceWith("@awspace/pdf");
  });

  it("shows one installed external card without another install action", async () => {
    const { container, render } = createView();
    const onZavorthHubInstall = vi.fn();

    render({
      surface: "discovery",
      showInventory: false,
      zavorthhubQuery: "pdf",
      zavorthhubResults: [
        searchResult({
          installRef: "skills-sh:openai/skills/pdf",
          installOnly: true,
        }),
      ],
      report: skillReport([
        createSkill({
          zavorthhub: {
            status: "linked",
            valid: true,
            registry: "https://zavorthhub.ai",
            slug: "pdf",
            requestedReference: "skills-sh:openai/skills/pdf",
            installedVersion: "0.0.0",
            installedAt: 1,
            originPath: "/tmp/.zavorthhub/origin.json",
            lockPath: "/tmp/workspace/.zavorthhub/lock.json",
          },
        }),
      ]),
      onZavorthHubInstall,
    });
    await Promise.resolve();

    const cards = container.querySelectorAll(".plugin-catalog-card");
    expect(cards).toHaveLength(1);
    expect(cards[0]?.querySelector('[role="img"]')).not.toBeNull();
    expect(cards[0]?.querySelector(".plugin-catalog-card__install")).toBeNull();
    expect(onZavorthHubInstall).not.toHaveBeenCalled();
  });

  it("renders installed ZavorthHub verdicts and the local Skill Card tab", async () => {
    const { container, query, text, render } = createView(true);

    const linkedSkill = createSkill({
      ...createLinkedSkill("zavorth"),
      skillCard: {
        present: true,
        path: "/tmp/workspace/skills/agentreceipt/skill-card.md",
        sizeBytes: 30,
      },
    });
    const report: SkillStatusReport = skillReport([linkedSkill]);
    const suspicious = verdicts(
      verdict({
        ok: false,
        decision: "fail",
        reasons: ["security.suspicious"],
        requestedOwnerHandle: "zavorth",
        securityStatus: "suspicious",
        securityPassed: false,
        securityAuditUrl:
          "https://zavorthhub.ai/zavorth/skills/agentreceipt/security-audit?version=1.2.3",
      }),
      "zavorth",
    );
    const onDetailTabChange = vi.fn();

    render({
      report,
      detailKey: "agentreceipt",
      onDetailTabChange,
      zavorthhubVerdicts: suspicious,
    });
    await Promise.resolve();

    expect(text()).toContain("Review");
    expect(text()).toContain("@zavorth/agentreceipt@1.2.3");
    expect(text()).toContain("security.suspicious");
    expect(
      container.querySelector<HTMLAnchorElement>('a[href*="security-audit"]')?.textContent?.trim(),
    ).toBe("Full security report");
    expect(query("#skill-detail-tab-overview")?.hasAttribute("active")).toBe(true);
    container
      .querySelector("#skill-detail-tab-card")
      ?.dispatchEvent(new MouseEvent("click", { detail: 1, bubbles: true }));
    expect(onDetailTabChange).toHaveBeenCalledWith("card");

    render({
      report,
      detailKey: "agentreceipt",
      detailTab: "card",
      skillCardContents: {
        agentreceipt: "# AgentReceipt\n\nLocal **trust** card.",
      },
      zavorthhubVerdicts: suspicious,
    });
    await Promise.resolve();

    expect(query("#skill-detail-tab-card")?.hasAttribute("active")).toBe(true);
    expect(query(".sidebar-markdown strong")?.textContent).toBe("trust");
    expect(text()).toContain("AgentReceipt Local trust card.");
  });

  it("updates retained row status after filtering and verdict changes", async () => {
    const { query, render } = createView();
    const skill = createLinkedSkill();
    const report = skillReport([skill]);
    render({ report, zavorthhubVerdicts: verdicts() });
    const row = query(".plugins-item");
    const status = query(".skill-row-status");
    render({ report, filter: skill.name, zavorthhubVerdicts: verdicts() });
    expect(query(".plugins-item")).toBe(row);
    expect(query(".skill-row-status")).toBe(status);

    render({
      report,
      filter: skill.name,
      zavorthhubVerdicts: verdicts(
        verdict({
          ok: false,
          decision: "fail",
          securityStatus: "suspicious",
          reasons: ["security.suspicious"],
        }),
      ),
    });
    expect(query(".skill-row-status")).toBe(status);
    expect(status?.getAttribute("aria-label")).toContain("Review · security.suspicious");

    render({
      report: skillReport([
        { ...skill, eligible: false, missing: { ...skill.missing, bins: ["fixture-cli"] } },
      ]),
      filter: skill.name,
      zavorthhubVerdicts: verdicts(),
    });
    expect(query(".skill-row-status")).toBe(status);
    expect(status?.getAttribute("title")).toContain("Needs setup · bin:fixture-cli");
  });

  it("retains the toolbar and keyed rows across status reads", async () => {
    const { container, query, render } = createView();
    const initial = createDeferred<{ value: SkillStatusReport | null; error: string | null }>();
    const initialRead = { completion: initial.promise };
    render({ report: null });
    const search = container.querySelector<HTMLInputElement>('input[name="skills-filter"]')!;
    search.focus();
    render({ report: null, loading: true, skillsRead: initialRead });
    expect(query('input[name="skills-filter"]')).toBe(search);
    expect(document.activeElement).toBe(search);
    expect(query(".plugins-item")).toBeNull();
    const report = skillReport([createSkill()]);
    initial.resolve({ value: report, error: null });
    render({ report, skillsRead: initialRead });
    await waitForFast(() => expect(query(".plugins-item")).not.toBeNull());
    const row = query(".plugins-item");
    const pending = createDeferred<{ value: SkillStatusReport | null; error: string | null }>();
    const pendingRead = { completion: pending.promise };
    render({ report, loading: true, skillsRead: pendingRead });
    expect(query(".plugins-item")).toBe(row);
    expect(query('input[name="skills-filter"]')).toBe(search);
    expect(document.activeElement).toBe(search);
    const refresh = () => findButton(container, "Refresh")!;
    expect(refresh().disabled).toBe(true);
    expect(refresh().getAttribute("aria-busy")).toBe("true");
    const updated = skillReport([createSkill({ description: "Updated description" })]);
    pending.resolve({ value: updated, error: null });
    render({ report: updated, skillsRead: pendingRead });
    await waitForFast(() => expect(row?.textContent).toContain("Updated description"));
    expect(query(".plugins-item")).toBe(row);
    expect(refresh().disabled).toBe(false);
    expect(refresh().getAttribute("aria-busy")).toBeNull();
  });

  it("renders card read errors and retries inside the existing detail dialog", async () => {
    const { container, render } = createView(true);
    const report = skillReport([
      createSkill({
        skillCard: { present: true, path: "/tmp/skill/SKILL.md", sizeBytes: 12 },
      }),
    ]);
    const pending = createDeferred<{ value: string | undefined; error: string | null }>();
    const read = { cacheKey: "/tmp/skill/SKILL.md\0v1", completion: pending.promise };
    const showCard = (receipt: typeof read, content?: string) =>
      render({
        report,
        detailKey: "repo-skill",
        detailTab: "card",
        skillCardReads: { "repo-skill": receipt },
        skillCardContents: content === undefined ? {} : { "repo-skill": content },
      });
    showCard(read);
    const { dialog } = await getRenderedModalDialog(container);
    expect(normalizeText(dialog)).toContain("Loading");
    pending.resolve({ value: undefined, error: "Card temporarily unavailable" });
    await waitForFast(() =>
      expect(normalizeText(dialog)).toContain("Card temporarily unavailable"),
    );
    const retry = createDeferred<{ value: string | undefined; error: string | null }>();
    const retriedRead = { cacheKey: read.cacheKey, completion: retry.promise };
    showCard(retriedRead);
    await waitForFast(() => expect(normalizeText(dialog)).toContain("Loading"));
    expect(normalizeText(dialog)).not.toContain("Card temporarily unavailable");
    retry.resolve({ value: "# Restored card", error: null });
    showCard(retriedRead, "# Restored card");
    await waitForFast(() => expect(normalizeText(dialog)).toContain("Restored card"));
    expect((await getRenderedModalDialog(container)).dialog).toBe(dialog);
    expect(dialog.querySelector('[role="alert"]')).toBeNull();
  });

  it("retains inventory and dialog through missing verdicts, read failure, and retry", async () => {
    const { container, query } = createView(true);
    const first = createDeferred<Record<string, ZavorthHubSkillSecurityVerdict>>();
    const changeRead = mountVerdictView(container, first.promise);
    const { dialog } = await getRenderedModalDialog(container);
    const row = query(".plugins-item");
    const search = query('input[name="skills-filter"]');
    const verdictLabels = () =>
      [...container.querySelectorAll(".settings-status, .chip")].map(normalizeText);
    expect(verdictLabels().filter((label) => label === "Refreshing…")).toHaveLength(2);
    first.reject(new Error("Verdicts temporarily unavailable"));
    await waitForFast(() =>
      expect(normalizeText(dialog)).toContain("Verdicts temporarily unavailable"),
    );
    const retry = createDeferred<Record<string, ZavorthHubSkillSecurityVerdict>>();
    changeRead(retry.promise);
    await waitForFast(() => expect(normalizeText(dialog)).toContain("Refreshing"));
    expect(normalizeText(dialog)).not.toContain("Verdicts temporarily unavailable");
    retry.resolve({});
    await waitForFast(() => expect(normalizeText(dialog)).toContain("Unavailable"));
    expect(verdictLabels().filter((label) => label === "Unavailable")).toHaveLength(2);
    expect(query(".plugins-item")).toBe(row);
    expect(query('input[name="skills-filter"]')).toBe(search);
    expect((await getRenderedModalDialog(container)).dialog).toBe(dialog);
    expect(normalizeText(dialog)).not.toContain("Verdicts temporarily unavailable");
  });

  it("fails closed for inconsistent ZavorthHub verdict envelopes", async () => {
    const { container, render } = createView(true);

    const report = skillReport([createLinkedSkill()]);
    render({
      report,
      detailKey: "agentreceipt",
      zavorthhubVerdicts: verdicts(verdict({ ok: false })),
    });
    await Promise.resolve();

    const statuses = Array.from(
      container.querySelectorAll(".skill-reader-dialog .settings-status"),
    );
    const verdictStatus = statuses.find((status) => normalizeText(status) === "Unavailable");
    expect(verdictStatus).toBeDefined();
    expect(statuses.some((status) => normalizeText(status) === "Clean")).toBe(false);
    expect(verdictStatus?.classList.contains("settings-status--ok")).toBe(false);
  });
});
