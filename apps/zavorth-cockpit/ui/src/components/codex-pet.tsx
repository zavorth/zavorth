import { Portal } from "@solidjs/web";
import { Errored, lazy, Loading, onSettled, Show } from "solid-js";
import { t } from "../i18n/index.ts";
import { projectOwner } from "../lib/reactive/projection.ts";
import { defineSolidBridge } from "../lib/solid-bridge.ts";
import type { CodexPetProps } from "./codex-pet-contract.ts";
import { CodexPetOwner } from "./codex-pet-owner.ts";
import { CodexPetScene } from "./codex-pet-scene-view.tsx";
import { LazyViewError } from "./solid/lazy-view-error.tsx";

const CodexPetDismissMenu = lazy(() => import("./codex-pet-dismiss-menu.tsx"), {
  export: "CodexPetDismissMenu",
});

// A bridge remount retires the view, not the host's once-per-load visitor history.
const pets = new WeakMap<HTMLElement, CodexPetOwner>();
const inputUpdates = new WeakMap<HTMLElement, () => void>();

export const CodexPet = defineSolidBridge<CodexPetProps>(
  "zavorth-codex-pet",
  (props, host) => {
    const pet =
      pets.get(host) ?? new CodexPetOwner(host, () => (host.visitsEnabled = false), props);
    pets.set(host, pet);
    const state = projectOwner(pet, (owner) => owner.snapshot()).read;
    onSettled(() => {
      let active = true;
      let pending = false;
      // Native setters arrive separately; reconcile their complete settled snapshot.
      inputUpdates.set(host, () => {
        if (pending) {
          return;
        }
        pending = true;
        onSettled(() => {
          pending = false;
          if (active) {
            pet.update({ ...props });
          }
        });
      });
      pet.connect();
      pet.update({ ...props });
      return () => {
        active = false;
        inputUpdates.delete(host);
        pet.dispose();
      };
    });
    return (
      <>
        <CodexPetScene scene={state().scene} />
        <Show when={state().menuPosition}>
          {(menuPosition) => (
            <Errored
              fallback={(error, reset) => (
                <Portal>
                  <div
                    class="codex-pet-dismiss-menu"
                    style={{
                      position: "fixed",
                      right: "1rem",
                      bottom: "1rem",
                      width: "min(320px, calc(100vw - 2rem))",
                      "z-index": "var(--z-dropdown)",
                    }}
                  >
                    <LazyViewError
                      error={error()}
                      subtitle={t("quickSettings.appearance.codexVisits")}
                      onRetry={() => reset()}
                      onClose={() => pet.closeMenu()}
                      inline
                    />
                  </div>
                </Portal>
              )}
            >
              <Loading>
                <CodexPetDismissMenu
                  position={menuPosition()}
                  onDismiss={(permanently) => pet.dismiss(permanently)}
                  onClose={() => pet.closeMenu()}
                />
              </Loading>
            </Errored>
          )}
        </Show>
      </>
    );
  },
  {
    propertyChanged: (host) => inputUpdates.get(host)?.(),
    properties: {
      composerElements: { default: undefined, attribute: false },
      seed: { default: 0, attribute: false },
      mode: { default: "idle", attribute: false },
      visitsEnabled: { default: true, attribute: false },
      residentEnabled: { default: true, attribute: false },
      critters: { default: undefined, attribute: false },
      critterArtwork: { default: undefined, attribute: false },
      floorEnabled: { default: false, attribute: false },
      runOutcome: { default: "ok", attribute: false },
      soundsEnabled: { default: false, attribute: false },
      gatewayVersion: { default: null, attribute: false },
      onVisitsDisabled: { default: () => undefined, attribute: false },
    },
  },
);
