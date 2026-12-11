/* Manual checklists (Ports, Body). Each item: works / broken / not present. Result auto-set from ticks. */
(function () {
  const { h } = QFApp;

  /** auto(api, found): optional, desktop detection. found(item, text) turns an item green by itself,
      only when the technician has not marked it, and shows what was detected next to its name. */
  QFApp.registerChecklist = function ({ id, titleKey, helpKey, prefix, items, auto }) {
    QFApp.registerTest({
      id, titleKey, helpKey,
      render(el, api) {
        const { t } = api;
        const det = api.result().details;
        const marks = det._items ? JSON.parse(det._items) : {};
        const seen = det._found ? JSON.parse(det._found) : {};
        const rows = {};
        const commit = () => {
          const vals = Object.values(marks);
          const status = vals.includes('bad') ? 'fail' : vals.includes('ok') ? 'pass' : null;
          const bad = items.filter(p => marks[p] === 'bad').map(p => `${t(prefix + p)}: ${t('fail')}`);
          const ok = items.filter(p => marks[p] === 'ok').length;
          api.setResult(status, { _items: JSON.stringify(marks), _found: JSON.stringify(seen),
            [id]: [...bad, ok ? `${ok} ${t('pass')}` : null].filter(Boolean).join(', ') });
        };
        const paint = p => {
          const r = rows[p];
          r.btns.forEach(b => b.classList.toggle('on', b.dataset.v === marks[p]));
          r.note.textContent = seen[p] ? t('portFound', { what: seen[p] }) : '';
        };
        items.forEach(p => {
          const btns = [['ok', 'check', 'pass'], ['bad', 'x', 'fail'], ['none', 'minus', 'na']].map(([v, s, tip]) =>
            h('button', { type: 'button', 'data-v': v, class: v, onclick: () => { marks[p] = v; paint(p); commit(); }, title: t(tip) }, QFIcon(s)));
          const note = h('span', { class: 'port-found' });
          rows[p] = { btns, note };
          el.append(h('div', { class: 'port-row' }, h('span', {}, t(prefix + p), ' ', note), h('div', { class: 'tri' }, btns)));
          paint(p);
        });
        if (auto) {
          const found = (p, text) => {
            if (!rows[p]) return;
            seen[p] = String(text || t('portDetected')).slice(0, 80);
            if (!marks[p]) marks[p] = 'ok';
            paint(p); commit();
          };
          auto(api, found);
        }
      }
    });
  };

  /** Desktop: HDMI / USB-C screen, headphone jack, Ethernet, SD card, lid sensor and fingerprint are detected when used. Read-only. */
  function portsAuto(api, found) {
    const qf = api.qf;
    if (!qf) return;
    const offs = [];
    if (qf.onEvent) {
      let susp = 0;
      offs.push(qf.onEvent(ev => {
        if (ev.type === 'display-added') found('hdmi', `${ev.w}×${ev.h}`);
        if (ev.type === 'suspend' || ev.type === 'lock-screen') susp = Date.now();
        if ((ev.type === 'resume' || ev.type === 'unlock-screen') && susp) found('lid', api.t('portLidOk'));
      }));
    }
    // headphones: a new audio output whose name says headphone / headset / external / line out
    const outs = async () => (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'audiooutput');
    let known = null;
    outs().then(l => { known = new Set(l.map(d => d.deviceId)); });
    const onDev = async () => {
      const l = await outs();
      const fresh = l.find(d => known && !known.has(d.deviceId) && /headphone|headset|external|line ?out|earphone/i.test(d.label));
      if (fresh) found('audio', fresh.label.replace(/\s*\(.*\)$/, ''));
      known = new Set(l.map(d => d.deviceId));
    };
    navigator.mediaDevices && navigator.mediaDevices.addEventListener('devicechange', onDev);
    offs.push(() => navigator.mediaDevices && navigator.mediaDevices.removeEventListener('devicechange', onDev));
    // Ethernet and SD card: polled every 2 s
    let sticks = null;
    const poll = async () => {
      if (qf.getWired) { const w = await qf.getWired().catch(() => []); if (w.length) found('lan', w[0].speed ? w[0].speed + ' Mb/s' : w[0].name); }
      if (qf.getRemovables) {
        const list = await qf.getRemovables().catch(() => []);
        if (sticks) { const n = list.find(d => !sticks.has(d.id) && /\bsd\b|secure digital|mmc|card reader/i.test(`${d.label} ${d.protocol || ''}`)); if (n) found('sd', n.label); }
        sticks = new Set(list.map(d => d.id));
      }
    };
    const timer = setInterval(poll, 2000); poll();
    offs.push(() => clearInterval(timer));
    if (qf.getFingerprint) qf.getFingerprint().then(f => { if (f && f.found && f.ok !== false) found('finger', f.devices.map(d => d.name).join(', ')); }).catch(() => {});
    api.onLeave(() => offs.forEach(f => { try { f(); } catch (e) { /* ignore */ } }));
  }

  QFApp.registerChecklist({
    id: 'ports', titleKey: 'step_ports', helpKey: 'portsHelp', prefix: 'port_',
    items: ['usbA', 'usbC', 'hdmi', 'audio', 'charger', 'sd', 'lan', 'wifiBt', 'lid', 'finger'],
    auto: portsAuto
  });
})();
