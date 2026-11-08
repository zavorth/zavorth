import type { SkillsSearchResult } from "@zavorth/gateway-protocol";
import type { GatewayBrowserClient } from "../../api/gateway.ts";

export type ZavorthHubSearchResult = SkillsSearchResult["results"][number];

export async function searchZavorthHub(
  client: GatewayBrowserClient,
  query: string,
  signal?: AbortSignal,
): Promise<ZavorthHubSearchResult[]> {
  const response = await client.request<SkillsSearchResult>(
    "skills.search",
    { query: query.trim() || undefined, limit: 20 },
    { signal },
  );
  return response?.results ?? [];
}
