/* 4.7.0 Three pages of Data recovery for disks that give nothing back: "Look for copies on this PC", "BitLocker: the way back in", "Dead disk: before the lab".
   The app does not promise what nobody can do: zeros stay zeros, a lock stays a lock. c = what recover.js lends. */
window.QFWays = function (c) {
  const { h } = QFApp, { t } = window.QFI18n, qf = QFApp.qf, { btn, size, num, paint, work, errText } = c, S = () => c.state(), head = title => h('div', { class: 'row rec-top mf-top' }, h('h2', { text: title }), h('span', { class: 'spacer' }), btn(t('onBack'), 'arrowLeft', c.home));
  const show = (view, x) => { const s = S(); s.view = view; s.note = null; Object.assign(s, x); paint(); }, steps = (l, more = {}) => h('ol', { class: 'wy-steps' }, l.map((k, i) => h('li', { class: 'card' }, h('i', { 'aria-hidden': 'true', text: String(i + 1) }), h('div', {}, h('h3', { text: t(k) }), h('p', { text: t(k + 'T') }), more[k] || null))));

  // ---------- copies on this PC ----------
  const pcOpen = () => show('pc', { pc: null });
  async function pcGo() {
    const s = S(), r = await work('pc', () => qf.pcLook()); if (r.gone) return; if (r.error) { s.note = { bad: true, text: () => errText(r.error) }; paint(); return; } s.pc = r.result; const x = r.result.saved; if (!x || !x.saved) { paint(); return; } c.saved(x, r.result.found);
  }
  /** What was found, in one or two sentences. Also shown on "My files". */
  const pcTold = f => [t('pcSum', { same: num(f.n.same), version: num(f.n.version), bin: num(f.n.bin), auto: num(f.n.autosave), small: num(f.n.small) }), f.traces ? t('pcTraces', { n: num(f.traces) }) : '', f.missing ? t('pcMissing', { n: num(f.missing) }) : '', f.locked ? t('pcLocked', { n: num(f.locked) }) : '', f.stopped ? t('pcStopped') : ''].filter(Boolean).join(' ');
  function pcView() {
    const x = S().pc, f = x && x.found; return [head(t('pcTitle')), h('p', { class: 'help wy-help', text: t('pcHelp') }), f && !f.count ? h('div', { class: 'warn', role: 'status' }, h('b', { text: t(f.stopped ? 'pcStopped' : 'pcNone') }), ' ', f.locked ? t('pcLocked', { n: num(f.locked) }) : '') : null, x && x.noPlace ? h('div', { class: 'warn', role: 'status', text: t('pcNoPlace', { n: num(f.count), size: size(f.bytes) }) }) : null,
      h('div', { class: 'row' }, btn(t('pcGo'), 'search', pcGo, { primary: true, big: true })), h('h3', { text: t('pcAsk') }), steps(['pcA1', 'pcA2', 'pcA3', 'pcA4'])];
  }

  // ---------- BitLocker ----------
  /** letter, id: known when the locked disk is connected. */
  const lockOpen = (letter, id) => show('lock', { lk: { letter: letter || '', id: id || '', keys: null } });
  async function keys() { const s = S(), r = await work('bitkey', () => qf.keyFind(s.lk.letter)); if (r.gone) return; if (r.error) s.note = { bad: true, text: () => errText(r.error) }; else s.lk.keys = r.result; paint(); }
  function lockView() {
    const k = S().lk, l = k.keys; return [head(t('lkTitle')), h('p', { class: 'help wy-help', text: t('lkHelp') }), k.id ? h('div', { class: 'ok-msg', text: t('keyId', { id: k.id }) }) : null,
      steps(['lk1', 'lk2', 'lk3', 'lk4', 'lk5', 'lk6'], { lk5: qf.keyFind && qf.platform === 'win32' ? h('div', {}, btn(t('keyFind'), 'search', keys), !l ? null : !l.list.length ? h('p', { class: 'help', role: 'status', text: t(l.cut ? 'keyNoneCut' : 'keyNone') }) : h('div', { class: 'mf-shelves', role: 'status' }, l.list.slice(0, 12).map((x, i) => h('button', { type: 'button', class: 'card', onclick: () => qf.keyShow(i) }, QFIcon('folder'), h('span', {}, h('b', { text: x.name }), h('span', { class: 'help', text: t('keyFit_' + x.fits) + '  ·  ' + x.place })))))) : null, lk6: btn(t('pcTitle'), 'search', pcOpen) }), h('div', { class: 'warn', text: t('lkNever') })];
  }

  // ---------- a dead disk ----------
  const TRY = ['la1', 'la2', 'la3', 'la4', 'la5'], WHAT = ['fell', 'water', 'power', 'sudden', 'unknown'];
  const labOpen = disk => show('lab', { la: { tried: [], what: '', disk: disk || '', files: '', note: '', done: null } });
  async function labSave() { const s = S(), a = s.la, shop = QFApp.shopInfo ? QFApp.shopInfo() : {}, r = await qf.labPage({ tried: a.tried, what: a.what, disk: a.disk, files: a.files, note: a.note, ticket: ((QFApp.state || {}).customer || {}).ticket || '', shop: shop.name || '', phone: shop.phone || '' }).catch(e => ({ error: e.message })); if (S() !== s || !c.alive()) return; s.note = r.error ? { bad: true, text: () => errText(r.error) } : { good: true, dir: r.dir, text: () => t('laSaved', { name: r.name }) }; paint(); }
  function labView() {
    const a = S().la, field = (k, key, rows) => { const i = h(rows ? 'textarea' : 'input', Object.assign({ oninput: e => { a[k] = e.target.value; } }, rows ? { rows: String(rows) } : { type: 'text' })); i.value = a[k]; return h('label', { class: 'wy-field' }, h('b', { text: t(key) }), i); };
    return [head(t('laTitle')), h('p', { class: 'help wy-help', text: t('laHelp') }), h('div', { class: 'err', text: t('laStop') }),
      h('ul', { class: 'wy-try' }, TRY.map(k => { const i = h('input', { type: 'checkbox', onchange: e => { a.tried = e.target.checked ? a.tried.concat(k) : a.tried.filter(x => x !== k); } }); i.checked = a.tried.includes(k); return h('li', { class: 'card' }, h('label', {}, i, h('span', {}, h('b', { text: t(k) }), h('span', { text: t(k + 'T') })))); })), h('div', { class: 'warn', text: t('laNever') }),
      h('div', { class: 'card er-part' }, h('h3', { text: t('laPage') }), h('p', { class: 'help', text: t('laPageHelp') }), h('b', { text: t('laWhat') }), h('div', { class: 'row wy-what' }, WHAT.map(k => h('button', { type: 'button', class: 'btn guide-chip' + (a.what === k ? ' on' : ''), 'aria-pressed': String(a.what === k), onclick: () => { a.what = a.what === k ? '' : k; paint(); } }, t('laW_' + k)))), field('disk', 'laDisk'), field('files', 'laFiles', 3), field('note', 'laNote', 2), h('div', { class: 'row' }, btn(t('laSave'), 'save', labSave, { primary: true })))];
  }
  return { pcOpen, pcView, pcTold, lockOpen, lockView, labOpen, labView };
};
