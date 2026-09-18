const MAX_PENDING_OUTPUT = 1024 * 1024;
export function createTerminalOutputGate({ onExitFlushed, sendData, sendExit }) {
    let attached = false;
    let pendingData = '';
    let pendingExit = null;
    const flushExit = (payload) => {
        sendExit(payload);
        onExitFlushed();
    };
    return {
        attach() {
            if (attached) {
                return;
            }
            attached = true;
            if (pendingData) {
                sendData(pendingData);
                pendingData = '';
            }
            if (pendingExit) {
                const payload = pendingExit;
                pendingExit = null;
                flushExit(payload);
            }
        },
        data(chunk) {
            if (attached) {
                sendData(chunk);
                return;
            }
            pendingData = `${pendingData}${chunk}`.slice(-MAX_PENDING_OUTPUT);
        },
        exit(payload) {
            if (attached) {
                flushExit(payload);
                return;
            }
            pendingExit = payload;
        }
    };
}
