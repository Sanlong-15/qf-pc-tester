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


  // ---- 1.7.0 ----
  /** Ticket ids for Telegram links: A-Z a-z 0-9 _ - only, at most 64 characters. */
  const safeTicketId = t => String(t || '').trim().replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 64);
  /** Take-in label QR text: QF1|ticket|name|phone|preset|problem (URL-encoded, at most 300 characters). */
  function ticketPayload({ ticket, name, phone, preset, problem } = {}) {
    const e = v => encodeURIComponent(String(v || '').trim());
    const head = ['QF1', e(ticket), e(name), e(phone), e(preset)].join('|') + '|';
    let pr = String(problem || '').trim();
    while (pr && (head + e(pr)).length > 300) pr = pr.slice(0, -1);
    return head + e(pr);
  }
  function parseTicket(s) {
    const p = String(s || '').split('|');
    if (p[0] !== 'QF1' || p.length < 6) return null;
    const d = v => { try { return decodeURIComponent(v); } catch (e) { return v; } };
    const o = { ticket: d(p[1]), name: d(p[2]), phone: d(p[3]), preset: d(p[4]), problem: d(p.slice(5).join('|')) };
    if (!Object.prototype.hasOwnProperty.call(PRESETS, o.preset)) o.preset = '';
    return o.ticket || o.name || o.phone ? o : null;
  }

  /** Watches key events: chatter = same key pressed again within chatterMs after a release (not auto-repeat);
      stuck = held longer than stuckMs, or already down when watching began (first event is a repeat). */
  function keyWatch({ chatterMs = 40, stuckMs = 3000 } = {}) {
    const downAt = {}, upAt = {}, chatter = new Set(), stuck = new Set();
    return {
      down(code, repeat, t) {
        if (repeat) { if (downAt[code] == null) { downAt[code] = t - stuckMs; stuck.add(code); } return; }
        if (upAt[code] != null && t - upAt[code] <= chatterMs) chatter.add(code);
        downAt[code] = t;
      },
      up(code, t) { downAt[code] = null; upAt[code] = t; },
      check(t) { for (const c in downAt) if (downAt[c] != null && t - downAt[c] >= stuckMs) stuck.add(c); return { chatter: [...chatter], stuck: [...stuck] }; },
      held: t => Object.keys(downAt).filter(c => downAt[c] != null && t - downAt[c] >= stuckMs),
      reset() { for (const k in downAt) delete downAt[k]; for (const k in upAt) delete upAt[k]; chatter.clear(); stuck.clear(); }
    };
  }

  /** Charging check from samples taken while plugged in: none = 0 W the whole time (battery not full), slow = under 10 W below 80 %. */
  function chargeCheck({ plugged, pct, ratesW }) {
    const r = (ratesW || []).filter(Number.isFinite);
    if (!plugged || !r.length || !Number.isFinite(pct)) return null;
    const best = Math.max(...r);
    if (pct < 95 && best <= 0) return 'none';
    if (pct < 80 && best < 10) return 'slow';
    return 'ok';
  }
  /** USB port class from OS link speed (Mb/s) or a timed write (MB/s). */
  function usbClass({ linkMbps, writeMBs, readMBs } = {}) {
    if (Number.isFinite(linkMbps) && linkMbps > 0) return linkMbps >= 5000 ? 'usb3' : 'usb2';
    const best = Math.max(Number.isFinite(writeMBs) ? writeMBs : 0, Number.isFinite(readMBs) ? readMBs : 0);   // USB 2 cannot do more than about 42 MB/s
    if (best > 0) return best >= 45 || (!(readMBs > 0) && best >= 40) ? 'usb3' : readMBs >= 25 ? 'usb2' : 'usb2slow';
    return null;
  }
  /** Wi-Fi signal text ("-48 dBm" or "75%") → dBm. */
  function wifiDbm(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v == null ? '' : v);
    const m = /(-?\d+(?:\.\d+)?)\s*dBm/i.exec(s); if (m) return +m[1];
    const p = /(\d+(?:\.\d+)?)\s*%/.exec(s); if (p) return Math.round(+p[1] / 2 - 100);
    return null;
  }
  /** Median Wi-Fi signal of the shop's past reports (any model); needs 5 or more. */
  function shopWifi(history) {
    const v = (Array.isArray(history) ? history : []).map(e => e && e.scores && wifiDbm(e.scores.wifi)).filter(x => x != null);
    return v.length >= 5 ? median(v) : null;
  }

  /** Per-technician counts for reports dated from..to (ISO); came back = same serial tested again within `days` after. */
  function techStats(history, { from, to, days = 30 } = {}) {
    const reps = (Array.isArray(history) ? history : []).filter(e => e && e.kind !== 'intake' && e.date)
      .slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const inRange = e => (!from || e.date >= from) && (!to || e.date <= to);
    const out = {};
    reps.forEach((e, i) => {
      if (!inRange(e)) return;
      const who = (e.tech || '').trim() || '—';
      const o = out[who] || (out[who] = { tech: who, tested: 0, pass: 0, warn: 0, fail: 0, cameBack: 0, cameBackList: [] });
      o.tested++;
      if (e.verdict === 'pass' || e.verdict === 'warn' || e.verdict === 'fail') o[e.verdict]++;
      if (e.serial) {
        const limit = new Date(e.date).getTime() + days * 864e5;
        const again = reps.slice(i + 1).find(x => x.serial === e.serial && new Date(x.date).getTime() <= limit);
        if (again) { o.cameBack++; o.cameBackList.push({ first: e, again }); }
      }
    });
    return Object.values(out).map(o => Object.assign(o, { rate: o.tested ? Math.round((o.cameBack / o.tested) * 100) : 0 }))
      .sort((a, b) => b.tested - a.tested);
  }
  /** One row per ticket (or per report without ticket): intake joined with its latest report. */
  function dailyRows(history, { from, to, tech } = {}) {
    const rows = new Map();
    (Array.isArray(history) ? history : []).filter(e => e && e.date).forEach((e, i) => {
      const key = e.ticket ? 't:' + String(e.ticket).trim().toLowerCase() : 'r:' + i;
      const r = rows.get(key) || { ticket: e.ticket || '', intake: null, report: null };
      if (e.kind === 'intake') r.intake = e; else if (!r.report || e.date >= r.report.date) r.report = e;
      rows.set(key, r);
    });
    return [...rows.values()].map(r => {
      const last = r.report || r.intake;
      return Object.assign(r, { date: last.date, customer: last.customer || '', model: (r.report && r.report.model) || '', preset: last.preset || '',
        tech: last.tech || '', status: !r.report ? 'waiting' : r.report.readyAt ? 'ready' : r.report.telegram === 'sent' ? 'sent' : 'tested',
        verdict: r.report ? r.report.verdict : null, totalUsd: r.report && r.report.totalUsd ? r.report.totalUsd : null });
    }).filter(r => (!from || r.date >= from) && (!to || r.date <= to) && (!tech || r.tech === tech))
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }

  // ---- 1.8.0 ----
  /** Tests to retest: every result marked fail or warn. */
  const retestIds = results => Object.entries(results || {}).filter(([, r]) => r && (r.status === 'fail' || r.status === 'warn')).map(([id]) => id);

  /** Real battery capacity from a timed discharge. usedWh = energy measured from the discharge rate over time,
      reportedWh = drop of the battery's own "energy left" reading, pctDrop = drop of the battery percent. */
  function realCapacity({ pctDrop, usedWh, reportedWh, designWh } = {}) {
    if (!(pctDrop >= 3) || !(usedWh > 0)) return { error: 'drop' };
    const realWh = usedWh / (pctDrop / 100);
    const ratio = designWh > 0 ? realWh / designWh : null;
    const suspicious = reportedWh > 0 && Math.abs(usedWh - reportedWh) / usedWh > 0.25;
    let status = ratio == null ? null : ratio < 0.6 ? 'fail' : ratio < 0.8 ? 'warn' : 'pass';
    if (suspicious) status = worst(status || 'pass', 'warn');
    return { realWh: Math.round(realWh * 10) / 10, pct: ratio == null ? null : Math.round(ratio * 100), suspicious, status };
  }

  /** Warranty end (ISO) from a report date and a number of days (0 or empty = no warranty). */
  function warrantyUntil(date, days) {
    const d = +days, t = new Date(date).getTime();
    if (!(d > 0) || !Number.isFinite(t)) return null;
    return new Date(t + d * 864e5).toISOString();
  }
  /** Latest report for this computer/customer and whether its warranty is still running at `now`. */
  function warrantyFor(history, { serial, phone } = {}, now = Date.now()) {
    const digits = x => String(x || '').replace(/\D/g, '');
    const ph = digits(phone);
    const hits = (Array.isArray(history) ? history : []).filter(e => e && e.kind !== 'intake' && e.warrantyUntil &&
      ((serial && e.serial === serial) || (ph.length >= 6 && digits(e.phone) === ph)));
    if (!hits.length) return null;
    const last = hits.reduce((a, b) => (String(b.date) > String(a.date) ? b : a));
    return { until: last.warrantyUntil, active: new Date(last.warrantyUntil).getTime() >= now, entry: last };
  }
  /** Warranties ending within `days` from now, soonest first. */
  function warrantiesEnding(history, { days = 7, now = Date.now() } = {}) {
    const end = now + days * 864e5;
    return (Array.isArray(history) ? history : []).filter(e => e && e.kind !== 'intake' && e.warrantyUntil)
      .filter(e => { const t = new Date(e.warrantyUntil).getTime(); return t >= now && t <= end; })
      .sort((a, b) => String(a.warrantyUntil).localeCompare(String(b.warrantyUntil)));
  }

  /** Parts + labour total in USD, and in riel rounded to 100. */
  function money({ parts = [], labour = 0, rate = 4100 } = {}) {
    const n = v => { const x = parseFloat(v); return Number.isFinite(x) && x > 0 ? x : 0; };
    const totalUsd = Math.round((parts.reduce((s, p) => s + n(p.qty || 1) * n(p.usd), 0) + n(labour)) * 100) / 100;
    return { totalUsd, riel: Math.round(totalUsd * n(rate) / 100) * 100 };
  }

  /** CSV text (UTF-8 BOM so Excel shows Khmer). Cells starting with = + - @ get a ' so Excel does not run them. */
  function toCsv(rows) {
    const cell = v => {
      let s = v == null ? '' : String(v);
      const formula = /^[=+\-@]/.test(s);
      if (formula) s = "'" + s;
      return formula || /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  /** What a testing laptop sends to the shop screen: short fields only, no phone or serial. */
  function livePayload(o = {}) {
    const s = (v, n = 60) => String(v == null ? '' : v).slice(0, n);
    const i = v => (Number.isFinite(+v) ? Math.max(0, Math.min(999, Math.round(+v))) : 0);
    return { id: s(o.id, 40), ticket: s(o.ticket, 64), firstName: s(String(o.name || '').trim().split(/\s+/)[0], 40), model: s(o.model), tech: s(o.tech, 40),
      preset: s(o.preset, 20), step: s(o.step, 40), done: i(o.done), total: i(o.total), pass: i(o.pass), warn: i(o.warn), fail: i(o.fail),
      failed: (Array.isArray(o.failed) ? o.failed : []).slice(0, 12).map(x => s(x, 40)), running: !!o.running };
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
        if (d.chargeCheck) r = worst(r, d.chargeCheck === 'none' ? 'fail' : d.chargeCheck === 'slow' ? 'warn' : 'pass');
        const cw = num(d.chargerW);
        if (cw != null && ctx.usualCharger && cw < ctx.usualCharger * 0.75) r = worst(r || 'pass', 'warn');
        if (d.capStatus) r = worst(r || 'pass', d.capStatus);
        return r;
      }
      case 'storage': {
        const paid = num(ctx.paidDisk), size = num(d.size);
        if (paid > 0 && size != null && size < paid * 0.93) return 'fail';
        if (d.diskVerdict) {   // 2.0.0: per-disk SMART verdict already decided; still check read speed
          const rd2 = num(d.read);
          return rd2 != null ? worst(d.diskVerdict, rd2 < 80 || slower(rd2, ctx.usual) ? 'warn' : 'pass') : d.diskVerdict;
        }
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
        const sw = d.swWarn === 'yes' ? 'warn' : null;   // software health can only warn
        if (pr == null) return sw;
        return worst(pr > 0 ? 'fail' : d.activated === 'no' ? 'warn' : 'pass', sw);
      }
      case 'webcam': return d.camCheck ? (d.camCheck === 'ok' ? 'pass' : 'warn') : null;
      case 'cooling': {
        if (d.shutdown) return 'fail';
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
      case 'memory': {
        const paid = num(ctx.paidRam), inst = num(d.installed);
        if (paid > 0 && inst != null && inst < paid * 0.9) return 'fail';
        const e = num(d.errors); return e == null ? null : e > 0 ? 'fail' : 'pass';
      }
      case 'keyboard': {
        if (d.chatter) return 'fail';
        const m = /(\d+)\/(\d+)/.exec(d.pressed || '');
        const r = m && +m[1] >= +m[2] ? 'pass' : null;
        return d.stuck ? 'warn' : r;
      }
      case 'usb': return d.portsSlow != null ? (+d.portsSlow > 0 ? 'warn' : 'pass') : null;
      case 'bluetooth': { const n = num(d.found); return n == null ? null : n > 0 ? 'pass' : null; }
      case 'internet': {
        const n = num(d.speed), w = wifiDbm(d.wifiSignal);
        let r = n == null ? null : n < 5 ? 'warn' : 'pass';
        if (w != null && ctx.shopWifi != null && w <= ctx.shopWifi - 15) r = worst(r || 'pass', 'warn');
        return r;
      }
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

  // ---- 2.0.0: disk SMART (smartctl --json) ----
  const numOrNull = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

  /** One `smartctl -a --json` result -> Disk, or null when there is no device. */
  const gbps = s => { const v = s && s.units_per_second * s.bits_per_unit / 1e9; return v > 0 ? Math.round(v * 10) / 10 : null; };
  /** TB written to the disk in its life. Only from fields with a known unit; null = the disk does not say. */
  function writtenTB(j, nv) {
    let sectors = null; if (nv && nv.data_units_written > 0) sectors = nv.data_units_written * 1000;
    for (const pg of (j.ata_device_statistics || {}).pages || []) for (const r of pg.table || []) if (sectors == null && /^logical sectors written$/i.test(r.name || '') && +r.value > 0) sectors = +r.value;
    if (sectors == null) { const a = ((j.ata_smart_attributes || {}).table || []).find(x => x.id === 241 && /^total_lbas_written$/i.test(x.name || '')); if (a && a.raw && +a.raw.value > 1e6) sectors = +a.raw.value; }
    return sectors == null ? null : Math.round(sectors * 512 / 1e12 * 10) / 10;
  }
  function parseSmartctl(j) {
    if (!j || !j.device) return null;
    const nv = j.nvme_smart_health_information_log || null;
    const attr = id => {
      const a = ((j.ata_smart_attributes || {}).table || []).find(x => x.id === id);
      return a ? numOrNull((a.raw || {}).value) : null;
    };
    let used = nv ? numOrNull(nv.percentage_used) : null;
    if (used == null) {
      for (const pg of (j.ata_device_statistics || {}).pages || []) {
        for (const r of pg.table || []) if (/percentage used endurance/i.test(r.name || '')) used = numOrNull(r.value);
      }
    }
    const type = /nvme/i.test(String(j.device.protocol || '')) ? 'NVMe' : j.rotation_rate === 0 ? 'SSD' : j.rotation_rate > 0 ? 'HDD' : null;
    const first = (...v) => { for (const x of v) { const n = numOrNull(x); if (n != null) return n; } return null; };
    return {
      name: j.device.name || null, model: j.model_name || null, serial: j.serial_number || null, type,
      size: first((j.user_capacity || {}).bytes, j.nvme_total_capacity, (((j.nvme_namespaces || [])[0] || {}).capacity || {}).bytes),
      passed: j.smart_status && typeof j.smart_status.passed === 'boolean' ? j.smart_status.passed : null,
      reallocated: attr(5), pending: attr(197), uncorrectable: attr(198),
      mediaErrors: nv ? numOrNull(nv.media_errors) : null,
      criticalWarning: nv ? numOrNull(nv.critical_warning) : null,
      lifeLeft: used == null ? null : Math.max(0, Math.min(100, 100 - used)),
      hours: first((j.power_on_time || {}).hours, nv && nv.power_on_hours),
      temp: first((j.temperature || {}).current, nv && nv.temperature),
      cycles: first(j.power_cycle_count, nv && nv.power_cycles), writtenTB: writtenTB(j, nv), vendor: (j.nvme_pci_vendor || {}).id || null, firmware: j.firmware_version || null,   // 3.2.0
      linkNow: gbps((j.interface_speed || {}).current), linkMax: gbps((j.interface_speed || {}).max),
      source: 'smartctl'
    };
  }

  /** fail: SMART failed, bad sectors, media errors, critical warning, life <= 10 %. warn: life <= 30 % or hours > 30 000. null: no data. */
  function diskVerdict(d) {
    if (!d) return null;
    const judged = ['passed', 'reallocated', 'pending', 'uncorrectable', 'mediaErrors', 'criticalWarning', 'lifeLeft', 'hours'];
    if (judged.every(k => d[k] == null)) return null;
    const gt0 = v => v != null && v > 0;
    if (d.passed === false || gt0(d.reallocated) || gt0(d.pending) || gt0(d.uncorrectable) || gt0(d.mediaErrors) || gt0(d.criticalWarning)) return 'fail';
    if (d.lifeLeft != null && d.lifeLeft <= 10) return 'fail';
    if ((d.lifeLeft != null && d.lifeLeft <= 30) || (d.hours != null && d.hours > 30000)) return 'warn';
    return 'pass';
  }

  // ---- 2.0.0: software health and system info ----
  /** Windows Security Center productState: 0x1000 = enabled, 0x10 = definitions out of date. */
  function avState(s) {
    if (s == null || s === '') return { on: null, upToDate: null };   // 4.5.3 not told: no judgement
    const n = +s || 0;
    return { on: (n & 0x1000) !== 0, upToDate: (n & 0x10) === 0 };
  }

  /** Software problems only ever give 'warn'. Unknown data (null) gives no reason. */
  function softwareVerdict({ av, lastUpdateDays } = {}) {
    const reasons = [];
    if (Array.isArray(av)) {
      const on = av.filter(a => a && a.on);
      if (!av.length) reasons.push('avNone');
      else if (!on.length) { if (!av.some(a => a && a.on == null)) reasons.push('avOff'); }
      else if (!on.some(a => a.upToDate)) reasons.push('avOld');
    }
    if (lastUpdateDays != null && lastUpdateDays > 90) reasons.push('updOld');
    return { status: reasons.length ? 'warn' : null, reasons };
  }

  function keyType(desc) {
    const s = String(desc || '');
    return /oem/i.test(s) ? 'oem' : /retail/i.test(s) ? 'retail' : /volume/i.test(s) ? 'volume' : null;
  }

  /** '2 of 4 slots · 8 GB + 8 GB · DDR4 3200' (type/speed from the first stick, left out when unknown). */
  function ramSlotsText(layout, totalSlots) {
    const used = (layout || []).filter(m => m && m.size > 0);
    if (!used.length) return null;
    const head = totalSlots ? `${used.length} of ${totalSlots} slots` : `${used.length} slot${used.length === 1 ? '' : 's'}`;
    const sizes = used.map(m => Math.round(m.size / 2 ** 30) + ' GB').join(' + ');
    const kind = [used[0].type, used[0].clockSpeed].filter(v => v && v !== 'Empty').join(' ');
    return [head, sizes, kind].filter(Boolean).join(' · ');
  }

  /** smartctl's exit code is a bitmask, so trust stdout when it is JSON, whatever the exit code. */
  function jsonOut(stdout) {
    const s = String(stdout || '').trim();
    if (!s.startsWith('{')) return null;
    try { return JSON.parse(s); } catch (e) { return null; }
  }

  /** Leave out the technician's USB stick: serial seen as a USB disk by systeminformation, or a USB protocol/bridge. */
  function dropUsbDisks(disks, layout) {
    const usb = new Set((layout || []).filter(l => /usb/i.test(l.interfaceType || '')).map(l => String(l.serialNum || '').trim()).filter(Boolean));
    return (disks || []).filter(d => !/usb/i.test(d.protocol || '') && !(d.serial && usb.has(String(d.serial).trim())));
  }

  /** smartctl is only worth showing if at least one disk gave SMART values (Intel RST / RAID give none). */
  function smartUsable(disks) { return (disks || []).some(d => diskVerdict(d) != null); }

  /** Whole days since an ISO date; null for bad or future dates (wrongly parsed local dates must not warn). */
  function daysSince(iso, now = Date.now()) {
    const ms = iso ? Date.parse(iso) : NaN;
    if (!Number.isFinite(ms) || ms > now + 864e5) return null;
    return Math.max(0, Math.floor((now - ms) / 864e5));
  }

  /** smartctl may not report capacity (Apple SSDs): take it from systeminformation's disk list, by serial then model. */
  function fillSizes(disks, layout) {
    const L2 = (layout || []).filter(l => l && l.size);
    const same = (a, b) => !!a && !!b && String(a).trim() === String(b).trim();
    return (disks || []).map(d => {
      if (d.size != null) return d;
      const m = L2.find(l => same(l.serialNum, d.serial)) || L2.find(l => same(l.name, d.model));
      return m ? Object.assign({}, d, { size: m.size }) : d;
    });
  }

  /** Where USB data lives when the app runs from its unpacked folder (2.1.0+). In order:
      data already in the app folder (2.0.0 zip) -> keep; parent has QF data -> parent; drive root has QF data
      (Extract All one folder deep) -> root; folder named "QF PC Tester" -> parent, unless that is a blocked
      system place (C:\, Program Files). hasData(dir) tells whether QF Reports / QF Data / qf-portable.json is there. */
  function dataDirFor(exeDir, { hasAsar, hasData = () => false, blocked = [] } = {}) {
    const raw = String(exeDir || '');
    const dir = raw.replace(/[\\/]+$/, '') || raw;
    const cut = Math.max(dir.lastIndexOf('\\'), dir.lastIndexOf('/'));
    if (!hasAsar || cut < 0 || /^[A-Za-z]:$/.test(dir)) return exeDir;
    const norm = d => (/^[A-Za-z]:$/.test(d) ? d + '\\' : d || '/');
    const base = dir.slice(cut + 1), parent = norm(dir.slice(0, cut));
    const isBlocked = d => blocked.some(b => b.replace(/[\\/]+$/, '').toLowerCase() === d.replace(/[\\/]+$/, '').toLowerCase());
    if (hasData(exeDir) || hasData(dir)) return exeDir;
    if (hasData(parent)) return parent;
    const drive = /^([A-Za-z]:)[\\/]/.exec(dir);
    if (drive && hasData(drive[1] + '\\')) return drive[1] + '\\';
    if (/^qf pc tester( legacy)?$/.test(base.toLowerCase()) && !isBlocked(parent)) return parent;
    return exeDir;
  }

  /** Disks -> per-disk rows, worst status and the Storage result details. label(verdict) gives the shown word. */
  function diskDetails(list, label) {
    const sum = (...v) => { const n = v.filter(x => x != null); return n.length ? n.reduce((a, b) => a + b, 0) : null; };
    const rows = (list || []).map(d => ({ d, v: diskVerdict(d), bad: sum(d.reallocated, d.pending, d.uncorrectable, d.mediaErrors) }));
    const status = rows.reduce((a, x) => worst(a, x.v), null);
    const pick = (k, f) => { const v = (list || []).map(d => d[k]).filter(x => x != null); return v.length ? f(...v) : null; };
    const details = { diskVerdict: status || '', health: rows.map(x => `${x.d.model || x.d.name || x.d.type}: ${x.v ? label(x.v) : '—'}`).join('; ') };
    const total = (list || []).reduce((a, d) => a + (d.size || 0), 0);
    if (total) details.size = Math.round(total / 1e9) + ' GB';
    const life = pick('lifeLeft', Math.min); if (life != null) details.lifeLeft = life + '%';
    const hours = pick('hours', Math.max); if (hours != null) details.hours = hours + ' h';
    const bad = sum(...rows.map(x => x.bad)); if (bad != null) details.badSectors = String(bad);
    return { rows, status, details };
  }

  // ---- 2.2.0: Windows 7-11 helpers ----
  /** PowerShell output: one line per item, tab-separated fields, mapped by position. */
  function parsePsRows(text, fields) {
    return String(text || '').split(/\r?\n/).filter(l => l.trim()).map(l => {
      const c = l.split('\t'), o = {};
      fields.forEach((f, i) => { o[f] = c[i] == null ? '' : c[i].trim(); });
      return o;
    });
  }

  /** WMI dates: M/d/yyyy (InstalledOn), yyyyMMdd, CIM datetime, or a 16-hex FILETIME. -> ISO or null. */
  function parseWmiDate(v) {
    const s = String(v == null ? '' : v).trim();
    const iso = (y, m, d) => {
      const t = Date.UTC(y, m - 1, d);
      const x = new Date(t);
      return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d && y > 1990 ? x.toISOString() : null;
    };
    let m;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) return iso(+m[3], +m[1], +m[2]);
    if ((m = /^(\d{4})(\d{2})(\d{2})(?:\d{6}\.\d+[+-]\d+)?$/.exec(s))) return iso(+m[1], +m[2], +m[3]);
    if (/^[0-9a-f]{16}$/i.test(s) && typeof BigInt === 'function') {
      const ms = Number(BigInt('0x' + s) / 10000n) - 11644473600000;
      const d = new Date(ms);
      return Number.isFinite(ms) && d.getUTCFullYear() > 1990 && d.getUTCFullYear() < 2100 ? iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()) : null;
    }
    return null;
  }

  /** Windows 7 / 8 / 8.1 (NT 6.1-6.3) need the Legacy build. */
  function legacyWindows(ver) {
    const m = /(\d+)\.(\d+)\.\d+/.exec(String(ver || ''));
    return !!m && m[1] === '6' && ['1', '2', '3'].includes(m[2]);
  }

  /** Try once to restart as Administrator on Windows; --no-elevate marks the relaunched copy. */
  function elevateDecision({ platform, isAdmin, args } = {}) {
    return platform === 'win32' && !isAdmin && !(args || []).includes('--no-elevate') ? 'relaunch' : 'continue';
  }

  return { parsePsRows, parseWmiDate, legacyWindows, elevateDecision, diskDetails, dataDirFor, fillSizes, smartUsable, daysSince, jsonOut, dropUsbDisks, avState, softwareVerdict, keyType, ramSlotsText, parseSmartctl, diskVerdict, overallVerdict, evaluateCooling, evaluateGpu, cleanTemp, formatBytes, compareVersions, judge, worst, presetOf, PRESETS, median, usualFor, selfTestVerdict, cameraCheck, drainEstimate, historyMatch, safeTicketId, ticketPayload, parseTicket, keyWatch, chargeCheck, usbClass, wifiDbm, shopWifi, techStats, dailyRows, retestIds, realCapacity, warrantyUntil, warrantyFor, warrantiesEnding, money, toCsv, livePayload };
});
