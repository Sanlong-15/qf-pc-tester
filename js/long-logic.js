/* 3.4.0: longer tests. Facts (electron/deep/loops, drain, netwatch, msert) -> findings; and this PC against others of the same model in the shop's history. Pure rules (tests/long34.test.js). Adds itself to QFDeep. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(require('./deep-logic.js')); else factory(root.QFDeep); })(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const { F, finish, naResult } = D, med = a => { const s = a.filter(Number.isFinite).slice().sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; }, names = l => l.slice(0, 4).join(', ') + (l.length > 4 ? ' …' : '');
  /** Parts that were gone after some rounds: "name (3x)", most often first. */
  function lost(runs) { const by = {}; runs.forEach(r => [...new Set(r.gone || [])].forEach(n => { by[n] = (by[n] || 0) + 1; })); return Object.keys(by).sort((a, b) => by[b] - by[a]).map(n => ({ name: n, n: by[n] })); }
  const common = (runs, out) => { const l = lost(runs); if (l.length) out.push(F('lpPartGone', l.some(x => x.n >= 2) || runs.length < 12 ? 'problem' : 'warn', { names: names(l.map(x => `${x.name} (${x.n}x)`)) })); const r = runs.filter(x => x.ram != null); if (r.length) out.push(F('lpRamGone', 'problem', { n: r.length, mb: r[0].ram })); };

  function analyzeRestarts(f) {
    if (f.na) return naResult(f.na); const runs = f.runs || [], out = []; if (!runs.length) return naResult(f.why === 'stopped' ? 'stopped' : 'restartNo'); const bad = runs.filter(r => r.cut || (r.starts || 1) > 1), blue = runs.filter(r => r.blue), ev = runs.map((r, i) => `${i + 1}: ${r.sec}s${r.cut ? ' cut' : ''}${r.starts > 1 ? ' starts ' + r.starts : ''}${r.blue ? ' blue' : ''}`).join('; ');
    if (blue.length) out.push(F('rsBlue', 'problem', { n: blue.length, all: runs.length }, ev)); const hang = bad.filter(r => !r.blue); if (hang.length) out.push(F('rsHang', 'problem', { n: hang.length, all: runs.length }, ev));
    common(runs, out); const m = med(runs.map(r => r.sec)), slow = runs.filter(r => !r.cut && !r.blue && r.sec > Math.max(180, m * 3)); if (slow.length) out.push(F('rsSlow', 'warn', { n: slow.length, sec: Math.max(...slow.map(r => r.sec)) }, ev));
    return finish(out, 'rsOk', { n: runs.length, sec: m });
  }
  function analyzeSleeps(f) {
    if (f.na) return naResult(f.na); const runs = f.runs || [], out = []; if (f.died) out.push(F('slDied', 'problem', { n: f.died, all: f.n })); const blue = runs.filter(r => r.blue).length; if (blue) out.push(F('slBlue', 'problem', { n: blue })); common(runs, out);
    const late = runs.filter(r => r.late > 45); if (late.length) out.push(F('slLate', 'warn', { n: late.length, sec: Math.max(...late.map(r => r.late)) })); if (f.refused) out.push(F('slRefused', 'warn', { n: f.refused })); return finish(out, 'slOk', { n: runs.length });
  }

  const hours = s => Math.round(s / 360) / 10;
  function analyzeDrain(f) {
    if (f.na) return naResult(f.na); const used = f.from - f.to, out = []; if (f.end === 'off' && f.to > 15) out.push(F('drEarly', 'problem', { pct: Math.round(f.to) })); if (used < 5 && !out.length) return naResult('drainShort');
    const full = used > 0 ? f.sec / used * 100 : 0, ev = (f.curve || []).filter((x, i, a) => i % Math.max(1, Math.floor(a.length / 20)) === 0).map(x => `${Math.round(x[0] / 60)}m ${Math.round(x[1])}%`).join(', '); if (f.jump >= 8) out.push(F('drJump', f.jump >= 15 ? 'problem' : 'warn', { n: Math.round(f.jump), at: Math.round(f.jumpAt || 0) }));
    if (used >= 15) { if (full < 3600) out.push(F('drShort', 'problem', { h: hours(full) })); else if (full < 7200) out.push(F('drShort', 'warn', { h: hours(full) })); if (f.usedWh && f.designWh && used >= 30) { const pct = Math.round(f.usedWh / used * 100 / f.designWh * 100); if (pct < 60 && pct > 5) out.push(F('drWorn', pct < 40 ? 'problem' : 'warn', { pct })); } }
    out.push(F('drDone', 'ok', { h: hours(f.sec), from: Math.round(f.from), to: Math.round(f.to), full: hours(full) }, ev)); const r = finish(out, null); r.level = out[0].level === 'ok' ? 'ok' : r.level; return r;
  }

  /** Router side, PC side or the line of the internet company? One red finding at most says who. */
  function analyzeNetwatch(f) {
    if (f.na) return naResult(f.na); const out = [], pct = n => Math.round(n / f.sec * 1000) / 10, w = f.wifi || {}, gwSays = f.gwKnown && f.gwLost < f.sec, gl = gwSays ? pct(f.gwLost) : null, il = pct(f.inetLost), wifi = f.kind === 'wifi', ev = `router ${f.gwLost} of ${f.sec} lost, ${f.gwMs} ms; internet ${f.inetLost} of ${f.sec} lost, ${f.inetMs} ms; cuts ${f.cuts} (here ${f.cutsHere}, line ${f.cutsLine}), longest ${f.longest} s; ${f.wifi ? `Wi-Fi ${w.avg} dBm (worst ${w.min}), channel ${w.channel || '?'}${f.near != null ? `, ${f.near} strong neighbours` : ''}; ` : ''}speed ${(f.speeds || []).join(' / ') || '?'} Mbit/s`;
    if (f.inetLost >= f.sec && !gwSays && !(f.speeds || []).length) return finish([F('noNetwork', 'problem', {}, ev)]);
    const pingOff = f.inetLost >= f.sec && (f.speeds || []).length > 0, here = gl != null && (gl >= 2 || f.cutsHere > 0), weak = wifi && w.avg != null && w.avg < -72;   // pingOff: this network blocks ping, so silence proves nothing
    if (here) { const lv = gl >= 10 || f.cutsHere >= 2 ? 'problem' : 'warn'; out.push(F(!wifi ? 'nwCable' : weak ? 'nwWeak' : f.near >= 6 ? 'nwCrowded' : 'nwCard', lv, { pct: gl, dbm: w.avg, near: f.near, ch: w.channel }, ev)); }
    else if (!pingOff && gl != null && (f.cutsLine > 0 || il >= 3)) out.push(F('nwLine', f.cutsLine >= 2 || il >= 10 ? 'problem' : 'warn', { pct: il, n: f.cutsLine, sec: f.longest }, ev)); else if (!pingOff && gl == null && (f.cuts > 0 || il >= 3)) out.push(F('nwUnsure', 'warn', { pct: il, n: f.cuts }, ev));
    if (!here) { if (weak) out.push(F('nwWeakOnly', 'warn', { dbm: w.avg })); else if (wifi && f.near >= 8) out.push(F('nwCrowdedOnly', 'warn', { near: f.near, ch: w.channel })); if (gwSays && f.gwMs > 20) out.push(F('gwSlow', 'warn', { ms: f.gwMs })); }
    if (f.dnsFail) out.push(F('dnsFail', 'problem')); const sp = f.speeds && f.speeds.length ? med(f.speeds) : null; if (sp != null && sp < 5) out.push(F(wifi && w.rate && w.rate < 40 ? 'nwSlowWifi' : 'nwSlowLine', 'warn', { mbps: sp, rate: w.rate }, ev));
    return finish(out, 'nwOk', { min: Math.round(f.sec / 60), gw: f.gwMs == null ? '—' : f.gwMs, inet: f.inetMs == null ? '—' : f.inetMs, mbps: sp == null ? '—' : sp });
  }
  function analyzeMsert(f) {
    if (f.na) return naResult(f.na); const out = [], left = f.found.filter(x => !x.gone).map(x => x.name), gone = f.found.filter(x => x.gone).map(x => x.name); if (left.length) out.push(F('msLeft', 'problem', { n: left.length, names: names(left) })); if (gone.length) out.push(F('msRemoved', 'warn', { n: gone.length, names: names(gone) }));
    if (!f.found.length && !f.clean) out.push(F('msUnnamed', 'warn', { code: f.code })); if (f.restart) out.push(F('msRestart', 'warn')); return finish(out, f.mode === 'full' ? 'msCleanFull' : 'msClean', { min: f.min });
  }

  // ---------- the same model ----------
  /* key: [better when higher, what counts as different]. Measured the same way every time. */
  const METRIC = { cpu: ['up', 0.8], diskRead: ['up', 0.7], diskWrite: ['up', 0.6], gpuFps: ['up', 0.75], maxT: ['down', 10], bootSec: ['down', 1.6], batPct: ['up', 0.7], batHours: ['up', 0.6] };
  const num = v => { const m = /-?\d+(?:\.\d+)?/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[0]) : null; }, raw = r => { try { return JSON.parse((r || {}).detail || 'null') || {}; } catch (e) { return {}; } };
  /** The values of this visit that are remembered with the report. */
  function metrics(results, deep) {
    const R = (id, k) => num((((results || {})[id] || {}).details || {})[k]), d = deep || {}, out = { cpu: R('cpu', 'score'), diskRead: R('storage', 'read'), diskWrite: R('storage', 'write'), gpuFps: R('gpu', 'avgFps') }, heat = raw(d.heat), slow = raw(d.slow), bat = raw(d.battery), dr = raw(d.drain);
    const t = Math.max(num(heat.maxTemp) || 0, ...(Array.isArray(heat.temps) ? heat.temps.map(x => num(x) || 0) : [])); if (t > 30 && t < 120) out.maxT = Math.round(t); if (num(slow.bootSec) > 0) out.bootSec = num(slow.bootSec); if (num(bat.design) > 0 && num(bat.full) > 0) out.batPct = Math.min(100, Math.round(bat.full / bat.design * 100)); if (dr.from - dr.to >= 15) out.batHours = Math.round(dr.sec / (dr.from - dr.to) * 100 / 360) / 10;
    Object.keys(out).forEach(k => { if (!Number.isFinite(out[k])) delete out[k]; }); return out;
  }
  const plain = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(), NOMODEL = /^$|^(to be filled by o e m|system product name|default string|all series|desktop|laptop|unknown|o e m|not applicable|system manufacturer system product name)/;
  /** Other PCs of this model: the newest values of each serial number, never this PC itself. */
  function peers(history, me) { const m = plain(me.model); if (NOMODEL.test(m)) return []; const by = new Map(); (history || []).forEach((e, i) => { if (!e || !e.scores || plain(e.model) !== m || (me.serial && e.serial === me.serial) || (me.ticket && e.ticket === me.ticket)) return; by.set(e.serial || e.ticket || i, Object.assign({}, (by.get(e.serial || e.ticket || i) || {}), e.scores)); }); return [...by.values()]; }
  function analyzeModels(f) {
    if (f.na) return naResult(f.na); const l = peers(f.history, f), out = [], list = []; if (l.length < 2) return naResult(NOMODEL.test(plain(f.model)) ? 'noModel' : 'fewModels');
    for (const k of Object.keys(METRIC)) { const v = f.now[k], o = l.map(x => x[k]).filter(Number.isFinite); if (v == null || o.length < 2) continue; const u = med(o), [dir, lim] = METRIC[k], bad = k === 'maxT' ? v > u + lim : dir === 'up' ? v < u * lim : v > u * lim && v - u > 15; if (!(u > 0)) continue; if (bad) out.push(F('md_' + k, 'warn', { v, u, n: o.length })); list.push({ name: 'mdn_' + k, text: true, level: bad ? 'warn' : 'ok', note: 'mdRow', vars: { v, u, pcs: o.length } }); }
    if (!list.length) return naResult('fewModels'); return Object.assign(finish(out, 'mdOk', { n: l.length, k: list.length }), { list });
  }
  Object.assign(D, { analyzeRestarts, analyzeSleeps, analyzeDrain, analyzeNetwatch, analyzeMsert, analyzeModels, metrics, peers }); return D;
});
