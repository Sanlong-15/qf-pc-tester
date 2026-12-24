/* Auto-run: runs the automatic tests of the chosen repair type one after another, without their pages,
   while the technician does the manual tests. Results go through QFApp.setResult (manual results are kept). */
(function () {
  const { h } = QFApp;
  const L = window.QFLogic;
  const t = (k, v) => QFI18n.t(k, v);
  const ORDER = ['cpu', 'memory', 'storage', 'internet', 'battery', 'speakers', 'gpu', 'cooling'];
  const DONE_KEY = { cpu: 'score', memory: 'tested', storage: 'read', internet: 'speed', battery: 'health', speakers: 'selfTest', gpu: 'avgFps', cooling: 'drop' };
  const set = (id, status, details) => QFApp.setResult(id, Object.assign({}, status ? { status } : {}, details ? { details } : {}));

  /** Each engine: async (ctx) where ctx.progress(0..1) and ctx.cancelled(). */
  const ENGINES = {
    async cpu(ctx) {
      const n = QFApp.cpuLoad.threads(), samples = [], t0 = performance.now();
      const stop = QFApp.cpuLoad.startLoad(n, r => { if (performance.now() - t0 > 2000) samples.push(r); });
      try {
        while (performance.now() - t0 < 12000) { if (ctx.cancelled()) return; ctx.progress((performance.now() - t0) / 12000); await QFApp.sleep(250); }
      } finally { stop(); }
      const score = Math.round(samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length));
      set('cpu', score > 0 ? 'pass' : null, { score: String(score), perThread: String(Math.round(score / n)), threads: String(n) });
    },
    async memory(ctx) {
      const m = QFApp.qf && QFApp.qf.getMemory ? await QFApp.qf.getMemory().catch(() => null) : null;
      if (m && m.total) set('memory', null, { installed: L.formatBytes(m.total) });
      const r = await QFApp.memTest(1024 * 1024 * 1024, ctx.progress, ctx.cancelled);
      if (!r) return;
      set('memory', r.errors ? 'fail' : (r.tested > 0 ? 'pass' : null), { tested: L.formatBytes(r.tested), errors: String(r.errors) });
    },
    async storage(ctx) {
      const qf = QFApp.qf;
      const d = await QFApp.readDisks(t);   // 2.1.0: same full SMART check and verdict as the Storage page
      if (d.list.length) set('storage', d.status, d.details);
      ctx.progress(0.2);
      if (ctx.cancelled()) return;
      const r = await qf.diskSpeedTest();
      set('storage', null, { write: Math.round(r.writeMBs) + ' MB/s', read: Math.round(r.readMBs) + ' MB/s' });
    },
    async internet(ctx) {
      const ctrl = new AbortController();
      const watch = setInterval(() => { if (ctx.cancelled()) ctrl.abort(); }, 250);
      try {
        const t0 = performance.now();
        const res = await fetch('https://speed.cloudflare.com/__down?bytes=10000000&r=' + Math.random(), { cache: 'no-store', signal: ctrl.signal });
        const reader = res.body.getReader();
        let got = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; got += value.length; ctx.progress(got / 1e7); }
        const mbps = (got * 8) / ((performance.now() - t0) / 1000) / 1e6;
        const sig = QFApp.qf && QFApp.qf.getWifiSignal ? await QFApp.qf.getWifiSignal().catch(() => null) : null;
        set('internet', mbps > 0 ? 'pass' : null, Object.assign({ speed: mbps.toFixed(1) + ' Mbps' }, sig && sig.dbm != null ? { wifiSignal: sig.dbm + ' dBm' } : {}));
      } finally { clearInterval(watch); }
    },
    async battery(ctx) {
      const b = await QFApp.qf.getBattery();
      if (!b.hasBattery) { if (QFApp.getResult('battery').status === 'pending') set('battery', 'na'); return; }
      const health = b.designedCapacity && b.maxCapacity ? Math.min(100, Math.round((b.maxCapacity / b.designedCapacity) * 100)) : null;
      set('battery', null, Object.assign({ level: b.percent + '%', charging: b.isCharging ? 'yes' : 'no' },
        health != null ? { health: health + '%' } : {}, b.cycleCount ? { cycles: String(b.cycleCount) } : {}));
      if (QFApp.chargerCheck && !ctx.cancelled()) {
        const d = await QFApp.chargerCheck((c, i) => ctx.progress((i + 1) / 10), ctx.cancelled);
        if (d && d.plugged) { const { plugged, ...det } = d; set('battery', null, det); }
      }
    },
    async speakers() { await QFApp.speakerSelfTest(); },
    async gpu(ctx) {
      const G = QFApp.gpu, WARMUP = 10;
      // must be on screen: an off-screen canvas is never presented, so frames pile up and the result is wrong
      const canvas = h('canvas', { class: 'autorun-gpu' }); canvas.width = 640; canvas.height = 360;
      ar.canvas = canvas; paint();
      const g = G.setup(canvas);
      if (!g) { set('gpu', 'fail', { renderer: G.renderer() || '' }); return; }
      let lost = false, frames = 0, passes = 1, raf = 0, maxTemp = null;
      const fps = [], total = G.secs() + WARMUP, t0 = performance.now();
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
      const frame = now => {
        g.gl.viewport(0, 0, canvas.width, canvas.height); g.gl.uniform2f(g.res, canvas.width, canvas.height); g.gl.uniform1f(g.t, (now - t0) / 1000);
        for (let k = 0; k < passes; k++) { g.gl.blendColor(0, 0, 0, 1 / (k + 1)); g.gl.drawArrays(g.gl.TRIANGLE_STRIP, 0, 4); }
        frames++; raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      try {
        while (!lost) {
          await QFApp.sleep(1000);
          if (ctx.cancelled()) return;
          const el = (performance.now() - t0) / 1000;
          if (el < WARMUP) { if (frames >= 55 && passes < 1024) passes *= 2; } else if (!document.hidden) fps.push(frames);
          frames = 0;
          ctx.progress(el / total);
          if (QFApp.qf && QFApp.qf.getGpuSensors) QFApp.qf.getGpuSensors().then(s => { const v = L.cleanTemp(s.gpuTemp); if (v != null) maxTemp = Math.max(maxTemp || 0, v); }).catch(() => {});
          if (el >= total) break;
        }
      } finally { cancelAnimationFrame(raf); ar.canvas = null; canvas.remove(); }
      const ev = L.evaluateGpu({ fps, contextLost: lost });
      if (ev.status === 'pending') { ar.notDone.push('gpu'); return; }   // window hidden: too few frames to judge
      const avg = fps.length ? Math.round(fps.reduce((a, b) => a + b, 0) / fps.length) : 0;
      set('gpu', ev.status, { avgFps: avg + ' fps', drop: ev.dropPct == null ? '—' : ev.dropPct.toFixed(0) + '%', freezes: String(ev.freezes),
        load: '×' + passes, gpuTemp: maxTemp == null ? '—' : Math.round(maxTemp) + ' °C', renderer: G.renderer() || '' });
    },
    async cooling(ctx) {
      const total = QFApp.coolSecs(), perf = [], samples = [];
      let bucket = [], maxTemp = null, lastTemp = null;
      const stop = QFApp.cpuLoad.startLoad(QFApp.cpuLoad.threads(), r => bucket.push(r));
      const t0 = Date.now();
      QFApp.stress.start('cpu', total);
      try {
        while ((Date.now() - t0) / 1000 < total) {
          await QFApp.sleep(1000);
          if (ctx.cancelled()) return;
          if (bucket.length) perf.push(bucket.reduce((a, b) => a + b, 0) / bucket.length);
          bucket = [];
          ctx.progress((Date.now() - t0) / 1000 / total);
          if (QFApp.qf && perf.length % 2 === 0) QFApp.qf.getSensors().then(s => { const v = L.cleanTemp(s.cpuTemp); lastTemp = v; if (v != null) maxTemp = Math.max(maxTemp || 0, v); }).catch(() => {});
          const el = Math.round((Date.now() - t0) / 1000);
          if (el % 5 === 0 && perf.length) {
            const base = perf.slice(0, Math.max(1, Math.round(perf.length * 0.1))), b = base.reduce((a, x) => a + x, 0) / base.length;
            samples.push({ s: el, temp: lastTemp == null ? null : Math.round(lastTemp), perf: Math.round((perf[perf.length - 1] / b) * 100), fps: null });
            QFApp.stress.beat();
          }
        }
      } finally { stop(); QFApp.stress.clear(); }
      if (perf.length < total * 0.9) { ar.notDone.push('cooling'); return; }   // timers slowed down: not a valid run
      const ev = L.evaluateCooling({ samples: perf, maxTemp });
      set('cooling', ev.status, { duration: perf.length + ' s', drop: ev.dropPct == null ? '—' : ev.dropPct.toFixed(0) + '%',
        maxTemp: maxTemp == null ? '—' : Math.round(maxTemp) + ' °C', stressMode: QFApp.QFStressName('cpu'), _graph: JSON.stringify(samples) });
    }
  };
  const NEEDS_DESKTOP = ['storage', 'battery'];

  const ar = { notDone: [], running: false, queue: [], index: -1, progress: 0, cancel: false, finished: false, stopped: false, byHand: [], box: null };

  /** Tests this repair type would auto-run now (skips manual results and tests already done). */
  const own = () => ORDER.filter(id => QFApp.inPreset(id) && (QFApp.qf || !NEEDS_DESKTOP.includes(id)) && QFApp.steps.some(s => s.id === id));   // all automatic tests of this repair type
  function plan() {
    return own().filter(id => { const r = QFApp.getResult(id); return !r.manual && !(r.details || {})[DONE_KEY[id]] && r.status !== 'na'; });
  }
  function byHand() {
    const out = [];
    if (QFApp.inPreset('webcam')) out.push(t('webcamName'));
    if (QFApp.inPreset('battery') && QFApp.getResult('battery').status !== 'na' && !(QFApp.getResult('battery').details || {}).runtime) out.push(t('drainName'));
    return out;
  }
  const current = () => (ar.running ? ar.queue[ar.index] : null);
  /** True while this test is still waiting for (or in) Auto-run: its page shows a notice instead. */
  const blocks = id => ar.running && ar.queue.indexOf(id) >= ar.index;
  const rerenderIf = id => { const s = QFApp.current(); if (s && s.id === id) QFApp.rerender(); };

  /** only = optional list of test ids (Retest failed); otherwise every test this repair type would auto-run. */
  async function start(only) {
    if (ar.running || (QFApp.prove && QFApp.prove.running())) return;
    const q = Array.isArray(only) ? plan().filter(id => only.includes(id)) : plan();
    Object.assign(ar, { notDone: [], queue: q, index: 0, progress: 0, cancel: false, finished: false, stopped: false, byHand: byHand() });
    ar.running = ar.queue.length > 0;
    QFApp.renderNav();
    paint();
    if (!ar.running) return;
    const s0 = QFApp.current(); if (s0 && ar.queue.includes(s0.id)) QFApp.rerender();
    for (ar.index = 0; ar.index < ar.queue.length; ar.index++) {
      const id = ar.queue[ar.index];
      ar.progress = 0; paint();
      try {
        await ENGINES[id]({ progress: p => { ar.progress = Math.max(0, Math.min(1, p)); }, cancelled: () => ar.cancel });
      } catch (e) { console.warn('autorun', id, e); }
      if (ar.cancel) break;
      rerenderIf(id);
    }
    ar.stopped = ar.cancel; ar.finished = !ar.cancel; ar.running = false;
    QFApp.renderNav();
    if (ar.finished) {
      const n = st => ar.queue.filter(id => QFApp.getResult(id).status === st).length;
      const parts = ['pass', 'warn', 'fail'].filter(st => n(st)).map(st => `${n(st)} ${t(st)}`);
      QFApp.alertDone(t('autorunDone'), parts.join(', ') || t('autorunDone'));
      if (QFApp.sayKey) setTimeout(() => QFApp.sayKey(n('fail') ? 'sayAutorunFail' : 'sayAutorunDone', { n: n('fail') }), 900);
      if (QFApp.deepAfterAutorun) QFApp.deepAfterAutorun(ar.queue);   // 2.3.0: dig into what failed
    }
    const s = QFApp.current(); if (s && ar.queue.includes(s.id)) QFApp.rerender();
    paint();
  }
  function stop() { if (ar.running) { ar.cancel = true; paint(); } else close(); }
  function close() { if (ar.box) ar.box.remove(); ar.box = null; clearInterval(ar.timer); ar.timer = 0; ar.finished = ar.stopped = false; }

  function paint() {
    if (!ar.box) {
      ar.box = h('div', { class: 'autorun-box no-print', role: 'status' });
      document.body.append(ar.box);
      ar.timer = setInterval(paint, 500);
    }
    const name = id => t((QFApp.steps.find(s => s.id === id) || {}).titleKey || id);
    if (!ar.running && !ar.finished && !ar.stopped) {
      ar.box.replaceChildren(h('h3', {}, QFIcon('play'), t('autorunTitle')), h('p', { class: 'help', text: t(own().length ? 'autorunAllDone' : 'autorunNothing') }),
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: close }, t('autorunClose'))));
      return;
    }
    const items = ar.queue.map((id, i) => {
      const cls = !ar.running ? 'done' : i < ar.index ? 'done' : i === ar.index ? 'now' : '';
      const pct = i === ar.index && ar.running ? ` ${Math.round(ar.progress * 100)}%` : '';
      const st = i < ar.index || !ar.running ? QFApp.getResult(id).status : null;
      return h('li', { class: cls }, name(id) + pct, st && st !== 'pending' ? h('span', { class: 'chip ' + st, style: 'margin-left:6px', text: t(st) }) : null);
    });
    ar.box.replaceChildren(...[
      h('h3', {}, QFIcon(ar.running ? 'play' : 'check'), ar.running ? t('autorunTitle') : t(ar.stopped ? 'autorunStopped' : 'autorunDone')),
      h('ol', {}, items),
      ar.canvas || null,
      ar.notDone.length ? h('div', { class: 'warn', style: 'margin:0 0 8px', text: t('autorunNotDone', { list: ar.notDone.map(name).join(', ') }) }) : null,
      ar.byHand.length ? h('p', { class: 'help', style: 'margin:0 0 8px', text: t('autorunByHand', { list: ar.byHand.join(', ') }) }) : null,
      h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', disabled: ar.running && ar.cancel, onclick: stop }, ar.running ? QFIcon('stop') : null, t(ar.running ? (ar.cancel ? 'recStopping' : 'autorunStop') : 'autorunClose')))].filter(Boolean));
  }
  window.addEventListener('langchange', () => { if (ar.box) paint(); });

  QFApp.autorun = { start, stop, blocks, current, state: ar, plan };
})();
