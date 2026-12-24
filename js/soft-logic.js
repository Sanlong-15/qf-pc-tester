/* 3.1.0 verdicts for the four software areas: every program, hidden start places, Windows parts, error logs. Pure; adds itself to QFDeep.
   A result may also carry list: [{ level, name, sub, note, vars }] = every single thing that was looked at, shown under the findings. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./deep-logic.js'));
  else Object.assign(root.QFDeep, factory(root.QFDeep));
})(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const { F, finish, naResult, shortenPath } = D, RANK = { problem: 3, warn: 2, gone: 1, ok: 0 }, uniq = a => [...new Set(a)], clip = (s, n = 110) => (s.length > n ? s.slice(0, n) + '…' : s), names = (a, n = 6) => uniq(a).slice(0, n).join(', ') + (uniq(a).length > n ? ' +' + (uniq(a).length - n) : '');
  const listed = (r, list, max = 80) => { r.list = list.sort((a, b) => RANK[b.level] - RANK[a.level]).slice(0, max); return r; }, count = list => list.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map());

  // ---- area 22: every program ----
  const PARTS = { vc14: 'Visual C++ 2015-2022', vc12: 'Visual C++ 2013', vc11: 'Visual C++ 2012', vc10: 'Visual C++ 2010', directx: 'DirectX 9' };
  const partName = p => { const [k, bits] = String(p).split('.'), n = /^net(\d+)(core)?$/.exec(k); return (n ? (n[2] ? '.NET Runtime ' : '.NET Desktop Runtime ') + n[1] : PARTS[k] || k) + (bits ? ` (${bits})` : ''); };
  function analyzeApps(f) {
    if (f.na) return naResult(f.na); const out = [], P = f.programs || [], by = s => P.filter(p => p.state === s);
    by('changed').forEach(p => out.push(F('appChanged', 'problem', { name: p.name }, shortenPath(p.file, f.home))));
    by('damaged').forEach(p => out.push(F('appDamaged', 'problem', { name: p.name }, shortenPath(p.file, f.home))));
    const need = new Map(); by('needs').forEach(p => p.parts.forEach(x => need.set(x, (need.get(x) || []).concat(p.name)))); for (const [x, who] of need) out.push(F('appNeeds', 'problem', { part: partName(x), names: names(who) }, x));
    if (by('gone').length) out.push(F('appGone', 'warn', { n: by('gone').length, names: names(by('gone').map(p => p.name)) }));
    (f.hangs || []).filter(h => h.n >= 5).slice(0, 5).forEach(h => out.push(F('appHang', 'warn', { name: h.app, n: h.n })));
    const times = (l, p) => { const b = p.file.split('\\').pop().toLowerCase(); return (l || []).filter(x => String(x.app).toLowerCase() === b).reduce((a, x) => a + x.n, 0); };
    return listed(finish(out, 'appsOk', { n: P.length }), P.map(p => { const c = times(f.crashes, p), h = times(f.hangs, p); return { level: { changed: 'problem', damaged: 'problem', needs: 'problem', gone: 'warn' }[p.state] || (h >= 5 || c >= 5 ? 'warn' : 'ok'), name: p.name, sub: p.maker || '', note: p.state === 'ok' ? (c || h ? 'apCrash' : 'apOk') : { changed: 'apChanged', damaged: 'apDamaged', needs: 'apNeeds', gone: 'apGone' }[p.state], vars: p.state === 'needs' ? { part: p.parts.map(partName).join(', ') } : { c, h } }; }));
  }

  // ---- area 23: hidden start places ----
  const DANGER = [/powershell[^|]*\s-e(nc?|ncodedcommand|c)?\s+["']?[A-Za-z0-9+/=]{40,}/i, /downloadstring|downloadfile|frombase64string|\biex\b\s*[(&$"']|invoke-expression|invoke-webrequest[^|]*\|\s*iex/i, /mshta(\.exe)?["']?\s+["']?(https?:|javascript:|vbscript:)/i, /(javascript|vbscript):/i, /regsvr32[^|]*[/-]i:["']?https?:/i, /bitsadmin[^|]*\/transfer[^|]*http/i, /certutil[^|]*-urlcache/i];
  const FAKE = { svchost: 1, lsass: 1, csrss: 1, services: 1, smss: 1, winlogon: 1, wininit: 1, spoolsv: 1, taskhostw: 1, taskhost: 1, dwm: 1, conhost: 1, rundll32: 1, explorer: 2, ctfmon: 1, sihost: 1 };
  const LOOSE = /\\(appdata|temp|tmp|downloads|programdata|\$recycle\.bin)\\|^[a-z]:\\users\\public\\|^[a-z]:\\[^\\]+$/i, SCRIPT = /\.(vbs|vbe|js|jse|wsf|hta|ps1|bat|cmd|scr)$/i;
  const MS = /^microsoft( corporation| windows.*)?$/i, KNOWN_WMI = /^(SCM Event Log Consumer|BVTConsumer|NTEventLogEventConsumer|Dell Command.*)$/i;
  /** One start place -> { level, why }. Nothing is called a virus: red = very unusual for honest programs, yellow = maker not known in a place where programs do not belong. */
  function rateStart(x, root) {
    const R = String(root || 'C:\\Windows').toLowerCase(), file = String(x.file || ''), lo = file.toLowerCase(), base = (lo.split('\\').pop() || '').replace(/\.exe$/, ''), dir = lo.slice(0, lo.lastIndexOf('\\')), cmd = String(x.cmd || ''), valid = /^valid$/i.test(x.status || ''), known = valid ? x.maker || x.company : '';
    const inWin = dir === R + '\\system32' || dir === R + '\\syswow64' || dir.startsWith(R + '\\winsxs');
    if (x.kind === 'winlogon') { const w = cmd.trim().replace(/,\s*$/, '').toLowerCase().replace(/"/g, ''), good = x.name === 'Shell' ? [R + '\\explorer.exe', 'explorer.exe'] : x.name === 'Userinit' ? [R + '\\system32\\userinit.exe', 'userinit.exe', '%systemroot%\\system32\\userinit.exe'] : []; return !w ? { level: 'ok', why: 'stCmd' } : good.includes(w) ? { level: 'ok', why: 'stWindows' } : { level: 'problem', why: 'stWinlogon' }; }   // 4.5.3 empty: Windows did not tell it
    if (x.kind === 'ifeo') return /vsjitdebugger|procexp|procmon|windbg/i.test(cmd) || (valid && !x.via) ? { level: 'ok', why: 'stKnown' } : { level: 'problem', why: 'stIfeo' };
    if (x.kind === 'wmi') return KNOWN_WMI.test(x.name) ? { level: 'ok', why: 'stWindows' } : { level: x.where === 'script' || x.via || DANGER.some(r => r.test(cmd)) ? 'problem' : 'warn', why: 'stWmi' };
    if (DANGER.some(r => r.test(cmd))) return { level: 'problem', why: 'stDanger' };
    if (/^hashmismatch$/i.test(x.status || '')) return { level: 'problem', why: 'stChanged' };
    if (/^[a-z]:\\/.test(lo) && FAKE[base] && !(FAKE[base] === 2 && dir === R) && !inWin) return { level: 'problem', why: 'stFake' };
    if (x.exists === false) return { level: 'gone', why: 'stGone' };
    if (SCRIPT.test(lo) && LOOSE.test(lo)) return { level: /\.(bat|cmd|ps1)$/i.test(lo) ? 'warn' : 'problem', why: 'stScript' };   // shops make .bat files too
    if (valid) return { level: 'ok', why: MS.test(known) ? 'stWindows' : 'stKnown' };
    if (!file) return { level: 'ok', why: x.kind === 'task' && /^\\Microsoft\\/i.test(x.name) ? 'stWindows' : 'stCmd' };
    if (x.exists == null || inWin || dir.startsWith(R + '\\')) return { level: x.exists && !x.company && x.kind !== 'task' ? 'warn' : 'ok', why: x.exists && !x.company ? 'stUnknown' : 'stWindows' };   // Windows 7 cannot check its own files this way
    if (x.kind === 'appinit') return { level: 'problem', why: 'stAppinit' };
    return LOOSE.test(lo) || !x.company ? { level: 'warn', why: 'stUnknown' } : { level: 'ok', why: 'stUnsigned' };
  }
  // Never offered for turning off: protection, sound, touchpad, graphics, keyboard, Bluetooth, and everything from Microsoft
  const KEEP = /defend|security|antivir|anti-?virus|norton|symantec|mcafee|kasper|avast|avg|eset|bitdefend|trend ?micro|sophos|malwarebytes|panda|webroot|firewall|realtek|audio|sound|dolby|nahimic|waves|synaptics|elan|touchpad|alps|nvidia|\bamd\b|advanced micro|intel|bluetooth|keyboard|hotkey|keyman|khmer|unikey/i;
  const CAN_OFF = ['run', 'folder', 'task', 'service', 'appinit', 'ifeo', 'winlogon'];
  function mayTurnOff(x, r) { if (x.off || !CAN_OFF.includes(x.kind) || r.why === 'stWindows' || (MS.test(x.maker || '') && /^valid$/i.test(x.status || '') && !x.via && r.level === 'ok')) return false; return r.level === 'problem' || !KEEP.test([x.name, x.maker, x.company, x.file].join(' ')); }
  const CODE = { stWinlogon: 'startWinlogon', stIfeo: 'startIfeo', stWmi: 'startWmi', stDanger: 'startDanger', stChanged: 'startChanged', stFake: 'startFake', stScript: 'startScript', stAppinit: 'startAppinit' };
  function analyzeAutostart(f) {
    if (f.na) return naResult(f.na); const out = [], rated = (f.items || []).map(x => [x, rateStart(x, f.root)]), on = rated.filter(([x]) => !x.off);
    on.filter(([, r]) => CODE[r.why]).slice(0, 12).forEach(([x, r]) => out.push(F(CODE[r.why], r.level, { name: x.name }, clip(shortenPath(x.file && r.why !== 'stDanger' && r.why !== 'stWmi' ? x.file : x.cmd, f.home)))));
    const un = on.filter(([, r]) => r.why === 'stUnknown' && r.level === 'warn').map(([x]) => x.name); if (un.length) out.push(F('startUnknown', 'warn', { n: uniq(un).length, names: names(un) }));
    (f.extensions || []).forEach(x => out.push(F('extSide', 'warn', { name: x.name, browser: x.browser })));
    const shown = rated.filter(([x, r]) => r.level !== 'ok' || r.why !== 'stWindows');
    return listed(finish(out, 'startOk', { n: on.length }), shown.map(([x, r]) => ({ level: x.off ? 'ok' : r.level, name: x.name, sub: [x.maker || x.company || '', clip(shortenPath(x.file || x.cmd, f.home))].filter(Boolean).join(' · '), note: x.off ? 'stOff' : r.why, where: 'pl_' + x.kind })).concat((f.extensions || []).map(x => ({ level: 'warn', name: x.name, sub: x.browser, note: 'stExt', where: 'pl_ext' }))));
  }

  // ---- area 24: Windows parts ----
  const CORE = ['RpcSs', 'DcomLaunch', 'SamSs', 'EventLog', 'Power', 'ProfSvc', 'Schedule', 'Winmgmt', 'CryptSvc', 'LanmanWorkstation', 'Dhcp', 'Dnscache', 'nsi', 'BFE', 'mpssvc', 'Audiosrv', 'AudioEndpointBuilder', 'wuauserv', 'BITS', 'TrustedInstaller', 'msiserver', 'PlugPlay', 'AppXSvc'];
  const ENDS = { 7601: ['Windows 7', '2020-01-14'], 9200: ['Windows 8', '2016-01-12'], 9600: ['Windows 8.1', '2023-01-10'], 19044: ['Windows 10', '2025-10-14'], 19045: ['Windows 10', '2025-10-14'], 22000: ['Windows 11 21H2', '2023-10-10'], 22621: ['Windows 11 22H2', '2024-10-08'], 22631: ['Windows 11 23H2', '2025-11-11'], 26100: ['Windows 11 24H2', '2026-10-13'], 26200: ['Windows 11 25H2', '2027-10-12'], 26300: ['Windows 11 26H2', '2028-10-10'], 28000: ['Windows 11 26H1', '2028-03-14'] };   // Home and Pro, learn.microsoft.com, read 2026-12-17
  const day = s => Date.parse(String(s || '').slice(0, 10));
  function analyzeWinparts(f) {
    if (f.na) return naResult(f.na); const out = [], list = [], now = Date.parse(f.now) || Date.now(), os = f.os || {}, put = (part, level, vars) => list.push({ level, name: 'wp_' + part, text: true, note: level === 'ok' ? 'wpOk' : 'wpBad', vars: vars || {} });
    const bad = (part, code, level, vars, ev) => { out.push(F(code, level, vars, ev)); if (!list.some(x => x.name === 'wp_' + part)) put(part, level); else if (RANK[level] > RANK[list.find(x => x.name === 'wp_' + part).level]) Object.assign(list.find(x => x.name === 'wp_' + part), { level, note: 'wpBad' }); }, good = part => { if (!list.some(x => x.name === 'wp_' + part)) put(part, 'ok'); };
    const s = f.services || [], opt = s.filter(x => x.optional), off = s.filter(x => x.off && !x.optional), still = s.filter(x => !x.off && x.stopped);
    if (off.length) bad('services', 'svcDisabled', off.some(x => CORE.includes(x.id)) ? 'problem' : 'warn', { n: off.length, names: names(off.map(x => x.name)) }); if (still.length) bad('services', 'svcStopped', still.some(x => CORE.includes(x.id)) ? 'problem' : 'warn', { n: still.length, names: names(still.map(x => x.name)) }); if (f.checked) good('services'); if (opt.length) out.push(F('svcOptional', 'ok', { names: names(opt.map(x => x.name)) }));
    if (f.spool) { if (f.spool.old > 0) bad('printing', 'printStuck', 'warn', { n: f.spool.files }); good('printing'); } if (f.printer && f.printer.offline) bad('printing', 'printerOffline', 'warn', { name: f.printer.name });
    if (f.search) { if (f.search === 'err') bad('search', 'searchBroken', 'warn'); good('search'); }
    if (os.build >= 10240) { if ((f.appx || []).length) bad('apps', 'appxBroken', 'problem', { names: names(f.appx.map(n => n.replace(/^Microsoft\.(Windows\.)?/, ''))) }); good('apps'); }
    if (f.updated || f.updateErr) { const d = f.updated && !f.updateErr ? Math.round((now - day(f.updated)) / 864e5) : null; if (f.updateErr) bad('updates', 'updateBroken', 'warn'); else if (d > 90) bad('updates', 'updateOld', 'warn', { days: d }); good('updates'); }
    const e = ENDS[os.build]; if (e && !/^(Enterprise|Education|IoTEnterprise|Server)/i.test(os.edition || '')) { if (now > day(e[1])) bad('support', 'winEnded', 'warn', { name: e[0], date: e[1] }); else if (day(e[1]) - now < 90 * 864e5) bad('support', 'winEnding', 'warn', { name: e[0], date: e[1] }); good('support'); }
    if (f.profile) { if (f.profile.temp) bad('profile', 'profileTemp', 'problem'); else if (f.profile.baks) bad('profile', 'profileBak', 'warn', { n: f.profile.baks }); good('profile'); } if (f.adminOn) bad('profile', 'adminOn', 'warn');
    if (f.clock != null) { const a = Math.abs(f.clock); if (a > 120) bad('clock', 'clockWrong', a > 300 ? 'problem' : 'warn', { min: Math.round(a / 60) }); if (f.clock < -43200 * 2) bad('clock', 'clockBattery', 'warn', { days: Math.round(a / 86400) }); good('clock'); }   // days behind: the board lost the time
    if (f.wmi) { if (f.wmi === 'bad') bad('wmi', 'wmiBroken', 'problem'); good('wmi'); }
    if (f.net != null) { if (f.net < 461808) bad('net', f.net ? 'netOld' : 'netNone', 'warn'); good('net'); }
    if (f.recovery != null) { if (!f.recovery) bad('recovery', 'reOff', 'warn'); good('recovery'); }
    if (f.blocked) { if (f.blocked.length && !f.managed) bad('tools', 'toolsBlocked', 'problem', { names: names(f.blocked) }); good('tools'); } if (f.exe === 'bad') bad('tools', 'exeBroken', 'problem'); if (f.path === false) bad('tools', 'pathBroken', 'problem');
    if (!out.some(x => x.level !== 'ok')) out.push(F('winpartsOk', 'ok', { n: list.length }));
    return listed(finish(out), list);
  }

  // ---- area 25: error logs ----
  // "source|id" or "source|*" -> [text, kind]. kind: harmless | see:<area> | watch (explained, counted) | a finding code with a limit
  const L = {}, add = (src, ids, text, kind) => src.forEach(s => String(ids).split(',').forEach(i => { L[(s + '|' + i).toLowerCase()] = [text, kind]; }));
  add(['Microsoft-Windows-DistributedCOM', 'DCOM'], '10016,10010,10005', 'dcom', 'harmless'); add(['Schannel'], '*', 'schannel', 'harmless'); add(['Microsoft-Windows-Perflib', 'PerfNet', 'PerfOS', 'PerfDisk', 'PerfProc'], '*', 'perf', 'harmless'); add(['Microsoft-Windows-DeviceSetupManager'], '*', 'devmeta', 'harmless'); add(['Microsoft-Windows-TPM-WMI'], '*', 'tpm', 'harmless'); add(['Microsoft-Windows-Store', 'Microsoft-Windows-AppModel-Runtime', 'Microsoft-Windows-AppReadiness', 'Microsoft-Windows-AppXDeployment-Server', 'Microsoft-Windows-AppModel-State'], '*', 'store', 'see:winparts'); add(['Microsoft-Windows-Kernel-EventTracing', 'Microsoft-Windows-Diagnostics-Networking', 'Microsoft-Windows-Biometrics', 'Microsoft-Windows-CAPI2', 'Microsoft-Windows-CertificateServicesClient-CertEnroll', 'Microsoft-Windows-AAD', 'Microsoft-Windows-User Device Registration', 'Microsoft-Windows-DeviceManagement-Enterprise-Diagnostics-Provider', 'Microsoft-Windows-Shell-Core', 'Microsoft-Windows-PushNotifications-Platform', 'Microsoft-Windows-SettingSync', 'Microsoft-Windows-TWinUI', 'Microsoft-Windows-Security-LessPrivilegedAppContainer', 'Microsoft-Windows-WMI-Activity'], '*', 'noise', 'harmless');
  add(['Service Control Manager'], '7000,7001,7009,7011,7022,7023,7024,7026,7031,7032,7034,7038,7043', 'service', 'logService:10'); add(['Microsoft-Windows-Kernel-Power'], '41', 'power', 'see:crashes'); add(['EventLog'], '6008', 'power', 'see:crashes'); add(['BugCheck', 'Microsoft-Windows-WER-SystemErrorReporting'], '1001', 'bluescreen', 'see:crashes');
  add(['Disk', 'storahci', 'stornvme', 'nvme', 'iaStorA', 'iaStorAC', 'iaStorVD', 'atapi', 'partmgr'], '*', 'disk', 'see:hw'); add(['Ntfs', 'Microsoft-Windows-Ntfs', 'exFAT', 'FastFat'], '*', 'filesystem', 'see:hw'); add(['Microsoft-Windows-WHEA-Logger'], '*', 'whea', 'see:hw'); add(['Display', 'nvlddmkm', 'amdkmdag', 'amdwddmg', 'igfx', 'igfxn'], '*', 'graphics', 'see:gpu'); add(['Microsoft-Windows-Kernel-Processor-Power'], '*', 'throttle', 'see:hw');
  add(['Application Error', 'Windows Error Reporting'], '*', 'crash', 'see:apps'); add(['Application Hang'], '*', 'hang', 'see:apps'); add(['.NET Runtime'], '*', 'dotnet', 'see:apps'); add(['SideBySide'], '*', 'sidebyside', 'logSxs:3'); add(['MsiInstaller'], '*', 'msi', 'watch');
  add(['Microsoft-Windows-WindowsUpdateClient'], '*', 'update', 'see:slow'); add(['Microsoft-Windows-Security-SPP'], '*', 'activation', 'see:programs'); add(['Microsoft-Windows-WLAN-AutoConfig', 'Netwtw10', 'Netwtw08', 'Netwtw06', 'Netwtw04', 'Netwtw14'], '*', 'wifi', 'see:net'); add(['Microsoft-Windows-Dhcp-Client', 'Microsoft-Windows-DHCPv6-Client', 'Dhcp'], '*', 'dhcp', 'see:net'); add(['Tcpip'], '4199', 'ipconflict', 'logIp:1'); add(['Tcpip', 'NetBT', 'Server', 'bowser'], '*', 'network', 'watch');
  add(['Microsoft-Windows-Time-Service'], '*', 'time', 'see:winparts'); add(['ESENT'], '*', 'database', 'watch'); add(['Microsoft-Windows-Search', 'Microsoft-Windows-Search-ProfileNotify'], '*', 'search', 'see:winparts'); add(['Microsoft-Windows-PrintService'], '*', 'print', 'see:winparts'); add(['VSS', 'volsnap', 'SPP'], '*', 'shadow', 'logShadow:3'); add(['Microsoft-Windows-User Profiles Service'], '1500,1502,1504,1505,1508,1511,1515', 'profile', 'logProfile:1'); add(['Microsoft-Windows-Kernel-General'], '5,6,11', 'registry', 'logRegistry:1'); add(['volmgr'], '*', 'nodump', 'watch');
  add(['BTHUSB', 'BthEnum', 'Microsoft-Windows-Bluetooth-Policy', 'ibtusb', 'BTHLEEnum'], '*', 'bluetooth', 'see:devices'); add(['Microsoft-Windows-USB-USBHUB3', 'Microsoft-Windows-USB-USBXHCI', 'USBHUB3', 'usbhub'], '*', 'usb', 'see:devices'); add(['Microsoft-Windows-Windows Defender'], '*', 'defender', 'see:security'); add(['Microsoft-Windows-TaskScheduler'], '*', 'task', 'watch'); add(['Microsoft-Windows-GroupPolicy'], '*', 'policy', 'watch'); add(['ACPI', 'Microsoft-Windows-Kernel-Acpi'], '*', 'bios', 'watch'); add(['Microsoft-Windows-Kernel-PnP', 'Microsoft-Windows-DriverFrameworks-UserMode', 'Microsoft-Windows-UserPnp'], '*', 'driver', 'see:drivers'); add(['Microsoft-Windows-Winlogon'], '*', 'winlogon', 'watch'); add(['Microsoft-Windows-BitLocker-API', 'Microsoft-Windows-BitLocker-Driver'], '*', 'bitlocker', 'watch'); add(['Microsoft-Windows-ResourcePublication', 'Microsoft-Windows-HttpService', 'Microsoft-Windows-HttpEvent'], '*', 'noise', 'harmless');
  const explain = e => L[(e.src + '|' + e.id).toLowerCase()] || L[(e.src + '|*').toLowerCase()] || null;
  function analyzeLogs(f) {
    if (f.na) return naResult(f.na); const out = [], ev = f.events || [], sum = new Map(), list = [];
    for (const e of ev) { const x = explain(e), k = x ? x[0] : e.src + ' ' + e.id, had = list.find(y => y.key === k), lim = x && /^(log\w+):(\d+)$/.exec(x[1]);
      if (had) { had.n += e.n; if (e.last > had.last) had.last = e.last; if (e.first < had.first) had.first = e.first; } else list.push({ key: k, n: e.n, first: e.first, last: e.last, kind: x ? x[1] : 'unknown', src: e.src, id: e.id, text: x ? x[0] : null, sample: e.text || '', critical: e.critical });
      if (lim) { const y = sum.get(lim[1]) || { n: 0, lim: +lim[2], text: e.text, last: e.last }; y.n += e.n; sum.set(lim[1], y); } }
    for (const [code, y] of sum) if (y.n >= y.lim) out.push(F(code, code === 'logProfile' || code === 'logRegistry' ? 'problem' : 'warn', { n: y.n }, shortenPath(String(y.text || '').slice(0, 160), f.home)));
    list.filter(x => x.kind === 'unknown' && x.n >= 100).sort((a, b) => b.n - a.n).slice(0, 3).forEach(x => out.push(F('logMany', 'warn', { n: x.n, src: x.src, id: x.id }, shortenPath(x.sample.slice(0, 160), f.home))));
    const flagged = new Set(out.map(x => x.code)), rows = list.sort((a, b) => b.n - a.n).map(x => { const c = /^(log\w+):/.exec(x.kind), hit = (c && flagged.has(c[1])) || (x.kind === 'unknown' && x.n >= 100); return { level: hit ? 'warn' : 'ok', name: x.text ? 'lg_' + x.text : `${x.src} ${x.id}`, text: !!x.text, sub: x.text ? x.src : shortenPath(x.sample.slice(0, 140), f.home), note: x.kind === 'harmless' ? 'lgHarmless' : /^see:/.test(x.kind) ? 'lgSee' : x.kind === 'unknown' ? 'lgUnknown' : 'lgWatch', vars: { n: x.n, last: x.last, area: /^see:/.test(x.kind) ? x.kind.slice(4) : undefined } }; });
    return listed(finish(out, 'logsOk', { n: f.logs || 0, total: f.total || 0 }), rows, 60);
  }
  return { analyzeApps, analyzeAutostart, analyzeWinparts, analyzeLogs, rateStart, mayTurnOff, partName, explainLog: explain, WIN_ENDS: ENDS, LOG_TEXTS: uniq(Object.values(L).map(x => x[0])), _count: count };
});
