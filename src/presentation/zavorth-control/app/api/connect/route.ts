import { PhysicalAdapterRegistry } from "../../../../../shared/runtime/capability/packs/office/PhysicalAdapterRegistry.js";
import { LiveImapSmtpMailboxAdapter } from "../../../../../shared/runtime/capability/packs/office/adapters/LiveImapSmtpMailboxAdapter.js";
import { LiveCaldavCalendarAdapter } from "../../../../../shared/runtime/capability/packs/office/adapters/LiveCaldavCalendarAdapter.js";
import { requireManagementAuth } from "@/lib/api/requireManagementAuth";

type ConnectTarget = "email" | "calendar" | "whatsapp";

interface ConnectRequestBody {
  imapHost?: string;
  imapPort?: number;
  smtpHost?: string;
  smtpPort?: number;
  username?: string;
  user?: string;
  password?: string;
  caldavUrl?: string;
  authDir?: string;
}

interface ConnectResultPayload {
  ok: boolean;
  target: ConnectTarget;
  status: string;
  detail?: string;
  qr?: string;
}

const VALID_TARGETS: readonly ConnectTarget[] = ["email", "calendar", "whatsapp"];

function parseTarget(raw: string | null): ConnectTarget | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  return (VALID_TARGETS as readonly string[]).includes(normalized) ? (normalized as ConnectTarget) : null;
}

async function probeAndPersistEmail(body: ConnectRequestBody): Promise<ConnectResultPayload> {
  const imapHost = (body.imapHost || "").trim();
  const imapPort = Number(body.imapPort ?? 993);
  const smtpHost = (body.smtpHost || imapHost).trim();
  const smtpPort = Number(body.smtpPort ?? 465);
  const username = (body.username || body.user || "").trim();
  const password = body.password || "";

  if (!imapHost || !username) {
    return { ok: false, target: "email", status: "unconfigured", detail: "imapHost and username are required" };
  }

  const adapter = new LiveImapSmtpMailboxAdapter({ imapHost, imapPort, smtpHost, smtpPort, username, password });
  const probe = await adapter.testConnection();

  if (probe.imapOk && probe.smtpOk) {
    PhysicalAdapterRegistry.getInstance().register("primary-email", "email", {
      imapHost,
      imapPort,
      smtpHost,
      smtpPort,
      username,
      password,
    });
    return { ok: true, target: "email", status: "connected", detail: `latencyMs=${probe.latencyMs}` };
  }

  return {
    ok: false,
    target: "email",
    status: "failed",
    detail: probe.error || `imapOk=${probe.imapOk} smtpOk=${probe.smtpOk}`,
  };
}

async function probeAndPersistCalendar(body: ConnectRequestBody): Promise<ConnectResultPayload> {
  const caldavUrl = (body.caldavUrl || "").trim();
  const username = (body.username || body.user || "").trim();
  const password = body.password || "";

  if (!caldavUrl || !username) {
    return { ok: false, target: "calendar", status: "unconfigured", detail: "caldavUrl and username are required" };
  }

  const adapter = new LiveCaldavCalendarAdapter({ caldavUrl, username, password });
  const probe = await adapter.testConnection();

  if (probe.ok) {
    PhysicalAdapterRegistry.getInstance().register("primary-calendar", "calendar", {
      caldavUrl,
      username,
      password,
    });
    return { ok: true, target: "calendar", status: "connected", detail: `calendars=${probe.calendarCount}` };
  }

  return { ok: false, target: "calendar", status: "failed", detail: probe.error || "probe failed" };
}

async function registerWhatsApp(body: ConnectRequestBody): Promise<ConnectResultPayload> {
  const authDir = (body.authDir || "data/baileys-auth").trim();
  PhysicalAdapterRegistry.getInstance().register("primary-whatsapp", "whatsapp", {
    authDir,
    printQrInTerminal: false,
  });
  const started = await PhysicalAdapterRegistry.getInstance().startAdapter("primary-whatsapp");
  return {
    ok: true,
    target: "whatsapp",
    status: started ? "pairing" : "error",
    detail: started
      ? "Native client started; scan QR via status endpoint or daemon logs"
      : "Failed to start native client",
  };
}

export async function GET(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const target = parseTarget(searchParams.get("target"));
  const status = PhysicalAdapterRegistry.getInstance().status();

  if (target) {
    const entry = status.find((s) => s.type === target);
    return Response.json(entry ?? { target, status: "unconfigured", live: false });
  }

  return Response.json({ adapters: status });
}

export async function POST(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const target = parseTarget(searchParams.get("target") ?? searchParams.get("type"));
  if (!target) {
    return Response.json(
      { ok: false, error: "target query parameter required (email|calendar|whatsapp)" },
      { status: 400 },
    );
  }

  let body: ConnectRequestBody;
  try {
    body = (await request.json()) as ConnectRequestBody;
  } catch {
    return Response.json({ ok: false, error: "invalid JSON body" }, { status: 400 });
  }

  const result =
    target === "email"
      ? await probeAndPersistEmail(body)
      : target === "calendar"
        ? await probeAndPersistCalendar(body)
        : await registerWhatsApp(body);

  return Response.json(result, { status: result.ok ? 200 : 422 });
}

export async function DELETE(request: Request) {
  const authError = await requireManagementAuth(request);
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const target = parseTarget(searchParams.get("target"));
  if (!target) {
    return Response.json({ ok: false, error: "target query parameter required" }, { status: 400 });
  }

  const registry = PhysicalAdapterRegistry.getInstance();
  const entry = registry.list().find((e) => e.type === target);
  if (!entry) {
    return Response.json({ ok: false, error: "adapter not registered" }, { status: 404 });
  }

  await registry.stopAdapter(entry.id);
  registry.unregister(entry.id);
  return Response.json({ ok: true, target, status: "removed" });
}
