import { getExperienceCoreService } from "../../experience/experienceRouteSupport";
import {
  defaultChannelGatewayRegistry,
  type SurfacePlatformDescriptor,
} from "../../../../../domain/channels/infrastructure/gateway/ChannelGatewayRegistry";

type ChannelCatalogEntry = {
  id: string;
  label: string;
  status: string;
  mode?: string;
  reason?: string;
  fixCommand?: string | null;
};

function buildChannelCatalogEntries(): ChannelCatalogEntry[] {
  return defaultChannelGatewayRegistry
    .listPlatformDescriptors()
    .filter((descriptor) => descriptor.isPublicSurface)
    .map((descriptor) => {
      const readiness = resolveSyncReadiness(descriptor);
      return {
        id: descriptor.id,
        label: descriptor.label,
        status: readiness.status,
        mode: readiness.mode,
        reason: readiness.reason,
        fixCommand: readiness.fixCommand ?? null,
      };
    });
}

function resolveSyncReadiness(
  descriptor: SurfacePlatformDescriptor,
): { status: string; mode?: string; reason?: string; fixCommand?: string | null } {
  let result: unknown;
  try {
    result = descriptor.probeReadiness(process.env);
  } catch (error: unknown) {
    return { status: "warn", reason: `readiness probe failed: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (result && typeof (result as { then?: unknown }).then === "function") {
    return { status: "warn", reason: "readiness probe is async; consult the channel atlas for live status" };
  }
  const readiness = result as { status: string; mode?: string; reason?: string; fixCommand?: string | null };
  return {
    status: readiness.status,
    mode: readiness.mode,
    reason: readiness.reason,
    fixCommand: readiness.fixCommand ?? null,
  };
}

export function nowIso() {
  return new Date().toISOString();
}

export function buildControlSessionState(sessionId = "main") {
  const generatedAt = nowIso();
  const home = getExperienceCoreService().buildHome({
    surface: "zavorthControl",
    sessionId,
    generatedAt: new Date(generatedAt),
  } as unknown as Parameters<ReturnType<typeof getExperienceCoreService>["buildHome"]>[0]);
  return {
    ok: true,
    snapshot: {
      sessionId,
      messages: (home as unknown as { messages?: unknown[] }).messages ?? [],
      tasks: [
        {
          id: "task-first-run",
          title: "First run",
          status: "ready",
          summary: "Chat, approvals, providers, channels and receipts are available from this surface.",
          createdAt: generatedAt,
        },
      ],
      toolRuns: [],
    },
    session: {
      sessionId,
      label: "main",
      status: "ready",
      updatedAt: generatedAt,
    },
    sessions: {
      sessions: [
        {
          id: sessionId,
          sessionId,
          label: "main",
          status: "ready",
          updatedAt: generatedAt,
        },
      ],
    },
    gateway: {
      status: "ready",
      transport: "next-local",
    },
    productMode: {
      id: "chat",
      label: "chat",
    },
    approvalPlane: {
      pending: [],
      recent: [],
    },
    capabilityPlane: {
      capabilities: [
        {
          id: "chat",
          label: "Chat",
          status: "ready",
        },
        {
          id: "approvals",
          label: "Approvals",
          status: "ready",
        },
        {
          id: "receipts",
          label: "Receipts",
          status: "ready",
        },
      ],
    },
    artifactPlane: {
      artifacts: [],
      toolRuns: [],
    },
    resourcePlane: {
      status: "normal",
      generatedAt,
      topConsumers: [],
      warnings: [],
      recommendations: [],
    },
    companionPlane: {
      companions: [],
    },
    uiSurfaceHints: {
      journeys: [
        {
          id: "review-workspace",
          label: "Review workspace",
          recommended: true,
        },
        {
          id: "connect-channel",
          label: "Connect channel",
          recommended: true,
        },
      ],
      surfaces: [
        {
          id: "zavorth-control",
          label: "Zavorth Control",
          visible: true,
        },
        {
          id: "cli",
          label: "Terminal",
          visible: true,
        },
      ],
    },
    memoryRecall: {
      sources: [],
    },
    runtimeWarnings: [],
    actionRecommendations: [
      {
        id: "ask",
        label: "Ask Zavorth",
        command: "Use the Inbox composer.",
      },
    ],
  };
}

export function buildZavorthControlRuntimeSnapshot(sessionId = "main") {
  const generatedAt = nowIso();
  return {
    generatedAt,
    status: "ready",
    surface: "zavorth-control",
    sessionId,
    contractsV1: buildZavorthControlContracts(),
    approvalsV1: {
      data: [],
    },
    receiptsV1: {
      cards: [],
    },
    providersV1: {
      providers: [],
    },
    channelsV1: {
      channels: buildChannelCatalogEntries(),
    },
  };
}

export function buildZavorthControlContracts() {
  return {
    approvals: {
      data: [],
    },
    receipts: {
      cards: [],
    },
    providers: {
      providers: [],
    },
    channels: {
      channels: buildChannelCatalogEntries(),
    },
    missions: {
      missions: [],
    },
  };
}

export function buildGatewayRuntime() {
  return {
    ok: true,
    runtime: {
      status: "ready",
      summary: "ready",
      gateway: {
        status: "ready",
      },
      health: {
        status: "ready",
      },
    },
  };
}

