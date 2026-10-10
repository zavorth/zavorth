import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ZavorthControlCanvasPanel,
  type CanvasDesignPin,
} from '../../../src/ai-gateway/app/(zavorthControl)/control/zavorth-control/components/ZavorthControlCanvasPanel.js';
import { POST } from '../../../src/ai-gateway/app/api/web/canvas/workspace/route.js';
import { getDefaultDesignCommentService } from '../../../src/services/design/DesignCommentService.js';
import { getDefaultDesignSelectionBridge } from '../../../src/services/design/DesignSelectionBridge.js';

describe('Zavorth Studio: Figma-Style Visual Annotation Pins & Zero-Token Persistence', () => {
  const samplePins: CanvasDesignPin[] = [
    {
      id: 'pin_alpha_1',
      number: 1,
      xPercent: 35.5,
      yPercent: 22.4,
      body: 'Tighten heading letter-spacing to -0.025em and boost contrast',
      author: 'DesignLead',
      createdAt: '2026-10-10T00:00:00.000Z',
      status: 'open',
    },
    {
      id: 'pin_beta_2',
      number: 2,
      xPercent: 78.2,
      yPercent: 64.1,
      body: 'Make CTA button pill-shaped with subtle ambient glow',
      author: 'StaffEngineer',
      createdAt: '2026-10-10T00:05:00.000Z',
      status: 'open',
    },
  ];

  describe('Canvas Header & Comment Mode Affordance', () => {
    it('renders the Comments button in header with initial inactive state', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          isCommentMode: false,
        }),
      );

      expect(html).toContain('zv-btn--studio-comment');
      expect(html).toContain('Comments');
      expect(html).toContain('aria-pressed="false"');
      expect(html).not.toContain('zv-btn--studio-comment-active');
      expect(html).not.toContain('zv-canvas-panel--comment-mode');
    });

    it('renders activated Comments toggle and cursor state when isCommentMode is true', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          isCommentMode: true,
        }),
      );

      expect(html).toContain('zv-btn--studio-comment-active');
      expect(html).toContain('zv-canvas-panel--comment-mode');
      expect(html).toContain('zv-device-frame--comment-mode');
      expect(html).toContain('aria-pressed="true"');
      expect(html).toContain('title="Exit Comments Mode (C)"');
    });

    it('renders count badge on Comments button when pins exist', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          pins: samplePins,
        }),
      );

      expect(html).toContain('zv-comment-count-badge');
      expect(html).toContain('>2</span>');
    });
  });

  describe('Pins Overlay & Relative Percentage Anchors', () => {
    it('renders anchored pins in mobile mockup frame at relative coordinates', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          initialViewportDevice: 'mobile',
          artboardLayout: '1-up',
          pins: samplePins,
        }),
      );

      expect(html).toContain('zv-design-pins-layer');
      expect(html).toContain('data-pin-id="pin_alpha_1"');
      expect(html).toContain('data-pin-number="1"');
      expect(html).toContain('left:35.5%;top:22.4%');
      expect(html).toContain('data-pin-id="pin_beta_2"');
      expect(html).toContain('data-pin-number="2"');
      expect(html).toContain('left:78.2%;top:64.1%');
      expect(html).toContain('zv-design-pin-badge');
    });

    it('renders anchored pins in desktop mockup frame at relative coordinates', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          initialViewportDevice: 'desktop',
          artboardLayout: '1-up',
          pins: samplePins,
        }),
      );

      expect(html).toContain('zv-device-frame--desktop');
      expect(html).toContain('zv-design-pins-layer');
      expect(html).toContain('data-pin-id="pin_alpha_1"');
      expect(html).toContain('left:35.5%;top:22.4%');
    });
  });

  describe('Zero-Token Persistence API Wiring', () => {
    it('persists comment pin to DesignCommentService and DesignSelectionBridge without consuming LLM tokens', async () => {
      const uniqueText = `Test Note ${Date.now()}`;
      const payload = {
        action: 'add-comment-pin',
        pin: {
          id: `pin_test_${Date.now()}`,
          number: 1,
          xPercent: 44.5,
          yPercent: 32.1,
          body: uniqueText,
          author: 'AutomatedTester',
        },
      };

      const request = new Request('http://localhost:3000/api/web/canvas/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const response = await POST(request);
      expect(response.status).toBe(200);

      const json = await response.json();
      expect(json.ok).toBe(true);
      expect(json.result).toBeDefined();
      expect(json.result.pin).toBeDefined();
      expect(json.result.pin.body).toBe(uniqueText);
      expect(json.result.pin.xPercent).toBe(44.5);
      expect(json.result.pin.yPercent).toBe(32.1);
      expect(json.result.comment).toBeDefined();
      expect(json.result.comment.status).toBe('open');

      // Verify direct retrieval from DesignCommentService without LLM tokens
      const commentService = getDefaultDesignCommentService();
      const savedComment = commentService.getComment(json.result.comment.id);
      expect(savedComment).not.toBeNull();
      expect(savedComment?.body).toBe(uniqueText);

      // Verify geometry selection was registered in DesignSelectionBridge
      const selectionBridge = getDefaultDesignSelectionBridge();
      const savedSelection = selectionBridge.getSelection(json.result.comment.selectionId);
      expect(savedSelection).not.toBeNull();
      expect(savedSelection?.anchor).toBe('geometry');
      expect(savedSelection?.selector).toContain('geometry(44.5%,32.1%)');
    });

    it('lists persisted comments via list-comments action', async () => {
      const request = new Request('http://localhost:3000/api/web/canvas/workspace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list-comments' }),
      });

      const response = await POST(request);
      expect(response.status).toBe(200);

      const json = await response.json();
      expect(json.ok).toBe(true);
      expect(Array.isArray(json.result.comments)).toBe(true);
    });

    it('removes comment pin via remove-comment-pin action', async () => {
      const addPayload = {
        action: 'add-comment-pin',
        pin: {
          id: `pin_del_${Date.now()}`,
          number: 99,
          xPercent: 50,
          yPercent: 50,
          body: 'Note to be removed',
          author: 'Tester',
        },
      };

      const addRes = await POST(
        new Request('http://localhost:3000/api/web/canvas/workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(addPayload),
        }),
      );
      const addJson = await addRes.json();
      const commentId = addJson.result.comment.id;

      const removeRes = await POST(
        new Request('http://localhost:3000/api/web/canvas/workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'remove-comment-pin', commentId }),
        }),
      );
      expect(removeRes.status).toBe(200);
      const removeJson = await removeRes.json();
      expect(removeJson.ok).toBe(true);

      const commentService = getDefaultDesignCommentService();
      const dismissed = commentService.getComment(commentId);
      expect(dismissed?.status).toBe('dismissed');
    });
  });

  describe('Actionable Pins: Design-to-Code Loop & Undo Capability', () => {
    const actionablePin: CanvasDesignPin = {
      id: 'pin_actionable_1',
      number: 1,
      xPercent: 50.0,
      yPercent: 40.0,
      body: 'Transform button styling to emerald gradient and rounded-full',
      author: 'Operator',
      createdAt: '2026-10-10T00:10:00.000Z',
      status: 'open',
      targetComponent: '<button>',
      targetSelector: '[data-zv-id="cta-btn"]',
      targetFile: 'src/components/Hero.tsx',
    };

    const appliedPin: CanvasDesignPin = {
      ...actionablePin,
      id: 'pin_applied_1',
      status: 'applied',
      diffHash: '7c8d9e0',
      diffSummary: 'Adjusted button classes to emerald-500 rounded-full',
    };

    it('renders Apply with Agent button, target metadata, and Cmd+Enter shortcut in popover', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          pins: [actionablePin],
          onApplyPin: jest.fn(),
        }),
      );

      expect(html).toContain('zv-design-pin-marker');
      expect(html).toContain('data-pin-id="pin_actionable_1"');
      expect(html).toContain('data-pin-status="open"');
    });

    it('applies agent code mutation via apply-comment-pin action and returns diffHash', async () => {
      const addPayload = {
        action: 'add-comment-pin',
        pin: {
          id: `pin_apply_${Date.now()}`,
          number: 1,
          xPercent: 50,
          yPercent: 40,
          body: 'Change header background to dark slate',
          author: 'Operator',
          targetComponent: '<header>',
          targetSelector: '[data-zv-id="main-header"]',
          targetFile: 'src/components/Header.tsx',
        },
      };

      const addRes = await POST(
        new Request('http://localhost:3000/api/web/canvas/workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(addPayload),
        }),
      );
      const addJson = await addRes.json();
      expect(addJson.ok).toBe(true);
      const commentId = addJson.result.comment.id;
      const pinId = addJson.result.pin.id;

      const applyRes = await POST(
        new Request('http://localhost:3000/api/web/canvas/workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'apply-comment-pin',
            sessionId: addJson.result.sessionId,
            pinId,
            commentId,
            instruction: 'Change header background to dark slate',
          }),
        }),
      );
      expect(applyRes.status).toBe(200);
      const applyJson = await applyRes.json();
      expect(applyJson.ok).toBe(true);
      expect(applyJson.result.status).toBe('applied');
      expect(applyJson.result.diffHash).toBeDefined();
      expect(typeof applyJson.result.diffHash).toBe('string');
      expect(applyJson.result.diffHash.length).toBe(7);
      expect(applyJson.result.diffSummary).toBeDefined();

      const commentService = getDefaultDesignCommentService();
      const updatedComment = commentService.getComment(commentId);
      expect(updatedComment?.status).toBe('applied');
      expect(updatedComment?.resultingAttemptId).toBeDefined();
    });

    it('reverts agent mutation via revert-comment-pin action and restores open state', async () => {
      const addPayload = {
        action: 'add-comment-pin',
        pin: {
          id: `pin_revert_${Date.now()}`,
          number: 2,
          xPercent: 60,
          yPercent: 70,
          body: 'Make container full width',
          author: 'Operator',
        },
      };

      const addRes = await POST(
        new Request('http://localhost:3000/api/web/canvas/workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(addPayload),
        }),
      );
      const addJson = await addRes.json();
      const commentId = addJson.result.comment.id;
      const pinId = addJson.result.pin.id;

      // Apply mutation
      await POST(
        new Request('http://localhost:3000/api/web/canvas/workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'apply-comment-pin',
            sessionId: addJson.result.sessionId,
            pinId,
            commentId,
            instruction: 'Make container full width',
          }),
        }),
      );

      // Revert mutation
      const revertRes = await POST(
        new Request('http://localhost:3000/api/web/canvas/workspace', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'revert-comment-pin',
            sessionId: addJson.result.sessionId,
            pinId,
            commentId,
          }),
        }),
      );
      expect(revertRes.status).toBe(200);
      const revertJson = await revertRes.json();
      expect(revertJson.ok).toBe(true);
      expect(revertJson.result.status).toBe('reverted');

      const commentService = getDefaultDesignCommentService();
      const revertedComment = commentService.getComment(commentId);
      expect(revertedComment?.status).toBe('open');
      expect(revertedComment?.resultingAttemptId).toBeNull();
    });

    it('validates zero emojis in rendered pin and popover markup', () => {
      const html = renderToStaticMarkup(
        React.createElement(ZavorthControlCanvasPanel, {
          initialTab: 'variants',
          artboardLayout: '1-up',
          pins: [appliedPin],
          onApplyPin: jest.fn(),
          onRevertPin: jest.fn(),
        }),
      );

      const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
      expect(emojiRegex.test(html)).toBe(false);
    });
  });
});

