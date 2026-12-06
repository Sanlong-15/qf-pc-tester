/* CPU speed: all-thread benchmark using Blob Web Workers (works from file:// too).
   Also exposes QFApp.cpuLoad for the cooling stress test. */
(function () {
  const { h } = QFApp;

  // Each worker does fixed-size chunks of integer + float math and reports chunks done every 250 ms.
  const WORKER_SRC = `
    let run = false;
    function chunk() {
      let x = 0x9e3779b9 | 0, f = 1.0001;
      for (let i = 0; i < 200000; i++) {
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        f = f * 1.0000001 + Math.sqrt((x >>> 0) % 1000 + i);
      }
      return f + x;
    }
    onmessage = e => {
      if (e.data === 'stop') { run = false; return; }
      run = true;
      let count = 0, last = performance.now(), sink = 0;
      (function loop() {
        const end = performance.now() + 50;
        while (performance.now() < end) { sink += chunk(); count++; }
        const now = performance.now();
        if (now - last >= 250) { postMessage({ chunks: count, ms: now - last, sink: sink % 2 }); count = 0; last = now; }
        if (run) setTimeout(loop, 0);
      })();
    };`;
  let url = null;

  /** Start load on n threads. onTick(chunksPerSecond total) called ~every 250 ms. Returns stop(). */
  function startLoad(n, onTick) {
    url = url || URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    const rates = new Array(n).fill(0);
    const workers = Array.from({ length: n }, (_, i) => {
      const w = new Worker(url);
      w.onmessage = e => { rates[i] = e.data.chunks / (e.data.ms / 1000); if (i === 0) onTick(rates.reduce((a, b) => a + b, 0)); };
      w.postMessage('go');
      return w;
    });
    return () => workers.forEach(w => { w.postMessage('stop'); w.terminate(); });
  }
  QFApp.cpuLoad = { startLoad, threads: () => navigator.hardwareConcurrency || 4 };

  QFApp.registerTest({
    id: 'cpu', titleKey: 'step_cpu', helpKey: 'cpuHelp',
    render(el, api) {
      const { t, stat } = api;
      const n = QFApp.cpuLoad.threads();
      const prev = api.result().details;
      const stats = h('div', { class: 'stats' },
        stat('cpuScore', prev.score || '—', 'cpuScoreV'), stat('cpuPerCore', prev.perThread || '—', 'cpuPerV'), stat('cpuThreads', n));
      const prog = h('i');
      let stop = null;
      const btn = h('button', { class: 'btn primary big', type: 'button', onclick: run }, QFIcon('play'), t('start'));
      async function run() {
        btn.disabled = true; QFIcon.set(btn, null, t('running'));
        const samples = [];
        const t0 = performance.now();
        stop = startLoad(n, r => {
          if (performance.now() - t0 > 2000) samples.push(r);   // skip 2 s warm-up
          prog.style.width = Math.min(100, (performance.now() - t0) / 120) + '%';
        });
        await QFApp.sleep(12000);
        if (!stop) return;          // left the page
        stop(); stop = null;
        const avg = samples.reduce((a, b) => a + b, 0) / Math.max(1, samples.length);
        const score = Math.round(avg);
        const per = Math.round(score / n);
        document.getElementById('cpuScoreV').textContent = score;
        document.getElementById('cpuPerV').textContent = per;
        api.setResult(score > 0 ? 'pass' : null, { score: String(score), perThread: String(per), threads: String(n) });
        btn.disabled = false; QFIcon.set(btn, 'restart', t('start'));
      }
      api.onLeave(() => { if (stop) { stop(); stop = null; } });
      el.append(btn, h('div', { class: 'progress' }, prog), stats, h('p', { class: 'help', text: t('cpuNote') }));
    }
  });
})();
