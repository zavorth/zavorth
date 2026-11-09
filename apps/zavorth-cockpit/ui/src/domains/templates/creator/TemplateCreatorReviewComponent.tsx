import { createMemo, Errored, lazy, Loading, onSettled, Show } from "solid-js";
import type { ApplicationContext } from "../../../app/context.ts";
import { InlineAlert } from "../../../components/solid/inline-alert.tsx";
import { formatUiError } from "../../../lib/format-error.ts";
import { t } from "../../../lib/reactive/i18n.ts";
import { projectOwner } from "../../../lib/reactive/projection.ts";
import "../../../styles/template-creator.css";
import { templateCreatorOwner, type TemplateCreator } from "./TemplateCreatorPublicationService.ts";

const CreatorReviewViewLazy = lazy(() => import("./TemplateCreatorReviewViewComponent.tsx"), {
  export: "TemplateCreatorReviewView",
});

function ActiveTemplateCreatorReview(props: {
  context: ApplicationContext;
  flow: TemplateCreator;
}) {
  const currentProjectionMemo = createMemo(() => {
    const activeFlow = props.flow;
    return { flow: activeFlow, view: projectOwner(activeFlow, (owner) => owner) };
  });

  const activeFlowAccessor = () => currentProjectionMemo().flow;
  const activeViewAccessor = () => currentProjectionMemo().view;

  onSettled(() => {
    const routerContext = props.context;
    const activeOwner = props.flow;
    const initialPathname = routerContext.router.getState().location.pathname;
    return routerContext.router.subscribe(() => {
      if (routerContext.router.getState().location.pathname !== initialPathname) {
        activeOwner.retirePresentation();
      }
    });
  });

  const isReviewActive = () => {
    const st = activeViewAccessor().read();
    return (
      (st.modalOpen && st.review) ||
      (!st.modalOpen &&
        !st.publication &&
        (st.review || (st.hasActiveDraft && st.error)))
    );
  };

  return (
    <Show when={isReviewActive()}>
      <Errored
        fallback={(err, retry) => (
          <InlineAlert tone="danger" role="alert">
            {formatUiError(err())}
            <button class="btn btn--sm" onClick={retry}>
              {t("common.retry")}
            </button>
          </InlineAlert>
        )}
      >
        <Loading fallback={<p role="status">{t("common.loading")}</p>}>
          <CreatorReviewViewLazy flow={activeFlowAccessor()} view={activeViewAccessor()} />
        </Loading>
      </Errored>
    </Show>
  );
}

export function TemplateCreatorReview(props: { context: ApplicationContext }) {
  const ownerFlowMemo = createMemo(() =>
    projectOwner(templateCreatorOwner(props.context), (owner) => owner.flow),
  );

  return (
    <Show when={ownerFlowMemo().read()} keyed>
      {(activeFlow) => <ActiveTemplateCreatorReview context={props.context} flow={activeFlow} />}
    </Show>
  );
}
