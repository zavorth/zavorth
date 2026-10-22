import fs from 'node:fs';
import path from 'node:path';

export type ConfigFormat = 'json' | 'yaml' | 'toml' | 'ini' | 'env' | 'frontmatter' | 'raw';

export interface ParsedConfigDocument {
  readonly format: ConfigFormat;
  readonly data: Record<string, unknown>;
  readonly rawText: string;
}

export class UniversalConfigParser {
  public static detectFormat(content: string, filePath?: string): ConfigFormat {
    const trimmed = content.trim();

    if (filePath) {
      const ext = path.extname(filePath).toLowerCase();
      if (ext === '.json') return 'json';
      if (ext === '.yaml' || ext === '.yml') return 'yaml';
      if (ext === '.toml') return 'toml';
      if (ext === '.ini') return 'ini';
      if (ext === '.env' || path.basename(filePath).startsWith('.env')) return 'env';
      if (ext === '.md' || ext === '.markdown') {
        if (trimmed.startsWith('---')) return 'frontmatter';
      }
    }

    if (trimmed.startsWith('{') && trimmed.endsWith('}')) return 'json';
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) return 'json';
    if (trimmed.startsWith('---')) return 'frontmatter';
    if (/^[A-Za-z0-9_]+\s*=\s*.+$/m.test(trimmed)) {
      if (/^\[.+\]$/m.test(trimmed)) return 'ini';
      return 'env';
    }
    if (/^[a-zA-Z0-9_-]+:\s*.+$/m.test(trimmed)) return 'yaml';

    return 'raw';
  }

  public static parse(content: string, filePath?: string): ParsedConfigDocument {
    const format = this.detectFormat(content, filePath);
    const data = this.parseByFormat(content, format);
    return {
      format,
      data,
      rawText: content,
    };
  }

  public static serialize(data: Record<string, unknown>, format: ConfigFormat): string {
    switch (format) {
      case 'json':
        return JSON.stringify(data, null, 2);
      case 'env':
        return Object.entries(data)
          .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
          .join('\n');
      case 'ini':
        return Object.entries(data)
          .map(([k, v]) => {
            if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
              const subLines = Object.entries(v as Record<string, unknown>)
                .map(([sk, sv]) => `  ${sk}=${String(sv)}`)
                .join('\n');
              return `[${k}]\n${subLines}`;
            }
            return `${k}=${String(v)}`;
          })
          .join('\n\n');
      case 'frontmatter': {
        const { body, ...meta } = data;
        const yamlSection = Object.entries(meta)
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
          .join('\n');
        return `---\n${yamlSection}\n---\n\n${typeof body === 'string' ? body : ''}`;
      }
      case 'yaml':
        return Object.entries(data)
          .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
          .join('\n');
      case 'toml':
        return Object.entries(data)
          .map(([k, v]) => `${k} = ${typeof v === 'string' ? `"${v}"` : String(v)}`)
          .join('\n');
      case 'raw':
      default:
        return typeof data.content === 'string' ? data.content : JSON.stringify(data, null, 2);
    }
  }

  private static parseByFormat(content: string, format: ConfigFormat): Record<string, unknown> {
    const trimmed = content.trim();
    if (!trimmed) return {};

    switch (format) {
      case 'json': {
        try {
          const parsed = JSON.parse(content);
          return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : { value: parsed };
        } catch {
          return { _raw: content, _parseError: true };
        }
      }
      case 'env': {
        const result: Record<string, unknown> = {};
        const lines = content.split(/\r?\n/);
        for (const line of lines) {
          const clean = line.trim();
          if (!clean || clean.startsWith('#')) continue;
          const eqIdx = clean.indexOf('=');
          if (eqIdx > 0) {
            const key = clean.slice(0, eqIdx).trim();
            let val = clean.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
              val = val.slice(1, -1);
            }
            result[key] = val;
          }
        }
        return result;
      }
      case 'ini': {
        const result: Record<string, unknown> = {};
        const lines = content.split(/\r?\n/);
        let currentSection: Record<string, unknown> = result;
        for (const line of lines) {
          const clean = line.trim();
          if (!clean || clean.startsWith('#') || clean.startsWith(';')) continue;
          if (clean.startsWith('[') && clean.endsWith(']')) {
            const sectionName = clean.slice(1, -1).trim();
            result[sectionName] = result[sectionName] || {};
            currentSection = result[sectionName] as Record<string, unknown>;
            continue;
          }
          const eqIdx = clean.indexOf('=');
          if (eqIdx > 0) {
            const key = clean.slice(0, eqIdx).trim();
            const val = clean.slice(eqIdx + 1).trim();
            currentSection[key] = val;
          }
        }
        return result;
      }
      case 'frontmatter': {
        const parts = content.split(/^---$/m);
        if (parts.length >= 3) {
          const header = parts[1].trim();
          const body = parts.slice(2).join('---').trim();
          const meta = this.parseSimpleKeyValues(header);
          return { ...meta, body };
        }
        return { body: content };
      }
      case 'yaml': {
        return this.parseSimpleKeyValues(content);
      }
      case 'toml': {
        const result: Record<string, unknown> = {};
        const lines = content.split(/\r?\n/);
        for (const line of lines) {
          const clean = line.trim();
          if (!clean || clean.startsWith('#')) continue;
          const eqIdx = clean.indexOf('=');
          if (eqIdx > 0) {
            const key = clean.slice(0, eqIdx).trim();
            let val = clean.slice(eqIdx + 1).trim();
            if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
            result[key] = val;
          }
        }
        return result;
      }
      case 'raw':
      default:
        return { content };
    }
  }

  private static parseSimpleKeyValues(text: string): Record<string, unknown> {
    const result: Record<string, unknown> = {};
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const clean = line.trim();
      if (!clean || clean.startsWith('#')) continue;
      const colonIdx = clean.indexOf(':');
      if (colonIdx > 0) {
        const key = clean.slice(0, colonIdx).trim();
        let val = clean.slice(colonIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        result[key] = val;
      }
    }
    return result;
  }
}
