/* 4.8.0 "All hardware" (a page over the whole window, opened from the first page): every part of this PC, the same parts as before?, a PDF sheet, and a selling text without serial numbers.
   Reading: electron/hardware.js. Meaning, comparing, texts: hw-logic.js. The first reading for a customer is made quietly and kept, so parts can be compared after the repair. */
(function () {
  const { h } = QFApp, { t, getLang, setLang } = window.QFI18n, qf = QFApp.qf, H = window.QFHw; if (!qf || !qf.hwRead) return;
  const ICON = { computer: 'monitor', board: 'grid', cpu: 'settings', ram: 'list', gpu: 'monitor', disk: 'save', screen: 'monitor', net: 'globe', bios: 'shield', battery: 'thermometer', windows: 'folder', others: 'camera' }, KIND = { same: 'ok', untold: 'none', hid: 'none', usb: 'none', other: 'warn', gone: 'warn', new: 'warn' };
  let box = null, S = null; const st = () => QFApp.state, when = x => { const d = new Date(x); return Number.isNaN(+d) ? '' : d.toLocaleString(); }, btn = (text, icon, fn, o = {}) => h('button', { type: 'button', class: 'btn' + (o.primary ? ' primary' : ''), disabled: !!o.off, onclick: fn }, icon ? QFIcon(icon) : null, text);
  const words = l => (k, v) => { const x = window.QFStrings[l] || window.QFStrings.en; let s = x[k] || window.QFStrings.en[k] || k; if (v) s = s.replace(/\{(\w+)\}/g, (m, n) => (v[n] != null ? v[n] : m)); return s; };

  /** The first reading of this customer's PC: made once, in the background, and kept as "when it came in". */
  let first = null;
  function begin() { const s = st(); if (first || (s.hw0 && s.hw0.at)) return first || Promise.resolve(); const mine = s.startedAt; first = qf.hwRead().then(async r => { if (st().startedAt !== mine || !r || !r.result) return; if (!st().hw0) { st().hw0 = r.result; QFApp.saveState(); await qf.hwKeep(r.result, (st().customer || {}).ticket || '').catch(() => {}); } }, () => {}).finally(() => { first = null; }); return first; }

  async function open() { if (box) return; S = { hw: null, err: '', old: [], base: 'in', sell: false, price: '', lang: getLang(), text: null, note: null }; box = h('div', { class: 'qf-card-wrap rec hw no-print', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('hwTitle') }); document.body.append(box); st().autoStartDone = true; QFApp.saveState();   // the countdown of Auto-run stops; tests that already run go on, and their box can be used
    for (const x of document.body.children) if (x !== box && !x.classList.contains('autorun-box')) x.inert = true; paint(); await read(); }
  function close() { const b = box; box = null; b.remove(); for (const x of document.body.children) x.inert = false; QFApp.rerender(); }
  async function read() {
    const me = S; S.hw = null; S.err = ''; S.note = null; paint(); await begin(); if (me !== S || !box) return; const r = await qf.hwRead().catch(e => ({ error: e.message })); if (me !== S || !box) return; if (r.error) { S.err = r.error; paint(); return; } S.hw = r.result;
    const old = await qf.hwOld(r.result).catch(() => []); if (me !== S || !box) return; const in0 = st().hw0 && st().hw0.at; S.old = (old || []).filter(x => x.at !== in0).slice(0, 6); if (st().hw0 && H.samePc(st().hw0, S.hw) === false) S.other = true; else S.other = false; paint();
  }
  /** What is compared: this PC when it came in, or an earlier visit. */
  const basis = () => (S.base === 'in' ? (st().hw0 && !S.other ? { at: st().hw0.at, hw: st().hw0 } : null) : S.old[S.base] || null);
  function startHere() { st().hw0 = S.hw; QFApp.saveState(); qf.hwKeep(S.hw, (st().customer || {}).ticket || '').catch(() => {}); S.other = false; S.base = 'in'; S.note = { good: true, key: 'hwStarted' }; paint(); }
  const name = x => [x.name, x.serial].filter(Boolean).join(', ');
  function sameCard() {
    if (S.other) return h('div', { class: 'card hw-same' }, h('h2', { text: t('hwSame') }), h('p', { class: 'warn', text: t('hwOther') }), h('div', { class: 'row' }, btn(t('hwStart'), 'check', startHere, { primary: true }))); const b = basis(); if (!b) return null;
    const V = H.verdict(H.compare(b.hw, S.hw)), row = x => h('tr', {}, h('th', { text: t('hwP_' + x.kind) }), h('td', {}, h('span', { class: 'deep-chip ' + KIND[x.what], text: t('hwCh_' + x.what) }), ' ', H.rowText(x, t, name) || name(x.now || x.was))), chip = (i, text) => h('button', { type: 'button', class: 'btn guide-chip' + (S.base === i ? ' on' : ''), 'aria-pressed': String(S.base === i), onclick: () => { S.base = i; paint(); } }, text);
    return h('div', { class: 'card hw-same' }, h('h2', { text: t('hwSame') }), S.old.length ? h('div', { class: 'row hw-chips' }, st().hw0 ? chip('in', t('hwCameIn')) : null, S.old.map((x, i) => chip(i, new Date(x.at).toLocaleDateString() + (x.ticket ? ' · ' + x.ticket : '')))) : null, h('p', { class: 'help', text: t('hwSince', { when: when(b.at) }) }),
      h('div', { class: V.diff.length ? 'warn' : V.good ? 'ok-msg' : 'hw-note', role: 'status' }, h('b', { text: t(V.head, { n: V.diff.length }) }), V.quiet ? ' ' + t('hwQuiet', { n: V.quiet }) : ''),
      V.first.length ? h('table', { class: 'hw-cmp' }, V.first.map(row)) : null, V.rest.length ? h('details', { class: 'hw-rest', open: S.rest ? '' : null, ontoggle: e => { S.rest = e.target.open; } }, h('summary', { text: t('hwRest', { n: V.rest.length }) }), h('table', { class: 'hw-cmp' }, V.rest.map(row))) : null); }
  const shop = () => (QFApp.shopInfo ? QFApp.shopInfo() : {}), fill = () => { S.text = H.saleText(S.hw, words(S.lang), { price: S.price, shop: shop().name, phone: shop().phone }); };
  async function copy() { const a = box.querySelector('.hw-text'); S.text = a.value; let ok = false; try { await navigator.clipboard.writeText(a.value); ok = true; } catch (e) { a.select(); ok = document.execCommand('copy'); } S.note = { good: ok, bad: !ok, key: ok ? 'hwCopied' : 'hwNotCopied' }; paint(); }
  function sellCard() {
    if (S.text == null) fill(); const a = h('textarea', { class: 'hw-text', rows: '12', 'aria-label': t('hwSell'), oninput: e => { S.text = e.target.value; } }); a.value = S.text; const p = h('input', { type: 'text', placeholder: '250 $', 'aria-label': t('hwPrice'), onchange: e => { S.price = e.target.value; fill(); paint(); } }); p.value = S.price; const L = (l, text) => h('button', { type: 'button', class: 'btn guide-chip' + (S.lang === l ? ' on' : ''), 'aria-pressed': String(S.lang === l), onclick: () => { S.lang = l; fill(); paint(); } }, text);
    return h('div', { class: 'card hw-sell' }, h('h2', { text: t('hwSell') }), h('p', { class: 'help', text: t('hwSellHelp') }), h('div', { class: 'row' }, L('km', 'ខ្មែរ'), L('en', 'English'), h('label', { class: 'hw-price' }, h('b', { text: t('hwPrice') }), p)), a, h('div', { class: 'row' }, btn(t('hwCopy'), 'check', copy, { primary: true }), btn(t('hwClose'), 'x', () => { S.sell = false; S.note = null; paint(); })));
  }
  async function sheet() { const me = S, b = basis(), s = shop(); S.busy = true; S.note = null; paint(); const r = await qf.hwSheet({ hw: S.hw, cmp: b ? H.compare(b.hw, S.hw) : null, since: b ? when(b.at) : '', ticket: (st().customer || {}).ticket || '', shop: s.name || '', phone: s.phone || '' }).catch(e => ({ error: e.message })); if (me !== S || !box) return; S.busy = false; S.note = r.error ? { bad: true, key: 'hwNoSheet', v: { err: r.error } } : { good: true, key: 'laSaved', v: { name: r.name } }; paint(); }
  function cards() {
    const l = H.sections(S.hw, t), total = {}, seen = {}; l.forEach(s => { total[s.id] = (total[s.id] || 0) + 1; });
    return h('div', { class: 'hw-grid' }, l.map(s => { seen[s.id] = (seen[s.id] || 0) + 1; return h('section', { class: 'card hw-card' }, h('h2', {}, QFIcon(ICON[s.id]), h('span', { text: t('hwS_' + s.id) + (total[s.id] > 1 ? ' ' + seen[s.id] : '') })), h('dl', {}, s.rows.map(r => [h('dt', { text: t(r.k, { n: r.n || '' }) }), r.v == null ? h('dd', { class: 'none', text: t('hwNotTold') }) : h('dd', { class: r.s ? 'num' : '', text: r.v })]))); }));
  }
  function paint() {
    if (!box) return; const n = S.note, y = box.scrollTop, ready = !!S.hw; box.replaceChildren(h('div', { class: 'rec-in' }, h('div', { class: 'row' }, btn(t('back'), 'arrowLeft', close), h('h1', { text: t('hwTitle') }), h('span', { class: 'spacer' }), ready ? btn(t('hwSheet'), 'printer', sheet, { primary: true, off: S.busy }) : null, ready ? btn(t('hwSell'), 'tag', () => { S.sell = !S.sell; S.text = null; S.note = null; paint(); }) : null, ready || S.err ? btn(t('hwAgain'), 'restart', read) : null),
      n ? h('div', { class: n.good ? 'ok-msg' : 'err', role: 'status', text: t(n.key, n.v) }) : null, S.err ? h('div', { class: 'err', text: t('hwFailed', { err: S.err }) }) : null, !ready && !S.err ? h('p', { class: 'help', role: 'status', text: t('hwReading') }) : null, ready && S.sell ? sellCard() : null, ready ? sameCard() : null, ready ? cards() : null, ready ? h('p', { class: 'help', text: t('hwFoot') }) : null)); box.scrollTop = y;
  }
  window.addEventListener('langchange', () => { if (box) paint(); }); void setLang;
  QFApp.openHardware = open; QFApp.hardwareBegin = begin;
})();
