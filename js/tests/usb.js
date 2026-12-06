/* USB devices: live list (desktop). New devices are highlighted; the technician logs which port type was used. */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'usb', titleKey: 'step_usb', helpKey: 'usbHelp', allowNA: true,
    render(el, api) {
      const { t, qf } = api;
      if (!qf || !qf.getUsb) { el.append(h('div', { class: 'warn', text: t('needDesktop') })); return; }
      const log = api.result().details._log ? JSON.parse(api.result().details._log) : [];   // [{name, port}]
      let baseline = null, timer = 0;
      const listBox = h('div', { text: t('loading') });
      const logBox = h('div');
      const save = () => {
        const count = p => log.filter(x => x.port === p).length;
        const summary = ['usbA', 'usbC'].filter(p => count(p)).map(p => `${t('port_' + p)}: ${count(p)}`).join(', ');
        api.setResult(log.length && api.result().status === 'pending' ? 'pass' : null, { _log: JSON.stringify(log), usb: summary });
        paintLog();
      };
      const paintLog = () => {
        logBox.innerHTML = '';
        if (log.length) logBox.append(h('h2', { style: 'margin-top:16px', text: t('usbLogged') }),
          h('ul', {}, log.map(x => h('li', { text: `${t('port_' + x.port)} — ${x.name}` }))));
      };
      const paint = list => {
        listBox.innerHTML = '';
        if (!list.length) { listBox.append(h('p', { class: 'help', text: t('usbNone') })); return; }
        list.forEach(d => {
          const isNew = baseline && !baseline.has(d.id);
          const logged = log.some(x => x.id === d.id);
          listBox.append(h('div', { class: 'port-row', style: isNew ? 'background:var(--pass-soft);border-radius:8px;padding:8px' : null },
            h('span', {}, h('strong', { text: d.name }), d.vendor ? h('span', { class: 'help', text: '  ' + d.vendor }) : null,
              isNew ? h('span', { class: 'chip pass', style: 'margin-left:8px', text: t('usbNew') }) : null),
            isNew && !logged ? h('div', { class: 'row' }, ['usbA', 'usbC'].map(p =>
              h('button', { class: 'btn', type: 'button', onclick: () => { log.push({ id: d.id, name: d.name, port: p }); save(); poll(); } }, t('port_' + p)))) : null));
        });
      };
      const poll = () => qf.getUsb().then(list => {
        if (!baseline) baseline = new Set(list.map(d => d.id));
        paint(list);
      }).catch(e => { listBox.textContent = t('na') + ' (' + e.message + ')'; });
      poll();
      timer = setInterval(poll, 2000);
      api.onLeave(() => clearInterval(timer));
      el.append(h('h2', { text: t('usbConnected') }), listBox, logBox);
      paintLog();
    }
  });
})();
