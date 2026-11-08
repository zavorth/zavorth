import type { ControlUiView as ViewProtocol } from "zavorth/plugin-sdk/control-ui";
import * as LazyViewDomain from "../../../../../ui/src/domains/workboard/lifecycle/WorkboardLazyViewLifecycle.ts";

export const createLazyWorkboardPage = (importer: () => Promise<ViewProtocol>): ViewProtocol =>
  LazyViewDomain.WorkboardLazyViewLifecycle.instantiateLazyView(importer);
