/* 3.2.0 verdicts for the hardware areas: all parts together, fake or wrong parts, board, heavy 3D, big copy, real size. Pure; adds itself to QFDeep. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./deep-logic.js'));
  else Object.assign(root.QFDeep, factory(root.QFDeep));
})(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  const { F, finish, naResult } = D, RANK = { problem: 3, warn: 2, ok: 0 }, listed = (r, list) => { r.list = list.sort((a, b) => RANK[b.level] - RANK[a.level]).slice(0, 60); return r; };
  const clock = s => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
  const tb = b => (b >= 1e12 ? Math.round(b / 1e11) / 10 + ' TB' : Math.round(b / 1e9) + ' GB');

  // ---- area 26: all parts together ----
  function analyzeBurn(f) {
    if (f.na) return naResult(f.na); const out = [];
    if (f.died) { const temp = [f.cpuT != null ? `CPU ${Math.round(f.cpuT)} °C` : '', f.gpuT != null ? `GPU ${Math.round(f.gpuT)} °C` : ''].filter(Boolean).join(', '); out.push(f.reboot ? F('burnReboot', 'warn', { time: clock(f.sec) }) : F('burnDied', 'problem', { time: clock(f.sec), parts: (f.parts || []).map(p => p.toUpperCase()).join(' + ') }, temp)); if (!f.reboot && f.cpuT >= 95) out.push(F('burnHot', 'problem', { t: Math.round(f.cpuT) })); if (!f.reboot && f.errors && f.errors.cpu) out.push(F('burnCpu', 'problem', { n: f.errors.cpu })); return finish(out); }
    const c = f.cpu || {}, r = f.ram, g = f.gpu || {}, bad = (c.errors || []).reduce((a, x) => a + x.n, 0);
    if (bad) out.push(F('burnCpu', 'problem', { n: bad }, (c.errors || []).map(x => `core ${x.core}: ${x.n}`).join(', '))); else if (c.crashed) out.push(F('burnCpuStop', 'warn', { n: c.crashed }));
    if (r && r.errors) out.push(F('burnRam', 'problem', { n: r.errors })); if (g.lost) out.push(F('burnGpuLost', 'problem')); if (g.badFrames) out.push(F('burnGpu', 'problem', { n: g.badFrames, of: g.frames }));
    (f.disks || []).forEach(d => { if (d.unreadable) out.push(F('readErrors', 'problem', { name: d.name, n: d.unreadable })); else if (d.slow >= 10) out.push(F('slowAreas', 'warn', { name: d.name, n: d.slow })); });
    if (f.whea) out.push(F('burnWhea', f.whea >= 5 ? 'problem' : 'warn', { n: f.whea }));
    if (f.why === 'tooHot') out.push(F('burnTooHot', 'problem', { t: Math.round(f.maxT) })); else if (f.maxT >= 98) out.push(F('burnHot', 'warn', { t: Math.round(f.maxT) })); if (f.why === 'battery') out.push(F('burnPower', 'problem')); if (g.dropPct >= 35) out.push(F('burnGpuSlow', 'warn', { drop: Math.round(g.dropPct) }));
    const info = { time: clock(f.sec || 0), t: f.maxT == null ? '?' : Math.round(f.maxT) };
    if (!out.length) out.push(F((f.sec || 0) >= (f.planned || 0) * 0.95 ? 'burnOk' : 'burnOkShort', 'ok', info)); return finish(out);
  }

  // ---- area 27: fake or wrong parts ----
  // Intel Core iN-XYZ: the first digits say the generation; the chip says its model number
  const INTEL = { 42: [2], 58: [3], 60: [4], 69: [4], 70: [4], 61: [5], 71: [5], 78: [6], 94: [6], 142: [7, 8, 10], 158: [7, 8, 9], 165: [10], 166: [10], 126: [10], 125: [10], 167: [11], 140: [11], 141: [11], 151: [12, 13, 14], 154: [12, 13], 183: [13, 14], 186: [13, 14], 191: [13, 14], 37: [1], 30: [1], 26: [1], 44: [1], 46: [1], 31: [1] };
  function cpuCheck(c) {
    if (!c) return null; const m = /Core\(TM\)\s*i[3579][- ]?(\d{3,5})([A-Z]\w*)?/i.exec(c.name), id = /Family (\d+) Model (\d+)/i.exec(c.id || ''); if (c.reg && c.name && c.reg.replace(/\s+/g, ' ') !== c.name.replace(/\s+/g, ' ')) return { code: 'cpuRenamed', level: 'problem', vars: { name: c.name, reg: c.reg } };
    if (!m || !id || +id[1] !== 6 || !INTEL[+id[2]]) return null; const gen = m[1].length === 3 ? 1 : m[1].length === 5 || /^1[0-4]\d\d$/.test(m[1]) ? +m[1].slice(0, 2) : +m[1][0];   // i5-1135G7, i7-1355U: two digits
    return INTEL[+id[2]].includes(gen) ? { ok: true } : { code: 'cpuFake', level: 'problem', vars: { name: c.name, gen: INTEL[+id[2]].join(' / ') } };
  }
  // Cards that fakes most often pretend to be: usual memory in GB
  const VRAM = [[/GTX 1050 Ti(?!.*(Laptop|Max-Q))/i, [4]], [/GTX 1060\b/i, [3, 5, 6]], [/GTX 1070\b/i, [8]], [/GTX 1080 Ti/i, [11]], [/GTX 1080\b(?! Ti)/i, [8]], [/GTX 1650\b/i, [4]], [/GTX 1660\b/i, [6]], [/GTX 960\b(?!M)/i, [2, 4]], [/GTX 970\b(?!M)/i, [4]], [/GTX 980 Ti/i, [6]], [/GTX 750 Ti/i, [1, 2, 4]], [/RTX 2060\b/i, [6, 8, 12]], [/RTX 2070\b/i, [8]], [/RTX 2080 Ti/i, [11]], [/RTX 3060 Ti/i, [8]], [/RTX 3070\b/i, [8]], [/RX 570\b/i, [4, 8, 16]], [/RX 580\b/i, [4, 8, 16]], [/RX 5700\b/i, [8]], [/RX 6600\b/i, [8]]];
  const DX12 = /\b(GTX (9[56-8]0|10[3-8]0|16[56]0)|GT 1030|RTX \d{4}|RX (5[5-9]00|6\d00|7\d00))\b(?!M)/i;
  function gpuCheck(g) {
    const n = g.name || ''; if (DX12.test(n) && g.level && g.level < 12 && g.wddm >= 2) return { code: 'gpuFake', level: 'problem', vars: { name: n, level: g.level } };
    const v = VRAM.find(([r]) => r.test(n)), gb = g.vramMB ? Math.round(g.vramMB / 1024) : null; if (v && gb && !v[1].includes(gb)) return { code: 'gpuVram', level: 'warn', vars: { name: n, gb, usual: v[1].join(' / ') } }; return DX12.test(n) && g.level >= 12 ? { ok: true } : null;
  }
  // NVMe maker numbers (PCI ID list): a big brand always carries its own
  const NV = [[/^samsung/i, [0x144d]], [/^(WD|WDC|WDS|Western|SanDisk)/i, [0x15b7, 0x1c58]], [/^(CT\d|crucial|micron)/i, [0xc0a9, 0x1344]], [/^(SK ?hynix|HFS|HFM)/i, [0x1c5c]], [/^(KIOXIA|KXG|TOSHIBA)/i, [0x1e0f, 0x1179]], [/^INTEL/i, [0x8086, 0x025e]], [/^Seagate/i, [0x1bb1, 0x1987]]];
  const NONAME = /^(sata ?ssd|ssd( ?\d+ ?(gb|tb))?|solid ?state( ?(disk|drive))?|generic.*|nvme( ?ssd)?( ?\d+ ?(gb|tb))?|m\.?2 ?ssd.*|\d+ ?(gb|tb) ?ssd.*|disk|usb ?disk.*)$/i;
  function diskCheck(d) {
    const out = [], name = (d.model || '').trim(), v = d.vendor != null ? NV.find(([r]) => r.test(name)) : null; if (v && !v[1].includes(+d.vendor)) out.push({ code: 'diskFake', level: 'problem', vars: { name, id: '0x' + (+d.vendor).toString(16) } });
    if (d.hours != null && d.hours < 24 && (d.writtenTB >= 5 || d.cycles >= 1000)) out.push({ code: 'diskReset', level: 'warn',   // many SSDs only count busy hours, so only clear cases
      vars: { name, hours: d.hours, tb: d.writtenTB == null ? '?' : d.writtenTB, cycles: d.cycles == null ? '?' : d.cycles } });
    if (NONAME.test(name)) out.push({ code: 'diskNoName', level: 'warn', vars: { name } }); return out;
  }
  function analyzeGenuine(f) {
    if (f.na) return naResult(f.na); const out = [], list = [], put = (level, name, note, vars) => list.push({ level, name, note, vars }), take = (x, name) => { out.push(F(x.code, x.level, x.vars)); put(x.level, name, 'gn_' + x.code); };
    const c = cpuCheck(f.cpu); if (f.cpu) { if (c && c.code) take(c, f.cpu.name); else put('ok', f.cpu.name, c ? 'gnFits' : 'gnUnknown'); }
    (f.gpus || []).filter(g => /^PCI/i.test(g.pnp || 'PCI')).forEach(g => { const x = gpuCheck(g); if (x && x.code) take(x, g.name); else put('ok', g.name, x ? 'gnFits' : 'gnUnknown'); });
    (f.disks || []).forEach(d => { const l = diskCheck(d); l.forEach(x => out.push(F(x.code, x.level, x.vars))); put(l.length ? l[0].level : 'ok', d.model, l.length ? 'gn_' + l[0].code : d.hours != null ? 'gnDisk' : 'gnUnknown', { hours: d.hours, days: d.hours == null ? '?' : Math.round(d.hours / 24), tb: d.writtenTB == null ? '?' : d.writtenTB, cycles: d.cycles == null ? '?' : d.cycles }); });
    const used = (f.disks || []).filter(d => d.hours >= 1000); if (used.length) out.push(F('diskUsed', 'ok', { names: used.map(d => `${d.model}: ${d.hours} h`).join(', ') }));
    if (!out.some(x => x.level !== 'ok')) out.push(F('genuineOk', 'ok', { n: list.length })); return listed(finish(out), list);
  }

  // ---- area 28: board, slots and ports ----
  function analyzeBoard(f) {
    if (f.na) return naResult(f.na); const out = [], list = [], put = (level, name, note, vars) => list.push({ level, name, note, vars });
    (f.pci || []).filter(p => p && p.lanes > 0 && p.maxLanes > 0).forEach(p => { const few = p.lanes < p.maxLanes, low = p.gpu ? f.desktop && p.lanes <= 4 && p.maxLanes >= 8 : few || (p.gen && p.maxGen && p.gen < p.maxGen && p.gen <= 2); if (low) out.push(F(p.gpu ? 'slotGpu' : 'slotSsd', 'warn', { name: p.name, now: 'x' + p.lanes + (p.gen ? ' gen ' + p.gen : ''), max: 'x' + p.maxLanes + (p.maxGen ? ' gen ' + p.maxGen : '') })); put(low ? 'warn' : 'ok', p.name, 'bdSlot', { now: 'x' + p.lanes, max: 'x' + p.maxLanes }); });
    (f.disks || []).filter(d => d.linkNow && d.linkMax).forEach(d => { const slow = d.type === 'SSD' && d.linkNow < d.linkMax && d.linkMax >= 6; if (slow) out.push(F('sataSlow', 'warn', { name: d.model, now: d.linkNow, max: d.linkMax })); put(slow ? 'warn' : 'ok', d.model, 'bdSata', { now: d.linkNow, max: d.linkMax }); });
    const R = f.ram || [], sum = R.reduce((a, x) => a + x.gb, 0); if (sum && f.seenGB && sum - f.seenGB > Math.max(1.5, sum * 0.3)) out.push(F('ramMissing', 'problem', { sum, seen: f.seenGB }));
    const slow = R.filter(x => x.now && x.speed && x.now < x.speed * 0.9 && x.now > 500 && Math.abs(x.now * 2 / x.speed - 1) > 0.05);   // exactly half = the same speed in another unit
    if (slow.length) out.push(F('ramSlow', 'warn', { now: slow[0].now, max: slow[0].speed })); if (R.length === 1 && f.slots >= 2) out.push(F('ramSingle', 'ok', { slots: f.slots })); R.forEach(x => put(slow.includes(x) ? 'warn' : 'ok', `${x.slot || 'RAM'}: ${x.gb} GB ${x.maker || ''} ${x.part || ''}`.trim(), 'bdRam', { now: x.now || x.speed || '?', max: x.speed || '?' }));
    if ((f.disks || []).some(d => d.type === 'SSD') && (f.ide || []).length && f.ide.every(x => /^(pciide|intelide|atapi|amdide|viaide)$/.test(x.service))) out.push(F('sataIde', 'warn'));
    const G = (f.gpus || []).filter(g => /^PCI/i.test(g.pnp || '')), big = G.find(g => /nvidia|geforce|radeon (rx|r[579]|pro)|quadro|arc\(tm\) [ab]\d/i.test(g.name)), lit = G.filter(g => g.width); if (f.desktop && big && !big.width && lit.length) out.push(F('wrongPlug', 'warn', { big: big.name, now: lit[0].name }));
    if (f.usbKnown && !f.usb3) out.push(F('noUsb3', 'ok'));
    if (!out.some(x => x.level !== 'ok')) out.push(F('boardOk', 'ok', { n: list.length })); return listed(finish(out), list);
  }

  // ---- areas 29-31: heavy 3D, big copy, real size ----
  function analyzeGpu3d(f) {
    if (f.na) return naResult(f.na); const out = []; if (f.lost) out.push(F('burnGpuLost', 'problem')); if (f.badFrames) out.push(F('burnGpu', 'problem', { n: f.badFrames, of: f.frames }, f.worst ? `${f.worst} pixels` : '')); if (f.dropPct >= 30) out.push(F('burnGpuSlow', 'warn', { drop: Math.round(f.dropPct) })); return finish(out, 'gpu3dOk', { n: f.frames || 0 });
  }
  /** speeds: MB/s of each 256 MB written. The start is the fast part; the end is what a big copy really feels like. */
  function analyzeDiskwrite(f) {
    if (f.na) return naResult(f.na); const out = [], s = f.speeds || [], mid = a => a.slice().sort((x, y) => x - y)[a.length >> 1]; if (f.bad) out.push(F('writeBad', 'problem', { n: f.bad })); if (!f.bad && !s.length && !(f.gb > 0)) return naResult('notRun'); if (s.length < 4) return finish(out, 'writeOk', { gb: f.gb, mbs: s.length ? mid(s) : '?' });
    const q = Math.max(1, Math.floor(s.length / 5)), first = mid(s.slice(0, q)), end = mid(s.slice(-q)), at = s.findIndex((v, i) => i >= q && v < first * 0.5 && mid(s.slice(i, i + 4)) < first * 0.5), gb = at < 0 ? null : Math.round(at * (f.per || 256) / 1024 * 10) / 10;
    if (f.ssd && end < 60) out.push(F('writeCrawl', 'problem', { from: first, to: end, gb: gb == null ? 0 : gb })); else if (f.ssd && end < first * 0.4 && end < 300) out.push(F('writeDrop', 'warn', { from: first, to: end, gb: gb == null ? '?' : gb })); else if (!f.ssd && end < 25) out.push(F('writeSlowHdd', 'warn', { to: end }));
    return finish(out, 'writeOk', { gb: f.gb, mbs: end });
  }
  function analyzeCapacity(f) {
    if (f.na) return naResult(f.na); const out = [], name = f.name || ''; const said = tb(f.size || 0);
    if (f.bad && (f.wrap || f.goodGB == null || f.goodGB < f.gb * 0.95)) out.push(F('capFake', 'problem', { name, said, real: f.goodGB == null ? '?' : Math.max(1, Math.round(f.goodGB)) })); else if (f.bad || f.fail) out.push(F('capBad', 'problem', { name })); else if (!f.forgot) out.push(F('capUnsure', 'warn', { name, gb: Math.round(f.gb) })); else if ((f.free || 0) < (f.size || 0) * 0.8) out.push(F('capPart', 'ok', { name, gb: Math.round(f.gb), said })); else out.push(F('capOk', 'ok', { name, said }));
    if (!f.bad && f.writeMBs != null && f.writeMBs < 5) out.push(F('capSlow', 'warn', { mbs: f.writeMBs })); return finish(out);
  }
  /** Pixels that are clearly different between two pictures of the same scene. */
  function diffPixels(a, b, limit = 6) { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > limit || Math.abs(a[i + 1] - b[i + 1]) > limit || Math.abs(a[i + 2] - b[i + 2]) > limit) n++; return n; }
  /** Speed lost between the start and the end of a load, in percent. */
  function dropOf(rates) { if (rates.length < 60) return null;   // about a minute: less says nothing
    const mean = a => a.reduce((x, y) => x + y, 0) / a.length, q = Math.max(2, Math.floor(rates.length / 5)), s = mean(rates.slice(1, 1 + q)), e = mean(rates.slice(-q));
    return s > 0 ? Math.max(0, (1 - e / s) * 100) : null; }
  return { diffPixels, dropOf, analyzeBurn, analyzeGenuine, analyzeBoard, analyzeGpu3d, analyzeDiskwrite, analyzeCapacity, cpuCheck, gpuCheck, diskCheck, burnClock: clock };
});
