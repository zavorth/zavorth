import {
  authorizeExperienceMutation,
  buildExperienceCommand,
  getExperienceCoreService,
  readJsonBody,
  resolveRouteParams,
} from "../../../experienceRouteSupport";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await resolveRouteParams(context.params);
  const body = await readJsonBody(request);
  const authority = await authorizeExperienceMutation(request, body);
  if (authority.ok === false) return authority.response;
  const rawDecision = String(body.decision || body.action || "").trim().toLowerCase();
  const decision = rawDecision === "reject" || rawDecision === "promote" || rawDecision === "revoke"
    ? rawDecision
    : "approve";
  const service = getExperienceCoreService();
  return Response.json(await service.executeCommand({
    ...buildExperienceCommand({
      ...body,
      actorId: authority.actorId,
      text: `learn ${decision} ${id}`,
      intent: "learn",
    } as unknown as Parameters<typeof buildExperienceCommand>[0]),
    learning: {
      candidateId: id,
      decision,
    },
  } as unknown as Parameters<typeof service.executeCommand>[0]));
}
