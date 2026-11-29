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
  const decision = rawDecision === "reject" || rawDecision === "rejected" ? "reject" : "approve";
  const service = getExperienceCoreService();
  const choice = String(body.choice || body.permissionChoice || decision || "once").trim().toLowerCase();
  const operatorReason = typeof body.reason === "string" ? body.reason.trim() : "";
  return Response.json(await service.executeCommand({
    ...buildExperienceCommand({
      ...body,
      actorId: authority.actorId,
      text: `${decision} ${id}`,
      intent: decision,
      metadata: {
        ...(typeof body.metadata === "object" && body.metadata ? body.metadata : {}),
        choice: choice === "reject" ? "deny" : choice === "approve" ? "once" : choice,
        source: "experience-approvals-api",
        ...(operatorReason ? { operatorReason } : {}),
      },
    } as unknown as Parameters<typeof buildExperienceCommand>[0]),
    approval: {
      id,
      decision,
    },
  } as unknown as Parameters<typeof service.executeCommand>[0]));
}