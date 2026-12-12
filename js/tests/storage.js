/* Storage: full SMART per disk (bundled smartctl, Windows readings as fallback) + write/read speed (desktop app only). */
(function () {
  const { h } = QFApp;
  const L = window.QFLogic;

  QFApp.registerTest({
    id: 'storage', titleKey: 'step_storage', helpKey: 'stoHelp', allowNA: true,
    render(el, api) {
      const { t, stat, qf } = api;
      if (!qf) { el.append(h('div', { class: 'warn', text: t('needDesktop') })); return; }
      const prev = api.result().details;
      const disks = h('div', { text: t('loading') });
      const stats = h('div', { class: 'stats' }, stat('stoWrite', prev.write || '—', 'sW'), stat('stoRead', prev.read || '—', 'sR'));
      const msg = h('div');

      const dash = v => (v == null ? '—' : String(v));
      async function loadHealth() {
        const r = await QFApp.readDisks(t);
        disks.replaceChildren();
        if (!r.smart && r.list.length) disks.append(h('p', { class: 'help', text: t('stoSmartFallback') }));
        if (!r.list.length) { disks.append(h('div', { class: 'warn', text: t('stoSmartNA') })); return; }
        disks.append(h('table', { class: 'simple' },
          h('tr', {}, ['disk', 'stoHealth', 'stoLifeLeft', 'stoHours', 'stoBadSectors', 'stoDiskTemp'].map(k => h('th', { text: t(k) }))),
          r.rows.map(({ d, v, bad }) => h('tr', {},
            h('td', { text: [d.model || d.name, d.type, d.size ? L.formatBytes(d.size) : null].filter(Boolean).join(' · ') }),
            h('td', {}, h('span', { class: 'chip ' + (v || 'na'), text: v ? t(v === 'warn' ? 'passWarn' : v) : t('na') })),
            h('td', { text: d.lifeLeft == null ? '—' : d.lifeLeft + '%' }), h('td', { text: dash(d.hours) }),
            h('td', { text: dash(bad) }), h('td', { text: d.temp == null ? '—' : d.temp + ' °C' })))));
        api.setResult(r.status, r.details);
      }
      loadHealth().catch(e => { disks.textContent = t('na') + ' (' + e.message + ')'; });

      const btn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        btn.disabled = true; btn.textContent = t('running'); msg.innerHTML = '';
        try {
          const r = await qf.diskSpeedTest();
          const w = Math.round(r.writeMBs) + ' MB/s', rd = Math.round(r.readMBs) + ' MB/s';
          document.getElementById('sW').textContent = w;
          document.getElementById('sR').textContent = rd;
          api.setResult(null, { write: w, read: rd });
        } catch (e) { msg.append(h('div', { class: 'err', text: e.message })); }
        btn.disabled = false; btn.textContent = t('stoRun');
      } }, t('stoRun'));
      el.append(disks, h('div', { style: 'margin-top:14px' }, btn), msg, stats);
    }
  });
})();
