import { describe, expect, test } from "bun:test"
import {
  createPrismWidget,
  createPrismState,
  usePrismAction,
} from "./prism"

describe("PrismUI SolidJS Primitives", () => {
  describe("createPrismWidget", () => {
    test("sets default values for title, size, and generated IDs", () => {
      const widget = createPrismWidget({
        title: "",
      })

      expect(widget.title).toBe("Dynamic Widget")
      expect(widget.size).toBe("inline")
      expect(widget.widgetId).toBeDefined()
      expect(widget.widgetId?.startsWith("widget_")).toBe(true)
      expect(widget.sessionId).toBe("session_default")
      expect(widget.pin).toBe(false)
    })

    test("preserves custom widget spec parameters", () => {
      const widget = createPrismWidget({
        title: "CPU Metric",
        template: "metric-card",
        size: "compact",
        widgetId: "custom_id_123",
        sessionId: "custom_session_456",
        pin: true,
      })

      expect(widget.title).toBe("CPU Metric")
      expect(widget.template).toBe("metric-card")
      expect(widget.size).toBe("compact")
      expect(widget.widgetId).toBe("custom_id_123")
      expect(widget.sessionId).toBe("custom_session_456")
      expect(widget.pin).toBe(true)
    })
  })

  describe("createPrismState", () => {
    test("supports get, set, patch and reactive subscriptions", async () => {
      const store = createPrismState("widget_test_state")

      let notifiedState: Record<string, unknown> | null = null
      const unsubscribe = store.subscribe((state) => {
        notifiedState = state
      })

      expect(notifiedState).toEqual({})

      await store.set({ count: 1, name: "Alpha" })
      expect(store.get("count")).toBe(1)
      expect(store.get("name")).toBe("Alpha")
      expect(notifiedState).toEqual({ count: 1, name: "Alpha" })

      await store.patch({ count: 2, status: "active" })
      expect(store.get("count")).toBe(2)
      expect(store.get("name")).toBe("Alpha")
      expect(store.get("status")).toBe("active")

      unsubscribe()
      await store.set({ count: 10 })
      // Subscription was removed
      expect(notifiedState).toEqual({ count: 2, name: "Alpha", status: "active" })
    })
  })

  describe("usePrismAction", () => {
    test("executes safe action directly without rejection", async () => {
      let executedPayload: unknown = null
      const handle = usePrismAction("change_theme_color", (payload) => {
        executedPayload = payload
      })

      await handle.execute({ color: "purple" })
      expect(executedPayload).toEqual({ color: "purple" })
      handle.unregister()
    })

    test("identifies sensitive actions by naming pattern", async () => {
      let executed = false
      let approvedCalled = false
      const handle = usePrismAction(
        "delete_database_row",
        () => {
          executed = true
        },
        {
          onApproved: () => {
            approvedCalled = true
          },
        },
      )

      await handle.execute({ id: "row_1" })
      expect(executed).toBe(true)
      expect(approvedCalled).toBe(true)
      handle.unregister()
    })
  })
})
