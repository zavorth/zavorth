import { enforceApiKeyPolicy } from "@/shared/utils/apiKeyPolicy";
import { readGatewayFileContent } from "@/lib/zavorthGatewayRuntimeStore";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const policy = await enforceApiKeyPolicy(request, null);
  if (policy.rejection) return policy.rejection;

  const { id } = await params;
  const content = readGatewayFileContent(id);
  if (!content) {
    return Response.json({ error: { message: "File not found", type: "not_found" } }, { status: 404 });
  }
  return new Response(new Uint8Array(content), {
    headers: {
      "content-type": "application/octet-stream",
      "cache-control": "no-store",
    },
  });
}
