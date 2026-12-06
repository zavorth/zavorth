import swarmOverlayCss from './swarm-overlay.css?raw';
import type { SwarmAgentDescriptor } from '../domain/SwarmMotionTypes';

function buildCoreSwarmRuntimeScript(
  agents: readonly SwarmAgentDescriptor[],
  mode: 'batch-generated' | 'live-stream' | 'inspect-only',
): string {
  const safeAgentsJson = JSON.stringify(agents).replace(/<\/script/gi, '<\\/script');

  return `<script data-zv-swarm-runtime="true">
(() => {
  if (window.__zvSwarmRuntimeInit) return;
  window.__zvSwarmRuntimeInit = true;
  const REDUCED_MOTION = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const MODE = '${mode}';

  const AGENTS = ${safeAgentsJson}.map((a, idx) => ({
    ...a,
    busy: false,
    x: 42 + idx * 84,
    y: 26,
    el: null,
    actionEl: null,
  }));

  function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  function classifyTag(tag) {
    const t = String(tag || '').toUpperCase();
    if (['H1','H2','H3','H4','H5','H6','P','SPAN','BLOCKQUOTE'].includes(t)) return 'copy';
    if (['BUTTON','INPUT','SELECT','TEXTAREA','A','FORM'].includes(t)) return 'ui';
    if (['IMG','SVG','CANVAS','VIDEO','FIGURE'].includes(t)) return 'visual';
    return 'layout';
  }

  function inferSemanticLabel(el) {
    const explicit = el.getAttribute('data-swarm-label');
    if (explicit) return explicit;
    const tag = el.tagName.toUpperCase();
    if (tag === 'HEADER') return 'Header';
    if (tag === 'NAV') return 'Nav';
    if (tag === 'BUTTON' || tag === 'A') return 'Button';
    if (tag === 'H1' || tag === 'H2') return 'Heading';
    if (tag === 'H3' || tag === 'H4') return 'Subhead';
    if (tag === 'P') return 'Copy';
    if (tag === 'TABLE') return 'Table';
    if (tag === 'SVG' || tag === 'CANVAS') return 'Chart';
    if (tag === 'UL' || tag === 'OL') return 'List';
    if (el.querySelector('svg, canvas, .bar, [data-chart-bar]')) return 'Chart';
    const text = (el.textContent || '').trim();
    if (/[$€£%]|\\d+\\s*(ms|s|k|M|%)\\b/i.test(text) && text.length < 70) return 'Metric';
    if (el.querySelector('h1, h2') && el.getBoundingClientRect().width > 260) return 'Hero';
    if (el.querySelectorAll('li, .row').length >= 2) return 'List';
    return 'Card';
  }

  function buildSelector(el) {
    if (!el || el === document.body) return 'body';
    if (el.id) return '#' + el.id;
    const zvId = el.getAttribute('data-zv-id');
    if (zvId) return '[data-zv-id="' + zvId + '"]';
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (!parent) return tag;
    const siblings = Array.from(parent.children).filter((c) => c.tagName.toLowerCase() === tag);
    if (siblings.length <= 1) return buildSelector(parent) + ' > ' + tag;
    return buildSelector(parent) + ' > ' + tag + ':nth-of-type(' + (siblings.indexOf(el) + 1) + ')';
  }

  function hasOwnSurface(el) {
    const s = getComputedStyle(el);
    const bg = s.backgroundColor;
    const hasBg = Boolean(bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent');
    const hasBorder = parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderBottomWidth) > 0 || parseFloat(s.borderLeftWidth) > 0;
    return hasBg || hasBorder;
  }

  function discoverAtomicTargets(root, maxTargets, seenSet) {
    const results = [];
    function walk(node, depth) {
      if (results.length >= maxTargets || depth > 6) return;
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName.toUpperCase();
      if (node.classList.contains('zv-swarm-overlay') || tag === 'SCRIPT' || tag === 'STYLE') return;
      if (seenSet && seenSet.has(node)) return;

      const children = Array.from(node.children).filter(
        (c) => c.nodeType === 1 && !c.classList.contains('zv-swarm-overlay'),
      );

      if (tag === 'BODY' || node.id === 'zv-stream-root') {
        for (const c of children) walk(c, depth + 1);
        return;
      }

      const rect = node.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 12) return;

      if (['H1','H2','H3','H4','P','BUTTON','SVG','TABLE','HEADER','NAV'].includes(tag)) {
        results.push(node);
        return;
      }

      const s = getComputedStyle(node);
      const isGroup = (s.display === 'grid' || s.display === 'flex' || tag === 'MAIN' || tag === 'SECTION') && children.length > 0;
      if (isGroup && !hasOwnSurface(node)) {
        for (const c of children) walk(c, depth + 1);
        return;
      }

      if (hasOwnSurface(node) || children.length === 0) {
        results.push(node);
      } else {
        for (const c of children) walk(c, depth + 1);
      }
    }
    walk(root, 0);
    return results;
  }

  function boot() {
    const body = document.body;
    if (!body) return;
    if (getComputedStyle(body).position === 'static') body.style.position = 'relative';

    const overlay = document.createElement('div');
    overlay.className = 'zv-swarm-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    body.appendChild(overlay);

    // Pause auto-scroll if user scrolls manually
    let userScrolledManually = false;
    window.addEventListener('wheel', () => { userScrolledManually = true; }, { passive: true });
    window.addEventListener('touchstart', () => { userScrolledManually = true; }, { passive: true });

    const svgNS = 'http://www.w3.org/2000/svg';
    for (const agent of AGENTS) {
      const el = document.createElement('div');
      el.className = 'zv-swarm-cursor';
      el.style.opacity = '0';
      el.style.transform = 'translate3d(' + agent.x + 'px,' + agent.y + 'px,0)';

      const svg = document.createElementNS(svgNS, 'svg');
      svg.setAttribute('class', 'zv-swarm-cursor-svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('fill', agent.color);
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', 'M4 2.5L20 11.8L12.6 13.7L16.3 20.8L13.5 22.2L9.8 15.1L4.8 19.3V2.5Z');
      p.setAttribute('stroke', '#09090b');
      p.setAttribute('stroke-width', '1.6');
      p.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(p);

      const pill = document.createElement('div');
      pill.className = 'zv-swarm-cursor-pill';
      pill.style.background = agent.color;
      const nameSpan = document.createElement('span');
      nameSpan.textContent = agent.name;
      const actSpan = document.createElement('span');
      actSpan.className = 'zv-swarm-cursor-action';
      actSpan.textContent = agent.role;
      pill.appendChild(nameSpan);
      pill.appendChild(actSpan);

      el.appendChild(svg);
      el.appendChild(pill);
      overlay.appendChild(el);
      agent.el = el;
      agent.actionEl = actSpan;
    }

    function applyCursorPose(agent, x, y, tiltDeg) {
      agent.x = x;
      agent.y = y;
      const maxW = Math.max(body.clientWidth, window.innerWidth || 400);
      const maxH = Math.max(body.scrollHeight, window.innerHeight || 500);
      agent.el.classList.toggle('flip-left', x > maxW - 145);
      agent.el.classList.toggle('flip-up', y > maxH - 46);
      agent.el.style.transform =
        'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) rotate(' + (tiltDeg || 0).toFixed(1) + 'deg)';
    }

    function getLocalRect(el) {
      const bRect = body.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      return {
        x: eRect.left - bRect.left + body.scrollLeft,
        y: eRect.top - bRect.top + body.scrollTop,
        width: Math.max(eRect.width, 24),
        height: Math.max(eRect.height, 16),
      };
    }

    function ensureInView(el) {
      if (userScrolledManually || !el || typeof el.scrollIntoView !== 'function') return;
      const r = el.getBoundingClientRect();
      if (r.bottom > window.innerHeight - 24 || r.top < 12) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }

    function spawnRipple(x, y, color) {
      if (REDUCED_MOTION) return;
      const r = document.createElement('div');
      r.className = 'zv-swarm-ripple';
      r.style.left = x + 'px';
      r.style.top = y + 'px';
      r.style.borderColor = color;
      overlay.appendChild(r);
      setTimeout(() => r.remove(), 460);
    }

    function flyCursor(agent, tx, ty, durMs) {
      if (REDUCED_MOTION) {
        applyCursorPose(agent, tx, ty, 0);
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        const sx = agent.x, sy = agent.y;
        const cx = (sx + tx) / 2 + (ty - sy) * 0.14;
        const cy = (sy + ty) / 2 - (tx - sx) * 0.12;
        const t0 = performance.now();
        agent.el.style.opacity = '1';
        function step(now) {
          const raw = Math.min(1, (now - t0) / durMs);
          const t = easeOutQuart(raw);
          const omt = 1 - t;
          const nx = omt * omt * sx + 2 * omt * t * cx + t * t * tx;
          const ny = omt * omt * sy + 2 * omt * t * cy + t * t * ty;
          const tilt = Math.max(-14, Math.min(14, (nx - agent.x) * 0.65));
          applyCursorPose(agent, nx, ny, tilt);
          if (raw < 1) requestAnimationFrame(step);
          else {
            applyCursorPose(agent, tx, ty, 0);
            resolve();
          }
        }
        requestAnimationFrame(step);
      });
    }

    function emitTelemetry(activeCount, completedCount, totalCount) {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'zavorth:swarm:telemetry',
          activeAgents: activeCount,
          completed: completedCount,
          total: totalCount,
          active: activeCount > 0 || completedCount < totalCount,
        }, '*');
      }
    }

    async function animateCard(agent, el, label) {
      if (REDUCED_MOTION) {
        el.classList.remove('zv-swarm-wireframe');
        el.classList.add('zv-swarm-live');
        return;
      }

      // 2-stage choreography: prepare inner copy + chart bars before drawing shell
      const innerCopy = Array.from(el.querySelectorAll('h1, h2, h3, .kpi-val, [data-metric]')).slice(0, 2);
      const innerBars = Array.from(el.querySelectorAll('.bar, [data-chart-bar]'));
      for (const node of innerCopy) node.classList.add('zv-swarm-wireframe');
      for (const bar of innerBars) bar.classList.add('zv-swarm-bar-hidden');

      ensureInView(el);
      const r = getLocalRect(el);
      const radius = getComputedStyle(el).borderRadius || '10px';
      if (agent.actionEl) agent.actionEl.textContent = label;
      await flyCursor(agent, r.x, r.y, 230);
      agent.el.classList.add('is-pressed');
      spawnRipple(r.x, r.y, agent.color);

      const box = document.createElement('div');
      box.className = 'zv-swarm-bbox';
      box.style.left = r.x + 'px';
      box.style.top = r.y + 'px';
      box.style.width = '4px';
      box.style.height = '4px';
      box.style.borderRadius = radius;
      box.style.borderColor = agent.color;
      box.style.color = agent.color;
      box.style.background = 'color-mix(in srgb, ' + agent.color + ' 10%, transparent)';
      ['tl','tr','bl','br'].forEach((c) => {
        const d = document.createElement('div');
        d.className = 'zv-swarm-bbox-corner ' + c;
        box.appendChild(d);
      });
      const dim = document.createElement('div');
      dim.className = 'zv-swarm-bbox-dim';
      dim.style.background = agent.color;
      box.appendChild(dim);
      overlay.appendChild(box);

      const gx = document.createElement('div');
      gx.className = 'zv-swarm-guide zv-swarm-guide-h';
      gx.style.top = r.y + 'px';
      gx.style.borderColor = agent.color;
      const gy = document.createElement('div');
      gy.className = 'zv-swarm-guide zv-swarm-guide-v';
      gy.style.left = r.x + 'px';
      gy.style.borderColor = agent.color;
      overlay.appendChild(gx);
      overlay.appendChild(gy);

      el.classList.remove('zv-swarm-wireframe');
      el.classList.add('zv-swarm-drawing');
      el.style.clipPath = 'inset(0 100% 100% 0 round ' + radius + ')';

      await new Promise((resolve) => {
        const dur = 410;
        const t0 = performance.now();
        function tick(now) {
          const raw = Math.min(1, (now - t0) / dur);
          const e = easeOutCubic(raw);
          const cw = Math.max(4, r.width * e);
          const ch = Math.max(4, r.height * e);
          const pctHidden = ((1 - e) * 100).toFixed(2);
          el.style.clipPath = 'inset(0 ' + pctHidden + '% ' + pctHidden + '% 0 round ' + radius + ')';
          box.style.width = cw + 'px';
          box.style.height = ch + 'px';
          dim.textContent = Math.round(cw) + ' × ' + Math.round(ch);
          applyCursorPose(agent, r.x + cw, r.y + ch, 0);
          if (raw < 1) requestAnimationFrame(tick);
          else resolve();
        }
        requestAnimationFrame(tick);
      });

      agent.el.classList.remove('is-pressed');
      spawnRipple(r.x + r.width, r.y + r.height, agent.color);
      el.classList.remove('zv-swarm-drawing');
      el.style.clipPath = '';
      el.classList.add('zv-swarm-live');

      // Stage 2: reveal internal copy via Type sweep & stagger chart bars
      if (innerBars.length > 0) {
        innerBars.forEach((bar, i) => {
          setTimeout(() => {
            bar.classList.remove('zv-swarm-bar-hidden');
            bar.classList.add('zv-swarm-bar-grow');
          }, i * 55);
        });
      }
      for (const copyEl of innerCopy) {
        queue.push({ el: copyEl, cat: 'copy', label: inferSemanticLabel(copyEl) });
        totalJobs += 1;
      }
      if (innerCopy.length > 0) {
        requestAnimationFrame(() => dispatch());
      }

      setTimeout(() => {
        box.style.opacity = '0';
        gx.remove(); gy.remove();
        setTimeout(() => box.remove(), 220);
      }, 150);
    }

    async function animateText(agent, el, label) {
      if (REDUCED_MOTION) {
        el.classList.remove('zv-swarm-wireframe');
        el.classList.add('zv-swarm-live');
        return;
      }

      ensureInView(el);
      const r = getLocalRect(el);
      if (agent.actionEl) agent.actionEl.textContent = label;
      await flyCursor(agent, r.x, r.y + r.height * 0.5, 190);

      const caret = document.createElement('div');
      caret.className = 'zv-swarm-text-caret';
      caret.style.left = r.x + 'px';
      caret.style.top = r.y + 'px';
      caret.style.height = Math.max(14, Math.min(r.height, 26)) + 'px';
      caret.style.background = agent.color;
      caret.style.color = agent.color;
      overlay.appendChild(caret);

      el.classList.remove('zv-swarm-wireframe');
      el.classList.add('zv-swarm-drawing');
      el.style.clipPath = 'inset(0 100% 0 0)';

      await new Promise((resolve) => {
        const dur = 320;
        const t0 = performance.now();
        function tick(now) {
          const raw = Math.min(1, (now - t0) / dur);
          const e = easeOutCubic(raw);
          const sweepX = r.x + r.width * e;
          el.style.clipPath = 'inset(0 ' + ((1 - e) * 100).toFixed(2) + '% 0 0)';
          caret.style.left = sweepX + 'px';
          applyCursorPose(agent, sweepX + 3, r.y + r.height * 0.5, 0);
          if (raw < 1) requestAnimationFrame(tick);
          else resolve();
        }
        requestAnimationFrame(tick);
      });

      el.classList.remove('zv-swarm-drawing');
      el.style.clipPath = '';
      el.classList.add('zv-swarm-live');
      caret.remove();
    }

    async function animateRemove(agent, el) {
      const r = getLocalRect(el);
      if (agent.actionEl) agent.actionEl.textContent = 'Remove';
      await flyCursor(agent, r.x + r.width * 0.5, r.y + r.height * 0.5, 220);
      spawnRipple(r.x + r.width * 0.5, r.y + r.height * 0.5, agent.color);
      el.classList.add('zv-swarm-dissolve');
      await new Promise((res) => setTimeout(res, 330));
      el.remove();
    }

    async function animateTokenPaint(agent, changes, cssText) {
      let tokenStyle = document.getElementById('zv-swarm-tokens-override');
      if (!tokenStyle) {
        tokenStyle = document.createElement('style');
        tokenStyle.id = 'zv-swarm-tokens-override';
        document.head.appendChild(tokenStyle);
      }
      if (typeof cssText === 'string') {
        tokenStyle.textContent =
          '*, *::before, *::after { transition: background-color 0.45s ease, border-color 0.45s ease, border-radius 0.45s ease, color 0.35s ease !important; }\n' +
          cssText;
      }

      if (agent.actionEl) agent.actionEl.textContent = 'Tokens';
      for (const ch of changes) {
        const el = ch.selector ? document.querySelector(ch.selector) : null;
        if (!el) continue;
        ensureInView(el);
        const r = getLocalRect(el);
        await flyCursor(agent, r.x + r.width * 0.5, r.y + 12, 240);
        spawnRipple(r.x + r.width * 0.5, r.y + 12, agent.color);

        const pill = document.createElement('div');
        pill.className = 'zv-swarm-token-pill';
        pill.style.left = (r.x + r.width * 0.5) + 'px';
        pill.style.top = (r.y + 8) + 'px';
        pill.textContent = ch.label + ': ' + ch.before + ' → ' + ch.after;
        overlay.appendChild(pill);
        await new Promise((res) => setTimeout(res, 520));
        pill.style.opacity = '0';
        setTimeout(() => pill.remove(), 260);
      }
    }

    // Interactive Click-to-Inspect (Claude Design style)
    let inspectEnabled = false;
    let hoveredTarget = null;
    const inspectBox = document.createElement('div');
    inspectBox.className = 'zv-swarm-inspect-box';
    inspectBox.style.opacity = '0';
    const inspectTag = document.createElement('div');
    inspectTag.className = 'zv-swarm-inspect-tag';
    inspectBox.appendChild(inspectTag);
    overlay.appendChild(inspectBox);

    function findInspectableTarget(rawTarget) {
      if (!rawTarget || rawTarget.nodeType !== 1) return null;
      if (rawTarget.closest('.zv-swarm-overlay')) return null;
      let cur = rawTarget;
      while (cur && cur !== body && cur.id !== 'zv-stream-root') {
        const tag = cur.tagName.toUpperCase();
        if (['HEADER', 'ARTICLE', 'SECTION', 'BUTTON', 'H1', 'H2', 'H3', 'TABLE', 'NAV'].includes(tag) || hasOwnSurface(cur)) {
          const r = cur.getBoundingClientRect();
          if (r.width >= 24 && r.height >= 16) return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    }

    document.addEventListener('mousemove', (e) => {
      if (!inspectEnabled || active > 0) {
        inspectBox.style.opacity = '0';
        hoveredTarget = null;
        return;
      }
      const target = findInspectableTarget(e.target);
      hoveredTarget = target;
      if (!target) {
        inspectBox.style.opacity = '0';
        return;
      }
      const r = getLocalRect(target);
      const radius = getComputedStyle(target).borderRadius || '6px';
      inspectBox.style.left = r.x + 'px';
      inspectBox.style.top = r.y + 'px';
      inspectBox.style.width = r.width + 'px';
      inspectBox.style.height = r.height + 'px';
      inspectBox.style.borderRadius = radius;
      inspectBox.style.opacity = '1';
      inspectTag.textContent = inferSemanticLabel(target) + ' · ' + Math.round(r.width) + ' × ' + Math.round(r.height);
    }, true);

    document.addEventListener('mouseleave', () => {
      inspectBox.style.opacity = '0';
      hoveredTarget = null;
    });

    document.addEventListener('click', (e) => {
      if (!inspectEnabled || !hoveredTarget) return;
      e.preventDefault();
      e.stopPropagation();
      const target = hoveredTarget;
      const r = getLocalRect(target);
      spawnRipple(r.x + r.width * 0.5, r.y + r.height * 0.5, '#6366f1');
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'zavorth:design:select-element',
          selector: buildSelector(target),
          label: inferSemanticLabel(target),
          textPreview: (target.textContent || '').trim().slice(0, 80),
          width: Math.round(r.width),
          height: Math.round(r.height),
        }, '*');
      }
    }, true);

    const seen = new WeakSet();
    const queue = [];
    let active = 0;
    let completedJobs = 0;
    let totalJobs = 0;
    let parkTimer = null;

    function dispatch() {
      if (parkTimer) { clearTimeout(parkTimer); parkTimer = null; }
      emitTelemetry(active, completedJobs, totalJobs);
      if (queue.length === 0 && active === 0) {
        parkTimer = setTimeout(() => {
          if (queue.length === 0 && active === 0) {
            for (const a of AGENTS) if (a.el) a.el.style.opacity = '0';
            emitTelemetry(0, completedJobs, totalJobs);
          }
        }, 650);
        return;
      }
      for (let i = 0; i < queue.length; i++) {
        const job = queue[i];
        const agent = AGENTS.find((a) => !a.busy && a.categories.includes(job.cat)) || AGENTS.find((a) => !a.busy);
        if (!agent) break;
        queue.splice(i, 1);
        i--;
        agent.busy = true;
        active++;
        emitTelemetry(active, completedJobs, totalJobs);
        const run =
          job.customRun
            ? job.customRun(agent)
            : job.cat === 'copy'
              ? animateText(agent, job.el, job.label)
              : animateCard(agent, job.el, job.label);
        run.finally(() => {
          agent.busy = false;
          active--;
          completedJobs++;
          dispatch();
        });
      }
    }

    function enqueueTargetsFrom(container) {
      const targets = discoverAtomicTargets(container, 18, seen);
      for (const t of targets) {
        seen.add(t);
        t.classList.add('zv-swarm-wireframe');
        const cat = classifyTag(t.tagName);
        const label = inferSemanticLabel(t);
        queue.push({ el: t, cat, label });
        totalJobs += 1;
      }
      if (targets.length > 0) {
        requestAnimationFrame(() => dispatch());
      }
    }

    // Unified message listener for live stream, surgical diff, token paint, and inspect mode
    const streamRoot = document.getElementById('zv-stream-root') || body;
    let styleEl = document.getElementById('zv-stream-styles');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'zv-stream-styles';
      document.head.appendChild(styleEl);
    }
    let mountedBlockCount = 0;

    window.addEventListener('message', (event) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'zavorth:swarm:inspect-mode') {
        inspectEnabled = Boolean(data.enabled);
        document.body.style.cursor = inspectEnabled ? 'crosshair' : '';
        if (!inspectEnabled) {
          inspectBox.style.opacity = '0';
          hoveredTarget = null;
        }
        return;
      }

      if (data.type === 'zavorth:swarm:stream') {
        if (typeof data.stylesCss === 'string' && styleEl.textContent !== data.stylesCss) {
          styleEl.textContent = data.stylesCss;
        }
        if (Array.isArray(data.blocksHtml)) {
          for (let idx = mountedBlockCount; idx < data.blocksHtml.length; idx++) {
            const rawBlock = data.blocksHtml[idx];
            if (typeof rawBlock !== 'string' || !rawBlock.trim()) continue;
            const tpl = document.createElement('template');
            tpl.innerHTML = rawBlock.trim();
            const frag = tpl.content;
            const addedNodes = Array.from(frag.children);
            for (const node of addedNodes) node.classList.add('zv-swarm-wireframe');
            streamRoot.appendChild(frag);
            for (const node of addedNodes) {
              node.classList.remove('zv-swarm-wireframe');
              enqueueTargetsFrom(node);
            }
          }
          mountedBlockCount = data.blocksHtml.length;
        }
        return;
      }

      if (data.type === 'zavorth:swarm:diff' && Array.isArray(data.ops)) {
        for (const op of data.ops) {
          if (op.kind === 'add' && typeof op.html === 'string') {
            const parent = op.parentSelector ? document.querySelector(op.parentSelector) : streamRoot;
            if (!parent) continue;
            const tpl = document.createElement('template');
            tpl.innerHTML = op.html.trim();
            const addedNodes = Array.from(tpl.content.children);
            for (const node of addedNodes) node.classList.add('zv-swarm-wireframe');
            parent.appendChild(tpl.content);
            for (const node of addedNodes) {
              node.classList.remove('zv-swarm-wireframe');
              enqueueTargetsFrom(node);
            }
          } else if (op.kind === 'text' && typeof op.selector === 'string' && typeof op.newText === 'string') {
            const target = document.querySelector(op.selector);
            if (!target) continue;
            target.textContent = op.newText;
            target.classList.add('zv-swarm-wireframe');
            queue.push({ el: target, cat: 'copy', label: inferSemanticLabel(target) });
            totalJobs += 1;
            requestAnimationFrame(() => dispatch());
          } else if (op.kind === 'remove' && typeof op.selector === 'string') {
            const target = document.querySelector(op.selector);
            if (!target) continue;
            queue.push({
              el: target,
              cat: 'layout',
              label: 'Remove',
              customRun: (agent) => animateRemove(agent, target),
            });
            totalJobs += 1;
            requestAnimationFrame(() => dispatch());
          }
        }
        return;
      }

      if (data.type === 'zavorth:swarm:tokens') {
        const changes = Array.isArray(data.changes) ? data.changes : [];
        queue.push({
          el: body,
          cat: 'visual',
          label: 'Tokens',
          customRun: (agent) => animateTokenPaint(agent, changes, data.cssText),
        });
        totalJobs += 1;
        requestAnimationFrame(() => dispatch());
      }
    });

    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'zavorth:swarm:ready' }, '*');
    }

    if (MODE === 'batch-generated') {
      enqueueTargetsFrom(body);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
</script>`;
}

/**
 * Generates a self-contained, sandbox-safe `<style>` + `<script>` snippet that
 * runs the Zavorth SwarmMotion engine inside an isolated `sandbox="allow-scripts"`
 * iframe. When `animateOnLoad` is false (saved documents), zero entry animation
 * runs — only interactive Inspect / Diff / Token Paint listeners are ready.
 */
export function buildIframeSwarmSnippet(
  agents: readonly SwarmAgentDescriptor[],
  animateOnLoad = true,
): string {
  const safeCss = swarmOverlayCss.replace(/<\/style/gi, '<\\/style');
  return `<style data-zv-swarm-style="true">${safeCss}</style>${buildCoreSwarmRuntimeScript(
    agents,
    animateOnLoad ? 'batch-generated' : 'inspect-only',
  )}`;
}

/**
 * Generates a 100% BLANK sandboxed HTML host document that listens for live
 * incremental HTML blocks (`zavorth:swarm:stream`) as the Gateway LLM streams
 * tokens, hiding every arriving block until a Swarm cursor draws it via clip-path.
 */
export function buildIframeLiveStreamHostHtml(agents: readonly SwarmAgentDescriptor[]): string {
  const safeCss = swarmOverlayCss.replace(/<\/style/gi, '<\\/style');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<style data-zv-swarm-base="true">
  html, body { margin: 0; padding: 0; min-height: 100%; background: transparent; }
  #zv-stream-root { width: 100%; min-height: 100%; }
  .zv-swarm-wireframe { opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }
  .zv-swarm-drawing { opacity: 1 !important; visibility: visible !important; will-change: clip-path; }
  .zv-swarm-live { opacity: 1 !important; visibility: visible !important; clip-path: none; }
</style>
<style data-zv-swarm-style="true">${safeCss}</style>
</head>
<body>
  <div id="zv-stream-root"></div>
  ${buildCoreSwarmRuntimeScript(agents, 'live-stream')}
</body>
</html>`;
}
