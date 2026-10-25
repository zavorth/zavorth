/**
 * BusyGate monitors springs and active state elements.
 * When all springs and transient elements are quiet, it signals the animation loop to sleep.
 */
export class BusyGate {
    items = [];
    activeOverrides = 0;
    register(item) {
        this.items.push(item);
    }
    registerSprings(springs) {
        for (const key of Object.keys(springs)) {
            this.items.push(springs[key]);
        }
    }
    setTransientBusy(isBusy) {
        if (isBusy) {
            this.activeOverrides++;
        }
        else {
            this.activeOverrides = Math.max(0, this.activeOverrides - 1);
        }
    }
    isBusy() {
        if (this.activeOverrides > 0)
            return true;
        for (let i = 0; i < this.items.length; i++) {
            if (!this.items[i].isSettled()) {
                return true;
            }
        }
        return false;
    }
}
