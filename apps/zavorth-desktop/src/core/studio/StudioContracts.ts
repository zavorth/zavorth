/**
 * Zavorth Studio Domain Contracts & Types.
 *
 * Defines strictly typed structures for universal multi-file inspection,
 * analytical governance tabs, design pins, spatial node topology,
 * living kinetic canvas, and real-time execution logs.
 */

export type StudioViewMode =
  | 'canvas'
  | 'code'
  | 'document'
  | 'diff'
  | 'pdf'
  | 'spreadsheet'
  | 'office'
  | 'epub'
  | 'media'
  | 'json'
  | 'binary'
  | 'critique'
  | 'pins'
  | 'tokens'
  | 'variants'
  | 'nodemap'
  | 'logs'
  | 'marginalia';

export type StudioViewportDevice = 'desktop' | 'ipad-air' | 'iphone-17-pro' | 'galaxy-s26-ultra';

export type StudioDesignMode = 'draft' | 'review' | 'publish';

export type StudioArtboardLayout = '1-up' | '3-up' | 'grid';

export type StudioFileType =
  | 'html'
  | 'markdown'
  | 'code'
  | 'pdf'
  | 'spreadsheet'
  | 'office'
  | 'epub'
  | 'media'
  | 'svg'
  | 'json'
  | 'binary';

export interface StudioFileTab {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly language: string;
  readonly content: string;
  readonly originalContent: string;
  readonly isDirty: boolean;
  readonly revision: number;
  readonly fileType: StudioFileType;
  readonly binaryData?: Uint8Array | undefined;
}

export interface CanvasDesignPin {
  readonly id: string;
  readonly number: number;
  readonly xPercent: number;
  readonly yPercent: number;
  readonly comment: string;
  readonly status: 'open' | 'resolved';
  readonly author?: string | undefined;
  readonly selector?: string | undefined;
  readonly createdAt: number;
}

export interface StudioLogEntry {
  readonly id: string;
  readonly timestamp: number;
  readonly level: 'info' | 'warn' | 'error' | 'debug';
  readonly message: string;
  readonly source?: string | undefined;
}

export interface StudioCritiqueFinding {
  readonly id: string;
  readonly rule: string;
  readonly wcagCriterion: string;
  readonly passes: boolean;
  readonly description: string;
  readonly selector?: string | undefined;
  readonly recommendation?: string | undefined;
}

export interface StudioSpatialNode {
  readonly id: string;
  readonly title: string;
  readonly kind: 'agent' | 'tool' | 'gate' | 'service' | 'model';
  readonly status: 'active' | 'idle' | 'running' | 'warning';
  readonly x: number;
  readonly y: number;
  readonly description?: string | undefined;
}

export interface StudioTokenItem {
  readonly key: string;
  readonly value: string;
  readonly category: 'color' | 'metric' | 'font' | 'shadow';
}

export type StudioActionType = 'read' | 'create' | 'edit' | 'diff';

export interface StudioNavigationRequest {
  readonly filePath: string;
  readonly language?: string | undefined;
  readonly action: StudioActionType;
  readonly lineNumber?: number | undefined;
  readonly content?: string | undefined;
  readonly originalContent?: string | undefined;
  readonly viewMode?: StudioViewMode | undefined;
}

export interface StudioState {
  readonly isOpen: boolean;
  readonly activeFile: string | null;
  readonly activeLine: number | null;
  readonly currentAction: StudioActionType | null;
}
