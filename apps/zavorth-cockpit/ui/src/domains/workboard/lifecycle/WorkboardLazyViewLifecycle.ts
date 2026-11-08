import type { ControlUiView } from "zavorth/plugin-sdk/control-ui";
import { t } from "../../../../../extensions/workboard/browser/i18n/index.ts";

export class WorkboardLazyViewLifecycle {
  public static instantiateLazyView(viewModuleImporter: () => Promise<ControlUiView>): ControlUiView {
    return (hostElement, initialRenderContext) => {
      let currentRenderContext = initialRenderContext;
      let resolvedViewFactory: ControlUiView | undefined;
      let activeViewInstanceHandle: ReturnType<ControlUiView>;
      let isFetchInProgress = false;
      let isDomMounted = false;
      let isDisposedSession = false;
      let caughtModuleException: { error: unknown } | undefined;
      let pendingFocusRequest = false;
      let placeholderContainerNode: HTMLDivElement | undefined;

      const isExecutionContextAlive = () => !isDisposedSession && !currentRenderContext.signal.aborted;

      const triggerViewFocus = () => {
        activeViewInstanceHandle?.focus?.();
      };

      const synchronizeState = () => {
        if (!isExecutionContextAlive()) {
          return;
        }
        if (caughtModuleException) {
          throw caughtModuleException.error;
        }
        if (isDomMounted) {
          activeViewInstanceHandle?.update?.(currentRenderContext);
        } else if (currentRenderContext.presented) {
          if (resolvedViewFactory) {
            placeholderContainerNode?.remove();
            placeholderContainerNode = undefined;
            activeViewInstanceHandle = resolvedViewFactory(hostElement, currentRenderContext);
            isDomMounted = true;
            if (pendingFocusRequest) {
              triggerViewFocus();
            }
          } else {
            if (!placeholderContainerNode) {
              placeholderContainerNode = document.createElement("div");
              placeholderContainerNode.setAttribute("role", "status");
              hostElement.append(placeholderContainerNode);
            }
            placeholderContainerNode.textContent = t("workboard.widget.loading");
            if (!isFetchInProgress) {
              isFetchInProgress = true;
              void viewModuleImporter().then(
                (loadedView) => {
                  if (isExecutionContextAlive()) {
                    resolvedViewFactory = loadedView;
                    currentRenderContext.host.ui.invalidate();
                  }
                },
                (importFailure: unknown) => {
                  if (isExecutionContextAlive()) {
                    caughtModuleException = { error: new Error(t("workboard.pageLoadFailed"), { cause: importFailure }) };
                    currentRenderContext.host.ui.invalidate();
                  }
                },
              );
            }
          }
        }
      };

      synchronizeState();

      return {
        update(nextContext) {
          currentRenderContext = nextContext;
          if (!currentRenderContext.presented) {
            pendingFocusRequest = false;
          }
          synchronizeState();
        },
        focus() {
          if (isExecutionContextAlive() && currentRenderContext.presented) {
            pendingFocusRequest = true;
            if (isDomMounted) {
              triggerViewFocus();
            }
          }
        },
        dispose() {
          if (isDisposedSession) {
            return;
          }
          isDisposedSession = true;
          activeViewInstanceHandle?.dispose?.();
          placeholderContainerNode?.remove();
          placeholderContainerNode = undefined;
        },
      };
    };
  }
}
