import swarmOverlayCss from './swarm-overlay.css?raw';
import type { SwarmAgentDescriptor } from '../domain/SwarmMotionTypes';

function buildCoreSwarmRuntimeScript(
  agents: readonly SwarmAgentDescriptor[],
  mode: 'batch-generated' | 'live-stream',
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
    x: 42 + idx * 86,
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
        agent.x = tx; agent.y = ty;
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
          agent.x = nx; agent.y = ny;
          agent.el.style.transform = 'translate3d(' + nx + 'px,' + ny + 'px,0) rotate(' + tilt.toFixed(1) + 'deg)';
          if (raw < 1) requestAnimationFrame(step);
          else {
            agent.el.style.transform = 'translate3d(' + tx + 'px,' + ty + 'px,0) rotate(0deg)';
            resolve();
          }
        }
        requestAnimationFrame(step);
      });
    }

    async function animateCard(agent, el, label) {
      if (REDUCED_MOTION) {
        el.classList.remove('zv-swarm-wireframe');
        el.classList.add('zv-swarm-live');
        return;
      }

      const r = getLocalRect(el);
      const radius = getComputedStyle(el).borderRadius || '10px';
      if (agent.actionEl) agent.actionEl.textContent = label;
      await flyCursor(agent, r.x, r.y, 240);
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

      // Reveal progressively inside the exact dragged bounding box (100% invisible before drag!)
      el.classList.remove('zv-swarm-wireframe');
      el.classList.add('zv-swarm-drawing');
      el.style.clipPath = 'inset(0 100% 100% 0 round ' + radius + ')';

      await new Promise((resolve) => {
        const dur = 430;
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
          agent.x = r.x + cw;
          agent.y = r.y + ch;
          agent.el.style.transform = 'translate3d(' + agent.x + 'px,' + agent.y + 'px,0)';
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
      setTimeout(() => {
        box.style.opacity = '0';
        gx.remove(); gy.remove();
        setTimeout(() => box.remove(), 240);
      }, 160);
    }

    async function animateText(agent, el, label) {
      if (REDUCED_MOTION) {
        el.classList.remove('zv-swarm-wireframe');
        el.classList.add('zv-swarm-live');
        return;
      }

      const r = getLocalRect(el);
      if (agent.actionEl) agent.actionEl.textContent = label;
      await flyCursor(agent, r.x, r.y + r.height * 0.5, 210);

      const caret = document.createElement('div');
      caret.className = 'zv-swarm-text-caret';
      caret.style.left = r.x + 'px';
      caret.style.top = r.y + 'px';
      caret.style.height = Math.max(14, Math.min(r.height, 28)) + 'px';
      caret.style.background = agent.color;
      caret.style.color = agent.color;
      overlay.appendChild(caret);

      el.classList.remove('zv-swarm-wireframe');
      el.classList.add('zv-swarm-drawing');
      el.style.clipPath = 'inset(0 100% 0 0)';

      await new Promise((resolve) => {
        const dur = 360;
        const t0 = performance.now();
        function tick(now) {
          const raw = Math.min(1, (now - t0) / dur);
          const e = easeOutCubic(raw);
          const sweepX = r.x + r.width * e;
          el.style.clipPath = 'inset(0 ' + ((1 - e) * 100).toFixed(2) + '% 0 0)';
          caret.style.left = sweepX + 'px';
          agent.x = sweepX + 3;
          agent.y = r.y + r.height * 0.5;
          agent.el.style.transform = 'translate3d(' + agent.x + 'px,' + agent.y + 'px,0)';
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

    const seen = new WeakSet();
    const queue = [];
    let active = 0;
    let parkTimer = null;

    function dispatch() {
      if (parkTimer) { clearTimeout(parkTimer); parkTimer = null; }
      if (queue.length === 0 && active === 0) {
        parkTimer = setTimeout(() => {
          if (queue.length === 0 && active === 0) {
            for (const a of AGENTS) if (a.el) a.el.style.opacity = '0';
          }
        }, 700);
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
        const run = job.cat === 'copy' ? animateText(agent, job.el, job.label) : animateCard(agent, job.el, job.label);
        run.finally(() => {
          agent.busy = false;
          active--;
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
        const label = t.getAttribute('data-swarm-label') || t.tagName.toLowerCase();
        queue.push({ el: t, cat, label });
      }
      if (targets.length > 0) {
        requestAnimationFrame(() => dispatch());
      }
    }

    if (MODE === 'live-stream') {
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
        if (!data || data.type !== 'zavorth:swarm:stream') return;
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
            // Hide newly arrived nodes BEFORE inserting into the live DOM so zero pre-painted flash occurs
            for (const node of addedNodes) {
              node.classList.add('zv-swarm-wireframe');
            }
            streamRoot.appendChild(frag);
            for (const node of addedNodes) {
              node.classList.remove('zv-swarm-wireframe');
              enqueueTargetsFrom(node);
            }
          }
          mountedBlockCount = data.blocksHtml.length;
        }
      });

      // Notify parent that the blank streaming canvas is mounted and ready for incremental blocks
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'zavorth:swarm:ready' }, '*');
      }
    } else {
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
 * iframe for a freshly generated document (never for saved documents).
 */
export function buildIframeSwarmSnippet(agents: readonly SwarmAgentDescriptor[]): string {
  const safeCss = swarmOverlayCss.replace(/<\/style/gi, '<\\/style');
  return `<style data-zv-swarm-style="true">${safeCss}</style>${buildCoreSwarmRuntimeScript(agents, 'batch-generated')}`;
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
