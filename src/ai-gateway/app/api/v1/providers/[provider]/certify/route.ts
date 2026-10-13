import { ZavorthProviderLiveCanaryService } from "../../../../../../../domain/providers/application/services/ZavorthProviderLiveCanaryService.js";
import { ZavorthProviderLiveProofStoreService } from "../../../../../../../domain/providers/application/services/ZavorthProviderLiveProofStoreService.js";

export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const body = await request.json().catch(() => ({}));
  const runLive = body?.run_live === true || body?.runLive === true;
  const service = new ZavorthProviderLiveCanaryService();
  const snapshot = await service.buildSnapshot({
    providerName: provider,
    modelName: typeof body?.model === "string" ? body.model : null,
    runLive,
    timeoutMs: typeof body?.timeout_ms === "number" ? body.timeout_ms : undefined,
  });
  const proofStore = new ZavorthProviderLiveProofStoreService();
  if (runLive && (snapshot.status === "passed" || snapshot.status === "blocked")) {
    proofStore.writeManualProof({
       providerId: snapshot.selectedProviderName || provider,
       keys: [provider, snapshot.selectedProviderName || ""].filter(Boolean),
      status: snapshot.status === "passed" ? "healthy" : "unhealthy",
      message: snapshot.narrative.operatorSummary,
      target: snapshot.selectedModelName,
      httpStatus: snapshot.status === "passed" ? 200 : 503,
      modelCount: null,
      evidenceHash: snapshot.live.markerObserved ? snapshot.canaryMarker : null,
      source: "provider-readiness-live-probe",
    });
  }
  return Response.json({
    ...snapshot,
    proof: {
      persisted: runLive && (snapshot.status === "passed" || snapshot.status === "blocked"),
      provider: snapshot.selectedProviderName || (params as unknown as { provider: string }).provider,
    },
  }, { status: snapshot.status === "blocked" ? 409 : 200 });
}

export async function GET(_request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const service = new ZavorthProviderLiveCanaryService();
  const snapshot = await service.buildSnapshot({ providerName: provider, runLive: false });
  return Response.json(snapshot);
}
