/* Manual checklists (Ports, Body). Each item: works / broken / not present. Result auto-set from ticks. */
(function () {
  const { h } = QFApp;

  QFApp.registerChecklist = function ({ id, titleKey, helpKey, prefix, items }) {
    QFApp.registerTest({
      id, titleKey, helpKey,
      render(el, api) {
        const { t } = api;
        const raw = api.result().details._items;
        const marks = raw ? JSON.parse(raw) : {};
        const commit = () => {
          const vals = Object.values(marks);
          const status = vals.includes('bad') ? 'fail' : vals.includes('ok') ? 'pass' : null;
          const bad = items.filter(p => marks[p] === 'bad').map(p => `${t(prefix + p)}: ${t('fail')}`);
          const ok = items.filter(p => marks[p] === 'ok').length;
          api.setResult(status, { _items: JSON.stringify(marks), [id]: [...bad, ok ? `${ok} ${t('pass')}` : null].filter(Boolean).join(', ') });
        };
        items.forEach(p => {
          const btns = [['ok', 'check', 'pass'], ['bad', 'x', 'fail'], ['none', 'minus', 'na']].map(([v, s, tip]) =>
            h('button', { type: 'button', class: v + (marks[p] === v ? ' on' : ''), onclick: e => {
              marks[p] = v;
              e.currentTarget.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === e.currentTarget));
              commit();
            }, title: t(tip) }, QFIcon(s)));
          el.append(h('div', { class: 'port-row' }, h('span', { text: t(prefix + p) }), h('div', { class: 'tri' }, btns)));
        });
      }
    });
  };

  QFApp.registerChecklist({
    id: 'ports', titleKey: 'step_ports', helpKey: 'portsHelp', prefix: 'port_',
    items: ['usbA', 'usbC', 'hdmi', 'audio', 'charger', 'sd', 'lan', 'wifiBt']
  });
})();
