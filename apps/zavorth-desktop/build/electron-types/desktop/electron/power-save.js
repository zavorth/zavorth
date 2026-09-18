/**
 * Keep-awake — hold a single machine-global power-save blocker.
 *
 * `prevent-app-suspension` stops the system from sleeping (long overnight
 * agent runs keep going) while still letting the display dim. The renderer
 * owns the preference (persisted in localStorage) and mirrors it here over
 * IPC; the main process owns the one native blocker, same authority split as
 * translucency/zoom. Electron auto-releases the blocker on quit.
 */
export function createKeepAwake(blocker, type = 'prevent-app-suspension') {
    let id = null;
    const isActive = () => id !== null && blocker.isStarted(id);
    return {
        isActive,
        set(on) {
            if (on && !isActive()) {
                id = blocker.start(type);
            }
            else if (!on && id !== null) {
                if (blocker.isStarted(id)) {
                    blocker.stop(id);
                }
                id = null;
            }
            return isActive();
        }
    };
}
