import type { JSX } from "@solidjs/web";
import { createMemo, For } from "solid-js";
import panelStyles from "../../../styles/panel-loading-skeleton.css?inline";

export type PanelLoadingSkeletonVariant =
  | "board"
  | "browser"
  | "browser-viewport"
  | "chat"
  | "desktop"
  | "discussion"
  | "document"
  | "file-list"
  | "files"
  | "review"
  | "terminal";

export type SkeletonLineWidth = "short" | "medium" | "long";

class SovereignSkeletonLinePrimitives {
  public static renderLine(width: SkeletonLineWidth = "long"): JSX.Element {
    return <div class={["skeleton line", width]} />;
  }

  public static renderLineStack(widths: readonly SkeletonLineWidth[]): JSX.Element {
    return <For each={widths}>{(w) => this.renderLine(w)}</For>;
  }

  public static renderRowMatrix(rowCount = 5): JSX.Element {
    const rowSequence = Array.from({ length: rowCount }, (_, i) => i);
    return (
      <For each={rowSequence}>
        {(index) => (
          <div class="row">
            <div class="skeleton icon" />
            <div class="copy">
              {this.renderLine(index % 2 === 0 ? "long" : "medium")}
              <div class="skeleton meta" />
            </div>
          </div>
        )}
      </For>
    );
  }

  public static renderWidgetBlock(gridCols: number, gridRows: number, lines: SkeletonLineWidth[]): JSX.Element {
    return (
      <div
        class="widget"
        style={{
          "grid-column": `span ${gridCols}`,
          "grid-row": `span ${gridRows}`,
        }}
      >
        <div class="widget-bar">
          <div class="skeleton icon" />
          {this.renderLine("short")}
        </div>
        <div class="widget-body">
          {this.renderLineStack(lines)}
        </div>
      </div>
    );
  }
}

class SovereignPanelVariantTemplates {
  public static renderBoard(): JSX.Element {
    return (
      <>
        <div class="board-tabs">
          <div class="skeleton tab" />
          <div class="skeleton tab" />
        </div>
        <div class="board-grid">
          {SovereignSkeletonLinePrimitives.renderWidgetBlock(6, 4, ["long", "medium", "short"])}
          {SovereignSkeletonLinePrimitives.renderWidgetBlock(6, 4, ["medium", "long"])}
          {SovereignSkeletonLinePrimitives.renderWidgetBlock(4, 3, ["medium", "short"])}
          {SovereignSkeletonLinePrimitives.renderWidgetBlock(8, 3, ["long", "medium", "long"])}
        </div>
      </>
    );
  }

  public static renderBrowser(): JSX.Element {
    return (
      <>
        <div class="toolbar">
          <div class="skeleton button" />
          <div class="skeleton button" />
          <div class="skeleton address" />
        </div>
        <div class="skeleton viewport" />
      </>
    );
  }

  public static renderBrowserViewport(): JSX.Element {
    return <div class="skeleton viewport" />;
  }

  public static renderChat(): JSX.Element {
    const chatBubblePatterns: SkeletonLineWidth[][] = [
      ["long", "medium"],
      ["medium"],
      ["long", "short"],
    ];

    return (
      <div class="conversation">
        <For each={chatBubblePatterns}>
          {(pattern, bubbleIdx) => (
            <div class={["bubble", { user: bubbleIdx() === 1 }]}>
              <div class="copy">
                {SovereignSkeletonLinePrimitives.renderLineStack(pattern)}
              </div>
            </div>
          )}
        </For>
      </div>
    );
  }

  public static renderDesktop(labelProvider: () => string | undefined): JSX.Element {
    return (
      <div class="desktop-loading">
        <span class="desktop-spinner" aria-hidden="true" />
        <span>{labelProvider()}</span>
      </div>
    );
  }

  public static renderDiscussion(): JSX.Element {
    return (
      <div class="discussion-frame">
        <div class="conversation">
          {SovereignSkeletonLinePrimitives.renderLineStack(["medium", "long", "long", "short"])}
        </div>
      </div>
    );
  }

  public static renderDocument(): JSX.Element {
    return (
      <>
        <div class={["skeleton file-heading", "medium"]} />
        <div class="code">
          {SovereignSkeletonLinePrimitives.renderLineStack(["long", "long", "medium", "long", "short"])}
        </div>
      </>
    );
  }

  public static renderReview(): JSX.Element {
    return (
      <>
        <div class="summary">
          <div class="skeleton pill" />
          <div class="skeleton pill" />
        </div>
        <div class="skeleton file-heading" />
        <div class="code">
          {SovereignSkeletonLinePrimitives.renderLineStack(["long", "long", "medium", "long", "short"])}
        </div>
      </>
    );
  }

  public static renderFileList(): JSX.Element {
    return (
      <div class="rows">
        {SovereignSkeletonLinePrimitives.renderRowMatrix()}
      </div>
    );
  }

  public static renderFiles(): JSX.Element {
    return (
      <>
        <div class="toolbar">
          <div class="skeleton address" />
          <div class="skeleton button" />
        </div>
        <div class="rows">
          {SovereignSkeletonLinePrimitives.renderRowMatrix()}
        </div>
      </>
    );
  }

  public static renderTerminal(): JSX.Element {
    return (
      <>
        <div class="toolbar">
          <div class="skeleton pill" />
          <div class="skeleton pill" />
        </div>
        <div class="terminal">
          {SovereignSkeletonLinePrimitives.renderLineStack(["medium", "long", "short", "long"])}
        </div>
      </>
    );
  }
}

export interface PanelLoadingSkeletonProps {
  variant?: PanelLoadingSkeletonVariant;
  label?: string;
  compact?: boolean;
  overlay?: boolean;
}

export function ZavorthPanelLoadingSkeleton(props: PanelLoadingSkeletonProps): JSX.Element {
  const activeVariant = createMemo(() => props.variant ?? "files");

  const content = createMemo(() => {
    switch (activeVariant()) {
      case "board":
        return SovereignPanelVariantTemplates.renderBoard();
      case "browser":
        return SovereignPanelVariantTemplates.renderBrowser();
      case "browser-viewport":
        return SovereignPanelVariantTemplates.renderBrowserViewport();
      case "chat":
        return SovereignPanelVariantTemplates.renderChat();
      case "desktop":
        return SovereignPanelVariantTemplates.renderDesktop(() => props.label);
      case "discussion":
        return SovereignPanelVariantTemplates.renderDiscussion();
      case "document":
        return SovereignPanelVariantTemplates.renderDocument();
      case "review":
        return SovereignPanelVariantTemplates.renderReview();
      case "file-list":
        return SovereignPanelVariantTemplates.renderFileList();
      case "files":
        return SovereignPanelVariantTemplates.renderFiles();
      case "terminal":
        return SovereignPanelVariantTemplates.renderTerminal();
      default:
        return SovereignPanelVariantTemplates.renderFiles();
    }
  });

  return (
    <zavorth-panel-loading-skeleton
      role="status"
      aria-busy="true"
      data-panel-skeleton={activeVariant()}
      aria-label={props.label}
      compact={props.compact ? "" : undefined}
      overlay={props.overlay ? "" : undefined}
    >
      <style>{panelStyles}</style>
      <div class="panel-loading-content">{content()}</div>
    </zavorth-panel-loading-skeleton>
  );
}
