/* 2.8.0 - 3.0.0 Data recovery page (over the whole window): 1 disk, 2 see and choose (folders, list or pictures, preview), 3 save. Work: electron/recover. The page sends ids only. */
(function () {
  const { h } = QFApp, { t } = window.QFI18n, qf = QFApp.qf;
  if (!qf || !qf.recList) return;
  const GROUPS = ['photos', 'videos', 'documents', 'audio', 'archives', 'other'], PER = 100;
  const CHIP = { good: 'ok', part: 'warn', bad: 'problem', erased: 'problem', coded: 'none', guess: 'warn' };
  let box = null, S = null;
  const gb = b => (b >= 1e8 ? Math.round(b / 1e8) / 10 : Math.round(b / 1e7) / 100), size = b => (b >= 1e12 ? Math.round(b / 1e11) / 10 + ' TB' : b >= 1e9 ? gb(b) + ' GB' : b >= 1e6 ? Math.round(b / 1e5) / 10 + ' MB' : Math.max(1, Math.round(b / 1000)) + ' KB'), mb = b => Math.round(b / 1048576 * 10) / 10;
  const btn = (text, icon, fn, o = {}) => h('button', Object.assign({ type: 'button', class: 'btn' + (o.primary ? ' primary' : '') + (o.big ? ' big' : ''), disabled: !!o.off, onclick: fn }, o.attrs || {}), icon ? QFIcon(icon) : null, text);
  const SAME = { EPERM: 'EACCES', EROFS: 'EACCES', EBUSY: 'EACCES', ENODEV: 'noDisk', ENXIO: 'noDisk', ENOSPC: 'noSpace' }, errText = e => (SAME[e] ? errText(SAME[e]) : t('recErr_' + e) !== 'recErr_' + e ? t('recErr_' + e) : t('recErr_other', { err: e }));
  const one0 = src => ({ src: src || null, slow: false, pick: false, here: false, sys: false, res: false, saved: null });
  const fresh = () => ({ view: 'one', one: one0(), disks: null, disk: null, note: null, work: null, sum: null, filter: { group: '', state: '', q: '', sort: 'name', existing: false, folder: null, orig: false, opens: '' }, off: 0, grid: false, open: new Set(), kids: {}, thumbs: new Map(), url: null, self: null, list: null, pick: null, pv: null, deepDone: false, saved: null });

  function open() {
    if (box) return;
    if (QFApp.auto && QFApp.auto.running()) { alert(t('autoBusy')); return; }
    // the automatic tests write to the disk (speed test): on the customer's own PC that could destroy lost files
    QFApp.state.autoStartDone = true; QFApp.state.recoverOpened = true; QFApp.saveState(); if (QFApp.autorun && QFApp.autorun.state.running) QFApp.autorun.stop();
    S = fresh(); box = h('div', { class: 'qf-card-wrap rec no-print', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('recTitle') }); document.body.append(box); rest(true); paint(); look();
  }
  /** 4.0.1 the page behind cannot be reached by the keyboard while this one is open. */
  const rest = on => { for (const x of document.body.children) if (x !== box) x.inert = on; };
  async function close() { if (S.work && !confirm(t('recLeave'))) return; const b = box; freeUrl(); box = null; b.remove(); rest(false); await qf.recClose().catch(() => {}); QFApp.rerender(); }

  const freeUrl = () => { if (S && S.url) { URL.revokeObjectURL(S.url); S.url = null; } };

  // ---------- 1 disks ----------
  async function look(quiet) { const me = S; if (quiet !== true) { S.disks = null; S.note = null; paint(); } const r = await qf.recList().catch(e => ({ disks: [], error: e.message })); if (me !== S || S.work) return; S.disks = r; pickDisk(r); if (quiet !== true || S.view === 'one') paint(); }
  /** A saved deep scan of this disk or image. */
  const goOn = (x, id, name, d) => (x ? h('div', { class: 'rec-goon' }, h('span', { text: t(x.done ? 'recHaveDone' : 'recHavePart', { pct: x.pct, when: new Date(x.at).toLocaleString() }) }), btn(t(x.done ? 'recOpenScan' : 'recGoOn'), 'play', () => (x.done ? scan(id, name, 'go on', d) : auto(id, name, d, '', [])), { primary: !!(d && d.image) }), btn(t('recForget'), 'trash', async () => { if (!confirm(t('recForgetAsk'))) return; await qf.recForget(id); if (d && d.image) { S.note = null; paint(); } else look(); })) : null);
  function diskCard(d) {
    const weak = d.health === 'weak', locked = d.letters.some(l => l.locked);
    return h('div', { class: 'card rec-disk' }, h('div', { class: 'rec-disk-head' }, h('b', { text: d.model }), h('span', { text: size(d.size) + (d.letters.length ? ' · ' + d.letters.map(l => l.letter + (l.label ? ' ' + l.label : '')).join(', ') : '') }), h('span', { class: 'spacer' }), h('span', { class: 'deep-chip ' + (weak ? 'problem' : d.health === 'ok' ? 'ok' : 'none'), text: t('recHealth_' + d.health) })),
      d.system ? h('div', { class: 'warn' }, h('b', { text: t('recSystem') + '. ' }), t('recSystemWarn')) : null, weak ? h('div', { class: 'warn', text: t('recWeakWarn') }) : null, d.ssd ? h('p', { class: 'help', text: t('recSsd') }) : null, locked ? h('p', { class: 'help', text: t('recLocked') }) : null,
      weak ? null : goOn(d.session, d.id, d.model, d),
      h('div', { class: 'row rec-do' }, btn(t('ra1'), 'search', () => { const x = srcOf(d); ask(x.id, x.name, x.d); }, { primary: true, big: true })),
      h('details', { class: 'bo-more ra-special' }, h('summary', { text: t('raSpecial') }), h('p', { class: 'help', text: t('raSpecialHelp') }), h('div', { class: 'row rec-do' }, weak ? null : btn(t('recScan'), 'play', () => scan(d.id, d.model, false, d)), btn(t('recCopy'), 'save', () => copy(d)),
        weak ? null : d.letters.filter(l => l.id).map(l => btn(t('recUnlocked', { l: l.letter }), 'search', () => ask(l.id, d.model + ' ' + l.letter, d)))),
      weak || !(d.shadows || []).length ? null : h('div', { class: 'rec-old' }, h('p', { class: 'help', text: t('recOlderHelp') }), h('div', { class: 'row' }, d.shadows.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8).map(x => btn(`${x.letter} ${x.date}`, 'restart', () => scan(x.id, `${d.model} ${x.letter} ${x.date}`, false, Object.assign({}, d, { older: true })))))),
      h('p', { class: 'help small', text: t('recCopyHelp', { gb: Math.ceil(d.size / 1e9) }) })));
  }
  function disksView() {
    const r = S.disks;
    return [h('div', { class: 'row rec-top' }, h('h2', { text: t('onMore') }), h('span', { class: 'spacer' }), btn(t('onBack'), 'arrowLeft', () => { S.view = 'one'; S.note = null; paint(); }, { primary: true }), btn(t('recOpenImage'), 'folder', image), btn(t('recRefresh'), 'restart', look, { off: !r })),
      S.self ? h('div', { class: 'card' }, h('h3', { text: t(S.self.ok ? 'recSelfOk' : 'recSelfBad') }), h('ul', {}, S.self.log.map(l => h('li', { text: (l.ok ? '✓ ' : '✗ ') + l.name + ': ' + l.text }))), S.self.file ? h('p', { class: 'help', text: t('recSelfFile', { name: S.self.file }) }) : null, S.self.dir ? btn(t('recOpenFolder'), 'folder', () => qf.recShow(S.self.dir)) : null) : null,
      !r ? h('p', { class: 'help', role: 'status', text: t('recLooking') }) : r.na === 'admin' ? h('div', { class: 'warn', text: t('recNeedAdmin') }) : r.imagesOnly ? h('div', { class: 'warn', text: t('recMacOnly') }) : r.error ? h('div', { class: 'err', text: errText(r.error) }) : r.disks.length ? h('div', { class: 'rec-disks' }, r.disks.map(diskCard)) : h('p', { class: 'help', text: t('recNoDisks') }),
      h('p', { class: 'help', text: t('recMacHint') }),
      h('div', { class: 'card rec-self' }, h('p', {}, h('b', { text: t('recFix') }), h('br'), t('recFixHelp')), btn(t('recFixOpen'), 'settings', async () => { S.fix = await qf.recFixState(); S.fixDone = null; S.note = null; S.view = 'fix'; paint(); })),
      qf.driveTest ? h('div', { class: 'card rec-self' }, h('p', {}, h('b', { text: t('ckTitle') }), h('br'), t('ckHelp')), btn(t('ckOpen'), 'search', checkOpen)) : null,
      qf.raidFind ? h('div', { class: 'card rec-self' }, h('p', {}, h('b', { text: t('rsTitle') }), h('br'), t('rsHelp')), btn(t('rsOpen'), 'search', () => { S.raid = null; S.raidImg = []; S.note = null; S.view = 'raid'; paint(); })) : null,
      qf.cableList ? h('div', { class: 'card rec-self' }, h('p', {}, h('b', { text: t('cbTitle') }), h('br'), t('cbHelp')), btn(t('cbOpen'), 'search', cableLook)) : null,
      qf.phoneFind ? h('div', { class: 'card rec-self' }, h('p', {}, h('b', { text: t('phTitle') }), h('br'), t('phHelp')), btn(t('phOpen'), 'search', () => { S.phWhat = 'phone'; S.phones = null; phoneLook(); })) : null,
      qf.phoneImage ? h('div', { class: 'card rec-self' }, h('p', {}, h('b', { text: t('bkTitle') }), h('br'), t('bkHelp')), btn(t('bkOpen'), 'search', () => { S.phWhat = 'backup'; S.phones = null; phoneLook(); })) : null,
      qf.platform === 'win32' && r && !r.na ? h('div', { class: 'card rec-self' }, h('p', { text: t('recSelfHelp') }), btn(t('recSelf'), 'check', self)) : null];
  }
  async function self() { const r = await work('self', () => qf.recSelfTest()); if (r.gone) return; if (r.error) S.note = { bad: true, text: () => errText(r.error) }; else S.self = r.result; paint(); look(); }
  async function image() { const i = await qf.recImage().catch(() => null); if (!i) return; ask(i.id, i.name, { image: true, size: i.size || 0, session: i.session || null }); }

  // ---------- 3.7.0 one button ----------
  /** Every way to a disk, an image or a NAS ends at the round button. */
  function ask(id, name, d) { S.one = one0({ id, name, d: d || {}, disk: d && d.n != null ? 'disk:' + d.n : null }); watch(); S.sum = S.autoRes = null; S.note = null; S.view = 'one'; paint(); }
  /** 4.0.2 what the round button reads: the disk, or its unlocked BitLocker partition (the disk itself is unreadable then). */
  const srcOf = d => { const v = (d.letters || []).filter(l => l.id).sort((a, b) => b.size - a.size)[0]; return v ? { id: v.id, name: d.model + ' ' + v.letter, disk: d.id, d: Object.assign({}, d, { session: v.session || null, size: v.size, unlocked: v.letter }) } : { id: d.id, name: d.model, disk: d.id, d }; };
  /** Windows is asked every few seconds whether a disk came or went, as long as the start page is open. */
  let watching = 0; function watch() { clearTimeout(watching); const me = S; if (!qf.recWhich || qf.platform !== 'win32') return; watching = setTimeout(async () => { if (me !== S || !box) return; if (S.view === 'one' && !S.work && !S.one.res) { const k = await qf.recWhich().catch(() => null); if (me !== S || !box) return; if (k !== null && S.disks && S.disks.key != null && k !== S.disks.key && !S.work && !S.one.res && S.view === 'one') await look(true); } if (me === S && box) watch(); }, 3000); }
  const seen = new Set(), keyOf = d => [d.n, d.model, d.size].join('|');
  /** The disk that was just connected, else a USB disk, else any disk that is not the one of Windows or the stick with this app. */
  function pickDisk(r) {
    const o = S.one; if (!r || !r.disks) return; const l = r.disks.filter(d => !d.system && !d.app), now = l.find(d => o.src && d.id === o.src.disk && d.model === o.src.d.model), fresh1 = l.filter(d => seen.size && !seen.has(keyOf(d))); const had = seen.size; seen.clear(); if (had || r.disks.length) seen.add('started'); r.disks.forEach(d => seen.add(keyOf(d))); if (o.res || (o.src && o.src.d.image)) return;
    const d = now && !fresh1.length ? now : fresh1[0] || now || l.find(x => x.usb) || l[0]; o.src = d ? srcOf(d) : null; if (!o.pick) watch();
  }
  const LNK = { recBack: 'arrowLeft', onMore: 'grid', recOpenImage: 'file', onOther: 'save', keyFind: 'search', onAnyway: 'play', onNotSlow: 'check', onSlow: 'alert', onAnew: 'restart', onNext: 'userNext', onSee: 'folder', raGoOn: 'play', recStopping: 'stop', recStop: 'stop', onStopShow: 'stop', raSkip: 'skip' };   // 4.1.1 the owner's choice "White buttons": every small button has a picture
  const lnk = (key, fn) => h('button', { type: 'button', class: 'one-lnk', onclick: fn }, QFIcon(LNK[key]), h('span', { text: t(key) })), big = (text, fn, cls) => h('button', { type: 'button', class: 'one-o ' + (cls || ''), disabled: !fn, onclick: fn }, text), say = (text, cls) => (text ? h('p', { class: cls || 'one-q', text }) : null), tickBox = (on, text, fn) => { const i = h('input', { type: 'checkbox', onchange: e => fn(e.target.checked) }); i.checked = on; return h('label', { class: 'one-tick' }, i, h('span', { text })); };
  const num = x => Number(x || 0).toLocaleString('en-US'), t1 = (k, n, v) => { const x = t(k, Object.assign({ n: num(n) }, v)); return n === 1 ? x.replace(/\bcopies\b/, 'copy').replace(/\bfiles\b/, 'file').replace(/\bwere\b/, 'was').replace(/^1 of them are\b/, '1 of them is').replace(/\bfile are\b/, 'file is').replace(/^are\b/, 'is') : x; };
  /** 4.1.1 the disks that may be used for saving are named before the button is pressed. */
  async function places(o, id) { if (!qf.recPlaces) return; const r = await qf.recPlaces(id).catch(() => null); if (!box || S.one !== o || S.work) return; const was = JSON.stringify(o.places); o.places = r && r.result ? r.result.places : null; if (JSON.stringify(o.places) !== was) paint(); }
  const placeText = o => (o.places && o.places.length ? t('onPlaces', { list: o.places.slice(0, 4).map(p => `${p.letter}${p.label ? ' ' + p.label : ''} (${size(p.free)})`).join(', ') }) : '');
  async function choose() { const o = S.one, r = await qf.recChoose({ here: o.here, sys: o.sys }); if (!box) return; if (r.result) S.sum = Object.assign({}, r.result, { auto: S.sum && S.sum.auto, source: S.sum && S.sum.source }); paint(); places(o); }
  async function seeFiles() { S.view = 'files'; S.off = 0; S.filter.existing = S.one.here; S.grid = false; await branch(null); await load(); }
  async function oneSave() {
    const r = await work('save', () => qf.recSave(true)); if (r && r.gone) return; if (!r) { paint(); return; } if (r.error) { const o = S.one; S.note = { bad: true, text: () => errText(r.error) + (/^(sameDisk|noSpace|noPlace|unknown)$/.test(r.error) && placeText(o) ? ' ' + placeText(o) : '') }; paint(); places(o); return; } S.one.saved = r.result; logSaved(r.result); paint();
  }
  function startView() {
    const o = S.one, r = S.disks, x = o.src, d = x && x.d, go = () => auto(x.id, x.name, d, o.slow || d.health === 'weak' ? 'failing' : 'unsure', []);
    if (o.pick) return [h('h2', { text: t('onWhich') }), h('div', { class: 'one-list' }, ((r && r.disks) || []).map(q => h('button', { type: 'button', onclick: () => { S.one = one0(srcOf(q)); S.sum = S.autoRes = null; S.note = null; paint(); watch(); } }, QFIcon('save'), h('span', {}, h('b', { text: q.model }), h('span', { text: [size(q.size), q.letters.map(l => l.letter + (l.label ? ' ' + l.label : '')).join(', '), q.system ? t('onOwn') : '', q.app ? t('onStick') : '', q.health === 'weak' ? t('recHealth_weak') : ''].filter(Boolean).join('  ·  ') })))), h('button', { type: 'button', onclick: image }, QFIcon('folder'), h('span', {}, h('b', { text: t('recOpenImage') }), h('span', { text: t('onImage') })))), lnk('back', () => { o.pick = false; paint(); })];
    if (!x) { if (!r) return [h('h2', { text: t('recLooking') }), big('…', null)]; if (r.na === 'admin') return [h('h2', { text: t('onAdmin') }), big(t('restartAsAdmin'), async () => { if (!(await qf.restartAsAdmin().catch(() => false))) alert(t('restartAdminFailed')); }), lnk('recOpenImage', image)]; if (r.imagesOnly) return [h('h2', { text: t('onMac') }), big(t('recOpenImage'), image), say(t('recMacOnly'))]; return [h('h2', { text: t('onConnect') }), big(t('recRefresh'), () => look()), say(r.error ? errText(r.error) : t('onConnectHelp')), r.disks.length ? lnk('onOther', () => { o.pick = true; paint(); }) : lnk('recOpenImage', image)]; }
    const weak = d.health === 'weak', copyFirst = !d.image && (weak || o.slow), ses = d.session, part = ses && !ses.done && !copyFirst, locked = (d.letters || []).filter(l => l.locked && !l.id);
    if (locked.length && !d.unlocked && !(d.opened || []).length && !d.image && !(d.letters || []).some(l => !l.locked && l.fs && l.size > locked[0].size)) return [h('h2', { text: t('onLocked', { d: x.name }) }), big(t('recRefresh'), () => look()), say(t('onLockedHelp'), 'one-warn'), ...keyView(o, locked[0].letter), h('div', { class: 'one-links' }, lnk('keyFind', () => keySearch(o, locked[0].letter)), lnk('onOther', () => { o.pick = true; paint(); }), lnk('onAnyway', go))];
    if (!d.image && o.askedPlaces !== x.id) { o.askedPlaces = x.id; setTimeout(() => places(o, x.id), 0); }
    return [h('h2', { text: t(d.image ? 'onOpen' : 'onReady', { d: x.name }) }), say([d.size ? size(d.size) : '', (d.letters || []).map(l => l.letter + (l.label ? ' ' + l.label : '')).join(', ')].filter(Boolean).join('  ·  ')), big(t(copyFirst ? 'onGetCopy' : part ? 'onGoOn' : 'onGet'), go),
      weak ? say(t('onWeak'), 'one-warn') : null, copyFirst ? say(t('raNeed', { gb: Math.ceil((d.size || 0) / 1e9) }) + ' ' + t('raClick')) : null, d.system ? say(t('recSystem') + '. ' + t('recSystemWarn'), 'one-warn') : null, o.places && !o.places.length && !d.image ? say(t('onNeedPlace'), 'one-warn') : null, locked.length ? say(t('recLocked'), 'one-warn') : null, part ? say(t('recHavePart', { pct: ses.pct, when: new Date(ses.at).toLocaleString() })) : null,
      h('div', { class: 'one-links' }, d.image ? lnk('onOther', () => { S = Object.assign(fresh(), { disks: S.disks }); S.one.pick = !!(S.disks && S.disks.disks && S.disks.disks.length); paint(); look(); }) : lnk('onOther', () => { o.pick = true; paint(); }), d.image || weak ? null : lnk(o.slow ? 'onNotSlow' : 'onSlow', () => { o.slow = !o.slow; paint(); }), ses ? lnk('onAnew', async () => { if (!confirm(t('recForgetAsk'))) return; await qf.recForget(x.id); d.session = null; paint(); }) : null)];
  }
  // ---------- 4.1.0 where is the BitLocker key? Only the place is shown, never the key ----------
  async function keyId(o, l) { if (o.keyId !== undefined) return; o.keyId = null; const r = await qf.keyInfo(l).catch(() => null); if (r && r.result && r.result.length && S && S.one === o && box) { o.keyId = r.result.join(', '); paint(); } }
  async function keySearch(o, l) { const r = await work('bitkey', () => qf.keyFind(l)); if (r.gone) return; if (r.error) S.note = { bad: true, text: () => errText(r.error) }; else o.keys = r.result; paint(); }
  function keyView(o, l) {
    if (qf.keyInfo) keyId(o, l); const k = o.keys; return [o.keyId ? say(t('keyId', { id: o.keyId })) : null, !k ? null : !k.list.length ? say(t(k.cut ? 'keyNoneCut' : 'keyNone')) : h('div', { class: 'one-list' }, h('p', { class: 'one-q', text: t('keyFound') }), k.list.slice(0, 12).map((x, i) => h('button', { type: 'button', onclick: () => qf.keyShow(i) }, QFIcon('folder'), h('span', {}, h('b', { text: x.name }), h('span', { text: t('keyFit_' + x.fits) + '  ·  ' + x.place })))))].filter(Boolean);
  }
  // ---------- 4.1.0 a disk that clicks, is silent or disconnects ----------
  const SOUND = ['click', 'silent', 'beep', 'normal'];
  async function checkOpen() { S.ck = { sound: '', list: null, res: null }; S.note = null; S.view = 'check'; paint(); }
  async function checkList() { const me = S; S.ck.list = null; S.ck.res = null; S.ck.looking = true; paint(); const r = await qf.driveList(); if (me !== S || !box || !S.ck) return; S.ck.looking = false; if (r.error) S.note = { bad: true, text: () => errText(r.error) }; else S.ck.list = r.result; paint(); }
  async function checkRun(n) { const r = await work('touch', () => qf.driveTest(S.ck.sound, n)); if (r.gone) return; if (r.error) S.note = { bad: true, text: () => errText(r.error) }; else S.ck.res = Object.assign({ n }, r.result); paint(); }
  function checkView() {
    const c = S.ck, r = c.res, top = topRow(t('ckTitle'), btn(t('recFixBack'), 'arrowLeft', toDisks)), steps = (l, first) => h('ol', { class: 'ck-steps' }, l.map(k => h('li', { text: t(k) }))); if (!c.sound) return [top, h('p', { text: t('ckAsk') }), h('div', { class: 'ra-whats' }, SOUND.map(s => h('button', { type: 'button', class: 'card ck-sound', onclick: () => { c.sound = s; paint(); } }, h('b', { text: t('ckS_' + s) }), h('span', { class: 'help', text: t('ckS_' + s + 'Help') }))))];
    const all = { click: ['ckOff', 'ckClick1', 'ckClick2', 'ckNever'], silent: ['ckSilent1', 'ckSilent2', 'ckSilent3', 'ckNever'], beep: ['ckOff', 'ckBeep1', 'ckNever'], normal: ['ckNormal1', 'ckNormal2', 'ckNormal3'] }[c.sound];
    return [top, h('div', { class: 'card rec-fix' }, h('h3', { text: t('ckS_' + c.sound) }), steps(all), h('div', { class: 'row' }, btn(t(c.list ? 'recRefresh' : 'ckLook'), 'search', checkList, { primary: !c.list, big: true, off: !!c.looking }), btn(t('ckAgain'), 'arrowLeft', () => { S.ck = { sound: '' }; paint(); }))), c.looking ? h('p', { class: 'help', text: t('recLooking') }) : null,
      c.list && !r ? h('div', { class: 'card rec-fix' }, h('h3', { text: t('ckWhich') }), h('div', { class: 'row' }, c.list.filter(d => !d.system).map(d => btn(`${d.model} (${d.size ? size(d.size) : t('ckNoSize')})`, 'save', () => checkRun(d.n))), btn(t('ckMissing'), 'x', () => checkRun(null)))) : null,
      r ? h('div', { class: 'card rec-fix ck-answer ' + r.answer, role: 'status' }, h('h3', { text: t('ckA_' + r.answer) }), h('p', { text: t('ckA_' + r.answer + 'Help') }), h('p', { class: 'help', text: [r.seen ? t('ckSeen') : t('ckNotSeen'), r.seen && !r.size ? t('ckNoSizeHelp') : '', r.health === 'weak' ? t('ckSmart') : '', r.hang ? t('ckHang') : '', r.touch && r.touch.reads ? t('ckReads', { n: r.touch.reads, bad: r.touch.bad, slow: r.touch.slow }) : ''].filter(Boolean).join(' ') }), /^(copy|fine)$/.test(r.answer) && r.n != null ? h('div', { class: 'row' }, btn(t(r.answer === 'copy' ? 'onGetCopy' : 'onGet'), 'save', async () => { const l = await work('list', () => qf.recList()); if (l.gone) return; S.disks = l; const d = ((l && l.disks) || []).find(q => q.n === r.n); if (!d) { S.note = { bad: true, text: () => errText('noDisk') }; paint(); return; } S = Object.assign(fresh(), { disks: l }); S.one = one0(srcOf(d)); S.one.slow = r.answer === 'copy'; paint(); }, { primary: true, big: true })) : null) : null];
  }
  function doneView() {
    const o = S.one, s = S.sum, c = s.one || {}, x = o.saved, sel = s.selected.n, found = (c.good || 0) + (c.look || 0) + (c.part || 0) + (c.copies || 0), g = c.groups || {}, left = ((s.auto && s.auto.steps) || []).filter(q => q.state === 'skipped' || q.state === 'failed');
    if (x) return [h('h2', { text: t1('onSaved', x.saved) }), big(t('recOpenFolder'), () => qf.recShow(x.dir), 'k'), x.look ? say(t1('onLook', x.look)) : null, x.copies ? say(t1('onCopiesSaved', x.copies).replace(/^1 other copy are/, '1 other copy is')) : null, x.full ? say(t('recFull'), 'one-warn') : null, x.failed ? say(t('recSavedFailed', { n: num(x.failed) }), 'one-warn') : null, x.stopped ? say(t('onSaveStopped'), 'one-warn') : null, h('div', { class: 'one-links' }, lnk('onNext', next), lnk('onSee', seeFiles))];
    if (S.note && S.note.auto) return [h('h2', { text: t('onWeakNow') }), big(t('onGetCopy'), () => auto(S.last.id, S.last.name, S.last.d, 'failing', [])), say(t('raWeakNow')), say(t('raNeed', { gb: Math.ceil(((S.last.d || {}).size || 0) / 1e9) })), found ? lnk('onSee', seeFiles) : null];
    const shut = !found && !c.here && s.vols.some(v => v.type === 'BitLocker'); return [h('h2', { text: found ? t1('onFound', found) : t(shut ? 'onShut' : 'onNoneFound') }), found ? say(GROUPS.filter(k => g[k]).map(k => `${num(g[k])} ${t('recG_' + k)}`).join('  ·  ')) : null, sel && o.places && !o.places.length ? big(t('onPlaceAgain'), () => places(o)) : sel ? big(t1('onSave', sel), oneSave) : big(t('onNext'), next), sel ? say(o.places && !o.places.length ? t('onNoPlace', { size: size(s.selected.bytes) }) : placeText(o) || t('onSaveTo', { size: size(s.selected.bytes) }), o.places && !o.places.length ? 'one-warn' : '') : say(t(c.here ? 'onNoneHere' : shut ? 'onLockedHelp' : 'onNoneHelp')),
      found ? h('div', { class: 'one-num' }, h('span', {}, h('b', { text: num(c.good) }), ' ', t1('onGood', c.good)), c.look ? h('span', {}, h('b', { text: num(c.look) }), ' ', t1('onCheck', c.look)) : null, c.part ? h('span', {}, h('b', { text: num(c.part) }), ' ', t('onPart')) : null, c.copies ? h('span', {}, h('b', { text: num(c.copies) }), ' ', t1('onCopies', c.copies)) : null, c.bad ? h('span', {}, h('b', { text: num(c.bad) }), ' ', t1('onBad', c.bad)) : null) : null,
      h('div', { class: 'one-links' }, sel ? lnk('onSee', seeFiles) : null, left.length ? lnk('raGoOn', () => auto(S.disk.id, S.disk.name, S.disk.d, '', [])) : null, sel ? lnk('onNext', next) : null),
      h('div', { class: 'one-more' }, c.here ? tickBox(o.here, t1('onHere', c.here, { size: size(c.hereBytes) }), v => { o.here = v; choose(); }) : null, c.sys ? tickBox(o.sys, t1('onSys', c.sys), v => { o.sys = v; choose(); }) : null),
      s.ransom ? say(t('onVirus'), 'one-warn') : null, s.trim ? say(t('recTrim'), 'one-warn') : null, s.vols.some(v => v.type === 'BitLocker') ? say(t('recBitlocker'), 'one-warn') : null, left.length ? say(t('raNotAll', { list: left.map(q => t('raS_' + q.id)).join(', ') }), 'one-warn') : null];
  }
  async function next() { await qf.recClose().catch(() => {}); S = fresh(); paint(); look(); }
  const WEIGHT = { copy: 45, list: 3, deep: 40, opens: 10, copies: 3, small: 2 };
  /** One number for the whole work. */
  function overall(w) { if (!w.auto) return w.pct == null ? null : w.pct; const all = w.auto.reduce((a, x) => a + WEIGHT[x.id], 0); let n = 0; for (const x of w.auto) n += x.state === 'run' ? WEIGHT[x.id] * Math.min(100, w.pct || 0) / 100 : x.state === 'wait' ? 0 : WEIGHT[x.id]; return Math.min(99, Math.floor(n / all * 100)); }
  function oneWork() {
    const w = S.work, o = overall(w), p = w.seen = o == null ? (w.seen == null ? null : w.seen) : Math.max(o, w.seen || 0), away = w.phase === 'away', run = (w.auto || []).find(x => x.state === 'run');
    return [h('h2', { text: t(away ? 'recPhase_away' : w.phase === 'save' ? 'recPhase_save' : run && run.id === 'copy' ? 'onCopying' : 'onWorking') }), h('div', { class: 'one-o w' + (p == null ? ' spin' : ''), style: `--p:${p || 0}`, role: 'progressbar', 'aria-valuenow': p == null ? null : String(p), 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('b', { text: p == null ? '…' : p + '%' })),
      away ? say(t('raAway', { secs: w.secs || 0 }), 'one-warn') : say([w.stopping || w.skipping ? t('raFinishing') : t('recPhase_' + w.phase, { pass: w.pass || 1 }), w.found ? t('recFound', { n: num(w.found) }) : '', w.etaSec ? t('deepEta', { min: Math.max(1, Math.round(w.etaSec / 60)) }) : ''].filter(Boolean).join('  ·  ')), w.hang >= 10 ? say(t('raHang', { secs: w.hang }), 'one-warn') : null, w.trim ? say(t('onTrim'), 'one-warn') : null, w.phase === 'save' || away ? null : say(t('onLeave')), w.map ? diskMap(w.map) : null,
      h('div', { class: 'one-links' }, lnk(w.stopping ? 'recStopping' : w.phase === 'save' ? 'recStop' : 'onStopShow', () => { if (w.stopping) return; w.stopping = true; qf.recStop(); paintWork(); }), w.auto && !w.stopping && !w.skipping ? lnk('raSkip', () => { w.skipping = true; qf.recSkip(); paintWork(); }) : null)];
  }
  function oneView() { const n = S.note; return [h('div', { class: 'one-bar' }, lnk('recBack', close), h('span', { class: 'spacer' }), S.work ? null : lnk('onMore', () => { S.view = 'disks'; S.note = null; paint(); })), h('div', { class: 'one-m' + (!S.work && ((S.one.res && S.sum && !S.one.saved) || (!S.one.res && S.one.src && (S.one.slow || S.one.src.d.health === 'weak' || S.one.src.d.system))) ? ' res' : '') }, n && !n.auto && !S.work ? h('p', { class: 'one-warn', role: 'status', text: n.text() }) : null, ...(S.work ? oneWork() : S.one.res && S.sum ? doneView() : startView()).filter(Boolean))]; }
  async function auto(id, name, d, what, want) {
    S.disk = { id, name, d }; S.last = { id, name, d, what, want }; const r = await work('auto', () => qf.recAuto(id, what, want)); if (r && r.gone) return; if (!r) { paint(); return; }
    if (r.error) { if (r.error !== 'stop') S.note = { bad: true, text: () => errText(r.error) }; S.view = 'one'; paint(); return; }
    const x = r.result; freeUrl(); S.sum = x; S.autoRes = x.auto; S.disk = { id: x.source.id, name: x.source.name || name, d: x.source.id === id ? d : { image: true, from: d } }; Object.assign(S, { view: 'one', off: 0, pick: null, pv: null, kids: {}, thumbs: new Map(), deepDone: !x.auto.steps.some(q => q.id === 'deep' && q.state !== 'done') }); Object.assign(S.filter, { folder: null, group: '', state: '', opens: '', orig: false });
    S.note = x.needCopy ? { bad: true, text: () => t('raWeakNow'), auto: 'failing' } : null; const c = x.one || {}; Object.assign(S.one, { res: true, saved: null, sys: false, here: !((c.good || 0) + (c.look || 0) + (c.part || 0) + (c.copies || 0)) && c.here > 0 }); S.one.src = { id: S.disk.id, name: S.disk.name, d: S.disk.d }; await choose();
  }
  const diskMap = m => (m ? h('div', { class: 'ra-map' }, h('b', { text: t('raMap') }), h('div', { class: 'ra-cells', role: 'img', 'aria-label': t('raMap') }, [...m].map(c => h('i', { class: 'm' + c }))), h('div', { class: 'ra-legend' }, ['1', '0', '2', '3'].map(c => h('span', {}, h('i', { class: 'm' + c }), t('raMap' + c))))) : null);
  /** Result of the one-button run on top of the file list. */
  function resultView(s) {
    const x = S.autoRes; if (!x) return null; const o = s.opens || {}, all = Object.values(s.groups).reduce((a, b) => a + b, 0), yes = o.yes || 0, no = o.no || 0, small = s.states.small || 0, left = x.steps.filter(q => q.state === 'skipped' || q.state === 'failed'), num = (n, k, c) => h('div', { class: 'ra-num ' + c }, h('b', { text: String(n) }), h('span', { text: t('raR_' + k) }));
    return h('div', { class: 'card ra-result' }, h('div', { class: 'ra-nums' }, num(yes, 'yes', 'ok'), num(Math.max(0, all - yes - no), 'maybe', ''), num(no, 'no', no ? 'bad' : ''), small ? num(small, 'small', '') : null), left.length ? h('div', { class: 'warn' }, t('raNotAll', { list: left.map(q => t('raS_' + q.id)).join(', ') }), ' ', btn(t('raGoOn'), 'play', () => auto(S.disk.id, S.disk.name, S.disk.d, '', (S.last || {}).want || []))) : null,
      x.copy && x.copy.badBytes ? h('p', { class: 'help', text: t('raCopyBad', { mb: mb(x.copy.badBytes) }) }) : null, x.copy ? diskMap(x.copy.map) : null, small ? h('p', { class: 'help', text: t('raSmallHelp') }) : null, S.disk.d && (S.disk.d.shadows || []).length ? h('p', { class: 'help', text: t('raOlder') }) : null,
      h('div', { class: 'row' }, btn(t('raTick'), 'check', () => tick({ filter: Object.assign({}, S.filter, { opens: 'yes', state: '' }), on: true }), { primary: !s.selected.n, off: !yes }), btn(t('raTickMaybe'), 'check', () => tick({ filter: Object.assign({}, S.filter, { opens: 'maybe', state: '' }), on: true }), { off: all - yes - no <= 0 }), small ? btn(t('raShowSmall'), 'search', () => { S.grid = true; refilter({ state: 'small', group: '', opens: '' }); }) : null));
  }

  // ---------- 3.9.0 disks of a NAS or RAID together ----------
  const toDisks = () => { S = Object.assign(fresh(), { disks: S.disks, view: 'disks' }); paint(); look(); }, topRow = (title, back) => h('div', { class: 'row rec-top' }, h('h2', { text: title }), h('span', { class: 'spacer' }), back);
  async function raidLook() { const img = S.raidImg, r = await work('raid', () => qf.raidFind(img.map(x => x.id))); if (r.gone) return; S.view = 'raid'; if (r.error) { S.raid = null; if (r.error !== 'stop') S.note = { bad: true, text: () => errText(r.error) }; } else S.raid = r.result; paint(); }
  async function raidUse(i, v) { const r = await qf.raidOpen(i); if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; paint(); return; } const x = r.result, d = { image: true, size: x.size, raid: true, session: x.session || null }; ask(x.id, v.name || v.kind, d); }
  function raidView() {
    const r = S.raid, line = v => [v.miss && !v.why ? h('div', { class: 'warn', text: t('rsMiss', { n: v.miss }) }) : null, v.why ? h('div', { class: 'warn', text: t('rsWhy_' + v.why, { have: v.have, need: v.need }) }) : null, v.unsure && !v.why ? h('div', { class: 'warn', text: t('rsUnsure') }) : null, v.half ? h('div', { class: 'warn', text: t('rsHalf') }) : null, v.stale || v.ignored ? h('p', { class: 'help', text: t('rsStale') }) : null, v.tried && !v.unsure && !v.why ? h('p', { class: 'help', text: t('rsTried') }) : null, v.small ? h('p', { class: 'help', text: t('rsSmall') }) : null];
    return [topRow(t('rsTitle'), btn(t('recFixBack'), 'arrowLeft', toDisks)), h('div', { class: 'card rec-fix' }, h('ol', {}, ['rsStep1', 'rsStep2', 'rsStep3'].map(k => h('li', { text: t(k) }))), h('div', { class: 'row' }, btn(t('rsLook'), 'search', raidLook, { primary: !r, big: true, off: qf.platform !== 'win32' && !S.raidImg.length }), btn(t('rsAdd'), 'folder', async () => { for (const x of await qf.raidAdd()) if (!S.raidImg.some(y => y.id === x.id)) S.raidImg.push(x); S.raid = null; paint(); }), S.raidImg.length ? btn(t('recFixClear'), 'x', () => { S.raidImg = []; S.raid = null; paint(); }) : null), S.raidImg.length ? h('ul', { class: 'rec-fixlist' }, S.raidImg.map(x => h('li', { text: x.name }))) : null, qf.platform !== 'win32' ? h('p', { class: 'help', text: t('recMacOnly') }) : null),
      r && r.weak.length ? h('div', { class: 'warn', text: t('rsWeak', { list: r.weak.join(', ') }) }) : null, r && r.failed.length ? h('div', { class: 'warn', text: t('rsFailed', { list: r.failed.join(', ') }) }) : null,
      r ? (r.volumes.length ? h('div', { class: 'rec-disks' }, r.volumes.map((v, i) => h('div', { class: 'card rec-disk rs-card' }, h('div', { class: 'rec-disk-head' }, h('b', { text: v.name || v.kind }), h('span', { text: [v.name ? v.kind : '', v.size ? size(v.size) : '', [...new Set(v.fs.map(f => f.type))].join(', ')].filter(Boolean).join(' · ') }), h('span', { class: 'spacer' }), v.need ? h('span', { class: 'deep-chip ' + (v.why ? 'problem' : v.miss ? 'warn' : 'ok'), text: t('rsHave', { have: v.have, need: v.need }) }) : null), h('p', { class: 'help', text: t('rsOn', { list: v.disks.join(', ') }) }), line(v), v.why ? null : h('div', { class: 'row rec-do' }, btn(t('ra1'), 'search', () => raidUse(i, v), { primary: !v.small, big: !v.small }))))) : h('p', { text: t('rsNone') })) : null];
  }

  // ---------- 3.9.0 a phone on the USB cable ----------
  async function cableLook() { const r = await work('cable', () => qf.cableList()); if (r.gone) return; S.view = 'cable'; S.cab = null; S.cabList = r.result || []; if (r.error) S.note = { bad: r.error !== 'stop', text: () => errText(r.error) }; paint(); }
  async function cableOpen(i) { const r = await work('cable', () => qf.cableScan(i)); if (r.gone) return; if (r.error) S.note = { bad: r.error !== 'stop', text: () => errText(r.error) }; else { S.cab = r.result; S.cabKinds = new Set(r.result.kinds.map(k => k.id)); } paint(); }
  async function cableSave() {
    const r = await work('cable', () => qf.cableCopy([...S.cabKinds])); if (r && r.gone) return; if (!r) { paint(); return; } if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; paint(); return; }
    const x = r.result, half = x.full || x.gone || x.stopped; S.note = { good: !half && !x.failed, bad: x.full || x.gone, dir: x.dir, text: () => [t('phSaved', { n: x.saved, size: size(x.bytes) }), x.had ? t('cbHad', { n: x.had }) : '', x.failed ? t('cbFailed', { n: x.failed }) : '', x.full ? t('recFull') : '', x.gone ? t('cbGone') : '', x.stopped ? t('cbStopped') : ''].filter(Boolean).join(' ') };
    if (x.saved) { (QFApp.state.recovery = QFApp.state.recovery || []).push({ at: new Date().toISOString(), cable: true, saved: x.saved, bytes: x.bytes }); QFApp.saveState(); } paint();
  }
  function cableView() {
    const c = S.cab; if (c) return [topRow(`${t('cbInside')}: ${c.name}`, btn(t('cbBack'), 'arrowLeft', cableLook)), c.bad ? h('div', { class: 'warn', text: t('cbBad', { n: c.bad }) }) : null, c.kinds.length ? h('div', { class: 'card rec-pick' }, c.kinds.map(k => { const i = h('input', { type: 'checkbox', onchange: e => { if (e.target.checked) S.cabKinds.add(k.id); else S.cabKinds.delete(k.id); paint(); } }); i.checked = S.cabKinds.has(k.id); return h('label', { class: 'check-line' }, i, ' ', h('b', { text: t('cbK_' + k.id) }), h('span', { class: 'help', text: t('phFiles', { n: k.n, size: size(k.bytes) }) })); })) : h('p', { text: t('cbEmpty') }), h('p', { class: 'help', text: t('cbNotHere') }), h('div', { class: 'rec-foot' }, h('span', { class: 'help', text: t('cbAgain') }), h('span', { class: 'spacer' }), btn(t('phSave'), 'save', cableSave, { primary: true, big: true, off: !S.cabKinds.size }))];
    const l = S.cabList || []; return [topRow(t('cbTitle'), btn(t('recFixBack'), 'arrowLeft', toDisks)), h('p', { class: 'help', text: t('cbHelp') }), h('div', { class: 'card rec-fix' }, h('ol', {}, ['cbStep1', 'cbStep2', 'cbStep3'].map(k => h('li', { text: t(k) }))), h('div', { class: 'row' }, btn(t('recRefresh'), 'restart', cableLook, { primary: !l.some(p => p.ready) }))), l.length ? h('div', { class: 'rec-disks' }, l.map((p, i) => h('div', { class: 'card rec-disk ph-card' }, h('div', { class: 'rec-disk-head' }, h('b', { text: p.name }), h('span', { class: 'spacer' }), p.ready ? null : h('span', { class: 'deep-chip warn', text: t('cbLocked') })), p.ready ? h('div', { class: 'row rec-do' }, btn(t('cbRead'), 'folder', () => cableOpen(i), { primary: true })) : h('p', { class: 'help', text: t('cbLockedHelp') })))) : h('p', { text: t('cbNone') }), h('p', { class: 'help', text: t('cbDeleted') })];
  }

  // ---------- 3.6.0 phone backups on this PC ----------
  async function phoneLook(how) {
    const r = await work('phone', () => (how === undefined ? qf.phoneFind(S.phWhat) : qf.phoneChoose(how, S.phWhat))); if (r && r.gone) return; S.view = 'phone'; if (!r) { paint(); return; } S.ph = null; if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; if (!S.phones) S.phones = []; } else S.phones = r.result; S.phAsk = null; paint();
  }
  async function phoneOpen(i, password) {
    const r = await work('phone', () => qf.phoneOpen(i, password)); if (r.gone) return; if (r.error) { S.phAsk = /^(password|needPassword)$/.test(r.error) ? i : null; S.note = r.error === 'needPassword' ? null : { bad: r.error !== 'stop', text: () => errText(r.error) }; paint(); const f = box.querySelector('.ph-pass input'); if (f) f.focus(); return; }
    S.phAsk = null; S.ph = r.result; S.phKinds = new Set(r.result.kinds.map(k => k.id)); S.phEvery = false; paint();
  }
  async function phoneSave() {
    const r = await work('phone', () => qf.phoneSave([...S.phKinds], S.phEvery)); if (r && r.gone) return; if (!r) { paint(); return; } if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; paint(); return; }
    const x = r.result; S.note = { good: !x.full, bad: x.full, dir: x.dir, text: () => [t('phSaved', { n: x.saved, size: size(x.bytes) }), x.texts ? t('phSavedTexts', { n: x.texts }) : '', x.people ? t('phSavedPeople', { n: x.people }) : '', x.gonePeople ? t('phGonePeople', { n: x.gonePeople }) : '', x.joined ? t('bkJoined', { n: x.joined }) : '', x.failed ? t('phSavedFailed', { n: x.failed }) : '', x.full ? t('recFull') : '', x.stopped ? t('recWasStopped') : ''].filter(Boolean).join(' ') };
    if (x.saved || x.texts || x.people) { (QFApp.state.recovery = QFApp.state.recovery || []).push({ at: new Date().toISOString(), phone: S.phWhat !== 'backup', backup: S.phWhat === 'backup', saved: x.saved, texts: x.texts }); QFApp.saveState(); } paint();
  }
  function phonePass(i) {
    const f = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', 'aria-label': t('phPass') }), go = () => { const v = f.value; f.value = ''; if (v) phoneOpen(i, v); }; f.onkeydown = e => { if (e.key === 'Enter') go(); }; const see = h('input', { type: 'checkbox', onchange: e => { f.type = e.target.checked ? 'text' : 'password'; } });
    return h('div', { class: 'ph-pass' }, h('p', { class: 'help', text: t('phPassHelp') }), h('div', { class: 'row' }, h('label', {}, h('b', { text: t('phPass') }), ' ', f), h('label', { class: 'check-line' }, see, t('phShow')), btn(t('phUnlock'), 'shield', go, { primary: true })));
  }
  function phoneView() {
    const bk = S.phWhat === 'backup';
    const head = (title, back) => h('div', { class: 'row rec-top' }, h('h2', { text: title }), h('span', { class: 'spacer' }), back);
    if (S.ph) {
      const p = S.ph, c = p.card, line = k => [k.bytes || (k.n && k.id !== 'contacts') ? t('phFiles', { n: k.n, size: size(k.bytes) }) : '', k.id === 'contacts' ? t('phPeople', { n: k.n }) : '', k.texts ? t('phTexts', { n: k.texts }) : '', k.gone ? t('phGone', { n: k.gone }) : ''].filter(Boolean).join(' · ');
      return [head(`${t('phInside')}: ${c.name}`, btn(t('phBack'), 'arrowLeft', async () => { await qf.phoneClose(); S.ph = null; S.note = null; paint(); })), p.cut ? h('div', { class: 'warn', text: t('phCut') }) : null, p.bad.length ? h('div', { class: 'warn', text: t('phBad', { list: p.bad.map(k => t('phK_' + k)).join(', ') }) }) : null, p.lost ? h('div', { class: 'warn', text: t('phLost', { n: p.lost }) }) : null,
        p.kinds.length ? h('div', { class: 'card rec-pick' }, p.kinds.map(k => { const i = h('input', { type: 'checkbox', onchange: e => { if (e.target.checked) S.phKinds.add(k.id); else S.phKinds.delete(k.id); paint(); } }); i.checked = S.phKinds.has(k.id); return h('label', { class: 'check-line' }, i, ' ', h('b', { text: t((bk ? 'recG_' : 'phK_') + k.id) }), h('span', { class: 'help', text: line(k) })); })) : h('p', { text: t('phNothing') }),
        p.kinds.some(k => k.gone) ? h('p', { class: 'help', text: t('phGoneHelp') }) : null, p.badZips ? h('div', { class: 'warn', text: t('bkBadZip', { n: p.badZips }) }) : null, bk && p.versions > p.total ? (() => { const i = h('input', { type: 'checkbox', onchange: e => { S.phEvery = e.target.checked; } }); i.checked = !!S.phEvery; return h('div', {}, h('label', { class: 'check-line' }, i, ' ', t('bkEvery', { n: p.versions })), h('p', { class: 'help', text: t('bkNewest') })); })() : null,
        bk ? null : h('p', { class: 'help', text: [t('phNoTele'), c.type === 'iphone' ? t('phCloud') : ''].join(' ') }), h('div', { class: 'rec-foot' }, h('span', { class: 'spacer' }), btn(t('phSave'), 'save', phoneSave, { primary: true, big: true, off: !S.phKinds.size }))];
    }
    const l = S.phones || [];
    return [head(t(bk ? 'bkTitle' : 'phTitle'), btn(t('recFixBack'), 'arrowLeft', () => { qf.phoneClose(); S = Object.assign(fresh(), { disks: S.disks, view: 'disks' }); paint(); look(); })), h('p', { class: 'help', text: t(bk ? 'bkHelp' : 'phHelp') }), l.length ? null : h('p', { text: t(bk ? 'bkNone' : 'phNone') }),
      h('div', { class: 'rec-disks' }, l.map((c, i) => h('div', { class: 'card rec-disk ph-card' }, h('div', { class: 'rec-disk-head' }, h('b', { text: c.name }), h('span', { text: [c.model, c.version && !bk ? 'iOS ' + c.version : '', c.at ? new Date(c.at).toLocaleString() : '', c.size ? size(c.size) : ''].filter(Boolean).join(' · ') }), h('span', { class: 'spacer' }), c.locked ? h('span', { class: 'deep-chip warn', text: t('phLocked') }) : null),
        h('p', { class: 'help', text: [t((bk ? 'bkT_' : 'phT_') + c.type), c.owner ? t('phOf', { name: c.owner }) : ''].filter(Boolean).join(' · ') }), c.whole ? null : h('div', { class: 'warn', text: t('phHalf') }), S.phAsk === i ? phonePass(i) : c.type === 'image' ? h('div', { class: 'row rec-do' }, btn(t('ra1'), 'search', async () => { const r = await qf.phoneImage(i); if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; paint(); } else { ask(r.result.id, c.name, { image: true, size: c.size }); } }, { primary: true })) : /^(iphone|android|history|winBackup)$/.test(c.type) ? h('div', { class: 'row rec-do' }, btn(t('phRead'), 'folder', () => (c.locked ? (S.phAsk = i, S.note = null, paint(), box.querySelector('.ph-pass input').focus()) : phoneOpen(i, '')), { primary: true })) : null))),
      h('div', { class: 'row rec-do' }, btn(t('phFolder'), 'folder', () => phoneLook(false)), btn(t(bk ? 'bkFile' : 'phFile'), 'file', () => phoneLook(true))), bk ? null : h('p', { class: 'help', text: t('phDeleted') })];
  }

  // ---------- broken videos and photos ----------
  const CODE = { fine: 'ok' };
  const oldText = x => { const e = (x.name.split('.').pop() || '').toLowerCase(); return [/^(mdb|accdb)$/.test(e) ? t('recFixOldMdb', { t: x.tables, n: x.rows }) : /^xl/.test(e) ? t('recFixOldXls', { n: x.cells, t: x.tables }) : /^pp/.test(e) ? t('recFixOldPpt', { n: x.slides }) : t('recFixOldWord', { n: x.lines }), x.part ? t('recFixOldPart') : '']; }, mailText = x => [t('recFixMail', { n: x.mails }), x.gone ? t('recFixMailGone', { n: x.gone }) : '', x.part ? t('recFixMailPart', { n: x.part }) : '', x.failed ? t('recFixMailFailed', { n: x.failed }) : '', x.people ? t('recFixMailPeople', { n: x.people }) : '', x.locked ? t('recFixMailLocked') : ''];
  // 4.2.0 the new kinds: what is back, what is missing, what to look at
  const clock = v => `${Math.floor(v / 60)}:${String(Math.round(v % 60)).padStart(2, '0')}`, pct = x => (x.good != null && x.good < 100 ? t('recFixPhoto', { n: x.good }) : '');
  const NEWER = {
    pdf: x => [t(x.how === 'images' ? 'recFixPdfPics' : 'recFixPdf', { n: x.pages }), x.lost ? t('recFixPdfLost', { n: x.lost }) : x.open ? t('recFixPdfOpen') : '', x.cut ? t('recFixPdfCut', { n: x.cut }) : '', x.guess ? t('recFixPdfGuess', { n: x.guess }) : '', x.locked ? t('recFixPdfLocked') : ''],
    pic: x => [t('recFixPhoto', { n: x.good }), x.unsure ? t('recFixUnsure') : ''],
    raw: x => [t('recFixRaw', { w: x.w, h: x.h }), pct(x)],
    heic: x => [t('recFixPhoto', { n: x.good }), x.how === 'header' ? t('recFixTurn') : '', x.copied ? t('recFixCopied') : ''],
    draw: x => [x.how === 'small' ? t('recFixSmall', { w: x.w, h: x.h }) : x.how === 'preview' ? t('recFixPreview') : x.how === 'parts' ? t('recFixOffice', { n: x.whole }) : x.how === 'layers' ? t('recFixLayers', { n: x.n }) : t('recFixPsd'), x.how === 'picture' ? pct(x) : '', x.tint ? t('recFixTint') : '', x.cut ? t('recFixOfficeCut', { n: x.cut }) : '', x.lost ? t('recFixOfficeLost', { n: x.lost }) : ''],
    film: x => [t('recFixFilm', { time: clock(x.secs) }), x.how === 'header' ? t('recFixBegin') : '', x.skipped ? t('recFixSkipped', { size: size(x.skipped) }) : ''],
    sound: x => [t('recFixTune', { time: clock(x.secs) }), x.skipped ? t('recFixSkipped', { size: size(x.skipped) }) : '', x.guess ? t('recFixSpeed') : ''],
    rar: x => [t('recFixRar', { n: x.whole }), x.lost ? t('recFixRarLost', { n: x.lost, names: x.lostNames.join(', ') + (x.lost > x.lostNames.length ? ' …' : '') }) : '', x.solid && x.lost ? t('recFixE_solid') : '', x.sure ? '' : t('recFixRarCheck'), x.record ? t('recFixRarRecord') : '']
  };
  const lookOnce = x => (({ pdf: x.lost || x.cut || x.guess || x.open || x.how === 'images', pic: x.good < 100 || x.unsure, raw: x.good < 100, heic: x.good < 100 || x.how === 'header', draw: x.how !== 'picture' || x.good < 100 || x.tint, film: x.skipped || x.how === 'header', sound: x.skipped || x.guess, rar: x.lost || !x.sure })[x.kind]);
  const fixText = x => (!x.ok && x.kind === 'rar' && x.code === 'fine' ? t('recFixFineRar') : !x.ok && x.code === 'codec' && NEWER[x.kind] ? t('recFixE_type') : x.ok && NEWER[x.kind] ? NEWER[x.kind](x).filter(Boolean).join(' ') : x.ok ? (x.kind === 'old' ? oldText(x) : x.kind === 'mail' ? mailText(x) : x.kind === 'office' ? [t('recFixOffice', { n: x.whole }), x.cut ? t('recFixOfficeCut', { n: x.cut }) : '', x.lost ? t('recFixOfficeLost', { n: x.lost }) : '', x.cut || x.made ? t('recFixOfficeLook') : ''] : x.kind === 'video' ? [t('recFixVideo', { n: x.frames, time: `${Math.floor(x.secs / 60)}:${String(Math.round(x.secs % 60)).padStart(2, '0')}` }), x.sound === 'none' ? t('recFixNoSound') : x.sound === 'guess' ? t('recFixSound') : ''] : [x.how === 'small' ? t('recFixSmall', { w: x.w, h: x.h }) : x.good == null ? t('recFixCut') : t('recFixPhoto', { n: x.good }), x.how === 'header' ? t('recFixHeader') : '']).filter(Boolean).join(' ') : t('recFixE_' + x.code) !== 'recFixE_' + x.code ? t('recFixE_' + x.code) : t('recFixE_failed'));
  async function fixRun() {
    const r = await work('fix', () => qf.recFixRun()); if (r && r.gone) return; if (!r) { paint(); return; } if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; paint(); return; }
    const x = S.fixDone = r.result; S.note = { good: x.fixed > 0 && !x.full, bad: x.full, dir: x.fixed ? x.dir : null, text: () => [t('recFixDone', { n: x.fixed, all: x.files.length }), x.full ? t('recFull') : '', x.stopped ? t('recWasStopped') : ''].filter(Boolean).join(' ') };
    if (x.fixed) { (QFApp.state.recovery = QFApp.state.recovery || []).push({ at: new Date().toISOString(), fixed: x.fixed }); QFApp.saveState(); } paint();
  }
  async function fixShow(i) { const me = S; freeUrl(); S.pv = null; const p = await qf.recFixShow(i); if (me !== S || !box || !p) return; S.pv = p; S.fixAt = i; if (p.data) S.url = URL.createObjectURL(new Blob([p.data], { type: p.mime })); paint(); }
  function fixView() {
    const f = S.fix, d = S.fixDone, need = k => f.files.some(x => x.key === k), bad = e => e.target.replaceWith(h('p', { class: 'help', text: t('recFixNoPlay') }));
    const out = d ? h('div', { class: 'card rec-fix' }, h('div', { class: 'rec-fixout' }, h('table', { class: 'results' }, d.files.map((x, i) => h('tr', { class: S.fixAt === i && S.pv ? 'on' : '' }, h('td', { text: x.name }), h('td', {}, h('span', { class: 'deep-chip ' + (x.ok ? ((x.kind === 'photo' && (x.good == null || x.good < 99)) || x.cut || ((x.kind === 'old' || x.kind === 'mail') && (x.part || x.failed)) || lookOnce(x) ? 'warn' : 'ok') : CODE[x.code] || 'problem'), text: t(x.ok ? 'recFixOk' : x.code === 'fine' ? 'recFixFine' : 'recFixNot') })), h('td', { class: 'help', text: fixText(x) }), h('td', {}, x.ok && x.view ? btn(t('recFixSee'), 'play', () => fixShow(i)) : null)))),
        S.pv ? h('div', { class: 'rec-preview' }, S.pv.kind === 'image' ? h('img', { src: S.url, alt: '' }) : S.pv.kind === 'video' ? h('video', { src: S.url, controls: true, onerror: bad }) : S.pv.kind === 'audio' ? h('audio', { src: S.url, controls: true, onerror: bad }) : S.pv.kind === 'pdf' ? h('iframe', { src: S.url, title: 'PDF' }) : h('p', { class: 'help', text: t('recFixNoPlay') })) : null)) : null;
    const step = (n, text, help, b, extra) => h('div', { class: 'card rec-fix' }, h('h3', { text: n + '. ' + text }), h('p', { class: 'help', text: help }), h('div', { class: 'row' }, b), extra);
    return [h('div', { class: 'row rec-top' }, h('h2', { text: t('recFix') }), h('span', { class: 'spacer' }), btn(t('recFixBack'), 'arrowLeft', async () => { freeUrl(); S.pv = null; await qf.recFixClear(); S = Object.assign(fresh(), { disks: S.disks, view: 'disks' }); paint(); look(); })), out,
      step(1, t('recFix1'), t('recFix1Help'), [btn(t('recFixChoose'), 'folder', async () => { S.fix = await qf.recFixAdd(); S.fixDone = null; paint(); }, { primary: !f.files.length }), f.files.length ? btn(t('recFixClear'), 'x', async () => { S.fix = await qf.recFixClear(); S.fixDone = null; S.note = null; paint(); }) : null], f.files.length && !d ? h('ul', { class: 'rec-fixlist' }, f.files.slice(0, 200).map(x => h('li', { text: x.name }))) : null),
      step(2, t('recFix2'), t('recFix2Help'), [btn(t('recFixGood'), 'folder', async () => { S.fix = await qf.recFixSample(); paint(); })], h('ul', { class: 'rec-fixlist' }, ['video', 'photo', 'raw', 'heic', 'avi', 'mkv', 'wav'].map(k => (f.samples[k] ? h('li', { text: '✓ ' + t('recFixK_' + k) + ': ' + f.samples[k] }) : need(k) ? h('li', { class: 'help', text: t(k === 'video' ? 'recFixNoVideo' : 'recFixNoGood', { kind: t('recFixK_' + k) }) }) : null)))),
      step(3, t('recFix3'), t('recFix3Help'), [btn(t('recFixGo'), 'save', fixRun, { primary: !!f.files.length, big: true, off: !f.files.length })])];
  }

  // ---------- work ----------
  async function work(phase, fn) { const me = S; S.work = { phase, pct: null, stopping: false }; S.note = null; paint(); let r; try { r = await fn(); } catch (e) { r = { error: String(e.message || e) }; } if (me !== S || !box) return { gone: true }; S.work = null; return r; }
  async function scan(id, name, deep, d) {
    S.disk = { id, name, d }; S.autoRes = null; const r = await work(deep === true ? 'deep' : 'list', () => qf.recScan(id, deep)); if (r.gone) return;
    if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; if (!S.sum) S.view = 'disks'; paint(); return; }
    freeUrl(); S.sum = r.result; S.view = 'files'; S.off = 0; S.pick = S.pv = null; S.kids = {}; S.thumbs = new Map(); S.filter.folder = null; if ((deep && !r.result.stopped) || (d && d.older)) S.deepDone = true;
    S.note = r.result.weak ? { bad: true, text: () => t('recTurnedWeak'), copy: true } : r.result.stopped ? { text: () => t(deep && r.result.saved ? 'recStoppedSaved' : 'recWasStopped') } : deep && !r.result.saved ? { text: () => t('recNotKept') } : null; await branch(null); await load();
  }
  async function copy(d) {
    const r = await work('copy', () => qf.recCopy(d.id)); if (r && r.gone) return; if (!r) { paint(); return; }
    if (r.result && r.result.paused) { if (!(r.result.folders || []).length) return goCopy(false); S.pickList = r.result.folders; S.picked = new Set(r.result.folders.filter(f => !f.system).map(f => f.id)); S.view = 'pick'; S.copyName = d.model; paint(); return; }   // 3.5.0 the file list is copied: which folders first?
    copied(r);
  }
  function copied(r) {
    if (r.error) S.note = { bad: true, text: () => errText(r.error) }; else if (r.result.part) S.note = { good: true, text: () => t('recCopyPart', { mb: mb(r.result.badBytes) }), scan: r.result.image }; else if (!r.result.done) S.note = { text: () => t('recCopyStopped'), scan: r.result.image }; else S.note = { good: true, text: () => t('recCopyDone', { mb: mb(r.result.badBytes) }), scan: r.result.image };
    S.view = 'disks'; S.sum = null; paint();
  }
  async function goCopy(only) { const r = await work('copy', () => qf.recCopyGo([...(S.picked || [])], only)); if (r && r.gone) return; if (!r) { paint(); return; } copied(r); }
  /** 3.5.0 Folders of a dying disk, read from the copy of its file list: the ticked ones are copied first. */
  function pickView() {
    const l = S.pickList, sum = l.filter(f => S.picked.has(f.id)).reduce((a, f) => a + f.bytes, 0);
    return [h('div', { class: 'row rec-top' }, h('h2', { text: t('recPickTitle') })), h('p', { class: 'help', text: t('recPickHelp') }),
      h('div', { class: 'card rec-pick' }, l.map(f => { const c = h('input', { type: 'checkbox', onchange: e => { if (e.target.checked) S.picked.add(f.id); else S.picked.delete(f.id); paint(); } }); c.checked = S.picked.has(f.id); return h('label', { class: 'check-line' + (f.system ? ' rec-sys' : '') }, c, ' ', h('b', { text: f.path.replace(/^\//, '') || '/' }), h('span', { class: 'help', text: `  ${size(f.bytes)} · ${t('recPickFiles', { n: f.files })}` })); })),
      h('div', { class: 'rec-foot' }, h('b', { text: t('recPickSum', { size: size(sum) }) }), h('span', { class: 'spacer' }), btn(t('recPickOnly'), 'save', () => goCopy(true), { off: !S.picked.size }), btn(t('recPickFirst'), 'save', () => goCopy(false), { primary: true, big: true }))];
  }
  /** 3.5.0 What the scan tells about the disk: files locked by a virus, the old Windows, broken cards. */
  function notesView(s) {
    const out = [], x = s.ransom, fam = x && (x.family === 'unknown' ? t('recRnUnknown') : { djvu: 'STOP/Djvu', phobos: 'Phobos', dharma: 'Dharma', makop: 'Makop', lockbit: 'LockBit' }[x.family]);
    if (x) out.push(h('div', { class: 'card rec-ransom', role: 'status' }, h('h3', {}, QFIcon('alert'), ' ', t('recRnTitle', { name: fam, sfx: x.suffix, n: x.locked, dirs: x.dirs })),
      h('p', { text: x.family === 'djvu' ? (x.offline ? t('recRnDjvuFree', { id: x.id }) : x.id ? t('recRnDjvuNo', { id: x.id }) : t('recRnDjvuId')) : t('recRnOther') }),
      x.originals ? h('p', {}, t('recRnOrig', { n: x.originals, size: size(x.origBytes) }), ' ', btn(t('recRnShow'), 'search', () => refilter({ orig: true, existing: false, state: '', group: '' }), { primary: true })) : h('p', { text: t('recRnNoOrig') }),
      h('p', { class: 'help', text: t('recRnVideo') }), h('p', { class: 'help', text: t('recRnAdvice') })));
    if (s.winOld) out.push(h('div', { class: 'ok-msg' }, t('recWinOld'), ' ', btn(t('recWinOldShow'), 'folder', () => refilter({ existing: true, q: 'Windows.old' }))));
    for (const v of s.vols) { if (v.before) out.push(h('div', { class: 'ok-msg', text: t('recBefore', { size: size(v.size) }) })); if (v.rebuilt) out.push(h('div', { class: 'warn', text: t('recRebuilt') })); if (v.copyUsed) out.push(h('div', { class: 'ok-msg', text: t('recCopyUsed', { n: v.copyUsed }) })); }
    return out;
  }
  function logSaved(x) { if (x.saved) { (QFApp.state.recovery = QFApp.state.recovery || []).push({ at: new Date().toISOString(), disk: S.disk.name, saved: x.saved, bytes: x.bytes, damaged: x.damaged }); QFApp.saveState(); } }
  async function save() {
    const r = await work('save', () => qf.recSave()); if (r && r.gone) return; if (!r) { paint(); return; }
    if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; paint(); return; }
    const x = r.result; S.saved = x; S.note = { good: !x.full, bad: x.full, dir: x.dir, text: () => [t('recSaved', { n: x.saved, size: size(x.bytes) }), x.damaged ? t('recSavedDamaged', { n: x.damaged }) : '', x.failed ? t('recSavedFailed', { n: x.failed }) : '', x.full ? t('recFull') : '', x.stopped ? t('recWasStopped') : ''].filter(Boolean).join(' ') };
    logSaved(x); paint();
  }
  /** 3.6.0 Opens the files of this list (or the ticked ones) and joins those in pieces. */
  async function opens() {
    const r = await work('opens', () => qf.recOpens(S.filter)); if (r.gone) return; if (r.error) { S.note = { bad: true, text: () => errText(r.error) }; paint(); return; }
    S.sum = r.result; const x = r.result.openRun; S.kids = {}; S.thumbs = new Map(); S.pick = S.pv = null; freeUrl(); S.note = { good: !x.stopped, text: () => [t('recOpensDone', { yes: x.yes, no: x.no, unknown: x.unknown }), x.joined ? t('recOpensJoined', { n: x.joined }) : '', x.stopped ? t('recWasStopped') : ''].filter(Boolean).join(' ') }; await branch(null); await load();
  }
  /** What is known about a file: proven by opening it, else the chance. */
  const stateChip = r => { if (r.state === 'small') return h('span', { class: 'deep-chip warn', text: t('recS_small') }); const k = r.near ? 'near' : r.joined ? 'joined' : r.opens === 'yes' || r.opens === 'fair' ? 'yes' : r.opens === 'no' && r.chance !== 'erased' && r.chance !== 'coded' ? 'no' : null; if (!k && r.opens === 'unknown' && CHIP[r.chance] === 'ok') return h('span', { class: 'deep-chip warn', text: t('onCheck') }); return k ? h('span', { class: 'deep-chip ' + (k === 'no' ? 'problem' : k === 'near' ? 'warn' : 'ok'), title: k === 'near' ? t('recO_nearHelp') : k === 'no' ? '' : t(r.opens === 'fair' ? 'recO_fairHelp' : 'recO_yesHelp'), text: t('recO_' + k) }) : h('span', { class: 'deep-chip ' + CHIP[r.chance], text: t('recC_' + r.chance) }); };
  function stop() { if (S.work) { S.work.stopping = true; qf.recStop(); paint(); } }
  qf.onEvent(ev => { if (ev && ev.type === 'rec-progress' && box && S.work) { if (ev.trim) { S.work.trim = true; paintWork(); return; } if (ev.auto) { const run = l => ((l || []).find(x => x.state === 'run') || {}).id; if (run(ev.auto) !== run(S.work.auto)) Object.assign(S.work, { pct: null, found: 0, bad: 0, etaSec: null, hang: 0, map: null, skipping: false }); Object.assign(S.work, { auto: ev.auto }); paintWork(); return; } if (ev.phase && ev.phase !== S.work.phase) S.work.etaSec = null; Object.assign(S.work, ev, { phase: ev.phase || S.work.phase }); paintWork(); } });
  let workEl = null;
  function workView() {
    if (S.work.auto || S.work.phase === 'auto') return autoWork(); const w = S.work, pct = w.pct == null ? null : Math.max(0, Math.min(100, w.pct));
    void pct; return [...progress(w),
      btn(t(w.stopping ? 'recStopping' : 'recStop'), 'stop', stop, { big: true, off: w.stopping })];
  }
  /** Phase, progress, what the disk does and its map. */
  function progress(w) {
    const pct = w.pct == null ? null : Math.max(0, Math.min(100, w.pct)), away = w.phase === 'away';
    return [h('h3', { text: t('recPhase_' + w.phase, { pass: w.pass || 1 }) }), away ? h('div', { class: 'warn', role: 'status', text: t('raAway', { secs: w.secs || 0 }) }) : h('div', { class: 'progress' + (pct == null ? ' deep-prog busy' : '') }, h('i', { style: `width:${pct == null ? 35 : pct}%` })),
      away ? null : h('p', { class: 'help', role: 'status', text: [pct != null ? pct + '%' : '', w.etaSec ? t('deepEta', { min: Math.max(1, Math.round(w.etaSec / 60)) }) : '', w.found ? t('recFound', { n: w.found }) : '', w.bad ? t('recBadBytes', { mb: mb(w.bad) }) : ''].filter(Boolean).join(' · ') || '…' }), w.hang >= 10 ? h('div', { class: 'warn', text: t('raHang', { secs: w.hang }) }) : null, w.map ? diskMap(w.map) : null];
  }
  function autoWork() {
    const w = S.work, MARK = { done: '✓', run: '▶', wait: '·', skipped: '–', failed: '✗' }; return [h('h2', { text: t('raWork', { name: S.disk.name }) }), h('ol', { class: 'ra-steps' }, (w.auto || []).map(x => h('li', { class: x.state }, h('i', { 'aria-hidden': 'true', text: MARK[x.state] }), h('b', { text: t('raS_' + x.id) }), h('span', { class: 'help', text: t('raX_' + x.state) })))), w.stopping || w.skipping ? h('p', { class: 'help', text: t('raFinishing') }) : null, ...progress(w),
      h('div', { class: 'row' }, btn(t('raSkip'), 'arrowRight', () => { w.skipping = true; qf.recSkip(); paintWork(); }, { big: true, off: w.stopping || w.skipping }), btn(t('raStop'), 'stop', () => { w.stopping = true; qf.recStop(); paintWork(); }, { big: true }))];
  }
  function paintWork() { if (workEl && workEl.isConnected) workEl.replaceChildren(...(S.view === 'one' ? oneView() : workView()).filter(Boolean)); }

  // ---------- 2 files ----------
  async function load() { const me = S; const r = await qf.recCall('list', { filter: S.filter, offset: S.off, limit: PER }); if (me !== S || !box) return; S.list = r.result || { total: 0, rows: [] }; paint(); if (S.grid) thumbs(); }
  async function refilter(p) { Object.assign(S.filter, p); S.off = 0; if (!('folder' in p) && !('sort' in p)) { S.kids = {}; S.open = new Set(); await branch(null); } await load(); }
  async function tick(args) { const r = await qf.recCall('select', args); if (r.result) S.sum.selected = r.result.selected; await load(); }
  async function show(r) {
    const me = S; freeUrl(); S.pick = r; S.pv = null; paint(); const p = await qf.recCall('preview', { id: r.id }); if (me !== S || S.pick !== r || !box) return;
    S.pv = p.result || { kind: 'none' }; if (S.pv.data) S.url = URL.createObjectURL(new Blob([S.pv.data], { type: S.pv.mime })); paint(); if (S.pv.kind === 'none') peek(r);
  }
  /** 4.0.0 no own view: the small picture this PC makes itself. */
  async function peek(r) { const me = S; const old = S.pv || {}; if (old.open === false || r.group === 'audio') return; S.pv = { kind: 'wait' }; paint(); const p = await qf.recPeek(r.id).catch(() => ({})); if (me !== S || S.pick !== r || !box) return; if (p && p.result) { freeUrl(); S.pv = { kind: 'image', mine: true, mime: p.result.mime }; S.url = URL.createObjectURL(new Blob([p.result.data], { type: p.result.mime })); } else S.pv = { kind: 'none', why: p && p.error }; paint(); }
  async function openFile(r, b) { b.disabled = true; const x = await qf.recOpenFile(r.id).catch(e => ({ error: e.message })); b.disabled = false; if (x.error && box) { S.pvNote = errText(x.error); paint(); S.pvNote = ''; } }
  function previewView() {
    const r = S.pick, p = S.pv; if (!r) return h('p', { class: 'help', text: t('recPreview') });
    const broken = e => { if (p.kind === 'image') e.target.replaceWith(h('p', { class: 'warn', text: t('recPreviewBad') })); else if (S.pv === p) peek(r); };
    const v = !p ? h('p', { class: 'help', text: '…' }) : p.kind === 'wait' ? h('p', { class: 'help', text: t('onPeek') }) : p.kind === 'image' ? h('img', { src: S.url, alt: r.name, onerror: broken }) : p.kind === 'video' ? h('video', { src: S.url, controls: true, onerror: broken }) : p.kind === 'audio' ? h('audio', { src: S.url, controls: true, onerror: broken }) : p.kind === 'pdf' ? h('iframe', { src: S.url + '#toolbar=0', title: r.name }) : p.kind === 'text' ? h('pre', { text: p.text }) : p.kind === 'list' ? h('div', {}, h('p', { class: 'help', text: t('onInside', { n: p.total }) }), h('pre', { text: p.names.join('\n') })) : h('p', { class: 'help', text: t(p.program || p.why === 'program' ? 'recErr_program' : p.open === false || p.why === 'noView' ? 'recErr_noView' : 'onNoView') });
    return h('div', {}, v, h('b', { text: r.name }), h('div', { class: 'help small', text: [size(r.size), r.mtime ? new Date(r.mtime).toLocaleString() : '', t('recS_' + r.state)].filter(Boolean).join(' · ') }), stateChip(r), p && p.kind !== 'wait' && p.open !== false && !/^(program|noView)$/.test(p.why || '') ? h('div', { class: 'rec-do' }, btn(t('onOpenPc'), 'play', e => openFile(r, e.currentTarget))) : null, S.pvNote ? h('p', { class: 'warn', text: S.pvNote }) : null);
  }
  // ---------- folders ----------
  const nodeKey = (vol, path) => vol + '|' + (path == null ? '*' : path);
  async function branch(n) { const me = S, r = await qf.recCall('tree', { vol: n ? n.vol : undefined, path: n ? n.path : null, filter: Object.assign({}, S.filter, { folder: null }) }); if (me === S) S.kids[n ? nodeKey(n.vol, n.path) : 'root'] = r.result || []; }
  async function toggle(n) { const k = nodeKey(n.vol, n.path); if (S.open.has(k)) S.open.delete(k); else { S.open.add(k); if (!S.kids[k]) await branch(n); } paint(); }
  function treeView() {
    const f = S.filter.folder, node = (n, depth) => {
      const k = nodeKey(n.vol, n.path), on = f && f.vol === n.vol && f.path === n.path, open = S.open.has(k);
      return h('li', {}, h('div', { class: 'rec-node' + (on ? ' on' : ''), style: `padding-left:${depth * 14}px` }, n.sub ? h('button', { type: 'button', class: 'rec-arrow', 'aria-expanded': String(open), 'aria-label': n.name || t('recS_content'), onclick: () => toggle(n) }, open ? '▾' : '▸') : h('span', { class: 'rec-arrow' }),
        h('button', { type: 'button', class: 'rec-name', onclick: () => refilter({ folder: on ? null : { vol: n.vol, path: n.path } }) }, QFIcon('folder'), ' ', (n.name || t('recS_content')) + ' ', h('span', { class: 'help', text: String(n.n) }))), open && S.kids[k] ? h('ul', {}, S.kids[k].map(c => node(c, depth + 1))) : null);
    };
    return h('nav', { class: 'card rec-tree', 'aria-label': t('recFolder') }, h('button', { type: 'button', class: 'rec-name' + (f ? '' : ' on'), onclick: () => refilter({ folder: null }) }, t('recAllFolders')), h('ul', {}, (S.kids.root || []).map(n => node(n, 0))));
  }
  // ---------- small pictures ----------
  const pic = u => h('img', { src: u, alt: '', onerror: e => e.target.replaceWith(QFIcon('file')) });
  function cell(r) {
    const c = h('input', { type: 'checkbox', 'aria-label': r.name, onclick: e => e.stopPropagation(), onchange: e => tick({ ids: [r.id], on: e.target.checked }) }); c.checked = r.sel; const u = S.thumbs.get(r.id);
    return h('div', { class: 'rec-cell' + (S.pick && S.pick.id === r.id ? ' on' : ''), 'data-id': String(r.id), onclick: () => show(r) }, h('button', { type: 'button', class: 'rec-pic', 'aria-label': r.name, onclick: e => { e.stopPropagation(); show(r); } }, u ? pic(u) : QFIcon('file')), h('label', {}, c, ' ', h('span', { text: r.name })), CHIP[r.chance] === 'ok' && r.opens !== 'no' && !r.joined ? null : stateChip(r));
  }
  let thumbRun = 0;
  /** Loads the pictures of this page two at a time; a new page stops the old one. */
  async function thumbs() {
    const me = S, run = ++thumbRun, q = ((S.list || {}).rows || []).filter(r => r.group === 'photos' && !S.thumbs.has(r.id) && r.chance !== 'erased');
    await Promise.all([0, 1].map(async () => { while (q.length && me === S && run === thumbRun && box && S.grid && !S.work) { const r = q.shift(), b = await qf.recThumb(r.id).catch(() => null); if (me !== S || !box) return; const u = b ? URL.createObjectURL(new Blob([b.data], { type: b.mime })) : ''; S.thumbs.set(r.id, u); const el = u && box.querySelector(`.rec-cell[data-id="${r.id}"] .rec-pic`); if (el) el.replaceChildren(pic(u)); } }));
    if (S.thumbs.size > 1500) { S.thumbs.forEach(u => u && URL.revokeObjectURL(u)); S.thumbs = new Map(); }
  }
  function row(r) {
    const c = h('input', { type: 'checkbox', 'aria-label': r.name, onclick: e => e.stopPropagation(), onchange: e => tick({ ids: [r.id], on: e.target.checked }) }); c.checked = r.sel;
    return h('tr', { class: S.pick && S.pick.id === r.id ? 'on' : '', onclick: () => show(r) }, h('td', {}, c), h('td', {}, h('button', { type: 'button', class: 'rec-name', onclick: e => { e.stopPropagation(); show(r); }, text: r.name })), h('td', { class: 'rec-dir', title: r.dir, text: r.dir || '/' }), h('td', { class: 'num', text: size(r.size) }), h('td', { class: 'num', text: r.mtime ? new Date(r.mtime).toLocaleDateString() : '—' }), h('td', {}, stateChip(r)));
  }
  function filesView() {
    const s = S.sum, f = S.filter, l = S.list || { total: 0, rows: [] }, all = Object.values(s.groups).reduce((a, b) => a + b, 0), chip = (on, text, fn) => h('button', { type: 'button', class: 'btn guide-chip' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: fn }, text);
    const sortBtn = (k, label) => h('button', { type: 'button', class: 'rec-sort' + (f.sort === k ? ' on' : ''), onclick: () => refilter({ sort: k }) }, t(label));
    const search = h('input', { type: 'search', placeholder: t('recSearch'), 'aria-label': t('recSearch'), value: f.q }); search.onchange = () => refilter({ q: search.value });
    const ex = h('input', { type: 'checkbox', onchange: e => refilter({ existing: e.target.checked }) }); ex.checked = f.existing;
    return [h('div', { class: 'row rec-top' }, h('h2', { text: t('recStep2') }), h('span', { class: 'help', text: S.disk.name + ' · ' + (s.vols.map(v => (v.label ? v.label + ' ' : '') + v.type).join(', ') || '—') }), h('span', { class: 'spacer' }), btn(t('onBack'), 'arrowLeft', () => { freeUrl(); S.pv = S.pick = null; S.view = 'one'; if (S.one.res) choose(); else { S.view = 'disks'; S.sum = null; paint(); } })),
      resultView(s), notesView(s), f.orig ? h('div', { class: 'row' }, h('b', { text: t('recRnOnly') }), btn(t('recAll'), 'x', () => refilter({ orig: false }))) : null,
      s.trim ? h('div', { class: 'warn', text: t('recTrim') }) : null, s.vols.some(v => v.type === 'BitLocker') ? h('div', { class: 'warn', text: t('recBitlocker') }) : null, s.vols.filter(v => v.locked).map(v => h('div', { class: 'warn', text: t('recFileVault', { name: v.locked.join(', ') }) })), s.vols.some(v => v.type === 'ext2') ? h('p', { class: 'help', text: t('recExt2') }) : null,
      S.autoRes || S.deepDone || (S.disk.d && S.disk.d.older) ? null : h('div', { class: 'card rec-deep' }, h('p', { text: t('recDeepHelp') }), btn(t('recDeep'), 'scan', () => scan(S.disk.id, S.disk.name, true, S.disk.d), { off: s.weak })),
      S.autoRes ? null : h('div', { class: 'card rec-check' }, h('p', {}, t('recOpensHelp'), S.deepDone ? '' : ' ' + t('recOpensBest')), btn(t('recOpens'), 'check', opens, { off: s.weak || !all })),
      h('div', { class: 'guide-chips' }, chip(!f.group, `${t('recAll')} ${all}`, () => refilter({ group: '' })), GROUPS.filter(g => s.groups[g]).map(g => chip(f.group === g, `${t('recG_' + g)} ${s.groups[g]}`, () => refilter({ group: g })))),
      h('div', { class: 'guide-chips rec-states' }, h('span', { class: 'help', text: t('recState') + ':' }), chip(!f.state, t('recAll'), () => refilter({ state: '' })), ['deleted', 'bin', 'lost', 'older', 'content', 'copy', 'small'].filter(k => s.states[k]).map(k => chip(f.state === k, `${t('recS_' + k)} ${s.states[k]}`, () => refilter({ state: k })))),
      s.opens && Object.keys(s.opens).length ? h('div', { class: 'guide-chips rec-states' }, h('span', { class: 'help', text: t('recO_label') + ':' }), chip(!f.opens, t('recAll'), () => refilter({ opens: '' })), ['yes', 'joined', 'no'].filter(k => s.opens[k]).map(k => chip(f.opens === k, `${t('recO_' + k)} ${s.opens[k]}`, () => refilter({ opens: k })))) : null,
      h('div', { class: 'row rec-tools' }, search, h('label', { class: 'check-line' }, ex, ' ', t('recExisting')), h('span', { class: 'spacer' }), chip(!S.grid, t('recAsList'), () => { S.grid = false; paint(); }), chip(S.grid, t('recAsPics'), () => { S.grid = true; paint(); thumbs(); }), btn(t('recTickAll'), 'check', () => tick({ filter: f, on: true })), btn(t('recUntick'), 'x', () => tick({}))),
      h('div', { class: 'rec-main' }, treeView(), h('div', { class: 'rec-list' }, l.rows.length && S.grid ? h('div', { class: 'rec-grid' }, l.rows.map(cell)) : l.rows.length ? h('table', { class: 'results' }, h('tr', {}, h('th'), h('th', {}, sortBtn('name', 'recName')), h('th', { text: t('recFolder') }), h('th', {}, sortBtn('size', 'recSize')), h('th', {}, sortBtn('date', 'recDate')), h('th', { text: t('recChance') })), l.rows.map(row)) : h('p', { class: 'help', text: t('recNone') }),
        l.total > PER ? h('div', { class: 'row rec-pages' }, btn('', 'arrowLeft', () => { S.off = Math.max(0, S.off - PER); load(); }, { off: !S.off, attrs: { 'aria-label': t('back') } }), h('span', { class: 'help', text: t('recPage', { a: S.off + 1, b: Math.min(l.total, S.off + PER), n: l.total }) }), btn('', 'arrowRight', () => { S.off += PER; load(); }, { off: S.off + PER >= l.total, attrs: { 'aria-label': t('next') } })) : null), h('aside', { class: 'card rec-preview' }, previewView())),
      h('div', { class: 'rec-foot' }, h('b', { text: t('recTicked', { n: s.selected.n, size: s.selected.n ? size(s.selected.bytes) : '0 KB' }) }), h('span', { class: 'spacer' }), btn(t('recSave'), 'save', save, { primary: true, big: true, off: !s.selected.n }))];
  }
  function paint() {
    if (!box) return; const n = S.note, y = box.scrollTop;
    const one = S.view === 'one'; box.classList.toggle('one', one); if (one) { const had = box.contains(document.activeElement), key = had && document.activeElement.className.startsWith('one-o'); box.replaceChildren(workEl = h('div', { class: 'one-in' }, oneView())); if (y) box.scrollTop = y; if (key || (had && !box.contains(document.activeElement))) { const b = box.querySelector('button.one-o:not(:disabled)'); if (b) b.focus({ preventScroll: true }); } return; }
    workEl = S.work ? h('div', { class: 'card rec-work' }) : null; if (workEl) workEl.append(...workView().filter(Boolean));
    box.replaceChildren(h('div', { class: 'rec-in' }, h('div', { class: 'row' }, btn(t('recBack'), 'arrowLeft', close), h('h1', { text: t('recTitle') })), h('p', { class: 'help', text: t('recHelp') }),
      n ? h('div', { class: n.session ? 'card' : n.bad ? 'err' : n.good ? 'ok-msg' : 'warn', role: 'status' }, n.text(), ' ', n.scan ? btn(t('recScanCopy'), 'play', () => ask(n.scan.id, n.scan.name, { image: true }), { primary: true }) : null, n.dir ? btn(t('recOpenFolder'), 'folder', () => qf.recShow(n.dir)) : null, n.session ? goOn(n.session.session, n.session.id, n.session.name, { image: true }) : null, n.session ? h('div', { class: 'row rec-do' }, btn(t('ra1'), 'search', () => ask(n.session.id, n.session.name, { image: true }), { primary: true })) : null, n.auto && S.last ? btn(t('raCopyNow'), 'save', () => auto(S.last.id, S.last.name, S.last.d, 'failing', S.last.want), { primary: true }) : null, n.copy && S.disk.d && !S.disk.d.image ? btn(t('recCopy'), 'save', () => copy(S.disk.d), { primary: true }) : null) : null,
      workEl || h('div', {}, S.view === 'disks' ? disksView() : S.view === 'fix' ? fixView() : S.view === 'phone' ? phoneView() : S.view === 'raid' ? raidView() : S.view === 'cable' ? cableView() : S.view === 'check' ? checkView() : S.view === 'pick' ? pickView() : filesView()))); box.scrollTop = y;
  }
  function report() { const r = QFApp.state.recovery || []; return r.length ? h('div', { class: 'guide-report' }, h('h3', { text: t('recTitle') }), r.map(x => h('div', { class: 'deep-rline', text: x.cable ? t('cbReport', { n: x.saved, size: size(x.bytes || 0) }) : x.backup ? t('bkReport', { n: x.saved }) : x.phone ? t('phReport', { n: x.saved, t: x.texts || 0 }) : x.fixed ? t('recReportFixed', { n: x.fixed }) : t('recReport', { disk: x.disk, n: x.saved, size: size(x.bytes || 0) }) + (x.damaged ? ' · ' + t('recSavedDamaged', { n: x.damaged }) : '') }))) : null; }
  window.addEventListener('langchange', () => { if (box) paint(); });
  QFApp.openRecover = open; QFApp.recoverReport = report;
})();
