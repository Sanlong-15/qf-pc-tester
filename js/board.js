/* 3.3.0 motherboard guide on the page. Rules and values: board-logic.js. state.board = { type, symptom, ram, values: { step: value } }. */
(function () {
  const { h } = QFApp, G = window.QFBoard, { t } = window.QFI18n;
  const st = () => Object.assign({ type: null, symptom: null, ram: null, values: {} }, QFApp.state.board || {});
  const walk = () => { const s = st(); return G.walk(s.type, s.symptom, s.values, s.ram); };
  const r3 = v => String(Math.round(v * 1000) / 1000), ohms = v => (v >= 1e6 ? r3(v / 1e6) + ' MΩ' : v >= 1000 ? r3(v / 1000) + ' kΩ' : r3(v) + ' Ω');
  const show = (id, v) => (v === 'skip' ? t('mgR_skip') : v === 'OL' ? 'OL' : v === 'yes' || v === 'no' ? t('yn_' + v) : G.STEPS[id].kind === 'ohm' ? ohms(v) : r3(v) + ' V');
  function good(id) { const s = G.STEPS[id]; if (s.kind === 'look') return ''; if (s.kind === 'ohm') return t('mgGood', { v: t('mgOver', { a: ohms(s.normal) }) }) + ' · ' + t('mgShortAt', { a: ohms(s.short) }); return t('mgGood', { v: G.ranges(id, st().ram).map(([a, b]) => `${r3(a)} – ${r3(b)} V`).join(` ${t('mgOr')} `) }); }
  const short = id => t('bs_' + id).split(/[.:។៖?]/)[0];
  const word = p => t('mgR_' + (p.rate === 'good' && G.STEPS[p.id].kind === 'look' ? 'seen' : p.rate));
  const price = k => { const f = G.VERDICTS[k], p = f && +(((QFApp.shopInfo() || {}).prices) || {})[f]; return f ? t('price_' + f) + (p > 0 ? ' $' + p : '') : ''; };

  function card(redraw) {
    const s = st(), w = walk(), set = p => { QFApp.state.board = Object.assign(s, p); QFApp.saveState(); redraw(); }, put = (id, v) => set({ values: Object.assign({}, s.values, { [id]: v }) });
    const chips = (title, keys, now, text, pick) => h('div', { class: 'mg-pick' }, h('b', { text: title }), h('div', { class: 'guide-chips', role: 'group', 'aria-label': title }, keys.map(k => h('button', { type: 'button', class: 'btn guide-chip' + (now === k ? ' on' : ''), 'aria-pressed': String(now === k), onclick: () => pick(k) }, text(k)))));
    const out = [h('p', { class: 'help', text: t('mgHelp') }), h('div', { class: 'warn', text: t('mgSafety') }), chips(t('mgType'), Object.keys(G.SYMPTOMS), s.type, k => t('mgT_' + k), k => set(k === s.type ? {} : { type: k, symptom: null, values: {} })),
      s.type ? chips(t('mgSymptom'), Object.keys(G.SYMPTOMS[s.type]), s.symptom, k => t('bsy_' + k), k => set(k === s.symptom ? {} : { symptom: k, values: {} })) : null];
    if (!s.symptom) return out;
    const at = w.next ? G.STEPS[w.next].block : w.verdict && w.path.length ? G.STEPS[w.path[w.path.length - 1].id].block : 0, steps = G.SYMPTOMS[s.type][s.symptom].steps, blocks = [...new Set(steps.map(x => G.STEPS[x].block))].sort();
    out.push(h('div', { class: 'mg-blocks', 'aria-hidden': 'true' }, blocks.map(b => { const l = w.path.filter(p => G.STEPS[p.id].block === b).map(p => p.rate), c = l.includes('bad') ? 'problem' : l.includes('doubt') ? 'warn' : l.includes('good') ? 'ok' : ''; return h('span', { class: 'mg-block ' + c + (b === at ? ' on' : '') }, t('bb_' + b)); })));
    if (w.next) out.push(step(w, s, put, set)); if (w.verdict) out.push(result(w));   // the next step stays on top
    if (w.path.length) out.push(h('b', { class: 'mg-done', text: t('mgDone') }), h('table', { class: 'results mg-path' }, w.path.slice().reverse().map(p => h('tr', {}, h('td', { text: short(p.id) }), h('td', { class: 'num', text: show(p.id, p.value) }), h('td', {}, h('span', { class: 'deep-chip ' + { good: 'ok', doubt: 'warn', bad: 'problem', skip: 'none' }[p.rate], text: word(p) })), h('td', {}, h('button', { type: 'button', class: 'btn', 'aria-label': t('mgChange') + ': ' + short(p.id), onclick: () => { const v = Object.assign({}, s.values); delete v[p.id]; set({ values: v }); } }, t('mgChange')))))));
    out.push(h('div', { class: 'row mg-foot' }, h('button', { type: 'button', class: 'btn', onclick: () => set({ values: {}, ram: null }) }, QFIcon('restart'), t('mgAgain')), h('span', { class: 'help', text: t('mgLimit') }))); return out;
  }
  function step(w, s, put, set) {
    const id = w.next, x = G.STEPS[id], head = [h('div', { class: 'help', text: t('mgStep', { n: w.path.length + 1, m: w.total }) + ' · ' + t('bb_' + x.block) }), h('span', { class: 'deep-chip ' + (x.kind === 'look' ? 'none' : x.power === 'off' ? 'ok' : 'warn'), text: t(x.kind === 'look' ? 'mgLook' : x.power === 'off' ? 'mgOff' : 'mgOn') }), h('p', { class: 'guide-text', text: t('bs_' + id) })];
    const skip = h('button', { type: 'button', class: 'btn', onclick: () => put(id, 'skip') }, t('mgSkip'));
    if (x.kind === 'look') return h('div', { class: 'card mg-step' }, head, h('div', { class: 'row' }, ['yes', 'no'].map(a => h('button', { type: 'button', class: 'btn big', onclick: () => put(id, a) }, t('yn_' + a))), skip));
    if (x.ok === 'ram' && !G.RAM[s.ram]) return h('div', { class: 'card mg-step' }, head, h('b', { text: t('mgRam') }), h('p', { class: 'help', text: t('mgRamHelp') }), h('div', { class: 'guide-chips' }, Object.keys(G.RAM).map(k => h('button', { type: 'button', class: 'btn guide-chip', onclick: () => set({ ram: k }) }, { ddr3: 'DDR3', ddr3l: 'DDR3L', ddr4: 'DDR4', ddr5: 'DDR5', lpddr: 'LPDDR4 / 5' }[k])), skip));
    const err = h('div', { class: 'err', role: 'alert', hidden: true, text: t('mgBadNumber') }), inp = h('input', { type: 'text', id: 'mgValue', inputmode: 'decimal', autocomplete: 'off', 'aria-label': t('mgValue'), placeholder: x.kind === 'ohm' ? '450' : '3.3' }), unit = x.kind === 'ohm' ? h('select', { 'aria-label': 'Ω' }, [['1', 'Ω'], ['1000', 'kΩ'], ['1000000', 'MΩ']].map(([v, n]) => h('option', { value: v }, n))) : h('b', { text: 'V' });
    const ok = () => { const v = G.parse(inp.value, x.kind === 'ohm' ? +unit.value : 1); if (!G.rate(id, v, s.ram)) { err.hidden = false; inp.focus(); return; } put(id, v); }; inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }); setTimeout(() => { if (inp.isConnected) inp.focus({ preventScroll: true }); }, 0);
    return h('div', { class: 'card mg-step' }, head, h('p', { class: 'help', text: t('mgProbe') }), h('p', { class: 'mg-good', text: good(id) }), x.vary ? h('p', { class: 'help', text: t('mgVary') }) : null, h('div', { class: 'row' }, h('label', { for: 'mgValue', text: t('mgValue') }), inp, unit, h('button', { type: 'button', class: 'btn primary', onclick: ok }, t('mgNext')), x.kind === 'ohm' ? h('button', { type: 'button', class: 'btn', onclick: () => put(id, 'OL') }, t('mgOL')) : null, skip), err);
  }
  const extra = w => [w.doubts.length ? t('mgDoubts', { names: w.doubts.map(short).join(', ') }) : '', w.skipped.length ? t('mgSkipped', { names: w.skipped.map(short).join(', ') }) : ''].filter(Boolean);
  const result = w => h('div', { class: 'guide-verdict', role: 'status' }, h('b', { text: t('mgResult') + ': ' + t('bv_' + w.verdict) }), h('p', {}, h('b', { text: t('mgCheckNext') + ': ' }), t('bvh_' + w.verdict)), G.SHORTS.includes(w.verdict) ? h('p', { text: t('mgShortHow') }) : null, extra(w).map(x => h('p', { text: x })), price(w.verdict) ? h('div', { class: 'help', text: t('boRecommend') + ': ' + price(w.verdict) }) : null);
  /** For the report: { head, rows: [[where, value, rating]], verdict, next, notes, price } or null. */
  function data() { const s = st(), w = walk(); if (!s.symptom || !w.path.length) return null; return { head: `${t('mgT_' + s.type)}: ${t('bsy_' + s.symptom)}`, rows: w.path.map(p => [t('bs_' + p.id), show(p.id, p.value), word(p), p.rate]), verdict: w.verdict ? t('bv_' + w.verdict) : '', next: w.verdict ? t('bvh_' + w.verdict) : '', notes: extra(w), price: w.verdict ? price(w.verdict) : '' }; }
  QFApp.board = { card, data };
})();
