import { z } from 'zod';
export declare const WireErrorDetailSchema: z.ZodObject<{
    path: z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
    message: z.ZodString;
    code: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const WireErrorEnvelopeSchema: z.ZodObject<{
    ok: z.ZodLiteral<false>;
    error: z.ZodString;
    code: z.ZodString;
    details: z.ZodOptional<z.ZodArray<z.ZodObject<{
        path: z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodNumber]>>;
        message: z.ZodString;
        code: z.ZodOptional<z.ZodString>;
    }, z.core.$strip>>>;
}, z.core.$strip>;
export type WireErrorEnvelope = z.infer<typeof WireErrorEnvelopeSchema>;
export declare function createWireSuccessEnvelopeSchema<T extends z.ZodTypeAny>(dataSchema: T): z.ZodObject<{
    ok: z.ZodLiteral<true>;
    data: T;
}, z.core.$strip>;
export declare const SparkSummarySchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    role: z.ZodString;
    avatar: z.ZodOptional<z.ZodString>;
    swarmEnabled: z.ZodBoolean;
    isolationMode: z.ZodEnum<{
        direct: "direct";
        docker: "docker";
        sandbox: "sandbox";
        microvm: "microvm";
    }>;
    allowedTools: z.ZodOptional<z.ZodArray<z.ZodString>>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, z.core.$strip>;
export type SparkSummary = z.infer<typeof SparkSummarySchema>;
export declare const SparkListRequestSchema: z.ZodObject<{
    filter: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const SparkListResponseSchema: z.ZodObject<{
    sparks: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        role: z.ZodString;
        avatar: z.ZodOptional<z.ZodString>;
        swarmEnabled: z.ZodBoolean;
        isolationMode: z.ZodEnum<{
            direct: "direct";
            docker: "docker";
            sandbox: "sandbox";
            microvm: "microvm";
        }>;
        allowedTools: z.ZodOptional<z.ZodArray<z.ZodString>>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const SparkCreateRequestSchema: z.ZodObject<{
    id: z.ZodOptional<z.ZodString>;
    name: z.ZodString;
    role: z.ZodDefault<z.ZodString>;
    avatar: z.ZodOptional<z.ZodString>;
    systemPrompt: z.ZodOptional<z.ZodString>;
    swarmEnabled: z.ZodDefault<z.ZodBoolean>;
    isolationMode: z.ZodDefault<z.ZodEnum<{
        direct: "direct";
        docker: "docker";
        sandbox: "sandbox";
        microvm: "microvm";
    }>>;
    allowedTools: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strip>;
export declare const SparkCreateResponseSchema: z.ZodObject<{
    spark: z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        role: z.ZodString;
        avatar: z.ZodOptional<z.ZodString>;
        swarmEnabled: z.ZodBoolean;
        isolationMode: z.ZodEnum<{
            direct: "direct";
            docker: "docker";
            sandbox: "sandbox";
            microvm: "microvm";
        }>;
        allowedTools: z.ZodOptional<z.ZodArray<z.ZodString>>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>;
export declare const SparkToggleRequestSchema: z.ZodObject<{
    id: z.ZodString;
}, z.core.$strip>;
export declare const SparkToggleResponseSchema: z.ZodObject<{
    spark: z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        role: z.ZodString;
        avatar: z.ZodOptional<z.ZodString>;
        swarmEnabled: z.ZodBoolean;
        isolationMode: z.ZodEnum<{
            direct: "direct";
            docker: "docker";
            sandbox: "sandbox";
            microvm: "microvm";
        }>;
        allowedTools: z.ZodOptional<z.ZodArray<z.ZodString>>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
    }, z.core.$strip>;
}, z.core.$strip>;
export declare const SparkDeleteRequestSchema: z.ZodObject<{
    id: z.ZodString;
}, z.core.$strip>;
export declare const SparkDeleteResponseSchema: z.ZodObject<{
    deleted: z.ZodBoolean;
    id: z.ZodString;
}, z.core.$strip>;
export declare const SparkRunRequestSchema: z.ZodObject<{
    id: z.ZodString;
    prompt: z.ZodString;
}, z.core.$strip>;
export declare const SparkRunResponseSchema: z.ZodObject<{
    sparkId: z.ZodString;
    output: z.ZodString;
    timestamp: z.ZodString;
}, z.core.$strip>;
export declare const CapabilitySummarySchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    description: z.ZodString;
    tier: z.ZodEnum<{
        core: "core";
        standard: "standard";
        elevated: "elevated";
        dangerous: "dangerous";
    }>;
    enabled: z.ZodBoolean;
    category: z.ZodString;
}, z.core.$strip>;
export type CapabilitySummary = z.infer<typeof CapabilitySummarySchema>;
export declare const CapabilityListRequestSchema: z.ZodObject<{
    search: z.ZodOptional<z.ZodString>;
    tier: z.ZodOptional<z.ZodString>;
}, z.core.$strip>;
export declare const CapabilityListResponseSchema: z.ZodObject<{
    capabilities: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        description: z.ZodString;
        tier: z.ZodEnum<{
            core: "core";
            standard: "standard";
            elevated: "elevated";
            dangerous: "dangerous";
        }>;
        enabled: z.ZodBoolean;
        category: z.ZodString;
    }, z.core.$strip>>;
}, z.core.$strip>;
export declare const CapabilityExecuteRequestSchema: z.ZodObject<{
    capabilityId: z.ZodString;
    params: z.ZodDefault<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strip>;
export declare const CapabilityExecuteResponseSchema: z.ZodObject<{
    capabilityId: z.ZodString;
    result: z.ZodUnknown;
    durationMs: z.ZodNumber;
}, z.core.$strip>;
export declare const TokenomicsGetRequestSchema: z.ZodObject<{
    windowMinutes: z.ZodDefault<z.ZodNumber>;
}, z.core.$strip>;
export declare const TokenomicsGetResponseSchema: z.ZodObject<{
    usedTokens: z.ZodNumber;
    tokenLimit: z.ZodNumber;
    costEstimateUsd: z.ZodNumber;
    windowMinutes: z.ZodNumber;
}, z.core.$strip>;
export declare const TokenomicsUpdateRequestSchema: z.ZodObject<{
    tokenLimit: z.ZodNumber;
    hardCap: z.ZodDefault<z.ZodBoolean>;
}, z.core.$strip>;
export declare const TokenomicsUpdateResponseSchema: z.ZodObject<{
    updated: z.ZodBoolean;
    tokenLimit: z.ZodNumber;
    hardCap: z.ZodBoolean;
}, z.core.$strip>;
export declare const ProviderLatencyStatusSchema: z.ZodEnum<{
    optimal: "optimal";
    moderate: "moderate";
    slow: "slow";
    offline: "offline";
}>;
export type ProviderLatencyStatus = z.infer<typeof ProviderLatencyStatusSchema>;
export declare const RadarPingAllRequestSchema: z.ZodObject<{}, z.core.$strip>;
export declare const RadarPingAllResponseSchema: z.ZodObject<{
    latencies: z.ZodRecord<z.ZodString, z.ZodNumber>;
    timestamp: z.ZodString;
}, z.core.$strip>;
export declare const RadarPingProviderRequestSchema: z.ZodObject<{
    providerId: z.ZodString;
}, z.core.$strip>;
export declare const RadarPingProviderResponseSchema: z.ZodObject<{
    providerId: z.ZodString;
    latencyMs: z.ZodNumber;
    status: z.ZodEnum<{
        optimal: "optimal";
        moderate: "moderate";
        slow: "slow";
        offline: "offline";
    }>;
}, z.core.$strip>;
export declare const LocaleDomainSchema: z.ZodEnum<{
    settings: "settings";
    chat: "chat";
    governance: "governance";
    sparks: "sparks";
    capabilities: "capabilities";
    workbench: "workbench";
}>;
export type LocaleDomain = z.infer<typeof LocaleDomainSchema>;
export declare const LocalizationLoadSliceRequestSchema: z.ZodObject<{
    locale: z.ZodString;
    domain: z.ZodEnum<{
        settings: "settings";
        chat: "chat";
        governance: "governance";
        sparks: "sparks";
        capabilities: "capabilities";
        workbench: "workbench";
    }>;
}, z.core.$strip>;
export declare const LocalizationLoadSliceResponseSchema: z.ZodObject<{
    locale: z.ZodString;
    canonicalTag: z.ZodString;
    domain: z.ZodEnum<{
        settings: "settings";
        chat: "chat";
        governance: "governance";
        sparks: "sparks";
        capabilities: "capabilities";
        workbench: "workbench";
    }>;
    entries: z.ZodRecord<z.ZodString, z.ZodString>;
    count: z.ZodNumber;
}, z.core.$strip>;
export declare const LocalizationTranslateRequestSchema: z.ZodObject<{
    locale: z.ZodString;
    entries: z.ZodRecord<z.ZodString, z.ZodString>;
}, z.core.$strip>;
export declare const LocalizationTranslateResponseSchema: z.ZodObject<{
    locale: z.ZodString;
    translations: z.ZodRecord<z.ZodString, z.ZodString>;
    count: z.ZodNumber;
}, z.core.$strip>;
