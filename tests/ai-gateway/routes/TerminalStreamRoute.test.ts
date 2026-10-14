import { NextRequest } from "next/server";
import { GET as streamGet } from "../../../src/ai-gateway/app/api/system/terminal/stream/route.js";
import { POST as inputPost } from "../../../src/ai-gateway/app/api/system/terminal/input/route.js";
import { PtySessionService } from "../../../src/domain/surface/infrastructure/terminal/PtySessionService.js";

jest.mock("node-pty", () => ({
  spawn: jest.fn().mockImplementation(() => ({
    onData: jest.fn(),
    onExit: jest.fn(),
    kill: jest.fn(),
    write: jest.fn(),
    resize: jest.fn(),
  })),
}));

let authAllowed = true;
jest.mock("@/lib/api/requireManagementAuth", () => ({
  requireManagementAuth: async () => {
    if (!authAllowed) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
    }
    return null;
  },
  requireStrictManagementAuth: async () => null,
}));

describe("Terminal SSE Stream & Input Routes", () => {
  const testSessionId = "unit_test_pty_session";
  const ptySessionService = PtySessionService.getInstance();

  beforeEach(() => {
    authAllowed = true;
  });

  afterEach(async () => {
    try {
      await ptySessionService.terminateSession(testSessionId, "operator");
    } catch {
      // ignore teardown error
    }
  });

  describe("Auth Protection", () => {
    it("returns 401 when unauthorized on GET stream", async () => {
      authAllowed = false;
      const request = new NextRequest(`http://127.0.0.1:3000/api/system/terminal/stream?sessionId=${testSessionId}`);
      const response = await streamGet(request);
      expect(response.status).toBe(401);
    });

    it("returns 401 when unauthorized on POST input", async () => {
      authAllowed = false;
      const request = new NextRequest("http://127.0.0.1:3000/api/system/terminal/input", {
        method: "POST",
        body: JSON.stringify({ sessionId: testSessionId, action: "data", data: "ls\r" }),
      });
      const response = await inputPost(request);
      expect(response.status).toBe(401);
    });
  });

  describe("GET /api/system/terminal/stream", () => {
    it("returns SSE stream headers and valid response", async () => {
      const request = new NextRequest(`http://127.0.0.1:3000/api/system/terminal/stream?sessionId=${testSessionId}`);
      const response = await streamGet(request);

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/event-stream");
      expect(response.headers.get("cache-control")).toContain("no-cache");
      expect(response.body).toBeDefined();
    });

    it("subscribes and dispatches real-time output chunks", async () => {
      await ptySessionService.ensureInteractiveSession({ sessionId: testSessionId });
      let receivedChunk: string | null = null;
      const unsubscribe = ptySessionService.subscribeOutput(testSessionId, (chunk) => {
        receivedChunk = chunk.chunk;
      });

      // Dispatch test output via registered listeners
      const listeners = (ptySessionService as unknown as { sessionListeners: Map<string, Set<(c: unknown) => void>> }).sessionListeners;
      const set = listeners.get(testSessionId);
      expect(set).toBeDefined();
      set?.forEach((l) => l({ sessionId: testSessionId, seq: 1, chunk: "test-output-echo", truncated: false }));

      expect(receivedChunk).toBe("test-output-echo");
      unsubscribe();
    });
  });

  describe("POST /api/system/terminal/input", () => {
    it("rejects request missing sessionId", async () => {
      const request = new NextRequest("http://127.0.0.1:3000/api/system/terminal/input", {
        method: "POST",
        body: JSON.stringify({}),
      });
      const response = await inputPost(request);
      expect(response.status).toBe(400);
      const json = await response.json();
      expect(json.ok).toBe(false);
      expect(json.error).toBe("Missing sessionId");
    });

    it("processes keystroke data submission", async () => {
      await ptySessionService.ensureInteractiveSession({ sessionId: testSessionId });

      const request = new NextRequest("http://127.0.0.1:3000/api/system/terminal/input", {
        method: "POST",
        body: JSON.stringify({
          sessionId: testSessionId,
          data: "dir\r",
        }),
      });
      const response = await inputPost(request);
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.ok).toBe(true);
    });

    it("processes resize action", async () => {
      await ptySessionService.ensureInteractiveSession({ sessionId: testSessionId });

      const request = new NextRequest("http://127.0.0.1:3000/api/system/terminal/input", {
        method: "POST",
        body: JSON.stringify({
          sessionId: testSessionId,
          action: "resize",
          cols: 120,
          rows: 40,
        }),
      });
      const response = await inputPost(request);
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.ok).toBe(true);
    });

    it("processes terminate action", async () => {
      await ptySessionService.ensureInteractiveSession({ sessionId: testSessionId });

      const request = new NextRequest("http://127.0.0.1:3000/api/system/terminal/input", {
        method: "POST",
        body: JSON.stringify({
          sessionId: testSessionId,
          action: "terminate",
        }),
      });
      const response = await inputPost(request);
      expect(response.status).toBe(200);
      const json = await response.json();
      expect(json.ok).toBe(true);
      const entry = ptySessionService.getRegistryEntry(testSessionId);
      expect(!entry || entry.status === "terminated").toBe(true);
    });
  });
});
