import { createSignal, Show } from "solid-js";
import { Icon } from "../../../components/solid/icon.tsx";

/**
 * Sovereign raster artwork component for catalog templates with graceful fallback.
 */
export function TemplateArtwork(props: { src?: string }) {
  const [loadError, setLoadError] = createSignal(false);

  return (
    <Show when={props.src && !loadError()} fallback={<Icon name="box" />}>
      {(imageUri) => (
        <img
          src={imageUri()}
          alt=""
          loading="lazy"
          decoding="async"
          crossorigin="anonymous"
          referrerpolicy="no-referrer"
          onError={() => setLoadError(true)}
        />
      )}
    </Show>
  );
}
