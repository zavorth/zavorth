import { expect } from "vitest";
import {
  archiveCleanupMock,
  downloadZavorthHubGitHubSkillArchiveMock,
  downloadZavorthHubSkillArchiveMock,
  downloadZavorthHubSkillArchiveUrlMock,
  evaluateSkillInstallPolicyMock,
  fetchZavorthHubSkillDetailMock,
  fetchZavorthHubSkillInstallResolutionMock,
  fetchZavorthHubSkillSecurityVerdictsMock,
  fetchZavorthHubSkillVerificationMock,
  installPackageDirMock,
  isDefaultZavorthHubBaseUrlMock,
  mockDefaultPackageInstall,
  pathExistsMock,
  reportZavorthHubSkillInstallTelemetryMock,
  resolveZavorthHubBaseUrlMock,
  searchZavorthHubSkillsMock,
  withExtractedArchiveRootMock,
} from "./zavorthhub.test-support.js";

export function resetZavorthHubSkillTestMocks(workspaceDir: string): void {
  fetchZavorthHubSkillDetailMock.mockReset();
  fetchZavorthHubSkillInstallResolutionMock.mockReset();
  fetchZavorthHubSkillVerificationMock.mockReset();
  fetchZavorthHubSkillSecurityVerdictsMock.mockReset();
  downloadZavorthHubSkillArchiveMock.mockReset();
  downloadZavorthHubSkillArchiveUrlMock.mockReset();
  downloadZavorthHubGitHubSkillArchiveMock.mockReset();
  reportZavorthHubSkillInstallTelemetryMock.mockReset();
  resolveZavorthHubBaseUrlMock.mockReset();
  isDefaultZavorthHubBaseUrlMock.mockReset();
  searchZavorthHubSkillsMock.mockReset();
  archiveCleanupMock.mockReset();
  withExtractedArchiveRootMock.mockReset();
  installPackageDirMock.mockReset();
  evaluateSkillInstallPolicyMock.mockReset();
  pathExistsMock.mockReset();

  resolveZavorthHubBaseUrlMock.mockImplementation((baseUrl?: string) =>
    (baseUrl ?? "https://zavorthhub.ai").replace(/\/+$/, ""),
  );
  isDefaultZavorthHubBaseUrlMock.mockImplementation(
    (baseUrl?: string) => !baseUrl || baseUrl.replace(/\/+$/, "") === "https://zavorthhub.ai",
  );
  pathExistsMock.mockImplementation(async (input: string) => input.endsWith("SKILL.md"));
  fetchZavorthHubSkillDetailMock.mockResolvedValue({
    skill: {
      slug: "agentreceipt",
      displayName: "AgentReceipt",
      createdAt: 1,
      updatedAt: 2,
    },
    latestVersion: {
      version: "1.0.0",
      createdAt: 3,
    },
  });
  fetchZavorthHubSkillInstallResolutionMock.mockResolvedValue({
    ok: true,
    slug: "agentreceipt",
    installKind: "archive",
    archive: {
      version: "1.0.0",
      downloadUrl: "https://zavorthhub.ai/api/v1/download?slug=agentreceipt&version=1.0.0",
    },
  });
  fetchZavorthHubSkillVerificationMock.mockResolvedValue({
    schema: "zavorthhub.skill.verify.v1",
    ok: true,
    decision: "pass",
    reasons: [],
    card: { available: true, sha256: "card-sha" },
    artifact: { sourceFingerprint: "source-fp" },
    provenance: { source: "unavailable" },
    security: { status: "clean", signals: { staticScan: { engineVersion: "v2.4.24" } } },
    signature: { status: "unsigned" },
  });
  fetchZavorthHubSkillSecurityVerdictsMock.mockImplementation(
    async (params: { items: Array<{ slug: string; ownerHandle?: string; version: string }> }) => ({
      schema: "zavorthhub.skill.security-verdicts.v1",
      items: params.items.map((item) => ({
        ok: true,
        decision: "pass",
        reasons: [],
        requestedSlug: item.slug,
        requestedVersion: item.version,
        slug: item.slug,
        version: item.version,
        displayName: "Agent Receipt",
        ...(item.ownerHandle ? { publisherHandle: item.ownerHandle } : {}),
        overview: "No security concerns found in this fixture release.",
        securityAuditUrl: `https://zavorthhub.ai/${item.ownerHandle ?? "zavorth"}/skills/${item.slug}/security-audit?version=${item.version}`,
        security: {
          status: "clean",
          passed: true,
        },
      })),
    }),
  );
  const archive = {
    archivePath: "/tmp/agentreceipt.zip",
    integrity: "sha256-test",
    sha256Hex: "a".repeat(64),
    artifact: "archive",
    cleanup: archiveCleanupMock,
  };
  downloadZavorthHubSkillArchiveMock.mockResolvedValue(archive);
  downloadZavorthHubSkillArchiveUrlMock.mockResolvedValue(archive);
  downloadZavorthHubGitHubSkillArchiveMock.mockResolvedValue({
    ...archive,
    archivePath: "/tmp/github-agentreceipt.zip",
    integrity: "sha256-github-test",
    sha256Hex: "b".repeat(64),
  });
  reportZavorthHubSkillInstallTelemetryMock.mockResolvedValue(undefined);
  archiveCleanupMock.mockResolvedValue(undefined);
  searchZavorthHubSkillsMock.mockResolvedValue([]);
  withExtractedArchiveRootMock.mockImplementation(async (params) => {
    expect(params.rootMarkers).toEqual(["SKILL.md", "skill.md", "skills.md", "SKILL.MD"]);
    return await params.onExtracted("/tmp/extracted-skill");
  });
  mockDefaultPackageInstall(workspaceDir);
  evaluateSkillInstallPolicyMock.mockResolvedValue(undefined);
}
