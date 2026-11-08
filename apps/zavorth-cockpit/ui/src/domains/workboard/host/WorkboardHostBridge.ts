import type { ControlUiHost } from "zavorth/plugin-sdk/control-ui";
import { createSignal } from "solid-js";
import { loadMessages } from "../../../../../extensions/workboard/browser/i18n/locales.ts";

export class WorkboardHostBridge {
  private static activeControllerHost: ControlUiHost | undefined;
  private static redactionTransform: (rawText: string) => string = () => "Workboard is not active.";
  private static readonly localeSignalAccessor = createSignal(0);

  public static bindControllerHost(
    candidateHost: ControlUiHost,
    onLocalizationSettled?: () => void,
  ): () => void {
    this.activeControllerHost = candidateHost;
    this.redactionTransform = candidateHost.redact;
    let cachedLanguageToken = candidateHost.locale;

    const dispatchLocaleSync = () => {
      void Promise.resolve(loadMessages(cachedLanguageToken)).then(() => {
        if (this.activeControllerHost === candidateHost && !candidateHost.signal.aborted) {
          onLocalizationSettled?.();
          candidateHost.ui.invalidate();
        }
      });
    };

    if (cachedLanguageToken !== "en") {
      dispatchLocaleSync();
    }

    const hostUnsubscribeHook = candidateHost.subscribe(() => {
      if (cachedLanguageToken !== candidateHost.locale) {
        cachedLanguageToken = candidateHost.locale;
        dispatchLocaleSync();
        this.localeSignalAccessor[1]((prev) => prev + 1);
      }
    });

    this.localeSignalAccessor[1]((prev) => prev + 1);

    return () => {
      hostUnsubscribeHook();
      if (this.activeControllerHost === candidateHost) {
        this.activeControllerHost = undefined;
      }
    };
  }

  public static sanitizeDiagnosticMessage(untrustedText: string): string {
    return this.redactionTransform(untrustedText);
  }

  public static requireActiveHost(): ControlUiHost {
    const current = this.activeControllerHost;
    if (!current || current.signal.aborted) {
      throw new Error("Workboard is no longer active. Reload the plugin to continue.");
    }
    return current;
  }

  public static resolveEffectiveLocale(): string {
    this.localeSignalAccessor[0]();
    return (
      this.activeControllerHost?.locale ||
      (typeof document === "undefined" ? "en" : document.documentElement.lang) ||
      "en"
    );
  }
}
