/* Report: one printable page with customer, system, every test result and overall verdict. */
(function () {
  const { h } = QFApp;
  const L = window.QFLogic;
  const DETAIL_LABELS = {
    pressed: 'kbPressed', score: 'cpuScore', perThread: 'cpuPerCore', threads: 'cpuThreads', drop: 'coolDrop', maxTemp: 'coolMaxTemp',
    installed: 'memTotal', modules: 'memSlots', tested: 'memTested', errors: 'memErrors', health: 'stoHealth', write: 'stoWrite',
    read: 'stoRead', level: 'batLevel', charging: 'batCharging', cycles: 'batCycles', speed: 'netSpeed', wifi: 'netWifi',
    avgFps: 'gpuFps', freezes: 'gpuFreezes', load: 'gpuLoad', gpuTemp: 'gpuTemp', renderer: 'gpu', touch: 'repTouch', fingers: 'repFingers',
    vsUsual: 'repUsual', model: 'model', runtime: 'batRuntime', drain: 'batDrain', wear: 'stoWear', hours: 'stoHours', readErrors: 'stoReadErr',
    problems: 'drvProblems', activated: 'drvActivated', lifeLeft: 'stoLifeLeft', badSectors: 'stoBadSectors', antivirus: 'swAntivirus', lastUpdate: 'swLastUpdate', camCheck: 'camCheck', selfTest: 'spkSelfTest',
    chargerW: 'chgAdapter', chargeRateW: 'chgRate', chargeCheck: 'chgResult', wifiSignal: 'netSignal', found: 'btFoundLbl', ports: 'spTitle',
    layout: 'kbLayout', size: 'stoSize', realWh: 'capReal', capPct: 'capPctLbl', capSuspect: 'capSuspectLbl', stressMode: 'stressMode', shutdown: 'stressShutdown', chatter: 'kbChatterLbl', stuck: 'kbStuckLbl', resolution: 'camRes'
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
      const deepV = QFApp.deepVerdict ? QFApp.deepVerdict() : null;   // counts only once some deep area has run
      if (deepV) results.deep = { status: deepV };
      const verdict = L.overallVerdict(results);
      const c = state.customer, sys = state.system || {};
      const PER_TEST = { battery: { health: 'batHealth' } };   // same detail name, different meaning
      const label = (k, id) => {
        const key = (PER_TEST[id] || {})[k] || DETAIL_LABELS[k];
        if (!key) return k;
        return key === 'kbPressed' ? t('step_keyboard') : t(key);
      };
      const VALUE_KEYS = { camCheck: 'cam_', activated: 'yn_', chargeCheck: 'chgv_', capSuspect: 'yn_', shutdown: 'yn_' };
      const val = (k, v) => (VALUE_KEYS[k] ? t(VALUE_KEYS[k] + v) : v);
      const detailText = (r, id) => Object.entries(r.details || {}).filter(([k, v]) => !k.startsWith('_') && v && k !== 'drvList' && k !== 'portsSlow' && k !== 'capStatus' && k !== 'diskVerdict' && k !== 'swWarn')
        .map(([k, v]) => (['ports', 'body', 'usb', 'bluetooth'].includes(k) ? v : `${label(k, id)}: ${val(k, v)}`)).join(' · ');
      const before = state.before && state.before.results ? state.before : null;

      const info = QFApp.shopInfo();
      const contact = [info.address, info.phone, info.social].filter(Boolean).join('  ·  ');
      const qf = api.qf;
      const saveMsg = h('div', { class: 'no-print', style: 'margin:-6px 0 12px' });
      const history = h('div', { class: 'card no-print', style: 'margin-top:16px;max-width:820px' });
      const fileName = () => {
        const d = new Date(), pad = n => String(n).padStart(2, '0');
        return [c.ticket, c.customerName, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`].filter(Boolean).join(' ');
      };
      const search = h('input', { type: 'search', class: 'search', placeholder: t('historySearch'), oninput: () => paintHistory() });
      let files = [];
      const fileRow = f => h('div', { class: 'port-row' },
        h('span', {}, QFIcon('file'), ' ', h('strong', { text: f.name }),
          f.mtime ? h('span', { class: 'help', text: '  ' + new Date(f.mtime).toLocaleString(QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB') }) : null),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => qf.openReport(f.name) }, QFIcon('file'), t('openFile')),
          h('button', { class: 'btn', type: 'button', onclick: () => qf.showReport(f.name) }, QFIcon('folder'), t('showInFolder'))));
      const listBox = h('div');
      /** Matches the typed text against the file name and the history line (name, phone, ticket). */
      const paintHistory = () => {
        const q = search.value.trim().toLowerCase(), qd = q.replace(/\D/g, '');
        const byFile = {};
        QFApp.history.forEach(e => { byFile[e.file] = e; });
        const hit = f => {
          if (!q) return true;
          const e = byFile[f.name] || {};
          const hay = [f.name, e.customer, e.ticket, e.phone, e.model].join(' ').toLowerCase();
          return hay.includes(q) || (qd.length >= 3 && String(e.phone || '').replace(/\D/g, '').includes(qd));
        };
        const shown = files.filter(hit);
        listBox.replaceChildren(...(shown.length ? shown.map(fileRow) : [h('p', { class: 'help', text: t(files.length ? 'historyNoMatch' : 'historyNone') })]));
      };
      history.append(h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', { text: t('historyTitle') }), search), listBox);
      const loadHistory = () => Promise.all([qf.listReports(), QFApp.loadHistory()]).then(([list]) => { files = list; paintHistory(); })
        .catch(e => listBox.replaceChildren(h('div', { class: 'err', text: e.message })));
      let lastSaved = null;
      const savePdf = async btn => {
        if (btn) btn.disabled = true; saveMsg.replaceChildren();
        try {
          const R = k => QFApp.num((results[k] && results[k].details || {})[k === 'cpu' ? 'score' : k === 'gpu' ? 'avgFps' : 'read']);
          const scores = {};
          [['cpu', 'cpu'], ['diskRead', 'storage'], ['gpuFps', 'gpu']].forEach(([key, id]) => { const v = results[id] && R(id); if (v != null) scores[key] = v; });
          const w = QFApp.num(((results.storage || {}).details || {}).write); if (w != null) scores.diskWrite = w;
          const wf = window.QFLogic.wifiDbm(((results.internet || {}).details || {}).wifiSignal); if (wf != null) scores.wifi = wf;
          const cw = QFApp.num(((results.battery || {}).details || {}).chargerW); if (cw != null) scores.chargerW = cw;
          if (window.QFDeep.metrics) Object.assign(scores, window.QFDeep.metrics(results, state.deep));   // 3.4.0: remembered for other PCs of this model
          const f = await qf.savePdf(fileName(), { ticket: c.ticket, customer: c.customerName, phone: c.phone, preset: QFApp.preset(),
            verdict, model: sys.model, serial: sys.serial, tech: c.technician, scores, warrantyUntil: wUntil, totalUsd: money.totalUsd });
          saveMsg.append(h('div', { class: 'ok-msg' }, QFIcon('check'), ' ', t('savedTo', { file: f.name }), ' ',
            h('button', { class: 'btn', type: 'button', onclick: () => qf.showReport(f.name) }, QFIcon('folder'), t('showInFolder'))));
          lastSaved = f.name;
          if (((state.deep && Object.keys(state.deep).length) || state.auto) && qf.saveDeepText && QFApp.deepTechText) {   // technician detail next to the PDF
            qf.saveDeepText(f.name, QFApp.deepTechText()).then(r => saveMsg.append(h('div', { class: 'help', text: t('deepTechSaved', { name: r.name }) }))).catch(() => {});
          }
          loadHistory();
          if (btn && tg.info && tg.info.set && tg.info.autoSend && c.ticket) {
            const l = await qf.tgLink(c.ticket).catch(() => null);
            if (l && l.linked) sendTelegram(true);
          }
        } catch (e) { saveMsg.append(h('div', { class: 'err', text: t('saveFailed', { err: e.message }) })); }
        if (btn) btn.disabled = false;
        return lastSaved;
      };
      // Send to Telegram (desktop, shop bot set in Settings). The customer links the ticket by scanning a QR and pressing Start.
      const tg = { info: null, busy: false };
      const tgMsg = h('div', { class: 'no-print' });
      const cleanErr = e => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      const sendTelegram = async auto => {
        if (tg.busy) return;
        tgMsg.replaceChildren();
        if (!c.ticket) { tgMsg.append(h('div', { class: 'warn', text: t('tgNeedTicket') })); return; }
        tg.busy = true; tgBtn.disabled = true;
        try {
          const file = lastSaved || await savePdf(null);
          if (!file) throw new Error(t('tgNotSaved'));
          let l = await qf.tgLink(c.ticket);
          if (!l.linked) {
            if (auto) return;
            const box = h('div', { class: 'card', style: 'max-width:820px' }, h('strong', { text: t('tgScanNow') }),
              h('div', { class: 'tg-qr' }, h('div', { html: QFApp.qrSvg(l.url) }), h('div', {}, h('p', { class: 'help', text: t('tgScanHelp') }),
                h('p', { class: 'help', text: l.url }), h('p', { class: 'help', text: t('tgWaiting') }))));
            tgMsg.append(box);
            const ok = await qf.tgWaitLink(c.ticket, 300000);
            box.remove();
            if (!ok) { tgMsg.append(h('div', { class: 'warn', text: t('tgTimeout') })); return; }
          }
          const shop = QFApp.shopInfo();
          const caption = `${shop.name || 'QF'} · ${t('ticket')}: ${c.ticket} · ${t('overall')}: ${t(verdict === 'warn' ? 'passWarn' : verdict)}`;
          const r = await qf.tgSend(file, c.ticket, caption);
          tgMsg.append(h('div', { class: 'ok-msg' }, QFIcon('check'), ' ', t('tgSent', { name: r.name || c.customerName || c.ticket })));
          loadHistory();
        } catch (e) { tgMsg.append(h('div', { class: 'err', text: t('tgSendFailed', { err: cleanErr(e) }) })); }
        finally { tg.busy = false; tgBtn.disabled = false; }
      };
      const tgBtn = h('button', { class: 'btn big', type: 'button', hidden: true, onclick: () => sendTelegram(false) }, QFIcon('send'), t('tgSend'));
      if (qf && qf.tgInfo) qf.tgInfo().then(i => { tg.info = i; tgBtn.hidden = !i.set; }).catch(() => {});
      // 1.8.0: warranty end, price, paid-for check, "ready to pick up" message
      const lang = QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB';
      const wDays = +info.warrantyDays || 0;
      const wUntil = L.warrantyUntil(new Date().toISOString(), wDays);
      const parts = (Array.isArray(c.parts) ? c.parts : []).filter(p => (p.name || '').trim() || +p.usd > 0);
      const money = L.money({ parts, labour: c.labour, rate: +info.rielRate || 4100 });
      const usd = v => '$' + (Math.round(v * 100) / 100).toFixed(2);
      const priceTable = parts.length || +c.labour > 0 ? h('div', { class: 'price-block' }, h('h3', { text: t('priceTitle') }),
        h('table', { class: 'results' },
          h('tr', {}, h('th', { text: t('partName') }), h('th', { text: t('partQty') }), h('th', { text: t('partUsd') }), h('th', { text: t('priceLine') })),
          parts.map(p => { const q = +p.qty > 0 ? +p.qty : 1, u = +p.usd > 0 ? +p.usd : 0;
            return h('tr', {}, h('td', { text: p.name || '—' }), h('td', { text: String(q) }), h('td', { text: usd(u) }), h('td', { text: usd(q * u) })); }),
          +c.labour > 0 ? h('tr', {}, h('td', { text: t('labour') }), h('td', { text: '' }), h('td', { text: '' }), h('td', { text: usd(+c.labour) })) : '',
          h('tr', { class: 'total' }, h('th', { text: t('priceTotal') }), h('td', { text: '' }), h('td', { text: '' }),
            h('th', { text: `${usd(money.totalUsd)}  ·  ៛${money.riel.toLocaleString('en-US')}` })))) : null;
      const paid = c.paidRam || c.paidDisk ? (() => {
        const ramFound = ((results.memory || {}).details || {}).installed || sys.ram || '—';
        const diskFound = ((results.storage || {}).details || {}).size || sys.disk || '—';
        const row = (k, p, f, bad) => h('tr', {}, h('th', { text: t(k) }), h('td', { text: p + ' GB' }), h('td', { class: bad ? 'bad-text' : '', text: f }));
        return h('table', { class: 'paid-table' }, h('tr', {}, h('th', { text: t('paidTitle') }), h('th', { text: t('paidCol') }), h('th', { text: t('foundCol') })),
          c.paidRam ? row('paidRam', c.paidRam, ramFound, QFApp.num(ramFound) != null && QFApp.num(ramFound) < +c.paidRam * 0.9) : '',
          c.paidDisk ? row('paidDisk', c.paidDisk, diskFound, QFApp.num(diskFound) != null && QFApp.num(diskFound) < +c.paidDisk * 0.93) : '');
      })() : null;
      const graph = results.cooling && results.cooling.details && results.cooling.details._graph && QFApp.stress
        ? QFApp.stress.svg(JSON.parse(results.cooling.details._graph), t) : '';
      const readyMsg = h('div', { class: 'no-print' });
      const readyBtn = h('button', { class: 'btn big', type: 'button', hidden: true, onclick: async () => {
        readyMsg.replaceChildren();
        readyBtn.disabled = true;
        try {
          const r = await QFApp.sendReady(c.ticket, { name: c.customerName, totalUsd: money.totalUsd });
          if (r) readyMsg.append(h('div', { class: 'ok-msg' }, QFIcon('check'), ' ', t('readySent', { name: r.name || c.customerName || c.ticket })));
        } catch (e) { readyMsg.append(h('div', { class: 'err', text: t('tgSendFailed', { err: cleanErr(e) }) })); }
        readyBtn.disabled = false;
      } }, QFIcon('send'), t('readyBtn'));
      if (qf && qf.tgLink && c.ticket) qf.tgInfo().then(i => i.set ? qf.tgLink(c.ticket) : null).then(l => { if (l && l.linked) readyBtn.hidden = false; }).catch(() => {});

      const kvRows = pairs => pairs.filter(([, v]) => v).map(([k, v]) => h('tr', {}, h('th', { style: 'width:38%', text: t(k) }), h('td', { text: v })));

      el.append(...[
        h('div', { class: 'row no-print', style: 'margin-bottom:14px' },
          qf && qf.savePdf ? h('button', { class: 'btn primary big', type: 'button', onclick: e => savePdf(e.currentTarget) }, QFIcon('save'), t('savePdf')) : null,
          h('button', { class: 'btn big' + (qf && qf.savePdf ? '' : ' primary'), type: 'button', onclick: () => window.print() }, QFIcon('printer'), t(qf && qf.savePdf ? 'printOnly' : 'print')),
          QFApp.openCard ? h('button', { class: 'btn big', type: 'button', onclick: () => QFApp.openCard() }, QFIcon('list'), t('cardBtn')) : null,
          qf && qf.tgInfo ? tgBtn : null,
          qf && qf.tgReady ? readyBtn : null,
          h('span', { class: 'spacer' }),
          h('button', { class: 'btn big', type: 'button', title: t('beforeHelp'), onclick: () => {
            if (QFApp.auto && QFApp.auto.running()) { alert(t('autoBusy')); return; }
            if (!confirm(t('beforeConfirm'))) return;
            state.before = { date: new Date().toISOString(), preset: QFApp.preset(), results: JSON.parse(JSON.stringify(state.results)),
              deep: state.deep ? JSON.parse(JSON.stringify(state.deep)) : null };   // 2.4.0: deep results too
            state.results = {}; state.deep = {}; delete state.auto;   // its repairs stay in "Repairs done"
            api.save(); QFApp.go(0);
          } }, QFIcon('restart'), t('saveBefore'))),
        before ? h('div', { class: 'ok-msg no-print', style: 'max-width:820px;margin-bottom:12px' }, QFIcon('check'), ' ',
          t('beforeSaved', { d: new Date(before.date).toLocaleString(QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB') })) : null,
        saveMsg, tgMsg, readyMsg,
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
              ['ram', sys.ram], ['disk', sys.disk], ['gpu', sys.gpu], ['bios', sys.bios], ['board', sys.board], ['ramSlots', sys.ramSlots],
              ['winLicense', sys.winEdition && (sys.winEdition + (sys.winKey ? ' · ' + t('key_' + sys.winKey) : ''))]]))),
          h('div', { class: 'verdict ' + verdict, text: `${t('overall')}: ${t(verdict === 'warn' ? 'passWarn' : verdict)}` }),
          state.noAdmin ? h('div', { class: 'admin-line', text: t('testedNoAdmin') }) : null,
          h('div', { class: 'summary' }, ['pass', 'warn', 'fail', 'skip', 'na', 'pending'].map(st =>
            h('div', { class: 'sbox ' + st },
              h('div', { class: 'n', text: String(tests.filter(x => results[x.id].status === st).length) }),
              h('div', { class: 'l', text: t(st) })))),
          h('table', { class: 'results' },
            h('tr', {}, h('th', { text: t('test') }), before ? h('th', { text: t('beforeCol') }) : null,
              h('th', { text: t(before ? 'afterCol' : 'result') }), h('th', { text: t('details') }), h('th', { text: t('notes') })),
            tests.map(s => {
              const r = results[s.id];
              const b = before && before.results[s.id];
              return h('tr', {},
                h('td', { text: t(s.titleKey) }),
                before ? h('td', { class: 'before-cell' }, b ? [h('span', { class: 'chip ' + b.status, text: t(b.status) }),
                  h('div', { class: 'bdet', text: detailText(b, s.id) })] : '—') : null,
                h('td', {}, h('span', { class: 'chip ' + r.status, text: t(r.status) }),
                  r.previous ? h('div', { class: 'was', text: t('wasBefore', { s: t(r.previous.status), d: new Date(r.previous.at).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }) }) }) : null),
                h('td', { text: detailText(r, s.id) }),
                h('td', { text: r.note || '' }));
            })),
          QFApp.recoverReport ? QFApp.recoverReport() : null,
          QFApp.guide ? QFApp.guide.report() : null,
          QFApp.auto ? QFApp.auto.report() : null,
          QFApp.deepReport ? QFApp.deepReport() : null,
          paid,
          graph ? h('div', { class: 'graph-block' }, h('h3', { text: t('stressGraph') }), h('div', { html: graph }),
            h('div', { class: 'help' }, h('span', { class: 'legend' }, h('i', { style: 'background:#c8372f' }), t('coolTemp')),
              h('span', { class: 'legend' }, h('i', { style: 'background:#2754c5' }), t('coolPerf')),
              h('span', { class: 'legend' }, h('i', { style: 'background:#17804a' }), 'FPS'))) : null,
          priceTable,
          info.warranty || wUntil ? h('div', { class: 'warranty' }, h('strong', { text: t('warrantyTitle') + ': ' }),
            wUntil ? t('warUntil', { d: new Date(wUntil).toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' }) }) + (info.warranty ? ' · ' : '') : '',
            info.warranty || '') : null,
          h('div', { class: 'sigs' + (info.qr ? ' with-qr' : '') }, h('div', { class: 'sig', text: t('sigTech') }), h('div', { class: 'sig', text: t('sigCustomer') }),
            info.qr ? qrBox(info.qr) : null),
          h('div', { class: 'foot', text: t('reportFooter') })),
        qf && qf.listReports ? history : null].filter(Boolean));
      if (qf && qf.listReports) loadHistory();
    }
  });
})();
