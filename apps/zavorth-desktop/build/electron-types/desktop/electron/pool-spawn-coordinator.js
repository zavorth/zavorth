const SLOT_WAIT_TIMEOUT_MESSAGE = (key) => `Local backend start for "${key}" timed out while waiting for a free slot.`;
/**
 * Slot-wait timeout. Background hydrations set `silent` so call sites can fail
 * quiet instead of toasting a user-visible backend-start failure.
 */
export class LocalBackendSlotWaitTimeoutError extends Error {
    priority;
    silent;
    constructor(key, priority) {
        const suffix = priority === 'background' ? ' (background)' : '';
        super(`${SLOT_WAIT_TIMEOUT_MESSAGE(key)}${suffix}`);
        this.name = 'LocalBackendSlotWaitTimeoutError';
        this.priority = priority;
        this.silent = priority === 'background';
    }
}
export function isBackgroundSlotWaitTimeout(error) {
    return error instanceof LocalBackendSlotWaitTimeoutError && error.silent;
}
export async function releaseLocalBackendSlotAfterExit(release, waitForExit) {
    await waitForExit();
    release();
}
/**
 * Bounds the number of local profile backends that are starting or running.
 *
 * A lease is acquired immediately before local start work and is held until
 * the child exits or the start fails. Remote descriptors never call request().
 *
 * When the cap is at least 2, one slot is reserved for foreground (user-open)
 * requests so background roster hydration cannot occupy the whole pool.
 * Untagged acquire() is foreground, so existing cap tests still fill `limit`.
 */
export class LocalBackendSpawnCoordinator {
    #limit;
    #activeForeground = 0;
    #activeBackground = 0;
    #queue = [];
    constructor(limit) {
        if (!Number.isInteger(limit) || limit < 1) {
            throw new RangeError('Local backend spawn limit must be a positive integer.');
        }
        this.#limit = limit;
    }
    get activeCount() {
        return this.#activeForeground + this.#activeBackground;
    }
    get limit() {
        return this.#limit;
    }
    /**
     * Adopt a new cap at runtime (the pool size is a live device preference).
     * Raising it drains waiters into the newly freed slots immediately; lowering
     * it never revokes a granted slot — the running backends simply stay over
     * the cap until they exit, and LRU eviction (main.ts) converges the pool.
     */
    setLimit(limit) {
        if (!Number.isInteger(limit) || limit < 1) {
            throw new RangeError('Local backend spawn limit must be a positive integer.');
        }
        this.#limit = limit;
        this.#drain();
    }
    get queuedCount() {
        return this.#queue.length;
    }
    request(key, options = {}) {
        if (options.timeoutMs !== undefined && (!Number.isFinite(options.timeoutMs) || options.timeoutMs < 1)) {
            throw new RangeError('Local backend spawn timeout must be a positive number.');
        }
        const priority = options.priority === 'background' ? 'background' : 'foreground';
        if (this.#queue.length === 0 && this.#canGrant(priority)) {
            return {
                acquired: Promise.resolve(this.#grant(priority)),
                cancel: () => false,
                promote: () => false,
                queued: false
            };
        }
        let waiter;
        const acquired = new Promise((resolve, reject) => {
            waiter = { key, priority, resolve, reject, timer: null };
            this.#queue.push(waiter);
            if (options.timeoutMs !== undefined) {
                waiter.timer = setTimeout(() => {
                    this.#rejectWaiter(waiter, this.#timeoutError(waiter));
                }, options.timeoutMs);
                waiter.timer.unref?.();
            }
        });
        this.#drain();
        return {
            acquired,
            cancel: () => this.#rejectWaiter(waiter, new Error(`Local backend start for "${key}" was cancelled while queued.`)),
            promote: (nextPriority) => this.#promoteWaiter(waiter, nextPriority),
            queued: this.#queue.includes(waiter)
        };
    }
    acquire(key) {
        return this.request(key).acquired;
    }
    #timeoutError(waiter) {
        if (waiter.priority === 'background') {
            return new LocalBackendSlotWaitTimeoutError(waiter.key, 'background');
        }
        return new Error(SLOT_WAIT_TIMEOUT_MESSAGE(waiter.key));
    }
    #backgroundLimit() {
        return this.#limit >= 2 ? this.#limit - 1 : this.#limit;
    }
    #canGrant(priority) {
        if (this.activeCount >= this.#limit) {
            return false;
        }
        if (priority === 'background' && this.#activeBackground >= this.#backgroundLimit()) {
            return false;
        }
        return true;
    }
    #promoteWaiter(waiter, priority) {
        if (!this.#queue.includes(waiter)) {
            return false;
        }
        if (waiter.priority === priority) {
            return false;
        }
        waiter.priority = priority;
        this.#drain();
        return true;
    }
    #rejectWaiter(waiter, error) {
        const index = this.#queue.indexOf(waiter);
        if (index === -1) {
            return false;
        }
        this.#queue.splice(index, 1);
        this.#clearTimer(waiter);
        waiter.reject(error);
        return true;
    }
    #clearTimer(waiter) {
        if (waiter.timer) {
            clearTimeout(waiter.timer);
            waiter.timer = null;
        }
    }
    #grant(priority) {
        if (priority === 'background') {
            this.#activeBackground += 1;
        }
        else {
            this.#activeForeground += 1;
        }
        let released = false;
        return () => {
            if (released) {
                return;
            }
            released = true;
            if (priority === 'background') {
                this.#activeBackground -= 1;
            }
            else {
                this.#activeForeground -= 1;
            }
            this.#drain();
        };
    }
    #takeWaiter(priority) {
        const index = this.#queue.findIndex(waiter => waiter.priority === priority);
        if (index === -1) {
            return undefined;
        }
        return this.#queue.splice(index, 1)[0];
    }
    /** Hand free slots to queued waiters. Foreground waiters always go first. */
    #drain() {
        while (this.#canGrant('foreground')) {
            const next = this.#takeWaiter('foreground');
            if (!next) {
                break;
            }
            this.#clearTimer(next);
            next.resolve(this.#grant('foreground'));
        }
        while (this.#canGrant('background')) {
            const next = this.#takeWaiter('background');
            if (!next) {
                break;
            }
            this.#clearTimer(next);
            next.resolve(this.#grant('background'));
        }
    }
}
