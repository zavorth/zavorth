import {
  authorizeExperienceMutation,
  buildExperienceCommand,
  ensureExperienceAgentReady,
  getExperienceCoreService,
  readJsonBody,
} from "../experienceRouteSupport";

export async function POST(request: Request) {
  await ensureExperienceAgentReady();
  const body = await readJsonBody(request);

  // The actor comes from the verified credential; a body field naming another
  // actor is refused before the command is built.
  const authority = await authorizeExperienceMutation(request, body);
  if (authority.ok === false) return authority.response;

  const command = buildExperienceCommand({
    ...body,
    actorId: authority.actorId,
  } as unknown as Parameters<typeof buildExperienceCommand>[0]);
  if (!command.text) {
    const { createErrorResponse } = await import("@/lib/api/errorResponse");
    return createErrorResponse({ status: 400, message: "Missing text." });
  }
  const service = getExperienceCoreService();
  return Response.json(await service.executeCommand(command as unknown as Parameters<typeof service.executeCommand>[0]));
}