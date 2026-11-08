import { captureGitHubPublicationLifecycle } from "./github-publication-receipts.js";
import { executeExistingZavorthStateRead } from "./zavorth-state-db-readonly.js";
import { captureZavorthStateReadContext } from "./zavorth-state-worker-context.js";

type PublicationIdentity = Parameters<typeof captureGitHubPublicationLifecycle>[1];

/** Retain the immutable binding separately from request status and other authority owners. */
export async function prepareGitHubPublicationSessionLifecycle(input: PublicationIdentity) {
  const authority = captureGitHubPublicationLifecycle(captureZavorthStateReadContext(), input);
  if (!authority.loaded) {
    authority.observe(await readGitHubPublicationSessionLifecycleInWorker(input));
  }
  return { readCurrent: authority.readCurrent };
}

export async function readGitHubPublicationSessionLifecycleInWorker(input: PublicationIdentity) {
  const { publicationKind, requestId } = input;
  const result = await executeExistingZavorthStateRead(
    {},
    { type: "githubPublication.lifecycle", publicationKind, requestId },
    { current: true },
  );
  if (!result) {
    throw new Error("GitHub publication requester metadata is unavailable.");
  }
  return result.lifecycle;
}
