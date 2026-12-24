/* 2.3.0 Deep diagnose: pure analysers. Each takes the facts a collector read (electron/deep/collect.js) and returns
   { level: 'ok'|'warn'|'problem'|'na', na?, findings: [{ code, level, vars, evidence }] }, worst finding first.
   Text for each code lives in i18n as dp_<code> (title) and dpa_<code> (advice). Thresholds: docs/superpowers/specs/2026-12-12-v2.3.0-design.md */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QFDeep = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // software areas first, then hardware (owner added drivers, net, gpu, heat on 12 Dec 2026)
  const AREAS = ['crashes', 'sysfiles', 'security', 'secsetup', 'slow', 'boot', 'diskuse', 'drivers', 'net', 'hw', 'disk', 'ram', 'battery', 'gpu', 'heat', 'devices', 'programs', 'surface', 'parts', 'timeline', 'cores', 'apps', 'autostart', 'winparts', 'logs', 'genuine', 'board', 'gpu3d', 'diskwrite', 'capacity', 'burn', 'netwatch', 'msert', 'restarts', 'sleeps', 'drain', 'models'];   // 2.7: 21, 3.1: 25, 3.2: 31, 3.4: 37
  const LONG = ['disk', 'ram', 'heat', 'cores', 'gpu3d', 'diskwrite', 'capacity', 'burn', 'netwatch', 'msert', 'restarts', 'sleeps', 'drain', 'models'];   // optional long tests, not part of Run all's 10 minutes; models follows the other results by itself
  const RANK = { ok: 0, na: 0, warn: 1, problem: 2 };
  const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
  const len = a => (Array.isArray(a) ? a.length : 0);
  const F = (code, level, vars, evidence) => ({ code, level, vars: vars || {}, evidence: evidence || '' });

  function finish(findings, okCode, okVars) {
    findings.sort((a, b) => RANK[b.level] - RANK[a.level]);
    const top = findings.length ? findings[0].level : 'ok';
    if (top === 'ok' && okCode && !findings.length) findings.push(F(okCode, 'ok', okVars));
    return { level: top === 'na' ? 'ok' : top, findings };
  }
  const naResult = na => ({ level: 'na', na, findings: [] });

  // ---- stop codes ----
  const STOP = {
    ram: [0x1A, 0x50, 0x4E], disk: [0x7A, 0x77, 0xF4], driver: [0xD1, 0x3B, 0x7E, 0x116],
    hardware: [0x124], power: [0x9F], sysfiles: [0xEF]
  };
  function stopNum(code) {
    if (typeof code === 'number') return code;
    const s = String(code == null ? '' : code).trim();
    if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);
    if (/^\d+$/.test(s)) return +s;
    return null;
  }
  function stopCause(code) {
    const n = stopNum(code);
    if (n == null) return null;
    for (const k of Object.keys(STOP)) if (STOP[k].includes(n)) return k;
    return null;
  }
  const hex = code => { const n = stopNum(code); return n == null ? String(code) : '0x' + n.toString(16).toUpperCase(); };

  // ---- 2.7.0: who caused a crash (crash files read by electron/deep/crash.js) ----
  const AV_FILTER = /antivir|anti-?virus|anti-?malware|security|kaspersky|symantec|norton|mcafee|eset|avast|avg |bitdefender|trend micro|sophos|malwarebytes|360/i;
  /** The first suspect that is not part of Windows. A file we know nothing about counts only when Windows or the fault address names it;
      an antivirus filter sits on nearly every stack, so being there proves nothing. */
  function blame(dump, info) {
    for (const s of (dump && dump.suspects) || []) {
      const i = (info || {})[String(s.name).toLowerCase()], company = (i && i.company) || '';
      if (/microsoft/i.test(company)) continue;
      if (s.from === 'stack' && (!company || AV_FILTER.test(company + ' ' + (i.desc || '')))) continue;
      return s;
    }
    return null;
  }
  /** Drivers blamed by the crash files, most often first: [{ name, n }]. */
  function crashDrivers(f) {
    const by = {};
    ((f && f.dumps) || []).forEach(d => { const b = blame(d, f.drivers); if (b) { const k = b.name.toLowerCase(); (by[k] = by[k] || { name: b.name, n: 0 }).n++; } });
    return Object.values(by).sort((a, b) => b.n - a.n);
  }
  function crashFileFindings(f) {
    const dumps = f.dumps || [], list = crashDrivers(f), top = list[0], total = dumps.length;
    const vars = x => { const i = (f.drivers || {})[x.name.toLowerCase()] || {}; return { name: x.name, desc: [i.desc || i.company || '?', i.year].filter(Boolean).join(', '), n: x.n, total }; };
    const ev = dumps.map(d => `${d.date} ${hex(d.code)} ${(d.suspects || []).map(s => s.name + '/' + s.from).join(' ')}`).join('; ');
    if (top && top.n >= 2) return [F('crashDriver', 'problem', vars(top), ev)];
    const kinds = new Set(dumps.map(d => { const b = blame(d, f.drivers); return b ? b.name.toLowerCase() : hex(d.code); }));
    if (total >= 3 && kinds.size >= 3) return [F('crashMixed', 'warn', { n: total, kinds: kinds.size }, ev)];
    return top ? [F('crashDriverOnce', 'warn', vars(top), ev)] : [];
  }

  // ---- 1. crashes & blue screens ----
  function analyzeCrashes(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    const bc = f.bugchecks || [], dumps = f.minidumps || [], panics = f.panics || [];
    const n = Math.max(len(bc), len(dumps)) + len(panics);
    if (n) {
      const counts = {};
      bc.forEach(b => { const h = hex(b.code); counts[h] = (counts[h] || 0) + 1; });
      const top = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || null;
      const cause = top ? stopCause(top) : null;
      const ev = bc.map(b => `${String(b.date).slice(0, 10)} ${hex(b.code)}`)
        .concat(!bc.length ? dumps.map(d => String(d).slice(0, 10) + ' minidump') : [])
        .concat(panics.map(p => `${String(p.date).slice(0, 10)} panic${p.reason ? ': ' + p.reason : ''}`)).slice(0, 8).join('; ');
      out.push(F(n >= 2 ? 'bsodMany' : 'bsodOne', n >= 2 ? 'problem' : 'warn', { n, code: top || '', cause: cause || '' }, ev));
    }
    out.push(...crashFileFindings(f));   // 2.7.0
    const pl = Math.max(len(f.powerLoss), len(f.unexpected));
    if (pl) out.push(F(pl >= 3 ? 'powerLossMany' : 'powerLoss', pl >= 3 ? 'problem' : 'warn', { n: pl },
      (f.powerLoss || f.unexpected || []).slice(0, 8).map(d => String(d).slice(0, 10)).join('; ')));
    (f.appCrashes || []).filter(a => num(a.count) >= 5).sort((a, b) => b.count - a.count).slice(0, 3)
      .forEach(a => out.push(F('appCrash', 'warn', { app: a.app, n: a.count })));
    return finish(out, 'crashNone');
  }

  /** Windows crash rows -> facts. A 6008 "unexpected shutdown" on the day of a blue screen is that blue screen, not a power loss. */
  function crashFacts(rows) {
    const of = k => (rows || []).filter(x => x.k === k);
    const bsodDays = new Set(of('B').map(x => x.date));
    const apps = {};
    of('A').forEach(x => { const a = String(x.v || '?').toLowerCase(); apps[a] = (apps[a] || 0) + 1; });
    return {
      bugchecks: of('B').map(x => ({ date: x.date, code: String(x.v || '').trim().split(/\s+/)[0] || '' })),
      powerLoss: of('P').map(x => x.date), unexpected: of('U').map(x => x.date).filter(d => !bsodDays.has(d)),
      minidumps: of('M').map(x => x.date), appCrashes: Object.keys(apps).map(app => ({ app, count: apps[app] }))
    };
  }

  // ---- 2. system files ----
  function analyzeSysFiles(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    const sfc = f.sfc || null, dism = f.dism || null;
    const checked = [sfc && !sfc.na, dism && !dism.na, f.sip != null, f.verify != null, f.sealed != null].some(Boolean);
    if (!checked) return naResult((sfc && sfc.na) || (dism && dism.na) || 'unknown');
    if (sfc && sfc.violations) out.push(F('sfcViolations', 'problem'));
    if (sfc && sfc.incomplete) out.push(F('sfcIncomplete', 'warn'));
    if (dism && dism.state === 'notRepairable') out.push(F('dismBroken', 'problem'));
    if (dism && dism.state === 'repairable') out.push(F('dismRepairable', 'warn'));
    if (f.sip === 'off') out.push(F('sipOff', 'problem'));
    if (f.verify === 'fail') out.push(F('verifyFail', 'problem', {}, f.verifyText || ''));
    if (f.sealed === false) out.push(F('sealBroken', 'warn'));
    if ((sfc && sfc.na) || (dism && dism.na)) out.push(F('sysPartial', 'na', { reason: (sfc && sfc.na) || dism.na }));
    return finish(out, 'sysOk');
  }

  // ---- 3. viruses & suspicious programs ----
  const ADWARE = /wave ?browser|wavesor|onelaunch|segurazo|santivirus|bytefence|pc ?accelerate|web ?companion|search ?protect|conduit|mindspark|reimage/i;
  const SUSP_PATH = /\\(temp|downloads)\\|\\appdata\\local\\temp\\|\$recycle\.bin|^\/tmp\/|^\/private\/tmp\/|\/downloads\//i;
  const PUBLIC_DNS = ['8.8.8.8', '8.8.4.4', '1.1.1.1', '1.0.0.1', '9.9.9.9', '149.112.112.112', '208.67.222.222', '208.67.220.220',
    '2001:4860:4860::8888', '2001:4860:4860::8844', '2606:4700:4700::1111', '2606:4700:4700::1001'];
  const privateIp = ip => /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|fe80:|fd|fc|::1$)/i.test(ip);
  function analyzeSecurity(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    const home = f.home || '';
    const d = f.defender || {};
    if (d.scan && num(d.scan.found) > 0) out.push(F('scanFound', 'problem', { n: d.scan.found }, (d.scan.names || []).join('; ')));
    if (len(d.active)) out.push(F('threatActive', 'problem', { n: d.active.length }, d.active.join('; ')));
    const seenAd = new Set();
    for (const p of (f.procs || []).concat((f.startup || []).map(s => ({ name: s.name, path: s.cmd, company: '' })))) {
      const hay = `${p.name} ${p.path} ${p.company}`;
      if (ADWARE.test(hay) && !seenAd.has(p.name)) { seenAd.add(p.name); out.push(F('adware', 'problem', { name: p.name }, shortenPath(p.path, home))); }
    }
    for (const p of f.procs || []) {
      if (SUSP_PATH.test(p.path || '') && !String(p.company || '').trim() && !seenAd.has(p.name))
        out.push(F('suspProc', 'warn', { name: p.name }, shortenPath(p.path, home)));
    }
    for (const s of f.startup || []) {
      if (SUSP_PATH.test(s.cmd || '') && !seenAd.has(s.name)) out.push(F('suspStartup', 'warn', { name: s.name }, shortenPath(s.cmd, home)));
    }
    if (f.proxy && f.proxy.on) out.push(F('proxyOn', 'warn', { server: f.proxy.server || '' }));
    // Only names sent to another computer are hijack signs; pointing at this PC (127.x, ::1, 0.0.0.0) is dev work or ad blocking.
    const hosts = (f.hosts || []).map(l => String(l).trim()).filter(l => l && !l.startsWith('#'))
      .filter(l => !/^(127\.\d+\.\d+\.\d+|::1?|0\.0\.0\.0|255\.255\.255\.255|fe80::1%lo0)\s/i.test(l));
    if (hosts.length) out.push(F('hostsEdited', 'warn', { n: hosts.length }, hosts.slice(0, 5).join('; ')));
    // Only DNS typed in by hand (what DNS-changing malware does). DNS from the router / internet provider is normal.
    const odd = (f.dnsStatic || []).filter(ip => ip && ip !== f.gateway && !privateIp(ip) && !PUBLIC_DNS.includes(ip));
    if (odd.length) out.push(F('dnsOdd', 'warn', { dns: odd.join(', ') }));
    if (len(d.removed)) out.push(F('threatRemoved', 'warn', { n: d.removed.length }, d.removed.join('; ')));
    if (f.xprotect && num(f.xprotect.days) > 60) out.push(F('xprotectOld', 'warn', { days: f.xprotect.days }));
    if (d.na) out.push(F('defenderNa', 'na', { reason: d.na }));
    return finish(out, 'secOk');
  }

  // ---- 4. slowness ----
  function analyzeSlowness(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    const fp = num(f.freePct), fg = num(f.freeGB);
    if ((fp != null && fp < 5) || (fg != null && fg < 5)) out.push(F('diskFull', 'problem', { pct: fp, gb: fg }));
    else if (fp != null && fp < 15) out.push(F('diskLow', 'warn', { pct: fp, gb: fg }));
    if (num(f.startupCount) >= 15) out.push(F('startupMany', 'warn', { n: f.startupCount }));
    // Work the tester itself causes (virus scan, system file check, its own PowerShell) is not the customer's slowness.
    const TESTER = /^(msmpeng|mpcmdrun|tiworker|trustedinstaller|sfc|powershell|wmiprvse|smartctl|qf pc tester.*)(\.exe)?(#\d+)?$/i;
    const c0 = (f.topCpu || []).filter(p => !TESTER.test(String(p.name || '')))[0];
    if (c0 && num(c0.pct) >= 50) out.push(F('cpuHog', 'warn', { name: c0.name, pct: Math.round(c0.pct) }));
    if (num(f.ramUsedPct) >= 85) out.push(F('ramHigh', 'warn', { pct: Math.round(f.ramUsedPct), top: ((f.topRam || []).filter(p => !TESTER.test(String(p.name || '')))[0] || {}).name || '' }));
    if (num(f.uptimeDays) > 14) out.push(F('uptime', 'warn', { days: Math.round(f.uptimeDays) }));
    if (num(f.bootSec) > 120) out.push(F('bootSlow', 'warn', { sec: Math.round(f.bootSec) }));
    if (num(f.wuFailures) >= 3) out.push(F('wuFail', 'warn', { n: f.wuFailures }));
    if (len(f.oldDrivers)) out.push(F('driversOld', 'warn', { n: f.oldDrivers.length }, f.oldDrivers.slice(0, 5).map(d => `${d.name} (${d.year})`).join('; ')));
    if (f.powerSaver) out.push(F('powerSaver', 'warn'));
    if (num(f.swapGB) > 4) out.push(F('swapHigh', 'warn', { gb: Math.round(f.swapGB * 10) / 10 }));
    if (f.memPressure === 'critical') out.push(F('memPressure', 'warn'));
    const ev = (f.topCpu || []).slice(0, 5).map(p => `${p.name} ${Math.round(p.pct)}%`).join(', ');
    return finish(out, 'slowOk', {}, ev);
  }

  // ---- 5. hardware error logs ----
  function analyzeHwErrors(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    const n = k => num(f[k]) || 0;
    if (n('wheaFatal') > 0) out.push(F('wheaFatal', 'problem', { n: n('wheaFatal') }));
    if (n('thermalShutdown') > 0) out.push(F('thermalShutdown', 'problem', { n: n('thermalShutdown') }));
    if (n('diskErr') > 0) out.push(F('diskErr', n('diskErr') >= 3 ? 'problem' : 'warn', { n: n('diskErr') }));
    if (n('gpuReset') > 0) out.push(F('gpuReset', n('gpuReset') >= 3 ? 'problem' : 'warn', { n: n('gpuReset') }));
    if (n('wheaCorrected') > 0) out.push(F('wheaCorrected', 'warn', { n: n('wheaCorrected') }));
    for (const k of ['wheaCpu', 'wheaMem', 'wheaPcie']) if (n(k) > 0) out.push(F(k, 'warn', { n: n(k) }));   // 2.7.0: which part reported it
    if (n('throttle') > 0) out.push(F('throttle', 'warn', { n: n('throttle') }));
    if (n('ntfs') > 0) out.push(F('ntfs', 'warn', { n: n('ntfs') }));
    if (n('usbFail') >= 3) out.push(F('usbFail', 'warn', { n: n('usbFail') }));
    return finish(out, 'hwOk');
  }

  /** Windows hardware-error rows -> counts. Disk errors on USB disks are left out; throttling counts days, USB problems count devices. */
  function hwFacts(rows) {
    const of = k => (rows || []).filter(x => x.k === k);
    const usb = new Set(of('usbdisk').map(x => String(x.v)));
    const whea = (...ids) => of('wheaFatal').concat(of('wheaCorrected')).filter(x => ids.includes(+x.v)).length;
    const diskNo = v => { const m = /Harddisk(\d+)|Disk (\d+)/i.exec(String(v || '')); return m ? (m[1] || m[2]) : null; };
    return {
      wheaFatal: of('wheaFatal').length, wheaCorrected: of('wheaCorrected').length,
      wheaCpu: whea(18, 19), wheaMem: whea(46, 47), wheaPcie: whea(16, 17),   // event ids of WHEA-Logger
      diskErr: of('diskErr').filter(x => !usb.has(diskNo(x.v))).length + of('ctrlErr').length,
      ntfs: of('ntfs').length, gpuReset: of('gpuReset').length,
      throttle: new Set(of('throttle').map(x => x.v)).size, usbFail: new Set(of('usbFail').map(x => String(x.v)).filter(v => /^USB\\/i.test(v))).size, thermalShutdown: 0
    };
  }

  // ---- 6. full disk scan ----
  /** smartctl -j -c -l selftest output -> current self-test state. */
  function parseSelfTest(j) {
    j = j || {};
    const none = { status: 'none', remainingPct: null, lba: null };
    const nv = j.nvme_self_test_log;
    if (nv) {
      const op = nv.current_self_test_operation && nv.current_self_test_operation.value;
      if (op) return { status: 'running', remainingPct: 100 - (num(nv.current_self_test_completion_percent) || 0), lba: null };
      const e = (nv.table || [])[0];
      if (!e) return none;
      const r = e.self_test_result && e.self_test_result.value;
      if (r === 0) return { status: 'passed', remainingPct: null, lba: null };
      if ([1, 2, 3].includes(r)) return { status: 'aborted', remainingPct: null, lba: null };
      return { status: 'failed', remainingPct: null, lba: num(e.lba) };
    }
    const st = j.ata_smart_data && j.ata_smart_data.self_test && j.ata_smart_data.self_test.status;
    if (st && (st.value >> 4) === 15) return { status: 'running', remainingPct: num(st.remaining_percent) != null ? st.remaining_percent : (st.value & 15) * 10, lba: null };
    const e = j.ata_smart_self_test_log && j.ata_smart_self_test_log.standard && (j.ata_smart_self_test_log.standard.table || [])[0];
    if (!e || !e.status) return none;
    const hi = e.status.value >> 4;
    if (e.status.passed) return { status: 'passed', remainingPct: null, lba: null };
    if (hi === 1 || hi === 2) return { status: 'aborted', remainingPct: null, lba: null };
    return { status: 'failed', remainingPct: null, lba: num(e.lba) };
  }
  function analyzeDiskScan(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    const done = (f.disks || []).filter(d => ['passed', 'failed', 'aborted'].includes(d.status));
    if (!done.length) return naResult((f.disks || []).map(d => d.na).find(Boolean) || 'notRun');
    for (const d of done) {
      if (d.status === 'failed') out.push(F('selfTestFail', 'problem', { name: d.name, lba: d.lba == null ? '' : d.lba }));
      if (num(d.unreadable) > 0) out.push(F('readErrors', 'problem', { name: d.name, n: d.unreadable }));
      if (d.status === 'aborted') out.push(F('selfTestAborted', 'warn', { name: d.name }));
      if (num(d.slowAreas) > 0) out.push(F('slowAreas', 'warn', { name: d.name, n: d.slowAreas }));
      if (d.status === 'passed' && !(num(d.unreadable) > 0) && !(num(d.slowAreas) > 0)) out.push(F('selfTestOk', 'ok', { name: d.name }));
    }
    return finish(out);
  }

  // ---- 7. deep RAM test ----
  function analyzeRam(f) {
    if (f.na) return naResult(f.na);
    const pct = num(f.totalMB) ? Math.round((num(f.testedMB) || 0) / f.totalMB * 100) : null;
    const vars = { tested: Math.round((num(f.testedMB) || 0) / 1024 * 10) / 10, total: Math.round((num(f.totalMB) || 0) / 1024 * 10) / 10, pct, passes: num(f.passes) || 0 };
    if (num(f.errors) > 0) return finish([F('ramErrors', 'problem', Object.assign({ n: f.errors }, vars))]);
    if (!(num(f.passes) >= 1)) return naResult('notRun');
    if (!(num(f.testedMB) > 0)) return naResult('lowFree');   // 4.5.3 no memory was free: nothing was tested
    return finish([F('ramOk', 'ok', vars)]);
  }

  // ---- 8. battery & power ----
  /** powercfg /batteryreport /xml: current capacities and the weekly capacity history. */
  function parseBatteryReportXml(xml) {
    const s = String(xml || '');
    const bat = (/<Battery>([\s\S]*?)<\/Battery>/i.exec(s) || [])[1] || '';
    const tag = n => { const m = new RegExp('<' + n + '>\\s*(\\d+)\\s*</' + n + '>', 'i').exec(bat); return m ? +m[1] : null; };
    const history = [];
    const re = /<HistoryEntry\b([^>]*)\/?>/gi;
    let m;
    while ((m = re.exec(s))) {
      const at = n => { const x = new RegExp('\\b' + n + '="([^"]*)"', 'i').exec(m[1]); return x ? x[1] : null; };
      const full = num(at('FullChargeCapacity')), design = num(at('DesignCapacity'));
      if (full != null) history.push({ start: String(at('StartDate') || at('LocalStartDate') || '').slice(0, 10), full, design });
    }
    return { design: tag('DesignCapacity'), full: tag('FullChargeCapacity'), cycles: tag('CycleCount'), history };
  }
  function analyzeBattery(f) {
    if (f.na) return naResult(f.na);
    if (f.hasBattery === false) return naResult('noBattery');
    if (f.design == null && f.full == null && f.cycles == null && !f.condition) return naResult('noData');   // e.g. no battery report on Windows 7
    const out = [];
    const design = num(f.design), full = num(f.full);
    const health = design && full ? Math.round(full / design * 100) : null;
    if (health != null && health < 50) out.push(F('batWorn', 'problem', { pct: health }));
    else if (health != null && health < 80) out.push(F('batWearing', 'warn', { pct: health }));
    if (num(f.cycles) != null && num(f.ratedCycles) && f.cycles > f.ratedCycles) out.push(F('batCycles', 'problem', { n: f.cycles, max: f.ratedCycles }));
    if (/service|replace/i.test(f.condition || '')) out.push(F('batService', 'problem', { cond: f.condition }));
    if (num(f.diedAtPct) > 10) out.push(F('batDiesEarly', 'problem', { pct: f.diedAtPct }));
    const h = (f.history || []).filter(x => x.start && num(x.full) != null);
    if (h.length >= 2) {
      const a = h[0], b = h[h.length - 1];
      const months = (Date.parse(b.start) - Date.parse(a.start)) / (30 * 864e5);
      const base = num(a.design) || design;
      if (months >= 1 && base) {
        const rate = (a.full - b.full) / base * 100 / months;
        if (rate > 2) out.push(F('batFastWear', 'warn', { rate: Math.round(rate * 10) / 10 }, `${a.start} ${a.full} → ${b.start} ${b.full}`));
      }
    }
    if (num(f.drainW) > 15) out.push(F('batDrain', 'warn', { w: Math.round(f.drainW) }));
    if (num(f.sleepFails) >= 3) out.push(F('sleepFails', 'warn', { n: f.sleepFails }));
    if (num(f.powerLossOnBattery) >= 1) out.push(F('batSuddenOff', 'warn', { n: f.powerLossOnBattery }));
    if (!out.length && health == null) return finish([F('batCond', 'ok', { cond: f.condition || '—', cycles: num(f.cycles) })]);
    return finish(out, 'batOk', { pct: health, cycles: num(f.cycles) });
  }

  // ---- 9. network ----
  /** ping output -> replies and average ms. Reply lines carry TTL in every language; the summary lines do not. */
  function parsePing(text, sent) {
    const replies = String(text || '').split(/\r?\n/).filter(l => /ttl/i.test(l));   // a reply, whatever the language
    const times = replies.map(l => { const m = /[=<]\s?(\d+(?:[.,]\d+)?)\s?(ms|мс|毫秒)/i.exec(l); return m ? (/<\s?\d/.test(m[0]) ? +m[1].replace(',', '.') / 2 : +m[1].replace(',', '.')) : null; })
      .filter(v => v != null);
    const sorted = times.slice().sort((a, b) => a - b);
    return { sent, got: replies.length, avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null,
      medMs: sorted.length ? Math.round(sorted[Math.floor((sorted.length - 1) / 2)]) : null };   // the middle time: a few spikes do not count
  }
  const lossPct = p => (p && p.sent ? Math.round((p.sent - p.got) / p.sent * 100) : null);
  function analyzeNetwork(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    const inet = f.webOk && (f.inet || {}).got === 0 ? {} : f.inet || {};   // websites answer: ping is blocked or was lost for a moment
    if (inet.sent && inet.got === 0 && (!f.gw || f.gw.got === 0)) return finish([F('noNetwork', 'problem')]);
    const gw = f.gw && f.gw.got === 0 && (inet.got > 0 || f.webOk) ? null : f.gw;   // many routers ignore ping while the internet works
    const gl = lossPct(gw), il = lossPct(inet);
    if (gl != null && gl >= 5) out.push(F('gwLoss', gl >= 20 ? 'problem' : 'warn', { pct: gl }));
    if (il != null && il >= 5) out.push(F('netLoss', il >= 20 ? 'problem' : 'warn', { pct: il }));
    const ms = p => (p && p.medMs != null ? p.medMs : p && p.avgMs);   // middle ping time when known
    if (gw && num(ms(gw)) > 20) out.push(F('gwSlow', 'warn', { ms: ms(gw) }));
    if (num(ms(inet)) > 150) out.push(F('netSlow', 'warn', { ms: ms(inet) }));
    if (f.dnsFail) out.push(F('dnsFail', 'problem'));
    else if (num(f.dnsMs) > 300) out.push(F('dnsSlow', 'warn', { ms: Math.round(f.dnsMs) }));
    if (num(f.wifiDbm) != null && f.wifiDbm < -75) out.push(F('wifiWeak', 'warn', { dbm: f.wifiDbm }));
    // 10 Mb/s is always a cable/port fault; 100 Mb/s only on a gigabit adapter (many laptops and shop switches are 100 Mb/s by design)
    (f.wired || []).filter(w => num(w.speed) === 10 || (num(w.speed) === 100 && /gigabit|gbe|\b1000\b|2\.5g|i21\d|i22[56]|killer|8111|8168|rtl8153/i.test(w.name || '')))
      .forEach(w => out.push(F('linkSlow', 'warn', { name: w.name, speed: w.speed })));
    if (num(f.wifiDrops) >= 10) out.push(F('wifiDrops', 'warn', { n: f.wifiDrops }));
    if (num(f.adapterResets) >= 3) out.push(F('adapterResets', 'warn', { n: f.adapterResets }));
    return finish(out, 'netOk', { gw: gw && ms(gw) != null ? ms(gw) : '—', inet: ms(inet) != null ? ms(inet) : '—' });
  }

  // ---- 10. graphics ----
  function analyzeGpu(f) {
    if (f.na) return naResult(f.na);
    const v = f.vram || {};
    if (v.na && f.tdr == null) return naResult(v.na);
    const out = [];
    if (!v.na && num(v.errors) > 0) out.push(F('vramErrors', 'problem', { n: v.errors, mb: v.testedMB }));
    if (num(f.tdr) >= 3) out.push(F('tdrMany', 'problem', { n: f.tdr }));
    else if (num(f.tdr) >= 1) out.push(F('tdr', 'warn', { n: f.tdr }));
    const r = finish(out, v.na ? 'gpuNoCrash' : 'gpuOk', { mb: num(v.testedMB) || 0 });
    if (v.na) r.na = v.na;   // memory test did not run / stopped: shown on the card, never a fault
    return r;
  }
  /** Graphics-memory test pattern over RGBA bytes (texture `layer`). */
  /** Graphics driver crash days: Display 4101 and WER LiveKernelEvent for one crash count once; one per day. */
  function gpuCrashDays(rows) { return new Set((rows || []).filter(x => x.k === 'd4101' || x.k === 'wer').map(x => x.v)).size; }
  function vramByte(i, seed, layer) { return ((Math.imul(i + layer * 977, 2654435761) >>> 24) ^ seed) & 255; }
  function fillVram(u8, seed, layer) { for (let i = 0; i < u8.length; i++) u8[i] = vramByte(i, seed, layer); }
  function checkVram(u8, seed, layer) { let e = 0; for (let i = 0; i < u8.length; i++) if (u8[i] !== vramByte(i, seed, layer)) e++; return e; }

  // ---- 11. heat over time ----
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  function analyzeHeat(f) {
    if (f.na) return naResult(f.na);
    if (f.clash) return naResult('clash');   // another test loaded the CPU meanwhile: the slowdown says nothing
    const raw = f.perf || [];
    const times = Array.isArray(f.times) && f.times.length === raw.length ? f.times : raw.map((_, i) => (i + 1) * 5);
    const pts = raw.map((p, i) => ({ p, t: times[i] })).filter(x => Number.isFinite(x.p));
    if (pts.length < 10) return naResult('notRun');
    // Seconds, not sample counts (slow PCs sample less often). The first minute is turbo boost, which every laptop leaves normally.
    if (pts[pts.length - 1].t < 180) return naResult('tooShort');
    const after = pts.filter(x => x.t > 60).map(x => x.p);
    const base = mean(after.slice(0, Math.max(1, Math.round(after.length * 0.1))));
    const end = mean(after.slice(-Math.max(1, Math.round(after.length * 0.25))));
    const drop = base > 0 ? Math.max(0, Math.round((base - end) / base * 100)) : 0;
    const temps = (f.temps || []).filter(t => Number.isFinite(t) && t > 0), gpu = (f.gpuTemps || []).filter(t => Number.isFinite(t) && t > 0);
    const maxT = temps.length ? Math.max(...temps) : null, maxG = gpu.length ? Math.max(...gpu) : null;
    const out = [];
    if (maxT != null && maxT >= 90) out.push(F(maxT >= 95 ? 'heatHot' : 'heatWarm', maxT >= 95 ? 'problem' : 'warn', { t: maxT }));
    if (drop > 10) out.push(F(drop > 25 ? 'heatThrottle' : 'heatThrottleMild', drop > 25 ? 'problem' : 'warn', { pct: drop }));
    if (maxG != null && maxG >= 88) out.push(F(maxG >= 95 ? 'gpuHot' : 'gpuWarm', maxG >= 95 ? 'problem' : 'warn', { t: maxG }));
    return finish(out, maxT == null ? 'heatOkNoTemp' : 'heatOk', { max: maxT == null ? '—' : maxT, drop, minutes: num(f.minutes) || '' });
  }

  // ---- 12. drivers & BIOS age ----
  function analyzeDrivers(f) {
    if (f.na) return naResult(f.na);
    const nowY = new Date(f.now || Date.now()).getUTCFullYear();
    if (!len(f.drivers) && f.biosYear == null && f.macUpdates == null) return naResult('notRun');
    const out = [];
    // Only drivers a customer would update; years before 2000 are placeholder dates (Intel INFs use 1968);
    // on Windows 7/8 old drivers are expected (no newer ones exist), so nothing is said.
    const CLASSES = /^(display|net|media|hdc|scsiadapter|bluetooth|camera|image|biometric|usb)$/i;
    const old = f.legacyOs ? [] : (f.drivers || []).filter(d => num(d.year) >= 2000 && d.year <= nowY - 5 && CLASSES.test(d.cls || '') && !/microsoft/i.test(d.provider || ''));
    if (old.length) out.push(F('driversOldAll', 'warn', { n: old.length }, old.slice(0, 10).map(d => `${d.name} (${d.year})`).join('; ')));
    if (num(f.biosYear) && f.biosYear <= nowY - 5) out.push(F('biosOld', 'warn', { year: f.biosYear, version: f.biosVersion || '' }));
    if (num(f.macUpdates) > 0) out.push(F('macUpdates', 'warn', { n: f.macUpdates }, (f.macUpdateNames || []).join('; ')));
    return finish(out, 'drvAgeOk', { n: len(f.drivers) });
  }

  // ---- 2.4.0 area 13: security setup ----
  function analyzeSecSetup(f) {
    if (f.na) return naResult(f.na);
    const keys = ['fw', 'uac', 'secureBoot', 'encryption', 'tpm', 'gatekeeper', 'macFirewall'];
    if (!keys.some(k => f[k] != null)) return naResult('notRun');
    const out = [];
    // Another firewall (Norton, ESET, ...) turns Windows Firewall off on purpose; the domain profile only matters on a domain PC.
    const off = Object.keys(f.fw || {}).filter(k => f.fw[k] === false && (k !== 'DomainProfile' || f.domain === true));
    if (off.length && !f.thirdPartyFw) out.push(F('fwOff', 'problem', { n: off.length }, off.join(', ')));
    if (f.uac === false) out.push(F('uacOff', 'warn'));
    if (f.secureBoot === false) out.push(F('secureBootOff', 'warn'));
    if (f.gatekeeper === 'off') out.push(F('gatekeeperOff', 'warn'));
    if (f.encryption === 'off') out.push(F('encOff', 'ok'));   // a note: many home PCs are not encrypted
    if (f.tpm && f.tpm.present === false) out.push(F('noTpm', 'ok'));   // Windows 11 readiness note
    return finish(out, 'secSetupOk');
  }

  // ---- area 14: what fills the disk ----
  function analyzeDiskUse(f) {
    if (f.na) return naResult(f.na);
    const out = [], gb = mb => Math.round((num(mb) || 0) / 1024 * 10) / 10;
    const junk = Object.values(f.junkMB || {}).reduce((a, v) => a + (num(v) || 0), 0);
    if (junk >= 5120) out.push(F('junkBig', 'warn', { gb: gb(junk) }, Object.keys(f.junkMB).map(k => `${k} ${gb(f.junkMB[k])} GB`).join('; ')));
    if (num(f.windowsOldMB) > 0) out.push(F('windowsOld', 'warn', { gb: gb(f.windowsOldMB) }));
    if (num(f.downloadsMB) >= 10240) out.push(F('downloadsBig', 'ok', { gb: gb(f.downloadsMB) }));
    if (len(f.top)) out.push(F('diskTop', 'ok', { n: f.top.length }, f.top.slice(0, 8).map(t => `${t.name} ${gb(t.mb)} GB`).join('; ')));
    return finish(out, 'diskUseOk', { gb: gb(junk) });
  }

  // ---- area 15: boot & startup ----
  function analyzeBoot(f) {
    if (f.na) return naResult(f.na);
    if (!Array.isArray(f.items) && f.loginItems == null) return naResult('notRun');
    const out = [];
    (f.items || []).filter(i => num(i.ms) >= 5000).sort((a, b) => b.ms - a.ms).slice(0, 5)
      .forEach(i => out.push(F('bootItemSlow', 'warn', { name: i.name, sec: Math.round(i.ms / 1000), kind: i.kind || '' })));
    if (num(f.loginItems) >= 15) out.push(F('loginMany', 'warn', { n: f.loginItems }, (f.loginNames || []).slice(0, 20).join('; ')));
    return finish(out, 'bootOk');
  }

  // ---- area 16: audio, camera & ports ----
  const DEV_CLASS = /camera|image|media|audio|bluetooth|display|monitor|usbvideo|hdaudbus|portcls|bthusb/i;
  function analyzeDevices(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    if (f.audioSvc === 'stopped') out.push(F('audioSvcOff', 'problem'));
    // code 22 = turned off on purpose (often a camera, for privacy): not a fault
    (f.problems || []).filter(p => DEV_CLASS.test(p.cls || '') && +p.code > 0 && +p.code !== 22).slice(0, 5).forEach(p => out.push(F('devError', 'problem', { name: p.name, code: p.code })));
    const usb = (f.problems || []).filter(p => /^usb|usbhub|usbccgp/i.test(p.cls || '') && +p.code === 43);
    if (usb.length) out.push(F('usbPortFault', 'warn', { n: usb.length }, usb.map(u => u.name).join('; ')));
    if (/deny/i.test(f.camPrivacy || '')) out.push(F('camBlocked', 'warn'));
    if (/deny/i.test(f.micPrivacy || '')) out.push(F('micBlocked', 'warn'));
    if (f.macAudio === 0) out.push(F('noAudioDevice', 'warn'));
    return finish(out, 'devOk');
  }

  // ---- 2.6.0 area 17: programs & browsers ----
  function analyzePrograms(f) {
    if (f.na) return naResult(f.na);
    const out = [];
    (f.adware || []).forEach(name => out.push(F('adwareInstalled', 'problem', { name })));
    if (len(f.hijack)) out.push(F('hijackPolicy', 'problem', { names: [...new Set(f.hijack.map(h => h.browser))].join(', ') }, f.hijack.map(h => h.browser + ': ' + h.kind).join('; ')));
    (f.pup || []).forEach(name => out.push(F('pupInstalled', 'warn', { name })));
    (f.office || []).filter(o => num(o.n) >= 3).forEach(o => out.push(F('officeCrash', 'warn', { app: o.app, n: o.n })));
    if (f.storeBroken) out.push(F('storeBroken', 'warn'));
    if (len(f.updates)) out.push(F('appsOld', 'warn', { n: f.updates.length, names: f.updates.join(', ') }));
    if (f.activated === false) out.push(F('notActivated', 'warn'));
    return finish(out, 'programsOk');
  }

  // ---- area 18: disk surface (sample reads) ----
  function analyzeSurface(f) {
    if (f.na) return naResult(f.na);
    const done = (f.disks || []).filter(d => !d.na), out = [];
    if (!done.length) return naResult(((f.disks || [])[0] || {}).na || 'notRun');
    for (const d of done) {
      if (num(d.unreadable) > 0) out.push(F('readErrors', 'problem', { name: d.name, n: d.unreadable }));
      else if (num(d.slow) >= 3) out.push(F('slowAreas', 'warn', { name: d.name, n: d.slow }));   // one or two can be another program using the disk
      else out.push(F('surfaceOk', 'ok', { name: d.name, n: d.samples }));
    }
    return finish(out);
  }

  // ---- area 19: RAM slots, charger and USB under load ----
  /** Device names per reading -> names that went away and came back. Staying away = unplugged by hand. An empty or missing list = not read. */
  function usbDrops(readings) {
    const list = (readings || []).filter(r => Array.isArray(r) && r.length), names = [...new Set([].concat(...list))];
    return names.filter(n => { const seen = list.map(r => r.includes(n)), a = seen.indexOf(true), b = seen.lastIndexOf(true); return seen.slice(a, b).includes(false); });
  }
  function analyzeParts(f) {
    if (f.na) return naResult(f.na);
    const out = [], s = f.samples || [];
    if (f.hasBattery) {
      const pl = s.map(x => (x.plugged == null || x.plugged === '' ? null : !!x.plugged)), off = s.filter((x, i) => pl[i] === false && pl.slice(0, i).includes(true) && pl.slice(i).includes(true));
      const gaps = off.length >= 2 || off.some(x => num(x.drainW) > 0) ? off.length : 0;   // a single one may be a failed reading, unless the battery was really draining
      if (gaps) out.push(F('chargerDrop', 'problem', { n: gaps }));
      const on = s.filter(x => x.plugged), drain = on.filter(x => num(x.drainW) > 3);
      if (!gaps && on.length >= 5 && drain.length >= on.length * 0.6) out.push(F('chargerWeak', 'warn', { w: Math.round(mean(drain.map(x => x.drainW))) }));
    }
    usbDrops(f.usb).slice(0, 5).forEach(name => out.push(F('usbDrop', 'warn', { name })));
    const slots = f.slots || [], speeds = [...new Set(slots.map(x => num(x.speed)).filter(Boolean))];
    if (speeds.length > 1) out.push(F('ramMixed', 'warn', { speeds: speeds.join(' / ') }));
    if (slots.length) out.push(F('ramSlots', 'ok', { used: slots.length, total: num(f.slotCount) || slots.length, list: slots.map(x => `${x.slot}: ${x.gb} GB${x.maker ? ' ' + x.maker : ''}${x.speed ? ' ' + x.speed + ' MHz' : ''}`).join('; ') }));
    return finish(out, 'partsOk');
  }

  // ---- 2.7.0 area 20: when did it start ----
  const dayNo = d => Math.floor(Date.parse(d + 'T00:00:00Z') / 864e5);
  /** Names the change just before a problem began. Only when the log also covers at least 7 quiet days before: otherwise the real start is unknown. */
  function analyzeTimeline(f) {
    if (f.na) return naResult(f.na);
    const groups = {}, out = [], starts = [];
    (f.problems || []).forEach(p => { const k = p.kind + '|' + (p.name || ''); (groups[k] = groups[k] || []).push(p); });
    for (const list of Object.values(groups)) {
      const { kind, name } = list[0], dates = list.map(p => p.date).sort(), first = dates[0];
      if (list.length < (kind === 'app' ? 3 : 2) || !f.from || dayNo(first) - dayNo(f.from) < 7) continue;
      const fits = c => (kind === 'gpu' && c.cls === 'display') || (kind === 'disk' && c.cls === 'disk') || (kind === 'bsod' && c.type === 'driver') ||
        (kind === 'app' && c.name.toLowerCase().split(/[^a-z0-9]+/).some(w => w.length > 3 && name.includes(w)));
      const near = (f.changes || []).filter(c => { const gap = dayNo(first) - dayNo(c.date); return gap >= 0 && gap <= 3 && (c.type !== 'program' || kind === 'bsod' || kind === 'app'); })   // a program does not break hardware
        .map(c => ({ c, s: (fits(c) ? 10 : 0) + (c.type === 'windows' ? 4 : c.type === 'driver' ? 2 : c.type === 'update' ? 1 : 0) - (dayNo(first) - dayNo(c.date)) })).sort((a, b) => b.s - a.s);
      starts.push({ kind, name, first, n: list.length, change: near.length ? near[0].c : null, others: near.slice(1, 5).map(x => x.c) });
    }
    starts.sort((a, b) => !!b.change - !!a.change || b.n - a.n);
    starts.slice(0, 3).forEach(s => {
      const vars = { problem: s.kind, name: s.name, date: s.first, n: s.n };
      if (s.change) out.push(F('startedAfter', 'warn', Object.assign(vars, { change: s.change.name, gap: dayNo(s.first) - dayNo(s.change.date) }), s.others.map(c => c.date + ' ' + c.name).join('; ')));
      else out.push(F('startedAlone', 'ok', vars));
    });
    const r = finish(out, 'timelineOk');
    if (starts.length) {   // the days around the first problem, for the picture
      const main = starts[0], d0 = dayNo(main.first);
      r.lines = (f.changes || []).filter(c => Math.abs(dayNo(c.date) - d0) <= 10).map(c => ({ date: c.date, kind: c.type, text: c.name, suspect: c === main.change }))
        .concat(starts.slice(0, 3).map(s => ({ date: s.first, kind: s.kind, text: s.name, n: s.n, problem: true })))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : !!a.problem - !!b.problem));
      while (r.lines.length > 12) { const i = r.lines.findIndex(l => !l.suspect && !l.problem); if (i < 0) break; r.lines.splice(i, 1); }
    }
    return r;
  }

  // ---- area 21: CPU cores ----
  function analyzeCores(f) {
    if (f.na) return naResult(f.na);
    if (!(num(f.loops) > 0)) return naResult('notRun');
    const out = [], bad = f.errors || [];
    if (bad.length) out.push(F('coreErrors', 'problem', { cores: f.pinned ? bad.map(x => x.core + 1).join(', ') : '—', n: bad.reduce((a, x) => a + x.n, 0), total: f.cores }));
    if (len(f.crashed)) out.push(F('coreCrash', 'warn', { n: f.crashed.length }));
    return finish(out, 'coresOk', { n: f.cores });
  }

  // ---- 2.4.0: most likely cause ----
  /** Rule table (spec §1). Each level lists alternatives; an alternative is a list of conditions that must all hold.
      Conditions: a finding code (any area, problem/warn only), 'bsod:<cause>', 'test:<id>:<status>', 'diskErr3' (diskErr at problem level). */
  const CAUSES = [
    { key: 'ram', fix: 'ramReplace', oneClick: 'memDiag', high: [['ramErrors'], ['lpRamGone'], ['burnRam'], ['bsod:ram', 'test:memory:fail']], medium: [['bsod:ram'], ['crashMixed'], ['wheaMem']], low: [['wheaCorrected', 'test:memory:warn']] },
    { key: 'disk', fix: 'diskReplace', high: [['selfTestFail'], ['readErrors'], ['writeBad']], medium: [['diskErr3', 'test:storage:fail'], ['bsod:disk']], low: [['diskErr'], ['slowAreas'], ['writeCrawl']] },
    { key: 'heat', fix: 'cleanCooling', high: [['heatHot'], ['heatThrottle'], ['thermalShutdown'], ['burnTooHot']], medium: [['burnHot'], ['throttle', 'test:cooling:fail']], low: [['heatWarm'], ['heatThrottleMild']] },
    { key: 'battery', fix: 'batteryReplace', high: [['batWorn'], ['batService'], ['batCycles'], ['batDiesEarly'], ['drEarly']], medium: [['drJump'], ['drWorn'], ['drShort'], ['batWearing', 'test:battery:warn']], low: [['batFastWear']] },
    { key: 'cpu', fix: 'boardRepair', high: [['coreErrors'], ['burnCpu']], medium: [['burnWhea'], ['wheaFatal'], ['wheaCpu'], ['bsod:hardware']], low: [['coreCrash']] },
    { key: 'power', fix: 'powerRepair', high: [], medium: [['burnDied'], ['powerLossMany'], ['rsHang'], ['slDied']], low: [] },
    { key: 'charger', fix: 'chargerRepair', high: [['chargerDrop']], medium: [['chargerWeak'], ['burnPower']], low: [] },
    { key: 'malware', fix: 'malwareClean', high: [['scanFound'], ['msLeft'], ['threatActive'], ['adware'], ['adwareInstalled'], ['hijackPolicy']], medium: [['suspProc', 'suspStartup'], ['startDanger'], ['startFake'], ['startScript'], ['startWinlogon'], ['startIfeo'], ['startWmi']], low: [['proxyOn'], ['hostsEdited'], ['dnsOdd']] },
    { key: 'windows', fix: 'windowsRepair', oneClick: 'repairFiles', high: [['sfcViolations'], ['dismBroken']], medium: [['dismRepairable'], ['bsod:sysfiles']], low: [] },
    { key: 'update', fix: 'updateRepair', oneClick: 'fixUpdate', high: [], medium: [['wuFail']], low: [] },
    { key: 'driver', fix: 'driverUpdate', high: [['tdrMany'], ['crashDriver']], medium: [['bsod:driver'], ['tdr'], ['crashDriverOnce']], low: [['driversOldAll']] },
    { key: 'junk', fix: 'cleanJunk', oneClick: 'cleanJunk', high: [['diskFull']], medium: [['diskLow'], ['junkBig']], low: [] },
    { key: 'ramLow', fix: 'ramUpgrade', high: [], medium: [['ramHigh', 'swapHigh'], ['ramHigh', 'memPressure']], low: [['ramHigh']] },
    { key: 'boot', fix: 'startupTrim', oneClick: 'startupOff', high: [], medium: [['bootSlow', 'bootItemSlow']], low: [['startupMany']] },
    { key: 'wifi', fix: 'wifiRepair', high: [], medium: [['nwCard'], ['wifiWeak', 'gwLoss']], low: [['wifiDrops']] },
    { key: 'gpu', fix: 'gpuRepair', high: [['vramErrors'], ['burnGpu'], ['burnGpuLost']], medium: [], low: [] },
    { key: 'security', fix: 'securitySetup', high: [['fwOff']], medium: [['uacOff']], low: [['secureBootOff']] }
  ];
  const CRANK = { high: 3, medium: 2, low: 1 };
  function causes(deep, results, max) {
    const found = [];   // {area, code, cause?}
    Object.keys(deep || {}).forEach(area => ((deep[area] || {}).findings || []).forEach(f => {
      if (f.level === 'problem' || f.level === 'warn') found.push({ area, code: f.code, level: f.level, cause: f.vars && f.vars.cause });
    }));
    const st = id => ((results || {})[id] || {}).status;
    const holds = c => {
      let m;
      if ((m = /^bsod:(\w+)$/.exec(c))) return found.filter(f => /^bsod/.test(f.code) && f.cause === m[1]);
      if ((m = /^test:(\w+):(\w+)$/.exec(c))) return st(m[1]) === m[2] ? [] : null;
      if (c === 'diskErr3') return found.filter(f => f.code === 'diskErr' && f.level === 'problem');
      return found.filter(f => f.code === c);
    };
    const out = [];
    for (const rule of CAUSES) {
      let level = null;
      const ev = [], seen = new Set();
      for (const lv of ['high', 'medium', 'low']) {   // confidence from the strongest rule; evidence from every rule that holds
        const ok = (rule[lv] || []).map(alt => { const e = alt.map(holds); return e.every((x, i) => x && (x.length || /^test:/.test(alt[i]))) ? [].concat(...e) : null; }).filter(Boolean);
        if (!ok.length) continue;
        if (!level) level = lv;
        [].concat(...ok).forEach(f => { const k = f.area + ':' + f.code; if (!seen.has(k)) { seen.add(k); ev.push({ area: f.area, code: f.code }); } });
      }
      if (level) out.push({ key: rule.key, level, evidence: ev, fix: rule.fix, oneClick: rule.oneClick || null });
    }
    out.sort((a, b) => CRANK[b.level] - CRANK[a.level] || b.evidence.length - a.evidence.length);
    return out.slice(0, max || 3);
  }

  // ---- 2.4.0: before / after ----
  const LRANK = { ok: 0, warn: 1, problem: 2 };
  function compareDeep(before, after) {
    const out = {};
    new Set([...Object.keys(before || {}), ...Object.keys(after || {})]).forEach(a => {
      const b = before && before[a] && LRANK[before[a].level], f = after && after[a] && LRANK[after[a].level];
      if (f == null) { if (b != null) out[a] = 'notRechecked'; return; }
      if (b == null) { out[a] = f > 0 ? 'new' : 'same'; return; }
      out[a] = f === b ? 'same' : f === 0 ? 'fixed' : f < b ? 'better' : (b === 0 ? 'new' : 'worse');
    });
    return out;
  }

  // ---- 2.4.0: faster (areas per repair type, reuse) and quote ----
  const PRESET_AREAS = {
    quick: ['crashes', 'slow', 'hw', 'battery', 'security'], screen: ['hw', 'gpu', 'drivers', 'devices'], keyboard: ['hw', 'devices', 'drivers'],
    battery: ['battery', 'hw', 'crashes', 'parts'], charging: ['battery', 'hw', 'devices', 'parts'], upgrade: ['slow', 'diskuse', 'boot', 'drivers', 'surface', 'parts', 'board', 'genuine'],
    windows: ['crashes', 'sysfiles', 'security', 'slow', 'drivers', 'boot', 'diskuse', 'secsetup', 'net', 'devices', 'programs', 'surface', 'timeline', 'apps', 'autostart', 'winparts', 'logs']
  };
  const presetAreas = p => (PRESET_AREAS[p] || AREAS.filter(a => !LONG.includes(a))).slice();
  function freshAreas(deep, now, maxAgeMin) {
    const lim = (maxAgeMin || 120) * 60000, out = new Set();
    Object.keys(deep || {}).forEach(a => { const r = deep[a]; if (r && LRANK[r.level] != null && now - Date.parse(r.ranAt) < lim) out.add(a); });
    return out;
  }
  function quoteLines(list, prices, parts, names) {
    const have = new Set((parts || []).map(p => p.fixKey).filter(Boolean)), out = [];
    (list || []).forEach(c => { const usd = num((prices || {})[c.fix]); if (usd > 0 && !have.has(c.fix)) { have.add(c.fix); out.push({ name: (names || {})[c.fix] || c.fix, qty: 1, usd, fixKey: c.fix }); } });
    return out;
  }

  // ---- step result, Check deeper, privacy ----
  /** Deep step result from the areas run: problem -> fail, warn -> warn, any ok -> pass, nothing run -> null. */
  function stepLevel(areas) {
    const lv = Object.values(areas || {}).map(a => a && a.level);
    if (lv.includes('problem')) return 'fail';
    if (lv.includes('warn')) return 'warn';
    return lv.includes('ok') ? 'pass' : null;
  }
  const DEEPER = { storage: ['disk', 'hw', 'board'], memory: ['ram', 'crashes'], battery: ['battery', 'devices', 'parts'], internet: ['net'],
    cooling: ['heat', 'hw', 'burn'], cpu: ['hw', 'slow', 'heat'], gpu: ['gpu', 'hw', 'heat', 'gpu3d'], drivers: ['sysfiles', 'security', 'slow', 'crashes', 'drivers', 'devices', 'winparts', 'logs'],
    speakers: ['devices'], microphone: ['devices'], webcam: ['devices'], usb: ['devices'], bluetooth: ['devices'] };
  const deeperAreas = id => (DEEPER[id] || []).slice();

  /** Hides the customer's profile folder: C:\Users\Name\x -> %USERPROFILE%\x, /Users/name/x -> ~/x. */
  function shortenPath(p, home) {
    const s = String(p == null ? '' : p);
    if (!home) return s;
    if (s.toLowerCase().startsWith(String(home).toLowerCase())) return (/\\/.test(home) ? '%USERPROFILE%' : '~') + s.slice(home.length);
    return s;
  }

  // ---- RAM test patterns (used by electron/deep/ramworker.js) ----
  const RAM_PATTERNS = ['zeros', 'ones', 'walk', 'checker', 'address', 'random'];
  function patternGen(kind, seed, base) {
    if (kind === 'zeros') return () => 0;
    if (kind === 'ones') return () => 0xFFFFFFFF;
    if (kind === 'walk') return i => (1 << ((base + i) & 31)) >>> 0;
    if (kind === 'checker') return i => (((base + i) & 1) ? 0xAAAAAAAA : 0x55555555);
    if (kind === 'address') return i => (base + i) >>> 0;
    let x = ((seed ^ base) >>> 0) || 0x9E3779B9;
    return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x; };
  }
  function fillBlock(u32, kind, seed, base) {
    const g = patternGen(kind, seed, base);
    for (let i = 0; i < u32.length; i++) u32[i] = g(i);
  }
  function checkBlock(u32, kind, seed, base) {
    const g = patternGen(kind, seed, base);
    let errors = 0;
    for (let i = 0; i < u32.length; i++) if (u32[i] !== g(i)) errors++;
    return errors;
  }

  return { F, finish, naResult, analyzeTimeline, analyzeCores, blame, crashDrivers, analyzePrograms, analyzeSurface, analyzeParts, usbDrops, analyzeSecSetup, analyzeDiskUse, analyzeBoot, analyzeDevices, CAUSES, causes, compareDeep, presetAreas, freshAreas, quoteLines, gpuCrashDays, parsePing, analyzeNetwork, analyzeGpu, fillVram, checkVram, analyzeHeat, analyzeDrivers, crashFacts, hwFacts, AREAS, LONG, stopCause, analyzeCrashes, analyzeSysFiles, analyzeSecurity, analyzeSlowness, analyzeHwErrors,
    parseSelfTest, analyzeDiskScan, analyzeRam, parseBatteryReportXml, analyzeBattery, stepLevel, deeperAreas, shortenPath,
    RAM_PATTERNS, fillBlock, checkBlock };
});
