/* 2.5.0 Auto diagnose & fix: pure rules (tested in tests/auto.test.js). Design: docs/superpowers/specs/2026-12-16-v2.5.0-design.md
   Input is what Deep diagnose already produced (state.deep) plus a few facts from the main process (electron/fixes/strong.js autoFacts).
   Nothing here changes the PC: it only decides what may run, and what the report may honestly claim. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QFAuto = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_TRIES = 2;
  /* One rule per repair, in the order they run.
     codes: findings that start it ('bsod:<cause>' = blue screens with that cause).   rest: of those, findings it cannot promise to clear.
     proof: area -> codes a new check must no longer show. No proof = the finding comes from 30-day logs, which a repair cannot change.
     servicing: must wait when Windows already waits for a restart.   areas: checked again afterwards. */
  const RULES = [
    { key: 'cleanJunk', mac: 'macCaches', level: 'safe', codes: ['junkBig', 'diskFull', 'diskLow'], rest: ['diskFull', 'diskLow'], proof: { diskuse: ['junkBig'] }, areas: ['diskuse', 'slow'] },
    { key: 'defenderClean', level: 'strong', codes: ['scanFound', 'threatActive'], also: ['threatRemoved'], proof: { security: ['scanFound', 'threatActive'] }, areas: ['security'] },
    { key: 'adwareOff', level: 'strong', codes: ['adwareInstalled'], proof: { programs: ['adwareInstalled'] }, areas: ['programs'] },
    { key: 'hijackOff', level: 'strong', codes: ['hijackPolicy'], proof: { programs: ['hijackPolicy'] }, areas: ['programs'] },
    { key: 'toolsFix', level: 'strong', codes: ['toolsBlocked', 'exeBroken', 'pathBroken'], proof: { winparts: ['toolsBlocked', 'exeBroken', 'pathBroken'] }, areas: ['winparts'] },
    { key: 'repairFiles', level: 'safe', codes: ['sfcViolations', 'dismBroken', 'dismRepairable', 'bsod:sysfiles'], proof: { sysfiles: ['sfcViolations', 'dismBroken', 'dismRepairable'] }, areas: ['sysfiles'], servicing: true },
    { key: 'wmiFix', level: 'strong', codes: ['wmiBroken'], proof: { winparts: ['wmiBroken'] }, areas: ['winparts'] },
    { key: 'fixUpdate', level: 'safe', codes: ['wuFail'], areas: [], servicing: true },
    { key: 'services', level: 'strong', codes: ['audioSvcOff'], fact: f => (f.services || []).length > 0, proof: { devices: ['audioSvcOff'] }, areas: ['devices'] },
    { key: 'winServices', level: 'strong', codes: ['svcDisabled', 'svcStopped'], proof: { winparts: ['svcDisabled', 'svcStopped'] }, areas: ['winparts'] },
    { key: 'spoolerFix', level: 'safe', codes: ['printStuck'], proof: { winparts: ['printStuck'] }, areas: ['winparts'] },
    { key: 'searchFix', level: 'strong', codes: ['searchBroken'], proof: { winparts: ['searchBroken'] }, areas: ['winparts'] },
    { key: 'netReset', level: 'strong', codes: ['noNetwork', 'dnsFail'], proof: { net: ['noNetwork', 'dnsFail'] }, areas: ['net'] },
    { key: 'firewallOn', level: 'strong', codes: ['fwOff'], proof: { secsetup: ['fwOff'] }, areas: ['secsetup'] },
    { key: 'clockFix', level: 'safe', codes: ['clockWrong'], proof: { winparts: ['clockWrong'] }, areas: ['winparts'] },
    { key: 'drivers', level: 'strong', codes: [], fact: f => (f.noDriver || []).length > 0, areas: ['devices', 'drivers'], servicing: true },
    { key: 'crashDriverFix', level: 'strong', codes: ['crashDriver'], also: ['started:bsod'], areas: [], servicing: true },
    { key: 'storeFix', level: 'strong', codes: ['storeBroken'], proof: { programs: ['storeBroken'] }, areas: ['programs'], servicing: true },
    { key: 'appxFix', level: 'strong', codes: ['appxBroken'], proof: { winparts: ['appxBroken'] }, areas: ['winparts'], servicing: true },
    { key: 'runtimes', level: 'strong', codes: ['appNeeds'], proof: { apps: ['appNeeds'] }, areas: ['apps'] },
    { key: 'appRepair', level: 'strong', codes: ['appDamaged', 'appChanged'], proof: { apps: ['appDamaged', 'appChanged'] }, areas: ['apps'] },
    { key: 'reOn', level: 'strong', codes: ['reOff'], proof: { winparts: ['reOff'] }, areas: ['winparts'] },
    { key: 'officeRepair', level: 'strong', codes: ['officeCrash'], areas: [] },
    { key: 'appsUpdate', level: 'strong', codes: ['appsOld'], proof: { programs: ['appsOld'] }, areas: ['programs'] },
    { key: 'startupOff', level: 'safe', codes: ['bootItemSlow'], areas: [] },
    { key: 'diskRepair', level: 'strong', codes: ['ntfs'], fact: f => !!f.dirty, areas: [] },
    { key: 'memDiag', level: 'strong', codes: [], areas: [] }
  ];
  const ruleOf = key => RULES.find(r => r.key === key || r.mac === key) || null;

  const bad = x => x && (x.level === 'problem' || x.level === 'warn');
  /** Every problem / warning: [{ area, code, level, vars }]. */
  function issues(deep) {
    const out = [];
    Object.keys(deep || {}).forEach(area => ((deep[area] || {}).findings || []).forEach(f => { if (bad(f)) out.push({ area, code: f.code, level: f.level, vars: f.vars || {} }); }));
    return out;
  }
  const matches = (i, code) => { const s = /^started:(\w+)$/.exec(code); if (s) return i.code === 'startedAfter' && i.vars.problem === s[1]; const m = /^bsod:(\w+)$/.exec(code); return m ? /^bsod/.test(i.code) && i.vars.cause === m[1] : i.code === code; };
  const has = (list, codes) => codes.some(c => list.some(i => matches(i, c)));
  const st = (results, id) => ((results || {})[id] || {}).status;

  /** A disk that may die: repairs write a lot and can kill it, so nothing is repaired. */
  function diskBad(smartStatus, deep) {
    const list = issues(deep), scan = (deep || {}).disk;
    if (smartStatus === 'fail' || has(list, ['selfTestFail', 'readErrors'])) return true;
    const manyErrors = list.some(i => i.code === 'diskErr' && i.level === 'problem');
    const scanPassed = !!scan && !scan.na && scan.level !== 'problem' && (scan.findings || []).some(f => f.code === 'selfTestOk');
    return manyErrors && !scanPassed;   // repeated errors are only forgiven by a passed full scan
  }

  function startBlock(f) {
    return f && f.hasBattery && ((f.ac === false && (f.percent == null || f.percent < 50)) || (f.ac == null && f.percent != null && f.percent < 50)) ? 'charger' : null;   // 4.5.3 on battery and nobody knows how full: ask for the charger
  }

  const ramSuspected = (list, results) => has(list, ['bsod:ram', 'crashMixed', 'wheaCorrected', 'wheaFatal']) || ['fail', 'warn'].includes(st(results, 'memory'));
  function longTests(deep, results, diskIsBad) {
    const list = issues(deep), fresh = a => !(deep || {})[a], out = [];
    if (!diskIsBad && fresh('disk') && (has(list, ['diskErr', 'ntfs', 'bsod:disk', 'slowAreas']) || ['fail', 'warn'].includes(st(results, 'storage')))) out.push('disk');
    if (fresh('ram') && ramSuspected(list, results)) out.push('ram');
    if (fresh('cores') && (has(list, ['crashMixed', 'wheaFatal', 'wheaCorrected', 'wheaCpu', 'bsod:hardware', 'powerLossMany']) || st(results, 'cpu') === 'fail')) out.push('cores');
    if (fresh('heat') && (has(list, ['throttle', 'thermalShutdown', 'powerLossMany', 'wheaFatal']) || ['fail', 'warn'].includes(st(results, 'cooling')))) out.push('heat');
    return out;
  }

  /** What to repair now. tried: key -> { n, ok }. Returns { run: [key], skip: [{ key, reason }] }. */
  function planFixes({ platform, deep, results, facts, tried, restore, bad: diskIsBad, admin }) {
    const list = issues(deep), F = facts || {}, win = platform === 'win32', run = [], skip = [];
    for (const r of RULES) {
      const key = win ? r.key : platform === 'darwin' ? r.mac : null;
      if (!key) continue;
      const wanted = r.key === 'memDiag'
        ? ramSuspected(list, results) && !has(list, ['ramErrors']) && !F.memResult
        : has(list, r.codes) || !!(r.fact && r.fact(F));
      if (!wanted) continue;
      const t = (tried || {})[key];
      if (t && (t.ok || t.n >= MAX_TRIES)) continue;   // done, or given up: never a loop
      const reason = diskIsBad ? 'diskBad'
        : win && !admin ? 'admin'
          : win && r.level === 'strong' && !restore ? 'noRestore'
            : r.servicing && F.pendingRestart ? 'pendingRestart'
              : key === 'memDiag' && F.bitlocker ? 'bitlocker' : null;
      if (reason) skip.push({ key, reason }); else run.push(key);
    }
    return { run, skip };
  }

  // ---- slow start-up programs ----
  // Never turned off: protection, sound, touchpad, graphics, keyboard and Khmer input, Bluetooth, printers' status, backup / cloud sync, remote support.
  const KEEP = /defend|security|antivir|anti-?virus|norton|symantec|mcafee|kasper|avast|avg|eset|egui|bitdefend|trend ?micro|sophos|malwarebytes|mbam|panda|webroot|firewall|vpn|realtek|rtk|rthdv|audio|sound|dolby|nahimic|waves|maxx|synaptics|syntp|elan|etd|touchpad|alps|apoint|nvidia|nvcpl|nvbackend|radeon|\bamd|cnext|igfx|intel|graphics|hotkey|keyboard|keyman|khmer|nida|unikey|\bime\b|ctfmon|input|bluetooth|btw|fingerprint|battery|power|thermal|fan|onedrive|google ?drive|googledrivefs|dropbox|icloud|backup|sync|teamviewer|anydesk|rustdesk|qf pc tester/i;
  const base = s => String(s || '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').trim().toLowerCase();
  const exesIn = cmd => (String(cmd || '').slice(0, 4000).match(/[^\\/"<>|:*?]+\.exe/gi) || []).map(base);
  /** Start-up entries that Windows itself measured as slow (>= 5 s). Exact program names only. Returns [{ id, name, measured }]. */
  function pickSlowStartup(findings, items) {
    const slow = (findings || []).filter(f => f.code === 'bootItemSlow' && f.vars && f.vars.kind === 'app').map(f => f.vars.name);
    const out = [];
    for (const i of items || []) {
      if (KEEP.test(`${i.name} ${i.cmd}`)) continue;
      const names = [base(i.name), ...exesIn(i.cmd)];
      const hit = slow.find(n => !KEEP.test(n) && base(n) && names.includes(base(n)));
      if (hit) out.push({ id: i.id, name: i.name, measured: hit });
    }
    return out;
  }

  // ---- honest results ----
  /** 'checked' (a new check or the tool itself proves it) | 'done' (cannot be proven yet) | 'restart' | 'still' | 'failed'. */
  function outcome(e, deep) {
    if (!e.ok) return 'failed';
    if (e.needsRestart && !e.restarted) return 'restart';
    if (e.verified) return 'checked';
    const proof = (ruleOf(e.key) || {}).proof;
    if (!proof) return 'done';
    for (const area of Object.keys(proof)) {
      const r = (deep || {})[area];
      if (!r || r.na || r.level === 'na' || !(Date.parse(r.ranAt) > Date.parse(e.at))) return 'done';   // not checked since the repair
      if (has(issues({ [area]: r }), proof[area])) return 'still';
    }
    return 'checked';
  }

  /** After a real restart: close the repairs that were waiting for it, with what the restart proved. Changes the entries. */
  function closeAfterRestart(fixes, f) {
    (fixes || []).filter(x => x.auto && x.needsRestart && !x.restarted && Date.parse(x.at) < Date.parse(f.bootedAt)).forEach(x => {
      x.restarted = true;
      if (x.key === 'diskRepair') { if (f.dirty === true) { x.ok = false; x.error = 'stillDirty'; } else if (f.dirty === false) x.verified = true; }
      if (x.key === 'memDiag') {
        const fresh = f.memResult && Date.parse(f.memAt) >= Date.parse(x.at);
        if (fresh && f.memResult === 'ok') x.verified = true; else if (!fresh) { x.ok = false; x.error = 'noMemResult'; }
      }
    });
  }

  const HW_CAUSES = ['ram', 'disk', 'heat', 'battery', 'charger', 'cpu', 'power', 'wifi', 'gpu', 'ramLow'];
  const HW_CODES = ['selfTestFail', 'readErrors', 'slowAreas', 'diskErr', 'ramErrors', 'batWorn', 'batWearing', 'batCycles', 'batService', 'batDiesEarly', 'batFastWear', 'batSuddenOff',
    'heatHot', 'heatWarm', 'heatThrottle', 'heatThrottleMild', 'gpuHot', 'gpuWarm', 'vramErrors', 'wheaFatal', 'wheaCorrected', 'thermalShutdown', 'throttle', 'usbPortFault', 'usbFail', 'linkSlow', 'wifiWeak', 'adapterResets', 'chargerDrop', 'chargerWeak', 'clockBattery', 'lpPartGone', 'lpRamGone', 'rsHang', 'slDied', 'drEarly', 'drJump', 'drShort', 'drWorn', 'nwCard', 'burnDied', 'burnCpu', 'burnCpuStop', 'burnRam', 'burnGpu', 'burnGpuLost', 'burnWhea', 'burnTooHot', 'burnHot', 'burnPower', 'burnGpuSlow', 'writeBad', 'writeCrawl', 'writeDrop', 'writeSlowHdd', 'cpuFake', 'cpuRenamed', 'gpuFake', 'gpuVram', 'diskFake', 'diskReset', 'diskNoName', 'slotGpu', 'slotSsd', 'sataSlow', 'ramMissing', 'capFake', 'capBad', 'capSlow', 'usbDrop', 'ramMixed', 'coreErrors', 'coreCrash', 'wheaCpu', 'wheaMem', 'wheaPcie', 'crashMixed', 'powerLossMany'];
  const TEST_CAUSE = { memory: 'ram', storage: 'disk', cooling: 'heat', battery: 'battery', gpu: 'gpu' };
  const SOFT_TESTS = ['internet', 'drivers', 'deep'];
  const SAME = { driversOld: 'driversOldAll', gpuReset: 'tdrMany' };   // the same fact reported by two areas

  /** The report's four lists. Rows carry keys and codes; the page turns them into text. Every problem is in one list only. */
  function summarize({ auto, fixes, deep, causes, results } = {}) {
    const A = auto || {}, F = A.facts || {}, list = issues(deep);
    const out = { fixed: [], notFixed: [], hardware: [], needsYou: [] };
    const covered = new Set(), id = i => `${i.area}:${i.code}:${i.vars.name || ''}`;
    const cover = codes => list.forEach(i => { if (codes.some(c => matches(i, c))) covered.add(id(i)); });

    // repairs: the last try of each
    const last = {};
    (fixes || []).filter(e => e.auto).forEach(e => { last[e.key] = e; });
    if (last.restoreOn && last.restoreOn.ok) out.fixed.push({ key: 'restoreOn', how: 'checked', items: [], freedMB: 0, error: '', renamed: null });   // 2.6.0: System Restore was off
    RULES.forEach(r => {
      const e = last[r.key] || (r.mac && last[r.mac]);
      if (!e) return;
      const how = outcome(e, deep);
      out[how === 'failed' || how === 'still' ? 'notFixed' : 'fixed'].push({ key: e.key, how, items: e.items || [], freedMB: e.freedMB || 0, error: e.error || '', left: e.left || [], renamed: e.renamed || null });
      if (r.key === 'startupOff') list.forEach(i => { if (i.code === 'bootItemSlow' && (e.covers || []).includes(i.vars.name)) covered.add(id(i)); });
      else cover(r.codes.filter(c => !(r.rest || []).includes(c)).concat(r.also || []));
    });
    const doneKeys = new Set(Object.keys(last));
    const skips = (A.skip || []).filter(s => !doneKeys.has(s.key));
    skips.forEach(s => { const r = ruleOf(s.key); if (r && r.key !== 'startupOff') cover(r.codes.filter(c => !(r.rest || []).includes(c))); });

    // hardware
    const seen = new Set();
    const addCause = c => { if (!seen.has(c.key)) { seen.add(c.key); out.hardware.push({ kind: 'cause', cause: c.key, level: c.level, fix: c.fix, evidence: c.evidence || [] }); } };
    if (A.bad) addCause((causes || []).find(c => c.key === 'disk') || { key: 'disk', level: 'high', fix: 'diskReplace' });
    if (F.memResult === 'fail') addCause({ key: 'ram', level: 'high', fix: 'ramReplace' });
    (causes || []).filter(c => HW_CAUSES.includes(c.key)).forEach(c => {
      addCause(c);
      (c.evidence || []).forEach(e => list.forEach(i => { if (i.area === e.area && i.code === e.code) covered.add(id(i)); }));
    });
    list.filter(i => HW_CODES.includes(i.code) && !covered.has(id(i))).forEach(i => { covered.add(id(i)); out.hardware.push({ kind: 'finding', area: i.area, code: i.code, level: i.level, vars: i.vars }); });
    Object.keys(results || {}).filter(t => st(results, t) === 'fail' && !SOFT_TESTS.includes(t) && !seen.has(TEST_CAUSE[t]))
      .forEach(t => out.hardware.push({ kind: 'test', test: t }));

    // left for the technician
    if (A.bad) out.needsYou.push({ kind: 'backup' });
    skips.forEach(s => out.needsYou.push({ kind: 'skip', key: s.key, reason: s.reason }));
    (A.skipped || []).filter(a => !(deep || {})[a]).forEach(a => out.needsYou.push({ kind: 'skippedTest', area: a }));   // "Skip this long test"
    const driverWaits = last.drivers && outcome(last.drivers, deep) === 'restart';
    const named = new Set(list.filter(i => i.code === 'devError').map(i => i.vars.name));   // already a finding
    if (!driverWaits && !skips.some(s => s.key === 'drivers')) (F.noDriver || []).filter(d => !named.has(d.name)).forEach(d => out.needsYou.push({ kind: 'device', name: d.name, code: String(d.code) }));
    const codes = new Set(list.map(i => i.code));
    const rest = list.filter(i => !covered.has(id(i)) && !(SAME[i.code] && codes.has(SAME[i.code])));
    rest.sort((a, b) => (b.level === 'problem') - (a.level === 'problem')).forEach(i => out.needsYou.push({ kind: 'finding', area: i.area, code: i.code, level: i.level, vars: i.vars }));
    return out;
  }

  /** This finding (often an old log entry) was dealt with by an Auto repair: 'done', 'restart' (finishes after the restart), or null. */
  function repairState(fixes, deep, f) {
    const last = {};
    (fixes || []).filter(e => e.auto).forEach(e => { last[e.key] = e; });
    const hit = Object.values(last).find(e => {
      const r = ruleOf(e.key);
      if (!r || !['checked', 'done', 'restart'].includes(outcome(e, deep))) return false;
      if (r.key === 'startupOff') return f.code === 'bootItemSlow' && (e.covers || []).includes((f.vars || {}).name);
      return r.codes.filter(c => !(r.rest || []).includes(c)).concat(r.also || []).some(c => matches({ code: f.code, vars: f.vars || {} }, c));
    });
    return !hit ? null : outcome(hit, deep) === 'restart' ? 'restart' : 'done';
  }
  const repaired = (fixes, deep, f) => repairState(fixes, deep, f) === 'done';

  function recheckAreas(keys) {
    const out = [];
    (keys || []).forEach(k => ((ruleOf(k) || {}).areas || []).forEach(a => { if (!out.includes(a)) out.push(a); }));
    return out;
  }

  return { RULES, MAX_TRIES, ruleOf, issues, diskBad, startBlock, longTests, planFixes, pickSlowStartup, outcome, summarize, repaired, repairState, closeAfterRestart, recheckAreas };
});
