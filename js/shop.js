/* Shop page (desktop): Daily list, Technicians (came back = same PC within 30 days), Warranty, Live view of the laptops
   being tested on the shop Wi-Fi, and Export to CSV (opens in Excel). Also the "Ready to pick up" Telegram message. */
(function () {
  const { h, qf } = QFApp;
  const L = window.QFLogic;
  const t = (k, v) => QFI18n.t(k, v);
  let tab = 'daily', period = 'today', who = '';
  let liveTimer = 0;

  const lang = () => (QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB');
  const day = d => new Date(d).toLocaleDateString(lang(), { day: 'numeric', month: 'short', year: 'numeric' });
  function range(p) {
    const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (p === 'today') return { from: start.toISOString() };
    if (p === 'week') return { from: new Date(start.getTime() - 6 * 864e5).toISOString() };
    if (p === 'month') return { from: new Date(start.getTime() - 29 * 864e5).toISOString() };
    return {};
  }
  const vChip = v => (v ? h('span', { class: 'chip ' + v, text: t(v === 'warn' ? 'warn' : v) }) : '');
  const usd = v => (v ? '$' + (+v).toFixed(2) : '—');
  const cleanErr = e => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

  /** "Your computer is ready" in Khmer and English, sent by the shop bot to a linked customer. */
  async function sendReady(ticket, { name, totalUsd, readyAt } = {}) {
    if (!qf || !qf.tgReady || !ticket) return null;
    if (readyAt && !confirm(t('readyAgain'))) return null;
    const shop = QFApp.shopInfo(), S = window.QFStrings;
    const vars = { name: (name || '').trim() || '', shop: shop.name || 'QF', ticket };
    const fill = s => s.replace(/\{(\w+)\}/g, (m, n) => (vars[n] != null ? vars[n] : m));
    const extra = [shop.address, shop.phone].filter(Boolean).join(' · ');
    const total = totalUsd > 0 ? `\n${S.en.priceTotal}: $${(+totalUsd).toFixed(2)} · ៛${L.money({ parts: [{ usd: totalUsd }], rate: +shop.rielRate || 4100 }).riel.toLocaleString('en-US')}` : '';
    const text = `${fill(S.km.readyText)}\n\n${fill(S.en.readyText)}${total}${extra ? '\n' + extra : ''}`;
    return qf.tgReady(ticket, text);
  }

  async function openShop() {
    const dlg = document.getElementById('shopDlg');
    const body = h('div', { text: t('loading') });
    dlg.replaceChildren(h('div', {},
      h('div', { class: 'row', style: 'justify-content:space-between' }, h('h2', { style: 'margin:0' }, QFIcon('list'), ' ', t('shopTitle')),
        h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, QFIcon('x'), t('autorunClose'))),
      body));
    if (!dlg.open) dlg.showModal();
    dlg.addEventListener('close', () => { clearInterval(liveTimer); liveTimer = 0; }, { once: true });
    const hist = await QFApp.loadHistory();
    paint(body, hist);
  }

  function exportCsv(rows, name) {
    return qf.saveExport(name, L.toCsv(rows)).then(r => r && r.name).catch(e => { alert(t('exportFailed', { err: cleanErr(e) })); return null; });
  }

  function paint(body, hist) {
    clearInterval(liveTimer); liveTimer = 0;
    const r = range(period);
    const techs = [...new Set(hist.map(e => (e.tech || '').trim()).filter(Boolean))].sort();
    const tabs = h('div', { class: 'tabs' }, [['daily', 'list', 'shopDaily'], ['tech', 'users', 'shopTech'], ['warranty', 'shield', 'shopWarranty'], ['live', 'monitor', 'shopLive']].map(([k, ic, lbl]) =>
      h('button', { type: 'button', class: tab === k ? 'on' : '', onclick: () => { tab = k; paint(body, hist); } }, QFIcon(ic), ' ', t(lbl))));
    const per = h('select', { onchange: e => { period = e.target.value; paint(body, hist); } },
      ['today', 'week', 'month', 'all'].map(p => h('option', { value: p, text: t('per_' + p), selected: p === period })));
    const tsel = h('select', { onchange: e => { who = e.target.value; paint(body, hist); } },
      h('option', { value: '', text: t('allTechs') }), techs.map(x => h('option', { value: x, text: x, selected: x === who })));
    const exportMsg = h('span', { class: 'help', style: 'margin:0' });
    let exportRows = null;
    const exportBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
      if (!exportRows) return;
      const n = await exportCsv(exportRows, `${t('shop' + (tab === 'daily' ? 'Daily' : tab === 'tech' ? 'Tech' : 'Warranty'))} ${t('per_' + period)} ${new Date().toISOString().slice(0, 10)}`);
      if (n) exportMsg.textContent = t('exportDone', { file: n });
    } }, QFIcon('export'), t('exportBtn'));
    const filters = h('div', { class: 'row', style: 'margin-bottom:10px' },
      tab === 'live' || tab === 'warranty' ? '' : per, tab === 'daily' ? tsel : '',
      tab === 'live' ? '' : exportBtn, exportMsg,
      h('span', { class: 'help', style: 'margin:0', text: t(tab === 'live' ? 'liveHelp' : 'shopWhere') }));
    let content;
    if (tab === 'daily') {
      const rows = L.dailyRows(hist, Object.assign({}, r, { tech: who || undefined }));
      const counts = st => rows.filter(x => x.status === st).length;
      const total = rows.reduce((a, x) => a + (x.totalUsd || 0), 0);
      exportRows = [[t('shopTime'), t('ticket'), t('customerName'), t('model'), t('presetLabel'), t('technician'), t('shopStatus'), t('overall'), t('priceTotal') + ' (USD)']]
        .concat(rows.map(x => [new Date(x.date).toLocaleString(lang()), x.ticket, x.customer, x.model, x.preset ? t('preset_' + x.preset) : '', x.tech,
          t('st_' + x.status), x.verdict ? t(x.verdict) : '', x.totalUsd || '']));
      const msg = h('div');
      content = h('div', {},
        h('p', { class: 'help', text: t('shopCounts2', { w: counts('waiting'), d: counts('tested'), s: counts('sent'), r: counts('ready') }) + (total ? ' · ' + t('priceTotal') + ': ' + usd(total) : '') }),
        msg,
        rows.length ? h('table', { class: 'simple click' },
          h('tr', {}, ['shopTime', 'ticket', 'customerName', 'model', 'presetLabel', 'technician', 'priceTotal', 'shopStatus', ''].map(k => h('th', { text: k ? t(k) : '' }))),
          rows.map(x => h('tr', { title: x.report && x.report.file ? t('retOpenLast') : null,
            onclick: () => { if (x.report && x.report.file) qf.openReport(x.report.file); } },
            h('td', { text: new Date(x.date).toLocaleString(lang(), { dateStyle: period === 'today' ? undefined : 'short', timeStyle: 'short' }) }),
            h('td', { text: x.ticket || '—' }), h('td', { text: x.customer || '—' }), h('td', { text: x.model || '—' }),
            h('td', { text: x.preset ? t('preset_' + x.preset) : '—' }), h('td', { text: x.tech || '—' }), h('td', { text: usd(x.totalUsd) }),
            h('td', {}, h('span', { class: 'chip ' + x.status, text: t('st_' + x.status) }), ' ', vChip(x.verdict)),
            h('td', {}, x.report && x.ticket && qf.tgReady ? h('button', { class: 'btn', type: 'button', title: t('readyBtn'), onclick: async e => {
              e.stopPropagation();
              const b = e.currentTarget; b.disabled = true; msg.replaceChildren();
              try {
                const res = await sendReady(x.ticket, { name: x.customer, totalUsd: x.totalUsd, readyAt: x.report.readyAt });
                if (res) { msg.append(h('div', { class: 'ok-msg' }, QFIcon('check'), ' ', t('readySent', { name: res.name || x.customer || x.ticket }))); paint(body, await QFApp.loadHistory()); return; }
              } catch (err) { msg.append(h('div', { class: 'err', text: t(/not linked/.test(cleanErr(err)) ? 'readyNotLinked' : 'tgSendFailed', { err: cleanErr(err) }) })); }
              b.disabled = false;
            } }, QFIcon('send')) : ''))))
          : h('p', { class: 'help', text: t('shopEmpty') }));
    } else if (tab === 'tech') {
      const stats = L.techStats(hist, Object.assign({ days: 30 }, r));
      exportRows = [['technician', 'techTested', 'pass', 'warn', 'fail', 'techBack', 'techRate'].map(k => t(k))]
        .concat(stats.map(s => [s.tech, s.tested, s.pass, s.warn, s.fail, s.cameBack, s.rate + '%']));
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
              h('table', { class: 'simple' }, h('tr', {}, ['shopFirst', 'shopAgain', 'customerName', 'model', 'serial', 'warStatus'].map(k => h('th', { text: t(k) }))),
                s.cameBackList.map(x => h('tr', {}, h('td', { text: day(x.first.date) }), h('td', { text: day(x.again.date) }), h('td', { text: x.first.customer || '—' }),
                  h('td', { text: x.first.model || '—' }), h('td', { text: x.first.serial }),
                  h('td', { text: x.first.warrantyUntil ? (String(x.again.date) <= x.first.warrantyUntil ? t('warUnder') : t('warAfter')) : '—' }))))) }, String(s.cameBack)) : '0'),
            h('td', { text: s.rate + '%' }))))
          : h('p', { class: 'help', text: t('shopEmpty') }),
        detail);
    } else if (tab === 'warranty') {
      const ending = L.warrantiesEnding(hist, { days: 7 });
      // came back while still under warranty (same serial, tested again before warrantyUntil)
      const reps = hist.filter(e => e && e.kind !== 'intake' && e.date).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const back = [];
      reps.forEach((e, i) => {
        if (!e.serial || !e.warrantyUntil) return;
        const again = reps.slice(i + 1).find(x => x.serial === e.serial && String(x.date) <= e.warrantyUntil);
        if (again) back.push({ first: e, again });
      });
      exportRows = [[t('warEnding')], [t('ticket'), t('customerName'), t('phone'), t('model'), t('warEnds')]]
        .concat(ending.map(e => [e.ticket, e.customer, e.phone, e.model, day(e.warrantyUntil)]))
        .concat([[''], [t('warBackTitle')], [t('shopFirst'), t('shopAgain'), t('customerName'), t('model'), t('serial')]])
        .concat(back.map(x => [day(x.first.date), day(x.again.date), x.first.customer, x.first.model, x.first.serial]));
      const tbl = (heads, rows) => h('table', { class: 'simple' }, h('tr', {}, heads.map(k => h('th', { text: t(k) }))), rows);
      content = h('div', {},
        h('h3', {}, QFIcon('shield'), ' ', t('warEnding')),
        ending.length ? tbl(['ticket', 'customerName', 'phone', 'model', 'warEnds'], ending.map(e => h('tr', {}, h('td', { text: e.ticket || '—' }),
          h('td', { text: e.customer || '—' }), h('td', { text: e.phone || '—' }), h('td', { text: e.model || '—' }), h('td', { text: day(e.warrantyUntil) }))))
          : h('p', { class: 'help', text: t('warNoneEnding') }),
        h('h3', { style: 'margin-top:18px' }, QFIcon('restart'), ' ', t('warBackTitle')),
        back.length ? tbl(['shopFirst', 'shopAgain', 'customerName', 'model', 'serial'], back.map(x => h('tr', {}, h('td', { text: day(x.first.date) }),
          h('td', { text: day(x.again.date) }), h('td', { text: x.first.customer || '—' }), h('td', { text: x.first.model || '—' }), h('td', { text: x.first.serial }))))
          : h('p', { class: 'help', text: t('shopEmpty') }));
    } else {
      const grid = h('div', { class: 'live-grid' });
      const note = h('p', { class: 'help' });
      const paintLive = async () => {
        const [info, list] = await Promise.all([qf.liveInfo(), qf.liveList()]).catch(() => [{}, []]);
        note.textContent = !info.shop ? t('liveOff') : info.error ? t('liveErr', { err: info.error }) : list.length ? '' : t('liveWaiting');
        grid.replaceChildren(...list.map(x => h('div', { class: 'live-card' + (x.stale ? ' stale' : '') + (x.fail ? ' has-fail' : '') },
          h('div', { class: 'row', style: 'justify-content:space-between' }, h('strong', { text: [x.ticket, x.firstName].filter(Boolean).join(' · ') || x.model || '—' }),
            x.running ? h('span', { class: 'chip pending', text: t('autorun') }) : ''),
          h('div', { class: 'help', style: 'margin:2px 0', text: [x.model, x.tech].filter(Boolean).join(' · ') }),
          h('div', { class: 'help', style: 'margin:2px 0', text: x.step ? t('liveOn', { step: x.step }) : '' }),
          h('div', { class: 'progress' }, h('i', { style: `width:${x.total ? Math.round((x.done / x.total) * 100) : 0}%` })),
          h('div', { class: 'help', style: 'margin:4px 0 0', text: `${x.done}/${x.total} · ${x.pass} ${t('pass')} · ${x.warn} ${t('warn')} · ${x.fail} ${t('fail')}` }),
          x.failed && x.failed.length ? h('div', { class: 'bad-text', text: x.failed.join(', ') }) : '',
          x.stale ? h('div', { class: 'help', text: t('liveStale', { s: x.age }) }) : '')));
      };
      paintLive();
      liveTimer = setInterval(() => { if (!body.isConnected) { clearInterval(liveTimer); liveTimer = 0; return; } paintLive(); }, 3000);
      content = h('div', {}, note, grid,
        h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn', type: 'button', onclick: () => { document.getElementById('shopDlg').close(); QFApp.openSettings(); } },
          QFIcon('settings'), t('liveSettings'))));
    }
    if (!exportRows) exportBtn.remove();
    body.replaceChildren(tabs, filters, content);
  }

  QFApp.openShop = openShop;
  QFApp.sendReady = sendReady;
})();
