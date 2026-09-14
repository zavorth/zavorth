import { NextResponse } from "next/server";
import { getTaskManager } from "@/lib/a2a/taskManager";
import { logger } from '@/shared/utils/logger';
import { asErrorLike } from '../../../../../utils/errorLike.js';

export async function GET() {
  try {
    const tm = getTaskManager();
    const stats = tm.getStats();

    let agentCard: unknown = null;
    try {
      const agentModule = await import("@/app/.well-known/agent.json/route");
      const cardResponse = await agentModule.GET();
      agentCard = await cardResponse.json();
    } catch (error: unknown) {logger.warn('[route] filesystem check failed', error);
    agentCard = null;
  }

    const card: Record<string, unknown> =
      agentCard && typeof agentCard === "object" && !Array.isArray(agentCard)
        ? (agentCard as Record<string, unknown>)
        : {};
    const hasCard = Object.keys(card).length > 0;

    return NextResponse.json({
      status: "ok",
      tasks: stats,
      agent: hasCard
        ? {
            name: typeof card.name === "string" ? card.name : null,
            description: typeof card.description === "string" ? card.description : null,
            version: typeof card.version === "string" ? card.version : null,
            url: typeof card.url === "string" ? card.url : null,
          }
        : null,
      capabilities: card.capabilities || null,
      skills: Array.isArray(card.skills) ? card.skills : [],
    });
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] filesystem check failed', error);
    const message = error instanceof Error ? err.message : "Failed to load A2A status";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
