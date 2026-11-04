// ESM module for better-sqlite3 in SEA
// This module resolves the native addon at runtime using import.meta.resolve

import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync, copyFileSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';

let nativeInstance = null;

async function loadNativeAddon() {
  // Resolve the native addon from SEA assets at runtime
  const nativePath = await import.meta.resolve('#better_sqlite3.node');
  
  if (!nativePath) {
    throw new Error('Could not find better-sqlite3 native addon in SEA assets');
  }
  
  // Convert file:// URL to path
  const nativePathStr = fileURLToPath(nativePath);
  
  if (!existsSync(nativePathStr)) {
    throw new Error('Native addon not found at: ' + nativePathStr);
  }
  
  // Copy to temp dir for require()
  const tmpDir = mkdtempSync(join(tmpdir(), 'zavorth-sqlite3-'));
  const destPath = join(tmpdir(), 'zavorth-sqlite3-' + Date.now(), 'better_sqlite3.node');
  
  // Ensure directory exists
  const { mkdirSync } = await import('fs');
  mkdirSync(dirname(destPath), { recursive: true });
  
  copyFileSync(nativePathStr, destPath);
  
  // Load the native addon
  const native = await import(destPath);
  return native.default;
}

async function getNativeAddon() {
  if (!nativeInstance) {
    nativeInstance = await loadNativeAddon();
  }
  return nativeInstance;
}

// Export a minimal better-sqlite3 compatible API
export class Database {
  constructor(filename) {
    this.initPromise = this.init(filename);
  }
  
  async init(filename) {
    const native = await getNativeAddon();
    this.db = new native.Database(filename);
    return this;
  }
  
  async prepare(sql) {
    await this.initPromise;
    return this.db.prepare(sql);
  }
  
  async exec(sql) {
    await this.initPromise;
    return this.db.exec(sql);
  }
  
  async close() {
    await this.initPromise;
    return this.db.close();
  }
  
  async checkpoint() {
    await this.initPromise;
    return this.db.checkpoint();
  }
  
  async backup(filename) {
    await this.initPromise;
    return this.db.backup(filename);
  }
  
  async serialize() {
    await this.initPromise;
    return this.db.serialize();
  }
  
  async interrupt() {
    await this.initPromise;
    return this.db.interrupt();
  }
  
  async function(name, options) {
    await this.initPromise;
    return this.db.function(name, options);
  }
  
  async aggregate(name, options) {
    await this.initPromise;
    return this.db.aggregate(name, options);
  }
  
  async table(name) {
    await this.initPromise;
    return this.db.table(name);
  }
  
  async pragma(pragma) {
    await this.initPromise;
    return this.db.pragma(pragma);
  }
  
  async getJournalMode() {
    await this.initPromise;
    return this.db.journal_mode;
  }
  
  async setJournalMode(value) {
    await this.initPromise;
    this.db.journal_mode = value;
  }
  
  async getDefaultSafeIntegers() {
    await this.initPromise;
    return this.db.defaultSafeIntegers;
  }
  
  async setDefaultSafeIntegers(value) {
    await this.initPromise;
    this.db.defaultSafeIntegers = value;
  }
}
 
export default Database;