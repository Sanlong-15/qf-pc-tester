/* Bluetooth: list paired / connected devices (desktop). Passes automatically when a device shows as connected. */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'bluetooth', titleKey: 'step_bluetooth', helpKey: 'btHelp', allowNA: true,
    render(el, api) {
      const { t, qf } = api;
      // 10 s scan for nearby devices (desktop collects them quietly; the web version shows Chrome's own chooser).
      const scanMsg = h('div', { class: 'help' });
      const scanBtn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        if (!navigator.bluetooth) { scanMsg.className = 'warn'; scanMsg.textContent = t('btNoScan'); return; }
        scanBtn.disabled = true; scanMsg.className = 'help'; scanMsg.textContent = t('btScanning');
        if (qf && qf.btScanStart) {
          await qf.btScanStart(10000);
          navigator.bluetooth.requestDevice({ acceptAllDevices: true }).catch(() => {});
          await QFApp.sleep(10000);
          const list = await qf.btScanResult();
          const named = list.filter(d => d.name);
          scanMsg.className = list.length ? 'ok-msg' : 'warn';
          scanMsg.textContent = list.length ? t('btFound', { n: list.length, names: named.slice(0, 6).map(d => d.name).join(', ') || '—' }) : t('btFoundNone');
          api.setResult(null, { found: String(list.length) });
        } else {
          try { const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true }); scanMsg.className = 'ok-msg'; scanMsg.textContent = t('btFound', { n: 1, names: d.name || '—' }); api.setResult(null, { found: '1' }); }
          catch (e) { scanMsg.textContent = t('btScanWeb'); }
        }
        scanBtn.disabled = false;
      } }, QFIcon('play'), t('btScan'));
      el.append(h('div', { class: 'row', style: 'margin-bottom:6px' }, scanBtn), h('p', { class: 'help', style: 'margin:0 0 6px', text: t('btScanHelp') }), scanMsg);
      if (!qf || !qf.getBluetooth) { el.append(h('div', { class: 'warn', text: t('needDesktop') })); return; }
      el.append(h('h2', { style: 'margin-top:16px', text: t('btPairedTitle') }));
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
