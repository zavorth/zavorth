import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { findProjectRoot } from './configHelpers.js';

export interface YamlLoadOptions {
  /** Custom root directory to search from */
  rootDir?: string;
  /** Whether to throw if file not found (default: true) */
  required?: boolean;
}

/**
 * Custom YAML schema that ignores unknown tags like !vault
 * We create a schema that extends FAILSAFE_SCHEMA and adds the !vault tag
 */
const CUSTOM_SCHEMA = new yaml.Schema({
  explicit: [
    // Include all types from FAILSAFE_SCHEMA
    ...yaml.FAILSAFE_SCHEMA.explicit,
    // Ignore unknown tags by treating them as strings
    new yaml.Type('!vault', {
      kind: 'scalar',
      construct: (data: string) => data,
    }),
  ],
});

export interface YamlLoadOptions {
  /** Custom root directory to search from */
  rootDir?: string;
  /** Whether to throw if file not found (default: true) */
  required?: boolean;
}

/**
 * Load a YAML file from the project root or specified directory.
 * Searches for the file relative to the project root.
 */
export async function loadYamlFile<T = unknown>(
  filePath: string,
  options: YamlLoadOptions = {}
): Promise<T | null> {
  const { rootDir, required = true } = options;
  
  const projectRoot = rootDir ?? findProjectRoot();
  const fullPath = path.resolve(projectRoot, filePath);
  
  if (!fs.existsSync(fullPath)) {
    if (required) {
      throw new Error(`YAML file not found: ${fullPath}`);
    }
    return null;
  }
  
  const content = fs.readFileSync(fullPath, 'utf-8');
  // Use custom schema that ignores unknown tags like !vault
  return yaml.load(content, {
    schema: CUSTOM_SCHEMA,
  }) as T;
}

/**
 * Load a YAML file synchronously.
 */
export function loadYamlFileSync<T = unknown>(
  filePath: string,
  options: YamlLoadOptions = {}
): T | null {
  const { rootDir, required = true } = options;
  
  const projectRoot = rootDir ?? findProjectRoot();
  const fullPath = path.resolve(projectRoot, filePath);
  
  if (!fs.existsSync(fullPath)) {
    if (required) {
      throw new Error(`YAML file not found: ${fullPath}`);
    }
    return null;
  }
  
  const content = fs.readFileSync(fullPath, 'utf-8');
  return yaml.load(content, {
    schema: CUSTOM_SCHEMA,
  }) as T;
}