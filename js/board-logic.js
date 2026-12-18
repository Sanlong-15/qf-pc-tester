/* 3.3.0 motherboard guide: symptom -> measuring steps in power-on order; the first bad value is where to work. Pure data and rules (tests/board33.test.js).
   Values: the shop's motherboard-diagnose skill. vary = differs between boards, shown as "check the schematic".
   Texts: bsy_<symptom>, bs_<step> (where and how), bv_<verdict> (what is bad), bvh_<verdict> (what to check next). Blocks: bb_1 ... bb_9. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.QFBoard = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const K = 1000, look = (block, good, bad) => ({ block, kind: 'look', good, bad }), ohm = (block, normal, short, bad) => ({ block, kind: 'ohm', power: 'off', normal, short, bad }), volt = (block, ok, bad, o) => Object.assign({ block, kind: 'volt', power: 'on', ok, bad }, o);
  // ok = list of good ranges [from, to]; alt = a range with its own meaning
  const STEPS = {
    adapter: look(1, 'yes', 'adapter'), swap: look(6, 'no', 'easyPart'), extScreen: look(7, 'no', 'lcdSide'), torch: look(7, 'no', 'backlight'), fan: look(8, 'yes', 'cooling'), otherBattery: look(1, 'no', 'battery'), clean: look(1, 'yes', 'cleanFirst'),
    minimal: look(6, 'no', 'easyPart'), pins: look(8, 'yes', 'pins'), cmos: look(2, 'no', 'cmosFixed'), button: look(4, 'yes', 'button'), psOn: look(4, 'yes', 'sio'), otherPsu: look(1, 'no', 'psu'),
    ohmIn: ohm(1, 10 * K, 5, 'shortIn'), ohm3v: ohm(2, 300, 5, 'short3v'), ohm5v: ohm(2, 300, 5, 'short5v'), ohmRam: ohm(6, 50, 2, 'shortRam'), ohmCore: ohm(8, 1, 0.5, 'shortCore'), ohm5sb: ohm(2, 300, 5, 'short5v'), ohm12: ohm(8, 100, 5, 'shortIn'),
    vJack: volt(1, [[14.5, 21]], 'jack', { alt: [4.5, 5.5, 'usbc'] }), vIn: volt(1, [[7, 21]], 'input', { vary: true }), vCoin: volt(2, [[2.6, 3.5]], 'coin', { soft: true }), v3: volt(2, [[3.2, 3.45]], 'rail3'), v5: volt(2, [[4.85, 5.3]], 'rail5'), vBios: volt(3, [[3.1, 3.5], [1.7, 1.95]], 'biosPower'), vEc: volt(4, [[3.1, 3.5], [1.7, 1.95]], 'ecPower'),
    vRsm: volt(4, [[3, 3.5], [1.7, 1.95]], 'ecStart', { vary: true }), vSlp: volt(5, [[3, 3.5], [1.7, 1.95]], 'pch', { vary: true }), v5s: volt(5, [[4.75, 5.3]], 'loadSwitch'), vRam: volt(6, 'ram', 'ramPower'), vIo: volt(8, [[0.7, 1.2]], 'cpuSide', { vary: true }), vCore: volt(8, [[0.4, 1.55]], 'vcore', { vary: true }),
    vLcd: volt(7, [[3.1, 3.5], [4.8, 5.2]], 'lcdPower'), vUsb: volt(5, [[4.75, 5.3]], 'usbPower'), vCharge: volt(1, [[7, 18]], 'charger', { vary: true }),
    v5sb: volt(2, [[4.75, 5.25]], 'psuStandby'), v3sb: volt(2, [[3.1, 3.5]], 'rail3'), vPwrOk: volt(1, [[4.5, 5.5]], 'psuOk'), v12: volt(1, [[11.4, 12.6]], 'psu12')
  };
  const RAM = { ddr3: [1.42, 1.58], ddr3l: [1.28, 1.42], ddr4: [1.14, 1.26], ddr5: [1.04, 1.16], lpddr: [1.04, 1.16] };
  const SYMPTOMS = {
    laptop: {
      dead: { steps: ['adapter', 'swap', 'ohmIn', 'ohm3v', 'ohm5v', 'vJack', 'vIn', 'vCoin', 'v3', 'v5', 'vBios', 'vEc', 'button', 'vRsm', 'vSlp'], end: 'pchCpu' },
      adapterOff: { steps: ['adapter', 'ohmIn', 'ohm3v', 'ohm5v', 'ohmRam', 'ohmCore'], end: 'shortHidden' },
      lightOnly: { steps: ['swap', 'vIn', 'v3', 'v5', 'vBios', 'vEc', 'button', 'vRsm', 'vSlp', 'v5s'], end: 'pchCpu' },
      noPicture: { steps: ['extScreen', 'swap', 'ohmRam', 'ohmCore', 'vBios', 'vRam', 'vIo', 'vCore'], end: 'bios' },
      loop: { steps: ['swap', 'ohmRam', 'ohmCore', 'vRam', 'vIo', 'vCore'], end: 'bios' },
      offLater: { steps: ['adapter', 'fan', 'swap', 'ohmCore', 'vCore'], end: 'bios' },
      noCharge: { steps: ['adapter', 'otherBattery', 'vJack', 'vIn', 'vCharge'], end: 'chargeData' },
      darkScreen: { steps: ['torch', 'vLcd'], end: 'panel' },
      usbDead: { steps: ['vUsb'], end: 'usbPort' },
      liquid: { steps: ['clean', 'ohmIn', 'ohm3v', 'ohm5v', 'vIn', 'v3', 'v5', 'vEc', 'vRsm'], end: 'corrosion' }
    },
    desktop: {
      dead: { steps: ['otherPsu', 'cmos', 'ohm5sb', 'v5sb', 'v3sb', 'vCoin', 'button', 'psOn', 'vPwrOk', 'v12'], end: 'pchCpu' },
      noPicture: { steps: ['minimal', 'cmos', 'pins', 'ohmRam', 'ohmCore', 'v12', 'vBios', 'vRam', 'vIo', 'vCore'], end: 'bios' },
      loop: { steps: ['minimal', 'otherPsu', 'pins', 'ohm12', 'ohmCore', 'v12', 'vRam', 'vCore'], end: 'bios' },
      offLater: { steps: ['fan', 'otherPsu', 'ohmCore', 'v12'], end: 'bios' },
      usbDead: { steps: ['vUsb'], end: 'usbPort' }
    }
  };
  // price key of each verdict; null = nothing to sell
  const VERDICTS = { adapter: 'chargerRepair', easyPart: null, lcdSide: 'screenRepair', backlight: 'screenRepair', cooling: 'cleanCooling', battery: 'batteryReplace', cleanFirst: 'boardRepair', pins: 'boardRepair', cmosFixed: null, button: 'boardRepair', sio: 'boardRepair', psu: null, shortIn: 'boardRepair', short3v: 'boardRepair', short5v: 'boardRepair', shortRam: 'boardRepair', shortCore: 'boardRepair', shortHidden: 'boardRepair',
    jack: 'chargerRepair', usbc: 'boardRepair', input: 'boardRepair', coin: null, rail3: 'boardRepair', rail5: 'boardRepair', biosPower: 'boardRepair', ecPower: 'boardRepair', ecStart: 'boardRepair', pch: 'boardRepair', loadSwitch: 'boardRepair', ramPower: 'boardRepair', cpuSide: 'boardRepair', vcore: 'boardRepair', lcdPower: 'boardRepair', usbPower: 'boardRepair', charger: 'boardRepair', psuStandby: null, psuOk: null, psu12: null, pchCpu: 'boardRepair', bios: 'boardRepair', chargeData: 'boardRepair', panel: 'screenRepair', usbPort: 'usbRepair', corrosion: 'boardRepair' };
  const SHORTS = ['shortIn', 'short3v', 'short5v', 'shortRam', 'shortCore', 'shortHidden'];

  const ranges = (id, ram) => { const s = STEPS[id]; return s.ok === 'ram' ? (RAM[ram] ? [RAM[ram]] : []) : s.ok || []; };
  /** value: number | 'OL' (no end: open) | 'yes' | 'no' | 'skip'. -> 'good' | 'doubt' | 'bad' | 'skip' | null (not usable) */
  function rate(id, value, ram) {
    const s = Object.prototype.hasOwnProperty.call(STEPS, id) ? STEPS[id] : null; if (!s) return null; if (value === 'skip') return 'skip'; if (s.kind === 'look') return value === 'yes' || value === 'no' ? (value === s.good ? 'good' : 'bad') : null;
    if (value === 'OL') return s.kind === 'ohm' ? 'good' : null; if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
    if (s.kind === 'ohm') return value <= s.short ? 'bad' : value < s.normal ? 'doubt' : 'good'; if (value > 400) return null; const r = ranges(id, ram); if (!r.length) return null; return r.some(([a, b]) => value >= a && value <= b) ? 'good' : s.soft ? 'doubt' : 'bad';
  }
  /** "1,2" "3.3v" "12k" "OL" -> value in V or Ω; null when it is not a number. unit: 1, 1000 or 1000000. */
  function parse(text, unit) { const s = String(text == null ? '' : text).trim().replace(/[០-៩]/g, c => String(c.charCodeAt(0) - 0x17E0)); if (/^(o\.?l\.?|∞|1\.)$/i.test(s)) return 'OL'; const m = /^(\d+(?:[.,]\d+)?)\s*([kKmM])?\s*(?:v|Ω|ohm)?$/i.exec(s); if (!m) return null; return parseFloat(m[1].replace(',', '.')) * (m[2] ? (/k/i.test(m[2]) ? 1e3 : 1e6) : unit || 1); }
  /** Follows the readings. -> { path: [{ id, value, rate }], next, verdict, doubts: [id], block } */
  function walk(type, symptom, answers, ram) {
    const t = Object.prototype.hasOwnProperty.call(SYMPTOMS, type) ? SYMPTOMS[type] : null, sy = t && Object.prototype.hasOwnProperty.call(t, symptom) ? t[symptom] : null, path = []; if (!sy) return { path, next: null, verdict: null, doubts: [], skipped: [], total: 0 };
    const done = (next, verdict) => ({ path, next, verdict, doubts: path.filter(p => p.rate === 'doubt').map(p => p.id), skipped: path.filter(p => p.rate === 'skip').map(p => p.id), total: sy.steps.length });
    for (const id of sy.steps) { const v = (answers || {})[id], r = rate(id, v, ram); if (!r) return done(id, null); path.push({ id, value: v, rate: r }); if (r === 'bad') { const s = STEPS[id]; return done(null, s.alt && v >= s.alt[0] && v <= s.alt[1] ? s.alt[2] : s.bad); } } return done(null, sy.end);
  }
  return { STEPS, SYMPTOMS, VERDICTS, SHORTS, RAM, ranges, rate, parse, walk };
});
