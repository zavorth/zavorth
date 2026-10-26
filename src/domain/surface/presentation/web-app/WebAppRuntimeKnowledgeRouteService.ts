import * as http from 'http';

import { isLoopbackRemoteAddress, resolveLearningLoopApiUserId } from '../../../security/application/ZavorthLearningWriteAuth.js';
import { buildLearnedKnowledgeHub } from '../../../../domain/memory/learned-knowledge/LearnedKnowledgeHub.js';
import { buildLearnedKnowledgeStory } from '../../../../domain/memory/learned-knowledge/LearnedKnowledgeStoryService.js';
import { buildLearnedKnowledgeAdvanced } from '../../../../domain/memory/learned-knowledge/LearnedKnowledgeAdvanced.js';
import { LearnedKnowledgePlaneService } from '../../../../domain/memory/learned-knowledge/LearnedKnowledgePlaneService.js';
import { AboutYouService } from '../../../../domain/memory/learned-knowledge/AboutYouService.js';
import { queryKnowledgeFacts, previewKnowledgeConsolidate } from '../../../../domain/memory/learned-knowledge/KnowledgeFactsRecall.js';

import type { WebAppRuntimeRouteDeps } from './WebAppRuntimeRouteService.js';
import type { WebAppRuntimeStateRouteService } from './WebAppRuntimeStateRouteService.js';

export class WebAppRuntimeKnowledgeRouteService {
  public constructor(private readonly service: WebAppRuntimeStateRouteService) {}

  public async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
    url: URL,
    pathname: string,
    deps: WebAppRuntimeRouteDeps,
  ): Promise<boolean> {
    if (pathname === '/api/knowledge/hub' && req.method === 'GET') {
      try {
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        const authUserId = authIdentity ? String(authIdentity.userId || '').trim() : '';
        const requestedUserId = String(url.searchParams.get('userId') || '').trim();
        const resolved = resolveLearningLoopApiUserId({
          requestedUserId,
          authUserId,
          allowLocalUiWithoutAuth: isLoopback,
        });
        if (resolved.ok === false) {
          const status = resolved.error === 'auth_required' ? 401 : 403;
          deps.writeJson(res, { ok: false, error: resolved.error }, status);
          return true;
        }
        const hub = buildLearnedKnowledgeHub({
          userId: resolved.userId,
          projectRoot: process.cwd(),
        });
        deps.writeJson(res, hub, 200);
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            // Avoid leaking stack/paths in error bodies.
            error: 'knowledge_hub_failed',
          },
          500,
        );
        return true;
      }
    }

    if (pathname === '/api/knowledge/story' && req.method === 'GET') {
      try {
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        const authUserId = authIdentity ? String(authIdentity.userId || '').trim() : '';
        const requestedUserId = String(url.searchParams.get('userId') || '').trim();
        const resolved = resolveLearningLoopApiUserId({
          requestedUserId,
          authUserId,
          allowLocalUiWithoutAuth: isLoopback,
        });
        if (resolved.ok === false) {
          const status = resolved.error === 'auth_required' ? 401 : 403;
          deps.writeJson(res, { ok: false, error: resolved.error }, status);
          return true;
        }
        const days = Math.max(1, Math.min(90, Number(url.searchParams.get('days') || 7) || 7));
        const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 24) || 24));
        const story = buildLearnedKnowledgeStory({
          userId: resolved.userId,
          projectRoot: process.cwd(),
          windowDays: days,
          limit,
        });
        deps.writeJson(res, story, 200);
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'knowledge_story_failed',
          },
          500,
        );
        return true;
      }
    }

    if (pathname === '/api/knowledge/advanced' && req.method === 'GET') {
      try {
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        if (!isLoopback && !authIdentity) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'auth_required',
              detail: 'Authenticated session required when Control is network-exposed (non-loopback).',
            },
            401,
          );
          return true;
        }
        const advanced = buildLearnedKnowledgeAdvanced({ projectRoot: process.cwd() });
        deps.writeJson(res, { ok: true, ...advanced }, 200);
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'knowledge_advanced_failed',
          },
          500,
        );
        return true;
      }
    }

    if (pathname === '/api/knowledge/pack' && req.method === 'GET') {
      try {
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        const authUserId = authIdentity ? String(authIdentity.userId || '').trim() : '';
        const requestedUserId = String(url.searchParams.get('userId') || '').trim();
        const resolved = resolveLearningLoopApiUserId({
          requestedUserId,
          authUserId,
          allowLocalUiWithoutAuth: isLoopback,
        });
        if (resolved.ok === false) {
          const status = resolved.error === 'auth_required' ? 401 : 403;
          deps.writeJson(res, { ok: false, error: resolved.error }, status);
          return true;
        }
        const query = String(url.searchParams.get('query') || url.searchParams.get('q') || '').trim();
        const budget = Math.min(8000, Math.max(256, Number(url.searchParams.get('budget') || 1200) || 1200));
        const pack = new LearnedKnowledgePlaneService({ projectRoot: process.cwd() }).buildPack({
          userId: resolved.userId,
          userMessage: query || null,
          surface: 'control',
          projectRoot: process.cwd(),
          tokenBudget: budget,
        });
        deps.writeJson(res, { ok: true, ...pack }, 200);
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'knowledge_pack_failed',
          },
          500,
        );
        return true;
      }
    }

    if (pathname === '/api/knowledge/about' && (req.method === 'GET' || req.method === 'POST')) {
      try {
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        const authUserId = authIdentity ? String(authIdentity.userId || '').trim() : '';
        const requestedUserId = String(url.searchParams.get('userId') || '').trim();
        const resolved = resolveLearningLoopApiUserId({
          requestedUserId,
          authUserId,
          allowLocalUiWithoutAuth: isLoopback,
        });
        if (resolved.ok === false) {
          const status = resolved.error === 'auth_required' ? 401 : 403;
          deps.writeJson(res, { ok: false, error: resolved.error }, status);
          return true;
        }
        const about = new AboutYouService({ projectRoot: process.cwd() });
        if (req.method === 'GET') {
          const snap = about.buildSnapshot(resolved.userId);
          deps.writeJson(res, { ok: true, ...snap }, 200);
          return true;
        }
        // POST action=propose|approve|reject|forget|export|propose-learning
        const action = String(url.searchParams.get('action') || '')
          .trim()
          .toLowerCase();
        const id = String(url.searchParams.get('id') || '').trim();
        const key = String(url.searchParams.get('key') || '').trim();
        const value = String(url.searchParams.get('value') || '').trim();
        if (action === 'propose') {
          const result = about.propose(resolved.userId, { key, value });
          deps.writeJson(res, { ok: result.ok, text: result.text, draft: result.draft }, result.ok ? 200 : 400);
          return true;
        }
        if (action === 'approve') {
          const result = about.approve(resolved.userId, id || key);
          deps.writeJson(res, { ok: result.ok, text: result.text, fact: result.fact }, result.ok ? 200 : 400);
          return true;
        }
        if (action === 'reject') {
          const result = about.reject(resolved.userId, id || key);
          deps.writeJson(res, { ok: result.ok, text: result.text }, result.ok ? 200 : 400);
          return true;
        }
        if (action === 'forget') {
          const result = about.forget(resolved.userId, id || key);
          deps.writeJson(res, { ok: result.ok, text: result.text }, result.ok ? 200 : 400);
          return true;
        }
        if (action === 'export') {
          const result = about.exportProfile(resolved.userId);
          deps.writeJson(res, { ok: result.ok, text: result.text, path: result.path }, result.ok ? 200 : 400);
          return true;
        }
        if (action === 'propose-learning') {
          const result = about.proposeFromLearning(resolved.userId);
          deps.writeJson(res, { ok: result.ok, text: result.text, proposed: result.proposed }, 200);
          return true;
        }
        deps.writeJson(
          res,
          {
            ok: false,
            error: 'unknown_action',
            detail: 'Use action=propose|approve|reject|forget|export|propose-learning',
          },
          400,
        );
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          },
          500,
        );
        return true;
      }
    }

    if (pathname === '/api/knowledge/facts' && req.method === 'GET') {
      try {
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        if (!isLoopback && !authIdentity) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'auth_required',
              detail: 'Authenticated session required when Control is network-exposed (non-loopback).',
            },
            401,
          );
          return true;
        }
        const query = String(url.searchParams.get('query') || url.searchParams.get('q') || '').trim();
        if (!query) {
          deps.writeJson(res, { ok: false, error: 'query is required' }, 400);
          return true;
        }
        const topK = Math.min(20, Math.max(1, Number(url.searchParams.get('topK') || 6) || 6));
        const budget = Math.min(6000, Math.max(256, Number(url.searchParams.get('budget') || 1800) || 1800));
        const result = queryKnowledgeFacts({
          query,
          topK,
          contextTokenBudget: budget,
          projectRoot: process.cwd(),
        });
        deps.writeJson(
          res,
          {
            ok: true,
            pillar: 'knowledge',
            productLabel: 'Knowledge',
            recall: result,
            hits: result.hits,
          },
          200,
        );
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          },
          500,
        );
        return true;
      }
    }

    if (pathname === '/api/knowledge/consolidate' && req.method === 'GET') {
      try {
        const isLoopback = isLoopbackRemoteAddress(req.socket?.remoteAddress);
        const authIdentity = deps.auth?.resolveAuthenticatedIdentity?.(req) || null;
        if (!isLoopback && !authIdentity) {
          deps.writeJson(
            res,
            {
              ok: false,
              error: 'auth_required',
              detail: 'Authenticated session required when Control is network-exposed (non-loopback).',
            },
            401,
          );
          return true;
        }
        const preview = previewKnowledgeConsolidate({
          projectRoot: process.cwd(),
          sessionSummary: String(url.searchParams.get('summary') || '').trim() || null,
        });
        deps.writeJson(res, { ok: true, ...preview }, 200);
        return true;
      } catch (error: unknown) {
        deps.writeJson(
          res,
          {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          },
          500,
        );
        return true;
      }
    }

    return false;
  }
}
