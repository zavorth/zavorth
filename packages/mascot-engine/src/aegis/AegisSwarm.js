import { clamp, lerp } from './AegisGeometry.js';
export class SubagentDrone {
    id;
    index;
    total;
    state = 'active';
    // Kinematic coordinates
    x = 0;
    y = 0;
    scale = 0;
    targetScale = 1;
    alpha = 0;
    targetAlpha = 1;
    // Orbital parameters
    orbitAngle = 0;
    orbitRadius = 0;
    targetRadius = 0;
    bobPhase = 0;
    speed = 1;
    baseSize = 28;
    // Senior Transition State Machine
    completeProgress = 0;
    failProgress = 0;
    sparkles = [];
    jitterX = 0;
    jitterY = 0;
    constructor(id, index, total) {
        this.id = id;
        this.index = index;
        this.total = total;
        this.orbitAngle = (index / Math.max(total, 1)) * Math.PI * 2;
        this.bobPhase = Math.random() * Math.PI * 2;
    }
    complete(fast = false) {
        if (this.state !== 'active')
            return;
        this.state = 'completing';
        this.completeProgress = 0;
        // Emit crystalline emerald sparkles
        const count = fast ? 12 : 24;
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 1.2 + Math.random() * 2.8;
            this.sparkles.push({
                x: 0,
                y: (Math.random() - 0.5) * this.baseSize,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 1.2,
                size: 1.5 + Math.random() * 2.5,
                life: 0,
                maxLife: 20 + Math.random() * 20,
                color: Math.random() > 0.3 ? '#34D399' : '#A7F3D0',
            });
        }
    }
    fail() {
        if (this.state !== 'active')
            return;
        this.state = 'failing';
        this.failProgress = 0;
        // Emit ruby warning embers
        for (let i = 0; i < 16; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 0.8 + Math.random() * 2.0;
            this.sparkles.push({
                x: 0,
                y: 0,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: 1.8 + Math.random() * 2.2,
                life: 0,
                maxLife: 18 + Math.random() * 15,
                color: '#F43F5E',
            });
        }
    }
    update(dt, centerX, centerY, baseOrbitRadius, tier) {
        // 1. Orbital Physics update
        this.orbitAngle += dt * this.speed * 0.45;
        this.bobPhase += dt * 2.2;
        const angle = this.orbitAngle;
        const r = lerp(this.orbitRadius, this.targetRadius, 0.08);
        this.orbitRadius = r;
        // Distinct depth / tilt depending on tier
        const tilt = tier === 1 ? 0.45 : tier === 2 ? 0.52 : tier === 3 ? 0.6 : 0.68;
        const targetX = centerX + Math.cos(angle) * r;
        const targetY = centerY + Math.sin(angle) * (r * tilt) + Math.sin(this.bobPhase) * 6;
        this.x = lerp(this.x || targetX, targetX, 0.12);
        this.y = lerp(this.y || targetY, targetY, 0.12);
        // 2. Alpha & Scale interpolation
        this.alpha = lerp(this.alpha, this.targetAlpha, 0.1);
        this.scale = lerp(this.scale, this.targetScale, 0.1);
        // 3. Completing Lifecycle
        if (this.state === 'completing') {
            this.completeProgress += dt * 1.8;
            if (this.completeProgress >= 1.0) {
                this.targetAlpha = 0;
                this.targetScale = 0;
                if (this.alpha < 0.05) {
                    this.state = 'dead';
                }
            }
        }
        // 4. Failing Lifecycle
        if (this.state === 'failing') {
            this.failProgress += dt * 2.2;
            this.jitterX = (Math.random() - 0.5) * 6 * (1 - this.failProgress);
            this.jitterY = (Math.random() - 0.5) * 6 * (1 - this.failProgress);
            if (this.failProgress >= 1.0) {
                this.targetAlpha = 0;
                this.targetScale = 0;
                if (this.alpha < 0.05) {
                    this.state = 'dead';
                }
            }
        }
        // 5. Update Sparkles
        for (let i = this.sparkles.length - 1; i >= 0; i--) {
            const p = this.sparkles[i];
            p.life++;
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.04; // Gentle gravity
            if (p.life >= p.maxLife) {
                this.sparkles.splice(i, 1);
            }
        }
    }
    draw(ctx) {
        if (this.alpha < 0.01)
            return;
        ctx.save();
        ctx.translate(this.x + this.jitterX, this.y + this.jitterY);
        ctx.scale(this.scale, this.scale);
        ctx.globalAlpha = clamp(this.alpha, 0, 1);
        const radius = this.baseSize / 2;
        // Base Capsule / Sphere
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        if (this.state === 'completing') {
            // High-end bottom-to-top glowing emerald energy sweep
            const grad = ctx.createLinearGradient(0, radius, 0, -radius);
            const sweep = clamp(this.completeProgress, 0, 1);
            grad.addColorStop(0, '#10B981');
            grad.addColorStop(sweep, '#34D399');
            grad.addColorStop(Math.min(sweep + 0.1, 1), '#064E3B');
            grad.addColorStop(1, '#064E3B');
            ctx.fillStyle = grad;
            ctx.shadowColor = '#34D399';
            ctx.shadowBlur = 16 * sweep;
        }
        else if (this.state === 'failing') {
            // Ruby red warning gradient
            const grad = ctx.createRadialGradient(0, 0, radius * 0.2, 0, 0, radius);
            grad.addColorStop(0, '#F43F5E');
            grad.addColorStop(1, '#881337');
            ctx.fillStyle = grad;
            ctx.shadowColor = '#F43F5E';
            ctx.shadowBlur = 14;
        }
        else {
            // Normal active high-tech dark obsidian satellite
            const grad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.3, 2, 0, 0, radius);
            grad.addColorStop(0, '#38BDF8');
            grad.addColorStop(0.35, '#0284C7');
            grad.addColorStop(1, '#082F49');
            ctx.fillStyle = grad;
            ctx.shadowColor = '#38BDF8';
            ctx.shadowBlur = 8;
        }
        ctx.fill();
        // Emissive Core Eye/Sensor
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.32, 0, Math.PI * 2);
        ctx.fillStyle =
            this.state === 'completing'
                ? '#ECFDF5'
                : this.state === 'failing'
                    ? '#FFE4E6'
                    : '#E0F2FE';
        ctx.shadowBlur = 6;
        ctx.fill();
        // Render Sparkles
        for (const p of this.sparkles) {
            const k = 1 - p.life / p.maxLife;
            ctx.save();
            ctx.globalAlpha = clamp(k * this.alpha, 0, 1);
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * k, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();
    }
}
export class AegisSwarmManager {
    subagents = [];
    assimilationGlow = 0;
    setSubagentCount(count) {
        const clamped = clamp(Math.round(count), 0, 32);
        const currentActive = this.subagents.filter((s) => s.state === 'active');
        if (clamped > currentActive.length) {
            const needed = clamped - currentActive.length;
            for (let i = 0; i < needed; i++) {
                const id = 'sub-' + Math.random().toString(36).substring(2, 7);
                const drone = new SubagentDrone(id, currentActive.length + i, clamped);
                drone.targetAlpha = 1;
                drone.targetScale = 1;
                this.subagents.push(drone);
            }
        }
        else if (clamped < currentActive.length) {
            const excess = currentActive.length - clamped;
            for (let i = 0; i < excess; i++) {
                currentActive[currentActive.length - 1 - i].complete(true);
            }
        }
        this.rebalanceOrbits();
    }
    completeOne(id) {
        let target = id ? this.subagents.find((s) => s.id === id && s.state === 'active') : null;
        if (!target) {
            const active = this.subagents.filter((s) => s.state === 'active');
            if (active.length === 0)
                return null;
            target = active[0];
        }
        target.complete(false);
        this.assimilationGlow = 1.0;
        this.rebalanceOrbits();
        return target;
    }
    failOne(id) {
        let target = id ? this.subagents.find((s) => s.id === id && s.state === 'active') : null;
        if (!target) {
            const active = this.subagents.filter((s) => s.state === 'active');
            if (active.length === 0)
                return null;
            target = active[active.length - 1];
        }
        target.fail();
        this.rebalanceOrbits();
        return target;
    }
    completeAll() {
        const active = this.subagents.filter((s) => s.state === 'active');
        active.forEach((d) => d.complete(true));
        this.assimilationGlow = 1.0;
    }
    rebalanceOrbits() {
        const active = this.subagents.filter((s) => s.state === 'active');
        const total = active.length;
        const tier = total <= 2 ? 1 : total <= 6 ? 2 : total <= 16 ? 3 : 4;
        active.forEach((sub, i) => {
            sub.index = i;
            sub.total = total;
            sub.targetRadius = tier === 1 ? 160 : tier === 2 ? 175 : tier === 3 ? 195 : 215;
            sub.speed = tier === 1 ? 1.0 : tier === 2 ? 0.8 : tier === 3 ? 0.65 : 0.5;
            sub.baseSize = tier === 1 ? 32 : tier === 2 ? 26 : tier === 3 ? 20 : 16;
        });
    }
    update(dt, centerX, centerY, baseOrbitRadius) {
        const active = this.subagents.filter((s) => s.state === 'active');
        const tier = active.length <= 2 ? 1 : active.length <= 6 ? 2 : active.length <= 16 ? 3 : 4;
        // Filter out completely dead drones
        this.subagents = this.subagents.filter((s) => s.state !== 'dead');
        this.subagents.forEach((s) => s.update(dt, centerX, centerY, baseOrbitRadius, tier));
        if (this.assimilationGlow > 0) {
            this.assimilationGlow = Math.max(0, this.assimilationGlow - dt * 2.5);
        }
    }
    /**
     * Renders background drones (orbiting behind the mascot body).
     */
    drawBackground(ctx, centerY) {
        this.subagents
            .filter((s) => s.y < centerY)
            .forEach((s) => s.draw(ctx));
    }
    /**
     * Renders foreground drones (orbiting in front / around the sides).
     */
    drawForeground(ctx, centerY) {
        this.subagents
            .filter((s) => s.y >= centerY)
            .forEach((s) => s.draw(ctx));
    }
}
