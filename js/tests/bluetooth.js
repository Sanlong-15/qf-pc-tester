/* Bluetooth: list paired / connected devices (desktop). Passes automatically when a device shows as connected. */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'bluetooth', titleKey: 'step_bluetooth', helpKey: 'btHelp', allowNA: true,
    render(el, api) {
      const { t, qf } = api;
      if (!qf || !qf.getBluetooth) { el.append(h('div', { class: 'warn', text: t('needDesktop') })); return; }
      const box = h('div', { text: t('loading') });
      let timer = 0;
      const load = () => qf.getBluetooth().then(list => {
        box.innerHTML = '';
        if (list == null) { box.append(h('div', { class: 'warn', text: t('btUnavailable') })); return; }
        if (!list.length) { box.append(h('p', { class: 'help', text: t('btNone') })); return; }
        list.forEach(d => box.append(h('div', { class: 'port-row' },
          h('span', {}, h('strong', { text: d.name }), d.type ? h('span', { class: 'help', text: '  ' + d.type }) : null),
          h('span', { class: 'chip ' + (d.connected ? 'pass' : 'na'), text: d.connected ? t('btConnected') : t('btPaired') }))));
        const conn = list.filter(d => d.connected);
        api.setResult(conn.length && api.result().status === 'pending' ? 'pass' : null,
          { bluetooth: `${list.length} ${t('btPaired').toLowerCase()}, ${conn.length} ${t('btConnected').toLowerCase()}` });
      }).catch(e => { box.textContent = t('na') + ' (' + e.message + ')'; });
      load();
      timer = setInterval(load, 4000);
      api.onLeave(() => clearInterval(timer));
      el.append(box);
    }
  });
})();
