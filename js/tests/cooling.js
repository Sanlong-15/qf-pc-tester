/* Cooling: full-load stress test. Watches for throttling (performance drop) and, in the desktop app, CPU temperature. */
(function () {
  const { h } = QFApp;
  const L = window.QFLogic;
  const secs = () => Math.max(30, Math.min(1800, +localStorage.getItem('qf.coolSecs') || 180));

  function drawChart(canvas, perf, temps, total) {
    const r = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(r.width)) { canvas.width = Math.round(r.width); canvas.height = Math.round(r.height); }
    const c = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    c.clearRect(0, 0, W, H);
    const line = (arr, max, color) => {
      if (!arr.length) return;
      c.strokeStyle = color; c.lineWidth = 2; c.beginPath();
      arr.forEach((v, i) => {
        if (v == null) return;
        const x = (i / Math.max(1, total - 1)) * W, y = H - 8 - (v / max) * (H - 16);
        i === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      });
      c.stroke();
    };
    line(perf, Math.max(...perf) * 1.1 || 1, '#1640b0');
    line(temps, 110, '#d0342c');
    // 95 °C line
    if (temps.some(v => v != null)) {
      c.setLineDash([4, 4]); c.strokeStyle = 'rgba(208,52,44,.5)'; c.beginPath();
      const y = H - 8 - (95 / 110) * (H - 16); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); c.setLineDash([]);
    }
  }

  // ---- 1.8.0: CPU + GPU mode, 5-second samples for the report graph, and "turned off during the test" ----
  const mode = () => (localStorage.getItem('qf.coolMode') === 'cpugpu' ? 'cpugpu' : 'cpu');
  const FLAG = 'qf.stressRunning';
  const stress = {
    start(m, total) { localStorage.setItem(FLAG, JSON.stringify({ session: QFApp.state.startedAt, mode: m, secs: total, start: Date.now(), beat: Date.now() })); },
    beat() { try { const f = JSON.parse(localStorage.getItem(FLAG)); if (f) { f.beat = Date.now(); localStorage.setItem(FLAG, JSON.stringify(f)); } } catch (e) { /* ignore */ } },
    clear() { localStorage.removeItem(FLAG); },
    /** SVG line chart (temperature red, speed blue, fps green) from samples [{s, temp, perf, fps}]. */
    svg(samples, t) {
      const W = 640, H = 180, P = 28;
      if (!Array.isArray(samples) || samples.length < 2) return '';
      const maxS = samples[samples.length - 1].s || 1;
      const x = v => P + (v / maxS) * (W - P - 8);
      const path = (key, max) => samples.filter(p => p[key] != null).map((p, i) => (i ? 'L' : 'M') + x(p.s).toFixed(1) + ',' + (H - P - (Math.min(p[key], max) / max) * (H - P - 10)).toFixed(1)).join(' ');
      const maxFps = Math.max(60, ...samples.map(p => p.fps || 0));
      const y95 = (H - P - (95 / 110) * (H - P - 10)).toFixed(1);
      const lines = [['temp', 110, '#d0342c'], ['perf', 120, '#1640b0'], ['fps', maxFps * 1.1, '#1f8a4c']].map(([k, m, c]) => {
        const d = path(k, m); return d ? `<path d="${d}" fill="none" stroke="${c}" stroke-width="2"/>` : '';
      }).join('');
      const endLbl = maxS < 90 ? maxS + ' s' : Math.round(maxS / 60) + ' min';
      const esc = v => String(v).replace(/[<>&"]/g, '');
      return `<svg class="stress-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(t('stressGraph'))}">` +
        `<rect x="${P}" y="10" width="${W - P - 8}" height="${H - P - 10}" fill="none" stroke="#c8cfdb"/>` +
        (samples.some(p => p.temp != null) ? `<line x1="${P}" x2="${W - 8}" y1="${y95}" y2="${y95}" stroke="#d0342c" stroke-dasharray="4 4" opacity=".5"/><text x="${P + 4}" y="${+y95 - 4}" font-size="10" fill="#d0342c">95 °C</text>` : '') +
        lines + `<text x="${P}" y="${H - 8}" font-size="11" fill="#5b6478">0</text><text x="${W - 8}" y="${H - 8}" font-size="11" fill="#5b6478" text-anchor="end">${endLbl}</text></svg>`;
    }
  };
  QFApp.stress = stress;
  // A stress test that never finished means the computer turned off (or crashed) during it. A normal close clears the flag.
  window.addEventListener('pagehide', () => stress.clear());
  setTimeout(() => {
    let f = null;
    try { f = JSON.parse(localStorage.getItem(FLAG)); } catch (e) { f = null; }
    stress.clear();
    if (!f || f.session !== QFApp.state.startedAt) return;
    const r = QFApp.getResult('cooling');
    if (r.manual) return;
    QFApp.setResult('cooling', { status: 'fail', details: { shutdown: 'yes', stressMode: QFApp.QFStressName(f.mode),
      duration: Math.round(((f.beat || f.start) - f.start) / 1000) + ' s' } });
    const s = QFApp.current(); if (s && s.id === 'cooling') QFApp.rerender();
  }, 1200);
  QFApp.QFStressName = m => QFI18n.t(m === 'cpugpu' ? 'stressCpuGpu' : 'stressCpu');

  QFApp.coolSecs = secs;
  QFApp.registerTest({
    id: 'cooling', titleKey: 'step_cooling', helpKey: 'coolHelp', helpVars: () => ({ s: secs() }),
    render(el, api) {
      const { t, stat, qf } = api;
      const prev = api.result().details;
      const stats = h('div', { class: 'stats' },
        stat('coolTemp', '—', 'cTemp'), stat('coolMaxTemp', prev.maxTemp || '—', 'cMax'),
        stat('coolDrop', prev.drop || '—', 'cDrop'), stat('coolPerf', '—', 'cPerf'));
      const chart = h('canvas', { class: 'chart' });
      const prog = h('i');
      const msg = h('div');
      const dur = h('input', { type: 'number', min: 30, max: 1800, step: 30, value: secs(), style: 'width:100px',
        onchange: e => { localStorage.setItem('qf.coolSecs', e.target.value); } });
      const modeSel = h('select', { onchange: e => localStorage.setItem('qf.coolMode', e.target.value) },
        ['cpu', 'cpugpu'].map(m => h('option', { value: m, text: QFApp.QFStressName(m), selected: m === mode() })));
      const quick = [3, 10, 30].map(m => h('button', { class: 'btn', type: 'button', onclick: () => { dur.value = m * 60; localStorage.setItem('qf.coolSecs', m * 60); } }, t('minutes', { n: m })));
      const gpuCanvas = h('canvas', { class: 'stress-gpu', hidden: true }); gpuCanvas.width = 480; gpuCanvas.height = 200;
      const graphBox = h('div', { html: prev._graph ? stress.svg(JSON.parse(prev._graph), t) : '' });
      let stopLoad = null, timers = [];
      const startBtn = h('button', { class: 'btn primary big', type: 'button', onclick: run }, QFIcon('thermometer'), t('start'));
      const stopBtn = h('button', { class: 'btn big', type: 'button', disabled: true, onclick: () => finish(true) }, QFIcon('stop'), t('stop'));
      if (!qf) msg.append(h('div', { class: 'warn', text: t('needDesktop') }));

      let perf = [], temps = [], maxTemp = null, bucket = [], total = 0, running = false, runMode = 'cpu';

      let samples = [], fpsNow = null, gpuStop = null;
      function cleanup() {
        timers.forEach(clearInterval); timers = [];
        if (stopLoad) { stopLoad(); stopLoad = null; }
        if (gpuStop) { gpuStop(); gpuStop = null; }
        if (running) stress.clear();
        running = false;
      }
      /** GPU load on a visible canvas (same shader as the Graphics test), raising the work until under ~55 fps. */
      function startGpu() {
        const g = QFApp.gpu && QFApp.gpu.setup(gpuCanvas);
        if (!g) return null;
        gpuCanvas.hidden = false;
        let raf = 0, frames = 0, passes = 1, t0 = performance.now(), alive = true;
        const frame = now => {
          if (!alive) return;
          g.gl.viewport(0, 0, gpuCanvas.width, gpuCanvas.height); g.gl.uniform2f(g.res, gpuCanvas.width, gpuCanvas.height); g.gl.uniform1f(g.t, (now - t0) / 1000);
          for (let k = 0; k < passes; k++) { g.gl.blendColor(0, 0, 0, 1 / (k + 1)); g.gl.drawArrays(g.gl.TRIANGLE_STRIP, 0, 4); }
          frames++; raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        const tick = setInterval(() => { fpsNow = frames; if (frames >= 55 && passes < 1024 && performance.now() - t0 < 12000) passes *= 2; frames = 0; }, 1000);
        return () => { alive = false; cancelAnimationFrame(raf); clearInterval(tick); gpuCanvas.hidden = true; fpsNow = null; };
      }
      function finish(early) {
        if (!running) return;
        cleanup();
        startBtn.disabled = false; stopBtn.disabled = true; dur.disabled = false;
        const ev = L.evaluateCooling({ samples: perf, maxTemp });
        const drop = ev.dropPct == null ? '—' : ev.dropPct.toFixed(0) + '%';
        document.getElementById('cDrop').textContent = drop;
        if (early || perf.length < total * 0.9) {
          msg.innerHTML = ''; msg.append(h('div', { class: 'warn', text: t('coolStopped') }));
          return;
        }
        api.setResult(ev.status, {
          duration: perf.length + ' s', drop,
          maxTemp: maxTemp == null ? '—' : Math.round(maxTemp) + ' °C',
          stressMode: QFApp.QFStressName(runMode), shutdown: '',
          _graph: JSON.stringify(samples)
        });
        graphBox.innerHTML = stress.svg(samples, t);
      }
      async function run() {
        cleanup();
        total = secs();
        perf = []; temps = []; bucket = []; maxTemp = null; running = true; samples = [];
        startBtn.disabled = true; stopBtn.disabled = false; dur.disabled = true;
        runMode = mode();
        stress.start(runMode, total);
        if (runMode === 'cpugpu') gpuStop = startGpu();
        msg.innerHTML = '';
        let tempSeen = false, lastTemp = null;
        stopLoad = QFApp.cpuLoad.startLoad(QFApp.cpuLoad.threads(), r => bucket.push(r));
        const t0 = Date.now();
        timers.push(setInterval(() => {
          const v = bucket.length ? bucket.reduce((a, b) => a + b, 0) / bucket.length : null;
          bucket = [];
          if (v != null) { perf.push(v); temps.push(lastTemp); }
          const base = perf.slice(0, Math.max(1, Math.round(perf.length * 0.1)));
          const baseAvg = base.reduce((a, b) => a + b, 0) / base.length;
          if (v != null) document.getElementById('cPerf').textContent = Math.round((v / baseAvg) * 100) + '%';
          prog.style.width = Math.min(100, ((Date.now() - t0) / 1000 / total) * 100) + '%';
          drawChart(chart, perf, temps, total);
          const el = Math.round((Date.now() - t0) / 1000);
          if (el % 5 === 0 && v != null) {
            samples.push({ s: el, temp: lastTemp == null ? null : Math.round(lastTemp), perf: Math.round((v / baseAvg) * 100), fps: fpsNow });
            stress.beat();
          }
          if ((Date.now() - t0) / 1000 >= total) finish(false);
        }, 1000));
        if (qf) {
          const poll = async () => {
            try {
              const s = await qf.getSensors();
              const tc = L.cleanTemp(s.cpuTemp);
              lastTemp = tc;
              if (tc != null) {
                tempSeen = true;
                maxTemp = Math.max(maxTemp || 0, tc);
                document.getElementById('cTemp').textContent = Math.round(tc) + ' °C';
                document.getElementById('cMax').textContent = Math.round(maxTemp) + ' °C';
              }
            } catch (e) { /* sensor read failed: keep going */ }
          };
          poll();
          timers.push(setInterval(poll, 2000));
          setTimeout(() => { if (running && !tempSeen) msg.append(h('div', { class: 'warn', text: t(qf.platform === 'darwin' ? 'coolNoTempMac' : 'coolNoTemp') })); }, 6000);
        }
      }
      api.onLeave(() => { if (running) finish(true); cleanup(); });
      el.append(
        prev.shutdown ? h('div', { class: 'err', text: t('stressShutdownMsg') }) : '',
        h('div', { class: 'row' }, startBtn, stopBtn, h('label', { class: 'field' }, t('stressMode'), modeSel), h('label', { class: 'field' }, t('coolDuration'), dur), ...quick),
        h('div', { class: 'progress' }, prog), msg, stats, chart, gpuCanvas,
        h('div', { class: 'help', style: 'margin-top:6px' }, h('span', { class: 'legend' }, h('i', { style: 'background:#1640b0' }), t('coolPerf')),
          h('span', { class: 'legend' }, h('i', { style: 'background:#d0342c' }), t('coolTemp'))),
        graphBox);
    }
  });
})();
