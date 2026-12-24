/* 4.9.0 "Test this PC now" on the hand-test card. The rules are in prove-logic.js; here is the work: measuring, showing, asking a person for a hand, and going on after the PC turned off.
   state.guide = { complaint, answers, proof: { q: { a, note, vars } }, mem: { q: { key: result } }, stop: { q, unseen | ask, vars }, wait: { q, key } (a load test runs), hand: { q, key, ... } } */
(function () {
  const { h } = QFApp, { t } = window.QFI18n, G = window.QFGuide, R = window.QFProve, qf = QFApp.qf; if (!qf || !qf.deepRun || !R) return;
  const st = () => QFApp.state.guide || {}, save = p => { QFApp.state.guide = Object.assign(QFApp.state.guide || {}, p); QFApp.saveState(); }, sleep = ms => new Promise(r => setTimeout(r, ms)), within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), sleep(ms).then(() => null)]);
  const X = { on: false, cancel: false, text: '', pct: null, eta: null, el: null }, FAST = +window.QF_PROVE_FAST || 1;   // FAST: only in tools/sim
  const codes = () => window.QFAuto.issues(QFApp.state.deep).map(i => i.code), walk = () => G.walk(st().complaint, st().answers, codes()), mem = q => (st().mem || {})[q] || {}, put = (q, k, v) => { const m = Object.assign({}, st().mem); m[q] = Object.assign({}, m[q], { [k]: v }); save({ mem: m }); };
  const redraw = () => { if (X.redraw) X.redraw(); }, say = (key, v) => { X.text = t(key, v); X.pct = X.eta = null; paint(); };
  const diskDying = () => window.QFAuto.diskBad((QFApp.getResult('storage') || {}).status, QFApp.state.deep);

  // ---------- measuring ----------
  const until = async (sec, fn) => { const t0 = Date.now(), all = sec * 1000 / FAST; let r = null; while (!X.cancel && !r && Date.now() - t0 < all) { r = await fn(); const e = (Date.now() - t0) / all; X.pct = Math.min(100, Math.round(e * 100)); X.eta = Math.max(0, Math.round(sec * (1 - e))); paint(); if (!r) await sleep(1000 / FAST); } return r; };
  const ac = async () => (qf.acNow ? within(qf.acNow(), 3000) : null);   // 4.9.1 the system knows it at once, the battery answers later
  const energy = async () => { const e = await within(qf.getBatteryEnergy(), 20000) || {}, on = await ac(); return { battery: !!e.hasBattery, plugged: e.hasBattery ? (on == null ? !!e.plugged : on) : true, pct: e.pct == null ? null : e.pct, w: e.rateW == null ? null : e.rateW }; };
  const chargeNow = async () => { const c = await within(qf.getCharger(), 20000) || {}, on = await ac(); return { battery: !!c.hasBattery, plugged: on == null ? !!c.plugged : on, pct: c.pct == null ? null : c.pct, chargeW: c.rateW == null ? null : c.rateW }; };
  const usb = async () => { const u = await within(qf.getUsb(), 20000), n = {}; (Array.isArray(u) ? u : []).forEach(d => { const k = d.name || '?'; n[k] = (n[k] || 0) + 1; }); return n; };
  async function camera() {
    if (qf.askMedia && !(await qf.askMedia('camera'))) return { ok: false, blocked: true }; let list = []; try { list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); } catch (e) { /* none */ } let black = false, blocked = false;
    for (const d of list.length ? list : []) { let s = null; const v = document.createElement('video'); v.muted = true; try { s = await navigator.mediaDevices.getUserMedia({ video: d.deviceId ? { deviceId: { exact: d.deviceId } } : true }); v.srcObject = s; await v.play(); await sleep(1500 / FAST); const c = document.createElement('canvas'); c.width = 64; c.height = 48; const g = c.getContext('2d'); g.drawImage(v, 0, 0, 64, 48); const p = g.getImageData(0, 0, 64, 48).data; let lo = 255, hi = 0; for (let i = 0; i < p.length; i += 4) { const y = (p[i] + p[i + 1] + p[i + 2]) / 3; lo = Math.min(lo, y); hi = Math.max(hi, y); } if (hi - lo > 12) return { ok: true }; black = true; } catch (e) { if (e.name === 'NotAllowedError') blocked = true; } finally { if (s) s.getTracks().forEach(x => x.stop()); } }
    return { ok: false, black, blocked };
  }
  const DO = {
    power: energy, charge: async a => { say('pvD_charge'); if (a.quick) return chargeNow(); let l = null; await until(40, async () => { l = await chargeNow(); return l.chargeW > 1 ? l : null; }); return l; },
    idle: async a => { say('pvD_idle'); const w = []; await until(a.sec, async () => { const e = await energy(); if (e.plugged === false && e.w > 0) w.push(e.w); return null; }); return X.cancel ? { na: 'stopped' } : { w: w.length ? Math.round(w.reduce((x, y) => x + y, 0) / w.length * 10) / 10 : null }; },
    hw: async () => { say('pvD_hw'); const r = await within(qf.hwRead(), 130000), s = (((r || {}).result || {}).ram || {}).sticks || []; return { n: s.length, id: s.map(x => x.serial).filter(Boolean).sort().join('|'), soldered: s.length > 0 && s.every(x => /^LP/i.test(x.type || '')) }; },
    disk: async () => { say('pvD_disk'); const r = await qf.deepRun('prove', { kind: 'disk' }); if (r && !r.na) return r; const x = await within(qf.hwRead(), 130000), d = (((x || {}).result || {}).disks || []).filter(q => !q.usb); return d.length === 1 ? { name: d[0].model, type: /HDD/i.test(d[0].type || '') ? 'HDD' : /SSD|NVMe/i.test(d[0].type || '') ? 'SSD' : null, ms: null } : { na: 'error' }; },
    net: async () => { say('pvD_net'); let online = false; try { const c = new AbortController(), k = setTimeout(() => c.abort(), 8000); online = (await fetch('https://speed.cloudflare.com/__down?bytes=1000&r=' + Math.random(), { cache: 'no-store', signal: c.signal })).ok; clearTimeout(k); } catch (e) { /* no internet */ } return Object.assign({}, await qf.deepRun('net'), { online }); },
    sound: async () => { say('pvD_sound'); try { return await QFApp.soundCheck(); } catch (e) { return { na: 'mic' }; } }, tone: async () => { say('pvD_tone'); QFApp.playTone({ pan: 0, freq: 600, secs: 2 }); await sleep(2200 / FAST); return { played: true }; },
    screen: async () => { say('pvD_screen'); return await qf.proveScreen() || { n: 1 }; }, camera: async () => { say('pvD_camera'); return camera(); },
    plug: async a => { say('pvD_usb'); const before = await usb(); say(a.text); const name = await until(25, async () => { const now = await usb(); return Object.keys(now).find(k => now[k] > (before[k] || 0)) || null; }); return X.cancel ? { na: 'stopped' } : { name }; },
    keys: async a => { say(a.text); const got = [], f = e => { e.preventDefault(); e.stopPropagation(); if (!e.isTrusted && !window.QF_PROVE_FAST) return; const k = e.key === ' ' ? 'Space' : e.key; if (!got.includes(k)) got.push(k); X.text = t(a.text) + ' ' + got.join(', '); paint(); }; window.addEventListener('keydown', f, true); try { await until(20, async () => null); } finally { window.removeEventListener('keydown', f, true); } return X.cancel ? { na: 'stopped' } : { n: got.length, names: got.slice(0, 12).join(', ') }; },
    area: async a => { say('pvD_area', { name: t('area_' + a.area) }); await QFApp.deep.runArea(a.area, 'guide'); const r = (QFApp.state.deep || {})[a.area]; return X.cancel ? { na: 'stopped' } : { na: r ? r.na || null : 'error' }; },
    load: async (a, q) => {
      if (diskDying()) return { na: 'diskBad' }; say('pvD_load'); save({ wait: { q, key: a.key } });   // on the disk before the work starts: this is found again after a power cut
      let over = false; const main = qf.deepRun('prove', { kind: 'load', sec: Math.max(5, Math.round(a.sec / FAST)), tag: q + ' ' + a.key }).catch(e => ({ na: 'error', error: String(e.message || e) })).then(r => { over = true; return r; }); await sleep(1500 / FAST); if (!over && QFApp.deep.gpuCheck && !window.QF_PROVE_FAST) await QFApp.deep.gpuCheck(() => over || X.cancel).catch(() => null); const r = await main; save({ wait: null }); return r || { na: 'error' };
    }
  };

  // ---------- the way through the questions ----------
  async function go(redrawFn, by) {
    if (X.on || !st().complaint) return; if ((QFApp.autorun && QFApp.autorun.state.running) || (QFApp.auto && QFApp.auto.running()) || Object.keys(QFApp.deep.live).length) { save({ busy: true }); if (redrawFn) redrawFn(); return; }
    if (by !== 'resume' && !st().warned && R.HARD.includes(st().complaint)) { if (!confirm(t('pvWarn'))) return; save({ warned: true }); }
    if (redrawFn) X.redraw = redrawFn; const session = QFApp.state.startedAt, complaint = st().complaint, mine = () => QFApp.state.startedAt === session && st().complaint === complaint; QFApp.state.autoStartDone = true; X.on = true; X.cancel = false; save({ stop: null, busy: false, note: null }); say('pvD_look'); redraw();
    try {
      const fresh = window.QFDeep.freshAreas(QFApp.state.deep || {}, Date.now()), list = QFApp.guide.areas().filter(a => a !== 'parts' && !fresh.has(a)); X.areas = list; if (list.length) await QFApp.deep.runAreas(list, 'guide'); X.areas = null;
      for (let i = 0; i < 60 && !X.cancel && mine(); i++) {
        const w = walk(); if (!w.next) break; const q = w.next, n = R.next(q, mem(q), R.facts(st().mem, codes(), QFApp.state.deep));
        if (n.do) { const r = await DO[n.do](n, q); if (!mine()) return; if (X.cancel || !r || r.na === 'stopped' || r.na === 'busy') break; put(q, n.key, r); continue; }
        if (n.hand) { save({ hand: Object.assign({ q }, n) }); break; }
        if (n.a) { save({ proof: Object.assign({}, st().proof, { [q]: { a: n.a, note: n.note, vars: n.vars || {} } }), answers: G.answer(complaint, st().answers, codes(), q, n.a) }); redraw(); continue; }
        save({ stop: { q, unseen: n.unseen || null, note: n.ask || null, vars: n.vars || {} } }); break;
      }
    } catch (e) { console.warn('prove', e); if (mine()) save({ stop: { q: walk().next, note: 'pvError', vars: { err: String(e.message || e).slice(0, 120) } } }); }
    finally { X.on = false; X.areas = null; if (mine()) save({ wait: null }); redraw(); }
  }
  function stop() { X.cancel = true; for (const a of ['prove', 'net'].concat(Object.keys(QFApp.deep.live))) QFApp.deep.stopArea(a); say('pvStopping'); }
  function done(fail) { const n = st().hand; if (!n) return; const m = Object.assign({}, st().mem), x = Object.assign({}, m[n.q], { [n.hand]: fail ? 'fail' : true }); for (const k of n.drop || []) delete x[k]; m[n.q] = x; save({ mem: m, hand: null }); go(null, 'resume'); }
  /** Measure this question again from the beginning. Deaths of other questions stay known. */
  function again(q) { if (st().stop && st().stop.unseen === 'pvNeverOff') { save({ mem: {}, proof: {}, answers: {}, stop: null, hand: null }); return go(X.redraw); } const m = Object.assign({}, st().mem); delete m[q]; save({ mem: m, stop: null, hand: null }); go(X.redraw); }
  /** An answer by hand, or a changed one: what was measured from there on no longer counts. */
  function forget(q, order) { const keep = order.slice(0, order.indexOf(q)), only = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => keep.includes(k))); save({ proof: only(st().proof), mem: Object.assign(only(st().mem), st().mem && st().mem[q] ? { [q]: st().mem[q] } : {}), stop: null, hand: null, who: null }); }

  // ---------- showing ----------
  function paint() { if (!X.el || !X.el.isConnected) return; const l = X.areas ? X.areas.filter(a => QFApp.deep.live[a]) : []; X.el.replaceChildren(h('p', { class: 'guide-text', role: 'status', text: l.length ? t('pvD_area', { name: l.map(a => t('area_' + a)).join(', ') }) : X.text }), h('div', { class: 'progress' + (X.pct == null ? ' busy' : '') }, h('i', { style: `width:${X.pct == null ? 100 : X.pct}%` })), X.eta != null ? h('p', { class: 'help', text: t('pvLeft', { min: Math.floor(X.eta / 60), sec: String(X.eta % 60).padStart(2, '0') }) }) : h('p', { class: 'help', text: t('pvWait') })); }
  setInterval(() => { if (X.on) paint(); }, 1000);
  if (qf.onEvent) qf.onEvent(ev => { if (ev && ev.type === 'deep-progress' && X.on && !X.areas) { X.pct = ev.pct == null ? null : ev.pct; X.eta = ev.etaSec == null ? null : ev.etaSec * FAST; paint(); } });
  const big = (key, icon, fn, main) => h('button', { type: 'button', class: 'btn big' + (main ? ' primary' : ''), onclick: fn }, icon ? QFIcon(icon) : null, t(key));
  /** The part of the card under the list of answers. w = walk(), byHand(q) = the Yes / No row. */
  function panel(w, onChange, byHand) {
    X.redraw = onChange; if (X.on) { X.el = h('div', { class: 'pv-live' }); setTimeout(paint, 0); return h('div', { class: 'pv' }, X.el, h('div', { class: 'row' }, big('pvStop', 'stop', stop))); }
    const o = st().who; if (o && w.next === o.q) return h('div', { class: 'pv' }, h('p', { class: 'guide-text', role: 'status', text: t('pvWho', { sec: o.r.sec }) }), h('div', { class: 'row' }, big('pvSelf', 'check', () => { put(o.q, o.key, o.r); save({ who: null }); go(onChange, 'resume'); }), big('pvMe', 'x', () => { save({ who: null, note: 'pvClosed' }); onChange(); })));
    if (!w.next) return w.path.length ? null : h('div', { class: 'pv' }, big('pvGo', 'play', () => go(onChange), true)); const n = st().hand && st().hand.q === w.next ? st().hand : null, s = st().stop && st().stop.q === w.next ? st().stop : null;
    if (n) return h('div', { class: 'pv' }, n.warn ? h('div', { class: 'warn', role: 'alert', text: t(n.warn, n.vars) }) : null, h('p', { class: 'guide-text', text: t(n.text) }), h('div', { class: 'row' }, big('pvDone', 'check', () => done(false), true), n.fail ? big(n.fail, 'x', () => done(true)) : null), other(w, byHand));
    if (s) return h('div', { class: 'pv' }, s.unseen ? h('div', { class: 'hw-note', role: 'status' }, h('b', { text: t('pvUnseen') + ' ' }), t(s.unseen, s.vars)) : s.note ? h('p', { class: 'help', role: 'status', text: t(s.note, s.vars) }) : null, s.unseen ? h('p', { class: 'help', text: t('pvUnseenHelp') }) : h('p', { class: 'help', text: t('pvOnlyYou') }), s.unseen ? h('div', { class: 'row' }, big('pvAgain', 'restart', () => again(w.next), true)) : null, s.unseen ? other(w, byHand) : byHand(w.next));
    return h('div', { class: 'pv' }, st().busy ? h('div', { class: 'warn', role: 'alert', text: t('pvBusyNow') }) : null, st().note ? h('div', { class: 'hw-note', role: 'status', text: t(st().note) }) : null, h('div', { class: 'row' }, big(w.path.length || Object.keys(st().mem || {}).length ? 'pvGoOn' : 'pvGo', 'play', () => go(onChange), true)), h('p', { class: 'help', text: t('pvHelp') }), other(w, byHand));
  }
  const other = (w, byHand) => h('details', { class: 'hw-rest' }, h('summary', { text: t('pvByHand') }), byHand(w.next));
  const line = (q, a) => { const p = (st().proof || {})[q]; return p && p.a === a ? t(p.note, p.vars) : null; }, last = () => { const s = st().stop; return s && s.unseen ? t('pvUnseen') + ' ' + t(s.unseen, s.vars) : null; };
  QFApp.prove = { panel, line, last, forget, running: () => X.on, stop, go };

  // ---------- after a start: did the PC turn off during the load? ----------
  if (qf.proveLast) setTimeout(async () => {
    const wait = st().wait; if (!wait) return; const session = QFApp.state.startedAt, r = await qf.proveLast().catch(() => null); if (QFApp.state.startedAt !== session || !st().wait) return; const hit = r && r.died && r.tag === wait.q + ' ' + wait.key; save({ wait: null, note: hit ? null : 'pvClosed', who: hit ? { q: wait.q, key: wait.key, r: { died: true, sec: r.sec, maxT: r.maxT, plugged: r.plugged } } : null }); QFApp.goTo('auto');
  }, 900 / FAST);
})();
