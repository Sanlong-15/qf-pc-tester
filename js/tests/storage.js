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
            h('td', { style: 'padding:4px' }, h('span', { class: 'chip ' + (/^ok$/i.test(d.smart || '') ? 'pass' : d.smart ? 'fail' : 'na'), text: d.smart || t('na') })))));
        disks.append(tbl);
        const health = list.map(d => `${d.name || d.type}: ${d.smart || "—"}`).join('; ');
        const bad = list.some(d => d.smart && !/^ok$/i.test(d.smart));
        api.setResult(bad ? 'fail' : null, Object.assign({ health }, list.length ? { size: Math.round(list.reduce((a, d) => a + (d.size || 0), 0) / 1e9) + ' GB' } : {}));
      }).catch(e => { disks.textContent = t('na') + ' (' + e.message + ')'; });

      // Wear / power-on hours / read errors (Windows counters). Worst disk goes into the result.
      const wear = h('div', { style: 'margin-top:10px' });
      if (qf.getDiskWear) qf.getDiskWear().then(r => {
        if (!r.supported) { wear.append(h('p', { class: 'help', text: t('wearNA') })); return; }
        if (r.error || !r.disks.length) { wear.append(h('p', { class: 'help', text: t('wearError', { err: r.error || '—' }) })); return; }
        const f = v => (v == null ? '—' : String(v));
        wear.append(h('table', { class: 'simple' },
          h('tr', {}, ['disk', 'stoWear', 'stoHours', 'stoReadErr', 'coolTemp'].map(k => h('th', { text: t(k) }))),
          r.disks.map(d => h('tr', {}, h('td', { text: `${d.name} ${d.media}`.trim() }), h('td', { text: d.wear == null ? '—' : d.wear + '%' }),
            h('td', { text: f(d.hours) }), h('td', { text: f(d.readErrors) }), h('td', { text: d.temp == null ? '—' : d.temp + ' °C' })))));
        const max = k => { const v = r.disks.map(d => d[k]).filter(x => x != null); return v.length ? Math.max(...v) : null; };
        const det = {};
        if (max('wear') != null) det.wear = max('wear') + '%';
        if (max('hours') != null) det.hours = max('hours') + ' h';
        if (max('readErrors') != null) det.readErrors = String(r.disks.reduce((a, d) => a + (d.readErrors || 0), 0));
        if (Object.keys(det).length) api.setResult(null, det);
      }).catch(() => {});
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
      el.append(disks, wear, h('div', { style: 'margin-top:14px' }, btn), msg, stats);
    }
  });
})();
