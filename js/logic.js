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
    if (st.includes('pending') || !st.includes('pass')) return 'incomplete';
    return 'pass';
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

  return { overallVerdict, evaluateCooling, evaluateGpu, cleanTemp, formatBytes, compareVersions };
});
