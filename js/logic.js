/* Pure logic shared by the UI and the tests. Works in the browser (window.QFLogic) and in Node (require). */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QFLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);

  /** fail if any fail; pass if at least one pass and nothing pending; else incomplete. */
  function overallVerdict(results) {
    const st = Object.values(results || {}).map(r => r && r.status);
    if (st.includes('fail')) return 'fail';
    if (st.includes('pending') || !(st.includes('pass') || st.includes('warn'))) return 'incomplete';
    return st.includes('warn') ? 'warn' : 'pass';
  }

  const RANK = { pass: 1, warn: 2, fail: 3 };
  /** Worse of two statuses: fail > warn > pass. Other values (na, skip) count only when the other is empty. */
  function worst(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return (RANK[b] || 0) > (RANK[a] || 0) ? b : a;
  }

  /** First number in a text like '41%', '120 MB/s', '7.3 Mbps', '96 °C'. null if none. */
  const num = v => { const m = /-?\d+(?:\.\d+)?/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[0]) : null; };
  const temp = v => { const n = num(v); return n == null ? null : n >= 95 ? 'fail' : n >= 85 ? 'warn' : 'pass'; };

  /** true when value is more than 25 % below the usual value for this model. */
  const slower = (v, usual) => v != null && usual > 0 && v < usual * 0.75;

  function median(a) {
    const s = (a || []).filter(Number.isFinite).slice().sort((x, y) => x - y);
    if (!s.length) return null;
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  /** Median past score of this model; null with fewer than 2 past results. */
  function usualFor(history, model, key) {
    if (!model || !Array.isArray(history)) return null;
    const v = history.filter(e => e && e.model === model && e.scores && Number.isFinite(e.scores[key])).map(e => e.scores[key]);
    return v.length >= 2 ? median(v) : null;
  }
  function selfTestVerdict({ left, right }) {
    if (left && right) return { speakers: 'pass', mic: 'pass' };
    if (left || right) return { speakers: 'fail', mic: 'pass' };
    return { speakers: 'warn', mic: 'warn' };
  }
  /** mean / std = brightness 0-255 and its spread; diff = average change between frames. */
  function cameraCheck({ mean, std, diff }) {
    if (mean < 15) return 'dark';
    if (std < 8) return 'flat';
    if (diff < 1) return 'frozen';
    return 'ok';
  }
  /** Percent lost per hour and the hours left at that rate (null if nothing was lost yet). */
  function drainEstimate({ startPct, endPct, hours, nowPct }) {
    if (!(hours > 0) || !Number.isFinite(startPct) || !Number.isFinite(endPct)) return null;
    const rate = Math.max(0, (startPct - endPct) / hours);
    return { rate, runtime: rate > 0 ? (Number.isFinite(nowPct) ? nowPct : endPct) / rate : null };
  }
  const digits = v => String(v || '').replace(/\D/g, '');
  /** Past visits of the same customer (phone or ticket) and whether this computer (serial) was here before. */
  function historyMatch(history, { phone, ticket, serial } = {}) {
    if (!Array.isArray(history) || !history.length) return null;
    const ph = digits(phone), tk = String(ticket || '').trim().toLowerCase(), sn = String(serial || '').trim();
    const hits = history.filter(e => e && ((ph.length >= 6 && digits(e.phone) === ph) || (tk && String(e.ticket || '').trim().toLowerCase() === tk)));
    const sameComputer = !!sn && history.some(e => e && e.serial === sn);
    if (!hits.length && !sameComputer) return null;
    const sorted = hits.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const last = sorted[sorted.length - 1] || null;
    return { visits: hits.length, last, name: last && last.customer, phone: last && last.phone, sameComputer };
  }

  /** Automatic result from a test's details. null = no opinion (not enough data). */
  function judge(id, d, ctx) {
    d = d || {}; ctx = ctx || {};
    switch (id) {
      case 'battery': {
        const hp = num(d.health), cy = num(d.cycles), rt = num(d.runtime);
        let r = null;
        if (hp != null) r = hp >= 80 ? 'pass' : hp >= 60 ? 'warn' : 'fail';
        if (r && cy != null && cy > 1000) r = worst(r, 'warn');
        if (rt != null) r = worst(r, rt >= 3 ? 'pass' : rt >= 1.5 ? 'warn' : 'fail');
        return r;
      }
      case 'storage': {
        const parts = String(d.health || '').split(';').map(x => x.split(':').pop().trim()).filter(Boolean);
        const ok = x => /^ok$/i.test(x);   // macOS reports "OK", Windows "Ok"
        if (parts.some(x => !ok(x) && x !== '—')) return 'fail';
        let r = parts.some(ok) ? 'pass' : null;
        const rd = num(d.read), w = num(d.wear), re = num(d.readErrors), hr = num(d.hours);
        if (r && rd != null) r = worst(r, rd < 80 || slower(rd, ctx.usual) ? 'warn' : 'pass');
        if (w != null) r = worst(r || 'pass', w >= 90 ? 'fail' : w >= 70 ? 'warn' : 'pass');
        if (re != null) r = worst(r || 'pass', re > 0 ? 'fail' : 'pass');
        if (hr != null) r = worst(r || 'pass', hr > 30000 ? 'warn' : 'pass');
        return r;
      }
      case 'cpu': { const sc = num(d.score); return sc > 0 ? (slower(sc, ctx.usual) ? 'warn' : 'pass') : null; }
      case 'drivers': {
        const pr = num(d.problems);
        if (pr == null) return null;
        return pr > 0 ? 'fail' : d.activated === 'no' ? 'warn' : 'pass';
      }
      case 'webcam': return d.camCheck ? (d.camCheck === 'ok' ? 'pass' : 'warn') : null;
      case 'cooling': {
        const dr = num(d.drop);
        if (dr == null) return null;
        return worst(dr > 25 ? 'fail' : 'pass', temp(d.maxTemp));
      }
      case 'gpu': {
        if (!d.avgFps) return null;
        const fz = num(d.freezes), dr = num(d.drop);
        const fp = num(d.avgFps);
        if (!(fp > 0)) return null;   // no frames counted: nothing to judge
        return worst(worst((fz || 0) > 0 || (dr != null && dr > 30) ? 'fail' : 'pass', temp(d.gpuTemp)), slower(fp, ctx.usual) ? 'warn' : null);
      }
      case 'memory': { const e = num(d.errors); return e == null ? null : e > 0 ? 'fail' : 'pass'; }
      case 'keyboard': { const m = /(\d+)\/(\d+)/.exec(d.pressed || ''); return m && +m[1] >= +m[2] ? 'pass' : null; }
      case 'internet': { const n = num(d.speed); return n == null ? null : n < 5 ? 'warn' : 'pass'; }
      case 'microphone': { const n = num(d.peak); return n == null ? null : n < 10 ? 'warn' : 'pass'; }
      case 'screen': return ctx.touchScreen && d.touch === '0' ? 'fail' : null;
      default: return null;
    }
  }

  // Repair-type presets: which tests are shown. null = every test.
  const BASICS = ['cpu', 'battery', 'internet'];
  const PRESETS = {
    full: null,
    quick: ['keyboard', 'touchpad', 'screen', 'speakers', 'microphone', 'webcam', 'cpu', 'battery', 'internet', 'ports'],
    screen: ['screen', 'webcam', 'speakers', ...BASICS],
    keyboard: ['keyboard', 'touchpad', ...BASICS],
    battery: ['battery', 'cooling', 'ports', ...BASICS],
    charging: ['battery', 'ports', 'usb', ...BASICS],
    water: null,
    upgrade: ['storage', 'memory', 'cooling', ...BASICS],
    windows: ['keyboard', 'touchpad', 'screen', 'speakers', 'microphone', 'webcam', 'bluetooth', 'usb', 'drivers', ...BASICS]
  };
  /** Preset of a saved state; old 'mode: quick' becomes the quick preset. */
  function presetOf(state) {
    const p = state && state.preset;
    if (p && Object.prototype.hasOwnProperty.call(PRESETS, p)) return p;
    return state && state.mode === 'quick' && !p ? 'quick' : 'full';
  }

  /** samples = performance per second during stress. Baseline = first 10%, end = last 25%. */
  function evaluateCooling({ samples, maxTemp, dropLimit = 0.25, tempLimit = 95 }) {
    const s = (samples || []).filter(v => Number.isFinite(v));
    if (s.length < 10) return { status: 'pending', dropPct: null };
    const base = mean(s.slice(0, Math.max(1, Math.round(s.length * 0.1))));
    const end = mean(s.slice(-Math.max(1, Math.round(s.length * 0.25))));
    const drop = base > 0 ? (base - end) / base : 0;
    const dropPct = Math.max(0, drop * 100);
    const hot = maxTemp != null && maxTemp >= tempLimit;
    return { status: drop > dropLimit || hot ? 'fail' : 'pass', dropPct };
  }

  /** fps = frames per second, one value per second. Fail on context loss, any frozen second (0 fps), or drop > limit. */
  function evaluateGpu({ fps, contextLost = false, dropLimit = 0.3 }) {
    const s = (fps || []).filter(v => Number.isFinite(v));
    const freezes = s.filter(v => v === 0).length;
    if (contextLost) return { status: 'fail', dropPct: null, freezes };
    if (s.length < 10) return { status: 'pending', dropPct: null, freezes };
    const base = mean(s.slice(0, Math.max(1, Math.round(s.length * 0.1))));
    const end = mean(s.slice(-Math.max(1, Math.round(s.length * 0.25))));
    const drop = base > 0 ? (base - end) / base : 0;
    return { status: freezes || drop > dropLimit ? 'fail' : 'pass', dropPct: Math.max(0, drop * 100), freezes };
  }

  function cleanTemp(v) {
    return typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= 150 ? v : null;
  }

  /** Compare versions like '1.4.0' / 'v1.10.2'. Returns >0 if a is newer than b. */
  function compareVersions(a, b) {
    const p = v => String(v || '').replace(/^v/i, '').split('.').map(n => parseInt(n, 10) || 0);
    const x = p(a), y = p(b);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  }

  function formatBytes(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    const gb = n / 1024 ** 3;
    if (gb >= 1) return gb.toFixed(1) + ' GB';
    return Math.round(n / 1024 ** 2) + ' MB';
  }

  return { overallVerdict, evaluateCooling, evaluateGpu, cleanTemp, formatBytes, compareVersions, judge, worst, presetOf, PRESETS, median, usualFor, selfTestVerdict, cameraCheck, drainEstimate, historyMatch };
});
