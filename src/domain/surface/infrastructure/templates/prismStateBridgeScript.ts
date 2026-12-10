import { PRISM_STATE_CHANNEL } from '../../application/contracts/IPrismStateBridge.js';
import { safeJsonScript } from './templateUtils.js';
import { logger } from '../../../../logger.js';

export interface PrismStateBridgeScriptOptions {
  readonly widgetId?: string;
  readonly sessionId?: string;
  readonly tenantId?: string;
  readonly initialState?: Record<string, unknown>;
}

/**
 * Creates the client-side JavaScript bridge code that runs inside
 * the sandboxed iframe and establishes window.PrismState.
 */
export function createPrismStateBridgeScript(options: PrismStateBridgeScriptOptions = {}): string {
  const initialJson = safeJsonScript(options.initialState ?? {});
  const widgetIdLiteral = JSON.stringify(options.widgetId ?? 'widget-current');
  const sessionIdLiteral = JSON.stringify(options.sessionId ?? 'session-current');
  const tenantIdLiteral = JSON.stringify(options.tenantId ?? 'default');
  const channelLiteral = JSON.stringify(PRISM_STATE_CHANNEL);

  return `
(function() {
  if (window.PrismState) return;

  var CHANNEL = ${channelLiteral};
  var WIDGET_ID = ${widgetIdLiteral};
  var SESSION_ID = ${sessionIdLiteral};
  var TENANT_ID = ${tenantIdLiteral};

  var _state = ${initialJson} || {};
  var _version = 1;
  var _listeners = [];
  var _pendingRequests = {};
  var _reqCounter = 0;

  function notifyListeners(newState) {
    for (var i = 0; i < _listeners.length; i++) {
      try {
        _listeners[i](newState);
      } catch (e) {
        logger.warn('[PrismState] Error in listener:', e);
      }
    }
  }

  function hasUserActivation() {
    if (typeof navigator !== 'undefined' && navigator.userActivation) {
      return Boolean(navigator.userActivation.isActive);
    }
    return true; // Fallback for headless / test environments
  }

  window.addEventListener('message', function(ev) {
    if (!ev.data || typeof ev.data !== 'object') return;
    var data = ev.data;
    if (data.channel !== CHANNEL) return;

    if (data.type === 'state_update') {
      _state = data.state || {};
      _version = data.version || (_version + 1);
      notifyListeners(_state);

      // Resolve any pending requests waiting for state update
      var keys = Object.keys(_pendingRequests);
      for (var k = 0; k < keys.length; k++) {
        var id = keys[k];
        if (_pendingRequests[id] && _pendingRequests[id].kind === 'state') {
          _pendingRequests[id].resolve(_state);
          delete _pendingRequests[id];
        }
      }
    } else if (data.type === 'state_error') {
      var err = new Error(data.error || 'State operation failed');
      err.code = data.code;
      var keys = Object.keys(_pendingRequests);
      for (var k = 0; k < keys.length; k++) {
        var id = keys[k];
        if (_pendingRequests[id] && _pendingRequests[id].kind === 'state') {
          _pendingRequests[id].reject(err);
          delete _pendingRequests[id];
        }
      }
    } else if (data.type === 'prompt_ack') {
      var req = _pendingRequests[data.promptId];
      if (req) {
        if (data.status === 'accepted') {
          req.resolve();
        } else {
          req.reject(new Error(data.error || 'Prompt was rejected'));
        }
        delete _pendingRequests[data.promptId];
      }
    } else if (data.type === 'action_ack') {
      var req = _pendingRequests[data.actionId];
      if (req) {
        if (data.status === 'accepted') {
          req.resolve();
        } else {
          req.reject(new Error(data.error || 'Action was rejected'));
        }
        delete _pendingRequests[data.actionId];
      }
    }
  });

  // Automatically subscribe to state updates from host
  try {
    window.parent.postMessage({
      channel: CHANNEL,
      type: 'subscribe',
      widgetId: WIDGET_ID,
      sessionId: SESSION_ID,
      tenantId: TENANT_ID
    }, '*');
  } catch (e) { logger.debug('Window parent postMessage unavailable', e); }

  var PrismState = {
    get: function(key) {
      if (!key) return _state;
      return _state[key];
    },

    set: function(newState, options) {
      return new Promise(function(resolve, reject) {
        var active = hasUserActivation();
        if (!active) {
          return reject(new Error('State mutations require active user activation.'));
        }

        var reqId = 'req_' + (++_reqCounter) + '_' + Date.now();
        _pendingRequests[reqId] = { resolve: resolve, reject: reject, kind: 'state' };

        window.parent.postMessage({
          channel: CHANNEL,
          type: 'set',
          widgetId: WIDGET_ID,
          sessionId: SESSION_ID,
          tenantId: TENANT_ID,
          state: newState || {},
          expectedVersion: options && options.expectedVersion,
          ttlMs: options && options.ttlMs,
          userActivation: active
        }, '*');

        setTimeout(function() {
          if (_pendingRequests[reqId]) {
            _pendingRequests[reqId].reject(new Error('PrismState.set timeout'));
            delete _pendingRequests[reqId];
          }
        }, 5000);
      });
    },

    patch: function(partialState, options) {
      return new Promise(function(resolve, reject) {
        var active = hasUserActivation();
        if (!active) {
          return reject(new Error('State mutations require active user activation.'));
        }

        var reqId = 'req_' + (++_reqCounter) + '_' + Date.now();
        _pendingRequests[reqId] = { resolve: resolve, reject: reject, kind: 'state' };

        window.parent.postMessage({
          channel: CHANNEL,
          type: 'patch',
          widgetId: WIDGET_ID,
          sessionId: SESSION_ID,
          tenantId: TENANT_ID,
          patch: partialState || {},
          expectedVersion: options && options.expectedVersion,
          ttlMs: options && options.ttlMs,
          userActivation: active
        }, '*');

        setTimeout(function() {
          if (_pendingRequests[reqId]) {
            _pendingRequests[reqId].reject(new Error('PrismState.patch timeout'));
            delete _pendingRequests[reqId];
          }
        }, 5000);
      });
    },

    subscribe: function(callback) {
      if (typeof callback !== 'function') return function() {};
      _listeners.push(callback);
      return function() {
        var idx = _listeners.indexOf(callback);
        if (idx !== -1) _listeners.splice(idx, 1);
      };
    },

    sendPrompt: function(text) {
      return new Promise(function(resolve, reject) {
        if (!text || typeof text !== 'string') {
          return reject(new Error('Prompt text is required'));
        }
        var trimmed = text.trim();
        if (trimmed.indexOf('/') === 0) {
          return reject(new Error('Slash commands are forbidden from sandboxed widgets.'));
        }
        var active = hasUserActivation();
        if (!active) {
          return reject(new Error('Interactive prompts require active user activation.'));
        }

        var reqId = 'prompt_' + (++_reqCounter) + '_' + Date.now();
        _pendingRequests[reqId] = { resolve: resolve, reject: reject, kind: 'prompt' };

        window.parent.postMessage({
          channel: CHANNEL,
          type: 'prompt',
          widgetId: WIDGET_ID,
          sessionId: SESSION_ID,
          tenantId: TENANT_ID,
          text: trimmed,
          userActivation: active
        }, '*');

        setTimeout(function() {
          if (_pendingRequests[reqId]) {
            _pendingRequests[reqId].reject(new Error('Prompt dispatch timeout'));
            delete _pendingRequests[reqId];
          }
        }, 8000);
      });
    },

    submitAction: function(action, payload) {
      return new Promise(function(resolve, reject) {
        if (!action || typeof action !== 'string') {
          return reject(new Error('Action name is required'));
        }
        var active = hasUserActivation();
        if (!active) {
          return reject(new Error('Widget actions require active user activation.'));
        }

        var reqId = 'action_' + (++_reqCounter) + '_' + Date.now();
        _pendingRequests[reqId] = { resolve: resolve, reject: reject, kind: 'action' };

        window.parent.postMessage({
          channel: CHANNEL,
          type: 'action',
          widgetId: WIDGET_ID,
          sessionId: SESSION_ID,
          tenantId: TENANT_ID,
          action: action.trim(),
          payload: payload,
          userActivation: active
        }, '*');

        setTimeout(function() {
          if (_pendingRequests[reqId]) {
            _pendingRequests[reqId].reject(new Error('Action dispatch timeout'));
            delete _pendingRequests[reqId];
          }
        }, 8000);
      });
    },

    requestResource: function(resourceType, uri) {
      return new Promise(function(resolve, reject) {
        window.parent.postMessage({
          channel: CHANNEL,
          type: 'resource',
          widgetId: WIDGET_ID,
          sessionId: SESSION_ID,
          tenantId: TENANT_ID,
          resourceType: resourceType,
          uri: uri
        }, '*');
        // Fallback rejecting until resource bridge port active
        setTimeout(function() {
          reject(new Error('Resource request timed out'));
        }, 3000);
      });
    }
  };

  var ZavorthState = {
    get: function(key) {
      if (typeof key === 'string') return _state[key];
      return _state;
    },
    set: function(key, value) {
      if (typeof key === 'string') {
        var patchObj = {};
        patchObj[key] = value;
        return PrismState.patch(patchObj);
      }
      if (typeof key === 'object' && key !== null) {
        return PrismState.set(key);
      }
      return Promise.reject(new Error('Invalid key or state in ZavorthState.set'));
    },
    emitAction: function(actionId, payload) {
      return PrismState.submitAction(actionId, payload);
    }
  };

  window.ZavorthState = ZavorthState;
  window.PrismState = PrismState;
  window.ZavorthBridge = PrismState;
  window.zavorth = {
    state: ZavorthState,
    prompt: {
      send: function(text) {
        return PrismState.sendPrompt(text);
      }
    }
  };
})();
`.trim();
}
