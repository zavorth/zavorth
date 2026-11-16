import { describe, expect, it, beforeEach, afterEach } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { GitMarkdownWikiService } from '../../../src/domain/memory/application/GitMarkdownWikiService.js';
import { WikiTool } from '../../../src/domain/ecosystem/tools/WikiTool.js';
import { WikiSubsystem } from '../../../src/domain/memory/application/WikiSubsystem.js';
import { SystemConfigTool } from '../../../src/domain/ecosystem/tools/SystemConfigTool.js';
import { SubsystemRegistry } from '../../../src/domain/governance/infrastructure/self-modification/SubsystemRegistry.js';

describe('GitMarkdownWikiService', () => {
  let tmpWikiDir: string;
  let service: GitMarkdownWikiService;

  beforeEach(() => {
    tmpWikiDir = path.join(os.tmpdir(), `zavorth_wiki_test_${Date.now()}_${Math.random().toString(36).slice(2)}`);
    service = new GitMarkdownWikiService({
      storageDir: tmpWikiDir,
      autoGitCommit: false, // disable actual git commits in unit test isolation
    });
  });

  afterEach(() => {
    try {
      if (fs.existsSync(tmpWikiDir)) {
        fs.rmSync(tmpWikiDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup error
    }
  });

  it('automatically seeds default doctrine pages on initialization', () => {
    const pages = service.listPages();
    expect(pages.length).toBeGreaterThanOrEqual(3);

    const titles = pages.map((p) => p.title);
    expect(titles.some((t) => t.includes('Clean Architecture'))).toBe(true);
    expect(titles.some((t) => t.includes('Clean Code'))).toBe(true);
    expect(titles.some((t) => t.includes('English-First'))).toBe(true);

    // Verify .md files physically exist on disk
    const diskFiles = fs.readdirSync(tmpWikiDir).filter((f) => f.endsWith('.md'));
    expect(diskFiles.length).toBeGreaterThanOrEqual(3);
  });

  it('creates and persists a new wiki page with frontmatter to disk', () => {
    const upsertRes = service.upsertPage({
      title: 'ADR-042: Bounded Context Isolation',
      body: '# ADR-042: Bounded Context Isolation\n\nAll domain events must cross ports.',
      tags: ['adr', 'architecture', 'boundaries'],
    });

    expect(upsertRes.ok).toBe(true);
    expect(upsertRes.page).not.toBeNull();
    expect(upsertRes.page?.pageId).toBe('adr-042-bounded-context-isolation');

    const filePath = path.join(tmpWikiDir, 'adr-042-bounded-context-isolation.md');
    expect(fs.existsSync(filePath)).toBe(true);

    const fileContent = fs.readFileSync(filePath, 'utf-8');
    expect(fileContent).toContain('---');
    expect(fileContent).toContain('pageId: adr-042-bounded-context-isolation');
    expect(fileContent).toContain('"adr"');
    expect(fileContent).toContain('All domain events must cross ports.');
  });

  it('round-trips source artifact ids through markdown frontmatter', () => {
    const sourceArtifactIds = ['artifact:intent-model2-wiki', 'artifact:follow-up'];
    const upsertRes = service.upsertPage({
      title: 'Runtime Memory Provenance',
      body: 'The source artifact must survive a disk reload.',
      tags: ['runtime'],
      sourceArtifactIds,
    });

    expect(upsertRes.ok).toBe(true);

    const reloaded = new GitMarkdownWikiService({
      storageDir: tmpWikiDir,
      autoGitCommit: false,
    });
    const page = reloaded.getPage('runtime-memory-provenance');

    expect(page?.sourceArtifactIds).toEqual(sourceArtifactIds);
  });

  it('reads and synchronizes pages created externally on disk', () => {
    const externalFile = path.join(tmpWikiDir, 'manual-page.md');
    fs.writeFileSync(
      externalFile,
      `---
pageId: manual-page
title: "Manual Page"
slug: manual-page
status: published
updatedAt: 2026-10-31T09:00:00.000Z
author: "Lead Architect"
version: 1
tags: ["manual", "ops"]
sourceArtifactIds: []
---

# Manual Page
External human modification.`,
      'utf-8',
    );

    const loaded = service.getPage('manual-page');
    expect(loaded).not.toBeNull();
    expect(loaded?.title).toBe('Manual Page');
    expect(loaded?.tags).toContain('manual');
    expect(loaded?.body).toContain('External human modification.');
  });

  it('searches pages with relevance ranking across titles, tags, and content', () => {
    service.upsertPage({
      title: 'Memory Subsystem Architecture',
      body: 'Details on SQLite encrypted storage and vector retrieval.',
      tags: ['memory', 'sqlite'],
    });

    service.upsertPage({
      title: 'Channel Adapters',
      body: 'Telegram and Discord message ingress.',
      tags: ['channels'],
    });

    const searchRes = service.searchPages({ query: 'sqlite' });
    expect(searchRes.ok).toBe(true);
    expect(searchRes.pages.length).toBeGreaterThanOrEqual(1);
    expect(searchRes.pages[0].title).toBe('Memory Subsystem Architecture');
  });

  it('updates an existing page and increments its version', () => {
    service.upsertPage({
      title: 'Living Spec',
      body: 'Version 1 content.',
      tags: ['spec'],
    });

    const v1 = service.getPage('living-spec');
    expect(v1?.version).toBe(1);

    service.upsertPage({
      title: 'Living Spec',
      body: 'Version 2 updated content with new requirements.',
      tags: ['spec', 'updated'],
    });

    const v2 = service.getPage('living-spec');
    expect(v2?.version).toBe(2);
    expect(v2?.body).toContain('Version 2');
    expect(v2?.tags).toContain('updated');
  });

  it('deletes a page from memory and disk', () => {
    service.upsertPage({
      title: 'Transient Notes',
      body: 'Temporary scratchpad notes.',
      tags: ['temp'],
    });

    const pageId = 'transient-notes';
    expect(service.getPage(pageId)).not.toBeNull();

    const deleted = service.deletePage(pageId);
    expect(deleted).toBe(true);
    expect(service.getPage(pageId)).toBeNull();
    expect(fs.existsSync(path.join(tmpWikiDir, `${pageId}.md`))).toBe(false);
  });

  it('exports wiki documentation to DOCX and Markdown via Document Plane', async () => {
    const mdExport = await service.exportWiki({ format: 'markdown' });
    expect(mdExport.ok).toBe(true);
    expect(mdExport.format).toBe('markdown');
    expect(fs.existsSync(mdExport.filePath)).toBe(true);

    const docxExport = await service.exportWiki({ format: 'docx' });
    expect(docxExport.ok).toBe(true);
    expect(docxExport.format).toBe('docx');
    expect(docxExport.byteLength).toBeGreaterThan(500);
    expect(fs.existsSync(docxExport.filePath)).toBe(true);
  });
});

describe('WikiTool', () => {
  let tmpWikiDir: string;
  let tool: WikiTool;

  beforeEach(() => {
    tmpWikiDir = path.join(os.tmpdir(), `zavorth_wiki_tool_${Date.now()}`);
    // Configure singleton service
    GitMarkdownWikiService.getInstance({
      storageDir: tmpWikiDir,
      autoGitCommit: false,
    });
    tool = new WikiTool();
  });

  afterEach(() => {
    try {
      if (fs.existsSync(tmpWikiDir)) {
        fs.rmSync(tmpWikiDir, { recursive: true, force: true });
      }
    } catch {
      // Ignore
    }
  });

  it('executes create, get, list, search, and export actions through tool interface', async () => {
    // 1. Create
    const createStr = await tool.execute({
      action: 'create',
      title: 'Security Boundary Protocol',
      body: '# Security Boundary\n\nAll external tokens must be hashed.',
      tags: ['security', 'vault'],
    });
    const createRes = JSON.parse(createStr);
    expect(createRes.ok).toBe(true);

    // 2. Get
    const getStr = await tool.execute({
      action: 'get',
      page_id: 'security-boundary-protocol',
    });
    const getRes = JSON.parse(getStr);
    expect(getRes.ok).toBe(true);
    expect(getRes.page.title).toBe('Security Boundary Protocol');

    // 3. List
    const listStr = await tool.execute({ action: 'list' });
    const listRes = JSON.parse(listStr);
    expect(listRes.ok).toBe(true);
    expect(listRes.count).toBeGreaterThanOrEqual(1);

    // 4. Search
    const searchStr = await tool.execute({ action: 'search', query: 'hashed' });
    const searchRes = JSON.parse(searchStr);
    expect(searchRes.ok).toBe(true);
    expect(searchRes.pages.length).toBeGreaterThanOrEqual(1);

    // 5. Export
    const exportStr = await tool.execute({
      action: 'export',
      page_id: 'security-boundary-protocol',
      format: 'markdown',
    });
    const exportRes = JSON.parse(exportStr);
    expect(exportRes.ok).toBe(true);
    expect(exportRes.format).toBe('markdown');
  });
});

describe('WikiSubsystem via SystemConfigTool', () => {
  it('exposes wiki-plane in system_config and allows self-modification', async () => {
    const registry = new SubsystemRegistry();
    const service = new GitMarkdownWikiService({
      storageDir: path.join(os.tmpdir(), `zavorth_wiki_subsys_${Date.now()}`),
      autoGitCommit: false,
    });
    const subsystem = new WikiSubsystem(service);
    registry.register(subsystem);

    const configTool = new SystemConfigTool({ registry });

    // 1. List
    const listStr = await configTool.execute({ action: 'list' });
    const listRes = JSON.parse(listStr);
    expect(listRes.subsystems.some((s: { id: string }) => s.id === 'wiki-plane')).toBe(true);

    // 2. Get
    const getStr = await configTool.execute({ action: 'get', subsystemId: 'wiki-plane' });
    const getRes = JSON.parse(getStr);
    expect(getRes.subsystemId).toBe('wiki-plane');
    expect(getRes.state.config.autoGitCommit).toBe(false);

    // 3. Configure
    const configStr = await configTool.execute({
      action: 'configure',
      subsystemId: 'wiki-plane',
      change: {
        autoGitCommit: true,
        gitAuthorName: 'Custom Autonomous Maintainer',
      },
    });
    const configRes = JSON.parse(configStr);
    expect(configRes.status).toBe('applied');

    expect(service.getConfig().autoGitCommit).toBe(true);
    expect(service.getConfig().gitAuthorName).toBe('Custom Autonomous Maintainer');

    // 4. Validation error
    const invalidStr = await configTool.execute({
      action: 'configure',
      subsystemId: 'wiki-plane',
      change: {
        autoGitCommit: 'invalid_boolean',
      },
    });
    const invalidRes = JSON.parse(invalidStr);
    expect(invalidRes.status).toBe('invalid');

    // 5. Snapshot and restore
    const snapshot = subsystem.snapshot();
    await subsystem.apply({ gitAuthorName: 'Another Author' });
    expect(service.getConfig().gitAuthorName).toBe('Another Author');
    await subsystem.restore(snapshot);
    expect(service.getConfig().gitAuthorName).toBe('Custom Autonomous Maintainer');
  });
});
