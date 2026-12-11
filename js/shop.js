/* Shop page (desktop): Daily list (take-ins and reports joined per ticket) and Technician stats (came back = same PC within 30 days). */
(function () {
  const { h, qf } = QFApp;
  const L = window.QFLogic;
  const t = (k, v) => QFI18n.t(k, v);
  let tab = 'daily', period = 'today', who = '';

  const lang = () => (QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB');
  function range(p) {
    const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (p === 'today') return { from: start.toISOString() };
    if (p === 'week') return { from: new Date(start.getTime() - 6 * 864e5).toISOString() };
    if (p === 'month') return { from: new Date(start.getTime() - 29 * 864e5).toISOString() };
    return {};
  }
  const vChip = v => (v ? h('span', { class: 'chip ' + v, text: t(v === 'warn' ? 'warn' : v) }) : '');

  async function openShop() {
    const dlg = document.getElementById('shopDlg');
    const body = h('div', { text: t('loading') });
    dlg.replaceChildren(h('div', {},
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', { style: 'margin:0' }, QFIcon('list'), ' ', t('shopTitle')),
        h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, QFIcon('x'), t('autorunClose'))),
      body));
    if (!dlg.open) dlg.showModal();
    const hist = await QFApp.loadHistory();
    paint(body, hist);
  }

  function paint(body, hist) {
    const r = range(period);
    const techs = [...new Set(hist.map(e => (e.tech || '').trim()).filter(Boolean))].sort();
    const tabs = h('div', { class: 'tabs' }, [['daily', 'list', 'shopDaily'], ['tech', 'users', 'shopTech']].map(([k, ic, lbl]) =>
      h('button', { type: 'button', class: tab === k ? 'on' : '', onclick: () => { tab = k; paint(body, hist); } }, QFIcon(ic), ' ', t(lbl))));
    const per = h('select', { onchange: e => { period = e.target.value; paint(body, hist); } },
      ['today', 'week', 'month', 'all'].map(p => h('option', { value: p, text: t('per_' + p), selected: p === period })));
    const tsel = h('select', { onchange: e => { who = e.target.value; paint(body, hist); } },
      h('option', { value: '', text: t('allTechs') }), techs.map(x => h('option', { value: x, text: x, selected: x === who })));
    const filters = h('div', { class: 'row', style: 'margin-bottom:10px' }, per, tab === 'daily' ? tsel : null,
      h('span', { class: 'help', style: 'margin:0', text: t('shopWhere') }));
    let content;
    if (tab === 'daily') {
      const rows = L.dailyRows(hist, Object.assign({}, r, { tech: who || undefined }));
      const counts = st => rows.filter(x => x.status === st).length;
      content = h('div', {},
        h('p', { class: 'help', text: t('shopCounts', { w: counts('waiting'), d: counts('tested'), s: counts('sent') }) }),
        rows.length ? h('table', { class: 'simple click' },
          h('tr', {}, ['shopTime', 'ticket', 'customerName', 'model', 'presetLabel', 'technician', 'shopStatus'].map(k => h('th', { text: t(k) }))),
          rows.map(x => h('tr', { 'data-file': x.report && x.report.file ? x.report.file : null, title: x.report && x.report.file ? t('retOpenLast') : null,
            onclick: () => { if (x.report && x.report.file) qf.openReport(x.report.file); } },
            h('td', { text: new Date(x.date).toLocaleString(lang(), { dateStyle: period === 'today' ? undefined : 'short', timeStyle: 'short' }) }),
            h('td', { text: x.ticket || '—' }), h('td', { text: x.customer || '—' }), h('td', { text: x.model || '—' }),
            h('td', { text: x.preset ? t('preset_' + x.preset) : '—' }), h('td', { text: x.tech || '—' }),
            h('td', {}, h('span', { class: 'chip ' + x.status, text: t('st_' + x.status) }), ' ', vChip(x.verdict)))))
          : h('p', { class: 'help', text: t('shopEmpty') }));
    } else {
      const stats = L.techStats(hist, Object.assign({ days: 30 }, r));
      const detail = h('div');
      content = h('div', {},
        h('p', { class: 'help', text: t('techHelp') }),
        stats.length ? h('table', { class: 'simple' },
          h('tr', {}, ['technician', 'techTested', 'pass', 'warn', 'fail', 'techBack', 'techRate'].map(k => h('th', { text: t(k) }))),
          stats.map(s => h('tr', {},
            h('td', { text: s.tech }), h('td', { text: String(s.tested) }), h('td', { text: String(s.pass) }), h('td', { text: String(s.warn) }),
            h('td', { text: String(s.fail) }),
            h('td', {}, s.cameBack ? h('button', { class: 'btn', type: 'button', onclick: () => detail.replaceChildren(
              h('h3', { text: t('techBackList', { name: s.tech }) }),
              h('table', { class: 'simple' }, h('tr', {}, ['shopFirst', 'shopAgain', 'customerName', 'model', 'serial'].map(k => h('th', { text: t(k) }))),
                s.cameBackList.map(x => h('tr', {}, h('td', { text: new Date(x.first.date).toLocaleDateString(lang()) }),
                  h('td', { text: new Date(x.again.date).toLocaleDateString(lang()) }), h('td', { text: x.first.customer || '—' }),
                  h('td', { text: x.first.model || '—' }), h('td', { text: x.first.serial }))))) }, String(s.cameBack)) : '0'),
            h('td', { text: s.rate + '%' }))))
          : h('p', { class: 'help', text: t('shopEmpty') }),
        detail);
    }
    body.replaceChildren(tabs, filters, content);
  }

  QFApp.openShop = openShop;
})();
