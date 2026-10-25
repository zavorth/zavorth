/**
 * High-performance 240Hz semi-implicit Euler spring simulation.
 * Self-contained, zero-dependency, deterministic kinematic solver.
 */
export const SPRING_PRESETS = {
    snappy: { stiffness: 280, damping: 24, mass: 1 },
    gentle: { stiffness: 120, damping: 14, mass: 1 },
    bouncy: { stiffness: 180, damping: 12, mass: 1 },
    wobbly: { stiffness: 220, damping: 9, mass: 1 },
    instant: { stiffness: 500, damping: 40, mass: 1 },
};
export class Spring {
    value;
    target;
    velocity = 0;
    stiffness;
    damping;
    mass;
    precision;
    constructor(initial, config = SPRING_PRESETS.snappy) {
        this.value = initial;
        this.target = initial;
        this.stiffness = config.stiffness;
        this.damping = config.damping;
        this.mass = config.mass ?? 1;
        this.precision = config.precision ?? 0.005;
    }
    setTarget(target) {
        this.target = target;
    }
    snapTo(value) {
        this.value = value;
        this.target = value;
        this.velocity = 0;
    }
    isSettled() {
        return (Math.abs(this.velocity) < this.precision * 2 &&
            Math.abs(this.value - this.target) < this.precision);
    }
    /**
     * Advances the spring simulation using sub-stepping to guarantee stability at any frame rate.
     * @param dt Delta time in seconds
     */
    update(dt) {
        if (this.isSettled()) {
            this.value = this.target;
            this.velocity = 0;
            return;
        }
        // Cap delta time to prevent explosion on background tab throttling
        const clampedDt = Math.min(dt, 0.064);
        const subStep = 1 / 240;
        let accumulated = clampedDt;
        while (accumulated > 0) {
            const step = Math.min(accumulated, subStep);
            const force = -this.stiffness * (this.value - this.target);
            const dampingForce = -this.damping * this.velocity;
            const acceleration = (force + dampingForce) / this.mass;
            this.velocity += acceleration * step;
            this.value += this.velocity * step;
            accumulated -= step;
        }
        if (this.isSettled()) {
            this.value = this.target;
            this.velocity = 0;
        }
    }
}
