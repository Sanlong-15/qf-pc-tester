/* Storage: SMART health per disk + write/read speed (desktop app only). */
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
      qf.getDiskHealth().then(list => {
        disks.innerHTML = '';
        const tbl = h('table', { style: 'width:100%;border-collapse:collapse' },
          h('tr', {}, ['disk', 'model', 'stoHealth'].map(k => h('th', { style: 'text-align:left;padding:4px', text: t(k) }))),
          list.map(d => h('tr', {},
            h('td', { style: 'padding:4px', text: `${d.type || ''} ${L.formatBytes(d.size)}` }),
            h('td', { style: 'padding:4px', text: d.name || '—' }),
            h('td', { style: 'padding:4px' }, h('span', { class: 'chip ' + (d.smart === 'Ok' ? 'pass' : d.smart ? 'fail' : 'na'), text: d.smart || t('na') })))));
        disks.append(tbl);
        const health = list.map(d => `${d.name || d.type}: ${d.smart || "—"}`).join('; ');
        const bad = list.some(d => d.smart && d.smart !== 'Ok');
        api.setResult(bad ? 'fail' : null, { health });
      }).catch(e => { disks.textContent = t('na') + ' (' + e.message + ')'; });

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
