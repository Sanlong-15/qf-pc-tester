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

  QFApp.registerTest({
    id: 'battery', titleKey: 'step_battery', helpKey: 'batHelp', allowNA: true,
    render(el, api) {
      const { t, stat, qf } = api;
      const stats = h('div', { class: 'stats' },
        stat('batLevel', '—', 'bL'), stat('batCharging', '—', 'bC'), stat('batHealth', '—', 'bH'), stat('batCycles', '—', 'bCy'));
      const msg = h('div');
      const db = drainBox(t);
      api.onLeave(db.stop);
      el.append(stats, msg, db.el);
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
