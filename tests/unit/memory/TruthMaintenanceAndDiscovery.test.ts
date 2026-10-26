import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { KnowledgeGraphStore } from '../../../src/domain/memory/infrastructure/graph/KnowledgeGraphStore.js';
import { AutonomousMemoryConsolidationService } from '../../../src/domain/memory/application/services/AutonomousMemoryConsolidationService.js';
import { ProjectEvolutionMemoryService } from '../../../src/shared/infrastructure/storage/ProjectEvolutionMemoryService.js';
import { SessionPersistenceService, type StoredSession } from '../../../src/shared/infrastructure/storage/SessionPersistenceService.js';
import {
  NaturalCapabilityDiscoveryService,
  createActivateCapabilitiesToolDescriptor,
} from '../../../src/domain/execution/infrastructure/agent/NaturalCapabilityDiscoveryService.js';
import type { ActorIdentity, ActorTopologyMetadata } from '../../../src/domain/governance/domain/actors/ActorIdentity.js';
import type { ChannelCapabilityProfile, SensoryMeshCapability } from '../../../src/contracts/channel/ChannelCapabilityContract.js';

describe('Phase 4: Truth Maintenance, Auto-Discovery & Sensory Mesh', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-phase4-test-'));
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  describe('KnowledgeGraphStore Truth Maintenance & Bi-Temporal Invariants', () => {
    it('manages node lifecycle with bi-temporal validity and supersedes old facts', () => {
      const graphFile = path.join(tempDir, 'graph.json');
      const store = new KnowledgeGraphStore(graphFile);

      // 1. Insert original fact
      const original = store.upsertNode(
        'fact:db-engine',
        'Postgres Database',
        'concept',
        { engine: 'postgres' },
        'Primary database is PostgreSQL',
        1,
        {
          actorId: 'actor-developer',
          scope: 'shared',
          status: 'active',
          validFrom: '2026-01-01T00:00:00.000Z',
        },
      );

      expect(original.isNew).toBe(true);
      expect(original.node.actorId).toBe('actor-developer');
      expect(original.node.status).toBe('active');

      // 2. Insert updated fact and supersede original
      const updated = store.upsertNode(
        'fact:db-engine-v2',
        'SQLite Database',
        'concept',
        { engine: 'sqlite' },
        'Migrated database to local SQLite',
        1,
        {
          actorId: 'actor-architect',
          scope: 'shared',
          status: 'active',
          validFrom: '2026-06-01T00:00:00.000Z',
        },
      );

      const superseded = store.supersedeNode(
        'fact:db-engine',
        'fact:db-engine-v2',
        'Architectural decision migrated backend to SQLite',
      );
      expect(superseded).toBe(true);

      // 3. Query active nodes - only the new active node should appear
      const activeNodes = store.queryNodes({ status: 'active' });
      expect(activeNodes.map((n) => n.id)).toContain('fact:db-engine-v2');
      expect(activeNodes.map((n) => n.id)).not.toContain('fact:db-engine');

      // 4. Query all nodes - both appear, original has validUntil and supersededBy
      const allNodes = store.queryNodes({ status: 'all' });
      const oldFact = allNodes.find((n) => n.id === 'fact:db-engine');
      expect(oldFact).toBeDefined();
      expect(oldFact?.status).toBe('superseded');
      expect(oldFact?.supersededBy).toBe('fact:db-engine-v2');
      expect(oldFact?.validUntil).toBeDefined();
    });
  });

  describe('AutonomousMemoryConsolidationService Contradiction Resolution', () => {
    const sId1 = 'ses_contradict_1';
    const sId2 = 'ses_contradict_2';
    const sId3 = 'ses_contradict_graph_1';
    const sId4 = 'ses_contradict_graph_2';

    beforeEach(() => {
      ProjectEvolutionMemoryService.clearRules();
    });

    afterEach(() => {
      SessionPersistenceService.deleteSession(sId1);
      SessionPersistenceService.deleteSession(sId2);
      SessionPersistenceService.deleteSession(sId3);
      SessionPersistenceService.deleteSession(sId4);
      ProjectEvolutionMemoryService.clearRules();
    });

    it('detects contradiction and supersedes older conflicting rule', () => {
      // Establish existing rule
      const initialRule = ProjectEvolutionMemoryService.addRule(
        'testing',
        'Use Jest for testing desktop frontend components and backend services.',
      );
      expect(ProjectEvolutionMemoryService.listRules().some((r) => r.id === initialRule.id)).toBe(true);

      // Now create sessions advocating Vitest
      const s1: StoredSession = {
        id: sId1,
        title: 'Session Vitest 1',
        createdAt: Date.now() - 4000,
        updatedAt: Date.now(),
        messages: [{ role: 'user', content: 'We must use vitest for desktop frontend components.' }],
        todos: [],
      };
      const s2: StoredSession = {
        id: sId2,
        title: 'Session Vitest 2',
        createdAt: Date.now() - 1000,
        updatedAt: Date.now(),
        messages: [{ role: 'user', content: 'Vitest desktop testing is now the standard for all UI work.' }],
        todos: [],
      };
      SessionPersistenceService.saveSession(s1);
      SessionPersistenceService.saveSession(s2);

      const consolidator = new AutonomousMemoryConsolidationService({ projectRoot: tempDir });
      const report = consolidator.consolidate({
        minOccurrences: 2,
        minConfidence: 0.6,
        projectRoot: tempDir,
      });

      expect(report.factsExtracted.length).toBeGreaterThan(0);
      expect(report.factsSuperseded).toBeGreaterThanOrEqual(1);

      // Verify old Jest rule was archived (truth maintenance) — still on disk
      const allRules = ProjectEvolutionMemoryService.listRules({ includeSuperseded: true });
      const jestRule = allRules.find((r) => r.id === initialRule.id);
      expect(jestRule).toBeDefined();
      expect(jestRule?.status).toBe('superseded');
      expect(jestRule?.supersededBy).toBeDefined();
      expect(jestRule?.supersededAt).toBeDefined();

      // Default listing excludes archived rules
      const activeRules = ProjectEvolutionMemoryService.listRules();
      expect(activeRules.some((r) => r.id === initialRule.id)).toBe(false);

      // Verify new Vitest rule is active
      const vitestRule = activeRules.find((r) => r.rule.toLowerCase().includes('vitest'));
      expect(vitestRule).toBeDefined();
    });

    it('records a supersedes edge in the knowledge graph when a graphStore is injected', () => {
      // Establish existing rule
      const initialRule = ProjectEvolutionMemoryService.addRule(
        'testing',
        'Use Jest for testing desktop frontend components and backend services.',
      );

      const s3: StoredSession = {
        id: 'ses_contradict_graph_1',
        title: 'Session Vitest Graph 1',
        createdAt: Date.now() - 4000,
        updatedAt: Date.now(),
        messages: [{ role: 'user', content: 'We must use vitest for desktop frontend components.' }],
        todos: [],
      };
      const s4: StoredSession = {
        id: 'ses_contradict_graph_2',
        title: 'Session Vitest Graph 2',
        createdAt: Date.now() - 1000,
        updatedAt: Date.now(),
        messages: [{ role: 'user', content: 'Vitest desktop testing is now the standard for all UI work.' }],
        todos: [],
      };
      SessionPersistenceService.saveSession(s3);
      SessionPersistenceService.saveSession(s4);

      const graphStore = new KnowledgeGraphStore(path.join(tempDir, 'graph'));
      const consolidator = new AutonomousMemoryConsolidationService({
        projectRoot: tempDir,
        graphStore,
      });
      const report = consolidator.consolidate({
        minOccurrences: 2,
        minConfidence: 0.6,
        projectRoot: tempDir,
      });

      expect(report.factsSuperseded).toBeGreaterThanOrEqual(1);

      // Superseded rule node materialized with the stable memory:rule: id
      const supersededNodeId = `memory:rule:${initialRule.id}`;
      const supersededNode = graphStore.getNode(supersededNodeId);
      expect(supersededNode).toBeDefined();
      expect(supersededNode?.status).toBe('superseded');
      expect(supersededNode?.supersededBy).toMatch(/^memory:rule:/);

      // Canonical supersedes edge: successor -> superseded
      const supersedesEdges = graphStore
        .getAllEdges()
        .filter((e) => e.relation === 'supersedes' && e.targetId === supersededNodeId);
      expect(supersedesEdges).toHaveLength(1);
      expect(supersedesEdges[0]?.sourceId).toBe(supersededNode?.supersededBy);

      // Successor node exists and stays active
      const successorNode = supersededNode?.supersededBy
        ? graphStore.getNode(supersededNode.supersededBy)
        : undefined;
      expect(successorNode).toBeDefined();
      expect(successorNode?.status).toBe('active');

      // Rule archival also holds on disk
      const archived = ProjectEvolutionMemoryService.listRules({ includeSuperseded: true })
        .find((r) => r.id === initialRule.id);
      expect(archived?.status).toBe('superseded');
      expect(archived?.supersededBy).toBeDefined();
    });
  });

  describe('NaturalCapabilityDiscoveryService Auto-Embedding MCP & Mid-Turn Pulling', () => {
    it('indexes external MCP tools and activates capabilities via meta-tool descriptor', async () => {
      const discovery = new NaturalCapabilityDiscoveryService();

      // Index dynamically discovered MCP tools
      const count = discovery.indexMcpTools([
        {
          name: 'mcp_docker_sandbox',
          description: 'Spin up and manage isolated Docker containers and ephemeral sandboxes.',
          group: 'infrastructure',
          risk: 'safe',
        },
        {
          name: 'mcp_brave_search',
          description: 'Perform real-time web lookups and web research across news and documentation.',
          group: 'web-research',
          risk: 'safe',
        },
      ]);

      expect(count).toBe(2);
      expect(discovery.listIndexedMcpTools()).toHaveLength(2);

      // Create activate_capabilities tool descriptor
      const descriptor = createActivateCapabilitiesToolDescriptor(discovery);
      expect(descriptor.name).toBe('activate_capabilities');
      expect(descriptor.dangerLevel).toBe('safe');

      // Mid-turn activation call from LLM
      const result = await descriptor.execute({
        query: 'I need to run an isolated docker container sandbox',
        tools: ['mcp_docker_sandbox'],
      });

      expect(result.activatedTools).toContain('mcp_docker_sandbox');
      expect(result.summary).toContain('Activated');
    });
  });

  describe('Sensory Mesh Channels & Actor Topology', () => {
    it('supports sensory mesh modality declarations on channel profiles and topology on actors', () => {
      const sensoryMesh: SensoryMeshCapability = {
        supportedModalities: ['streaming_text', 'voice_duplex', 'interactive_cards'],
        streamingEnabled: true,
        duplexAudioCapable: true,
        canvasRenderingCapable: false,
        binaryPayloadLimitBytes: 10485760,
      };

      const profile: ChannelCapabilityProfile = {
        channel: 'telegram',
        label: 'Telegram Voice & Text Channel',
        renderTarget: 'telegram',
        required: true,
        nativeMode: 'telegram_inline_keyboard',
        support: {
          buttons: true,
          menus: true,
          pagetion: true,
          tables: false,
          lists: true,
          safeMarkdown: true,
          attachments: true,
          qrLogin: false,
          threadBinding: true,
          fallbackText: true,
        },
        limits: {
          maxTextLength: 4096,
          maxActionsPerRow: 3,
          maxButtons: 20,
        },
        fallbackStrategy: 'text-fallback',
        commandSurface: ['/help', '/status'],
        sensoryMesh,
        safety: {
          mentionsSafe: true,
          mutatingActionsRequireApproval: true,
          untrustedContentDelimited: true,
          rawSecretsSerialized: false,
        },
      };

      expect(profile.sensoryMesh?.duplexAudioCapable).toBe(true);
      expect(profile.sensoryMesh?.supportedModalities).toContain('voice_duplex');

      const topology: ActorTopologyMetadata = {
        uri: 'actor://zavorth.casa/house-alpha/resident-1',
        interactionScope: 'house',
        houseId: 'house-alpha',
        sharedWithHouse: true,
      };

      const actor: ActorIdentity = {
        actorId: 'act-resident-1',
        surface: 'telegram',
        platformActorRef: 'tg-user-9988',
        displayName: 'Resident One',
        kind: 'owner',
        status: 'active',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        topology,
      };

      expect(actor.topology?.interactionScope).toBe('house');
      expect(actor.topology?.houseId).toBe('house-alpha');
    });
  });
});
