import { theme } from "../../packages/terminal-core/src/theme.js";
import {
  formatNonZavorthHubInstallWarning,
  NON_ZAVORTHHUB_INSTALL_FORCE_FLAG,
  type NonZavorthHubInstallSourceClass,
} from "../plugins/install-provenance.js";
import type { RuntimeEnv } from "../runtime.js";
import { promptYesNo } from "./prompt.js";

export {
  NON_ZAVORTHHUB_INSTALL_FORCE_FLAG,
  type NonZavorthHubInstallSourceClass,
} from "../plugins/install-provenance.js";

export async function confirmNonZavorthHubInstall(params: {
  acknowledged?: boolean;
  runtime: RuntimeEnv;
  sourceClass: NonZavorthHubInstallSourceClass;
  spec: string;
}): Promise<boolean> {
  const warning = formatNonZavorthHubInstallWarning({
    sourceClass: params.sourceClass,
    spec: params.spec,
  });
  if (params.acknowledged || (process.stdin.isTTY && process.stdout.isTTY)) {
    params.runtime.log(theme.warn(warning));
    return params.acknowledged || (await promptYesNo("Install this non-ZavorthHub plugin source?"));
  }
  params.runtime.error(
    `${warning}\nInstall cancelled; rerun with ${NON_ZAVORTHHUB_INSTALL_FORCE_FLAG} after reviewing the source.`,
  );
  return false;
}
