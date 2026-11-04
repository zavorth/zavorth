export declare const CAPABILITY_TOOLS: Readonly<Record<string, readonly string[]>>;
export declare function isKnownCapability(capability: string): boolean;
export declare function assertKnownCapability(capability: string): void;
/** Tools implementing a capability. Unknown capabilities throw. */
export declare function toolsForCapability(capability: string): readonly string[];
/** Union of tools for a capability set (order-stable, de-duplicated). */
export declare function toolsForCapabilities(capabilities: readonly string[]): string[];
//# sourceMappingURL=CapabilityCatalog.d.ts.map