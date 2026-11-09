import type {
  TemplateAddReviewPlan,
  TemplateCatalogDetail,
  TemplateCatalogEntry,
} from "./TemplatesCatalogClient.ts";

export interface TemplatesCatalogViewProps {
  /** Reactive query returning catalog entries within Loading/Errored context */
  readEntries: () => TemplateCatalogEntry[];
  catalogRequest: Promise<TemplateCatalogEntry[]> | undefined;
  basePath: string;
  modal?: boolean;
  selected: TemplateCatalogEntry | null;
  detail: TemplateCatalogDetail | null;
  readDetail: () => TemplateCatalogDetail | null;
  detailRequest: Promise<TemplateCatalogDetail | null> | undefined;
  installedPluginPackages: ReadonlySet<string>;
  addError: string | null;
  applying: boolean;
  consentWarning: string | null;
  reviewPlan: TemplateAddReviewPlan | null;
  addedAgentId: string | null;
  canAdd: boolean;
  preview?: {
    kind: "instruction" | "skill";
    name: string;
    content: string | null;
    request: Promise<void>;
  } | null;
  readPreview?: () => void;
  onClosePreview?: () => void;
  onOpenPreview: (kind: "instruction" | "skill", name: string) => void;
  onBack: () => void;
  onRetryCatalog: () => void;
  onRetryDetail: () => void;
  onConfirm: () => void | Promise<void>;
  onConfirmConsent: () => void | Promise<void>;
  onCancelConsent: () => void;
  onConfirmReview: () => void | Promise<void>;
  onCancelReview: () => void;
  onRetryOpenChat: () => void | Promise<void>;
}
