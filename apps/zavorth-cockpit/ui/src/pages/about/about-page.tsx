import { createMemo, createSignal } from "solid-js";
import { CONTROL_UI_BUILD_INFO } from "../../build-info.ts";
import { SettingsPageHeader } from "../../components/solid/settings-ui.tsx";
import { SettingsWorkspace } from "../../components/solid/settings-workspace.tsx";
import { projectGateway } from "../../lib/reactive/application.ts";
import { useApplication } from "../../lib/reactive/context.ts";
import { t } from "../../lib/reactive/i18n.ts";
import { createTimeout } from "../../lib/reactive/timers.ts";
import { AboutView } from "./view.tsx";

declare module "@solidjs/web" {
  namespace JSX {
    interface IntrinsicElements {
      "zavorth-about-page": HTMLAttributes<HTMLElement>;
    }
  }
}

// Mirrors about-zavorthd-wave so the next poke can replay the settled animation.
const ZAVORTHD_WAVE_MS = 1400;

export function AboutPage() {
  const context = useApplication();
  const gateway = createMemo(() => projectGateway(context.gateway));
  const [zavorthdWaving, setZavorthdWaving] = createSignal(false);
  const waveReset = createTimeout(() => setZavorthdWaving(false), ZAVORTHD_WAVE_MS);

  function pokeZavorthd() {
    if (zavorthdWaving()) {
      return;
    }
    setZavorthdWaving(true);
    waveReset.schedule();
  }

  // The connected Gateway reports its own startup-bound identity; never infer it from this UI build.
  const gatewayBuild = createMemo(() => {
    const server = gateway().read().snapshot.hello?.server;
    return {
      version: server?.version?.trim() || null,
      commit: server?.commit ?? null,
      builtAt: server?.builtAt ?? null,
    };
  });

  return (
    <zavorth-about-page>
      <SettingsPageHeader title={t("tabs.about")} />
      <SettingsWorkspace>
        <AboutView
          buildInfo={CONTROL_UI_BUILD_INFO}
          gateway={gatewayBuild()}
          zavorthdWaving={zavorthdWaving()}
          onPokeZavorthd={pokeZavorthd}
        />
      </SettingsWorkspace>
    </zavorth-about-page>
  );
}
