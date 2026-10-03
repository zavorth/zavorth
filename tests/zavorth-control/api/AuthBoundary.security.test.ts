import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";


const repoRoot = join(__dirname, "..", "..", "..");
const apiRoot = join(repoRoot, "src", "ai-gateway", "app", "api");

function readApiRouteSource(relativePath: string): string {
  // Follow re-export indirections (both `export { x } from` and M7 forwarder
  // `export * from`) so forwarder barrels cannot shield the real route from
  // the auth scan.
  const visited = new Set<string>();
  let filePath = join(apiRoot, ...relativePath.split("/"));
  while (existsSync(filePath) && !visited.has(filePath)) {
    visited.add(filePath);
    const source = readFileSync(filePath, "utf8");
    const reexport = source.match(/^\s*export\s*\{[^}]*\}\s*from\s*['"]([^'"]+)['"];\s*$/)
      ?? source.match(/^\s*export\s*\*\s*from\s*['"]([^'"]+)['"];\s*$/);
    if (!reexport) {
      return source;
    }
    let targetPath = resolve(dirname(filePath), reexport[1]);
    if (!existsSync(targetPath)) {
      const swapped = targetPath.replace(/\.js$/, ".ts");
      if (existsSync(swapped)) {
        targetPath = swapped;
      }
    }
    if (!existsSync(targetPath) && reexport[1].includes(".js")) {
      const swappedTs = targetPath.replace(/\.js$/, ".ts");
      if (existsSync(swappedTs)) {
        targetPath = swappedTs;
      }
    }
    filePath = targetPath;
  }
  return existsSync(filePath) ? readFileSync(filePath, "utf8") : "";
}

// Routes that currently exist under the ai-gateway control surface and must stay authenticated.
const sensitiveRoutes = [
  "settings/import-json/route.ts",
  "settings/export-json/route.ts",
  "gateway-control/route.ts",
  "auth/ticket/route.ts",
  "developer-workspace/route.ts",
];

describe("Zavorth Control API auth boundary", () => {
  it("keeps sensitive API routes behind management auth", () => {
    const existing = sensitiveRoutes.filter((routeId) =>
      existsSync(join(apiRoot, ...routeId.split("/"))),
    );
    expect(existing.length).toBeGreaterThan(0);

    const missingAuth = existing.filter((routeId) => {
      const source = readApiRouteSource(routeId);
      return !source.includes("requireManagementAuth")
        && !source.includes("requireStrictManagementAuth");
    });

    expect(missingAuth).toEqual([]);
  });

  it("protects the WebSocket ticket issuer before it returns ticket material", () => {
    const ticketRoute = join(apiRoot, "auth", "ticket", "route.ts");
    expect(existsSync(ticketRoute)).toBe(true);
    const source = readFileSync(ticketRoute, "utf8");
    const authIndex = source.indexOf("requireManagementAuth");
    const responseIndex = source.indexOf("NextResponse.json");
    expect(authIndex).toBeGreaterThanOrEqual(0);
    expect(responseIndex).toBeGreaterThan(authIndex);
  });
});
