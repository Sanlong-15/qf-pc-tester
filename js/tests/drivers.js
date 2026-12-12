/* Software & drivers (Windows): antivirus, last Windows update, devices with a driver problem (Device Manager yellow !), activation. Read-only. */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'drivers', titleKey: 'step_drivers', helpKey: 'drvHelp', allowNA: true,
    render(el, api) {
      const { t, stat, qf } = api;
      if (!qf || !qf.getDrivers) { el.append(h('div', { class: 'warn', text: t('needDesktop') })); return; }
      const box = h('div', { text: t('loading') });
      const btn = h('button', { class: 'btn', type: 'button', onclick: () => load() }, QFIcon('restart'), t('drvRecheck'));
      el.append(box, h('div', { style: 'margin-top:12px' }, btn));
      let alive = true; api.onLeave(() => { alive = false; });
      async function load() {
        btn.disabled = true; box.replaceChildren(h('p', { class: 'help', text: t('drvReading') }));
        const [r, sw] = await Promise.all([qf.getDrivers().catch(e => ({ supported: true, error: e.message })),
          qf.getSoftware ? qf.getSoftware().catch(() => null) : null]);
        btn.disabled = false;
        if (!alive) return;
        if (!r.supported) {
          box.replaceChildren(h('div', { class: 'warn', text: t('drvWindowsOnly') }));
          if (api.result().status === 'pending') api.setResult('na');
          return;
        }
        const swBox = softwareBox(sw);
        if (r.error) { box.replaceChildren(...[h('div', { class: 'err', text: t('drvError', { err: r.error }) }), swBox.el].filter(Boolean)); if (swBox.det) api.setResult(null, swBox.det); return; }
        const act = r.activated == null ? '—' : r.activated ? t('yn_yes') : t('yn_no');
        box.replaceChildren(...[swBox.el,
          h('div', { class: 'stats' }, stat('drvProblems', String(r.problems.length)), stat('drvActivated', act)),
          r.problems.length
            ? h('table', { class: 'simple' }, h('tr', {}, ['drvDevice', 'drvClass', 'drvCode'].map(k => h('th', { text: t(k) }))),
                r.problems.map(d => h('tr', {}, h('td', { text: d.name }), h('td', { text: d.cls }), h('td', { text: d.code != null ? String(d.code) : d.status }))))
            : h('div', { class: 'ok-msg' }, QFIcon('check'), ' ', t('drvAllOk')),
          r.activated === false ? h('div', { class: 'warn', text: t('drvNotActivated') }) : null].filter(Boolean));
        api.setResult(null, Object.assign({ problems: String(r.problems.length), drvList: r.problems.map(d => d.name).join(', ') }, swBox.det || {},
          r.activated == null ? {} : { activated: r.activated ? 'yes' : 'no' }));
      }
      /** Antivirus + last update: shown above the driver list; problems only ever warn (logic.softwareVerdict). */
      function softwareBox(sw) {
        if (!sw || !sw.supported) return { el: null, det: null };
        const L = window.QFLogic;
        const av = sw.av == null ? null : sw.av.map(a => Object.assign({ name: a.name }, L.avState(a.state)));
        const days = L.daysSince(sw.lastUpdate);
        const v = L.softwareVerdict({ av, lastUpdateDays: days });
        const avText = av == null ? '—' : av.length ? av.map(a => `${a.name}: ${t(a.on ? 'avOn' : 'avOffShort')}, ${t(a.upToDate ? 'avUpToDate' : 'avOutdated')}`).join(' · ') : t('avNone');
        const updText = days == null ? '—' : new Date(sw.lastUpdate).toLocaleDateString() + ' (' + t('swDaysAgo', { days }) + ')';
        const det = { antivirus: avText, lastUpdate: updText, swWarn: v.status ? 'yes' : 'no' };
        const el = h('div', { style: 'margin-bottom:12px' },
          h('div', { class: 'stats' }, stat('swAntivirus', avText), stat('swLastUpdate', updText)),
          v.reasons.map(k => h('div', { class: 'warn', text: t(k, { days }) })));
        return { el, det };
      }
      load();
    }
  });
})();
