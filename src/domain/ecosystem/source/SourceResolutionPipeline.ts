import fs from 'node:fs';
import path from 'node:path';
import type {
  ArchiveExtractorPort,
  ResolutionPolicyPort,
  SignatureVerifierPort,
  SourceTransportConfig,
  SourceTransportPort,
  TransportFetchResult,
} from '../../../contracts/capability/source/SourceTransportContract.js';
import { SourceTransportConfigSchema } from '../../../contracts/capability/source/SourceTransportContract.js';
import { LocalFsTransport } from './transports/LocalFsTransport.js';
import { GitTransport } from './transports/GitTransport.js';
import { HttpTransport } from './transports/HttpTransport.js';
import { TarZipExtractor } from './extractors/TarZipExtractor.js';
import { PluginSignatureVerifierAdapter } from './signatures/PluginSignatureVerifierAdapter.js';
import { DomainSpecificityResolutionPolicy } from './policies/DomainSpecificityResolutionPolicy.js';
import { PackageProvenanceReader } from './metadata/PackageProvenanceReader.js';

export class SourceResolutionPipeline {
  private readonly transports = new Map<string, SourceTransportPort>();
  private readonly extractors = new Map<string, ArchiveExtractorPort>();
  private signatureVerifier: SignatureVerifierPort;
  private readonly resolutionPolicy: ResolutionPolicyPort;
  private readonly config: SourceTransportConfig;

  constructor(
    config: Partial<SourceTransportConfig> = {},
    verifier?: SignatureVerifierPort,
    policy?: ResolutionPolicyPort
  ) {
    this.config = SourceTransportConfigSchema.parse(config);
    this.signatureVerifier = verifier || new PluginSignatureVerifierAdapter();
    this.resolutionPolicy = policy || new DomainSpecificityResolutionPolicy();
  }

  public registerTransport(transport: SourceTransportPort): void {
    this.transports.set(transport.id, transport);
  }

  public registerExtractor(extractor: ArchiveExtractorPort): void {
    this.extractors.set(extractor.id, extractor);
  }

  public setSignatureVerifier(verifier: SignatureVerifierPort): void {
    this.signatureVerifier = verifier;
  }

  public getSignatureVerifier(): SignatureVerifierPort {
    return this.signatureVerifier;
  }

  public async resolveAndFetch(uri: string, destinationDir: string): Promise<TransportFetchResult> {
    const candidateTransports = Array.from(this.transports.values()).filter((transport) =>
      transport.canHandle(uri, this.config)
    );

    if (candidateTransports.length === 0) {
      return {
        ok: false,
        transportId: 'none',
        resolvedPath: destinationDir,
        error: `No registered transport can handle source URI: "${uri}". Configured allowed hosts: [${this.config.allowedHosts.join(', ')}].`,
      };
    }

    // Dynamic resolution policy prioritization (OCP)
    const prioritized = this.resolutionPolicy.prioritize(candidateTransports, uri);
    const selectedTransport = prioritized[0];

    const fetchResult = await selectedTransport.fetch(uri, {
      destinationDir,
      config: this.config,
    });

    if (!fetchResult.ok) {
      return fetchResult;
    }

    const finalPath = await this.extractIfArchive(fetchResult.resolvedPath, destinationDir);
    const provenance = this.resolveRealProvenance(finalPath, fetchResult.metadata?.publisher);

    return {
      ...fetchResult,
      resolvedPath: finalPath,
      metadata: {
        ...fetchResult.metadata,
        publisher: provenance.publisher || fetchResult.metadata?.publisher,
        packageDir: finalPath,
        hasSignatureFile: provenance.hasSignatureFile,
        signatureFile: provenance.signatureFile,
        declaredChecksum: provenance.declaredChecksum,
      },
    };
  }

  private async extractIfArchive(resolvedPath: string, destinationDir: string): Promise<string> {
    const matchingExtractor = Array.from(this.extractors.values()).find((extractor) =>
      extractor.canExtract(resolvedPath)
    );

    if (!matchingExtractor) {
      return resolvedPath;
    }

    const extractTarget = path.join(destinationDir, 'extracted');
    await matchingExtractor.extract(resolvedPath, extractTarget);
    return extractTarget;
  }

  private resolveRealProvenance(targetPath: string, fallbackPublisher?: string) {
    if (!fs.existsSync(targetPath)) {
      return { publisher: fallbackPublisher || null, hasSignatureFile: false, signatureFile: null, declaredChecksum: null };
    }
    const stat = fs.statSync(targetPath);
    if (!stat.isDirectory()) {
      return { publisher: fallbackPublisher || null, hasSignatureFile: false, signatureFile: null, declaredChecksum: null };
    }

    const detected = PackageProvenanceReader.readProvenance(targetPath);
    return {
      publisher: detected.publisher || fallbackPublisher || null,
      name: detected.name,
      version: detected.version,
      hasSignatureFile: detected.hasSignatureFile,
      signatureFile: detected.signatureFile,
      declaredChecksum: detected.declaredChecksum,
    };
  }

  public static createDefault(config: Partial<SourceTransportConfig> = {}): SourceResolutionPipeline {
    const pipeline = new SourceResolutionPipeline(config);
    pipeline.registerTransport(new LocalFsTransport());
    pipeline.registerTransport(new GitTransport());
    pipeline.registerTransport(new HttpTransport());
    pipeline.registerExtractor(new TarZipExtractor());
    return pipeline;
  }
}
