import swarmOverlayCss from './swarm-overlay.css?raw';
import type { SwarmAgentDescriptor } from '../domain/SwarmMotionTypes';

/**
 * Generates a self-contained, sandbox-safe `<style>` + `<script>` snippet that
 * runs the Zavorth SwarmMotion engine inside an isolated `sandbox="allow-scripts"`
 * iframe without requiring `allow-same-origin`.
 */
export function buildIframeSwarmSnippet(agents: readonly SwarmAgentDescriptor[]): string {
  const safeAgentsJson = JSON.stringify(agents).replace(/<\/script/gi, '<\\/script');
  const safeCss = swarmOverlayCss.replace(/<\/style/gi, '<\\/style');

  return `<style data-zv-swarm-style="true">${safeCss}</style><script data-zv-swarm-runtime="true">
(() => {
  if (window.__zvSwarmRuntimeInit) return;
  window.__zvSwarmRuntimeInit = true;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const AGENTS = ${safeAgentsJson}.map((a, idx) => ({
    ...a,
    busy: false,
    x: 48 + idx * 88,
    y: 28,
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

  function discoverAtomicTargets(root, maxTargets) {
    const results = [];
    function walk(node, depth) {
      if (results.length >= maxTargets || depth > 6) return;
      if (!node || node.nodeType !== 1) return;
      const tag = node.tagName.toUpperCase();
      if (node.classList.contains('zv-swarm-overlay') || tag === 'SCRIPT' || tag === 'STYLE') return;

      const children = Array.from(node.children).filter(
        (c) => c.nodeType === 1 && !c.classList.contains('zv-swarm-overlay'),
      );

      if (tag === 'BODY') {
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
      const r = document.createElement('div');
      r.className = 'zv-swarm-ripple';
      r.style.left = x + 'px';
      r.style.top = y + 'px';
      r.style.borderColor = color;
      overlay.appendChild(r);
      setTimeout(() => r.remove(), 460);
    }

    function flyCursor(agent, tx, ty, durMs) {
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
      const r = getLocalRect(el);
      const radius = getComputedStyle(el).borderRadius || '10px';
      if (agent.actionEl) agent.actionEl.textContent = label;
      await flyCursor(agent, r.x, r.y, 260);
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
      box.style.background = 'color-mix(in srgb, ' + agent.color + ' 11%, transparent)';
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
      gx.className = 'zv-swarm-guide h';
      gx.style.top = r.y + 'px';
      const gy = document.createElement('div');
      gy.className = 'zv-swarm-guide v';
      gy.style.left = r.x + 'px';
      overlay.appendChild(gx);
      overlay.appendChild(gy);

      await new Promise((resolve) => {
        const dur = 420;
        const t0 = performance.now();
        function tick(now) {
          const raw = Math.min(1, (now - t0) / dur);
          const e = easeOutCubic(raw);
          const cw = Math.max(4, r.width * e);
          const ch = Math.max(4, r.height * e);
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
      el.classList.remove('zv-swarm-wireframe');
      el.classList.add('zv-swarm-live');
      setTimeout(() => {
        box.style.opacity = '0';
        gx.remove(); gy.remove();
        setTimeout(() => box.remove(), 260);
      }, 180);
    }

    async function animateText(agent, el, label) {
      const r = getLocalRect(el);
      if (agent.actionEl) agent.actionEl.textContent = label;
      await flyCursor(agent, r.x, r.y + r.height * 0.5, 220);

      const caret = document.createElement('div');
      caret.className = 'zv-swarm-text-caret';
      caret.style.left = r.x + 'px';
      caret.style.top = r.y + 'px';
      caret.style.height = Math.max(14, Math.min(r.height, 28)) + 'px';
      caret.style.background = agent.color;
      overlay.appendChild(caret);

      el.classList.remove('zv-swarm-wireframe');
      el.style.clipPath = 'inset(0 100% 0 0)';
      await new Promise((resolve) => {
        const dur = 360;
        const t0 = performance.now();
        function tick(now) {
          const raw = Math.min(1, (now - t0) / dur);
          const e = easeOutCubic(raw);
          const sweepX = r.x + r.width * e;
          el.style.clipPath = 'inset(0 ' + ((1 - e) * 100).toFixed(1) + '% 0 0)';
          caret.style.left = sweepX + 'px';
          agent.x = sweepX + 3;
          agent.y = r.y + r.height * 0.5;
          agent.el.style.transform = 'translate3d(' + agent.x + 'px,' + agent.y + 'px,0)';
          if (raw < 1) requestAnimationFrame(tick);
          else resolve();
        }
        requestAnimationFrame(tick);
      });
      el.style.clipPath = '';
      el.classList.add('zv-swarm-live');
      caret.remove();
    }

    const targets = discoverAtomicTargets(body, 14);
    for (const t of targets) t.classList.add('zv-swarm-wireframe');

    const queue = targets.map((el) => {
      const cat = classifyTag(el.tagName);
      const label = el.getAttribute('data-swarm-label') || el.tagName.toLowerCase();
      return { el, cat, label };
    });

    let active = 0;
    function dispatch() {
      if (queue.length === 0 && active === 0) {
        setTimeout(() => {
          for (const a of AGENTS) if (a.el) a.el.style.opacity = '0';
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
    requestAnimationFrame(() => dispatch());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
</script>`;
}
