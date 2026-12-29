/*!
 * Haus Marks app SDK v1 — https://github.com/amarks07/HomeAssistantApp/blob/main/docs/EXTERNAL_APPS.md
 * Drop this file next to your app's index.html and load it with <script src="glasshouse-sdk.js"></script>.
 * No dependencies. Works inside the Android app (WebView) and the web version (iframe).
 */
(function () {
  'use strict';
  var pending = {};
  var stateListeners = [];
  var themeListeners = [];
  var todoListeners = [];
  var seq = 0;
  var context = null;

  function send(msg) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    else if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
    else throw new Error('Not running inside Haus Marks');
  }

  function receive(msg) {
    if (!msg || msg.gh !== 1) return;
    if (msg.event === 'state') return stateListeners.forEach(function (l) { l(msg.payload); });
    if (msg.event === 'todo') return todoListeners.forEach(function (l) { l(msg.payload); });
    if (msg.event === 'theme') {
      if (context) context.theme = msg.payload;
      applyTheme(msg.payload);
      return themeListeners.forEach(function (l) { l(msg.payload); });
    }
    var p = pending[msg.id];
    if (!p) return;
    delete pending[msg.id];
    clearTimeout(p.timer);
    msg.ok ? p.resolve(msg.result) : p.reject(new Error(msg.error || 'Request failed'));
  }

  // Android WebView: the host calls this directly. Web: postMessage from the parent frame.
  window.__glassHouseReceive = receive;
  window.addEventListener('message', function (e) {
    if (e.source === window.parent) receive(e.data);
  });

  function request(type, payload) {
    return new Promise(function (resolve, reject) {
      var id = 'r' + ++seq;
      pending[id] = {
        resolve: resolve,
        reject: reject,
        timer: setTimeout(function () {
          delete pending[id];
          reject(new Error('Haus Marks did not answer "' + type + '"'));
        }, 10000),
      };
      try { send({ gh: 1, id: id, type: type, payload: payload || {} }); } catch (err) { delete pending[id]; reject(err); }
    });
  }

  /** Exposes theme colors as CSS variables: --gh-text, --gh-text-dim, --gh-surface, --gh-accent, … */
  function applyTheme(t) {
    if (!t || !document.documentElement) return;
    var s = document.documentElement.style;
    s.colorScheme = t.scheme;
    document.documentElement.dataset.ghScheme = t.scheme;
    Object.keys(t.colors || {}).forEach(function (k) {
      s.setProperty('--gh-' + k.replace(/[A-Z]/g, function (c) { return '-' + c.toLowerCase(); }), t.colors[k]);
    });
    s.setProperty('--gh-radius', (t.radius || 22) + 'px');
    s.setProperty('--gh-font', t.fontFamily || 'system-ui, sans-serif');
  }

  window.GlassHouse = {
    /** Wait for Haus Marks. Resolves with { appId, mode: 'tab'|'popup'|'widget', size, theme, demo, locale }. */
    ready: function () {
      return request('ready').then(function (ctx) {
        context = ctx;
        applyTheme(ctx.theme);
        return ctx;
      });
    },
    /** States of entities this app may see (all of them if ids is omitted). */
    getStates: function (entityIds) { return request('getStates', entityIds ? { entityIds: entityIds } : {}); },
    /** Live updates. Calls onState({ entity_id, state, attributes }) for each change. Returns an unsubscribe function. */
    subscribe: function (entityIds, onState) {
      var listener = function (s) { if (entityIds.indexOf(s.entity_id) !== -1) onState(s); };
      stateListeners.push(listener);
      var ready = request('subscribe', { entityIds: entityIds }).then(function (initial) {
        Object.keys(initial).forEach(function (k) { onState(initial[k]); });
      });
      var off = function () {
        stateListeners = stateListeners.filter(function (l) { return l !== listener; });
        return request('unsubscribe', { entityIds: entityIds });
      };
      off.ready = ready;
      return off;
    },
    /** Items of a to-do list, live. Calls onItems([{ uid, summary, status: 'needs_action'|'completed', due, description }]) now and after each change. Returns an unsubscribe function. */
    subscribeTodo: function (entityId, onItems) {
      var listener = function (p) { if (p.entity_id === entityId) onItems(p.items); };
      todoListeners.push(listener);
      var ready = request('subscribeTodo', { entityId: entityId });
      var off = function () {
        todoListeners = todoListeners.filter(function (l) { return l !== listener; });
        return request('unsubscribeTodo', { entityId: entityId });
      };
      off.ready = ready;
      return off;
    },
    /** Call a Home Assistant service. data.entity_id is required and must be an entity this app may use. */
    callService: function (domain, service, data) { return request('callService', { domain: domain, service: service, data: data || {} }); },
    /** Open a camera full screen (needs "cameras": true). */
    openCamera: function (entityId) { return request('openCamera', { entityId: entityId }); },
    /** Show a short Haus Marks message. */
    notify: function (title, message) { return request('notify', { title: title, message: message }); },
    /** Close the app when it's open as a popup. */
    close: function () { return request('close'); },
    /** Called when the user switches light/dark mode. */
    onTheme: function (cb) { themeListeners.push(cb); },
    get context() { return context; },
  };
})();
