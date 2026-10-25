/**
 * Aegis Orb Bot — Canonical 3D Sphere Mascot Engine for Zavorth.
 * Transcribed with 100% fidelity from the reference HTML:
 * zavorth-mascot-sentinel-live.html (ZavorthOrbBot & ZavorthSubagent).
 *
 * Invariant: English-first, strict TypeScript, zero dead code, zero mocks.
 */
export const ZAVORTH_ORB_SKINS = {
    emerald: {
        name: 'Zavorth Sentinel (Emerald Glow)',
        base: ['#FFFFFF', '#F2FDF7', '#D1FAE5', '#A7F3D0'],
        rimLight: 'rgba(255, 255, 255, 1)',
        slotBg: '#03140C',
        innerShadow: 'rgba(0, 0, 0, 0.5)',
        innerRim: 'rgba(16, 185, 129, 0.35)',
        glow: '#10B981',
        coreIris: 'rgba(16, 185, 129, 0.8)',
    },
    studioWhite: {
        name: 'Zavorth Studio White (Lumina Cyan)',
        base: ['#FFFFFF', '#FFFFFF', '#F8FAFC', '#E2E8F0'],
        rimLight: 'rgba(255, 255, 255, 1)',
        slotBg: '#050711',
        innerShadow: 'rgba(0, 0, 0, 0.55)',
        innerRim: 'rgba(56, 189, 248, 0.32)',
        glow: '#00E5FF',
        coreIris: 'rgba(0, 229, 255, 0.95)',
    },
    titanium: {
        name: 'Titanium Matte (Aerospace)',
        base: ['#FFFFFF', '#E2E8F0', '#94A3B8', '#64748B'],
        rimLight: 'rgba(255, 255, 255, 0.95)',
        slotBg: '#0A0E17',
        innerShadow: 'rgba(0, 0, 0, 0.75)',
        innerRim: 'rgba(255, 255, 255, 0.4)',
        glow: '#60A5FA',
        coreIris: 'rgba(96, 165, 250, 0.7)',
    },
    obsidian: {
        name: 'Obsidian Stealth (Dark Mode)',
        base: ['#334155', '#1E293B', '#0F172A', '#020617'],
        rimLight: 'rgba(255, 255, 255, 0.75)',
        slotBg: '#000000',
        innerShadow: 'rgba(0, 0, 0, 0.9)',
        innerRim: 'rgba(16, 185, 129, 0.5)',
        glow: '#10B981',
        coreIris: 'rgba(16, 185, 129, 0.9)',
    },
    chrome: {
        name: 'Liquid Chrome (Vision Pro / Mirror)',
        base: ['#FFFFFF', '#F1F5F9', '#94A3B8', '#0F172A'],
        rimLight: 'rgba(255, 255, 255, 1)',
        slotBg: '#05070D',
        innerShadow: 'rgba(0, 0, 0, 0.85)',
        innerRim: 'rgba(6, 182, 212, 0.55)',
        glow: '#06B6D4',
        coreIris: 'rgba(6, 182, 212, 0.95)',
    },
};
function isOrbSkinShape(skin) {
    if (!skin || typeof skin !== 'object')
        return false;
    const base = skin.base;
    const scalarFields = [skin.rimLight, skin.slotBg, skin.innerShadow, skin.innerRim, skin.glow, skin.coreIris];
    return (typeof skin.name === 'string' &&
        skin.name.length > 0 &&
        Array.isArray(base) &&
        base.length === 4 &&
        base.every((stop) => typeof stop === 'string' && stop.length > 0) &&
        scalarFields.every((field) => typeof field === 'string' && field.length > 0));
}
export const SUBAGENT_ROLES = [
    { name: 'Research', color: '#A78BFA', glow: 'rgba(167, 139, 250, 0.45)', alphaBg: 'rgba(167, 139, 250, 0.18)' },
    { name: 'Execution', color: '#34D399', glow: 'rgba(52, 211, 153, 0.45)', alphaBg: 'rgba(52, 211, 153, 0.18)' },
    { name: 'Logic', color: '#60A5FA', glow: 'rgba(96, 165, 250, 0.45)', alphaBg: 'rgba(96, 165, 250, 0.18)' },
    { name: 'Synthesis', color: '#F472B6', glow: 'rgba(244, 114, 182, 0.45)', alphaBg: 'rgba(244, 114, 182, 0.18)' },
];
/**
 * Polar swarm layout: subagents orbit the main orb on a uniform angular
 * distribution around the orb's own radius — no screen-space rails. The ring
 * breathes slowly (`tSec` phase, 0.35 rad/step per second) and is vertically
 * squashed (0.72) so it reads as an ellipse hugging the body. Radii stay
 * clamped to the caller's canvas side (`cx`/`cy` act as center-of-bounds) so
 * small hosts (the dynamic island's ~97px canvas scaled into SWARM space)
 * never spill a drone past the edges. `tSec` defaults to 0, yielding a
 * deterministic static polar ring for legacy callers.
 */
export function computeSubagentSlots(count, cx, cy, R, _hasBadge, tSec = 0) {
    const slots = [];
    if (count <= 0)
        return slots;
    const tierRadius = count <= 6 ? 13.5 : count <= 16 ? 9.8 : 7.0;
    const phase = tSec * 0.35;
    // 1px safety margin: the clamp must land strictly inside the host bounds,
    // never exactly on the edge (float boundary reads as a 1-frame crop).
    const maxOrbitX = cx - tierRadius - 1;
    const maxOrbitY = cy - tierRadius - 1;
    const orbitRx = Math.min(R * 1.55, Math.max(R + tierRadius, maxOrbitX));
    const orbitRy = Math.min(R * 1.55 * 0.72, Math.max((R + tierRadius) * 0.72, maxOrbitY));
    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + phase;
        const cos = Math.cos(angle);
        slots.push({
            x: cx + cos * orbitRx,
            y: cy + Math.sin(angle) * orbitRy,
            radius: tierRadius,
            role: SUBAGENT_ROLES[i % SUBAGENT_ROLES.length],
            side: cos >= 0 ? 1 : -1,
        });
    }
    return slots;
}
export const Ease = {
    in: (t) => t * t * t,
    out: (t) => 1 - Math.pow(1 - t, 3),
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    back: (t) => {
        const c1 = 1.7;
        const c3 = c1 + 1;
        return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    },
    lin: (t) => t,
};
export function lerp(a, b, t) {
    return a + (b - a) * t;
}
export function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}
export function hexRgb(hex) {
    const h = hex.replace('#', '');
    const v = parseInt(h, 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
export function rgba(c, a = 1) {
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}
/** Fail-closed 6-digit hex parser for skin shading derivation. */
function parseHexRgb(hex) {
    const match = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
    if (!match)
        return null;
    const v = parseInt(match[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
const NEUTRAL_SKIN_SHADING = { strength: 0, fresnel: 'rgba(0,0,0,0)', subsurface: 'rgba(0,0,0,0)' };
function deriveSkinShading(palette) {
    const baseDeep = parseHexRgb(palette.base[3]);
    if (!baseDeep)
        return NEUTRAL_SKIN_SHADING;
    // Saturation alone is not enough: light tinted decks (resting emerald reads
    // #A7F3D0) have channel spread but stay luminous. Real tint strength needs
    // BOTH channel spread and depth, so the resting orb keeps its legacy look.
    const spread = Math.max(...baseDeep) - Math.min(...baseDeep);
    const lum = 0.2126 * baseDeep[0] + 0.7152 * baseDeep[1] + 0.0722 * baseDeep[2];
    const strength = clamp((spread - 40) / 90, 0, 1) * clamp((180 - lum) / 90, 0, 1);
    if (strength <= 0)
        return NEUTRAL_SKIN_SHADING;
    const rimRgb = [
        Math.round(baseDeep[0] * 0.55),
        Math.round(baseDeep[1] * 0.55),
        Math.round(baseDeep[2] * 0.55),
    ];
    const glowRgb = parseHexRgb(palette.glow) ?? baseDeep;
    return {
        strength,
        fresnel: rgba(rimRgb, 0.55 * strength),
        subsurface: rgba(glowRgb, 0.35 * strength),
    };
}
export function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}
export function heartPath(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(0, s * 0.38);
    ctx.bezierCurveTo(-s * 1.05, -s * 0.15, -s * 0.5, -s * 0.95, 0, -s * 0.38);
    ctx.bezierCurveTo(s * 0.5, -s * 0.95, s * 1.05, -s * 0.15, 0, s * 0.38);
    ctx.closePath();
}
export function starPath(ctx, ro, ri) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
        const r = i % 2 ? ri : ro;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
}
export function sweatPath(ctx, sz) {
    ctx.beginPath();
    ctx.moveTo(0, -sz * 1.2);
    ctx.quadraticCurveTo(sz * 0.6, -sz * 0.2, sz * 0.8, sz * 0.4);
    ctx.arc(0, sz * 0.4, sz * 0.8, 0, Math.PI, false);
    ctx.quadraticCurveTo(-sz * 0.6, -sz * 0.2, 0, -sz * 1.2);
    ctx.closePath();
}
export class ZavorthSubagent {
    id;
    role;
    state;
    progress = 0;
    x;
    y;
    targetX;
    targetY;
    radius;
    targetRadius;
    scale = 0;
    targetScale = 1;
    alpha = 0;
    targetAlpha = 1;
    hoverPhase;
    jitterX = 0;
    liftY = 0;
    squashX = 1.0;
    squashY = 1.0;
    converge = false;
    sparks = [];
    constructor(id, roleIndex, slot) {
        this.id = id;
        this.role = slot.role || SUBAGENT_ROLES[roleIndex % SUBAGENT_ROLES.length];
        this.state = 'active';
        this.x = slot.x;
        this.y = slot.y;
        this.targetX = slot.x;
        this.targetY = slot.y;
        this.radius = slot.radius;
        this.targetRadius = slot.radius;
        this.hoverPhase = Math.random() * Math.PI * 2;
    }
    complete(converge = false) {
        if (this.state !== 'active')
            return;
        this.state = 'completing';
        this.progress = 0;
        this.converge = converge;
        this.liftY = 0;
        this.jitterX = 0;
        this.squashX = 1.0;
        this.squashY = 1.0;
    }
    fail() {
        if (this.state !== 'active')
            return;
        this.state = 'failing';
        this.progress = 0;
        this.liftY = 0;
        this.jitterX = 0;
        this.squashX = 1.0;
        this.squashY = 1.0;
    }
    fadeRetire() {
        if (this.state !== 'active')
            return;
        this.state = 'retiring';
        this.progress = 0;
    }
    update(dt, coreX, coreY) {
        if (this.state === 'completing') {
            this.progress += dt / 1.05;
            if (this.progress < 0.14) {
                const pA = this.progress / 0.14;
                this.squashX = 1.0 + Ease.out(pA) * 0.06;
                this.squashY = 1.0 - Ease.out(pA) * 0.05;
                this.liftY = Ease.out(pA) * 1.5;
                this.scale = 1.0;
                this.alpha = 1.0;
                this.jitterX = 0;
            }
            else if (this.progress < 0.44) {
                const pB = (this.progress - 0.14) / 0.3;
                this.squashX = 1.06 - Ease.inOut(pB) * 0.06;
                this.squashY = 0.95 + Ease.inOut(pB) * 0.08;
                this.liftY = 1.5 - Ease.out(pB) * 7.5;
                this.scale = 1.0 + Ease.out(pB) * 0.08;
                this.alpha = 1.0;
                this.jitterX = 0;
            }
            else if (this.progress < 0.64) {
                const pC = (this.progress - 0.44) / 0.2;
                this.squashX = 1.0;
                this.squashY = 1.0;
                this.liftY = -6.0 + Math.sin(pC * Math.PI * 2) * 1.4;
                this.scale = 1.08 + Math.sin(pC * Math.PI) * 0.03;
                this.alpha = 1.0;
                this.jitterX = 0;
            }
            else {
                const pD = Math.min(1, (this.progress - 0.64) / 0.36);
                this.squashX = 1.0;
                this.squashY = 1.0;
                this.liftY = -6.0 - Ease.out(pD) * 38;
                this.scale = Math.max(0, 1.11 * (1 - Ease.in(pD)));
                this.alpha = Math.max(0, 1 - Ease.inOut(pD));
                this.jitterX = 0;
                if (Math.random() < 0.75 && pD < 0.92) {
                    const angle = Math.random() * Math.PI * 2;
                    const spSpeed = 18 + Math.random() * 24;
                    this.sparks.push({
                        x: Math.cos(angle) * this.radius * 0.5,
                        y: Math.sin(angle) * this.radius * 0.4,
                        vx: Math.cos(angle) * spSpeed,
                        vy: -24 - Math.random() * 32,
                        age: 0,
                        life: 0.65 + Math.random() * 0.35,
                        size: 1.4 + Math.random() * 2.2,
                        color: Math.random() < 0.35 ? '#FFFFFF' : Math.random() < 0.65 ? '#A7F3D0' : '#34D399',
                        converge: this.converge,
                    });
                }
            }
            if (this.progress >= 1.0) {
                this.scale = 0;
                this.alpha = 0;
                this.state = 'dead';
            }
        }
        else if (this.state === 'failing') {
            this.progress += dt / 0.95;
            if (this.progress < 0.35) {
                const p = this.progress / 0.35;
                this.liftY = 0;
                this.scale = 1.0 + Math.sin(p * Math.PI) * 0.04;
                this.alpha = 1.0;
                this.jitterX = Math.sin(p * 55) * 2.4;
            }
            else if (this.progress < 0.58) {
                const p = (this.progress - 0.35) / 0.23;
                this.liftY = 0;
                this.scale = 1.04 + Math.sin(p * 32) * 0.03;
                this.alpha = 1.0;
                this.jitterX = Math.sin(p * 75) * 3.4 * (1 - p * 0.4);
            }
            else {
                const p = Math.min(1, (this.progress - 0.58) / 0.42);
                this.liftY = Ease.in(p) * 18;
                this.scale = Math.max(0, 1.06 * (1 - Ease.in(p)));
                this.alpha = Math.max(0, 1 - Ease.inOut(p));
                this.jitterX = (Math.random() - 0.5) * 2.5 * (1 - p);
                if (Math.random() < 0.7 && p < 0.92) {
                    this.sparks.push({
                        x: (Math.random() - 0.5) * this.radius * 1.3,
                        y: (Math.random() - 0.5) * this.radius * 0.7,
                        vx: (Math.random() - 0.5) * 16,
                        vy: 14 + Math.random() * 28,
                        age: 0,
                        life: 0.55 + Math.random() * 0.25,
                        size: 1.2 + Math.random() * 1.8,
                        color: Math.random() < 0.35 ? '#FECACA' : Math.random() < 0.65 ? '#F87171' : '#EF4444',
                        converge: false,
                    });
                }
            }
            if (this.progress >= 1.0) {
                this.scale = 0;
                this.alpha = 0;
                this.state = 'dead';
            }
        }
        else if (this.state === 'retiring') {
            this.progress += dt / 0.35;
            const p = Math.min(1, this.progress);
            this.scale = Math.max(0, 1 - Ease.in(p));
            this.alpha = Math.max(0, 1 - Ease.out(p));
            if (this.progress >= 1.0) {
                this.scale = 0;
                this.alpha = 0;
                this.state = 'dead';
            }
        }
        else {
            this.scale += (this.targetScale - this.scale) * (1 - Math.pow(0.002, dt));
            this.alpha += (this.targetAlpha - this.alpha) * (1 - Math.pow(0.002, dt));
            this.x += (this.targetX - this.x) * (1 - Math.pow(0.001, dt));
            this.y += (this.targetY - this.y) * (1 - Math.pow(0.001, dt));
            this.radius += (this.targetRadius - this.radius) * (1 - Math.pow(0.002, dt));
        }
        for (const sp of this.sparks) {
            sp.age += dt;
            sp.vx *= Math.pow(0.85, dt * 60);
            sp.vy *= Math.pow(0.85, dt * 60);
            if (sp.converge && coreX !== undefined && coreY !== undefined) {
                const toX = coreX - (this.x + sp.x);
                const toY = coreY - (this.y + sp.y);
                const dist = Math.hypot(toX, toY);
                if (dist > 12) {
                    const force = Math.min(220, 3600 / (dist + 30));
                    sp.vx += (toX / dist) * force * dt;
                    sp.vy += (toY / dist) * force * dt;
                }
            }
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
        }
        this.sparks = this.sparks.filter((sp) => sp.age < sp.life);
    }
}
export const COMMON_STATES = {
    idle: { label: 'idle', col: '#E6E9EE', tint: 0, eye: 'pill', badge: null, breathes: true },
    working: { label: 'working', col: '#3B9EFF', tint: 0.72, eye: 'pill', badge: ['dots', '#3B9EFF'] },
    thinking: { label: 'thinking', col: '#8B5CF6', tint: 0.72, eye: 'pill', badge: ['dots', '#8B5CF6'], look: [0.55, 0.55] },
    searching: { label: 'searching', col: '#6366F1', tint: 0.72, eye: 'pill', badge: ['dots', '#6366F1'], scans: true },
    approval: { label: 'approval', col: '#F5A524', tint: 0.78, eye: 'wide', badge: ['bang', '#F5A524'], bounces: true },
    question: { label: 'question', col: '#22D3EE', tint: 0.75, eye: 'pill', badge: ['q', '#22D3EE'], tilt: 0.17 },
    error: { label: 'error', col: '#F4505E', tint: 0.78, eye: 'flat', badge: ['dot', '#F4505E'] },
    finished: { label: 'finished', col: '#34D399', tint: 0.35, eye: 'happy', badge: ['dot', '#34D399'] },
    sleeping: { label: 'sleeping', col: '#94A3B8', tint: 0.32, eye: 'closed', badge: null, breathes: true, zz: true },
    ratelimit: { label: 'ratelimit', col: '#FB923C', tint: 0.72, eye: 'tired', badge: ['dot', '#FB923C'], sweat: true },
    dizzy: { label: 'dizzy', col: '#F472B6', tint: 0.7, eye: 'spiral', badge: null },
    streaming: { label: 'streaming', col: '#10B981', tint: 0.72, eye: 'pill', badge: ['dots', '#10B981'], streams: true },
    listening: { label: 'listening', col: '#06B6D4', tint: 0.72, eye: 'pill', badge: ['dots', '#06B6D4'], listens: true },
};
export class AegisOrbBot {
    c;
    x;
    s = {
        yaw: 0,
        pitch: 0,
        roll: 0,
        tilt: 0,
        open: 1,
        sx: 1,
        sy: 1,
        oy: 0,
        ox: 0,
        tint: 0,
        morph: 0,
        hands: 0,
        blush: 0,
        es: 1,
        badgeS: 0,
    };
    tg;
    tw = [];
    lock = {};
    palette;
    col = [230, 233, 238];
    colT = [230, 233, 238];
    state = 'idle';
    cfg = COMMON_STATES.idle;
    eyeOv = null;
    ovUntil = 0;
    badge = null;
    badgeCol = '#fff';
    _bk = 'none';
    _bt = 0;
    parts = [];
    look = { x: 0, y: 0 };
    t0;
    nextBlink;
    waveStart = 0;
    waveUntil = 0;
    greetToken = 0;
    last = performance.now();
    lastAmbient = performance.now();
    slapTimes = [];
    dragOffset = { x: 0, y: 0 };
    dragVel = { x: 0, y: 0 };
    isDragging = false;
    lastDragPos = null;
    coreGlowEnabled = true;
    parallaxLightEnabled = true;
    opticScanEnabled = true;
    subagents = [];
    subagentIdCounter = 0;
    subagentCount = 0;
    /** Last center the body was DRAWN at — the fleet anchors to this, not to
     *  an independently-recomputed center, so ring and orb never drift apart. */
    orbCenterX = null;
    orbCenterY = null;
    skinShading = NEUTRAL_SKIN_SHADING;
    smoothedSwarmCount = 0;
    assimilationPulses = [];
    lastAssimilation = performance.now();
    swarmAbsorbGlow = 0;
    particleOverhang = 0;
    isMini = false;
    bodyColor = null;
    onDizzy;
    get busy() {
        return this.tw.length > 0 || this.state !== 'idle' || this.parts.length > 0 || this.subagents.length > 0;
    }
    update(_dt) {
        this.tick();
    }
    constructor(canvas, skinKey = 'emerald') {
        let effectiveCanvas = canvas;
        if (!effectiveCanvas) {
            effectiveCanvas =
                typeof document !== 'undefined'
                    ? document.createElement('canvas')
                    : { width: 320, height: 320, getContext: () => null };
        }
        this.c = effectiveCanvas;
        const ctx = effectiveCanvas.getContext?.('2d');
        this.x = ctx || {};
        this.tg = { ...this.s };
        this.palette = ZAVORTH_ORB_SKINS[skinKey] || ZAVORTH_ORB_SKINS.emerald;
        this.skinShading = deriveSkinShading(this.palette);
        this.t0 = performance.now() - Math.random() * 5000;
        this.nextBlink = performance.now() + 1800 + Math.random() * 2000;
    }
    setSkin(skinKey) {
        const key = skinKey === 'grok' ? 'studioWhite' : skinKey;
        if (ZAVORTH_ORB_SKINS[key]) {
            this.palette = ZAVORTH_ORB_SKINS[key];
            this.skinShading = deriveSkinShading(this.palette);
        }
    }
    setSkinDefinition(skin) {
        if (!isOrbSkinShape(skin))
            return;
        this.palette = skin;
        this.skinShading = deriveSkinShading(skin);
    }
    anim(p, keys, after) {
        this.tw = this.tw.filter((t) => t.p !== p);
        this.tw.push({ p, keys, i: 0, from: this.s[p] ?? 0, t0: performance.now(), after });
        this.lock[p] = 1;
    }
    setState(n, force = false) {
        if (!COMMON_STATES[n])
            return;
        if (this.state === n && !force)
            return;
        this.state = n;
        const c = (this.cfg = COMMON_STATES[n]);
        this.colT = hexRgb(c.col);
        this.tg.tint = c.tint;
        this.tg.tilt = c.tilt || 0;
        this.setBadge(c.badge);
        if (n === 'finished') {
            this.roll(950, 1);
            setTimeout(() => this.emit('spark', 5), 500);
        }
        else if (n === 'error') {
            this.anim('ox', [
                [0.08, 50, Ease.out],
                [-0.08, 70, Ease.inOut],
                [0.05, 70, Ease.inOut],
                [0, 90, Ease.out],
            ]);
        }
        else if (n === 'approval') {
            this.anim('oy', [
                [-0.2, 150, Ease.out],
                [0, 300, Ease.back],
            ]);
        }
        else if (n === 'dizzy') {
            this.anim('pitch', [[0, 80, Ease.out]]);
            this.roll(1300, 2, () => {
                setTimeout(() => {
                    if (this.state === 'dizzy')
                        this.setState('idle');
                }, 400);
            });
        }
        else if (n === 'ratelimit') {
            this.emit('sweat', 1);
        }
        else if (n === 'streaming') {
            this.blink();
        }
        else if (n === 'listening') {
            this.anim('tilt', [[0.12, 180, Ease.out]]);
            this.blink();
        }
    }
    setBadge(b) {
        const key = b ? b.join() : 'none';
        if (key === this._bk)
            return;
        this._bk = key;
        const tok = ++this._bt;
        this.anim('badgeS', [[0, 90, Ease.inOut]]);
        setTimeout(() => {
            if (tok !== this._bt)
                return;
            this.badge = b ? b[0] : null;
            this.badgeCol = b ? b[1] : null;
            if (b)
                this.anim('badgeS', [[1, 280, Ease.back]]);
        }, 100);
    }
    blink() {
        if (this.lock.open)
            return;
        this.anim('open', [
            [0.06, 70, Ease.inOut],
            [1, 130, Ease.out],
        ]);
    }
    roll(d = 900, turns = 1, after) {
        this.s.roll = 0;
        this.anim('roll', [[Math.PI * 2 * turns, d, Ease.inOut]], () => {
            this.s.roll = 0;
            delete this.lock.roll;
            if (after)
                after();
        });
    }
    gulp() {
        this.anim('sy', [
            [0.76, 80, Ease.out],
            [1.2, 130, Ease.out],
            [1, 220, Ease.back],
        ]);
        this.anim('sx', [
            [1.28, 80, Ease.out],
            [0.9, 130, Ease.out],
            [1, 220, Ease.back],
        ]);
        this.anim('oy', [
            [-0.12, 100, Ease.out],
            [0, 200, Ease.back],
        ]);
        this.blink();
        this.eyeOv = 'happy';
        this.ovUntil = performance.now() + 500;
    }
    emote(n, d = 1800) {
        const map = {
            love: 'heart',
            surprised: 'dot',
            proud: 'star',
            wink: 'wink',
            yawn: 'tired',
            happy: 'happy',
            annoyed: 'line',
        };
        this.eyeOv = map[n] || 'happy';
        this.ovUntil = performance.now() + d;
        if (n === 'love') {
            this.anim('blush', [
                [1, 300, Ease.out],
                [1, (d - 0.6) * 1000, Ease.lin],
                [0, 300, Ease.inOut],
            ]);
            this.emit('heart', 4);
            this.anim('oy', [
                [-0.1, 160, Ease.out],
                [0, 300, Ease.back],
            ]);
            this.anim('tilt', [
                [-0.08, 180, Ease.out],
                [0.08, 340, Ease.inOut],
                [0, 220, Ease.inOut],
            ]);
        }
        else if (n === 'surprised') {
            this.anim('oy', [
                [-0.3, 140, Ease.out],
                [0, 380, Ease.back],
            ]);
            this.anim('es', [
                [1.35, 120, Ease.out],
                [1, 500, Ease.inOut],
            ]);
        }
        else if (n === 'proud') {
            this.emit('star', 5);
            this.anim('tilt', [
                [-0.14, 220, Ease.out],
                [-0.14, (d - 0.5) * 1000, Ease.lin],
                [0, 280, Ease.inOut],
            ]);
            this.anim('blush', [
                [0.7, 250, Ease.out],
                [0.7, (d - 0.5) * 1000, Ease.lin],
                [0, 300, Ease.inOut],
            ]);
        }
        else if (n === 'wink') {
            this.anim('tilt', [
                [0.13, 160, Ease.out],
                [0.13, (d - 0.4) * 1000, Ease.lin],
                [0, 240, Ease.inOut],
            ]);
        }
        else if (n === 'yawn') {
            this.anim('sy', [
                [1.14, 500, Ease.inOut],
                [1, 500, Ease.inOut],
            ]);
            this.anim('sx', [
                [0.92, 500, Ease.inOut],
                [1, 500, Ease.inOut],
            ]);
            setTimeout(() => {
                this.eyeOv = 'closed';
                this.emit('z', 2);
            }, 700);
        }
        else if (n === 'happy') {
            this.anim('oy', [
                [-0.28, 120, Ease.out],
                [0.03, 200, Ease.inOut],
                [0, 160, Ease.back],
            ]);
            this.anim('sy', [
                [0.82, 80, Ease.out],
                [1.18, 130, Ease.out],
                [0.88, 160, Ease.inOut],
                [1, 200, Ease.back],
            ]);
            this.anim('sx', [
                [1.15, 80, Ease.out],
                [0.88, 130, Ease.out],
                [1.06, 160, Ease.inOut],
                [1, 200, Ease.back],
            ]);
            this.anim('blush', [
                [0.6, 200, Ease.out],
                [0, 600, Ease.inOut],
            ]);
        }
        else if (n === 'annoyed') {
            this.eyeOv = 'line';
            this.ovUntil = performance.now() + 800;
            this.anim('yaw', [
                [-0.65, 50, Ease.out],
                [0.65, 90, Ease.inOut],
                [-0.5, 80, Ease.inOut],
                [0.4, 75, Ease.inOut],
                [-0.2, 70, Ease.inOut],
                [0, 140, Ease.out],
            ]);
        }
    }
    emit(type, n) {
        for (let i = 0; i < n; i++) {
            const isZ = type === 'z';
            this.parts.push({
                type,
                x: (Math.random() - 0.5) * 0.9 + (isZ ? 0.55 : 0),
                y: -0.7 - Math.random() * 0.2,
                vx: (Math.random() - 0.5) * 0.35 + (isZ ? 0.18 : 0),
                vy: -(0.45 + Math.random() * 0.35),
                age: -i * 0.14,
                life: 1.3 + Math.random() * 0.5,
                rot: Math.random() * Math.PI * 2,
                sz: 0.15 + Math.random() * 0.08,
            });
        }
    }
    setSubagentCount(targetCount) {
        const n = Math.max(0, Math.min(32, Math.floor(targetCount) || 0));
        this.subagentCount = n;
        this.syncSubagentEntities(n);
    }
    syncSubagentEntities(targetCount) {
        const active = this.subagents.filter((s) => s.state === 'active');
        const diff = targetCount - active.length;
        if (diff > 0) {
            const W = this.c.width;
            const H = this.c.height;
            const R = W * 0.33;
            const cx = this.orbCenterX ?? W / 2;
            const cy = this.orbCenterY ?? H / 2;
            const initialSlots = computeSubagentSlots(targetCount, cx, cy, R, this.badge !== null, performance.now() / 1000);
            for (let i = 0; i < diff; i++) {
                const slotIdx = active.length + i;
                const slot = initialSlots[slotIdx] || {
                    x: cx + 88,
                    y: cy - 40,
                    radius: 13.5,
                    role: SUBAGENT_ROLES[slotIdx % SUBAGENT_ROLES.length],
                    side: 1,
                };
                const id = 'sub_' + ++this.subagentIdCounter;
                const sub = new ZavorthSubagent(id, slotIdx, slot);
                this.subagents.push(sub);
            }
        }
        else if (diff < 0) {
            const toRemove = -diff;
            for (let i = 0; i < toRemove; i++) {
                const idx = active.length - 1 - i;
                if (active[idx]) {
                    active[idx].fadeRetire();
                }
            }
        }
    }
    spawnAssimilationPulse() {
        const angle = (performance.now() / 1000) * 1.25 + Math.random() * Math.PI * 2;
        this.assimilationPulses.push({
            t: 0,
            duration: 0.65,
            angle,
            color: Math.random() > 0.5 ? '#10B981' : '#38BDF8',
        });
    }
    tick() {
        const n = performance.now();
        const dt = Math.min((n - this.last) / 1000, 0.1);
        this.last = n;
        const s = this.s;
        const c = this.cfg;
        // Tween progression
        for (const tw of this.tw) {
            const elapsed = n - tw.t0;
            let acc = 0;
            let targetVal = tw.from;
            let done = false;
            for (let i = 0; i < tw.keys.length; i++) {
                const [kVal, dur, easeFn] = tw.keys[i];
                if (elapsed <= acc + dur) {
                    const t = easeFn((elapsed - acc) / dur);
                    targetVal = tw.from + (kVal - tw.from) * t;
                    break;
                }
                acc += dur;
                tw.from = kVal;
                if (i === tw.keys.length - 1)
                    done = true;
            }
            s[tw.p] = done ? tw.keys[tw.keys.length - 1][0] : targetVal;
            if (done) {
                delete this.lock[tw.p];
                if (tw.after)
                    tw.after();
            }
        }
        this.tw = this.tw.filter((t) => this.lock[t.p]);
        // Color interpolation
        for (let i = 0; i < 3; i++) {
            this.col[i] += (this.colT[i] - this.col[i]) * Math.min(1, dt * 5);
        }
        // Breathing & idle gaze
        const t = (n - this.t0) / 1000;
        if (c.breathes && !this.lock.sy) {
            s.sy = 1 + Math.sin(t * 1.8) * 0.024;
            s.sx = 1 - Math.sin(t * 1.8) * 0.012;
        }
        if (!this.lock.yaw)
            s.yaw += (this.look.x * 0.35 - s.yaw) * dt * 4;
        if (!this.lock.pitch)
            s.pitch += (this.look.y * 0.28 - s.pitch) * dt * 4;
        // Natural blinks
        if (n > this.nextBlink && !this.lock.open) {
            this.blink();
            this.nextBlink = n + 2200 + Math.random() * 2800;
        }
        if (this.eyeOv && n > this.ovUntil)
            this.eyeOv = null;
        // Ambient particles
        if (n - this.lastAmbient > 1300) {
            this.lastAmbient = n;
            if (c.zz)
                this.emit('z', 1);
            if (c.sweat && Math.random() < 0.5)
                this.emit('sweat', 1);
        }
        // Update fleet — anchored at the last DRAWN orb center so the ring and
        // the body share one origin (previously tick used H/2 while draw added
        // particleOverhang/2, offsetting the swarm above the mascot).
        const W = this.c.width;
        const H = this.c.height;
        const R = W * 0.33;
        const cx = this.orbCenterX ?? W / 2 + s.ox * R + this.dragOffset.x;
        const cy = this.orbCenterY ?? H / 2 + s.oy * R + R * 0.04 + this.dragOffset.y;
        const activeSubagents = this.subagents.filter((sub) => sub.state === 'active');
        const activeSlots = computeSubagentSlots(activeSubagents.length, cx, cy, R, this.badge !== null, n / 1000);
        activeSubagents.forEach((sub, idx) => {
            if (activeSlots[idx]) {
                sub.targetX = activeSlots[idx].x;
                sub.targetY = activeSlots[idx].y;
                sub.targetRadius = activeSlots[idx].radius;
                sub.role = activeSlots[idx].role;
            }
        });
        for (const sub of this.subagents) {
            sub.update(dt, cx, cy);
        }
        this.subagents = this.subagents.filter((sub) => sub.state !== 'dead');
        if (this.subagentCount >= 4 && n - this.lastAssimilation > 2400) {
            this.lastAssimilation = n + Math.random() * 800;
            this.spawnAssimilationPulse();
        }
        for (const pulse of this.assimilationPulses) {
            pulse.t += dt / pulse.duration;
            if (pulse.t >= 1) {
                this.emit('spark', 2);
            }
        }
        this.assimilationPulses = this.assimilationPulses.filter((p) => p.t < 1);
        for (const p of this.parts)
            p.age += dt;
        this.parts = this.parts.filter((p) => p.age < p.life);
    }
    draw(targetCtx, width, height) {
        if (targetCtx)
            this.x = targetCtx;
        const x = this.x;
        const W = width || this.c.width || 320;
        const H = height || this.c.height || 320;
        const s = this.s;
        const c = this.cfg;
        const P = this.palette;
        x.clearRect(0, 0, W, H);
        const R = W * 0.3;
        const cx = W / 2 + s.ox * R + this.dragOffset.x;
        const cy = H / 2 + this.particleOverhang / 2 + s.oy * R + R * 0.04 + this.dragOffset.y;
        // Single source of truth: the fleet (tick) orbits exactly where the body
        // is drawn (overhang included) — no tick-vs-draw center skew.
        this.orbCenterX = cx;
        this.orbCenterY = cy;
        const col = this.col;
        const rollT = s.roll || 0;
        // 1. Soft Ambient Drop Shadow (expanded mode only)
        if (!this.isMini && R > 14) {
            x.save();
            const shadowDist = Math.max(0.1, 1 - (this.dragOffset.y < 0 ? -this.dragOffset.y / 85 : 0));
            const shadowScale = Math.max(0.48, 1 - (s.oy || 0) * 1.1) * shadowDist;
            const shadowX = cx - (this.parallaxLightEnabled ? (this.look.x || 0) * R * 0.14 : 0);
            const shadowY = cy + R * 0.94;
            const gShadow = x.createRadialGradient(shadowX, shadowY, R * 0.06, shadowX, shadowY, R * 0.88 * shadowScale);
            gShadow.addColorStop(0, 'rgba(0, 0, 0, ' + 0.42 * shadowDist + ')');
            gShadow.addColorStop(0.5, 'rgba(0, 0, 0, ' + 0.16 * shadowDist + ')');
            gShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            x.fillStyle = gShadow;
            x.beginPath();
            x.ellipse(shadowX, shadowY, R * 0.88 * shadowScale, R * 0.22 * shadowScale, 0, 0, Math.PI * 2);
            x.fill();
            x.restore();
        }
        // 2. Floating Hands
        if (!this.isMini && R > 14 && s.hands > 0.01) {
            const now = performance.now();
            const isWaving = now >= this.waveStart && this.waveStart > 0 && now < this.waveUntil;
            const wt = isWaving ? (now - this.waveStart) / 1000 : 0;
            const bodyH = 2 * R;
            const hew = 0.28 * R * s.hands;
            const heh = 0.24 * R * s.hands;
            const hwB = R * s.sx;
            const hhB = R * s.sy;
            for (const sd of [-1, 1]) {
                let localX;
                let localY;
                let handRot = 0;
                if (sd > 0 && isWaving) {
                    const rise = Math.min(1.0, wt / 0.18);
                    const riseEased = 1 - Math.pow(1 - rise, 3);
                    const restX = hwB * 1.05;
                    const restY = hhB * 0.55;
                    const oscX = Math.cos(13 * wt) * 0.06 * bodyH;
                    const oscY = -Math.sin(13 * wt) * 0.14 * bodyH;
                    const waveX = hwB * 1.08 + oscX;
                    const waveY = -hhB * 0.15 + oscY;
                    localX = restX + (waveX - restX) * riseEased;
                    localY = restY + (waveY - restY) * riseEased;
                    handRot = (-0.5 + Math.sin(13 * wt) * 0.35) * riseEased;
                }
                else if (sd < 0 && isWaving) {
                    localX = -hwB * 1.05;
                    localY = hhB * 0.55 + Math.sin(6 * wt) * 0.04 * bodyH;
                }
                else {
                    localX = sd * hwB * 1.05;
                    localY = hhB * 0.55;
                }
                const cosT = Math.cos(s.tilt);
                const sinT = Math.sin(s.tilt);
                const worldX = cx + cosT * localX - sinT * localY;
                const worldY = cy + sinT * localX + cosT * localY;
                x.save();
                x.translate(worldX, worldY);
                if (handRot !== 0)
                    x.rotate(handRot);
                const gH = x.createRadialGradient(-hew * 0.3, -heh * 0.3, hew * 0.1, 0, 0, Math.max(hew, heh) * 1.1);
                gH.addColorStop(0, P.base[0]);
                gH.addColorStop(0.5, P.base[1]);
                gH.addColorStop(1, P.base[3] || P.base[2]);
                x.fillStyle = gH;
                x.beginPath();
                x.ellipse(0, 0, hew, heh, 0, 0, Math.PI * 2);
                x.fill();
                x.lineWidth = 1.0;
                x.strokeStyle = 'rgba(255, 255, 255, 0.4)';
                x.stroke();
                x.restore();
            }
        }
        // 3. Transform Sphere Body
        x.save();
        x.translate(cx, cy);
        x.rotate(s.tilt + Math.sin(rollT) * 0.1);
        x.scale(s.sx, s.sy);
        const spherePath = new Path2D();
        spherePath.arc(0, 0, R, 0, Math.PI * 2);
        // 4. Base Ceramic/Polycarbonate Gradient
        const gBase = x.createLinearGradient(-R * 0.7, -R * 0.8, R * 0.7, R * 0.9);
        gBase.addColorStop(0, P.base[0]);
        gBase.addColorStop(0.4, P.base[1]);
        gBase.addColorStop(0.8, P.base[2]);
        gBase.addColorStop(1, P.base[3]);
        x.fillStyle = gBase;
        x.fill(spherePath);
        // 4b. Fresnel rim + subsurface bloom — chromatic skins only. Neutral
        // decks have strength 0 and render exactly the legacy flat-light sphere.
        const shading = this.skinShading;
        if (shading.strength > 0.01) {
            const gFresnel = x.createRadialGradient(0, 0, R * 0.72, 0, 0, R);
            gFresnel.addColorStop(0, 'rgba(0, 0, 0, 0)');
            gFresnel.addColorStop(1, shading.fresnel);
            x.fillStyle = gFresnel;
            x.fill(spherePath);
            const gSubsurface = x.createRadialGradient(R * 0.45, R * 0.55, R * 0.08, R * 0.45, R * 0.55, R * 0.95);
            gSubsurface.addColorStop(0, shading.subsurface);
            gSubsurface.addColorStop(1, 'rgba(0, 0, 0, 0)');
            x.fillStyle = gSubsurface;
            x.fill(spherePath);
        }
        // 5. Volume Highlight
        let lx = -R * 0.32 + Math.sin(rollT) * R * 0.08;
        let ly = -R * 0.34 - Math.abs(Math.sin(rollT)) * R * 0.05;
        if (this.parallaxLightEnabled) {
            lx += (this.look.x || 0) * R * 0.28;
            ly += (this.look.y || 0) * R * 0.25;
        }
        const gVolume = x.createRadialGradient(lx, ly, R * 0.04, 0, 0, R * 1.15);
        if (shading.strength > 0.01) {
            // Chromatic skins: this gradient carries ONLY shading; the highlight
            // lives in the hard specular lobe below so color never muddies light.
            gVolume.addColorStop(0, 'rgba(0, 0, 0, 0)');
            gVolume.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
            gVolume.addColorStop(1, `rgba(0, 0, 0, ${0.28 + 0.12 * shading.strength})`);
        }
        else {
            gVolume.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
            gVolume.addColorStop(0.35, 'rgba(255, 255, 255, 0.4)');
            gVolume.addColorStop(0.75, 'rgba(0, 0, 0, 0)');
            gVolume.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
        }
        x.fillStyle = gVolume;
        x.fill(spherePath);
        if (shading.strength > 0.01) {
            // 5b. Hard specular lobe — small, pure white, 100% dye-immune.
            const gSpec = x.createRadialGradient(lx, ly, R * 0.02, lx, ly, R * 0.34);
            gSpec.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
            gSpec.addColorStop(1, 'rgba(255, 255, 255, 0)');
            x.fillStyle = gSpec;
            x.fill(spherePath);
        }
        // 6. Dynamic Mood Tint
        if (s.tint > 0.01) {
            const gTint = x.createLinearGradient(0, R, 0, -R * 0.25);
            gTint.addColorStop(0, rgba(col, 0.65 * s.tint));
            gTint.addColorStop(1, rgba(col, 0));
            x.fillStyle = gTint;
            x.fill(spherePath);
        }
        // 7. Top-Left Rim Crest & Bottom Bounce Light
        if (R > 0.8) {
            x.save();
            x.lineWidth = 1.6;
            x.strokeStyle = P.rimLight || 'rgba(255, 255, 255, 0.95)';
            x.beginPath();
            x.arc(0, 0, Math.max(0.1, R - 0.8), Math.PI * 1.1, Math.PI * 1.85);
            x.stroke();
            x.restore();
            x.save();
            x.lineWidth = 1.2;
            x.strokeStyle = 'rgba(255, 255, 255, 0.25)';
            x.beginPath();
            x.arc(0, 0, Math.max(0.1, R - 0.8), Math.PI * 0.2, Math.PI * 0.8);
            x.stroke();
            x.restore();
        }
        // 9. Rosy Cheeks
        const bl = Math.max(s.blush, s.tint * 0.35);
        if (bl > 0.01) {
            x.save();
            x.clip(spherePath);
            const yo = Math.sin(s.yaw) * R * 0.5;
            x.fillStyle = 'rgba(255, 120, 150, ' + 0.42 * bl + ')';
            for (const sd of [-1, 1]) {
                x.beginPath();
                x.ellipse(sd * R * 0.44 + yo, R * 0.17, R * 0.14, R * 0.075, 0, 0, Math.PI * 2);
                x.fill();
            }
            x.restore();
        }
        // 10. Optic Lidar Scan
        if ((this.state === 'searching' || c.scans) && this.opticScanEnabled) {
            x.save();
            x.clip(spherePath);
            const scanPhase = ((performance.now() / 1000) * 1.4) % 1;
            const scanY = -R * 0.82 + scanPhase * (R * 1.64);
            const scanG = x.createLinearGradient(0, scanY - 10, 0, scanY + 10);
            scanG.addColorStop(0, 'rgba(56, 189, 248, 0)');
            scanG.addColorStop(0.5, 'rgba(56, 189, 248, 0.55)');
            scanG.addColorStop(1, 'rgba(56, 189, 248, 0)');
            x.fillStyle = scanG;
            x.fillRect(-R, scanY - 10, 2 * R, 20);
            x.strokeStyle = 'rgba(255, 255, 255, 0.9)';
            x.lineWidth = 1.2;
            x.beginPath();
            x.moveTo(-R * 0.92, scanY);
            x.lineTo(R * 0.92, scanY);
            x.stroke();
            x.restore();
        }
        // 11. CNC STADIUM EYES — 3D Spherical Tracking
        x.save();
        x.clip(spherePath);
        const eyeShape = this.eyeOv || this.cfg.eye;
        const slotW = R * 0.225 * s.es;
        const slotH = R * 0.365 * s.es;
        const eyeSpacing = 0.36;
        for (const sd of [-1, 1]) {
            const yaw = sd * eyeSpacing + s.yaw;
            let pitch = s.pitch + rollT;
            pitch = (((pitch + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
            const cp = Math.cos(pitch);
            const cy = Math.cos(yaw);
            if (cy * cp < 0.02)
                continue;
            const px = Math.sin(yaw) * cp * R;
            const py = -Math.sin(pitch) * R;
            const fx = Math.max(0.12, cy);
            const fy = Math.max(0.06, cp);
            x.save();
            x.translate(px, py);
            x.scale(fx, fy);
            this.drawSentinelEye(eyeShape, slotW, slotH, s.open, sd, P);
            x.restore();
        }
        x.restore();
        x.restore(); // end sphere root transform
        // 12. Adaptive Multi-Agent Swarm
        this.drawAdaptiveSwarm(cx, cy, R);
        // 13. Status Badges (Monotonic Race-Guarded)
        if (this.badge && s.badgeS > 0.01) {
            const bx = cx - R * 0.52 * s.sx;
            const by = cy - R * 0.88 * s.sy;
            x.save();
            x.translate(bx, by);
            x.scale(s.badgeS, s.badgeS);
            const bcol = this.badgeCol || '#fff';
            if (this.badge === 'dots') {
                const bw = R * 0.74;
                const bh = R * 0.42;
                x.fillStyle = '#000';
                roundRectPath(x, -bw / 2 - R * 0.07, -bh / 2 - R * 0.07, bw + R * 0.14, bh + R * 0.14, (bh + R * 0.14) / 2);
                x.fill();
                x.fillStyle = bcol;
                roundRectPath(x, -bw / 2, -bh / 2, bw, bh, bh / 2);
                x.fill();
                const tt = performance.now() / 1000;
                for (let i = 0; i < 3; i++) {
                    const ph = (((tt * 2.4 - i * 0.22) % 1) + 1) % 1;
                    const r = R * 0.06 * (1 + 0.4 * Math.max(0, Math.sin(ph * Math.PI * 2)));
                    x.fillStyle = 'rgba(255,255,255,0.95)';
                    x.beginPath();
                    x.arc((i - 1) * R * 0.19, 0, r, 0, Math.PI * 2);
                    x.fill();
                }
            }
            else if (this.badge === 'bang' || this.badge === 'q') {
                x.fillStyle = '#000';
                x.beginPath();
                x.arc(0, 0, R * 0.3, 0, Math.PI * 2);
                x.fill();
                x.fillStyle = bcol;
                x.beginPath();
                x.arc(0, 0, R * 0.23, 0, Math.PI * 2);
                x.fill();
                x.fillStyle = '#FFF';
                x.font = `800 ${R * 0.32}px sans-serif`;
                x.textAlign = 'center';
                x.textBaseline = 'middle';
                x.fillText(this.badge === 'bang' ? '!' : '?', 0, R * 0.02);
            }
            x.restore();
        }
        // 14. Floating Particles
        for (const p of this.parts) {
            if (p.age < 0)
                continue;
            const k = p.age / p.life;
            const a = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
            const px = cx + (p.x + p.vx * p.age) * R * 1.3;
            const py = cy + (p.y + p.vy * p.age) * R * 1.3;
            const sz = R * p.sz * (1 + k * 0.4);
            x.save();
            x.translate(px, py);
            x.globalAlpha = clamp(a, 0, 1);
            if (p.type === 'heart') {
                x.fillStyle = '#FF4D6D';
                x.rotate(Math.sin(p.age * 6) * 0.3);
                heartPath(x, sz);
                x.fill();
            }
            else if (p.type === 'star') {
                x.fillStyle = '#F7B32B';
                x.rotate(p.rot + p.age * 2);
                starPath(x, sz, sz * 0.45);
                x.fill();
            }
            else if (p.type === 'spark') {
                x.fillStyle = '#FFF';
                x.rotate(p.rot);
                starPath(x, sz * 0.8, sz * 0.18);
                x.fill();
            }
            else if (p.type === 'sweat') {
                x.fillStyle = 'rgba(96, 165, 250, 0.88)';
                sweatPath(x, sz * 0.9);
                x.fill();
            }
            else if (p.type === 'z') {
                x.fillStyle = 'rgba(210, 220, 235, 1)';
                x.font = `700 ${sz * 1.9}px sans-serif`;
                x.fillText('z', 0, 0);
            }
            x.restore();
        }
    }
    drawSentinelEye(shape, w, h, open, sd, P) {
        const x = this.x;
        x.fillStyle = P.slotBg;
        x.strokeStyle = P.slotBg;
        if (shape === 'happy') {
            const r = w * 0.95;
            const lw = Math.max(1.8, w * 0.4);
            x.save();
            x.strokeStyle = P.glow;
            x.lineWidth = lw + 2.2;
            x.lineCap = 'round';
            x.beginPath();
            x.arc(0, h * 0.1, r, Math.PI * 1.15, Math.PI * 1.85);
            x.stroke();
            x.strokeStyle = '#FFFFFF';
            x.lineWidth = lw * 0.5;
            x.beginPath();
            x.arc(0, h * 0.1, r, Math.PI * 1.15, Math.PI * 1.85);
            x.stroke();
            x.restore();
            return;
        }
        if (shape === 'closed' || open < 0.15) {
            const sw = w * 1.25;
            const sh = Math.max(2.4, w * 0.22);
            x.fillStyle = P.slotBg;
            roundRectPath(x, -sw / 2, -sh / 2, sw, sh, sh / 2);
            x.fill();
            return;
        }
        if (shape === 'line' || shape === 'flat') {
            const sw = w * 1.35;
            const sh = w * 0.28;
            roundRectPath(x, -sw / 2, -sh / 2, sw, sh, sh / 2);
            x.fill();
            return;
        }
        if (shape === 'heart') {
            x.fillStyle = '#FF4D6D';
            heartPath(x, w * 1.15);
            x.fill();
            return;
        }
        if (shape === 'star') {
            x.fillStyle = '#F7B32B';
            x.rotate((performance.now() / 1000) * 1.8 * sd);
            starPath(x, w * 1.1, w * 0.48);
            x.fill();
            return;
        }
        if (shape === 'wink') {
            if (sd === 1) {
                const sw = w * 1.25;
                const sh = Math.max(2.4, w * 0.22);
                x.fillStyle = P.slotBg;
                roundRectPath(x, -sw / 2, -sh / 2, sw, sh, sh / 2);
                x.fill();
                return;
            }
        }
        // Canonical CNC stadium slot
        const effH = Math.max(w * 0.3, h * open);
        const rad = w / 2;
        const cornerR = Math.max(0.1, Math.min(rad, effH / 2));
        x.save();
        roundRectPath(x, -w / 2, -effH / 2, w, effH, cornerR);
        x.clip();
        x.fillStyle = P.slotBg;
        roundRectPath(x, -w / 2, -effH / 2, w, effH, cornerR);
        x.fill();
        const gInner = x.createLinearGradient(-w / 2, -effH / 2, w / 2, effH / 2);
        gInner.addColorStop(0, P.innerShadow);
        gInner.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
        gInner.addColorStop(1, 'rgba(0, 0, 0, 0)');
        x.fillStyle = gInner;
        roundRectPath(x, -w / 2, -effH / 2, w, effH, cornerR);
        x.fill();
        if (rad > 0.6) {
            x.save();
            x.lineWidth = 1.0;
            x.strokeStyle = P.innerRim;
            x.beginPath();
            x.arc(0, effH / 2 - rad, Math.max(0.1, rad - 0.6), 0, Math.PI * 0.65);
            x.stroke();
            x.restore();
        }
        // Sapphire Specular Sheen
        if (rad > 0.9) {
            x.save();
            x.lineWidth = Math.max(0.8, w * 0.08);
            x.strokeStyle = 'rgba(255, 255, 255, 0.28)';
            x.beginPath();
            x.arc(0, -effH / 2 + rad, Math.max(0.1, rad - 0.9), Math.PI * 1.1, Math.PI * 1.9);
            x.stroke();
            x.restore();
        }
        // Luminous Cyber-Iris (Proportionally scaled to cavity dimensions)
        if (this.coreGlowEnabled && open > 0.25) {
            x.save();
            let slitW = Math.max(0.6, Math.min(w * 0.34, w - 0.4));
            let slitH = Math.max(1.2, effH * 0.7);
            let irisAlpha = 0.95;
            const now = performance.now();
            const breathPulse = Math.sin(now * 0.0028) * 0.07;
            irisAlpha = clamp(irisAlpha + breathPulse, 0.75, 1.0);
            if (this.cfg.streams) {
                irisAlpha = 0.55 + 0.45 * Math.abs(Math.sin(now * 0.016));
                slitW = Math.max(0.6, Math.min(w * (0.34 + 0.06 * Math.sin(now * 0.016)), w - 0.3));
            }
            // Soft contained glow
            const gBloom = x.createRadialGradient(0, 0, slitW * 0.2, 0, 0, Math.min(w, slitW * 2.0));
            const glowBase = P.glow || '#10B981';
            gBloom.addColorStop(0, glowBase);
            gBloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
            x.fillStyle = gBloom;
            x.beginPath();
            x.ellipse(0, 0, Math.min(w * 0.9, slitW * 1.8), slitH * 0.75, 0, 0, Math.PI * 2);
            x.fill();
            // Iris Slit Body
            x.fillStyle = P.coreIris;
            roundRectPath(x, -slitW / 2, -slitH / 2, slitW, slitH, slitW / 2);
            x.fill();
            // Core Specular Filament
            const coreW = Math.max(0.3, slitW * 0.35);
            const coreH = Math.max(0.8, slitH * 0.72);
            x.fillStyle = `rgba(255, 255, 255, ${0.92 * irisAlpha})`;
            roundRectPath(x, -coreW / 2, -coreH / 2, coreW, coreH, coreW / 2);
            x.fill();
            x.restore();
        }
        x.restore();
    }
    drawAdaptiveSwarm(cx, cy, R) {
        if (this.subagents.length === 0 && this.assimilationPulses.length === 0)
            return;
        const x = this.x;
        const tSec = performance.now() / 1000;
        for (const sub of this.subagents) {
            const hoverY = Math.sin(tSec * 2.4 + sub.hoverPhase) * (sub.radius > 11 ? 5 : 3.5);
            const breathe = 1 + Math.cos(tSec * 2.4 + sub.hoverPhase) * 0.02;
            const sd = sub.x < cx ? -1 : 1;
            const gazeX = (this.look.x || 0) * 0.45 - sd * 0.3;
            const gazeY = (this.look.y || 0) * 0.4;
            this.drawMiniSentinel(sub.x, sub.y, sub.radius, sub.role, gazeX, gazeY, hoverY, breathe, sub.state, sub.progress, sub.alpha, sub.scale, sub.jitterX, sub.liftY, sub.sparks, sub.squashX, sub.squashY);
        }
        if (this.assimilationPulses.length > 0) {
            for (const pulse of this.assimilationPulses) {
                const u = pulse.t;
                const startX = cx + Math.cos(pulse.angle) * (R * 1.15);
                const startY = cy - 20 + Math.sin(pulse.angle) * (R * 0.65);
                const curX = startX + Math.sin(pulse.angle * 2) * 8 * u;
                const curY = startY - 28 * u;
                x.save();
                x.globalAlpha = (1 - u) * 0.85;
                const gPulse = x.createRadialGradient(curX, curY, 0.5, curX, curY, 5 * (1 - u * 0.4));
                gPulse.addColorStop(0, '#FFFFFF');
                gPulse.addColorStop(0.4, pulse.color);
                gPulse.addColorStop(1, 'rgba(0, 0, 0, 0)');
                x.fillStyle = gPulse;
                x.beginPath();
                x.arc(curX, curY, 5 * (1 - u * 0.4), 0, Math.PI * 2);
                x.fill();
                x.restore();
            }
        }
    }
    drawMiniSentinel(mX, mY, radius, role, lookX, lookY, hoverOffset, breathe, subState, progress, alpha, scale, jitterX, liftY, sparks, squashX, squashY) {
        const x = this.x;
        x.save();
        x.globalAlpha = clamp(alpha, 0, 1);
        x.translate(mX + jitterX, mY + hoverOffset + liftY);
        const totalScaleX = scale * breathe * (squashX || 1.0);
        const totalScaleY = (scale / breathe) * (squashY || 1.0);
        if (totalScaleX !== 1.0 || totalScaleY !== 1.0) {
            x.scale(totalScaleX, totalScaleY);
        }
        const spherePath = new Path2D();
        spherePath.arc(0, 0, radius, 0, Math.PI * 2);
        const gWhite = x.createRadialGradient(-radius * 0.32, -radius * 0.34, radius * 0.04, 0, 0, radius * 1.15);
        gWhite.addColorStop(0, '#FFFFFF');
        gWhite.addColorStop(0.38, '#F8FAFC');
        gWhite.addColorStop(0.78, '#E2E8F0');
        gWhite.addColorStop(1, '#CBD5E1');
        x.fillStyle = gWhite;
        x.fill(spherePath);
        if (radius > 0.5) {
            x.lineWidth = Math.max(0.8, radius * 0.08);
            x.strokeStyle = 'rgba(255, 255, 255, 0.95)';
            x.beginPath();
            x.arc(0, 0, Math.max(0.1, radius - 0.5), Math.PI * 1.1, Math.PI * 1.85);
            x.stroke();
        }
        const gAura = x.createRadialGradient(0, 0, radius * 0.88, 0, 0, radius * 1.55);
        gAura.addColorStop(0, 'rgba(255, 255, 255, 0)');
        gAura.addColorStop(0.55, role.glow || 'rgba(16, 185, 129, 0.2)');
        gAura.addColorStop(1, 'rgba(255, 255, 255, 0)');
        x.fillStyle = gAura;
        x.beginPath();
        x.arc(0, 0, radius * 1.55, 0, Math.PI * 2);
        x.fill();
        const eyeW = radius * 0.23;
        const eyeH = radius * 0.38;
        const spacing = radius * 0.36;
        const eLx = (lookX || 0) * radius * 0.15;
        const eLy = (lookY || 0) * radius * 0.12;
        for (const sd of [-1, 1]) {
            const ex = sd * spacing + eLx;
            const ey = eLy;
            x.fillStyle = '#050711';
            roundRectPath(x, ex - eyeW / 2, ey - eyeH / 2, eyeW, eyeH, eyeW / 2);
            x.fill();
            const slitW = Math.max(1.8, eyeW * 0.32);
            const slitH = eyeH * 0.7;
            x.fillStyle = role.glow || 'rgba(52, 211, 153, 0.45)';
            roundRectPath(x, ex - slitW * 0.8, ey - slitH * 0.55, slitW * 1.6, slitH * 1.1, slitW * 0.8);
            x.fill();
            x.fillStyle = role.color;
            roundRectPath(x, ex - slitW / 2, ey - slitH / 2, slitW, slitH, slitW / 2);
            x.fill();
            const coreW = Math.max(0.7, slitW * 0.35);
            const coreH = Math.max(1.4, slitH * 0.72);
            x.fillStyle = 'rgba(255, 255, 255, 0.95)';
            roundRectPath(x, ex - coreW / 2, ey - coreH / 2, coreW, coreH, coreW / 2);
            x.fill();
        }
        if (sparks && sparks.length > 0) {
            for (const sp of sparks) {
                const k = sp.age / sp.life;
                const spAlpha = Math.max(0, 1 - k);
                const curSize = Math.max(0.5, sp.size * (1 - k * 0.3));
                x.save();
                x.translate(sp.x, sp.y);
                x.globalAlpha = spAlpha;
                const gSp = x.createRadialGradient(0, 0, 0.2, 0, 0, curSize * 2.2);
                gSp.addColorStop(0, '#FFFFFF');
                gSp.addColorStop(0.35, sp.color);
                gSp.addColorStop(1, 'rgba(0, 0, 0, 0)');
                x.fillStyle = gSp;
                x.beginPath();
                x.arc(0, 0, curSize * 2.2, 0, Math.PI * 2);
                x.fill();
                x.restore();
            }
        }
        x.restore();
    }
    getTuiView() {
        const isBlink = this.s.open < 0.35 || this.eyeOv === 'closed';
        const shape = this.eyeOv || this.cfg.eye;
        let eyeL = '▌';
        let eyeR = '▌';
        if (isBlink || this.state === 'sleeping') {
            eyeL = '─';
            eyeR = '─';
        }
        else if (shape === 'happy') {
            eyeL = '◠';
            eyeR = '◠';
        }
        else if (shape === 'heart') {
            eyeL = '♥';
            eyeR = '♥';
        }
        else if (shape === 'star') {
            eyeL = '★';
            eyeR = '★';
        }
        else if (shape === 'line' || shape === 'flat') {
            eyeL = '─';
            eyeR = '─';
        }
        else if (shape === 'spiral') {
            eyeL = '@';
            eyeR = '@';
        }
        else if (shape === 'wink') {
            eyeL = '▌';
            eyeR = '─';
        }
        else if (shape === 'tired') {
            eyeL = '▄';
            eyeR = '▄';
        }
        const st = this.state.toUpperCase();
        let sub = 'Zavorth Sentinel';
        let cmd = 'zavorth --watch';
        if (this.state === 'working') {
            sub = '••• Active Loop';
            cmd = 'agent executing task...';
        }
        else if (this.state === 'thinking') {
            sub = 'Thinking...';
            cmd = 'evaluating prompt model';
        }
        else if (this.state === 'searching') {
            sub = 'Scanning...';
            cmd = 'indexing workspace AST';
        }
        else if (this.state === 'approval') {
            sub = 'Awaiting Input';
            cmd = 'user approval [Y/n]?';
        }
        else if (this.state === 'finished') {
            sub = 'Verified Clean ✓';
            cmd = 'all goals achieved!';
        }
        else if (this.state === 'error') {
            sub = 'Error (500)';
            cmd = 'task failed (recovering)';
        }
        let armR = '';
        if (this.s.hands > 0.05 && this.waveUntil > performance.now()) {
            armR = ' /';
        }
        const art = `   ╭────────╮${armR}\n  │   ${eyeL}  ${eyeR}   │  State: ${st}\n   ╰────────╯   ${sub}`;
        const singleGlyph = this.s.hands > 0.05 ? `( ${eyeL}  ${eyeR} )/` : `( ${eyeL}  ${eyeR} )`;
        return { art, cmd, singleGlyph };
    }
}
