/* Start screen: customer details + auto-detected system summary. */
(function () {
  const { h, qf } = QFApp;

  function browserSystemInfo() {
    const ua = navigator.userAgent;
    let os = 'Unknown';
    if (/CrOS/.test(ua)) os = 'ChromeOS';
    else if (/Windows NT 10/.test(ua)) os = 'Windows 10/11';
    else if (/Windows/.test(ua)) os = 'Windows';
    else if (/Mac OS X/.test(ua)) os = 'macOS';
    else if (/Linux/.test(ua)) os = 'Linux';
    let gpu = null;
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) gpu = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    } catch (e) { /* ignore */ }
    const dpr = window.devicePixelRatio || 1;
    return {
      os,
      cpuModel: null,
      cores: navigator.hardwareConcurrency ? navigator.hardwareConcurrency + ' threads' : null,
      ram: navigator.deviceMemory ? '≥ ' + navigator.deviceMemory + ' GB' : null,
      gpu,
      disk: null,
      screenRes: Math.round(screen.width * dpr) + ' × ' + Math.round(screen.height * dpr),
      model: null,
      serial: null
    };
  }

  async function detect(state) {
    let info = browserSystemInfo();
    if (qf) {
      try { info = Object.assign(info, await qf.getSystemInfo()); } catch (e) { console.warn('sysinfo', e); }
    }
    state.system = info;
  }

  // Auto-start: 10 s countdown on the Start page for a new customer; picking a repair type restarts it.
  const CD = { timer: 0, until: 0, key: null, preset: null };
  const autoStartOn = () => localStorage.getItem('qf.autoStart') !== 'off';
  function stopCountdown() { clearInterval(CD.timer); CD.timer = 0; CD.until = 0; }
  function countdownBox(state, save, t) {
    const A = QFApp.autorun;
    const fresh = !Object.keys(state.results || {}).length && !state.autoStartDone;
    if (!autoStartOn() || !fresh || A.state.running || !A.plan().length) { if (!fresh || A.state.running) stopCountdown(); return null; }
    const key = state.startedAt, p = QFApp.preset();
    if (CD.key !== key || CD.preset !== p || !CD.until) { CD.key = key; CD.preset = p; CD.until = Date.now() + 10000; }
    const txt = h('strong');
    const box = h('div', { class: 'countdown no-print', role: 'status' }, QFIcon('play'), txt,
      h('button', { class: 'btn primary', type: 'button', onclick: () => fire() }, t('autoStartNow')),
      h('button', { class: 'btn', type: 'button', onclick: () => { state.autoStartDone = true; save(); stopCountdown(); box.remove(); } }, QFIcon('x'), t('cancel')));
    const paint = () => { txt.textContent = t('autoStartIn', { s: Math.max(0, Math.ceil((CD.until - Date.now()) / 1000)), type: t('preset_' + p) }); };
    const fire = () => {
      stopCountdown(); state.autoStartDone = true; save();
      if (box.isConnected) box.remove();
      if (!A.state.running && !Object.keys(state.results).length) A.start();
    };
    clearInterval(CD.timer);
    CD.timer = setInterval(() => {
      if (QFApp.state.startedAt !== key || QFApp.state.autoStartDone) { stopCountdown(); if (box.isConnected) box.remove(); return; }
      if ((QFApp.current() || {}).id !== 'start') { QFApp.state.autoStartDone = true; QFApp.saveState(); stopCountdown(); return; }   // 3.2.0: the technician went on to something else: do not run beside it
      if (Date.now() >= CD.until) fire(); else if (box.isConnected) paint();
    }, 250);
    paint();
    return box;
  }

  QFApp.registerForm({
    id: 'start',
    titleKey: 'step_start',
    render(el, api) {
      const { t, state, save } = api;
      const c = state.customer;
      // Returning customer: phone / ticket / serial found in saved-report history.
      const back = h('div', { class: 'returning no-print', hidden: true });
      const lang = () => (QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB');
      const checkReturning = () => {
        const m = window.QFLogic.historyMatch(QFApp.history, { phone: c.phone, ticket: c.ticket, serial: (state.system || {}).serial });
        if (!m) { back.hidden = true; return; }
        const last = m.last;
        const lines = [];
        if (last) lines.push(h('div', {}, QFIcon('check'), ' ', h('strong', { text: t('retCustomer', { name: m.name || '—' }) }), ' · ',
          t('retVisits', { n: m.visits }), ' · ', t('retLast', { d: new Date(last.date).toLocaleDateString(lang()),
            what: last.preset ? t('preset_' + last.preset) : '—', v: last.verdict ? t(last.verdict === 'warn' ? 'passWarn' : last.verdict) : '—' })));
        if (m.sameComputer) lines.push(h('div', {}, QFIcon('monitor'), ' ', t('retSameComputer')));
        const w = window.QFLogic.warrantyFor(QFApp.history, { serial: (state.system || {}).serial, phone: c.phone });
        if (w) lines.push(h('div', { class: w.active ? 'ok-text' : 'help', style: 'margin-top:2px' }, QFIcon('shield'), ' ',
          t(w.active ? 'warActive' : 'warEnded', { d: new Date(w.until).toLocaleDateString(lang(), { day: 'numeric', month: 'short', year: 'numeric' }) })));
        const btns = h('div', { class: 'row', style: 'margin-top:8px' },
          last && (m.name !== c.customerName || m.phone !== c.phone) ? h('button', { class: 'btn primary', type: 'button', onclick: () => {
            c.customerName = m.name || c.customerName; c.phone = m.phone || c.phone; save(); api.rerender();
          } }, QFIcon('check'), t('retFill')) : null,
          last && last.file && api.qf && api.qf.openReport ? h('button', { class: 'btn', type: 'button', onclick: () => api.qf.openReport(last.file) }, QFIcon('file'), t('retOpenLast')) : null);
        back.replaceChildren(...lines, btns);
        back.hidden = false;
      };
      const field = (key, type = 'text', wide) => h('label', { class: 'field', style: wide ? 'grid-column:1/-1' : null }, t(key),
        type === 'textarea'
          ? h('textarea', { oninput: e => { c[key] = e.target.value; save(); } }, c[key] || '')
          : h('input', { type, value: c[key] || '', oninput: e => { c[key] = e.target.value; save(); if (key === 'phone' || key === 'ticket') checkReturning(); } }));

      // Upgrade: what the customer paid for. The Memory and Storage results fail if less is installed.
      const rejudge = () => ['memory', 'storage'].forEach(id => { const r = QFApp.getResult(id); if (r.details && Object.keys(r.details).length && !r.manual) QFApp.setResult(id, {}); });
      const paidIn = key => h('label', { class: 'field' }, t(key),
        h('input', { type: 'number', min: 0, step: 1, value: c[key] || '', placeholder: key === 'paidRam' ? '16' : '512',
          oninput: e => { c[key] = e.target.value.trim(); save(); rejudge(); } }));
      const showPaid = ['upgrade', 'full', 'water'].includes(QFApp.preset()) || c.paidRam || c.paidDisk;
      const paidBox = showPaid ? h('div', { class: 'card' }, h('h2', { text: t('paidTitle') }), h('p', { class: 'help', style: 'margin:0 0 8px', text: t('paidHelp') }),
        h('div', { class: 'grid2' }, paidIn('paidRam'), paidIn('paidDisk'))) : null;

      // Parts and price (printed on the report as a receipt).
      if (!Array.isArray(c.parts)) c.parts = [];
      const shopI = QFApp.shopInfo();
      const rate = +shopI.rielRate || 4100;
      const priceBox = h('div', { class: 'card' });
      const paintPrice = () => {
        const tot = window.QFLogic.money({ parts: c.parts, labour: c.labour, rate });
        const totalEl = h('p', { class: 'price-total' }, h('strong', { text: t('priceTotal') + ': $' + tot.totalUsd.toFixed(2) }),
          h('span', { class: 'help', style: 'margin:0 0 0 10px', text: '៛ ' + tot.riel.toLocaleString('en-US') }));
        const upd = () => { save(); const x = window.QFLogic.money({ parts: c.parts, labour: c.labour, rate });
          totalEl.firstChild.textContent = t('priceTotal') + ': $' + x.totalUsd.toFixed(2); totalEl.lastChild.textContent = '៛ ' + x.riel.toLocaleString('en-US'); };
        const rows = c.parts.map((p, i) => h('div', { class: 'part-row' },
          h('input', { type: 'text', value: p.name || '', placeholder: t('partName'), oninput: e => { p.name = e.target.value; upd(); } }),
          h('input', { type: 'number', min: 1, step: 1, value: p.qty || 1, title: t('partQty'), oninput: e => { p.qty = e.target.value; upd(); } }),
          h('input', { type: 'number', min: 0, step: 0.5, value: p.usd || '', placeholder: 'USD', oninput: e => { p.usd = e.target.value; upd(); } }),
          h('button', { class: 'btn ghost icon', type: 'button', title: t('tgRemove'), onclick: () => { c.parts.splice(i, 1); save(); paintPrice(); } }, QFIcon('trash'))));
        priceBox.replaceChildren(h('h2', {}, QFIcon('receipt'), ' ', t('priceTitle')), h('p', { class: 'help', style: 'margin:0 0 8px', text: t('priceHelp') }),
          rows.length ? h('div', { class: 'part-row head' }, h('span', { text: t('partName') }), h('span', { text: t('partQty') }), h('span', { text: t('partUsd') }), h('span')) : '',
          ...rows,
          h('div', { class: 'row', style: 'margin:8px 0' }, h('button', { class: 'btn', type: 'button', onclick: () => { c.parts.push({ name: '', qty: 1, usd: '' }); save(); paintPrice(); } }, QFIcon('plus'), t('partAdd')),
            h('label', { class: 'field', style: 'flex-direction:row;align-items:center;gap:8px;margin:0' }, t('labour'),
              h('input', { type: 'number', min: 0, step: 0.5, value: c.labour || '', placeholder: 'USD', style: 'width:110px', oninput: e => { c.labour = e.target.value; upd(); } }))),
          totalEl);
      };
      paintPrice();

      const sysBox = h('dl', { class: 'kv' });
      const paintSys = () => {
        sysBox.innerHTML = '';
        for (const k of ['os', 'model', 'cpuModel', 'cores', 'ram', 'gpu', 'disk', 'screenRes', 'serial']) {
          const v = state.system[k];
          if (v == null || v === '') continue;
          sysBox.append(h('dt', { text: t(k) }), h('dd', { text: v }));
        }
      };

      el.append(
        h('h1', { text: t('startTitle') }),
        QFApp.auto ? h('div', { class: 'card' }, QFApp.guide.picker(() => api.rerender(), QFApp.auto.running())) : '',
        QFApp.auto ? h('button', { class: 'auto-hero', type: 'button', disabled: QFApp.auto.running(), onclick: () => {
          state.autoStartDone = true; save(); stopCountdown(); QFApp.goTo('auto'); if (QFApp.auto.status() === 'idle') QFApp.auto.start(); } },
          QFIcon('play'), h('span', {}, h('strong', { text: t('autoTitle') }), h('span', { text: t('autoHero') }))) : '',
        h('h2', { class: 'preset-title', text: t('presetLabel') }),
        h('div', { class: 'preset-grid', role: 'group', 'aria-label': t('presetLabel') },
          QFApp.PRESET_ORDER.map(p => {
            const on = QFApp.preset() === p;
            const n = QFApp.steps.filter(s => s.kind === 'test' && QFApp.inPreset(s.id, p)).length;
            return h('button', { type: 'button', class: 'mode-btn' + (on ? ' on' : ''), 'aria-pressed': String(on),
              onclick: () => { if (!on) QFApp.setPreset(p); } },
              h('strong', { text: t('preset_' + p) }), h('span', { text: t('presetTests', { n }) }));
          })),
        h('p', { class: 'kbd-help', html: t('kbdHelp') }),
        countdownBox(state, save, t) || '',
        h('div', { class: 'row', style: 'margin:-4px 0 16px' },
          h('button', { class: 'btn' + (QFApp.auto ? '' : ' primary'), type: 'button', disabled: QFApp.autorun.state.running, onclick: () => { state.autoStartDone = true; save(); stopCountdown(); QFApp.autorun.start(); } }, QFIcon('play'), t('autorun')),
          h('button', { class: 'btn', type: 'button', onclick: () => QFApp.scanTicket(o => {
            Object.assign(c, { ticket: o.ticket || c.ticket, customerName: o.name || c.customerName, phone: o.phone || c.phone, repairNotes: o.problem || c.repairNotes });
            if (o.tech) c.technician = c.technician || o.tech;
            save();
            if (o.preset && o.preset !== QFApp.preset()) QFApp.setPreset(o.preset); else api.rerender();
          }) }, QFIcon('scan'), t('scanTicket')),
          h('button', { class: 'btn', type: 'button', onclick: () => QFApp.openIntake() }, QFIcon('tag'), t('intakeBtn')),
          QFApp.openBoot ? h('button', { class: 'btn', type: 'button', onclick: () => QFApp.openBoot() }, QFIcon('alert'), t('boTitle')) : null,
          QFApp.openRecover ? h('button', { class: 'btn', type: 'button', onclick: () => QFApp.openRecover() }, QFIcon('folder'), t('recTitle')) : null,
          h('span', { class: 'help', style: 'margin:0', text: t('autorunHelp') })),
        back,
        h('div', { class: 'card' }, h('div', { class: 'grid2' },
          field('customerName'), field('phone', 'tel'), field('ticket'), field('technician'),
          field('repairNotes', 'textarea', true))),
        paidBox || '', priceBox,
        h('div', { class: 'card' }, h('h2', { text: t('systemInfo') }), sysBox, QFApp.openHardware ? h('div', { class: 'row', style: 'margin-top:14px' }, h('button', { class: 'btn primary', type: 'button', onclick: () => QFApp.openHardware() }, QFIcon('list'), t('hwOpen')), h('span', { class: 'help', style: 'margin:0', text: t('hwOpenHelp') })) : ''));
      if (QFApp.hardwareBegin && !(window.QF_NO_HW)) setTimeout(() => QFApp.hardwareBegin(), 3000);   // 4.8.0 quietly: the parts of this PC when it came in

      if (state.system && state.system.os) { paintSys(); checkReturning(); }
      else {
        sysBox.append(h('dd', { text: t('loading') }));
        detect(state).then(() => { save(); paintSys(); checkReturning(); });
      }
    }
  });
})();
