/* www/usage.js – anonym brugsstatistik for Salgsrobot. Ingen afhængigheder, ingen log. */
(function (root) {
  'use strict';

  var DEFAULT_ENDPOINT = 'https://lense.dk/AAS/api/collect.php';
  var K_INSTALL = 'sr.usage.install';
  var K_QUEUE = 'sr.usage.queue';
  var K_OPTOUT = 'sr.usage.optout';

  var MAX_QUEUE = 500;
  var MAX_BATCH = 100;
  var FLUSH_AT = 40;
  var FLUSH_EVERY = 30000;
  var RESUME_MS = 30 * 60 * 1000;
  var MAX_DUR = 86400000;
  var BACKOFF_MIN = 30000;
  var BACKOFF_MAX = 600000;

  var cfg = { enabled: false, app: '', variant: '', endpoint: DEFAULT_ENDPOINT };
  var installId = '';
  var queue = [];
  var timer = null;
  var inFlight = false;
  var nextTry = 0;
  var backoff = BACKOFF_MIN;
  var sid = '';
  var segStart = 0;
  var segMs = 0;
  var hiddenAt = 0;
  var lastScreen = '';
  var bound = false;

  /* ---------- storage (alt fejler lydløst, fx privat tilstand) ---------- */

  function read(key) {
    try { return root.localStorage ? root.localStorage.getItem(key) : null; } catch (e) { return null; }
  }

  function write(key, value) {
    try { if (root.localStorage) root.localStorage.setItem(key, value); } catch (e) {}
  }

  function remove(key) {
    try { if (root.localStorage) root.localStorage.removeItem(key); } catch (e) {}
  }

  /* ---------- id og tekstvask ---------- */

  function uuid() {
    var c = root.crypto;
    try {
      if (c && typeof c.randomUUID === 'function') return c.randomUUID();
      if (c && typeof c.getRandomValues === 'function') {
        var b = new Uint8Array(16);
        c.getRandomValues(b);
        b[6] = (b[6] & 15) | 64;
        b[8] = (b[8] & 63) | 128;
        var h = '';
        for (var i = 0; i < 16; i++) h += (b[i] + 256).toString(16).slice(1);
        return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' +
               h.slice(16, 20) + '-' + h.slice(20);
      }
    } catch (e) {}
    var s = '';
    for (var j = 0; j < 32; j++) s += Math.floor(Math.random() * 16).toString(16);
    return s.slice(0, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12, 16) + '-' +
           s.slice(16, 20) + '-' + s.slice(20);
  }

  function ensureInstallId() {
    var v = read(K_INSTALL);
    if (v && /^[0-9a-fA-F-]{36}$/.test(v)) { installId = v; return; }
    installId = uuid();
    write(K_INSTALL, installId);
  }

  function clean(value, max) {
    if (typeof value !== 'string') return '';
    var s = value.replace(/\s+/g, ' ').trim().slice(0, max);
    return s.replace(/[^A-Za-z0-9_ .:\/\u00e6\u00f8\u00e5\u00c6\u00d8\u00c5-]/g, '_');
  }

  /* ---------- kø ---------- */

  function saveQueue() {
    try { write(K_QUEUE, JSON.stringify(queue)); } catch (e) {}
  }

  function loadQueue() {
    if (queue.length) return;
    try {
      var raw = read(K_QUEUE);
      var arr = raw ? JSON.parse(raw) : null;
      if (arr && arr.length) queue = arr.slice(-MAX_QUEUE);
    } catch (e) { queue = []; }
  }

  function push(event) {
    if (!cfg.enabled || !event) return;
    queue.push(event);
    if (queue.length > MAX_QUEUE) queue = queue.slice(queue.length - MAX_QUEUE);
    saveQueue();
    if (queue.length >= FLUSH_AT) flush();
  }

  /* ---------- session ---------- */

  function startSession() {
    sid = uuid();
    segMs = 0;
    segStart = Date.now();
    push({ t: 'session_start', ts: segStart, sid: sid });
  }

  function endSession() {
    if (!sid) return;
    var now = Date.now();
    if (segStart) segMs += Math.max(0, now - segStart);
    segStart = 0;
    var dur = Math.round(Math.min(Math.max(segMs, 0), MAX_DUR));
    segMs = 0;
    push({ t: 'session_end', ts: now, sid: sid, dur: dur });
  }

  function onVisibility() {
    if (!cfg.enabled) return;
    var hidden = false;
    try { hidden = root.document ? root.document.hidden === true : false; } catch (e) {}
    var now = Date.now();
    if (hidden) {
      hiddenAt = now;
      endSession();
      flush();
      return;
    }
    if (!hiddenAt) return;
    if (sid && now - hiddenAt < RESUME_MS) {
      if (!segStart) segStart = now;
    } else {
      startSession();
    }
    hiddenAt = 0;
  }

  /* ---------- klik ---------- */

  function attrOf(el, name) {
    try { var v = el.getAttribute(name); return typeof v === 'string' ? v : ''; } catch (e) { return ''; }
  }

  function findTarget(node) {
    var el = node;
    var guard = 0;
    while (el && el.nodeType === 1 && guard++ < 8) {
      var tag = String(el.tagName || '').toLowerCase();
      if (tag === 'button' || tag === 'a') return el;
      if (attrOf(el, 'data-track')) return el;
      el = el.parentNode;
    }
    return null;
  }

  function clickName(el) {
    var n = clean(attrOf(el, 'data-track'), 40);
    if (!n) n = clean(el.id, 40);
    if (!n) n = clean(attrOf(el, 'aria-label'), 40);
    if (!n) n = clean(el.textContent, 40);
    return n || 'ukendt';
  }

  function onClick(ev) {
    if (!cfg.enabled) return;
    try {
      var el = findTarget(ev && ev.target);
      if (!el) return;
      var event = { t: 'click', ts: Date.now(), sid: sid, name: clickName(el) };
      if (lastScreen) event.screen = lastScreen;
      push(event);
    } catch (e) {}
  }

  /* ---------- afsendelse ---------- */

  function backoffWait() {
    nextTry = Date.now() + backoff;
    backoff = Math.min(backoff * 2, BACKOFF_MAX);
  }

  function flush() {
    if (!cfg.enabled || inFlight || !queue.length) return;
    if (Date.now() < nextTry) return;
    var batch = queue.slice(0, MAX_BATCH);
    var body = JSON.stringify({
      v: 1, install: installId, app: cfg.app, variant: cfg.variant, events: batch
    });
    inFlight = true;
    var request;
    try {
      request = root.fetch(cfg.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: body,
        keepalive: true
      });
    } catch (e) {
      inFlight = false;
      backoffWait();
      return;
    }
    try {
      request.then(function (res) {
        inFlight = false;
        if (!res || res.status < 200 || res.status >= 300) { backoffWait(); return; }
        if (cfg.enabled) { queue.splice(0, batch.length); saveQueue(); }
        backoff = BACKOFF_MIN;
        nextTry = 0;
        if (queue.length >= MAX_BATCH) flush();
      }, function () {
        inFlight = false;
        backoffWait();
      });
    } catch (e) {
      inFlight = false;
      backoffWait();
    }
  }

  function tick() {
    try { flush(); } catch (e) {}
  }

  /* ---------- til/fra ---------- */

  function enable() {
    if (cfg.enabled) return;
    cfg.enabled = true;
    ensureInstallId();
    loadQueue();
    backoff = BACKOFF_MIN;
    nextTry = 0;
    startSession();
    if (timer === null) timer = setInterval(tick, FLUSH_EVERY);
    flush();
  }

  function disable(writeOptout) {
    cfg.enabled = false;
    if (writeOptout) write(K_OPTOUT, '1');
    queue = [];
    remove(K_QUEUE);
    sid = '';
    segStart = 0;
    segMs = 0;
    hiddenAt = 0;
    backoff = BACKOFF_MIN;
    nextTry = 0;
    if (timer !== null) { clearInterval(timer); timer = null; }
  }

  function bind() {
    if (bound) return;
    bound = true;
    try {
      var doc = root.document;
      if (!doc) return;
      doc.addEventListener('click', onClick, true);
      doc.addEventListener('visibilitychange', onVisibility, false);
    } catch (e) {}
  }

  /* ---------- offentligt API ---------- */

  root.Usage = {
    init: function (options) {
      try {
        var o = options || {};
        cfg.app = clean(o.app, 32) || cfg.app || 'ukendt';
        cfg.variant = clean(o.variant, 16) || cfg.variant || 'ukendt';
        if (typeof o.endpoint === 'string' && o.endpoint) cfg.endpoint = o.endpoint;
        bind();
        if (o.enabled === true) {
          if (read(K_OPTOUT) !== '1') enable();
        } else {
          disable(false);
        }
      } catch (e) {}
    },

    screen: function (name) {
      try {
        var n = clean(name, 64);
        if (!n) return;
        lastScreen = n;
        if (!cfg.enabled) return;
        push({ t: 'screen', ts: Date.now(), sid: sid, name: n });
      } catch (e) {}
    },

    action: function (name, detail) {
      try {
        if (!cfg.enabled) return;
        var n = clean(name, 64);
        if (!n) return;
        var event = { t: 'action', ts: Date.now(), sid: sid, name: n };
        var d = clean(detail, 64);
        if (d) event.detail = d;
        push(event);
      } catch (e) {}
    },

    setEnabled: function (on) {
      try {
        if (on) {
          remove(K_OPTOUT);
          enable();
        } else {
          disable(true);
        }
      } catch (e) {}
    },

    isEnabled: function () {
      return cfg.enabled === true;
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
