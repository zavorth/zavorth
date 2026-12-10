import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { UniversalConfigParser, type ConfigFormat } from './UniversalConfigParser.js';
import type { DiscoveredConfigDomain, DynamicDomainScanner } from './DynamicDomainScanner.js';
import { logger } from '../../../../logger.js';

export class UniversalDomainAdapter implements SelfConfigSubsystem {
  public readonly id: string;
  public readonly sensitivity = 'normal' as const;

  private readonly domain: DiscoveredConfigDomain;
  private readonly scanner: DynamicDomainScanner;

  constructor(domain: DiscoveredConfigDomain, scanner: DynamicDomainScanner) {
    this.domain = domain;
    this.scanner = scanner;
    this.id = domain.id;
  }

  public describe(): SelfConfigDescription {
    let currentData = this.domain.sampleData;
    if (fs.existsSync(this.domain.filePath)) {
      try {
        const text = fs.readFileSync(this.domain.filePath, 'utf8');
        const parsed = UniversalConfigParser.parse(text, this.domain.filePath);
        currentData = parsed.data;
      } catch (error) { logger.debug('Fallback to sampleData', error); }
    }

    const keys = Object.keys(currentData);
    const properties: Record<string, unknown> = {
      operation: {
        type: 'string',
        enum: ['set', 'delete', 'reset'],
        description: 'Action to perform: set updates or adds keys, delete removes keys, reset restores snapshot.',
      },
      key: {
        type: 'string',
        description: 'Configuration key or property name to update or delete.',
      },
      value: {
        description: 'New value to set for the specified key.',
      },
      payload: {
        type: 'object',
        description: 'Object containing multiple key/value pairs to merge in batch.',
      },
    };

    return {
      summary: `Universal Omni-Kernel adapter for ${this.domain.name} (${this.domain.format.toUpperCase()} format at ${path.basename(this.domain.filePath)}).`,
      state: {
        filePath: this.domain.filePath,
        format: this.domain.format,
        keysCount: keys.length,
        config: currentData,
      },
      changeSchema: {
        type: 'object',
        required: ['operation'],
        properties,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const operation = typeof change.operation === 'string' ? change.operation.trim() : '';
    if (!['set', 'delete', 'reset'].includes(operation)) {
      return { ok: false, errors: [`Invalid operation "${operation}". Allowed: set, delete, reset.`] };
    }

    if (operation === 'set') {
      const hasSingle = typeof change.key === 'string' && change.key.trim().length > 0;
      const hasPayload = typeof change.payload === 'object' && change.payload !== null;
      if (!hasSingle && !hasPayload) {
        return { ok: false, errors: ['Operation "set" requires either "key" and "value", or a "payload" object.'] };
      }
    }

    if (operation === 'delete') {
      if (typeof change.key !== 'string' || !change.key.trim()) {
        return { ok: false, errors: ['Operation "delete" requires a string "key".'] };
      }
    }

    return { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed for universal domain "${this.id}": ${validation.errors.join('; ')}`);
    }

    if (!fs.existsSync(this.domain.filePath)) {
      throw new Error(`Config file for domain "${this.id}" not found on disk: ${this.domain.filePath}`);
    }

    const currentText = fs.readFileSync(this.domain.filePath, 'utf8');
    const parsed = UniversalConfigParser.parse(currentText, this.domain.filePath);
    const updated = { ...parsed.data };

    const operation = String(change.operation).trim();

    if (operation === 'set') {
      if (typeof change.key === 'string' && change.key.trim()) {
        updated[change.key.trim()] = change.value;
      }
      if (typeof change.payload === 'object' && change.payload !== null) {
        Object.assign(updated, change.payload);
      }
    } else if (operation === 'delete') {
      const key = String(change.key).trim();
      delete updated[key];
    } else if (operation === 'reset') {
      if (typeof change.payload === 'object' && change.payload !== null) {
        const resetSerialized = UniversalConfigParser.serialize(change.payload as Record<string, unknown>, parsed.format);
        fs.writeFileSync(this.domain.filePath, resetSerialized, 'utf8');
        return { success: true, operation: 'reset', domainId: this.id };
      }
    }

    const serialized = UniversalConfigParser.serialize(updated, parsed.format);
    fs.writeFileSync(this.domain.filePath, serialized, 'utf8');

    return {
      success: true,
      operation,
      domainId: this.id,
      filePath: this.domain.filePath,
      format: parsed.format,
      keysModified: typeof change.key === 'string' ? [change.key] : Object.keys(change.payload || {}),
    };
  }

  public snapshot(): Record<string, unknown> {
    if (!fs.existsSync(this.domain.filePath)) {
      return {};
    }
    const currentText = fs.readFileSync(this.domain.filePath, 'utf8');
    const parsed = UniversalConfigParser.parse(currentText, this.domain.filePath);
    return {
      rawText: currentText,
      format: parsed.format,
      data: parsed.data,
      filePath: this.domain.filePath,
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (typeof snapshot.rawText === 'string' && typeof snapshot.filePath === 'string') {
      fs.writeFileSync(snapshot.filePath, snapshot.rawText, 'utf8');
    }
  }

  public healthcheck(): boolean {
    return fs.existsSync(this.domain.filePath);
  }
}
