export type FormFieldType = 'string' | 'number' | 'integer' | 'boolean' | 'enum' | 'array' | 'object' | 'json';

export interface FormFieldSchema {
  readonly type: FormFieldType;
  readonly title?: string;
  readonly description?: string;
  readonly required?: boolean;
  readonly default?: unknown;
  readonly enum?: readonly string[];
  readonly minimum?: number;
  readonly maximum?: number;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly pattern?: string;
  readonly advanced?: boolean;
  readonly sensitive?: boolean;
  readonly placeholder?: string;
  readonly items?: FormFieldSchema;
  readonly properties?: Readonly<Record<string, FormFieldSchema>>;
}

export interface FormSchema {
  readonly title?: string;
  readonly properties: Readonly<Record<string, FormFieldSchema>>;
}

export interface FormUiHints {
  readonly sectionTitles?: Readonly<Record<string, string>>;
  readonly advancedPaths?: ReadonlyArray<string>;
  readonly sensitivePaths?: ReadonlyArray<string>;
}

export type FormPath = ReadonlyArray<string | number>;

export interface DynamicFormProps {
  readonly schema: FormSchema;
  readonly uiHints?: FormUiHints;
  readonly value: Readonly<Record<string, unknown>>;
  readonly searchQuery?: string;
  readonly showAdvanced?: boolean;
  readonly revealSensitive?: boolean;
  readonly onPatch: (path: FormPath, value: unknown) => void;
  readonly onRemove?: (path: FormPath) => void;
}

export function joinFormPath(path: FormPath): string {
  return path.map((segment) => String(segment)).join('.');
}
