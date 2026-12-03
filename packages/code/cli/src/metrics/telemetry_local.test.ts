import { describe, expect, it } from "bun:test"
import { persistLocalMetrics } from "./telemetry_local"

describe("persistLocalMetrics", () => {
  it("exposes the metrics subscriber as an effect", () => {
    expect(persistLocalMetrics).toBeDefined()
    expect(typeof persistLocalMetrics).toBe("object")
  })
})
