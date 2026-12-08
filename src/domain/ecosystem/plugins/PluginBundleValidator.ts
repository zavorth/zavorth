import fs from 'node:fs';
import path from 'node:path';
import {
  parseUnifiedPluginManifest,
  type ZavorthUnifiedPluginManifest,
} from './ZavorthPluginManifestContract.js';

export const PLUGIN_MANIFEST_FILENAMES = [
  'zavorth.plugin.json',
  'plugin.json',
  'manifest.json',
] as const;

export const MAX_PLUGIN_HTML_BYTES = 256 * 1024;

export const ALLOWED_PLUGIN_PERMISSIONS = [
  'theme.read',
  'session.read',
  'workspace.read',
  'chat.send',
  'surface.navigate',
  'ui.toast',
  'storage',
  'service.provide',
  'service.consume',
  'event.emit',
  'tool.register',
  'command.register',
  '*',
] as const;

export type AllowedPluginPermission = (typeof ALLOWED_PLUGIN_PERMISSIONS)[number];

export interface PluginBundleValidationIssue {
  readonly code:
    | 'DIR_MISSING'
    | 'DIR_NOT_DIRECTORY'
    | 'MANIFEST_MISSING'
    | 'MANIFEST_INVALID_JSON'
    | 'MANIFEST_SCHEMA_INVALID'
    | 'PATH_TRAVERSAL'
    | 'SYMLINK_ESCAPE'
    | 'ENTRY_MISSING'
    | 'HTML_TOO_LARGE'
    | 'HTML_EMPTY'
    | 'HTML_INVALID'
    | 'UNKNOWN_PERMISSION';
  readonly message: string;
  readonly path?: string;
}

export interface PluginBundleValidationResult {
  readonly valid: boolean;
  readonly pluginDir: string;
  readonly manifestPath?: string;
  readonly manifest?: ZavorthUnifiedPluginManifest;
  readonly issues: readonly PluginBundleValidationIssue[];
}

const ALLOWED_PERMISSION_SET: ReadonlySet<string> = new Set(ALLOWED_PLUGIN_PERMISSIONS);

function normalizeForComparison(targetPath: string): string {
  return process.platform === 'win32' ? targetPath.toLowerCase() : targetPath;
}

export function isContainedRealPath(rootRealPath: string, targetPath: string): boolean {
  try {
    const resolvedTarget = normalizeForComparison(fs.realpathSync(targetPath));
    const resolvedRoot = normalizeForComparison(rootRealPath);
    return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`);
  } catch {
    return false;
  }
}

export function findPluginManifestFile(pluginDir: string): string | null {
  for (const filename of PLUGIN_MANIFEST_FILENAMES) {
    const candidate = path.join(pluginDir, filename);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function validateRelativeEntry(
  pluginDir: string,
  rootRealPath: string,
  rawEntry: string,
  fieldName: string,
  issues: PluginBundleValidationIssue[]
): string | null {
  const trimmed = rawEntry.trim();
  if (!trimmed) {
    issues.push({
      code: 'PATH_TRAVERSAL',
      message: `Entry path for "${fieldName}" cannot be empty.`,
      path: rawEntry,
    });
    return null;
  }

  if (path.isAbsolute(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('\\')) {
    issues.push({
      code: 'PATH_TRAVERSAL',
      message: `Entry path "${trimmed}" for "${fieldName}" must be relative to the plugin directory.`,
      path: trimmed,
    });
    return null;
  }

  const segments = trimmed.split(/[\\/]+/);
  if (segments.includes('..')) {
    issues.push({
      code: 'PATH_TRAVERSAL',
      message: `Entry path "${trimmed}" for "${fieldName}" cannot contain parent directory traversal ("..").`,
      path: trimmed,
    });
    return null;
  }

  const resolvedCandidate = path.resolve(pluginDir, trimmed);
  const relativeFromDir = path.relative(pluginDir, resolvedCandidate);
  if (
    relativeFromDir.startsWith('..') ||
    path.isAbsolute(relativeFromDir)
  ) {
    issues.push({
      code: 'PATH_TRAVERSAL',
      message: `Entry path "${trimmed}" for "${fieldName}" escapes the plugin directory.`,
      path: trimmed,
    });
    return null;
  }

  if (!fs.existsSync(resolvedCandidate)) {
    issues.push({
      code: 'ENTRY_MISSING',
      message: `Declared entry "${trimmed}" for "${fieldName}" does not exist.`,
      path: trimmed,
    });
    return null;
  }

  const lstat = fs.lstatSync(resolvedCandidate);
  if (lstat.isSymbolicLink() && !isContainedRealPath(rootRealPath, resolvedCandidate)) {
    issues.push({
      code: 'SYMLINK_ESCAPE',
      message: `Symlink "${trimmed}" for "${fieldName}" resolves outside the plugin directory.`,
      path: trimmed,
    });
    return null;
  }

  if (!isContainedRealPath(rootRealPath, resolvedCandidate)) {
    issues.push({
      code: 'SYMLINK_ESCAPE',
      message: `Resolved path for "${trimmed}" ("${fieldName}") escapes the plugin directory.`,
      path: trimmed,
    });
    return null;
  }

  return resolvedCandidate;
}

function validateHtmlFile(htmlPath: string, relativeLabel: string, issues: PluginBundleValidationIssue[]): void {
  const stat = fs.statSync(htmlPath);
  if (stat.size > MAX_PLUGIN_HTML_BYTES) {
    issues.push({
      code: 'HTML_TOO_LARGE',
      message: `HTML entry "${relativeLabel}" exceeds ${MAX_PLUGIN_HTML_BYTES} bytes (${stat.size} bytes).`,
      path: relativeLabel,
    });
    return;
  }

  const content = fs.readFileSync(htmlPath, 'utf8');
  if (!content.trim()) {
    issues.push({
      code: 'HTML_EMPTY',
      message: `HTML entry "${relativeLabel}" is empty.`,
      path: relativeLabel,
    });
    return;
  }

  if (!content.includes('<')) {
    issues.push({
      code: 'HTML_INVALID',
      message: `HTML entry "${relativeLabel}" does not contain valid HTML markup.`,
      path: relativeLabel,
    });
  }
}

/**
 * Validates a plugin bundle directory before mounting or activating it.
 * Enforces manifest schema correctness, permission allowlists, relative path containment,
 * symlink containment, and HTML payload bounds.
 */
export function validatePluginBundleDirectory(pluginDir: string): PluginBundleValidationResult {
  const issues: PluginBundleValidationIssue[] = [];
  const resolvedPluginDir = path.resolve(pluginDir);

  if (!fs.existsSync(resolvedPluginDir)) {
    issues.push({
      code: 'DIR_MISSING',
      message: `Plugin directory does not exist: ${resolvedPluginDir}`,
      path: resolvedPluginDir,
    });
    return { valid: false, pluginDir: resolvedPluginDir, issues };
  }

  const dirStat = fs.statSync(resolvedPluginDir);
  if (!dirStat.isDirectory()) {
    issues.push({
      code: 'DIR_NOT_DIRECTORY',
      message: `Plugin path is not a directory: ${resolvedPluginDir}`,
      path: resolvedPluginDir,
    });
    return { valid: false, pluginDir: resolvedPluginDir, issues };
  }

  const rootRealPath = fs.realpathSync(resolvedPluginDir);
  const manifestPath = findPluginManifestFile(resolvedPluginDir);
  if (!manifestPath) {
    issues.push({
      code: 'MANIFEST_MISSING',
      message: `No plugin manifest (${PLUGIN_MANIFEST_FILENAMES.join(', ')}) found in ${resolvedPluginDir}.`,
      path: resolvedPluginDir,
    });
    return { valid: false, pluginDir: resolvedPluginDir, issues };
  }

  const manifestLstat = fs.lstatSync(manifestPath);
  if (manifestLstat.isSymbolicLink() && !isContainedRealPath(rootRealPath, manifestPath)) {
    issues.push({
      code: 'SYMLINK_ESCAPE',
      message: 'Plugin manifest symlink resolves outside the plugin directory.',
      path: manifestPath,
    });
    return { valid: false, pluginDir: resolvedPluginDir, manifestPath, issues };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    issues.push({
      code: 'MANIFEST_INVALID_JSON',
      message: `Failed to parse plugin manifest JSON: ${error instanceof Error ? error.message : String(error)}`,
      path: manifestPath,
    });
    return { valid: false, pluginDir: resolvedPluginDir, manifestPath, issues };
  }

  const manifest = parseUnifiedPluginManifest(parsedRaw);
  if (!manifest) {
    issues.push({
      code: 'MANIFEST_SCHEMA_INVALID',
      message: 'Plugin manifest failed ZavorthUnifiedPluginManifestSchema validation.',
      path: manifestPath,
    });
    return { valid: false, pluginDir: resolvedPluginDir, manifestPath, issues };
  }

  for (const permission of manifest.permissions) {
    if (!ALLOWED_PERMISSION_SET.has(permission)) {
      issues.push({
        code: 'UNKNOWN_PERMISSION',
        message: `Unknown plugin permission "${permission}". Allowed permissions: ${ALLOWED_PLUGIN_PERMISSIONS.join(', ')}.`,
        path: manifestPath,
      });
    }
  }

  if (manifest.desktop?.htmlEntry) {
    const htmlPath = validateRelativeEntry(
      resolvedPluginDir,
      rootRealPath,
      manifest.desktop.htmlEntry,
      'desktop.htmlEntry',
      issues
    );
    if (htmlPath) {
      validateHtmlFile(htmlPath, manifest.desktop.htmlEntry, issues);
    }
  }

  if (manifest.desktop?.entry) {
    validateRelativeEntry(
      resolvedPluginDir,
      rootRealPath,
      manifest.desktop.entry,
      'desktop.entry',
      issues
    );
  }

  if (manifest.backend?.entry) {
    validateRelativeEntry(
      resolvedPluginDir,
      rootRealPath,
      manifest.backend.entry,
      'backend.entry',
      issues
    );
  }

  for (const [index, slot] of (manifest.desktop?.slots ?? []).entries()) {
    if (slot.htmlEntry) {
      const slotHtmlPath = validateRelativeEntry(
        resolvedPluginDir,
        rootRealPath,
        slot.htmlEntry,
        `desktop.slots[${index}].htmlEntry`,
        issues
      );
      if (slotHtmlPath) {
        validateHtmlFile(slotHtmlPath, slot.htmlEntry, issues);
      }
    }
  }

  for (const [index, tab] of (manifest.desktop?.tabs ?? []).entries()) {
    if (tab.htmlEntry) {
      const tabHtmlPath = validateRelativeEntry(
        resolvedPluginDir,
        rootRealPath,
        tab.htmlEntry,
        `desktop.tabs[${index}].htmlEntry`,
        issues
      );
      if (tabHtmlPath) {
        validateHtmlFile(tabHtmlPath, tab.htmlEntry, issues);
      }
    }
  }

  return {
    valid: issues.length === 0,
    pluginDir: resolvedPluginDir,
    manifestPath,
    manifest,
    issues,
  };
}
