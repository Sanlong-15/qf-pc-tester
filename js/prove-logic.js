/* 4.9.0 "Test this PC now": the hand-test questions of guide-logic.js answered by measuring. Pure rules (tests/prove49.test.js); the work is done by prove.js and electron/deep/prove.js.
   P[question](m, g) looks at what is known and says what comes next:
     { do: 'load' | 'power' | 'hw' | 'disk' | 'net' | 'sound' | 'tone' | 'charge' | 'idle' | 'screen' | 'plug' | 'keys' | 'camera' | 'area', key, ... }  measure, keep the result in m[key]
     { hand: key, text, drop?, warn?, fail? }  a person does something, then presses "Done, test now" (drop: results to measure again; fail: a second button, e.g. "It does not start")
     { a: 'yes' | 'no', note, vars }           proven answer
     { unseen: note, vars }                    the fault did not show itself: nothing is blamed
     { ask: note | null, vars }                cannot be measured: only then Yes / No
   Rule: "it stayed on" only means something after it was seen to turn off with the same work. So no part is ever blamed for a fault that never came. */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.QFProve = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const HOT = 97, WARM = 85, yes = (note, vars) => ({ a: 'yes', note, vars }), no = (note, vars) => ({ a: 'no', note, vars }), unseen = (note, vars) => ({ unseen: note, vars }), ask = (note, vars) => ({ ask: note || null, vars }), run = (what, key, o) => Object.assign({ do: what, key }, o), hand = (key, text, o) => Object.assign({ hand: key, text }, o);
  const T = r => (r && r.maxT != null ? Math.round(r.maxT) : null), min = s => Math.max(1, Math.round(s / 60)), any = (g, l) => l.some(c => g.codes.includes(c));
  /** After a change the same work must last twice as long as it took to turn off, 4 to 10 minutes. */
  const longer = g => Math.min(600, Math.max(240, 2 * (g.deathSec || 0)));
  /** The charger must be in (a PC without a battery always is). null = fine, else the next thing to do. */
  const onCharger = (m, k) => (!m['p' + k] ? run('power', 'p' + k) : m['p' + k].battery && m['p' + k].plugged === false ? hand('h' + k, 'pvPlugIn', { drop: ['p' + k], warn: m['h' + k] ? 'pvNotPlugged' : null }) : null);
  const offCharger = (m, k) => (!m['h' + k] ? hand('h' + k, 'pvUnplug') : !m['p' + k] ? run('power', 'p' + k) : m['p' + k].plugged ? hand('h' + k, 'pvUnplug', { drop: ['p' + k], warn: 'pvStillPlugged' }) : m['p' + k].pct != null && m['p' + k].pct < 25 ? hand('h' + k, 'pvCharge', { drop: ['p' + k] }) : null);
  const lost = r => !r || !!r.na, hotOrOff = r => r.died || (T(r) != null && T(r) >= HOT), heard = r => r && !r.na && r.left && r.right, netOk = r => !!(r && (r.online || (r.inet && r.inet.sent > 0 && r.inet.got >= r.inet.sent * 0.7)));
  const charging = r => r && r.chargeW != null && r.chargeW > 1;
  const BUSY = ['cpuHog', 'memPressure', 'ramHigh', 'swapHigh', 'diskFull'], MAL = ['adware', 'adwareInstalled', 'pupInstalled', 'hijackPolicy', 'suspProc', 'suspStartup', 'hostsEdited', 'proxyOn'];

  const P = {
    // ---- slow ----
    slow1: (m, g) => (any(g, BUSY) ? no('pvBusy') : g.ran('slow') ? yes('pvQuiet') : ask()),
    slow2: m => { const r = m.d; if (!r) return run('disk', 'd'); if (r.na) return ask(); const v = { ms: r.ms, name: r.name || '' }; if (r.type === 'HDD') return yes(r.ms != null ? 'pvDiskHdd' : 'pvDiskHddKind', v); if (r.type === 'SSD') return no(r.ms != null ? 'pvDiskSsd' : 'pvDiskSsdKind', v); return r.ms == null ? ask() : r.ms >= 4 ? yes('pvDiskHdd', v) : r.ms < 1.5 ? no('pvDiskSsd', v) : ask(); },
    slow3: m => { const c = onCharger(m, 1); if (c) return c; if (!m.l) return run('load', 'l', { sec: 240 }); const r = m.l; if (lost(r)) return ask(); if (r.died) return yes('pvOffLoad', { sec: r.sec }); if (r.drop == null) return ask(); return r.drop >= 40 || (r.drop >= 20 && T(r) != null && T(r) >= HOT) ? yes('pvGetsSlow', { pct: r.drop, min: min(r.sec) }) : no('pvSteady', { min: min(r.sec) }); },
    // ---- turns off ----
    off1: m => {
      if (!m.p0) return run('power', 'p0'); if (!m.p0.battery) return no('pvNoBattery'); let c = offCharger(m, 1); if (!m.bat && c) return c; if (!m.bat) return run('load', 'bat', { sec: 120 }); if (lost(m.bat)) return ask(); if (!m.bat.died) return no('pvBatStays', { sec: m.bat.sec });
      if (!m.chg) { c = !m.h2 ? hand('h2', 'pvPlugIn') : onCharger(m, 2); return c || run('load', 'chg', { sec: Math.max(120, Math.min(600, 2 * (m.bat.sec || 0))) }); } if (lost(m.chg)) return ask(); return m.chg.died ? no('pvBothOff') : yes('pvOnlyBat', { sec: m.bat.sec });
    },
    off2: (m, g) => { let r = g.diedOnCharger; if (!r) { const c = onCharger(m, 1); if (!m.l) return c || run('load', 'l', { sec: 240 }); r = m.l; } if (lost(r)) return ask(); const t = T(r); if (r.died) return t == null ? yes('pvOffLoad', { sec: r.sec }) : t >= WARM ? yes('pvOffHot', { sec: r.sec, t }) : no('pvOffCool', { sec: r.sec, t }); return t != null && t >= HOT ? unseen('pvHotButOn', { min: min(r.sec), t }) : t == null ? unseen('pvStayedNoT', { min: min(r.sec) }) : unseen('pvStayed', { min: min(r.sec), t }); },
    off3: (m, g) => { if (!g.died) return unseen('pvNeverOff'); if (!m.h1) return hand('h1', 'pvClean'); const c = !m.l && onCharger(m, 2); if (c) return c; if (!m.l) return run('load', 'l', { sec: longer(g) }); if (lost(m.l)) return ask(); return m.l.died ? yes('pvStillOff', { sec: m.l.sec }) : no('pvNowOk', { min: min(m.l.sec) }); },
    off4: (m, g) => { if (!g.died) return unseen('pvNeverOff'); if (!m.h1) return hand('h1', 'pvOtherCharger'); const c = !m.l && onCharger(m, 2); if (c) return c; if (!m.l) return run('load', 'l', { sec: longer(g) }); if (lost(m.l)) return ask(); return m.l.died ? yes('pvStillOff', { sec: m.l.sec }) : no('pvNowOk', { min: min(m.l.sec) }); },
    off5: (m, g) => {
      if (!g.died) return unseen('pvNeverOff'); if (!m.hw) return run('hw', 'hw'); const n = m.hw.n, sec = longer(g); if (m.hw.soldered) return no('pvSoldered'); if (!n) return ask();
      if (n === 1) { if (!m.h1) return hand('h1', 'pvOtherRam'); if (!m.l) return run('load', 'l', { sec }); return lost(m.l) ? ask() : m.l.died ? no('pvStillOff', { sec: m.l.sec }) : yes('pvNowOk', { min: min(m.l.sec) }); }
      if (!m.hA) return hand('hA', 'pvStickA'); if (!m.wA) return run('hw', 'wA'); if (!m.a && m.wA.n >= n) return hand('hA', 'pvStickA', { drop: ['wA'], warn: 'pvSticksSeen', vars: { n: m.wA.n } }); if (!m.a) return run('load', 'a', { sec }); if (lost(m.a)) return ask(); if (!m.a.died) return yes('pvNowOk', { min: min(m.a.sec) });
      if (!m.hB) return hand('hB', 'pvStickB'); if (!m.wB) return run('hw', 'wB'); if (!m.b && m.wB.id && m.wB.id === m.wA.id) return hand('hB', 'pvStickB', { drop: ['wB'], warn: 'pvSameStick' }); if (!m.b) return run('load', 'b', { sec }); return lost(m.b) ? ask() : m.b.died ? no('pvBothSticks') : yes('pvNowOk', { min: min(m.b.sec) });
    },
    // ---- blue screen ----
    bsod1: (m, g) => (any(g, ['coreErrors', 'coreCrash', 'ramErrors', 'wheaFatal']) ? no('pvHwErrors') : ask('pvNoDump')),
    bsod2: (m, g) => (!m.r ? run('area', 'r', { area: 'ram' }) : any(g, ['ramErrors']) ? yes('pvRamBad') : lost(m.r) ? ask() : no('pvRamOk')),
    bsod3: (m, g) => (!m.c ? run('area', 'c', { area: 'cores' }) : any(g, ['coreErrors', 'coreCrash', 'wheaFatal']) ? yes('pvCoreBad') : any(g, ['diskErr', 'readErrors', 'selfTestFail', 'verifyFail']) ? no('pvDiskBad') : lost(m.c) ? ask() : unseen('pvNoHwFault')),
    // ---- not charging ----
    chg1: m => { const r = m.p; if (!r) return run('charge', 'p', { quick: true }); if (!r.battery) return ask('pvNoBatSeen'); if (r.plugged && charging(r)) return unseen('pvChargesNow', { w: r.chargeW }); if (r.plugged && r.pct >= 95) return unseen('pvFull', { pct: Math.round(r.pct) }); if (!m.h1) return hand('h1', 'pvOtherCharger'); if (!m.c) return run('charge', 'c'); return charging(m.c) ? yes('pvChargesNew', { w: m.c.chargeW }) : m.c.chargeW == null ? ask('pvNoRate') : no('pvNoCharge'); },
    chg2: m => (!m.h1 ? hand('h1', 'pvNoBat', { fail: 'pvNoStart' }) : m.h1 === 'fail' ? no('pvDead') : !m.p ? run('power', 'p') : m.p.battery ? hand('h1', 'pvNoBat', { fail: 'pvNoStart', drop: ['p'], warn: 'pvBatSeen' }) : yes('pvRunsAlone')),
    chg3: m => (!m.h1 ? hand('h1', 'pvOtherBat') : !m.c ? run('charge', 'c') : charging(m.c) ? yes('pvChargesNew', { w: m.c.chargeW }) : m.c.chargeW == null ? ask('pvNoRate') : no('pvNoCharge')),
    // ---- sound ----
    snd1: m => { if (!m.s) return run('sound', 's'); if (heard(m.s)) return unseen('pvHeard'); if (m.s.left || m.s.right) return ask('pvOneSide'); if (!m.h1) return hand('h1', 'pvHeadphone'); if (!m.h) return run('sound', 'h'); return m.h.left || m.h.right ? yes('pvHeadOk') : ask('pvMicNot'); },
    snd2: (m, g) => { if (!m.h1) return hand('h1', 'pvJack'); if (!m.s) return run('sound', 's'); if (heard(m.s)) return yes('pvHeard2'); return g.micWorks && !m.s.na ? no('pvNotHeard') : ask('pvMicNot'); },
    snd3: m => (!m.h1 ? hand('h1', 'pvUsbHeadset') : !m.t ? run('tone', 't') : ask('pvTone')),
    // ---- Wi-Fi ----
    wifi1: m => { const r = m.n; if (!r) return run('net', 'n'); if (netOk(r)) return unseen('pvNetOk'); return r.gw && r.gw.got > 0 && r.gw.got >= r.gw.sent * 0.7 ? no('pvLineDown') : ask('pvNoRouter'); },
    wifi2: m => (!m.h1 ? hand('h1', 'pvUsbWifi') : !m.n ? run('net', 'n') : netOk(m.n) ? yes('pvNetNow') : lost(m.n) ? ask() : no('pvNetStill')),
    wifi3: m => (!m.h1 ? hand('h1', 'pvCard') : !m.n ? run('net', 'n') : netOk(m.n) ? yes('pvNetNow') : lost(m.n) ? ask() : no('pvNetStill')),
    // ---- hot ----
    hot1: m => { const c = !m.l && onCharger(m, 1); if (c) return c; if (!m.l) return run('load', 'l', { sec: 120 }); const r = m.l; if (lost(r)) return ask(); if (!r.died && T(r) != null && T(r) < 80 && !(r.drop >= 25)) return unseen('pvCool', { t: T(r), min: min(r.sec) }); return ask(T(r) == null ? 'pvFanNow' : 'pvHotNow', { t: T(r) }); },
    hot2: () => ask(), hot3: m => { if (!m.h1) return hand('h1', 'pvPaste'); const c = !m.l && onCharger(m, 2); if (c) return c; if (!m.l) return run('load', 'l', { sec: 240 }); if (lost(m.l) || (T(m.l) == null && !m.l.died)) return ask(); if (hotOrOff(m.l) && !m.l.died && !(m.l.drop >= 25)) return unseen('pvHotKeeps', { t: T(m.l), min: min(m.l.sec) }); return hotOrOff(m.l) ? yes(m.l.died ? 'pvStillOff' : 'pvTooHot', { t: T(m.l), sec: m.l.sec }) : no('pvNowCool', { t: T(m.l), min: min(m.l.sec) }); },
    // ---- screen ----
    scr1: m => (!m.h1 ? hand('h1', 'pvMonitor', { fail: 'pvNoPicture' }) : m.h1 === 'fail' ? no('pvMonNone') : !m.s ? run('screen', 's') : m.s.n < 2 ? hand('h1', 'pvMonitor', { fail: 'pvNoPicture', drop: ['s'], warn: 'pvNoMonitor' }) : ask('pvStripes')), scr2: () => ask(), scr3: () => ask(),
    // ---- USB ----
    usb1: m => (!m.h1 ? hand('h1', 'pvGoodStick') : !m.u ? run('plug', 'u', { text: 'pvPlugNow' }) : lost(m.u) ? ask() : m.u.name ? no('pvPortSees', { name: m.u.name }) : yes('pvPortNot')),
    usb2: m => (!m.h1 ? hand('h1', 'pvStickOut') : !m.u ? run('plug', 'u', { text: 'pvPlugOther' }) : lost(m.u) ? ask() : m.u.name ? yes('pvPortSees', { name: m.u.name }) : no('pvPortNot')), usb3: () => ask(),
    // ---- pop-ups ----
    pop1: (m, g) => (any(g, MAL) ? no('pvBadProgs') : g.ran('security') ? yes('pvCleanWin') : ask()), pop2: () => ask(),
    // ---- 4.9.0: battery empty too fast, keyboard / touchpad, camera ----
    bat1: (m, g) => (g.ran('battery') ? no('pvBatGood') : ask()),
    bat2: m => { const c = !m.i && offCharger(m, 1); if (c) return c; if (!m.i) return run('idle', 'i', { sec: 60 }); return lost(m.i) || m.i.w == null ? ask() : m.i.w >= 15 ? yes('pvIdleHigh', { w: m.i.w }) : no('pvIdleOk', { w: m.i.w }); },
    key1: m => { if (!m.k) return run('keys', 'k', { text: 'pvPressBad' }); if (m.k.n) return unseen('pvKeysSeen', { names: m.k.names }); if (!m.h1) return hand('h1', 'pvUsbKeyboard'); if (!m.k2) return run('keys', 'k2', { text: 'pvPressUsb' }); return m.k2.n ? yes('pvUsbKeys') : no('pvNoKeys'); },
    cam1: m => (!m.c ? run('camera', 'c') : m.c.ok ? unseen('pvCamOk') : m.c.blocked ? yes('pvCamBlocked') : m.c.black ? ask('pvCamBlack') : no('pvCamNone')),
    cam2: m => (!m.h1 ? hand('h1', 'pvUsbCam') : !m.c ? run('camera', 'c') : m.c.ok ? yes('pvCamNow') : no('pvCamNone'))
  };
  /** What all questions know together. mem = { question: m }, codes = findings, deep = results of the areas. */
  function facts(mem, codes, deep) {
    const all = Object.values(mem || {}).flatMap(m => Object.values(m || {})).filter(r => r && r.died), off1 = (mem || {}).off1 || {}, s1 = (mem || {}).snd1 || {};
    return { codes: codes || [], ran: a => !!((deep || {})[a] && !(deep || {})[a].na), died: all.length > 0, deathSec: Math.max(0, ...all.map(r => r.sec || 0)), diedOnCharger: off1.chg && off1.chg.died ? off1.chg : null, micWorks: !!(s1.h && (s1.h.left || s1.h.right)) };
  }
  const next = (q, m, g) => (Object.prototype.hasOwnProperty.call(P, q) ? P[q](m || {}, g) : ask());
  /** Complaints whose tests make the PC work hard: the person is warned first. */
  const HARD = ['slow', 'turnsOff', 'hot'];
  return { P, next, facts, HARD, HOT };
});
