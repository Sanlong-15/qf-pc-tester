/* Battery: level and charging (browser API) + health and cycles (desktop). */
(function () {
  const { h } = QFApp;

  // ---- 5-minute drain test: keeps running when the page is left. Charger plugged in = pause; >60 s = stop. ----
  const L = window.QFLogic;
  const drain = { phase: 'idle', lost: 0, runMs: 0, seg: null, pausedAt: 0, timer: 0, msgKey: '', last: null };
  const DURATION = () => Math.max(20, +localStorage.getItem('qf.drainSecs') || 300) * 1000;
  async function readBattery() {
    const qf = QFApp.qf;
    if (qf && qf.getBattery) {
      const b = await qf.getBattery();
      if (!b.hasBattery) return null;
      const pct = b.currentCapacity && b.maxCapacity ? (b.currentCapacity / b.maxCapacity) * 100 : b.percent;
      return { pct, shown: b.percent, charging: !!(b.isCharging || b.acConnected) };
    }
    if (navigator.getBattery) { const b = await navigator.getBattery(); return { pct: b.level * 100, shown: Math.round(b.level * 100), charging: b.charging }; }
    return null;
  }
  function closeSeg(cur, now) { if (drain.seg) { drain.lost += drain.seg.pct - cur.pct; drain.runMs += now - drain.seg.t; drain.seg = null; } }
  function finish(cur) {
    clearInterval(drain.timer); drain.timer = 0;
    const est = L.drainEstimate({ startPct: drain.lost, endPct: 0, hours: drain.runMs / 3.6e6, nowPct: cur.pct });
    const rt = est && est.runtime;
    // no drop at all = the battery reading did not update: say so, judge nothing
    if (rt == null) { drain.phase = 'stopped'; drain.msgKey = 'drainNoDrop'; return; }
    const details = { drain: est.rate.toFixed(1) + '%/h', runtime: rt > 10 ? 'over 10 h' : rt.toFixed(1) + ' h' };
    drain.phase = 'done'; drain.result = details;
    QFApp.setResult('battery', { details });
  }
  async function tick() {
    let cur;
    try { cur = await readBattery(); } catch (e) { cur = null; }
    if (!cur) { stopDrain('drainNoBattery'); return; }
    drain.last = cur;
    const now = Date.now();
    if (drain.phase === 'wait') {
      if (!cur.charging) { drain.phase = 'run'; drain.seg = { t: now, pct: cur.pct }; }
      return;
    }
    if (drain.phase === 'run') {
      if (cur.charging) { closeSeg(cur, now); drain.phase = 'paused'; drain.pausedAt = now; return; }
      if (drain.runMs + (now - drain.seg.t) >= DURATION()) { closeSeg(cur, now); finish(cur); }
      return;
    }
    if (drain.phase === 'paused') {
      if (!cur.charging) { drain.phase = 'run'; drain.seg = { t: now, pct: cur.pct }; }
      else if (now - drain.pausedAt > 60000) stopDrain('drainCharger');
    }
  }
  function startDrain() {
    clearInterval(drain.timer);
    Object.assign(drain, { phase: 'wait', lost: 0, runMs: 0, seg: null, pausedAt: 0, msgKey: '', result: null });
    tick(); drain.timer = setInterval(tick, 5000);
  }
  function stopDrain(msgKey) { clearInterval(drain.timer); drain.timer = 0; drain.phase = 'stopped'; drain.msgKey = msgKey || 'drainStopped'; }
  QFApp.drain = { state: drain, start: startDrain, stop: stopDrain, duration: DURATION };

  function drainBox(t) {
    const status = h('p', { class: 'help', style: 'margin:6px 0' });
    const prog = h('i');
    const startB = h('button', { class: 'btn primary', type: 'button', onclick: () => { startDrain(); paint(); } }, QFIcon('play'), t('drainStart'));
    const stopB = h('button', { class: 'btn', type: 'button', onclick: () => { stopDrain(); paint(); } }, QFIcon('stop'), t('stop'));
    const paint = () => {
      const d = drain, run = ['wait', 'run', 'paused'].includes(d.phase);
      startB.hidden = run; stopB.hidden = !run;
      const doneMs = d.runMs + (d.phase === 'run' && d.seg ? Date.now() - d.seg.t : 0);
      prog.style.width = Math.min(100, (doneMs / DURATION()) * 100) + '%';
      const left = Math.max(0, Math.ceil((DURATION() - doneMs) / 1000));
      status.className = 'help';
      if (d.phase === 'idle') status.textContent = t('drainHelp');
      else if (d.phase === 'wait') status.textContent = t('drainUnplug');
      else if (d.phase === 'run') status.textContent = t('drainRunning', { m: Math.floor(left / 60), s: String(left % 60).padStart(2, '0'), p: d.last ? Math.round(d.last.shown) : '—' });
      else if (d.phase === 'paused') status.textContent = t('drainPaused');
      else if (d.phase === 'done') { status.className = 'ok-msg'; status.textContent = t('drainDone', { r: d.result.runtime, d: d.result.drain }); }
      else { status.className = 'warn'; status.textContent = t(d.msgKey); }
    };
    paint();
    const iv = setInterval(paint, 1000);
    return { el: h('div', { class: 'drain-box' }, h('h2', { text: t('drainTitle') }), status, h('div', { class: 'progress' }, prog), h('div', { class: 'row' }, startB, stopB)), stop: () => clearInterval(iv) };
  }

  /** Charger check (desktop): 10 samples over 20 s while plugged in. Calls onTick(info) each sample; resolves details. */
  async function chargerCheck(onTick, cancelled = () => false) {
    const qf = QFApp.qf;
    if (!qf || !qf.getCharger) return null;
    const rates = []; let c = null;
    for (let i = 0; i < 10; i++) {
      if (cancelled()) return null;
      c = await qf.getCharger().catch(() => null);
      if (!c || !c.hasBattery) return null;
      if (!c.plugged) { if (onTick) onTick(c, i); return { plugged: false }; }
      if (c.rateW != null) rates.push(c.rateW);
      if (onTick) onTick(c, i);
      if (i < 9) await QFApp.sleep(2000);
    }
    const chk = window.QFLogic.chargeCheck({ plugged: true, pct: c.pct, ratesW: rates });
    const best = rates.length ? Math.max(...rates) : null;
    return Object.assign({ plugged: true }, c.adapterW ? { chargerW: c.adapterW + ' W' } : {}, best != null ? { chargeRateW: best.toFixed(1) + ' W' } : {},
      chk ? { chargeCheck: chk } : {});
  }
  QFApp.chargerCheck = chargerCheck;

  function chargerBox(api) {
    const { t } = api;
    const status = h('p', { class: 'help', style: 'margin:0' });
    const vals = h('div', { class: 'row', style: 'gap:18px;margin:6px 0' });
    let stop = false, running = false;
    const go = async () => {
      if (running) return;
      running = true; btn.disabled = true;
      status.className = 'help'; status.textContent = t('chgChecking');
      const d = await chargerCheck((c, i) => {
        vals.replaceChildren(
          c.adapterW ? h('span', {}, t('chgAdapter') + ': ', h('strong', { text: c.adapterW + ' W' })) : '',
          c.rateW != null ? h('span', {}, t('chgRate') + ': ', h('strong', { text: c.rateW.toFixed(1) + ' W' })) : '',
          c.pct != null ? h('span', { text: c.pct + '%' }) : '');
        if (c.plugged) status.textContent = t('chgChecking') + ` ${i + 1}/10`;
      }, () => stop);
      running = false; btn.disabled = false;
      if (stop || !d) { if (!stop && !d) status.textContent = t('chgNA'); return; }
      if (!d.plugged) { status.className = 'warn'; status.textContent = t('chgPlugIn'); return; }
      const { plugged, ...det } = d;
      api.setResult(null, det);
      status.className = d.chargeCheck === 'none' ? 'err' : d.chargeCheck === 'slow' ? 'warn' : 'ok-msg';
      status.textContent = t('chg_' + (d.chargeCheck || 'ok'));
    };
    const btn = h('button', { class: 'btn', type: 'button', onclick: go }, QFIcon('play'), t('chgStart'));
    const prev = api.result().details;
    if (prev.chargeCheck) { status.className = prev.chargeCheck === 'none' ? 'err' : prev.chargeCheck === 'slow' ? 'warn' : 'ok-msg'; status.textContent = t('chg_' + prev.chargeCheck); }
    else setTimeout(go, 300);
    return { el: h('div', { class: 'drain-box' }, h('h2', { text: t('chgTitle') }), h('p', { class: 'help', style: 'margin:0 0 6px', text: t('chgHelp') }), vals, status, h('div', { class: 'row', style: 'margin-top:8px' }, btn)),
      stop: () => { stop = true; } };
  }

  /** Real capacity (desktop): 15 min on battery under a fixed load. Measured energy (discharge rate × time) against
      the battery's own reading shows the real Wh and catches batteries that report wrong numbers. */
  function capacityBox(api) {
    const { t, qf } = api;
    const L = window.QFLogic;
    const SECS = Math.max(60, +localStorage.getItem('qf.capSecs') || 900);
    const status = h('p', { class: 'help', style: 'margin:0' });
    const prog = h('i');
    let stop = null, run = false;
    const end = () => { run = false; if (stop) { stop(); stop = null; } btn.hidden = false; stopBtn.hidden = true; };
    const go = async () => {
      const e0 = await qf.getBatteryEnergy().catch(() => null);
      if (!e0 || !e0.hasBattery || e0.remainingWh == null) { status.className = 'warn'; status.textContent = t('chgNA'); return; }
      if (e0.plugged) { status.className = 'warn'; status.textContent = t('capUnplug'); return; }
      run = true; btn.hidden = true; stopBtn.hidden = false; status.className = 'help';
      const n = Math.max(2, Math.floor(QFApp.cpuLoad.threads() / 2));
      stop = QFApp.cpuLoad.startLoad(n, () => {});
      let used = 0, last = Date.now(), lastE = e0;
      const t0 = Date.now();
      while (run && (Date.now() - t0) / 1000 < SECS) {
        await QFApp.sleep(5000);
        if (!run) return;
        const e = await qf.getBatteryEnergy().catch(() => null);
        if (!e) continue;
        if (e.plugged) { end(); status.className = 'warn'; status.textContent = t('capPlugged'); return; }
        const now = Date.now();
        if (e.rateW != null) used += e.rateW * ((now - last) / 3600000);
        last = now; lastE = e;
        const left = Math.max(0, Math.ceil((SECS - (now - t0) / 1000) / 60));
        prog.style.width = Math.min(100, ((now - t0) / 1000 / SECS) * 100) + '%';
        status.textContent = t('capRunning', { m: left, w: e.rateW != null ? e.rateW.toFixed(1) : '—' });
      }
      if (!run) return;
      end();
      const reported = e0.remainingWh - lastE.remainingWh;
      const full = e0.fullWh || lastE.fullWh;
      const pctDrop = full ? (reported / full) * 100 : (e0.pct - lastE.pct);
      const r = L.realCapacity({ pctDrop, usedWh: used > 0 ? used : reported, reportedWh: used > 0 ? reported : null, designWh: e0.designWh });
      if (r.error) { status.className = 'warn'; status.textContent = t('capNoDrop'); return; }
      api.setResult(null, Object.assign({ realWh: r.realWh + ' Wh' }, r.pct != null ? { capPct: r.pct + '%' } : {},
        r.status ? { capStatus: r.status } : {}, { capSuspect: r.suspicious ? 'yes' : '' }));
      status.className = r.status === 'fail' ? 'err' : r.status === 'warn' ? 'warn' : 'ok-msg';
      status.textContent = t('capDone', { wh: r.realWh, p: r.pct == null ? '—' : r.pct }) + (r.suspicious ? ' ' + t('capSuspectMsg') : '');
    };
    const btn = h('button', { class: 'btn', type: 'button', onclick: go }, QFIcon('play'), t('capStart', { m: Math.round(SECS / 60) }));
    const stopBtn = h('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { end(); status.textContent = t('coolStopped'); } }, QFIcon('stop'), t('stop'));
    const prev = api.result().details;
    if (prev.realWh) { status.className = prev.capStatus === 'fail' ? 'err' : prev.capStatus === 'warn' ? 'warn' : 'ok-msg';
      status.textContent = t('capDone', { wh: QFApp.num(prev.realWh), p: prev.capPct ? QFApp.num(prev.capPct) : '—' }) + (prev.capSuspect === 'yes' ? ' ' + t('capSuspectMsg') : ''); }
    return { el: h('div', { class: 'drain-box' }, h('h2', { text: t('capTitle') }), h('p', { class: 'help', style: 'margin:0 0 6px', text: t('capHelp') }),
      h('div', { class: 'progress' }, prog), status, h('div', { class: 'row', style: 'margin-top:8px' }, btn, stopBtn)), stop: end };
  }

  QFApp.registerTest({
    id: 'battery', titleKey: 'step_battery', helpKey: 'batHelp', allowNA: true,
    render(el, api) {
      const { t, stat, qf } = api;
      const stats = h('div', { class: 'stats' },
        stat('batLevel', '—', 'bL'), stat('batCharging', '—', 'bC'), stat('batHealth', '—', 'bH'), stat('batCycles', '—', 'bCy'));
      const msg = h('div');
      const db = drainBox(t);
      api.onLeave(db.stop);
      const cb = qf && qf.getCharger ? chargerBox(api) : null;
      if (cb) api.onLeave(cb.stop);
      const cap = qf && qf.getBatteryEnergy ? capacityBox(api) : null;
      if (cap) api.onLeave(cap.stop);
      el.append(stats, msg, cb ? cb.el : '', cap ? cap.el : '', db.el);
      const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
      let bm = null;
      const paint = () => {
        if (!bm) return;
        set('bL', Math.round(bm.level * 100) + '%');
        set('bC', bm.charging ? t('batYes') : t('batNo'));
        api.setResult(null, { level: Math.round(bm.level * 100) + '%', charging: bm.charging ? 'yes' : 'no' });
      };
      if (navigator.getBattery) {
        navigator.getBattery().then(b => {
          bm = b; paint();
          b.addEventListener('levelchange', paint); b.addEventListener('chargingchange', paint);
          api.onLeave(() => { b.removeEventListener('levelchange', paint); b.removeEventListener('chargingchange', paint); });
        });
      }
      if (qf) {
        qf.getBattery().then(b => {
          if (!b.hasBattery) { msg.append(h('div', { class: 'warn', text: t('batNone') })); if (api.result().status === 'pending') api.setResult('na'); return; }
          const health = b.designedCapacity && b.maxCapacity ? Math.min(100, Math.round((b.maxCapacity / b.designedCapacity) * 100)) : null;
          if (health != null) set('bH', health + '%');
          if (b.cycleCount) set('bCy', b.cycleCount);
          if (!bm) { set('bL', b.percent + '%'); set('bC', b.isCharging ? t('batYes') : t('batNo')); }
          api.setResult(null, Object.assign(
            health != null ? { health: health + '%' } : {},
            b.cycleCount ? { cycles: String(b.cycleCount) } : {},
            b.model ? { model: b.model } : {}));
        }).catch(e => console.warn(e));
      }
    }
  });
})();
