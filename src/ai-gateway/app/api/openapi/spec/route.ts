
/**
 * API: OpenAPI Spec
 * GET — returns the parsed openapi.yaml as structured JSON catalog
 */

import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import yaml from "js-yaml";
import { logger } from '@/shared/utils/logger';
import { asErrorLike } from '../../../../../utils/errorLike.js';

let cachedSpec: { data: unknown; mtime: number } | null = null;

interface OpenApiCatalog {
  info: unknown;
  servers: unknown[];
  tags: unknown[];
  endpoints: unknown[];
  schemas: string[];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export async function GET() {
  try {
    // Try multiple locations for the spec file
    const candidates = [
      path.join(process.cwd(), "docs", "openapi.yaml"),
      path.join(process.cwd(), "app", "docs", "openapi.yaml"),
    ];

    let specPath = "";
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        specPath = p;
        break;
      }
    }

    if (!specPath) {
      return NextResponse.json({ error: "openapi.yaml not found" }, { status: 404 });
    }

    const stat = fs.statSync(specPath);
    const mtime = stat.mtimeMs;

    // Use cache if file hasn't changed
    if (cachedSpec && cachedSpec.mtime === mtime) {
      return NextResponse.json(cachedSpec.data);
    }

    const content = fs.readFileSync(specPath, "utf-8");
    const raw: unknown = yaml.load(content);

    // Build a structured catalog
    const rawRecord = asRecord(raw);
    const components = asRecord(rawRecord.components);
    const schemas = asRecord(components.schemas);

    const catalog: OpenApiCatalog = {
      info: rawRecord.info ?? {},
      servers: Array.isArray(rawRecord.servers) ? rawRecord.servers : [],
      tags: Array.isArray(rawRecord.tags) ? rawRecord.tags : [],
      endpoints: [],
      schemas: Object.keys(schemas),
    };

    // Parse paths into flat endpoint list
    const paths = asRecord(rawRecord.paths);
    for (const [pathStr, methods] of Object.entries(paths)) {
      const methodRecord = asRecord(methods);
      if (Object.keys(methodRecord).length === 0) continue;
      for (const [method, specValue] of Object.entries(methodRecord)) {
        const spec = asRecord(specValue);
        if (["get", "post", "put", "patch", "delete"].includes(method) && Object.keys(spec).length > 0) {
          catalog.endpoints.push({
            method: method.toUpperCase(),
            path: pathStr,
            tags: Array.isArray(spec.tags) ? spec.tags : [],
            summary: spec.summary || "",
            description: spec.description || "",
            security: Boolean(spec.security),
            parameters: spec.parameters || [],
            requestBody: Boolean(spec.requestBody),
            responses: Object.keys(asRecord(spec.responses)),
          });
        }
      }
    }

    cachedSpec = { data: catalog, mtime };

    return NextResponse.json(catalog);
  } catch (error: unknown) {
    const err = asErrorLike(error);
    logger.warn('[route] cache operation failed', error);
    return NextResponse.json(
      { error: err.message || "Failed to parse OpenAPI spec" },
      { status: 500 }
    );
  }
}
