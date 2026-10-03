export type WidgetId = string & { readonly __brand: unique symbol };

export type WidgetTemplateKind = 'html5-micro' | 'react-tailwind' | 'svg-vector' | 'report-data';

export type WidgetCspPolicy = {
  readonly connectOrigins: readonly string[];
  readonly allowedCdns: readonly string[];
  readonly allowInlineScripts: boolean;
};

export interface WidgetSpecification {
  readonly template: WidgetTemplateKind;
  readonly code: string;
  readonly title: string;
  readonly size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  readonly pinToDashboard?: boolean;
}

export interface WidgetActionDefinition {
  readonly actionId: string;
  readonly label: string;
  readonly payloadSchema?: Record<string, unknown>;
}

export interface IWidgetSyntaxValidatorPort {
  validateScriptSyntax(code: string): { valid: boolean; error?: { message: string; line: number; column: number } };
}

export interface IWidgetSandboxPort {
  buildSandboxedFrame(spec: WidgetSpecification, policy: WidgetCspPolicy): string;
}
