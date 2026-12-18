/* 3.3.0 "PC does not start" (over the whole window): the customer's disk on this PC (electron/boot), or the motherboard guide (board.js). The page sends ids only.
   state.boot = { result, done: [{ key, at, ok }] } for the report. */
(function () {
  const { h } = QFApp, { t } = window.QFI18n, qf = QFApp.qf, B = window.QFBoot, can = !!(qf && qf.bootList);
  let box = null, S = null, workEl = null;
  const btn = (text, icon, fn, o = {}) => h('button', Object.assign({ type: 'button', class: 'btn' + (o.primary ? ' primary' : '') + (o.big ? ' big' : ''), disabled: !!o.off, onclick: fn }, o.attrs || {}), icon ? QFIcon(icon) : null, text);
  const has = k => t(k) !== k, size = b => (b >= 1e12 ? Math.round(b / 1e11) / 10 + ' TB' : Math.round(b / 1e9) + ' GB'), locale = () => (QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB'), when = d => (d ? new Date(d).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const errText = r => (has('boErr_' + r.error) && r.error !== 'other' ? t('boErr_' + r.error) + (r.why && r.error !== 'noDisk' ? ` (${r.why})` : '') : t('boErr_other', { err: r.why || r.error }));
  const CHIP = { problem: 'problem', warn: 'warn', info: 'none', ok: 'ok' };
  const FIX = { disk: 'diskReplace', registry: 'windowsRepair', bootFiles: 'windowsRepair', safeMode: 'windowsRepair', windowsFiles: 'windowsRepair', diskDriver: 'windowsRepair', driver: 'driverUpdate', update: 'updateRepair', setup: 'windowsRepair', signIn: 'malwareClean', space: 'cleanJunk', fileSystem: 'windowsRepair', hardware: 'boardRepair' };
  const NO_COPY = ['updateRevert', 'updateUndo', 'sysFiles', 'fileSystem', 'space', 'hiberOff'];

  function open(view) {
    if (box) return; if (QFApp.auto && QFApp.auto.running()) { alert(t('autoBusy')); return; }
    QFApp.state.autoStartDone = true; QFApp.saveState(); if (QFApp.autorun && QFApp.autorun.state.running) QFApp.autorun.stop();
    S = { view: view || 'home', disks: null, r: null, id: null, note: null, work: null, tick: {} }; box = h('div', { class: 'qf-card-wrap rec no-print', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('boTitle') }); document.body.append(box); paint();
  }
  function close() { if (S.work && S.work.phase === 'repair') { alert(t('boLeave')); return; } if (S.work) qf.bootStop(); const b = box; box = null; S = null; b.remove(); QFApp.rerender(); }
  const go = v => { S.view = v; S.note = null; if (v === 'disks') look(); else paint(); };

  async function work(phase, fn, o = {}) { const me = S; S.work = { phase, pct: null, stop: o.stop, stopping: false }; S.note = null; paint(); let r; try { r = await fn(); } catch (e) { r = { error: 'other', why: String(e.message || e) }; } if (me !== S || !box) return { gone: true }; S.work = null; return r || { error: 'other' }; }
  async function look() { const r = await work('list', () => qf.bootList()); if (r.gone) return; S.disks = r; paint(); }
  async function check(id, note) {
    S.id = id; const r = await work('check', () => qf.bootCheck(id), { stop: true }); if (r.gone) return; if (r.error) { S.note = { bad: true, text: () => { const a = note && note.bad ? note.text() : '', b = errText(r); return a.includes(b) ? a : (a + ' ' + b).trim(); } }; S.view = S.r && S.r.id === id && r.error !== 'noDisk' ? 'result' : 'disks'; if (r.error === 'noDisk') S.disks = null; paint(); return; }
    S.r = Object.assign({ id, at: new Date().toISOString() }, r.result); S.tick = {}; S.view = 'result'; S.note = note || null; const b = QFApp.state.boot, same = b && b.result && b.result.id === id; if (!S.r.live) { QFApp.state.boot = { result: S.r, first: same && b.first ? b.first : { causes: S.r.causes, findings: S.r.findings }, done: same ? b.done : [] }; QFApp.saveState(); } paint();
  }
  const itemsOf = key => (key === 'driverOff' ? S.r.off : key === 'updateUndo' ? S.r.undo : key === 'registry' ? S.r.older.map((o, i, l) => ({ id: o.id, name: t('boOlder', { hive: o.hive, d: when(o.at) }), on: l.findIndex(x => x.hive === o.hive) === i })) : null);
  const ticked = (key, l) => (S.tick[key] || (S.tick[key] = new Set(l.filter(x => x.on).map(x => x.id))));
  async function repair(key) {
    const l = itemsOf(key), ids = l ? [...ticked(key, l)] : []; if (l && !ids.length) { alert(t('boChoose')); return; } const sleeping = S.r.findings.some(f => f.code === 'sleeping'), name = t('boR_' + key);
    if (!confirm([name, l ? l.filter(x => ids.includes(x.id)).map(x => '• ' + x.name).join('\n') : '', t('boSureAsk'), t(NO_COPY.includes(key) ? 'boNoCopy' : 'boHasCopy'), sleeping ? t('boSleepAsk') : ''].filter(Boolean).join('\n\n'))) return;
    const id = S.id, r = await work('repair', () => qf.bootRepair(id, key, ids), { stop: key === 'sysFiles' }); if (r.gone) return; const b = QFApp.state.boot; if (b) { b.done = (b.done || []).concat({ key, at: new Date().toISOString(), ok: !!r.ok, nothing: !!r.nothing, names: r.names || null }); QFApp.saveState(); }
    const note = r.ok ? { good: true, text: () => t(r.nothing ? 'boDoneNothing' : 'boDone', { name: t('boR_' + key) }) } : { bad: true, text: () => [t('boFailed', { name: t('boR_' + key), why: errText(r) }), r.back === true ? t('boBackOk') : r.back === false ? t('boBackBad') : ''].filter(Boolean).join(' ') }; await check(id, note);
  }
  async function putBack(c) { if (!confirm(t('boPutBackAsk', { name: t('boR_' + c.key) }))) return; const id = S.id, r = await work('repair', () => qf.bootPutBack(id, c.id)); if (r.gone) return; await check(id, r.ok ? { good: true, text: () => t('boPutBackOk') } : { bad: true, text: () => errText(r) }); }
  async function forget(c) { if (!confirm(t('boForgetAsk'))) return; await qf.bootForget(c.id); S.r.copies = S.r.copies.filter(x => x.id !== c.id); paint(); }
  const toRecover = () => { close(); QFApp.openRecover(); };

  // ---------- views ----------
  function homeView() {
    const one = (icon, title, help, b) => h('div', { class: 'card bo-choice' }, h('h2', {}, QFIcon(icon), ' ', title), h('p', { text: help }), b);
    return h('div', { class: 'bo-home' }, one('monitor', t('boHome1'), t('boHome1Help'), can ? btn(t('boHome1Go'), 'play', () => go('disks'), { primary: true, big: true }) : h('div', { class: 'warn', text: t('boOnlyWindows') })), one('settings', t('mgTitle'), t('mgHelp'), btn(t('boHome2Go'), 'play', () => go('board'), { primary: true, big: true })));
  }
  function diskCard(d) {
    const line = w => h('div', { class: 'bo-win' }, h('b', { text: t('boWindowsOn', { l: w.letter || t('boNoLetter') }) + ' · ' + size(w.size) }), w.locked ? h('p', { text: t('boLocked') }) : w.raw ? h('div', {}, h('p', { text: t('boRaw') }), btn(t('recTitle'), 'folder', toRecover)) : btn(t('boGo'), 'scan', () => check(w.id), { primary: true }));
    return h('div', { class: 'card rec-disk' }, h('div', { class: 'rec-disk-head' }, h('b', { text: d.model }), h('span', { text: size(d.size) + (d.letters.length ? ' · ' + d.letters.join(', ') : '') }), h('span', { class: 'deep-chip ' + (d.health === 'weak' ? 'problem' : d.health === 'ok' ? 'ok' : 'none'), text: t('recHealth_' + d.health) })),
      d.offline ? h('div', { class: 'warn', text: t('boOffline') }) : d.health === 'weak' ? h('div', {}, h('div', { class: 'warn', text: t('boWeak') }), btn(t('recTitle'), 'folder', toRecover, { primary: true })) : [d.health === 'unknown' ? h('p', { class: 'help', text: t('boHealthUnknown') }) : null, d.windows.filter(w => !w.live).length ? d.windows.filter(w => !w.live).map(line) : h('p', { text: t('boNoWindows') })]);
  }
  function disksView() {
    const r = S.disks, top = h('div', { class: 'row rec-top' }, h('h2', { text: t('boHome1') }), h('span', { class: 'spacer' }), btn(t('recRefresh'), 'restart', look)), how = h('p', { class: 'help bo-how', text: t('boConnect') }); if (!r) return [top, how];
    if (r.na === 'admin') return [top, h('div', { class: 'warn', text: t('recNeedAdmin') })]; if (r.na) return [top, h('div', { class: 'warn', text: t('boOnlyWindows') })]; if (r.error) return [top, h('div', { class: 'err', text: errText(r) })];
    const other = r.disks.filter(d => !d.system || d.windows.some(w => !w.live)), own = r.disks.flatMap(d => d.windows.filter(w => w.live)); return [top, how, other.length ? h('div', { class: 'rec-disks' }, other.map(diskCard)) : h('div', { class: 'card', text: t('boNoOther') }),
      own.length ? h('div', { class: 'card rec-self' }, h('p', {}, h('b', { text: t('boOwn') }), h('br'), t('boPracticeHelp')), btn(t('boPractice'), 'check', () => check(own[0].id))) : null];
  }
  function vars(f) { const v = Object.assign({}, f.vars); if (f.code === 'updatePending' && !v.date) v.date = ''; return v; }
  const line = f => h('li', {}, h('span', { class: 'deep-chip ' + CHIP[f.level], text: t('lvl_' + f.level) }), h('span', { text: t('bo_' + f.code, vars(f)).trim() }));
  const pcName = r => [r.os.maker, r.os.model].filter(Boolean).join(' '), winName = r => [r.os.name || 'Windows', r.os.version].filter(Boolean).join(' ') + (r.os.build ? ` (${r.os.build}.${r.os.ubr || 0})` : '');
  const CURE = { registry: 'registry', bootFiles: 'bootFiles', safeMode: 'safeOff', windowsFiles: 'sysFiles', diskDriver: 'storageOn', driver: 'driverOff', update: 'updateRevert', signIn: 'signIn', space: 'space', fileSystem: 'fileSystem', sleep: 'hiberOff' };
  /** The button in the cause goes to its repair, so that the help text is read first. */
  const jump = k => { const e = box.querySelector(`[data-repair="${k}"]`); if (!e) return; const d = e.closest('details'); if (d) d.open = true; e.scrollIntoView({ block: 'center' }); e.querySelector('button').focus({ preventScroll: true }); };
  function causeCard(c, i) { const cure = c.key === 'diskDriver' && c.codes.includes('filterGone') ? 'filterFix' : CURE[c.key], may = cure && S.r.repairs.some(x => x.key === cure); return h('div', { class: 'card bo-cause' + (i ? '' : ' first') }, h('div', { class: 'row' }, h('h3', { text: t('boC_' + c.key) }), c.key === 'notDisk' ? null : h('span', { class: 'deep-chip ' + (c.sure === 'high' ? 'problem' : 'warn'), text: t('boSure_' + c.sure) })), h('p', { text: t('boCh_' + c.key) }), ['notDisk', 'hardware'].includes(c.key) ? btn(t('mgTitle'), 'settings', () => go('board')) : c.key === 'disk' ? btn(t('recTitle'), 'folder', toRecover, { primary: true }) : may ? btn(t('boR_' + cure), 'arrowDown', () => jump(cure), { primary: !i }) : null); }
  function repairRow(x) {
    const l = itemsOf(x.key); return h('div', { class: 'card bo-repair', 'data-repair': x.key }, h('div', { class: 'row' }, h('h3', { text: t('boR_' + x.key) }), x.suggested ? h('span', { class: 'deep-chip run', text: t('boSuggested') }) : null, h('span', { class: 'spacer' }), btn(t('boDo'), 'settings', () => repair(x.key), { primary: x.suggested, attrs: { 'aria-label': t('boDo') + ': ' + t('boR_' + x.key) } })), h('p', { class: 'help', text: t('boRh_' + x.key) }),
      l ? h('div', { class: 'bo-items' }, l.length ? l.map(i => { const c = h('input', { type: 'checkbox', onchange: e => { const s = ticked(x.key, l); if (e.target.checked) s.add(i.id); else s.delete(i.id); } }); c.checked = ticked(x.key, l).has(i.id); return h('label', { class: 'check-line' }, c, ' ', i.name + (i.maker ? ' · ' + i.maker : '')); }) : h('p', { class: 'help', text: t('boNoPicked') })) : null);
  }
  function resultView() {
    const r = S.r, red = r.findings.some(f => f.level === 'problem'), sug = r.repairs.filter(x => x.suggested), more = r.repairs.filter(x => !x.suggested);
    return [h('div', { class: 'row rec-top' }, h('div', {}, h('h2', { text: pcName(r) || winName(r) }), h('div', { class: 'help', text: [pcName(r) ? winName(r) : '', r.os.computer, r.lastStart ? t('boLast', { d: r.lastStart }) : ''].filter(Boolean).join(' · ') })), h('span', { class: 'spacer' }), btn(t('boToDisks'), 'arrowLeft', () => go('disks')), btn(t('boAgain'), 'restart', () => check(r.id)), btn(t('boSave'), 'save', save, { primary: !sug.length })),
      r.live ? h('div', { class: red ? 'warn' : 'ok-msg' }, t(red ? 'boPracticeBad' : 'boPracticeOk'), r.compare ? ' ' + t('boCompare', { n: r.compare.checked, bad: r.compare.wrong.length }) : '') : [h('h2', { text: t('boFound') }), causeCard(r.causes[0], 0), r.causes.length > 1 ? h('details', { class: 'bo-more' }, h('summary', { text: `${t('boAlso')}: ${r.causes.slice(1).map(c => t('boC_' + c.key)).join(' · ')}` }), r.causes.slice(1).map((c, i) => causeCard(c, i + 1))) : null],
      h('h2', { text: t('boAll') }), h('div', { class: 'card' }, r.findings.length ? h('ul', { class: 'bo-list' }, r.findings.map(line)) : h('p', { text: t('boNothing') })),
      r.repairs.length ? [h('h2', { text: t('boRepairs') }), h('p', { class: 'help', text: t('boRepairsHelp') }), sug.map(repairRow), more.length ? h('details', { class: 'bo-more' }, h('summary', { text: t('boMore') }), more.map(repairRow)) : null] : null,
      r.copies.length ? [h('h2', { text: t('boCopies') }), h('div', { class: 'card' }, r.copies.map(c => h('div', { class: 'row bo-copy' }, h('span', { text: `${t('boR_' + c.key)} · ${when(c.at)}` }), h('span', { class: 'spacer' }), btn(t('boPutBack'), 'restart', () => putBack(c)), btn(t('boForget'), 'trash', () => forget(c)))))] : null];
  }
  const boardView = () => [h('div', { class: 'row rec-top' }, h('h2', { text: t('mgTitle') }), h('span', { class: 'spacer' }), QFApp.board.data() ? btn(t('boSave'), 'save', save) : null), h('div', { class: 'card' }, QFApp.board.card(() => { S.note = null; paint(); }))];
  function workView() { const w = S.work; return [h('h2', { text: t('boPhase_' + w.phase) }), h('div', { class: 'progress' + (w.pct == null ? ' deep-prog busy' : '') }, h('i', { style: `width:${w.pct == null ? 35 : w.pct}%` })), h('p', { class: 'help', role: 'status', text: w.pct == null ? '' : w.pct + '%' }), w.stop ? btn(t(w.stopping ? 'recStopping' : 'recStop'), 'stop', () => { w.stopping = true; qf.bootStop(); paintWork(); }, { big: true, off: w.stopping }) : null]; }
  function paintWork() { if (workEl && workEl.isConnected) workEl.replaceChildren(...workView().filter(Boolean)); }
  if (can) qf.onEvent(ev => { if (ev && ev.type === 'boot-progress' && box && S.work) { S.work.pct = ev.pct; paintWork(); } });
  function paint() {
    if (!box) return; const n = S.note, y = box.scrollTop; workEl = S.work ? h('div', { class: 'card rec-work' }) : null; if (workEl) workEl.append(...workView().filter(Boolean));
    const view = workEl || h('div', {}, S.view === 'home' ? homeView() : S.view === 'disks' ? disksView() : S.view === 'result' ? resultView() : boardView());
    box.replaceChildren(h('div', { class: 'rec-in' }, h('div', { class: 'row' }, btn(t('recBack'), 'arrowLeft', close), S.view === 'home' || S.work ? null : btn(t('boHomeBack'), 'list', () => go('home')), h('h1', { text: t('boTitle') })), h('p', { class: 'help', text: t('boHelp') }), n ? h('div', { class: n.bad ? 'err' : 'ok-msg', role: 'status' }, n.text(), n.file ? [' ', btn(t('showInFolder'), 'folder', () => qf.showReport(n.file))] : null) : null, view)); box.scrollTop = S.last === S.view + !!S.work ? y : 0; S.last = S.view + !!S.work;
  }

  // ---------- report ----------
  function reportPage() {
    const st = QFApp.state, c = st.customer || {}, info = QFApp.shopInfo() || {}, r = S.view === 'result' ? S.r : (st.boot || {}).result, b = QFApp.board.data(), first = r && !r.live && st.boot && st.boot.first ? st.boot.first : r, done = (!r || r.live ? [] : (st.boot || {}).done || []).filter(x => x.ok && !x.nothing), prices = info.prices || {};
    const rec = [...new Set((first ? first.causes : []).filter(x => x.sure === 'high').map(x => FIX[x.key]).filter(Boolean))], kv = l => l.filter(x => x[1]).map(([k, v]) => h('tr', {}, h('th', { text: k }), h('td', { text: v })));
    return h('div', { class: 'report', id: 'bootPrint' }, h('div', { class: 'rhead' }, h('div', { class: 'rbrand' }, h('img', { class: 'rlogo', src: 'img/logo.png', alt: '' }), h('div', {}, info.name ? h('div', { class: 'shop', text: info.name }) : null, h('div', { class: 'contact', text: [info.address, info.phone].filter(Boolean).join(' · ') }), h('h1', { text: t('boReport') }))), h('div', { style: 'text-align:right;font-size:13px' }, h('div', { text: new Date().toLocaleString(locale()) }), c.ticket ? h('div', { text: `${t('ticket')}: ${c.ticket}` }) : null)),
      h('table', {}, kv([[t('customerName'), c.customerName], [t('phone'), c.phone], [t('technician'), c.technician], [t('boPc'), r ? pcName(r) : ''], ['Windows', r ? winName(r) : '']])),
      first ? [h('h3', { text: t('boFound') }), h('ul', {}, first.causes.filter((x, i) => !i || x.sure === 'high').map(x => h('li', {}, h('b', { text: t('boC_' + x.key) }), x.key === 'notDisk' ? '' : ` (${t('boSure_' + x.sure)})`))), h('ul', { class: 'bo-list' }, first.findings.filter(f => f.level !== 'info').map(line))] : null,
      done.length ? [h('h3', { text: t('boRepaired') }), h('ul', {}, done.map(x => h('li', { text: t('boR_' + x.key) })))] : null, b ? [h('h3', { text: `${t('boReadings')} · ${b.head}` }), h('table', { class: 'results' }, b.rows.map(x => h('tr', {}, x.slice(0, 3).map(y => h('td', { text: y }))))), b.verdict ? h('p', {}, h('b', { text: `${t('mgResult')}: ${b.verdict}` })) : null, b.notes.map(x => h('p', { text: x }))] : null,
      rec.length || (b && b.price) ? [h('h3', { text: t('boRecommend') }), h('ul', {}, rec.map(k => h('li', { text: t('price_' + k) + (+prices[k] > 0 ? ' $' + prices[k] : '') })), b && b.price ? h('li', { text: b.price }) : null)] : null, h('div', { class: 'foot', text: t('reportFooter') }));
  }
  function techText() { const r = S.view === 'result' ? S.r : (QFApp.state.boot || {}).result, b = QFApp.board.data(), out = ['QF PC Tester — PC does not start (technician detail)', new Date().toLocaleString(), '']; if (r) out.push(`${pcName(r)} | ${winName(r)} | practice: ${!!r.live} | last start ${r.lastStart || '-'} | last use ${r.lastUse || '-'}`, r.compare ? `Registry reader: ${r.compare.checked} compared, different: ${r.compare.wrong.slice(0, 40).join(', ') || 'none'}` : '', 'Causes: ' + r.causes.map(c => `${c.key}/${c.sure}`).join(', '), ...r.findings.map(f => `[${f.level}] ${f.code}: ${t('bo_' + f.code, vars(f))}${f.ev ? ' | ' + f.ev : ''}`), '', ...(r.facts || []), ''); const b0 = (QFApp.state.boot || {}); if (r && !r.live && (b0.done || []).length && b0.first) out.push('Found before the repairs:', ...b0.first.findings.map(f => `  [${f.level}] ${f.code}: ${t('bo_' + f.code, vars(f))}${f.ev ? ' | ' + f.ev : ''}`), ''); ((QFApp.state.boot || {}).done || []).forEach(x => out.push(`Repair ${x.at} ${x.key} ok=${x.ok} ${(x.names || []).join(', ')}`)); if (b) out.push('', b.head, ...b.rows.map(x => `  ${x[0]} = ${x[1]} (${x[3]})`), b.verdict, b.next, ...b.notes); return out.join('\r\n'); }
  async function save() {
    const c = QFApp.state.customer || {}, r = S.view === 'result' ? S.r : (QFApp.state.boot || {}).result, page = reportPage(); document.body.append(page); document.body.classList.add('print-boot');
    try { if (!qf || !qf.savePdf) { window.print(); return; } const d = new Date(), p = x => String(x).padStart(2, '0'), red = r && !r.live ? (QFApp.state.boot.first || r).findings.some(f => f.level === 'problem') : false; await new Promise(x => setTimeout(x, 150));
      const f = await qf.savePdf([c.ticket, c.customerName, r ? pcName(r) : '', 'no start', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`].filter(Boolean).join(' '), { ticket: c.ticket, customer: c.customerName, phone: c.phone, preset: 'boot', verdict: red ? 'fail' : 'warn', model: r ? pcName(r) : '', tech: c.technician }); if (qf.saveDeepText) await qf.saveDeepText(f.name, techText()).catch(() => {}); S.note = { text: () => t('savedTo', { file: f.name }), file: f.name };
    } catch (e) { S.note = { bad: true, text: () => t('saveFailed', { err: e.message }) }; } finally { page.remove(); document.body.classList.remove('print-boot'); } paint();
  }
  window.addEventListener('langchange', () => { if (box) paint(); });
  QFApp.openBoot = open;
})();
