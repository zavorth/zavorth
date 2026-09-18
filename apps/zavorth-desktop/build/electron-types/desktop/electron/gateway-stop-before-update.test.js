import assert from 'node:assert/strict';
import { test } from 'vitest';
import { GATEWAY_STOP_TIMEOUT_MS, startGatewaysAfterUpdateAbort, stopGatewayBeforeUpdate } from './gateway-stop-before-update';
const CLI = 'C:\\Users\\x\\hermes\\hermes-agent\\venv\\Scripts\\hermes.exe';
const HOME = 'C:\\Users\\x\\hermes';
function fakeExec(ok) {
    return (_command, _args, _options) => {
        if (!ok) {
            throw new Error('spawn ENOENT');
        }
        return Buffer.from('');
    };
}
test('non-Windows is a no-op and never invokes the CLI', () => {
    const calls = [];
    const ran = stopGatewayBeforeUpdate(CLI, HOME, {
        isWindows: false,
        existsSync: () => true,
        execFileSync: fakeExec(true),
        spy: (c, a) => calls.push([c, a])
    });
    assert.equal(ran, false);
    assert.deepEqual(calls, []);
});
test('Windows with missing CLI shim returns false and does not exec', () => {
    const calls = [];
    const ran = stopGatewayBeforeUpdate(CLI, HOME, {
        isWindows: true,
        existsSync: () => false,
        execFileSync: fakeExec(true),
        spy: (c, a) => calls.push([c, a])
    });
    assert.equal(ran, false);
    assert.deepEqual(calls, [[CLI, ['gateway', 'stop', '--all']]]);
});
test('Windows with live CLI invokes "gateway stop --all" and returns true', () => {
    let seenCommand = '';
    let seenArgs = [];
    const ran = stopGatewayBeforeUpdate(CLI, HOME, {
        isWindows: true,
        existsSync: () => true,
        execFileSync: ((command, args) => {
            seenCommand = command;
            seenArgs = args;
            return Buffer.from('');
        })
    });
    assert.equal(ran, true);
    assert.equal(seenCommand, CLI);
    assert.deepEqual(seenArgs, ['gateway', 'stop', '--all']);
});
test('Windows with failing CLI returns false (best-effort, never throws)', () => {
    const ran = stopGatewayBeforeUpdate(CLI, HOME, {
        isWindows: true,
        existsSync: () => true,
        execFileSync: fakeExec(false)
    });
    assert.equal(ran, false);
});
test('passes a generous timeout with hidden console (taskkill window suppression)', () => {
    let seenOptions;
    stopGatewayBeforeUpdate(CLI, HOME, {
        isWindows: true,
        existsSync: () => true,
        execFileSync: ((_c, _a, options) => {
            seenOptions = options;
            return Buffer.from('');
        })
    });
    assert.deepEqual(seenOptions, {
        timeout: GATEWAY_STOP_TIMEOUT_MS,
        windowsHide: true,
        stdio: 'ignore',
        encoding: 'utf8'
    });
});
test('abort-path counterpart invokes "gateway start --all" (drain-semantics restore)', () => {
    let seenArgs = [];
    const ran = startGatewaysAfterUpdateAbort(CLI, {
        isWindows: true,
        existsSync: () => true,
        execFileSync: ((_c, args) => {
            seenArgs = args;
            return Buffer.from('');
        })
    });
    assert.equal(ran, true);
    assert.deepEqual(seenArgs, ['gateway', 'start', '--all']);
});
test('abort-path counterpart is a no-op off Windows', () => {
    const calls = [];
    const ran = startGatewaysAfterUpdateAbort(CLI, {
        isWindows: false,
        existsSync: () => true,
        execFileSync: fakeExec(true),
        spy: (c, a) => calls.push([c, a])
    });
    assert.equal(ran, false);
    assert.deepEqual(calls, []);
});
