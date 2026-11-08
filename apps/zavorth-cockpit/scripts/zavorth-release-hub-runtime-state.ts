#!/usr/bin/env -S node --import tsx
import { parseStrictBooleanArg } from "./lib/arg-utils.mts";
// Runtime proof runs before package builds; release planning imports are not part of this CLI.

function parseArgs(argv: string[]) {
  const values = [...argv];
  if (values[0] === "--") {
    values.shift();
  }

  let repository: string | undefined;
  let waitForZavorthHub: boolean | undefined;
  let forceSkipZavorthHub: boolean | undefined;
  let normalRunId: string | undefined;
  let normalPublicationStaged = false;
  let bootstrapRunId: string | undefined;
  let bootstrapCompleted: boolean | undefined;

  for (let index = 0; index < values.length; index += 1) {
    const arg = values[index];
    const next = () => {
      const value = values[index + 1];
      if (value === undefined || value.startsWith("-")) {
        throw new Error(`${arg} requires a value.`);
      }
      index += 1;
      return value;
    };

    switch (arg) {
      case "--repository":
        repository = next();
        break;
      case "--wait-for-zavorthhub":
        waitForZavorthHub = parseStrictBooleanArg(next(), "--wait-for-zavorthhub");
        break;
      case "--force-skip-zavorthhub":
        forceSkipZavorthHub = parseStrictBooleanArg(next(), "--force-skip-zavorthhub");
        break;
      case "--normal-run-id":
        normalRunId = next();
        break;
      case "--normal-publication-staged":
        normalPublicationStaged = parseStrictBooleanArg(next(), "--normal-publication-staged");
        break;
      case "--bootstrap-run-id":
        bootstrapRunId = next();
        break;
      case "--bootstrap-completed":
        bootstrapCompleted = parseStrictBooleanArg(next(), "--bootstrap-completed");
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!repository?.trim()) {
    throw new Error("--repository is required.");
  }
  if (waitForZavorthHub === undefined) {
    throw new Error("--wait-for-zavorthhub is required.");
  }
  if (forceSkipZavorthHub === undefined) {
    throw new Error("--force-skip-zavorthhub is required.");
  }
  if (bootstrapCompleted === undefined) {
    throw new Error("--bootstrap-completed is required.");
  }

  return {
    repository,
    waitForZavorthHub,
    forceSkipZavorthHub,
    normalRunId,
    normalPublicationStaged,
    bootstrapRunId,
    bootstrapCompleted,
  };
}

function runUrl(repository: string, runId: string): string {
  return `https://github.com/${repository}/actions/runs/${runId}`;
}

function buildZavorthReleaseZavorthHubRuntimeState(args: ReturnType<typeof parseArgs>) {
  const repository = args.repository.trim();
  const normalRunId = args.normalRunId?.trim() || undefined;
  const bootstrapRunId = args.bootstrapRunId?.trim() || undefined;

  const shouldIncludeNormalRun =
    !args.forceSkipZavorthHub && normalRunId !== undefined && args.waitForZavorthHub;
  const shouldIncludeBootstrapRun =
    !args.forceSkipZavorthHub && bootstrapRunId !== undefined && args.bootstrapCompleted;
  const shouldVerifyZavorthHubPackages =
    bootstrapRunId !== undefined &&
    args.bootstrapCompleted &&
    (normalRunId === undefined || args.waitForZavorthHub);
  const shouldSkipZavorthHubPackages =
    args.forceSkipZavorthHub ||
    (normalRunId !== undefined && args.normalPublicationStaged) ||
    !(shouldIncludeNormalRun || shouldVerifyZavorthHubPackages);

  const verifierArgs = shouldSkipZavorthHubPackages ? ["--skip-zavorthhub"] : [];
  if (shouldIncludeNormalRun) {
    verifierArgs.push("--plugin-zavorthhub-run", normalRunId);
  }
  if (shouldIncludeBootstrapRun) {
    verifierArgs.push("--plugin-zavorthhub-bootstrap-run", bootstrapRunId);
  }

  let normalProofLine = "- plugin ZavorthHub publish: no normal OIDC candidates";
  if (normalRunId !== undefined && args.forceSkipZavorthHub) {
    normalProofLine = `- plugin ZavorthHub publish: not verified after a required ZavorthHub failure: ${runUrl(repository, normalRunId)}`;
  } else if (normalRunId !== undefined && args.normalPublicationStaged) {
    normalProofLine = `- plugin ZavorthHub submission: ${runUrl(repository, normalRunId)}; public finalization and exact artifact verification follow terminal release-parent completion`;
  } else if (normalRunId !== undefined && args.waitForZavorthHub) {
    normalProofLine = `- plugin ZavorthHub publish: ${runUrl(repository, normalRunId)}`;
  } else if (normalRunId !== undefined) {
    normalProofLine = `- plugin ZavorthHub publish: dispatched separately, not awaited by this proof: ${runUrl(repository, normalRunId)}`;
  }

  let bootstrapProofLine = "- plugin ZavorthHub bootstrap: not needed";
  if (bootstrapRunId !== undefined && args.forceSkipZavorthHub) {
    bootstrapProofLine = `- plugin ZavorthHub bootstrap: not verified after a required ZavorthHub failure: ${runUrl(repository, bootstrapRunId)}`;
  } else if (bootstrapRunId !== undefined && (args.bootstrapCompleted || args.waitForZavorthHub)) {
    bootstrapProofLine = `- plugin ZavorthHub bootstrap: ${runUrl(repository, bootstrapRunId)}`;
  } else if (bootstrapRunId !== undefined) {
    bootstrapProofLine = `- plugin ZavorthHub bootstrap: dispatched separately, not awaited by this proof: ${runUrl(repository, bootstrapRunId)}`;
  }

  return {
    verifierArgs,
    proofLines: {
      normal: normalProofLine,
      bootstrap: bootstrapProofLine,
    },
  };
}

try {
  const state = buildZavorthReleaseZavorthHubRuntimeState(parseArgs(process.argv.slice(2)));
  process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
}
