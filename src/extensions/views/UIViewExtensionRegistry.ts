import { logger } from '../../logger.js';
import { getSystemLifecycleBus } from '../../services/lifecycle/SystemLifecycleBus.js';

export type UISlotId =
  | 'desktop.sidebar'
  | 'desktop.card'
  | 'desktop.header'
  | 'dashboard.tab'
  | 'dashboard.widget';

export interface UIViewExtension {
  readonly id: string;
  readonly slot: UISlotId;
  readonly title: string;
  readonly description?: string;
  readonly componentName: string;
  readonly enabled: boolean;
  readonly order?: number;
  readonly props?: Readonly<Record<string, unknown>>;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export class UIViewExtensionRegistry {
  private static instance: UIViewExtensionRegistry | null = null;
  private readonly extensions = new Map<string, UIViewExtension>();

  public static getInstance(): UIViewExtensionRegistry {
    if (!UIViewExtensionRegistry.instance) {
      UIViewExtensionRegistry.instance = new UIViewExtensionRegistry();
    }
    return UIViewExtensionRegistry.instance;
  }

  public static setInstanceForTesting(inst: UIViewExtensionRegistry | null): void {
    UIViewExtensionRegistry.instance = inst;
  }

  public register(extension: UIViewExtension): void {
    if (!extension || !extension.id || !extension.slot) {
      throw new Error('Rejected: Invalid UI view extension definition.');
    }
    this.extensions.set(extension.id, extension);
    logger.info(`[UIViewExtensionRegistry] Registered UI extension "${extension.id}" for slot "${extension.slot}"`);

    try {
      getSystemLifecycleBus().emit('ui:extension_registered', {
        id: extension.id,
        slot: extension.slot,
        title: extension.title,
      });
    } catch {}
  }

  public unregister(id: string): boolean {
    const existed = this.extensions.delete(id);
    if (existed) {
      logger.info(`[UIViewExtensionRegistry] Unregistered UI extension "${id}"`);
    }
    return existed;
  }

  public get(id: string): UIViewExtension | null {
    return this.extensions.get(id) || null;
  }

  public listBySlot(slot: UISlotId): readonly UIViewExtension[] {
    return Array.from(this.extensions.values())
      .filter((ext) => ext.slot === slot && ext.enabled)
      .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
  }

  public listAll(): readonly UIViewExtension[] {
    return Array.from(this.extensions.values());
  }

  public enable(id: string): boolean {
    const ext = this.extensions.get(id);
    if (!ext) return false;
    this.extensions.set(id, { ...ext, enabled: true });
    return true;
  }

  public disable(id: string): boolean {
    const ext = this.extensions.get(id);
    if (!ext) return false;
    this.extensions.set(id, { ...ext, enabled: false });
    return true;
  }
}
