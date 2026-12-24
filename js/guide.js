/* 2.7.0 complaint guide on the page: choose what the customer says, then yes/no hand tests. Rules: guide-logic.js. state.guide = { complaint, answers }. */
(function () {
  const { h } = QFApp;
  const G = window.QFGuide, { t } = window.QFI18n;
  const st = () => QFApp.state.guide || {};
  const complaint = () => (Object.prototype.hasOwnProperty.call(G.COMPLAINTS, st().complaint || '') ? st().complaint : null);
  const codes = () => window.QFAuto.issues(QFApp.state.deep).map(i => i.code);
  const walk = () => G.walk(complaint(), st().answers, codes());
  const price = fix => { const p = +(((QFApp.shopInfo() || {}).prices) || {})[fix]; return p > 0 ? '$' + p : ''; };
  function set(patch, done) { QFApp.state.guide = Object.assign({ complaint: null, answers: {} }, st(), patch); QFApp.saveState(); if (done) done(); }

  /** Chips with the ten complaints; pressing the chosen one again clears it. */
  function picker(onChange, disabled) {
    return h('div', { class: 'guide-pick' }, h('b', { text: t('guideAsk') }), h('div', { class: 'guide-chips', role: 'group', 'aria-label': t('guideAsk') },
      Object.keys(G.COMPLAINTS).map(k => h('button', { type: 'button', class: 'btn guide-chip' + (complaint() === k ? ' on' : ''), 'aria-pressed': String(complaint() === k), disabled: !!disabled || !!(QFApp.prove && QFApp.prove.running()),
        onclick: () => set({ complaint: complaint() === k ? null : k, answers: {}, proof: {}, mem: {}, stop: null, hand: null, who: null, wait: null, note: null, busy: false }, onChange) }, t('cp_' + k)))));
  }
  /** A question the check answered is shown as the finding, never as a hand test that somebody did. */
  const answerLine = p => {
    const f = p.auto && window.QFAuto.issues(QFApp.state.deep).find(i => i.code === p.auto);
    const m = QFApp.prove && !f ? QFApp.prove.line(p.q, p.a) : null; if (m) return t('pvMeasured', { what: m });
    return f ? t('guideAuto', { what: QFApp.deepFinding(f).title }) : `${t('gq_' + p.q)} — ${t(p.a === 'yes' ? 'guideYes' : 'guideNo')}`;
  };

  function card(onChange) {
    if (!complaint()) return null;
    const w = walk(), P = QFApp.prove, run = !!(P && P.running()), say = (q, a) => { if (P) P.forget(q, w.path.map(p => p.q).concat(w.next || [])); set({ answers: G.answer(complaint(), st().answers, codes(), q, a) }, onChange); };
    const byHand = q => h('div', { class: 'guide-q' }, h('p', { class: 'guide-text', text: t('gq_' + q) }), h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn big' + (P ? '' : ' primary'), onclick: () => say(q, 'yes') }, t('guideYes')), h('button', { type: 'button', class: 'btn big', onclick: () => say(q, 'no') }, t('guideNo'))));
    return h('div', { class: 'card guide-card' }, h('h3', { text: t('guideTitle') + ': ' + t('cp_' + complaint()) }), h('p', { class: 'help', text: t('guideSafety') }),
      w.path.length ? h('ol', { class: 'guide-path' }, w.path.map(p => h('li', {}, h('span', { text: answerLine(p) }), ' ',
        p.auto || (P && P.line(p.q, p.a)) ? h('div', { class: 'help small', text: t('gq_' + p.q) + ' → ' + t(p.a === 'yes' ? 'guideYes' : 'guideNo') }) : null,
        h('button', { type: 'button', class: 'btn', disabled: run, onclick: () => say(p.q, p.a === 'yes' ? 'no' : 'yes') }, t('guideChange'))))) : null,
      P ? P.panel(w, onChange, byHand) : w.next ? byHand(w.next) : null,
      w.verdict ? h('div', { class: 'guide-verdict', role: 'status' }, h('b', { text: t('guideResult') + ': ' + t('gv_' + w.verdict) }), G.VERDICTS[w.verdict] ? h('div', { class: 'help', text: [t('price_' + G.VERDICTS[w.verdict]), price(G.VERDICTS[w.verdict])].filter(Boolean).join(' · ') }) : null) : null);
  }
  /** Lines for the report and the technician file. */
  function lines() {
    if (!complaint()) return [];
    const w = walk(), out = [`${t('guideSays')}: ${t('cp_' + complaint())}`].concat(w.path.map(answerLine)); if (!w.verdict && QFApp.prove && QFApp.prove.last()) out.push(QFApp.prove.last());
    if (w.verdict) out.push(`${t('guideResult')}: ${t('gv_' + w.verdict)}` + (G.VERDICTS[w.verdict] ? ` → ${[t('price_' + G.VERDICTS[w.verdict]), price(G.VERDICTS[w.verdict])].filter(Boolean).join(' · ')}` : ''));
    return out;
  }
  function report() {
    const l = lines();
    return l.length ? h('div', { class: 'guide-report' }, h('h3', { text: l[0] }), l.slice(1).map(x => h('div', { class: 'deep-rline', text: x }))) : null;
  }
  const areas = () => (complaint() ? G.COMPLAINTS[complaint()].areas : []), long = () => (complaint() ? G.COMPLAINTS[complaint()].long : []);
  const fix = () => { const w = complaint() && walk(); return (w && w.verdict && G.VERDICTS[w.verdict]) || null; };
  QFApp.guide = { picker, card, lines, report, areas, long, fix };
})();
