import type { MediaLightboxItem } from '@zavorth/ui/features/chat';
import type { DesktopWidgetSpec } from '@/core/prism/contracts';

/** Props shared by every native Prism template renderer. */
export interface NativeRendererProps {
  readonly widget: DesktopWidgetSpec;
  readonly onSendIntent: (prompt: string) => void;
}

/** Props for renderers that can open a media lightbox. */
export interface NativeMediaRendererProps extends NativeRendererProps {
  readonly onOpenLightbox?: ((item: MediaLightboxItem) => void) | undefined;
}
