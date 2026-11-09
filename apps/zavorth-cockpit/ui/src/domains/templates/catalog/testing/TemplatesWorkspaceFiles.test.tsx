/* @vitest-environment jsdom */

import { describe, expect, it, vi } from "vitest";
import { mountSolid } from "../../../../test-helpers/mount-solid.ts";
import { TemplateWorkspaceFiles } from "../TemplatesWorkspaceFilesComponent.tsx";

describe("Sovereign Template Workspace Files Component", () => {
  it("distinguishes canonical roles and gives each help button an accessible purpose", async () => {
    const canonicalRoleDefinitions = [
      ["AGENTS.md", /operating instructions/i],
      ["SOUL.md", /persona, tone/i],
      ["USER.md", /preferences/i],
      ["IDENTITY.md", /name, style/i],
      ["BOOTSTRAP.md", /first-run/i],
      ["MEMORY.md", /long-term/i],
      ["TOOLS.md", /retired.*AGENTS.md/i],
      ["HEARTBEAT.md", /retired.*heartbeat monitors/i],
    ] as const;

    const renderedIconGlyphs = new Set<string>();

    for (const [docName, expectedRegex] of canonicalRoleDefinitions) {
      const openSpy = vi.fn();
      const mountedFixture = mountSolid(() => (
        <TemplateWorkspaceFiles files={[{ name: docName, source: docName }]} onOpen={openSpy} />
      ));

      const helpButton = mountedFixture.getByRole("button", { name: `About ${docName}` });
      await vi.waitFor(() => expect(helpButton.getAttribute("aria-describedby")).toBeTruthy());

      const descriptionId = helpButton.getAttribute("aria-describedby")!;
      expect(document.getElementById(descriptionId)?.textContent).toMatch(expectedRegex);
      expect(helpButton.closest("button button")).toBeNull();

      const svgInner = mountedFixture.container.querySelector(".plugin-capability__icon svg")!.innerHTML;
      expect(svgInner.length).toBeGreaterThan(0);
      renderedIconGlyphs.add(svgInner);

      mountedFixture.container.querySelector<HTMLButtonElement>(".templates-workspace-file__open")!.click();
      expect(openSpy).toHaveBeenCalledExactlyOnceWith(docName);
      mountedFixture.unmount();
    }

    expect(renderedIconGlyphs.size).toBe(canonicalRoleDefinitions.length);
  });

  it("groups supporting files and nested document lookalikes behind View all", () => {
    const openCallback = vi.fn();
    const candidateFileNames = [
      "templates/AGENTS.md",
      "user.md",
      "memory.md",
      "BOOT.md",
      "memory/2026-10-16.md",
      "fixtures/request.json",
    ];

    const mountedInstance = mountSolid(() => (
      <TemplateWorkspaceFiles
        files={candidateFileNames.map((name) => ({ name, source: name }))}
        onOpen={openCallback}
      />
    ));

    expect(mountedInstance.queryAllByRole("button")).toHaveLength(1);
    mountedInstance.getByRole("button", { name: "View all" }).click();
    expect(openCallback).toHaveBeenCalledExactlyOnceWith();
    expect(mountedInstance.container.querySelector(".plugin-capability__icon svg")).not.toBeNull();
    expect(mountedInstance.container.querySelector(".settings-row__chevron svg")).not.toBeNull();
    mountedInstance.unmount();
  });

  it("omits an empty workspace section", () => {
    const mountedInstance = mountSolid(() => <TemplateWorkspaceFiles files={[]} onOpen={() => {}} />);
    expect(mountedInstance.queryByRole("heading")).toBeNull();
  });
});
