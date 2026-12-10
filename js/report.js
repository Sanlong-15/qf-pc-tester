/* Report: one printable page with customer, system, every test result and overall verdict. */
(function () {
  const { h } = QFApp;
  const L = window.QFLogic;
  const DETAIL_LABELS = {
    pressed: 'kbPressed', score: 'cpuScore', perThread: 'cpuPerCore', threads: 'cpuThreads', drop: 'coolDrop', maxTemp: 'coolMaxTemp',
    installed: 'memTotal', modules: 'memSlots', tested: 'memTested', errors: 'memErrors', health: 'stoHealth', write: 'stoWrite',
    read: 'stoRead', level: 'batLevel', charging: 'batCharging', cycles: 'batCycles', speed: 'netSpeed', wifi: 'netWifi',
    avgFps: 'gpuFps', freezes: 'gpuFreezes', load: 'gpuLoad', gpuTemp: 'gpuTemp', renderer: 'gpu', touch: 'repTouch', fingers: 'repFingers'
  };

  /** QR code (SVG, drawn offline) + caption. Returns null if the link cannot be encoded. */
  function qrBox(link) {
    try {
      qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
      const q = qrcode(0, 'M'); q.addData(link); q.make();
      const box = QFApp.h('div', { class: 'qr' });
      box.innerHTML = q.createSvgTag({ cellSize: 3, margin: 6, scalable: true });
      box.append(QFApp.h('div', { class: 'qr-cap', text: QFI18n.t('qrCaption') }));
      return box;
    } catch (e) { console.warn('qr', e); return null; }
  }

  QFApp.registerReport({
    id: 'report', titleKey: 'step_report',
    render(el, api) {
      const { t, state } = api;
      const tests = QFApp.visibleTests();
      const results = {};
      tests.forEach(s => { results[s.id] = QFApp.getResult(s.id); });
      const verdict = L.overallVerdict(results);
      const c = state.customer, sys = state.system || {};
      const PER_TEST = { battery: { health: 'batHealth' } };   // same detail name, different meaning
      const label = (k, id) => {
        const key = (PER_TEST[id] || {})[k] || DETAIL_LABELS[k];
        if (!key) return k;
        return key === 'kbPressed' ? t('step_keyboard') : t(key);
      };
      const detailText = (r, id) => Object.entries(r.details || {}).filter(([k, v]) => !k.startsWith('_') && v)
        .map(([k, v]) => (['ports', 'body', 'usb', 'bluetooth'].includes(k) ? v : `${label(k, id)}: ${v}`)).join(' · ');

      const info = QFApp.shopInfo();
      const contact = [info.address, info.phone, info.social].filter(Boolean).join('  ·  ');
      const qf = api.qf;
      const saveMsg = h('div', { class: 'no-print', style: 'margin:-6px 0 12px' });
      const history = h('div', { class: 'card no-print', style: 'margin-top:16px;max-width:820px' });
      const fileName = () => {
        const d = new Date(), pad = n => String(n).padStart(2, '0');
        return [c.ticket, c.customerName, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`].filter(Boolean).join(' ');
      };
      const fileRow = f => h('div', { class: 'port-row' },
        h('span', {}, QFIcon('file'), ' ', h('strong', { text: f.name }),
          f.mtime ? h('span', { class: 'help', text: '  ' + new Date(f.mtime).toLocaleString(QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB') }) : null),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => qf.openReport(f.name) }, QFIcon('file'), t('openFile')),
          h('button', { class: 'btn', type: 'button', onclick: () => qf.showReport(f.name) }, QFIcon('folder'), t('showInFolder'))));
      const loadHistory = () => qf.listReports().then(list => {
        history.replaceChildren(h('h2', { text: t('historyTitle') }),
          list.length ? h('div', {}, list.map(fileRow)) : h('p', { class: 'help', text: t('historyNone') }));
      }).catch(e => history.replaceChildren(h('div', { class: 'err', text: e.message })));
      const savePdf = async btn => {
        btn.disabled = true; saveMsg.replaceChildren();
        try {
          const f = await qf.savePdf(fileName());
          saveMsg.append(h('div', { class: 'ok-msg' }, QFIcon('check'), ' ', t('savedTo', { file: f.name }), ' ',
            h('button', { class: 'btn', type: 'button', onclick: () => qf.showReport(f.name) }, QFIcon('folder'), t('showInFolder'))));
          loadHistory();
        } catch (e) { saveMsg.append(h('div', { class: 'err', text: t('saveFailed', { err: e.message }) })); }
        btn.disabled = false;
      };
      const kvRows = pairs => pairs.filter(([, v]) => v).map(([k, v]) => h('tr', {}, h('th', { style: 'width:38%', text: t(k) }), h('td', { text: v })));

      el.append(...[
        h('div', { class: 'row no-print', style: 'margin-bottom:14px' },
          qf && qf.savePdf ? h('button', { class: 'btn primary big', type: 'button', onclick: e => savePdf(e.currentTarget) }, QFIcon('save'), t('savePdf')) : null,
          h('button', { class: 'btn big' + (qf && qf.savePdf ? '' : ' primary'), type: 'button', onclick: () => window.print() }, QFIcon('printer'), t(qf && qf.savePdf ? 'printOnly' : 'print'))),
        saveMsg,
        info.name ? null : h('div', { class: 'warn no-print', style: 'max-width:820px;margin-bottom:12px' }, t('setShopHint'), ' ',
          h('button', { class: 'btn', type: 'button', onclick: QFApp.openSettings }, QFIcon('settings'), t('settingsTitle'))),
        h('div', { class: 'report' },
          h('div', { class: 'rhead' },
            h('div', { class: 'rbrand' }, h('img', { class: 'rlogo', src: 'img/logo.png', alt: '' }), h('div', {},
              info.name ? h('div', { class: 'shop', text: info.name }) : null,
              contact ? h('div', { class: 'contact', text: contact }) : null,
              h('h1', { text: QFApp.preset() === 'full' ? t('reportTitle') : QFApp.isQuick() ? t('reportTitleQuick') : t('reportTitleFor', { type: t('preset_' + QFApp.preset()) }) }))),
            h('div', { style: 'text-align:right;font-size:13px' },
              h('div', {}, `${t('date')}: ${new Date().toLocaleString(QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB')}`),
              c.ticket ? h('div', {}, `${t('ticket')}: ${c.ticket}`) : null)),
          h('div', { class: 'two' },
            h('table', {}, kvRows([['customerName', c.customerName], ['phone', c.phone], ['technician', c.technician], ['repairNotes', c.repairNotes]])),
            h('table', {}, kvRows([['os', sys.os], ['model', sys.model], ['serial', sys.serial], ['cpuModel', sys.cpuModel],
              ['ram', sys.ram], ['disk', sys.disk], ['gpu', sys.gpu]]))),
          h('div', { class: 'verdict ' + verdict, text: `${t('overall')}: ${t(verdict === 'warn' ? 'passWarn' : verdict)}` }),
          h('div', { class: 'summary' }, ['pass', 'warn', 'fail', 'skip', 'na', 'pending'].map(st =>
            h('div', { class: 'sbox ' + st },
              h('div', { class: 'n', text: String(tests.filter(x => results[x.id].status === st).length) }),
              h('div', { class: 'l', text: t(st) })))),
          h('table', { class: 'results' },
            h('tr', {}, h('th', { text: t('test') }), h('th', { text: t('result') }), h('th', { text: t('details') }), h('th', { text: t('notes') })),
            tests.map(s => {
              const r = results[s.id];
              return h('tr', {},
                h('td', { text: t(s.titleKey) }),
                h('td', {}, h('span', { class: 'chip ' + r.status, text: t(r.status) })),
                h('td', { text: detailText(r, s.id) }),
                h('td', { text: r.note || '' }));
            })),
          info.warranty ? h('div', { class: 'warranty' }, h('strong', { text: t('warrantyTitle') + ': ' }), info.warranty) : null,
          h('div', { class: 'sigs' + (info.qr ? ' with-qr' : '') }, h('div', { class: 'sig', text: t('sigTech') }), h('div', { class: 'sig', text: t('sigCustomer') }),
            info.qr ? qrBox(info.qr) : null),
          h('div', { class: 'foot', text: t('reportFooter') })),
        qf && qf.listReports ? history : null].filter(Boolean));
      if (qf && qf.listReports) loadHistory();
    }
  });
})();
