/* 2.4.0 Customer health card: one printable page in plain words, from the Deep diagnose results.
   Green / yellow / red per area, the likely causes, the recommended repairs with the shop's prices, what this repair fixed.
   Titles and sizes only: no file names, paths or evidence (those stay in the technician file). */
(function () {
  const { h } = QFApp;
  const D = window.QFDeep, L = window.QFLogic;
  const { t } = window.QFI18n;
  const qf = QFApp.qf;
  const DOT = { ok: 'ok', warn: 'warn', problem: 'problem' };

  function areaLine(r) {
    if (!r) return null;
    const bad = (r.findings || []).filter(f => f.level === 'problem' || f.level === 'warn')[0];
    return bad ? t('dp_' + bad.code, plainVars(bad.vars)) : t('lvl_' + (r.level === 'na' ? 'na' : 'ok'));
  }
  function plainVars(v) {
    const o = Object.assign({}, v || {});
    if (o.cause) o.cause = t('cause_' + o.cause);
    if (o.reason) o.reason = t('na_' + o.reason);
    return o;
  }

  function openCard() {
    const st = QFApp.state, deep = st.deep || {}, c = st.customer || {}, sys = st.system || {};
    const info = QFApp.shopInfo(), prices = info.prices || {};
    const ran = D.AREAS.filter(a => deep[a]);
    const causes = QFApp.deepCauses ? QFApp.deepCauses() : [];
    const rec = causes.filter(x => x.level !== 'low').map(x => ({ name: t('price_' + x.fix), usd: +prices[x.fix] > 0 ? +prices[x.fix] : null, fix: x.fix }));   // low confidence: shown, not priced
    const gf = QFApp.guide && QFApp.guide.fix();   // 2.7.0: what the hand tests proved
    if (gf && !rec.some(r => r.fix === gf)) rec.push({ name: t('price_' + gf), usd: +prices[gf] > 0 ? +prices[gf] : null, fix: gf });
    const money = L.money({ parts: rec.filter(r => r.usd).map(r => ({ qty: 1, usd: r.usd })), labour: 0, rate: +info.rielRate || 4100 });
    const bdeep = st.before && st.before.deep;
    const cmp = bdeep ? D.compareDeep(bdeep, deep) : {};
    const fixedAreas = Object.keys(cmp).filter(a => cmp[a] === 'fixed' || cmp[a] === 'better');
    // each repair once; from the Auto run only those that are really finished
    const fixesDone = [...new Set((st.fixes || []).filter(x => x.ok && !(x.auto && st.auto)).map(x => x.key).concat(QFApp.auto ? QFApp.auto.fixedKeys() : []))];

    const page = h('div', { class: 'qf-card' },
      h('div', { class: 'qc-head' },
        h('div', {}, h('h1', { text: info.name || 'QF' }), h('div', { class: 'help', text: [info.address, info.phone, info.social].filter(Boolean).join('  ·  ') })),
        h('div', { class: 'qc-meta' }, h('b', { text: t('cardTitle') }), h('div', { text: new Date().toLocaleDateString(QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB') }),
          c.ticket ? h('div', { text: t('ticket') + ': ' + c.ticket }) : null, c.customerName ? h('div', { text: c.customerName }) : null, sys.model ? h('div', { text: sys.model }) : null)),
      !ran.length ? h('p', { class: 'warn', text: t('cardRunDeep') }) : h('div', { class: 'qc-areas' }, ran.map(a => h('div', { class: 'qc-area' },
        h('span', { class: 'qc-dot ' + (DOT[deep[a].level] || 'na') }), h('div', {}, h('b', { text: t('area_' + a) }), h('div', { class: 'qc-line', text: areaLine(deep[a]) }))))),
      ran.length ? h('h2', { text: t('cardFound') }) : null,
      !ran.length ? null : causes.length ? h('ul', {}, causes.map(x => h('li', {}, h('b', { text: t('mlc_' + x.key) }), ' (' + t('conf_' + x.level) + ')')))
        : h('p', { text: t('cardAllGood') }),
      rec.length ? [h('h2', { text: t('cardRecommend') }),
        h('table', { class: 'results' }, rec.map(r => h('tr', {}, h('td', { text: r.name }), h('td', { class: 'num', text: r.usd ? '$' + r.usd.toFixed(2) : t('cardNoPrice') }))),
          money.totalUsd > 0 ? h('tr', { class: 'total' }, h('th', { text: t('cardTotal') }), h('th', { class: 'num', text: `$${money.totalUsd.toFixed(2)}  ·  ${money.riel.toLocaleString()} ៛` })) : null)] : null,
      fixedAreas.length || fixesDone.length ? [h('h2', { text: t('cardFixed') }),
        h('ul', {}, fixedAreas.map(a => h('li', { text: `${t('area_' + a)}: ${t('cmp_' + cmp[a])}` })), fixesDone.map(k => h('li', { text: t('fix_' + k) })))] : null,
      info.qr && QFApp.qrSvg ? h('div', { class: 'qc-qr', html: QFApp.qrSvg(info.qr) }) : null);

    const msg = h('span', { class: 'help' });
    const bar = h('div', { class: 'qc-bar no-print' },
      h('button', { class: 'btn', type: 'button', onclick: close }, QFIcon('arrowLeft'), t('cardBack')),
      qf && qf.savePdf ? h('button', { class: 'btn primary', type: 'button', onclick: async e => {
        const btn = e.currentTarget; btn.disabled = true;
        const d = new Date(), pad = n => String(n).padStart(2, '0');
        const base = [c.ticket, c.customerName, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, 'card'].filter(Boolean).join(' ');
        try { const f = await qf.savePdf(base, { kind: 'card' }); msg.textContent = t('savedTo', { file: f.name }); } catch (err) { msg.textContent = err.message; }
        btn.disabled = false;
      } }, QFIcon('save'), t('cardSave')) : null,
      h('button', { class: 'btn', type: 'button', onclick: () => window.print() }, QFIcon('printer'), t('print')),
      rec.some(r => r.usd) ? h('button', { class: 'btn', type: 'button', onclick: () => {
        const cu = st.customer || (st.customer = {});
        if (!Array.isArray(cu.parts)) cu.parts = [];
        const add = D.quoteLines(rec, prices, cu.parts, Object.fromEntries(rec.map(x => [x.fix, x.name])));
        add.forEach(p => cu.parts.push(p)); QFApp.saveState();
        msg.textContent = t('cardAdded', { n: add.length });
      } }, QFIcon('plus'), t('cardAddQuote')) : null, msg);

    const wrap = h('div', { class: 'qf-card-wrap' }, bar, page);
    document.body.append(wrap);
    document.body.classList.add('print-card');
    window.scrollTo(0, 0);
    function close() { wrap.remove(); document.body.classList.remove('print-card'); QFApp.rerender(); }
  }

  QFApp.openCard = openCard;
})();
