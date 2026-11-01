export type PrivacyRedactionOptions = {
    maxStringLength?: number;
    maxDepth?: number;
    maxArrayLength?: number;
};
export declare function redactPrivacyText(value: unknown, options?: PrivacyRedactionOptions): string;
export declare function redactPrivacyValue<T = unknown>(value: T, options?: PrivacyRedactionOptions): T;
