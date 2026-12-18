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
      // Port speed: plug a USB stick into each port; it is tested automatically (OS link speed, or a timed 64 MB write to the stick).
      const L = window.QFLogic;
      const speeds = api.result().details._speed ? JSON.parse(api.result().details._speed) : [];   // [{port, cls, link, mbs, want3}]
      const PORTS = ['pLeftA1', 'pLeftA2', 'pRightA1', 'pRightA2', 'pLeftC', 'pRightC', 'pBackA', 'pOther'];
      const spBox = h('div'), spStatus = h('p', { class: 'help', text: t('spWaiting') });
      const clsText = x => x.cls === 'usb3' ? t('spUsb3') : x.cls === 'usb2' ? t('spUsb2') : t('spUsb2slow');
      const saveSpeeds = () => {
        const slow = speeds.filter(x => x.want3 && x.cls !== 'usb3').length;
        api.setResult(null, { _speed: JSON.stringify(speeds), ports: speeds.map(x => `${t(x.port)}: ${clsText(x)}${x.mbs ? ' (' + x.mbs + ' MB/s)' : ''}`).join(' · '),
          portsSlow: String(slow) });
        paintSpeeds();
      };
      const paintSpeeds = () => {
        spBox.replaceChildren(...speeds.map((x, i) => {
          const sel = h('select', { onchange: e => { x.port = e.target.value; saveSpeeds(); } }, PORTS.map(p => h('option', { value: p, text: t(p), selected: p === x.port })));
          const w3 = h('input', { type: 'checkbox', onchange: e => { x.want3 = e.target.checked; saveSpeeds(); } }); w3.checked = !!x.want3;
          const bad = x.want3 && x.cls !== 'usb3';
          return h('div', { class: 'port-row' }, h('span', {}, sel, ' ', h('span', { class: 'chip ' + (bad ? 'warn' : 'pass'), text: clsText(x) }),
            h('span', { class: 'help', text: '  ' + [x.link ? (x.link >= 1000 ? x.link / 1000 + ' Gb/s' : x.link + ' Mb/s') : null, x.mbs ? x.mbs + ' MB/s' : null].filter(Boolean).join(' · ') })),
            h('span', { class: 'row' }, h('label', { class: 'check-line' }, w3, ' ', t('spWant3')),
              h('button', { class: 'btn ghost icon', type: 'button', title: t('tgRemove'), onclick: () => { speeds.splice(i, 1); saveSpeeds(); } }, QFIcon('trash'))));
        }));
      };
      let sticks = null, testing = false;
      const watchSticks = async () => {
        if (!qf.getRemovables || testing) return;
        const list = await qf.getRemovables().catch(() => []);
        if (!sticks) { sticks = new Set(list.map(d => d.id)); if (list.length) spStatus.textContent = t('spReplug'); return; }
        const fresh = list.find(d => !sticks.has(d.id));
        sticks = new Set(list.map(d => d.id));
        if (!fresh) return;
        testing = true; spStatus.className = 'help'; spStatus.textContent = t('spTesting', { d: fresh.label });
        try {
          const r = await qf.usbSpeedTest(fresh.mount);
          const used = new Set(speeds.map(x => x.port));
          speeds.push({ port: PORTS.find(p => !used.has(p)) || 'pOther', cls: L.usbClass({ linkMbps: r.linkMbps, writeMBs: r.writeMBs, readMBs: r.readMBs }) || 'usb2slow',
            link: r.linkMbps || null, mbs: Math.max(r.writeMBs || 0, r.readMBs || 0) || null, want3: false });
          saveSpeeds();
          spStatus.textContent = t('spDone');
        } catch (e) { spStatus.className = 'warn'; spStatus.textContent = t('spFail', { err: String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }); }
        testing = false;
      };
      const spTimer = setInterval(watchSticks, 2000); watchSticks();
      api.onLeave(() => clearInterval(spTimer));
      paintSpeeds();
      el.append(h('div', { class: 'drain-box', style: 'margin-bottom:16px' }, h('h2', { text: t('spTitle') }), h('p', { class: 'help', style: 'margin:0 0 6px', text: t('spHelp') }), spStatus, spBox),
        h('h2', { text: t('usbConnected') }), listBox, logBox);
      paintLog();
    }
  });
})();
