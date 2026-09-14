import { NextResponse } from "next/server";
import { getModelIsHidden } from "@/lib/localDb";

export function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

export function createModelsResponseBuilder(provider: string, excludeHidden: boolean) {
  return (payload: unknown, statusConfig?: ResponseInit) => {
    const body = payload as { models?: unknown[] };
    if (excludeHidden && Array.isArray(body.models)) {
      body.models = body.models.filter(
        (model) => !getModelIsHidden(provider, (model as { id: string }).id)
      );
    }
    return NextResponse.json(payload, statusConfig);
  };
}
