import { afterEach, expect, it, vi } from "vitest";
import { zavorthIdDocumentConfig } from "./zavorth-id-document.ts";

const enabled = "data-zavorth-id-enabled";
const base = "data-zavorth-control-ui-base-path";
afterEach(() => {
  document.documentElement.removeAttribute(enabled);
  document.documentElement.removeAttribute(base);
  vi.restoreAllMocks();
});

it.each([null, "false", "true", "TRUE", "1"])(
  "uses only an explicit public opt-in: %s",
  (value) => {
    const fetch = vi.spyOn(globalThis, "fetch");
    document.documentElement.setAttribute(base, "/zavorth");
    if (value !== null) {
      document.documentElement.setAttribute(enabled, value);
    }
    expect(zavorthIdDocumentConfig()).toEqual(value === "true" ? { basePath: "/zavorth" } : null);
    expect(fetch).not.toHaveBeenCalled();
  },
);

it("requires the serving Gateway's base path even when opted in", () => {
  document.documentElement.setAttribute(enabled, "true");
  expect(zavorthIdDocumentConfig()).toBeNull();
});
