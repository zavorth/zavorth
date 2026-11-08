import { describe, expect, it } from "vitest";
import { pathDisplayName } from "../../lib/path-display.ts";
import { projectCloneInput, resolveProjectChip } from "./project-chip.ts";

const projects = [
  {
    id: "zavorth",
    displayName: "Zavorth",
    repositoryIdentity: "acme-labs/console",
    repoRoot: "/workspace/zavorth",
    source: "registered" as const,
  },
  {
    id: "website",
    displayName: "Website",
    repoRoot: "/workspace/site",
    source: "workspace" as const,
  },
];

describe("What chip state", () => {
  it.each([
    {
      name: "hides recent places and an unmatched workspace during a project query",
      query: "site",
      expectedRecents: 0,
      showWorkspace: false,
    },
  ])("$name", ({ query, expectedRecents, showWorkspace }) => {
    const state = resolveProjectChip({
      folder: "",
      workspace: "/workspace",
      projectId: "",
      selectedRemoteProject: null,
      projects,
      recents: [],
      projectQuery: query,
    });
    expect(state.recents).toHaveLength(expectedRecents);
    expect(state.showWorkspace).toBe(showWorkspace);
  });

  it("matches canonically equivalent Unicode in the workspace row", () => {
    // Stored NFD path segment; user types NFC (precomposed é).
    const nfcQuery = "Caf\u00e9";
    const nfdWorkspace = "/workspace/Cafe\u0301";
    expect(pathDisplayName(nfdWorkspace)).not.toBe(nfcQuery);
    const state = resolveProjectChip({
      folder: "",
      workspace: nfdWorkspace,
      projectId: "",
      selectedRemoteProject: null,
      projects,
      recents: [],
      projectQuery: nfcQuery,
    });
    expect(state.showWorkspace).toBe(true);
  });

  it("omits project recents already shown in the project list", () => {
    const folderRecent = {
      kind: "folder" as const,
      folder: "/workspace/scratch",
      displayName: "scratch",
    };
    const repositoryRecent = {
      kind: "repository" as const,
      url: "https://github.com/octocat/hello-world.git",
      displayName: "hello-world",
    };
    const state = resolveProjectChip({
      folder: "",
      workspace: "/workspace",
      projectId: "zavorth",
      selectedRemoteProject: null,
      projects,
      recents: [
        { kind: "project", projectId: "zavorth", displayName: "Zavorth" },
        folderRecent,
        repositoryRecent,
      ],
      projectQuery: "",
    });

    expect(state.recents).toEqual([folderRecent, repositoryRecent]);
    expect(state.label).toBe("acme-labs/console");
  });

  it.each([
    ["https://github.com/zavorth/zavorth.git", true],
    ["git@github.com:zavorth/zavorth.git", true],
    ["file:///tmp/zavorth.git", false],
    ["--upload-pack=touch-pwned", false],
    ["https://github.com/zavorth/zavorth.git --config=evil", false],
  ])("recognizes safe clone input %s", (value, expected) => {
    expect(projectCloneInput(value) !== null).toBe(expected);
  });
});
