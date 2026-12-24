/* 2.7.0: start from what the customer says. Each complaint: areas to check first, long tests that always run, and yes/no hand tests that end in one verdict.
   Pure data and rules (tested in tests/guide.test.js). Texts: cp_<complaint>, gq_<question>, gv_<verdict>; prices: price_<fix>.
   auto: findings that already answer a question (the technician can still change the answer). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QFGuide = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const v = name => 'verdict:' + name;
  const COMPLAINTS = {
    slow: { areas: ['slow', 'boot', 'diskuse', 'surface', 'programs', 'winparts'], long: [], start: 'slow1' },
    turnsOff: { areas: ['crashes', 'hw', 'battery', 'parts'], long: ['cores', 'heat'], start: 'off1' },
    blueScreen: { areas: ['crashes', 'timeline', 'hw', 'drivers'], long: ['ram', 'cores'], start: 'bsod1' },
    notCharging: { areas: ['battery', 'parts'], long: [], start: 'chg1' },
    noSound: { areas: ['devices', 'drivers'], long: [], start: 'snd1' },
    noWifi: { areas: ['net', 'devices', 'drivers'], long: ['netwatch'], start: 'wifi1' },
    hot: { areas: ['hw'], long: ['heat'], start: 'hot1' },
    screen: { areas: ['gpu', 'drivers', 'devices'], long: [], start: 'scr1' },
    usb: { areas: ['devices', 'hw', 'parts'], long: [], start: 'usb1' },
    popups: { areas: ['security', 'programs', 'autostart'], long: [], start: 'pop1' },
    drains: { areas: ['battery', 'slow'], long: [], start: 'bat1' },   // 4.9.0 the last three
    keyboard: { areas: ['devices', 'drivers'], long: [], start: 'key1' },
    camera: { areas: ['devices', 'drivers'], long: [], start: 'cam1' }
  };
  const Q = {
    slow1: { yes: 'slow2', no: v('programs') },
    slow2: { yes: v('hdd'), no: 'slow3' },
    slow3: { yes: v('heat'), no: v('windows'), auto: { yes: ['heatThrottle', 'heatHot'] } },
    off1: { yes: v('battery'), no: 'off2', auto: { yes: ['batDiesEarly', 'batSuddenOff'] } },
    off2: { yes: 'off3', no: 'off4', auto: { yes: ['heatHot', 'thermalShutdown'] } },
    off3: { yes: 'off4', no: v('heat') },
    off4: { yes: 'off5', no: v('charger') },
    off5: { yes: v('ram'), no: v('board') },
    bsod1: { yes: v('driver'), no: 'bsod2', auto: { yes: ['crashDriver'] } },
    bsod2: { yes: v('ram'), no: 'bsod3', auto: { yes: ['ramErrors'] } },
    bsod3: { yes: v('board'), no: v('disk') },
    chg1: { yes: v('charger'), no: 'chg2' },
    chg2: { yes: 'chg3', no: v('port') },
    chg3: { yes: v('battery'), no: v('chargeCircuit'), auto: { yes: ['batWorn', 'batService'] } },
    snd1: { yes: 'snd2', no: 'snd3' },
    snd2: { yes: v('jack'), no: v('speaker') },
    snd3: { yes: v('audioChip'), no: v('soundDriver'), auto: { no: ['audioSvcOff'] } },
    wifi1: { yes: 'wifi2', no: v('router') },
    wifi2: { yes: 'wifi3', no: v('windowsNet') },
    wifi3: { yes: v('antenna'), no: v('wifiCard') },
    hot1: { yes: 'hot2', no: v('fan') },
    hot2: { yes: v('clean'), no: 'hot3' },
    hot3: { yes: v('heatsink'), no: v('paste') },
    scr1: { yes: 'scr2', no: v('gpu'), auto: { no: ['vramErrors'] } },
    scr2: { yes: v('lcdCable'), no: 'scr3' },
    scr3: { yes: v('backlight'), no: v('panel') },
    usb1: { yes: 'usb2', no: v('device') },
    usb2: { yes: v('usbPort'), no: 'usb3' },
    usb3: { yes: v('usbDriver'), no: v('usbPower') },
    pop1: { yes: 'pop2', no: v('malware'), auto: { no: ['threatActive', 'scanFound'] } },
    pop2: { yes: v('browserFixed'), no: v('browserReset') },
    bat1: { yes: v('battery'), no: 'bat2', auto: { yes: ['batWorn', 'batService', 'batDiesEarly', 'batSuddenOff'] } },
    bat2: { yes: v('hungry'), no: v('batNormal') },
    key1: { yes: v('keyboard'), no: v('partDriver') },
    cam1: { yes: v('blocked'), no: 'cam2', auto: { yes: ['camBlocked'] } },
    cam2: { yes: v('camera'), no: v('partDriver') }
  };
  // price key of each verdict (null = nothing to sell)
  const VERDICTS = {
    programs: 'startupTrim', hdd: 'ssdUpgrade', heat: 'cleanCooling', windows: 'windowsRepair', battery: 'batteryReplace', charger: 'chargerRepair', ram: 'ramReplace', board: 'boardRepair', driver: 'driverUpdate',
    disk: 'diskReplace', port: 'chargerRepair', chargeCircuit: 'boardRepair', jack: 'audioRepair', speaker: 'audioRepair', audioChip: 'audioRepair', soundDriver: 'driverUpdate', router: null, windowsNet: 'windowsRepair',
    antenna: 'wifiRepair', wifiCard: 'wifiRepair', fan: 'fanReplace', clean: 'cleanCooling', paste: 'cleanCooling', heatsink: 'fanReplace', gpu: 'gpuRepair', lcdCable: 'screenRepair', backlight: 'screenRepair', panel: 'screenRepair',
    device: null, usbPort: 'usbRepair', usbPower: 'boardRepair', usbDriver: 'driverUpdate', browserFixed: null, browserReset: 'malwareClean', malware: 'malwareClean',
    hungry: 'startupTrim', batNormal: null, keyboard: 'keyboardRepair', camera: 'cameraRepair', blocked: null, partDriver: 'driverUpdate'
  };
  const FIXES = [...new Set(Object.values(VERDICTS).filter(Boolean))];

  /** Follows the answers. codes = finding codes of the checks. -> { path: [{ q, a, auto }], next, verdict }; auto = the finding that answered it, or false. Answers to questions not on the way are ignored. */
  function walk(complaint, answers, codes) {
    const c = Object.prototype.hasOwnProperty.call(COMPLAINTS, complaint) ? COMPLAINTS[complaint] : null, path = [];
    let at = c && c.start;
    while (at && path.length < 10) {
      if (at.startsWith('verdict:')) return { path, next: null, verdict: at.slice(8) };
      const q = Q[at], mine = (answers || {})[at];
      let known = mine === 'yes' || mine === 'no' ? mine : null, auto = false;
      for (const a of ['yes', 'no']) if (!known) { const code = ((q.auto || {})[a] || []).find(x => (codes || []).includes(x)); if (code) { known = a; auto = code; } }
      if (!known) return { path, next: at, verdict: null };
      path.push({ q: at, a: known, auto });
      at = q[known];
    }
    return { path, next: null, verdict: null };
  }
  /** New answers after answering q: later answers are dropped, because the way may be a different one now. a = null takes the answer back. */
  function answer(complaint, answers, codes, q, a) {
    const out = {};
    for (const p of walk(complaint, answers, codes).path) { if (p.q === q) break; if (!p.auto) out[p.q] = p.a; }
    if (a) out[q] = a;
    return out;
  }
  return { COMPLAINTS, Q, VERDICTS, FIXES, walk, answer };
});
