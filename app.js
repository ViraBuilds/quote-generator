/* ============================================================
   Quote Generator — app.js
   Vanilla JavaScript. No dependencies, no backend, no tracking.
   The quote lives in your browser (localStorage) and in the
   share links you create. Nothing is ever sent anywhere.

   The file ends with two small exports:
   - window.QuoteGenerator  (debug / power-user API in browsers)
   - module.exports         (lets the pure logic run in Node tests)
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- tiny utils ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function uid() {
    return 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function str(v) {
    return v === null || v === undefined ? '' : String(v);
  }

  /* ---------------- numbers ---------------- */

  // Tolerant numeric parser: '' / junk -> 0, never NaN.
  // Understands "1234.50", "1,234.50", "1 234,50", "1,5" (decimal comma)
  // and "12%". Multiple commas are treated as thousands separators.
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v !== 'string') return 0;
    var s = v.replace(/[\s\u00A0\u202F']/g, '');
    if (!s) return 0;
    var hasComma = s.indexOf(',') !== -1;
    var hasDot = s.indexOf('.') !== -1;
    if (hasComma && hasDot) {
      s = s.replace(/,/g, '');
    } else if (hasComma) {
      var parts = s.split(',');
      if (parts.length === 2 && parts[1].length !== 3) {
        s = parts[0] + '.' + parts[1];       // decimal comma: "1,5"
      } else {
        s = parts.join('');                   // thousands: "1,234" / "1,234,567"
      }
    }
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function clamp(n, lo, hi) {
    return Math.min(Math.max(n, lo), hi);
  }

  function trimNum(n) {
    n = num(n);
    if (!isFinite(n)) return '0';
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }

  /* ---------------- currency ---------------- */

  var CURRENCIES = {
    GBP: { symbol: '£',   decimals: 2, name: 'British pound (£)' },
    USD: { symbol: '$',   decimals: 2, name: 'US dollar ($)' },
    EUR: { symbol: '€',   decimals: 2, name: 'Euro (€)' },
    JPY: { symbol: '¥',   decimals: 0, name: 'Japanese yen (¥)' },
    INR: { symbol: '₹',   decimals: 2, name: 'Indian rupee (₹)' },
    AUD: { symbol: 'A$',  decimals: 2, name: 'Australian dollar (A$)' },
    CAD: { symbol: 'C$',  decimals: 2, name: 'Canadian dollar (C$)' },
    CHF: { symbol: 'CHF', decimals: 2, name: 'Swiss franc (CHF)' }
  };

  function currencyOf(code) {
    return CURRENCIES[code] || CURRENCIES.GBP;
  }

  function formatMoney(value, code) {
    var c = currencyOf(code);
    var v = round2(num(value));
    var neg = v < 0;
    var s = Math.abs(v).toLocaleString('en-US', {
      minimumFractionDigits: c.decimals,
      maximumFractionDigits: c.decimals
    });
    return (neg ? '-' : '') + c.symbol + s;
  }

  function formatQty(v) {
    return trimNum(v);
  }

  /* ---------------- dates ---------------- */

  function pad2(n) { n = String(n); return n.length < 2 ? '0' + n : n; }
  function pad3(n) { n = String(n); while (n.length < 3) n = '0' + n; return n; }

  // Local calendar date as yyyy-mm-dd (deliberately not UTC).
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function isoToDate(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d.getTime()) ? null : d;
  }

  function addDaysISO(iso, days) {
    var d = isoToDate(iso || todayISO());
    if (!d) return '';
    d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function formatDate(iso) {
    var d = isoToDate(iso);
    if (!d) return '';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function formatDateShort(iso) {
    var d = isoToDate(iso);
    if (!d) return '';
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function diffDays(fromISO, toISO) {
    var a = isoToDate(fromISO);
    var b = isoToDate(toISO);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  }

  // Expired = valid-until date is strictly before today (date-only compare,
  // so a quote stays valid through the whole of its expiry day).
  function isExpired(validUntil) {
    return !!validUntil && validUntil < todayISO();
  }

  function validityHint(validUntil) {
    if (!validUntil) return 'No expiry set';
    var d = diffDays(todayISO(), validUntil);
    if (d === 0) return 'Expires today';
    if (d === 1) return 'Valid for 1 more day';
    if (d > 1) return 'Valid for ' + d + ' more days';
    if (d === -1) return 'Expired yesterday';
    return 'Expired ' + (-d) + ' days ago';
  }

  /* ---------------- state ---------------- */

  var DEFAULT_ACCEPT = 'To accept this quote, simply reply to this email or give us a call — we will schedule the work as soon as we hear from you.';

  function newItem() {
    return { id: uid(), desc: '', qty: '1', price: '' };
  }

  function blankState() {
    return {
      app: 'quote-generator',
      version: 1,
      business: { name: '', email: '', phone: '', address: '' },
      client: { name: '', email: '', address: '' },
      meta: {
        number: '',
        issueDate: todayISO(),
        validUntil: addDaysISO(todayISO(), 30),
        currency: 'GBP'
      },
      items: [newItem()],
      discount: { type: 'percent', value: '' },
      taxPercent: '',
      depositPercent: '',
      notes: '',
      acceptNote: DEFAULT_ACCEPT
    };
  }

  function sampleState() {
    var s = blankState();
    s.business = {
      name: 'Harbor & Pine Studio',
      email: 'hello@harborandpine.co.uk',
      phone: '+44 7700 900123',
      address: 'Unit 4, 12 Quay Street\nBristol BS1 4KL\nUnited Kingdom'
    };
    s.client = {
      name: 'Bluebird Coffee Co.',
      email: 'sam@bluebirdcoffee.co.uk',
      address: '88 Winter Garden Lane\nManchester M2 3AB'
    };
    s.items = [
      { id: uid(), desc: 'Brand discovery workshop — half day on-site, includes summary report', qty: '1', price: '450' },
      { id: uid(), desc: 'Logo suite: primary logo, secondary mark and monochrome versions', qty: '1', price: '600' },
      { id: uid(), desc: 'Brand guidelines document (PDF, 18 pages)', qty: '1', price: '350' },
      { id: uid(), desc: 'Business card design (per concept)', qty: '2', price: '75' }
    ];
    s.discount = { type: 'percent', value: '5' };
    s.taxPercent = '20';
    s.depositPercent = '40';
    s.notes = 'Timeline: 3-4 weeks from kickoff.\nTwo rounds of revisions are included per deliverable.\nSource files are handed over after final payment.\nQuote covers the items listed above only — anything new gets its own quote.';
    s.acceptNote = 'Happy with the scope? Reply "Accepted" and we will send the deposit invoice and book your project slot.';
    return s;
  }

  function pickText(obj, keys) {
    var out = {};
    keys.forEach(function (k) { out[k] = str(obj ? obj[k] : ''); });
    return out;
  }

  // Coerce any parsed object (localStorage / JSON import / share link) into a
  // complete, safe state. Caps sizes so a hostile payload cannot blow up the UI.
  function normalizeState(raw) {
    var s = blankState();
    if (!raw || typeof raw !== 'object') return s;
    s.business = pickText(raw.business, ['name', 'email', 'phone', 'address']);
    s.client = pickText(raw.client, ['name', 'email', 'address']);
    var m = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
    s.meta.number = str(m.number).slice(0, 60);
    s.meta.issueDate = str(m.issueDate).slice(0, 10);
    s.meta.validUntil = str(m.validUntil).slice(0, 10);
    s.meta.currency = CURRENCIES[m.currency] ? m.currency : 'GBP';
    var items = Array.isArray(raw.items) ? raw.items.slice(0, 200) : [];
    s.items = items.map(function (it) {
      it = it && typeof it === 'object' ? it : {};
      return {
        id: uid(),
        desc: str(it.desc).slice(0, 2000),
        qty: str(it.qty).slice(0, 40),
        price: str(it.price).slice(0, 40)
      };
    });
    if (!s.items.length) s.items = [newItem()];
    var d = raw.discount && typeof raw.discount === 'object' ? raw.discount : {};
    s.discount.type = d.type === 'fixed' ? 'fixed' : 'percent';
    s.discount.value = str(d.value).slice(0, 40);
    s.taxPercent = str(raw.taxPercent).slice(0, 40);
    s.depositPercent = str(raw.depositPercent).slice(0, 40);
    s.notes = str(raw.notes).slice(0, 10000);
    s.acceptNote = str(raw.acceptNote).slice(0, 4000);
    return s;
  }

  /* ---------------- money math ---------------- */

  function computeTotals(st) {
    var lineTotals = st.items.map(function (it) {
      return round2(num(it.qty) * num(it.price));
    });
    var subtotal = round2(lineTotals.reduce(function (a, b) { return a + b; }, 0));

    var discountAmount = 0;
    if (st.discount.type === 'percent') {
      var pct = clamp(num(st.discount.value), 0, 100);
      discountAmount = round2(subtotal * pct / 100);
    } else {
      discountAmount = round2(clamp(num(st.discount.value), 0, Math.max(subtotal, 0)));
    }
    if (discountAmount > subtotal) discountAmount = subtotal;

    var taxable = round2(subtotal - discountAmount);
    if (taxable < 0) taxable = 0;

    var taxRate = clamp(num(st.taxPercent), 0, 100) / 100;
    var taxAmount = round2(taxable * taxRate);

    var grandTotal = round2(taxable + taxAmount);

    var depRate = clamp(num(st.depositPercent), 0, 100) / 100;
    var depositDue = round2(grandTotal * depRate);
    var balance = round2(grandTotal - depositDue);

    return {
      lineTotals: lineTotals,
      subtotal: subtotal,
      discountAmount: discountAmount,
      taxable: taxable,
      taxAmount: taxAmount,
      grandTotal: grandTotal,
      depositDue: depositDue,
      balance: balance
    };
  }

  /* ---------------- share links ----------------
     The whole quote is serialized to JSON, encoded UTF-8 -> base64(url-safe)
     and prefixed with an FNV-1a checksum. A corrupted or truncated link
     fails the checksum and gets the friendly error card, not a crash. */

  function toB64Url(s) {
    var bytes = new TextEncoder().encode(s);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64Url(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4 !== 0) s += '=';
    var bin = atob(s);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // FNV-1a 32-bit, base36 output.
  function checksum(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
  }

  function encodeShareData(st) {
    if (st === undefined || st === null) st = state;
    var data = toB64Url(JSON.stringify(st));
    return checksum(data) + '.' + data;
  }

  function decodeShareToken(token) {
    try {
      token = String(token || '').trim();
      var dot = token.indexOf('.');
      if (dot < 1 || dot === token.length - 1) return null;
      var cs = token.slice(0, dot);
      var data = token.slice(dot + 1);
      if (!/^[a-z0-9]+$/i.test(cs)) return null;
      if (checksum(data) !== cs) return null;
      var obj = JSON.parse(fromB64Url(data));
      if (!obj || typeof obj !== 'object') return null;
      if (obj.version !== 1) return null;
      if (!Array.isArray(obj.items)) return null;
      return normalizeState(obj);
    } catch (e) {
      return null;
    }
  }

  function shareTokenFromHash(hash) {
    hash = String(hash || '');
    if (hash.charAt(0) === '#') hash = hash.slice(1);
    var m = hash.match(/^q=(.*)$/);
    return m ? m[1] : null;
  }

  function buildShareLink(st) {
    var base = '';
    if (typeof location !== 'undefined' && location.href) {
      base = location.href.split('#')[0];
    }
    return base + '#q=' + encodeShareData(st);
  }

  /* ---------------- storage ---------------- */

  var STORE_KEY = 'quote-generator:v1';
  var state = blankState();
  var els = {};
  var saveTimer = null;
  var toastTimer = null;

  function storageOK() {
    try {
      if (typeof localStorage === 'undefined') return false;
      var k = '__qg_probe__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  function loadSaved() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || obj.app !== 'quote-generator' || !obj.state) return null;
      return normalizeState(obj.state);
    } catch (e) {
      return null;
    }
  }

  function setSaveHint(text) {
    if (els.saveHint) els.saveHint.textContent = text;
  }

  function saveNow() {
    if (!storageOK()) {
      setSaveHint('Autosave unavailable here — use Export to keep a copy.');
      return;
    }
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        app: 'quote-generator',
        version: 1,
        savedAt: new Date().toISOString(),
        state: state
      }));
      var d = new Date();
      setSaveHint('Saved in this browser at ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ' — nothing leaves your device.');
    } catch (e) {
      setSaveHint('Could not autosave (' + e.message + ').');
    }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }

  function nextQuoteNumber() {
    var y = new Date().getFullYear();
    var key = 'quote-generator:counter:' + y;
    var n = 0;
    try { n = parseInt(localStorage.getItem(key), 10) || 0; } catch (e) {}
    n++;
    try { localStorage.setItem(key, String(n)); } catch (e) {}
    return 'Q-' + y + '-' + pad3(n);
  }

  /* ---------------- DOM helpers ---------------- */

  function $(id) { return document.getElementById(id); }

  function getPath(obj, path) {
    return path.split('.').reduce(function (o, k) {
      return o == null ? undefined : o[k];
    }, obj);
  }

  function setPath(obj, path, val) {
    var ks = path.split('.');
    var o = obj;
    for (var i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = val;
  }

  function toast(msg, kind) {
    var t = els.toast;
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (kind === 'warn' ? ' toast-warn' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast'; }, 4200);
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      var legacy = function () {
        try {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.select();
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          resolve(ok);
        } catch (e) {
          resolve(false);
        }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { resolve(true); },
          function () { legacy(); }
        );
      } else {
        legacy();
      }
    });
  }

  function flashButton(btn, label) {
    if (!btn || btn.dataset.flash) return;
    var orig = btn.textContent;
    btn.dataset.flash = '1';
    btn.textContent = label;
    setTimeout(function () {
      btn.textContent = orig;
      delete btn.dataset.flash;
    }, 1600);
  }

  // Styled, accessible confirm dialog (promise-based). Native confirm()
  // is inconsistent across browsers; this one is keyboard-friendly.
  function uiConfirm(title, body, okLabel) {
    return new Promise(function (resolve) {
      var overlay = $('modal');
      var prevFocus = document.activeElement;
      $('modalTitle').textContent = title;
      $('modalBody').textContent = body;
      $('modalOk').textContent = okLabel || 'Continue';
      overlay.hidden = false;
      document.body.classList.add('modal-open');
      $('modalOk').focus();

      function cleanup() {
        overlay.hidden = true;
        document.body.classList.remove('modal-open');
        overlay.removeEventListener('click', onOverlay, true);
        document.removeEventListener('keydown', onKey, true);
        $('modalOk').removeEventListener('click', onOk, true);
        $('modalCancel').removeEventListener('click', onCancel, true);
        if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
      }
      function onOk() { cleanup(); resolve(true); }
      function onCancel() { cleanup(); resolve(false); }
      function onOverlay(e) {
        if (e.target === overlay) { cleanup(); resolve(false); }
      }
      function onKey(e) {
        if (e.key === 'Escape') { cleanup(); resolve(false); }
      }
      overlay.addEventListener('click', onOverlay, true);
      document.addEventListener('keydown', onKey, true);
      $('modalOk').addEventListener('click', onOk, true);
      $('modalCancel').addEventListener('click', onCancel, true);
    });
  }

  /* ---------------- rendering ---------------- */

  function isEmptyItem(it) {
    return !str(it.desc).trim() && !str(it.price).trim();
  }

  function lineTotalText(it) {
    return formatMoney(round2(num(it.qty) * num(it.price)), state.meta.currency);
  }

  function findItem(id) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].id === id) return state.items[i];
    }
    return null;
  }

  var SVG_UP = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SVG_DOWN = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v10M3.5 8.5L8 13l4.5-4.5" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SVG_X = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg>';

  function itemRowHTML(it, i, count) {
    var n = i + 1;
    return '<div class="item-row" data-id="' + it.id + '">' +
      '<div class="ir-desc">' +
        '<label class="vh" for="id-' + it.id + '">Item ' + n + ' description</label>' +
        '<input class="input" id="id-' + it.id + '" data-k="desc" value="' + esc(it.desc) + '" placeholder="Describe the work or product" autocomplete="off">' +
      '</div>' +
      '<div class="ir-qty">' +
        '<label class="vh" for="iq-' + it.id + '">Item ' + n + ' quantity</label>' +
        '<input class="input" id="iq-' + it.id + '" data-k="qty" inputmode="decimal" value="' + esc(it.qty) + '" placeholder="1" autocomplete="off">' +
      '</div>' +
      '<div class="ir-price">' +
        '<label class="vh" for="ip-' + it.id + '">Item ' + n + ' unit price</label>' +
        '<input class="input" id="ip-' + it.id + '" data-k="price" inputmode="decimal" value="' + esc(it.price) + '" placeholder="0.00" autocomplete="off">' +
      '</div>' +
      '<div class="ir-total" data-total>' + esc(lineTotalText(it)) + '</div>' +
      '<div class="ir-actions">' +
        '<button type="button" class="iconbtn" data-act="up" aria-label="Move item ' + n + ' up"' + (i === 0 ? ' disabled' : '') + '>' + SVG_UP + '</button>' +
        '<button type="button" class="iconbtn" data-act="down" aria-label="Move item ' + n + ' down"' + (i === count - 1 ? ' disabled' : '') + '>' + SVG_DOWN + '</button>' +
        '<button type="button" class="iconbtn iconbtn-danger" data-act="del" aria-label="Delete item ' + n + '">' + SVG_X + '</button>' +
      '</div>' +
      '</div>';
  }

  function renderItems() {
    if (!els.itemRows) return;
    var html = '';
    state.items.forEach(function (it, i) {
      html += itemRowHTML(it, i, state.items.length);
    });
    els.itemRows.innerHTML = html;
  }

  function updateRowTotal(id) {
    var row = els.itemRows.querySelector('.item-row[data-id="' + id + '"]');
    if (!row) return;
    var it = findItem(id);
    if (!it) return;
    var cell = row.querySelector('[data-total]');
    if (cell) cell.textContent = lineTotalText(it);
  }

  function renderTotalsStrip() {
    var t = computeTotals(state);
    var cur = state.meta.currency;
    els.tsSub.textContent = formatMoney(t.subtotal, cur);
    els.tsTax.textContent = formatMoney(t.taxAmount, cur);
    els.tsTotal.textContent = formatMoney(t.grandTotal, cur);
    els.tsDep.textContent = t.depositDue > 0 ? formatMoney(t.depositDue, cur) : '—';
  }

  function renderValidBadge() {
    var b = els.validBadge;
    var vu = state.meta.validUntil;
    if (!vu) { b.hidden = true; return; }
    b.hidden = false;
    if (isExpired(vu)) {
      b.textContent = 'Expired ' + formatDateShort(vu);
      b.className = 'badge badge-danger';
    } else {
      b.textContent = 'Valid until ' + formatDateShort(vu);
      b.className = 'badge badge-ok';
    }
  }

  function renderValidHint() {
    var vu = state.meta.validUntil;
    els.validHint.textContent = validityHint(vu);
    els.validHint.className = 'hint' + (isExpired(vu) ? ' hint-danger' : '');
  }

  function renderDiscountUnit() {
    var type = state.discount.type;
    var c = currencyOf(state.meta.currency);
    els.dUnit.textContent = type === 'percent' ? '%' : c.symbol;
    els.dValue.placeholder = type === 'percent' ? '5' : '50.00';
  }

  function infoRow(label, value) {
    return '<div class="doc-inforow"><span>' + label + '</span><b>' + esc(value || '—') + '</b></div>';
  }

  function totRow(label, value, cls) {
    return '<div class="doc-totrow' + (cls ? ' ' + cls : '') + '"><span class="lab">' + esc(label) + '</span><span class="val">' + esc(value) + '</span></div>';
  }

  function pctSuffix(v) {
    var n = num(v);
    return n > 0 ? ' (' + trimNum(n) + '%)' : '';
  }

  function discountSuffix() {
    return state.discount.type === 'percent' ? pctSuffix(state.discount.value) : '';
  }

  function sigBox(role, name) {
    return '<div class="sig">' +
      '<div class="sig-role">' + esc(role) + '</div>' +
      '<div class="sig-line"></div>' +
      '<div class="sig-name">' + esc(name) + '</div>' +
      '<div class="sig-cap">Signature &amp; date</div>' +
      '</div>';
  }

  function renderDoc() {
    var t = computeTotals(state);
    var biz = state.business;
    var cli = state.client;
    var meta = state.meta;
    var cur = meta.currency;
    var hasValid = !!meta.validUntil;
    var expired = isExpired(meta.validUntil);

    var html = '';

    /* letterhead */
    html += '<div class="doc-head"><div class="doc-biz">';
    html += '<div class="doc-bizname">' + (biz.name ? esc(biz.name) : '<span class="doc-empty">Your business name</span>') + '</div>';
    var contact = [str(biz.email), str(biz.phone)].filter(Boolean).join(' · ');
    if (contact) html += '<div class="doc-bizmeta">' + esc(contact) + '</div>';
    if (str(biz.address)) html += '<div class="doc-bizmeta">' + esc(biz.address).replace(/\n/g, '<br>') + '</div>';
    html += '</div><div class="doc-titlebox"><div class="doc-word">Quote</div>';
    if (str(meta.number)) html += '<div class="doc-num">' + esc(meta.number) + '</div>';
    html += '</div></div>';

    /* parties */
    html += '<div class="doc-parties"><div class="doc-for">';
    html += '<div class="doc-label">Prepared for</div>';
    html += '<div class="doc-forname">' + (cli.name ? esc(cli.name) : '<span class="doc-empty">—</span>') + '</div>';
    if (str(cli.email)) html += '<div class="doc-sub">' + esc(cli.email) + '</div>';
    if (str(cli.address)) html += '<div class="doc-sub">' + esc(cli.address).replace(/\n/g, '<br>') + '</div>';
    html += '</div><div class="doc-info">';
    html += infoRow('Issued', formatDate(meta.issueDate));
    html += infoRow('Valid until', hasValid ? formatDate(meta.validUntil) : '');
    html += '</div></div>';

    /* validity */
    if (hasValid && expired) {
      html += '<div class="doc-expired"><strong>This quote has expired.</strong> It was valid until ' + esc(formatDate(meta.validUntil)) + '. Prices and availability may have changed — get in touch for a fresh quote.</div>';
    } else if (hasValid) {
      html += '<div class="doc-validchip">Valid until ' + esc(formatDate(meta.validUntil)) + '</div>';
    }

    /* line items */
    html += '<table class="doc-items"><thead><tr>' +
      '<th class="col-i" scope="col">#</th>' +
      '<th scope="col">Description</th>' +
      '<th class="col-n" scope="col">Qty</th>' +
      '<th class="col-n" scope="col">Unit price</th>' +
      '<th class="col-n" scope="col">Amount</th>' +
      '</tr></thead><tbody>';
    var n = 0;
    for (var i = 0; i < state.items.length; i++) {
      var it = state.items[i];
      if (isEmptyItem(it)) continue;
      n++;
      html += '<tr>' +
        '<td class="col-i">' + n + '</td>' +
        '<td>' + (str(it.desc) ? esc(it.desc).replace(/\n/g, '<br>') : '<span class="doc-empty">Untitled item</span>') + '</td>' +
        '<td class="col-n">' + esc(formatQty(it.qty)) + '</td>' +
        '<td class="col-n">' + esc(formatMoney(it.price, cur)) + '</td>' +
        '<td class="col-n doc-amount">' + esc(formatMoney(t.lineTotals[i], cur)) + '</td>' +
        '</tr>';
    }
    if (!n) html += '<tr><td colspan="5" class="doc-emptyrow">No line items yet — add your first item from the editor.</td></tr>';
    html += '</tbody></table>';

    /* totals */
    html += '<div class="doc-totwrap"><div class="doc-totals">';
    html += totRow('Subtotal', formatMoney(t.subtotal, cur), '');
    if (t.discountAmount > 0) {
      html += totRow('Discount' + discountSuffix(), '−' + formatMoney(t.discountAmount, cur), 'doc-tot-muted');
    }
    if (num(state.taxPercent) > 0 || t.taxAmount > 0) {
      html += totRow('Tax' + pctSuffix(state.taxPercent), formatMoney(t.taxAmount, cur), '');
    }
    html += '<div class="doc-tot-grand"><span>Total</span><b>' + esc(formatMoney(t.grandTotal, cur)) + '</b></div>';
    if (t.depositDue > 0) {
      html += '<div class="doc-tot-dep"><span>Deposit due now' + pctSuffix(state.depositPercent) + '</span><b>' + esc(formatMoney(t.depositDue, cur)) + '</b></div>';
      html += '<div class="doc-tot-dep2"><span>Balance on completion</span><b>' + esc(formatMoney(t.balance, cur)) + '</b></div>';
    }
    html += '</div></div>';

    /* notes & acceptance */
    if (str(state.notes)) {
      html += '<section class="doc-notes"><div class="doc-label">Notes &amp; terms</div><p>' + esc(state.notes).replace(/\n/g, '<br>') + '</p></section>';
    }
    html += '<section class="doc-accept"><div class="doc-label">Accepting this quote</div><p>' +
      (str(state.acceptNote) ? esc(state.acceptNote).replace(/\n/g, '<br>') : 'To accept this quote, reply to this message or contact us directly.') +
      '</p></section>';

    /* signatures */
    html += '<div class="doc-sign">' +
      sigBox('Prepared by', biz.name || 'The business') +
      sigBox('Accepted by', cli.name || 'The client') +
      '</div>';

    /* footer */
    html += '<footer class="doc-foot"><span>' +
      (str(meta.number) ? esc(meta.number) + ' · ' : '') +
      'Issued ' + esc(formatDate(meta.issueDate) || '—') +
      '</span><span>' +
      (hasValid ? (expired ? 'Expired ' : 'Valid until ') + esc(formatDate(meta.validUntil)) : '') +
      '</span></footer>';

    els.doc.innerHTML = html;
  }

  function renderOutputs() {
    renderTotalsStrip();
    renderValidBadge();
    renderValidHint();
    renderDiscountUnit();
    renderDoc();
  }

  function syncInputsFromState() {
    var inputs = document.querySelectorAll('[data-bind]');
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      var v = getPath(state, el.getAttribute('data-bind'));
      el.value = v === undefined || v === null ? '' : v;
    }
    renderItems();
  }

  function renderAll() {
    syncInputsFromState();
    renderOutputs();
  }

  /* ---------------- editor wiring ---------------- */

  function bindStaticInputs() {
    var inputs = document.querySelectorAll('[data-bind]');
    for (var i = 0; i < inputs.length; i++) {
      (function (el) {
        var handler = function () {
          setPath(state, el.getAttribute('data-bind'), el.value);
          renderOutputs();
          scheduleSave();
        };
        el.addEventListener('input', handler);
        el.addEventListener('change', handler);
      })(inputs[i]);
    }
  }

  function bindItemRows() {
    els.itemRows.addEventListener('input', function (e) {
      var row = e.target.closest('.item-row');
      if (!row || !e.target.hasAttribute('data-k')) return;
      var it = findItem(row.getAttribute('data-id'));
      if (!it) return;
      it[e.target.getAttribute('data-k')] = e.target.value;
      updateRowTotal(it.id);
      renderOutputs();
      scheduleSave();
    });

    els.itemRows.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn || btn.disabled) return;
      var row = btn.closest('.item-row');
      if (!row) return;
      var id = row.getAttribute('data-id');
      var idx = -1;
      for (var i = 0; i < state.items.length; i++) {
        if (state.items[i].id === id) idx = i;
      }
      if (idx < 0) return;
      var act = btn.getAttribute('data-act');
      if (act === 'up' && idx > 0) {
        var tmp = state.items[idx - 1];
        state.items[idx - 1] = state.items[idx];
        state.items[idx] = tmp;
        renderItems(); renderOutputs(); scheduleSave();
      } else if (act === 'down' && idx < state.items.length - 1) {
        var tmp2 = state.items[idx + 1];
        state.items[idx + 1] = state.items[idx];
        state.items[idx] = tmp2;
        renderItems(); renderOutputs(); scheduleSave();
      } else if (act === 'del') {
        state.items.splice(idx, 1);
        if (!state.items.length) state.items.push(newItem());
        renderItems(); renderOutputs(); scheduleSave();
      }
    });
  }

  function addItemClick() {
    state.items.push(newItem());
    renderItems(); renderOutputs(); scheduleSave();
    var last = state.items[state.items.length - 1];
    var el = document.getElementById('id-' + last.id);
    if (el) el.focus();
  }

  function quickValidity(days) {
    var base = str(state.meta.issueDate) || todayISO();
    state.meta.validUntil = addDaysISO(base, days);
    renderAll();
    scheduleSave();
  }

  /* ---------------- toolbar actions ---------------- */

  function isPristine() {
    if (str(state.business.name).trim() || str(state.client.name).trim() || str(state.notes).trim()) return false;
    if (str(state.discount.value).trim() || str(state.taxPercent).trim() || str(state.depositPercent).trim()) return false;
    for (var i = 0; i < state.items.length; i++) {
      if (str(state.items[i].desc).trim() || str(state.items[i].price).trim()) return false;
    }
    return true;
  }

  function copyShareLink(btn) {
    var link = buildShareLink(state);
    copyText(link).then(function (ok) {
      if (link.length > 6000) {
        toast('Heads up: this link is ' + link.length + ' characters. Some apps truncate long links — JSON export is safer for long quotes.', 'warn');
      } else if (ok) {
        toast('Share link copied. Anyone with the link can read this quote.');
      } else {
        toast('Could not copy automatically — the link is in the address bar after clicking Print preview, or use Export.', 'warn');
      }
      flashButton(btn, 'Copied!');
    });
  }

  function exportJSON() {
    var payload = {
      app: 'quote-generator',
      version: 1,
      exportedAt: new Date().toISOString(),
      state: state
    };
    var name = 'quote-' + (str(state.meta.number).replace(/[^a-zA-Z0-9._-]+/g, '-') || 'export') + '.json';
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 800);
      toast('Exported ' + name);
    } catch (e) {
      toast('Export failed: ' + e.message, 'warn');
    }
  }

  function importJSON(ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var st = null;
      try {
        var obj = JSON.parse(String(reader.result));
        var cand = obj && typeof obj === 'object' && obj.state ? obj.state : obj;
        if (cand && typeof cand === 'object' && Array.isArray(cand.items)) st = normalizeState(cand);
      } catch (e) {
        st = null;
      }
      if (!st) {
        toast('That file does not look like a Quote Generator export.', 'warn');
        return;
      }
      state = st;
      renderAll();
      saveNow();
      toast('Quote imported from ' + file.name);
    };
    reader.onerror = function () {
      toast('Could not read that file.', 'warn');
    };
    reader.readAsText(file);
  }

  function clearHashAndReload() {
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch (e) {
      location.hash = '';
    }
    location.reload();
  }

  function bindToolbar() {
    els.btnAddItem.addEventListener('click', addItemClick);
    els.btnPlus14.addEventListener('click', function () { quickValidity(14); });
    els.btnPlus30.addEventListener('click', function () { quickValidity(30); });
    els.btnPrint.addEventListener('click', function () { window.print(); });
    els.btnShare.addEventListener('click', function () { copyShareLink(els.btnShare); });
    els.btnExport.addEventListener('click', exportJSON);
    els.btnImport.addEventListener('click', function () { els.fileImport.click(); });
    els.fileImport.addEventListener('change', importJSON);

    els.btnSample.addEventListener('click', function () {
      var go = function () {
        state = sampleState();
        state.meta.number = nextQuoteNumber();
        renderAll();
        saveNow();
        toast('Sample quote loaded — edit anything you like.');
      };
      if (isPristine()) {
        go();
      } else {
        uiConfirm('Load the sample quote?', 'This replaces the quote you are working on, including your business details (the sample studio fills that section).', 'Load sample').then(function (ok) {
          if (ok) go();
        });
      }
    });

    els.btnNew.addEventListener('click', function () {
      var go = function () {
        var keep = state.business;
        state = blankState();
        state.business = keep;
        state.meta.number = nextQuoteNumber();
        renderAll();
        saveNow();
        toast('New quote started.');
      };
      if (isPristine()) {
        go();
      } else {
        uiConfirm('Start a new quote?', 'Client details, line items and totals will be cleared and a new quote number is generated. Your business details are kept.', 'New quote').then(function (ok) {
          if (ok) go();
        });
      }
    });

    /* read-only bar */
    els.btnRoPrint.addEventListener('click', function () { window.print(); });
    els.btnRoCopy.addEventListener('click', function () { copyShareLink(els.btnRoCopy); });
    els.btnRoEdit.addEventListener('click', function () {
      var incoming = state;
      uiConfirm('Edit a copy?', 'The shared quote will open in your editor and replace the draft currently saved in this browser.', 'Edit a copy').then(function (ok) {
        if (!ok) return;
        state = normalizeState(incoming);
        try {
          history.replaceState(null, '', location.pathname + location.search);
        } catch (e) {
          location.hash = '';
        }
        document.body.classList.remove('mode-ro');
        els.roBar.hidden = true;
        renderAll();
        saveNow();
        toast('Copied into your editor — it autosaves locally from now on.');
      });
    });

    /* error card */
    els.btnErrorNew.addEventListener('click', clearHashAndReload);
  }

  /* ---------------- modes & init ---------------- */

  function enterReadOnly(st) {
    state = st;
    document.body.classList.remove('mode-error');
    els.errorView.hidden = true;
    document.body.classList.add('mode-ro');
    els.roBar.hidden = false;
    renderOutputs();
  }

  function showError() {
    document.body.classList.remove('mode-ro');
    els.roBar.hidden = true;
    document.body.classList.add('mode-error');
    els.errorView.hidden = false;
  }

  // Applies the share-link mode if the URL carries a quote token.
  // Returns true when the URL was a share link (read-only or error card).
  function applyHashMode() {
    var token = shareTokenFromHash(typeof location !== 'undefined' ? location.hash : '');
    if (token === null) return false;
    var st = decodeShareToken(token);
    if (st) {
      enterReadOnly(st);
    } else {
      showError();
    }
    return true;
  }

  // Opening a share link while the app is already open in this tab is a
  // same-document navigation: the browser fires hashchange, not a reload.
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('hashchange', function () {
      var token = shareTokenFromHash(location.hash);
      if (token !== null) {
        applyHashMode();
      } else if (document.body.classList.contains('mode-ro') || document.body.classList.contains('mode-error')) {
        location.reload(); // hash removed — back to the editor
      }
    });
  }

  function init() {
    els.main = $('layout');
    els.doc = $('doc');
    els.itemRows = $('itemRows');
    els.toast = $('toast');
    els.saveHint = $('saveHint');
    els.validHint = $('validHint');
    els.validBadge = $('validBadge');
    els.tsSub = $('tsSub');
    els.tsTax = $('tsTax');
    els.tsTotal = $('tsTotal');
    els.tsDep = $('tsDep');
    els.dUnit = $('dUnit');
    els.dValue = $('dValue');
    els.btnSample = $('btnSample');
    els.btnNew = $('btnNew');
    els.btnImport = $('btnImport');
    els.btnExport = $('btnExport');
    els.btnShare = $('btnShare');
    els.btnPrint = $('btnPrint');
    els.fileImport = $('fileImport');
    els.btnAddItem = $('btnAddItem');
    els.btnPlus14 = $('btnPlus14');
    els.btnPlus30 = $('btnPlus30');
    els.roBar = $('roBar');
    els.btnRoPrint = $('btnRoPrint');
    els.btnRoCopy = $('btnRoCopy');
    els.btnRoEdit = $('btnRoEdit');
    els.errorView = $('errorView');
    els.btnErrorNew = $('btnErrorNew');

    bindStaticInputs();
    bindItemRows();
    bindToolbar();

    if (applyHashMode()) return;

    var saved = loadSaved();
    if (saved) {
      state = saved;
      setSaveHint('Restored your last quote from this browser.');
    } else {
      state = blankState();
      state.meta.number = nextQuoteNumber();
    }
    renderAll();
  }

  /* ---------------- exports ---------------- */

  if (typeof window !== 'undefined') {
    // Small, intentional public API — handy for power users and for tests.
    window.QuoteGenerator = {
      getState: function () { return state; },
      computeTotals: computeTotals,
      buildShareLink: buildShareLink,
      encodeShareData: encodeShareData,
      decodeShareToken: decodeShareToken,
      loadFromToken: function (t) {
        var s = decodeShareToken(t);
        if (s) { state = s; renderAll(); }
        return !!s;
      }
    };
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      num: num,
      round2: round2,
      clamp: clamp,
      trimNum: trimNum,
      formatMoney: formatMoney,
      formatQty: formatQty,
      CURRENCIES: CURRENCIES,
      computeTotals: computeTotals,
      blankState: blankState,
      sampleState: sampleState,
      normalizeState: normalizeState,
      todayISO: todayISO,
      addDaysISO: addDaysISO,
      formatDate: formatDate,
      formatDateShort: formatDateShort,
      isExpired: isExpired,
      validityHint: validityHint,
      diffDays: diffDays,
      encodeShareData: encodeShareData,
      decodeShareToken: decodeShareToken,
      shareTokenFromHash: shareTokenFromHash,
      buildShareLink: buildShareLink,
      checksum: checksum,
      toB64Url: toB64Url,
      fromB64Url: fromB64Url,
      esc: esc,
      uid: uid
    };
  }

})();
