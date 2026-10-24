import {
  StudioContentTypeSchema,
  StudioSurfaceDescriptorSchema,
  type StudioContentType,
  type StudioSurfaceCapability,
  type StudioSurfaceDescriptor,
} from '../contracts/StudioContracts.js';
import type { StudioSurfaceModulePort } from './StudioSurfaceModulePort.js';

export type StudioSurfaceRegistryErrorCode =
  | 'INVALID_CONTENT_TYPE'
  | 'DUPLICATE_MODULE'
  | 'CONTENT_TYPE_ALREADY_REGISTERED'
  | 'SURFACE_NOT_FOUND'
  | 'CAPABILITY_UNSUPPORTED'
  | 'CAPABILITY_HANDLER_MISSING';

export interface StudioSurfaceRegistryErrorOptions {
  readonly code: StudioSurfaceRegistryErrorCode;
  readonly moduleId?: string;
  readonly contentType?: string;
  readonly capability?: StudioSurfaceCapability;
}

export interface RegisteredStudioSurface {
  readonly descriptor: StudioSurfaceDescriptor;
  readonly module: StudioSurfaceModulePort;
}

export class StudioSurfaceRegistryError extends Error {
  public readonly code: StudioSurfaceRegistryErrorCode;
  public readonly moduleId: string | undefined;
  public readonly contentType: string | undefined;
  public readonly capability: StudioSurfaceCapability | undefined;

  public constructor(options: StudioSurfaceRegistryErrorOptions) {
    super(createErrorMessage(options));
    this.name = 'StudioSurfaceRegistryError';
    this.code = options.code;
    this.moduleId = options.moduleId;
    this.contentType = options.contentType;
    this.capability = options.capability;
  }
}

export class StudioSurfaceRegistry {
  private readonly surfacesByModule = new Map<string, RegisteredStudioSurface>();
  private readonly surfacesByContentType = new Map<string, RegisteredStudioSurface>();

  public register(module: StudioSurfaceModulePort): void {
    const descriptor = StudioSurfaceDescriptorSchema.parse(module.descriptor);
    this.assertRegistrationAvailable(descriptor);
    this.assertCapabilityHandlers(module, descriptor);
    this.storeSurface(module, freezeDescriptor(descriptor));
  }

  public resolve(contentType: string): RegisteredStudioSurface | null {
    return this.surfacesByContentType.get(parseContentType(contentType)) ?? null;
  }

  public require(contentType: string): RegisteredStudioSurface {
    const validatedContentType = parseContentType(contentType);
    const surface = this.surfacesByContentType.get(validatedContentType);

    if (!surface) {
      throw new StudioSurfaceRegistryError({
        code: 'SURFACE_NOT_FOUND',
        contentType: validatedContentType,
      });
    }

    return surface;
  }

  public requireCapability(
    contentType: string,
    capability: StudioSurfaceCapability,
  ): RegisteredStudioSurface {
    const validatedContentType = parseContentType(contentType);
    const surface = this.require(validatedContentType);

    if (!surface.descriptor.capabilities.includes(capability)) {
      throw new StudioSurfaceRegistryError({
        code: 'CAPABILITY_UNSUPPORTED',
        moduleId: surface.descriptor.moduleId,
        contentType: validatedContentType,
        capability,
      });
    }

    return surface;
  }

  public list(): readonly StudioSurfaceDescriptor[] {
    const descriptors = [...this.surfacesByModule.values()]
      .map((surface) => surface.descriptor)
      .sort((left, right) => left.moduleId.localeCompare(right.moduleId));
    return Object.freeze(descriptors);
  }

  private assertRegistrationAvailable(descriptor: StudioSurfaceDescriptor): void {
    if (this.surfacesByModule.has(descriptor.moduleId)) {
      throw new StudioSurfaceRegistryError({
        code: 'DUPLICATE_MODULE',
        moduleId: descriptor.moduleId,
      });
    }

    const conflictingContentType = descriptor.contentTypes.find((contentType) =>
      this.surfacesByContentType.has(contentType));

    if (conflictingContentType) {
      throw new StudioSurfaceRegistryError({
        code: 'CONTENT_TYPE_ALREADY_REGISTERED',
        moduleId: descriptor.moduleId,
        contentType: conflictingContentType,
      });
    }
  }

  private assertCapabilityHandlers(
    module: StudioSurfaceModulePort,
    descriptor: StudioSurfaceDescriptor,
  ): void {
    for (const capability of descriptor.capabilities) {
      if (!hasCapabilityHandler(module, capability)) {
        throw new StudioSurfaceRegistryError({
          code: 'CAPABILITY_HANDLER_MISSING',
          moduleId: descriptor.moduleId,
          capability,
        });
      }
    }
  }

  private storeSurface(
    module: StudioSurfaceModulePort,
    descriptor: StudioSurfaceDescriptor,
  ): void {
    const surface = Object.freeze({ descriptor, module });
    this.surfacesByModule.set(descriptor.moduleId, surface);

    for (const contentType of descriptor.contentTypes) {
      this.surfacesByContentType.set(contentType, surface);
    }
  }
}

function hasCapabilityHandler(
  module: StudioSurfaceModulePort,
  capability: StudioSurfaceCapability,
): boolean {
  switch (capability) {
    case 'open':
      return typeof module.open === 'function';
    case 'current-revision':
      return typeof module.getCurrentRevision === 'function';
    case 'agent-context':
      return typeof module.resolveAgentContext === 'function';
    case 'proposal':
      return typeof module.validateOperation === 'function';
    case 'proposal-review':
      return typeof module.createReviewModel === 'function' && typeof module.applyProposal === 'function';
  }
}

function parseContentType(contentType: string): StudioContentType {
  const parsed = StudioContentTypeSchema.safeParse(contentType);

  if (!parsed.success) {
    throw new StudioSurfaceRegistryError({ code: 'INVALID_CONTENT_TYPE' });
  }

  return parsed.data;
}

function freezeDescriptor(descriptor: StudioSurfaceDescriptor): StudioSurfaceDescriptor {
  return Object.freeze({
    ...descriptor,
    contentTypes: Object.freeze([...descriptor.contentTypes]),
    capabilities: Object.freeze([...descriptor.capabilities]),
  });
}

function createErrorMessage(options: StudioSurfaceRegistryErrorOptions): string {
  switch (options.code) {
    case 'INVALID_CONTENT_TYPE':
      return 'Invalid Studio content type.';
    case 'DUPLICATE_MODULE':
      return `Studio surface module "${options.moduleId ?? ''}" is already registered.`;
    case 'CONTENT_TYPE_ALREADY_REGISTERED':
      return `Studio content type "${options.contentType ?? ''}" is already registered.`;
    case 'SURFACE_NOT_FOUND':
      return `No Studio surface is registered for content type "${options.contentType ?? ''}".`;
    case 'CAPABILITY_UNSUPPORTED':
      return `Studio surface does not support "${options.capability ?? ''}" for the requested content type.`;
    case 'CAPABILITY_HANDLER_MISSING':
      return `Studio surface module is missing the handler for "${options.capability ?? ''}".`;
  }
}
