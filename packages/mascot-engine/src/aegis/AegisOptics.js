import { roundRectPath } from './AegisGeometry.js';
export class AegisOptics {
    /**
     * Renders high-precision vertical stadium optics with dual specular reflection.
     */
    static drawEye(ctx, shape, w, h, open, side, // -1 for left eye, +1 for right eye
    primaryColor, glowColor) {
        ctx.save();
        switch (shape) {
            case 'wide':
                w *= 1.15;
                h *= 1.12;
            /* fallthrough */
            case 'pill': {
                const currentH = Math.max(h * open, w * 0.28);
                const radius = Math.min(w / 2, currentH / 2);
                // 1. Soft Outer Atmospheric Aura
                ctx.save();
                ctx.shadowColor = glowColor;
                ctx.shadowBlur = 12;
                ctx.fillStyle = primaryColor;
                roundRectPath(ctx, -w / 2, -currentH / 2, w, currentH, radius);
                ctx.fill();
                ctx.restore();
                // 2. High-Tech Glass Capsule Base (Emissive Cyan/Light)
                ctx.fillStyle = primaryColor;
                roundRectPath(ctx, -w / 2, -currentH / 2, w, currentH, radius);
                ctx.fill();
                // 3. Dual Optic Specular Highlights (Only when eye is open enough)
                if (open > 0.45) {
                    // Primary Specular Reflection (Top inner)
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
                    ctx.beginPath();
                    const specRadius = w * 0.22;
                    ctx.arc(-side * (w * 0.12), -currentH * 0.25, specRadius, 0, Math.PI * 2);
                    ctx.fill();
                    // Secondary Sub-reflection (Bottom-opposite subtle rim glint)
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
                    ctx.beginPath();
                    const subRadius = w * 0.13;
                    ctx.arc(side * (w * 0.15), currentH * 0.24, subRadius, 0, Math.PI * 2);
                    ctx.fill();
                }
                break;
            }
            case 'dot':
                ctx.fillStyle = primaryColor;
                ctx.beginPath();
                ctx.arc(0, 0, w * 0.45, 0, Math.PI * 2);
                ctx.fill();
                break;
            case 'flat':
                ctx.fillStyle = primaryColor;
                roundRectPath(ctx, -w * 0.72, -w * 0.2, w * 1.44, w * 0.4, w * 0.2);
                ctx.fill();
                break;
            case 'happy':
                ctx.strokeStyle = primaryColor;
                ctx.lineWidth = w * 0.42;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.arc(0, h * 0.18, w * 0.82, Math.PI * 1.12, Math.PI * 1.88);
                ctx.stroke();
                break;
            case 'closed':
                ctx.strokeStyle = primaryColor;
                ctx.lineWidth = w * 0.36;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.arc(0, -h * 0.08, w * 0.78, Math.PI * 0.15, Math.PI * 0.85);
                ctx.stroke();
                break;
            case 'spiral': {
                ctx.strokeStyle = primaryColor;
                ctx.lineWidth = w * 0.22;
                ctx.lineCap = 'round';
                ctx.beginPath();
                for (let a = 0; a < 4.4 * Math.PI; a += 0.2) {
                    const r = w * 0.06 + a * w * 0.058;
                    const aa = a + (performance.now() / 1000) * 9 * side;
                    const px = Math.cos(aa) * r;
                    const py = Math.sin(aa) * r;
                    if (a === 0)
                        ctx.moveTo(px, py);
                    else
                        ctx.lineTo(px, py);
                }
                ctx.stroke();
                break;
            }
            case 'tired':
                ctx.fillStyle = primaryColor;
                roundRectPath(ctx, -w / 2, -h * 0.02, w, h * 0.38, w / 2);
                ctx.fill();
                roundRectPath(ctx, -w * 0.62, -h * 0.1, w * 1.24, w * 0.22, w * 0.11);
                ctx.fill();
                break;
            case 'wink':
                if (side < 0) {
                    ctx.fillStyle = primaryColor;
                    roundRectPath(ctx, -w / 2, -h / 2, w, h, w / 2);
                    ctx.fill();
                }
                else {
                    ctx.strokeStyle = primaryColor;
                    ctx.lineWidth = w * 0.48;
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.arc(0, h * 0.18, w * 0.82, Math.PI * 1.12, Math.PI * 1.88);
                    ctx.stroke();
                }
                break;
            default:
                ctx.fillStyle = primaryColor;
                roundRectPath(ctx, -w / 2, -h / 2, w, h, w / 2);
                ctx.fill();
        }
        ctx.restore();
    }
}
