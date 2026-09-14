import crypto from "crypto";
import fs from "fs";
import path from "path";
import { getCliToolsConfigDir } from "./cliToolsRegistry";
import { logger } from "../../utils/logger";

/**
 * Integrity pins: a recorded sha256 of each confirmed binary. Confirming a
 * tool pins its current bytes; every later use re-verifies, and any drift
 * (legit update or silent substitution) forces mandatory re-verification.
 * Pins live in a sidecar document so the registry schema stays untouched.
 */

export type IntegrityPinStatus = "ok" | "changed" | "missing-pin" | "unreadable" | "unsafe-path";

export type IntegrityPin = {
  toolId: string;
  commandPath: string;
  realpath: string;
  sha256: string;
  algorithm: "sha256";
  sizeBytes: number;
  pinnedAt: string;
  source: "operator-confirmation";
};

type IntegrityDocument = { version: 1; pins: Record<string, IntegrityPin> };

function integrityFile(): string {
  return path.join(getCliToolsConfigDir(), "integrity.json");
}

function readDocument(): IntegrityDocument {
  try {
    const parsed = JSON.parse(fs.readFileSync(integrityFile(), "utf8")) as IntegrityDocument;
    if (parsed && parsed.version === 1 && parsed.pins && typeof parsed.pins === "object") {
      return parsed;
    }
  } catch (error: unknown) {
    logger.warn("[Zavorth CLI Integrity] read failed", error);
  }
  return { version: 1, pins: {} };
}

function writeDocument(document: IntegrityDocument): boolean {
  try {
    fs.mkdirSync(path.dirname(integrityFile()), { recursive: true });
    const tmp = `${integrityFile()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    fs.renameSync(tmp, integrityFile());
    return true;
  } catch (error: unknown) {
    logger.warn("[Zavorth CLI Integrity] write failed", error);
    return false;
  }
}

export function readIntegrityPin(toolId: string): IntegrityPin | null {
  return readDocument().pins[String(toolId || "").trim().toLowerCase()] || null;
}

export function listIntegrityPins(): IntegrityPin[] {
  return Object.values(readDocument().pins);
}

export function hashFileSha256(target: string): string | null {
  try {
    const digest = crypto.createHash("sha256");
    digest.update(fs.readFileSync(target));
    return digest.digest("hex");
  } catch (error: unknown) {
    logger.warn("[Zavorth CLI Integrity] hash failed", error);
    return null;
  }
}

export function recordIntegrityPin(toolId: string, commandPath: string): IntegrityPin | null {
  const normalized = String(commandPath || "").trim();
  if (!normalized) return null;
  let realpath: string;
  let stat: fs.Stats;
  try {
    realpath = fs.realpathSync(normalized);
    stat = fs.statSync(realpath);
    if (!stat.isFile()) return null;
  } catch (error: unknown) {
    logger.warn("[Zavorth CLI Integrity] pin target unreadable", error);
    return null;
  }
  const sha256 = hashFileSha256(realpath);
  if (!sha256) return null;

  const pin: IntegrityPin = {
    toolId,
    commandPath: normalized,
    realpath,
    sha256,
    algorithm: "sha256",
    sizeBytes: stat.size,
    pinnedAt: new Date().toISOString(),
    source: "operator-confirmation",
  };
  const document = readDocument();
  document.pins[toolId] = pin;
  return writeDocument(document) ? pin : null;
}

export function verifyIntegrityPin(
  toolId: string,
  commandPath: string,
): { status: IntegrityPinStatus; expected: string | null; actual: string | null } {  const normalized = String(commandPath || "").trim();
  if (!normalized) {
    return { status: "unsafe-path", expected: null, actual: null };
  }
  const document = readDocument();
  const pin = document.pins[toolId];
  if (!pin) return { status: "missing-pin", expected: null, actual: null };

  let realpath: string;
  try {
    realpath = fs.realpathSync(normalized);
    const stat = fs.statSync(realpath);
    if (!stat.isFile()) return { status: "unreadable", expected: pin.sha256, actual: null };
  } catch (error: unknown) {
    logger.warn("[Zavorth CLI Integrity] verify target unreadable", error);
    return { status: "unreadable", expected: pin.sha256, actual: null };
  }
  const actual = hashFileSha256(realpath);
  if (!actual) return { status: "unreadable", expected: pin.sha256, actual: null };
  if (actual !== pin.sha256) {
    return { status: "changed", expected: pin.sha256, actual };
  }
  return { status: "ok", expected: pin.sha256, actual };
}
