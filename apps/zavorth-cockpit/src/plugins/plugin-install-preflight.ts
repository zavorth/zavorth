import { parseZavorthHubPluginSpec } from "../infra/zavorthhub-spec.js";
import { loadInstalledPluginIndexInstallRecords } from "./installed-plugin-index-records.js";

type PluginInstallPreflightResult =
  | { ok: true; action: "install"; installedPath?: string }
  | {
      ok: true;
      action: "reuse";
      installedId: string;
      installedPath?: string;
      installedIntegrity?: string;
      installedAt?: string;
    }
  | {
      ok: false;
      code: "plugin_version_conflict";
      installedPath?: string;
      installedVersion: string;
    };

/** Resolves one installed plugin by its stable ZavorthHub package identity. */
export async function resolveInstalledZavorthHubPlugin(params: { zavorthhubPackage: string }) {
  const records = await loadInstalledPluginIndexInstallRecords();
  const matches = Object.entries(records).filter(
    ([, record]) =>
      (record.zavorthhubPackage ??
        parseZavorthHubPluginSpec(record.spec ?? "")?.name ??
        parseZavorthHubPluginSpec(record.resolvedSpec ?? "")?.name) === params.zavorthhubPackage,
  );
  if (matches.length === 0) {
    return { status: "missing" as const };
  }
  if (matches.length > 1) {
    return {
      status: "ambiguous" as const,
      pluginIds: matches.map(([pluginId]) => pluginId).toSorted(),
    };
  }
  const [pluginId, record] = matches[0]!;
  return {
    status: "found" as const,
    pluginId,
    record,
    installedVersion: record.resolvedVersion ?? record.version,
  };
}

export async function preflightPluginInstall(params: {
  zavorthhubPackage: string;
  expectedVersion: string;
}): Promise<PluginInstallPreflightResult> {
  const records = await loadInstalledPluginIndexInstallRecords();
  const installedEntry = Object.entries(records).find(
    ([, record]) =>
      (record.zavorthhubPackage ?? parseZavorthHubPluginSpec(record.spec ?? "")?.name) ===
      params.zavorthhubPackage,
  );
  const installedId = installedEntry?.[0];
  const installed = installedEntry?.[1];
  const installedVersion = installed?.resolvedVersion ?? installed?.version;
  if (!installedVersion || !installedId) {
    return { ok: true, action: "install" };
  }
  if (installedVersion === params.expectedVersion) {
    return {
      ok: true,
      action: "reuse",
      installedId,
      ...(installed?.installPath ? { installedPath: installed.installPath } : {}),
      ...(installed?.integrity ? { installedIntegrity: installed.integrity } : {}),
      ...(installed?.installedAt ? { installedAt: installed.installedAt } : {}),
    };
  }
  return {
    ok: false,
    code: "plugin_version_conflict",
    ...(installed?.installPath ? { installedPath: installed.installPath } : {}),
    installedVersion,
  };
}
