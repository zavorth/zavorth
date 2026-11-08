import type { JSX as WebJSX } from "@solidjs/web";
import * as ToastDomainModule from "../../../../../ui/src/domains/workboard/components/ZavorthWorkboardToast.tsx";

export type ToastTone = ToastDomainModule.SovereignToastTone;
export type WorkboardToastProps = ToastDomainModule.SovereignToastProps;

export const WorkboardToast = (props: ToastDomainModule.SovereignToastProps): WebJSX.Element =>
  ToastDomainModule.ZavorthWorkboardToast(props);

export const WorkboardErrorToast = (props: { owner: object; error: string | null | undefined; hidden?: boolean }): WebJSX.Element =>
  ToastDomainModule.ZavorthWorkboardErrorToast(props);
