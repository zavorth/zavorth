import type { ZavorthHubFetchOptions } from "../infra/zavorthhub-client.js";
import { fetchZavorthHubSkillCard } from "../infra/zavorthhub-skills.js";
import { root as fsSafeRoot } from "../infra/fs-safe.js";
import { parseRequestedZavorthHubSkillRef } from "../skills/lifecycle/zavorthhub-store.js";
import { ZavorthHubSourceError, type ResolvedZavorthHubSource } from "./zavorthhub-source-artifact.js";
import { digestTemplateBytes } from "./digest.js";
import { MAX_MANAGED_FILE_BYTES } from "./source-limits.js";

export type ZavorthHubTemplateCatalogPreview = {
  kind: "instruction" | "skill";
  name: string;
  content: string;
};

export async function readZavorthHubCatalogPreview(input: {
  params: ZavorthHubFetchOptions & { packageName: string; version: string };
  requested: Pick<ZavorthHubTemplateCatalogPreview, "kind" | "name"> | undefined;
  instructions: Array<{ name: string; source: string }>;
  skills: Array<{ name: string; version: string }>;
  verified: ResolvedZavorthHubSource;
  rootDir: string;
}): Promise<ZavorthHubTemplateCatalogPreview | undefined> {
  const { requested, instructions, skills, verified, rootDir, params } = input;
  if (requested?.kind === "instruction") {
    const instruction = instructions.find((file) => file.name === requested.name);
    if (!instruction) {
      return undefined;
    }
    const source =
      verified.packageBootstrap?.sourcePath === instruction.source
        ? verified.packageBootstrap
        : verified.snapshot.workspaceSources.find((file) => file.sourcePath === instruction.source);
    if (instruction.source !== "ZAVORTH.md#body" && !source) {
      throw new ZavorthHubSourceError(
        "zavorthhub_preview_unavailable",
        "This workspace file is not available in the verified Template release.",
      );
    }
    let content: string | undefined;
    if (instruction.source === "ZAVORTH.md#body") {
      content = verified.templateMarkdownBody?.toString("utf8");
    } else {
      const root = await fsSafeRoot(rootDir);
      const read = await root.read(instruction.source, {
        hardlinks: "reject",
        maxBytes: MAX_MANAGED_FILE_BYTES,
        symlinks: "reject",
      });
      if (
        read.buffer.byteLength !== source!.byteLength ||
        digestTemplateBytes(read.buffer) !== source!.digest
      ) {
        throw new ZavorthHubSourceError(
          "zavorthhub_preview_unavailable",
          "This workspace file changed during preview.",
        );
      }
      content = read.buffer.toString("utf8");
    }
    return content === undefined
      ? undefined
      : { kind: "instruction", name: instruction.name, content };
  }
  if (requested?.kind === "skill") {
    const skill = skills.find((item) => item.name === requested.name);
    if (!skill) {
      return undefined;
    }
    const ref = parseRequestedZavorthHubSkillRef(skill.name);
    const content = await fetchZavorthHubSkillCard({
      ...params,
      slug: ref.slug,
      ...(ref.ownerHandle ? { ownerHandle: ref.ownerHandle } : {}),
      version: skill.version,
    }).catch(() => {
      throw new ZavorthHubSourceError(
        "zavorthhub_preview_unavailable",
        "This skill's content is unavailable from the configured ZavorthHub.",
      );
    });
    return { kind: "skill", name: skill.name, content };
  }
  return undefined;
}
