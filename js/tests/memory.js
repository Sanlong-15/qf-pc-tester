/* Memory: installed RAM (desktop) + write/verify pattern test on a large buffer. */
(function () {
  const { h } = QFApp;
  const L = window.QFLogic;
  const CHUNK = 64 * 1024 * 1024;   // bytes per block
  const MAX = 1024 * 1024 * 1024;   // test up to 1 GB

  async function patternTest(bytes, onProgress, isCancelled) {
    const blocks = [];
    let errors = 0, done = 0;
    const n = Math.ceil(bytes / CHUNK);
    try {
      for (let b = 0; b < n; b++) {
        if (isCancelled()) return null;
        const a = new Uint32Array(CHUNK / 4);
        const seed = (b * 2654435761) >>> 0;
        for (let i = 0; i < a.length; i++) a[i] = (i * 2654435761 + seed) >>> 0;
        blocks.push([a, seed]);
        done += CHUNK; onProgress(done / bytes / 2);
        await QFApp.sleep(0);
      }
    } catch (e) { /* could not allocate more: test what we got */ }
    let tested = 0;
    for (const [a, seed] of blocks) {
      if (isCancelled()) return null;
      for (let i = 0; i < a.length; i++) if (a[i] !== ((i * 2654435761 + seed) >>> 0)) errors++;
      tested += CHUNK; onProgress(0.5 + tested / (blocks.length * CHUNK) / 2);
      await QFApp.sleep(0);
    }
    return { tested, errors };
  }

  QFApp.memTest = patternTest;
  QFApp.registerTest({
    id: 'memory', titleKey: 'step_memory', helpKey: 'memHelp',
    render(el, api) {
      const { t, stat, qf } = api;
      const prev = api.result().details;
      const stats = h('div', { class: 'stats' },
        stat('memTotal', prev.installed || (navigator.deviceMemory ? '≥ ' + navigator.deviceMemory + ' GB' : '—'), 'mTot'),
        stat('memUsed', '—', 'mUsed'), stat('memSlots', prev.modules || '—', 'mSlots'),
        stat('memTested', prev.tested || '—', 'mTest'), stat('memErrors', prev.errors || '—', 'mErr'));
      const layout = h('div', { class: 'help' });
      const prog = h('i');
      let cancelled = false;
      api.onLeave(() => { cancelled = true; });
      if (qf) {
        qf.getMemory().then(m => {
          document.getElementById('mTot').textContent = L.formatBytes(m.total);
          document.getElementById('mUsed').textContent = L.formatBytes(m.active);
          const mods = (m.layout || []).filter(x => x.size > 0);
          document.getElementById('mSlots').textContent = mods.length ? mods.length + ' × ' + mods.map(x => L.formatBytes(x.size)).join(' + ') : '—';
          layout.textContent = mods.map(x => [x.type, x.clockSpeed && x.clockSpeed + ' MHz', x.manufacturer].filter(Boolean).join(' ')).join(' · ');
          api.setResult(null, { installed: L.formatBytes(m.total), modules: document.getElementById('mSlots').textContent });
        }).catch(e => console.warn(e));
      }
      const btn = h('button', { class: 'btn primary big', type: 'button', onclick: async () => {
        btn.disabled = true; QFIcon.set(btn, null, t('running'));
        const r = await patternTest(MAX, p => { prog.style.width = p * 100 + '%'; }, () => cancelled);
        if (!r) return;
        document.getElementById('mTest').textContent = L.formatBytes(r.tested);
        document.getElementById('mErr').textContent = r.errors;
        api.setResult(r.errors ? 'fail' : (r.tested > 0 ? 'pass' : null), { tested: L.formatBytes(r.tested), errors: String(r.errors) });
        btn.disabled = false; QFIcon.set(btn, 'restart', t('start'));
      } }, QFIcon('play'), t('start'));
      el.append(btn, h('div', { class: 'progress' }, prog), stats, layout);
    }
  });
})();
