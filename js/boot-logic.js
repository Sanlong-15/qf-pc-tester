/* 3.3.0: why does this Windows not start? Facts (electron/boot/offline.js) -> findings, causes, repairs. Pure rules (tests/boot33.test.js).
   Texts: bo_<code> (what), boC_<cause>, boCh_<cause> (what to do), boR_<repair>, boRh_<repair>. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./deep-logic.js'));
  else root.QFBoot = factory(root.QFDeep);
})(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const DAY = 864e5, RANK = { problem: 0, warn: 1, info: 2 };
  const short = f => String(f).split('\\').pop(), names = l => l.slice(0, 5).join(', ') + (l.length > 5 ? ' …' : '');
  const MS = /microsoft/i, KEEP = /^(scsi|scsi miniport|scsi class|system bus extender|boot bus extender|fsfilter infrastructure|boot file system|core|ndis)$/i;
  const STORAGE = /^(storahci|stornvme|msahci|pciide|intelide|atapi|iastor\w*|vmd|amd_?sata|amdxata|amdide|rcbottom|rcraid|rccfg|nvme|\w*nvme\w*|megas\w*|lsi_\w+|stor\w*)$/i;
  // stop codes that belong to starting
  const CODE = { 0x7B: 'diskDriver', 0x67: 'registry', 0x74: 'registry', 0x51: 'registry', 0xC0000218: 'registry', 0xC000021A: 'windowsFiles', 0xEF: 'windowsFiles', 0x6B: 'windowsFiles', 0xED: 'fileSystem', 0x24: 'fileSystem', 0x7A: 'disk', 0x77: 'disk', 0xF4: 'disk', 0x124: 'hardware', 0x1A: 'hardware', 0x4E: 'hardware', 0xA5: 'hardware' };
  const num = c => (typeof c === 'number' ? c >>> 0 : parseInt(String(c), 16) >>> 0), hex = c => '0x' + num(c).toString(16).toUpperCase();
  const mayTurnOff = d => !MS.test(d.maker || '') && !STORAGE.test(d.name) && (d.state === 'gone' || !KEEP.test(d.group || ''));

  function analyze(f) {
    const out = [], add = (code, level, vars, ev) => out.push({ code, level: f.live && level === 'problem' && /^(bsod|update|srt|crashDriver)/.test(code) ? 'warn' : level, vars: vars || {}, ev: ev || '' });
    const ts = s => (s ? Date.parse(String(s).replace(' ', 'T')) || 0 : 0), crash = (f.crash && f.crash.dumps) || [], log = f.log || {}, lastUse = Math.max(ts(log.last), f.lastStop || 0, crash.length ? crash[0].at || ts(crash[0].date) : 0, f.srt ? f.srt.at : 0), fresh = t => t >= lastUse - 4 * DAY;
    // --- disk and file system
    const ev = (log.list || []), sum = fn => ev.filter(fn).reduce((a, x) => a + x.n, 0), bad = sum(x => /^(disk|storahci|stornvme|iastor\w*)$/i.test(x.src) && [7, 11, 51, 52, 129, 153, 154].includes(x.id)), sure = sum(x => /^disk$/i.test(x.src) && [7, 52].includes(x.id));
    // such errors can also come from a USB stick: red only when there are several and the disk itself does not say that it is healthy
    if (bad) add('diskErrors', (sure >= 3 || bad >= 20) && f.health !== 'ok' ? 'problem' : 'warn', { n: bad }, ev.filter(x => /^(disk|stor|iastor)/i.test(x.src)).map(x => `${x.src} ${x.id} x${x.n}`).join('; '));
    if (f.dirty) add('fsDirty', 'warn'); if (sum(x => /ntfs/i.test(x.src) && [55, 98, 137, 140].includes(x.id)) > 0) add('fsErrors', 'warn', { n: sum(x => /ntfs/i.test(x.src)) });
    const free = f.space && f.space.free; if (free != null) { if (free < 300e6) add('spaceNone', 'problem', { mb: Math.round(free / 1e6) }); else if (free < 1.5e9) add('spaceLow', 'warn', { mb: Math.round(free / 1e6) }); }
    // --- registry
    for (const n of Object.keys(f.hives || {})) { const h = f.hives[n]; if (h.state === 'damaged') add('hiveBad', 'problem', { name: n }, `${h.why || ''} / Windows: ${h.byWindows || '-'}`); else if (h.state === 'gone') add('hiveGone', 'problem', { name: n }); else if (h.state === 'doubt') add('hiveDoubt', 'warn', { name: n }, `${h.why || ''} / Windows: ${h.byWindows || '-'}`); else if (h.state === 'unread') add('hiveUnread', h.why === 'disk' ? 'problem' : 'warn', { name: n }); }
    const s = f.svc || {}; if (s.noSet) add('noControlSet', 'problem', { name: s.cs });
    // --- Windows files
    const core = f.core || [], of = st => core.filter(c => c.state === st).map(c => short(c.f)); for (const [st, code] of [['gone', 'coreGone'], ['damaged', 'coreBad'], ['changed', 'coreChanged']]) { const l = of(st); if (l.length) add(code, 'problem', { n: l.length, files: names(l) }); }
    // --- drivers
    const coreNames = new Set(core.map(c => c.f.toLowerCase())), drv = (s.drivers || []).filter(d => d.file && !coreNames.has(d.file.toLowerCase())), N = l => names(l.map(d => d.name));
    const gone = drv.filter(d => d.state === 'gone' && d.start === 0), must = gone.filter(d => d.error >= 2), soft = gone.filter(d => !(d.error >= 2)), broken = drv.filter(d => d.state === 'damaged' || d.state === 'changed');
    if (must.length) add('driverGone', 'problem', { names: N(must) }); if (soft.length) add('driverGoneMaybe', 'info', { names: N(soft) }); if (broken.length) add('driverBad', broken.some(d => d.start === 0) ? 'problem' : 'warn', { names: N(broken) });
    const fl = (s.filters || []).filter(x => x.state === 'gone' || x.state === 'noService' || x.start === 4), hard = fl.filter(x => !/^(keyboard|mouse)$/.test(x.cls)), soft2 = fl.filter(x => /^(keyboard|mouse)$/.test(x.cls)); if (hard.length) add('filterGone', 'problem', { names: names([...new Set(hard.map(x => x.name))]) }); if (soft2.length) add('filterInput', 'warn', { names: names([...new Set(soft2.map(x => x.name))]) });
    const off = (s.must || []).filter(m => m.start !== 0); if (s.must && off.length) add('coreDriverOff', 'problem', { names: names(off.map(m => m.name)) });
    // --- crashes
    const list = crash.length ? crash.map(d => ({ code: num(d.code), at: d.at || ts(d.date), date: d.date })) : (log.bugs || []).map(b => ({ code: num(b.code), at: ts(b.date), date: b.date })), top = list[0]; if (top) add('bsod', fresh(top.at) ? 'problem' : 'info', { code: hex(top.code), n: list.length, date: top.date, kind: CODE[top.code] || D.stopCause(top.code) || '' }, list.map(x => x.date + ' ' + hex(x.code)).join('; '));
    const last7B = !!top && top.code === 0x7B && fresh(top.at), act = (s.storage || []).filter(x => x.there && x.start === 0 && !(x.over > 0)); if ((s.storage || []).length && !act.length) add('storageOff', last7B ? 'problem' : 'warn', {}, s.storage.map(x => `${x.name} ${x.start}/${x.over == null ? '-' : x.over}`).join('; '));
    const blamed = crash.length ? D.crashDrivers({ dumps: crash.filter(d => fresh(d.at)), drivers: f.crash.drivers }) : []; if (blamed.length) { const i = (f.crash.drivers || {})[blamed[0].name.toLowerCase()] || {}; add('crashDriver', blamed[0].n >= 2 ? 'problem' : 'warn', { name: blamed[0].name, desc: i.desc || i.company || '?', n: blamed[0].n }); }
    // --- Startup Repair's own log
    for (const r of (f.srt && f.srt.roots) || []) { const lv = fresh(f.srt.at) ? 'problem' : 'info', m = /boot critical file (.+?) is corrupt/i.exec(r); if (m) add('srtFile', lv, { file: short(m[1]) }, r); else if (/patch|update/i.test(r)) add('srtUpdate', lv, {}, r); else if (/registry/i.test(r)) add('srtRegistry', lv, {}, r); else if (/boot (configuration|manager|sector)|partition table|os loader/i.test(r)) add('srtBoot', lv, {}, r); else if (/driver/i.test(r)) add('srtDriver', lv, {}, r); else if (/(disk|volume)/i.test(r)) add('srtDisk', lv, {}, r); else add('srtOther', 'info', { text: r.slice(0, 200) }, r); }
    // --- boot partition
    const b = f.boot || {}; if (!b.known) add('bootUnknown', 'info'); else if (!b.there) add(f.style === 'GPT' ? 'noEsp' : 'noActive', 'warn'); else if (b.unread) add('bootUnread', 'warn'); else {
      const main = (b.files || []).filter(x => !/bootx64/i.test(x.f) && (x.state === 'gone' || x.state === 'damaged')); if (main.length) add('bootFilesBad', 'problem', { files: main.map(x => short(x.f)).join(', ') });
      const c = b.bcd; if (c) { if (c.bad && c.bad !== 'unread') add('bcdBad', 'problem', {}, c.bad); else if (c.loaders) { if (!c.loaders.length) add('bcdEmpty', 'problem'); else { const cur = c.loaders.find(l => l.id === c.def) || c.loaders[0]; if (cur.safe != null) add('safeBoot', 'problem', { id: cur.id }); if (c.loaders.every(l => l.at === 'no')) add('bcdOther', 'warn'); } } } }
    // --- updates, setup, sign-in, sleep
    const u = f.update || {}, half = (u.half || []).length, start = Math.max(ts(log.start), lastUse), recent = (u.list || []).filter(x => x.at && x.at > start - 7 * DAY && [0x70, 0x80, 0x60, 0x65].includes(x.state));
    if (u.pending || half) add('updatePending', out.some(x => x.code === 'srtUpdate') ? 'problem' : 'warn', { date: u.pendingAt ? new Date(u.pendingAt).toISOString().slice(0, 10) : '', n: half }); if (recent.length) add('updateRecent', 'info', { names: names(recent.map(x => `${x.name} (${x.date})`)) });
    if (f.setup && (f.setup.running || f.setup.type)) add('setupStuck', 'problem');
    const g = f.signin; if (g && g.read) {
      const sh = String(g.shell == null ? '' : g.shell).trim(), ui = String(g.userinit == null ? '' : g.userinit).trim(), okUi = /^"?(%systemroot%\\|%windir%\\|[a-z]:\\windows\\)?(system32\\)?userinit(\.exe)?"?\s*,?/i; if (!/^"?(%systemroot%\\|%windir%\\|[a-z]:\\windows\\)?explorer\.exe"?$/i.test(sh)) add('shellWrong', 'problem', { v: sh || '-' });
      if (!okUi.test(ui)) add('userinitWrong', 'problem', { v: ui || '-' }); else { const extra = ui.replace(okUi, '').replace(/^[\s,]+|[\s,]+$/g, ''); if (extra) add('signInExtra', 'warn', { v: extra }); } if ((g.debug || []).length) add('signInBlocked', 'problem', { v: g.debug.map(x => `${x.name} → ${x.by}`).join(', ') });
    }
    if (f.sleep) add('sleeping', 'warn'); const pw = sum(x => /Kernel-Power/i.test(x.src) && x.id === 41); if (pw >= 3) add('powerLoss', 'warn', { n: pw }); const wh = sum(x => /WHEA/i.test(x.src)); if (wh) add('whea', wh >= 5 ? 'problem' : 'warn', { n: wh });
    if ((f.errors || []).length) add('partUnread', 'info', { n: f.errors.length }, f.errors.join('; ')); out.sort((x, y) => RANK[x.level] - RANK[y.level]);
    const level = out.some(x => x.level === 'problem') ? 'problem' : out.some(x => x.level === 'warn') ? 'warn' : 'ok'; return { level, findings: out, causes: causes(out), repairs: repairs(out, f) };
  }

  /* Best first. high = one of these red findings proves it; medium = points to it. 'bsod:<kind>' = the last blue screen is of that kind. */
  const CAUSES = [
    { key: 'disk', high: ['diskErrors'], medium: ['bsod:disk', 'srtDisk', 'hiveUnread'] }, { key: 'registry', high: ['hiveBad', 'hiveGone', 'noControlSet'], medium: ['srtRegistry', 'bsod:registry', 'hiveDoubt'] },
    { key: 'bootFiles', high: ['bootFilesBad', 'bcdBad', 'bcdEmpty'], medium: ['bcdOther', 'srtBoot', 'noEsp', 'noActive', 'bootUnread'] }, { key: 'safeMode', high: ['safeBoot'], medium: [] },
    { key: 'windowsFiles', high: ['coreGone', 'coreBad', 'coreChanged', 'srtFile'], medium: ['bsod:windowsFiles', 'bsod:sysfiles', 'driverBad'] }, { key: 'diskDriver', high: ['coreDriverOff', 'filterGone', 'storageOff'], medium: ['bsod:diskDriver', 'driverGone'] },
    { key: 'driver', high: ['crashDriver', 'driverGone', 'driverBad', 'srtDriver'], medium: ['bsod:driver', 'filterInput'] }, { key: 'update', high: ['srtUpdate', 'updatePending'], medium: [] }, { key: 'setup', high: ['setupStuck'], medium: [] },
    { key: 'signIn', high: ['shellWrong', 'userinitWrong', 'signInBlocked'], medium: ['signInExtra'] }, { key: 'space', high: ['spaceNone'], medium: ['spaceLow'] }, { key: 'fileSystem', high: [], medium: ['bsod:fileSystem', 'fsErrors', 'fsDirty'] }, { key: 'sleep', high: [], medium: ['sleeping'] },
    { key: 'hardware', high: ['whea'], medium: ['bsod:hardware', 'bsod:ram', 'powerLoss'] }
  ];
  function causes(list) {
    const hit = (c, lv) => list.filter(f => lv.includes(f.level) && (f.code === c || (c.startsWith('bsod:') && f.code === 'bsod' && f.vars.kind === c.slice(5)))), out = [];
    for (const c of CAUSES) { const hi = c.high.flatMap(x => hit(x, ['problem'])), me = c.high.flatMap(x => hit(x, ['warn'])).concat(c.medium.flatMap(x => hit(x, ['problem', 'warn']))); if (hi.length || me.length) out.push({ key: c.key, sure: hi.length ? 'high' : 'medium', codes: [...new Set(hi.concat(me).map(x => x.code))] }); }
    out.sort((a, b) => (a.sure === b.sure ? 0 : a.sure === 'high' ? -1 : 1)); if (out.every(c => c.key === 'sleep')) out.unshift({ key: 'notDisk', sure: 'medium', codes: [] });   // "sleeping" is normal after a shutdown with Fast Startup
    return out;
  }
  const REPAIRS = {
    bootFiles: ['bootFilesBad', 'bcdBad', 'bcdEmpty', 'bcdOther', 'srtBoot'], safeOff: ['safeBoot'], registry: ['hiveBad', 'hiveGone', 'srtRegistry', 'hiveDoubt'], storageOn: ['storageOff', 'coreDriverOff'], filterFix: ['filterGone', 'filterInput'], driverOff: ['crashDriver', 'driverGone', 'driverBad', 'srtDriver'],
    updateRevert: ['updatePending', 'srtUpdate'], updateUndo: ['srtUpdate'], sysFiles: ['coreGone', 'coreBad', 'coreChanged', 'srtFile', 'driverBad'], signIn: ['shellWrong', 'userinitWrong', 'signInBlocked', 'signInExtra'], fileSystem: ['fsErrors', 'fsDirty', 'srtDisk'], space: ['spaceNone', 'spaceLow'], hiberOff: ['sleeping']
  };
  const MORE = ['bootFiles', 'storageOn', 'driverOff', 'updateUndo', 'sysFiles', 'fileSystem'];   // also without a finding, for the technician who knows more
  /** -> [{ key, suggested }]. Nothing when the disk is failing, and nothing on the PC the app runs on. */
  function repairs(list, f) {
    if (f.live || list.some(x => x.code === 'diskErrors' && x.level === 'problem')) return []; const seen = c => list.some(x => x.code === c && x.level !== 'info'), top = list.find(x => x.code === 'bsod' && x.level !== 'info'), kind = top && top.vars.kind;
    const can = { bootFiles: !!(f.boot && f.boot.there), registry: (f.copies || []).some(c => ['damaged', 'gone', 'doubt'].includes(((f.hives || {})[c.hive] || {}).state)), driverOff: offItems(f).length > 0, updateUndo: undoItems(f).length > 0 }, sug = k => REPAIRS[k].some(seen) || (k === 'storageOn' && kind === 'diskDriver') || (k === 'sysFiles' && kind === 'windowsFiles') || (k === 'fileSystem' && kind === 'fileSystem');
    return Object.keys(REPAIRS).filter(k => can[k] !== false).map(k => ({ key: k, suggested: sug(k) })).filter(r => r.suggested || MORE.includes(r.key));
  }
  /** Drivers that may be turned off: never from Microsoft, never what the disk needs. Blamed and broken ones are ticked. */
  function offItems(f) {
    const blamed = new Set((f.crash ? D.crashDrivers(f.crash) : []).map(x => x.name.toLowerCase())); return ((f.svc || {}).drivers || []).filter(mayTurnOff).map(d => { const file = short(d.file || d.name).toLowerCase(); return { id: d.name, name: `${d.name} (${short(d.file || '')})`, maker: d.maker || '', state: d.state, on: blamed.has(file) || d.state === 'gone' || d.state === 'damaged' || d.state === 'changed' }; }).sort((a, b) => b.on - a.on);
  }
  /** Updates of the last 30 days before it stopped; not the ones Windows never lets go (0x80) or that are already replaced. */
  function undoItems(f) { const l = (f.update || {}).list || [], t = Math.max(...l.map(x => x.at || 0), 0); return l.filter(x => [0x70, 0x60, 0x65].includes(x.state) && x.at > t - 30 * DAY && !/ServicingStack/i.test(x.id)).slice(0, 12).map(x => ({ id: x.id, name: `${x.name} · ${x.date}`, on: false })); }
  return { analyze, causes, repairs, offItems, undoItems, mayTurnOff, CAUSES, REPAIRS, MORE, CODE };
});
