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
      let stopLoad = null, timers = [];
      const startBtn = h('button', { class: 'btn primary big', type: 'button', onclick: run }, QFIcon('thermometer'), t('start'));
      const stopBtn = h('button', { class: 'btn big', type: 'button', disabled: true, onclick: () => finish(true) }, QFIcon('stop'), t('stop'));
      if (!qf) msg.append(h('div', { class: 'warn', text: t('needDesktop') }));

      let perf = [], temps = [], maxTemp = null, bucket = [], total = 0, running = false;

      function cleanup() {
        timers.forEach(clearInterval); timers = [];
        if (stopLoad) { stopLoad(); stopLoad = null; }
        running = false;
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
          maxTemp: maxTemp == null ? '—' : Math.round(maxTemp) + ' °C'
        });
      }
      async function run() {
        cleanup();
        total = secs();
        perf = []; temps = []; bucket = []; maxTemp = null; running = true;
        startBtn.disabled = true; stopBtn.disabled = false; dur.disabled = true;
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
        h('div', { class: 'row' }, startBtn, stopBtn, h('label', { class: 'field' }, t('coolDuration'), dur)),
        h('div', { class: 'progress' }, prog), msg, stats, chart,
        h('div', { class: 'help', style: 'margin-top:6px' }, h('span', { class: 'legend' }, h('i', { style: 'background:#1640b0' }), t('coolPerf')),
          h('span', { class: 'legend' }, h('i', { style: 'background:#d0342c' }), t('coolTemp'))));
    }
  });
})();
