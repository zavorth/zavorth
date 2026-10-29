import { describe, expect, test } from "bun:test";
import { createPrismWidget, usePrismWidget, usePrismState, usePrismAction } from "../primitives/prism.ts";

describe("DashboardSurface integration with PrismUI primitives", () => {
  test("createPrismWidget creates widget spec with pin flag", () => {
    const widget = createPrismWidget({
      title: "CPU Monitor",
      template: "metric-card",
      report: { value: 84.2 },
      pin: true,
    });
    expect(widget.pin).toBe(true);
    expect(widget.title).toBe("CPU Monitor");
    expect(widget.template).toBe("metric-card");
  });

  test("createPrismWidget defaults pin to false", () => {
    const widget = createPrismWidget({
      title: "Test",
      template: "metric-card",
    });
    expect(widget.pin).toBe(false);
  });

  test("usePrismWidget returns reactive widget with pin toggle", () => {
    const { widget, pin, togglePin } = usePrismWidget({
      title: "Test Widget",
      template: "metric-card",
      report: { value: 42 },
    });
    expect(pin()).toBe(false);
    togglePin();
    expect(pin()).toBe(true);
  });

  test("usePrismState returns reactive state store", async () => {
    const { state, setState, patchState } = usePrismState("test_widget_123");
    expect(state()).toEqual({});
    await setState({ count: 1, name: "Alpha" });
    expect(state()).toEqual({ count: 1, name: "Alpha" });
    await patchState({ count: 2 });
    expect(state()).toEqual({ count: 2, name: "Alpha" });
  });

  test("usePrismAction registers safe action handler", async () => {
    let executed = false;
    const handle = usePrismAction("change_theme_color", () => {
      executed = true;
    });
    await handle.execute({ color: "purple" });
    expect(executed).toBe(true);
    handle.unregister();
  });

  test("usePrismAction identifies sensitive actions by naming pattern", async () => {
    let executed = false;
    let approvedCalled = false;
    const handle = usePrismAction(
      "delete_database_row",
      () => {
        executed = true;
      },
      {
        onApproved: () => {
          approvedCalled = true;
        },
      },
    );
    await handle.execute({ id: "row_1" });
    expect(executed).toBe(true);
    expect(approvedCalled).toBe(true);
    handle.unregister();
  });
});
