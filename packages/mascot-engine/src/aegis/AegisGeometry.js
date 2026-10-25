export function clamp(v, min, max) {
    return Math.min(Math.max(v, min), max);
}
export function lerp(a, b, t) {
    return a + (b - a) * t;
}
export function roundRectPath(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}
/**
 * Traces a parametric superellipse: |x/a|^n + |y/b|^n = 1
 */
export function superellipsePath(ctx, cx, cy, rx, ry, n = 2.7, steps = 64) {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const x = Math.sign(cosT) * Math.pow(Math.abs(cosT), 2 / n) * rx + cx;
        const y = Math.sign(sinT) * Math.pow(Math.abs(sinT), 2 / n) * ry + cy;
        if (i === 0)
            ctx.moveTo(x, y);
        else
            ctx.lineTo(x, y);
    }
    ctx.closePath();
}
export function starPath(ctx, outerR, innerR, points = 5) {
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const angle = (i * Math.PI) / points - Math.PI / 2;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0)
            ctx.moveTo(x, y);
        else
            ctx.lineTo(x, y);
    }
    ctx.closePath();
}
export function heartPath(ctx, sz) {
    ctx.beginPath();
    ctx.moveTo(0, sz * 0.3);
    ctx.bezierCurveTo(-sz * 0.6, -sz * 0.3, -sz * 0.6, -sz * 0.8, 0, -sz * 0.5);
    ctx.bezierCurveTo(sz * 0.6, -sz * 0.8, sz * 0.6, -sz * 0.3, 0, sz * 0.3);
    ctx.closePath();
}
export function sweatPath(ctx, sz) {
    ctx.beginPath();
    ctx.moveTo(0, -sz);
    ctx.quadraticCurveTo(sz * 0.6, -sz * 0.2, sz * 0.8, sz * 0.4);
    ctx.arc(0, sz * 0.4, sz * 0.8, 0, Math.PI, false);
    ctx.quadraticCurveTo(-sz * 0.6, -sz * 0.2, 0, -sz);
    ctx.closePath();
}
