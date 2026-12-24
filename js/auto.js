/* 2.5.0 Auto diagnose & fix: one button. Checks hardware and software (Auto-run tests + Deep diagnose areas), repairs what it found,
   checks again, at most 2 rounds, and continues after a restart. Decisions: auto-logic.js. Repairs: electron/fixes (fixed keys, guards there).
   state.auto = { phase, startedAt, endedAt, tried, guard, skip, facts, bad, diskStatus, restore, resumed, error }
   phase: running | stopped | interrupted (the app was closed) | restart (waiting for a restart) | done */
(function () {
  const { h } = QFApp;
  const A = window.QFAuto, D = window.QFDeep;
  const { t } = window.QFI18n;
  const qf = QFApp.qf;
  if (!qf || !qf.autoFacts || !['win32', 'darwin'].includes(qf.platform)) return;   // web version: no repairs

  const STAGES = ['hardware', 'software', 'fix', 'recheck', 'report'];
  const MAX_ROUNDS = 2, MIN_JUNK_MB = 200;
  const X = { running: false, cancel: false, stage: null, fix: null, fixPct: null, longArea: null, note: '', block: null, t0: 0 };   // only while running
  const auto = () => QFApp.state.auto || null;
  const save = () => QFApp.saveState();
  const myFixes = () => (QFApp.state.fixes || []).filter(x => x.auto);
  const results = () => { const r = {}; QFApp.visibleTests().forEach(s => { r[s.id] = QFApp.getResult(s.id); }); return r; };
  const waitFor = async ok => { while (!ok() && !X.cancel) await QFApp.sleep(500); };

  // ---------- the run ----------
  /** Everything after an await checks alive(): Stop and "New customer" end the run, and nothing lands on the next customer. */
  let session = null;
  const alive = () => !X.cancel && QFApp.state.startedAt === session;
  function stage(s) { X.stage = s; paint(); }
  async function facts() { const f = await qf.autoFacts().catch(() => null); return f || { error: 'facts' }; }
  async function areas(list) {
    await waitFor(() => !list.some(a => QFApp.deep.live[a]));   // already running from the Deep page
    if (alive()) await QFApp.deep.runAreas(list, list[0] === 'burn' ? 'night' : 'auto');
  }
  const judgeDisk = () => { const a = auto(); a.bad = A.diskBad(a.diskStatus, QFApp.state.deep); };

  async function checkHardware() {
    stage('hardware');
    const disks = await QFApp.readDisks(t).catch(() => null);
    if (!alive()) return;
    auto().diskStatus = disks && disks.list.length ? disks.status : null;
    await areas(['slow']);   // first, alone: the tests below would look like the customer's slowness
    const ar = QFApp.autorun;
    await waitFor(() => !ar.state.running);
    if (alive() && ar.plan().length) { await ar.start(); if (!ar.state.running) ar.stop(); }   // stop() on a finished run only closes its box
  }
  async function checkSoftware() {
    stage('software');
    const rest = D.AREAS.filter(a => !D.LONG.includes(a) && a !== 'slow'), first = rest.filter(a => QFApp.guide.areas().includes(a) && a !== 'parts');
    if (first.length) { await areas(first); if (!alive()) return; }   // 2.7.0: what the customer complains about comes first
    await areas(rest.filter(a => !first.includes(a)));   // the charger / USB area goes last by itself
    if (!alive()) return;
    judgeDisk();
    const asked = QFApp.guide.long().filter(a => !(QFApp.state.deep || {})[a] && !(a === 'disk' && auto().bad)), found = A.longTests(QFApp.state.deep, results(), auto().bad);
    const deep = auto().depth !== 'quick' ? ['ram', 'cores', 'diskwrite', 'gpu3d', 'heat'].filter(x => !(QFApp.state.deep || {})[x] && !(x === 'diskwrite' && (auto().bad || auto().noCopy))).concat(auto().depth === 'night' && !auto().bad ? 'burn' : []) : [];   // 3.1.0: Deep always looks at them
    for (const a of ['disk', 'ram', 'cores', 'diskwrite', 'gpu3d', 'heat', 'burn'].filter(x => asked.includes(x) || found.includes(x) || deep.includes(x))) {
      X.longArea = a; paint();
      await areas([a]);
      X.longArea = null;
      if (!alive()) return;
      if (!(QFApp.state.deep || {})[a]) (auto().skipped = auto().skipped || []).push(a);   // no result = skipped by hand
    }
    judgeDisk();
  }

  function plan(restore) {
    const a = auto(), f = Object.assign({}, a.facts);
    if (a.resumed) f.pendingRestart = false;   // some PCs always say "restart needed": one real restart is enough
    return A.planFixes({ platform: qf.platform, deep: QFApp.state.deep, results: results(), facts: f, tried: a.tried, restore, bad: a.bad, admin: !!f.admin });
  }
  async function restorePoint() {
    const st = QFApp.state;
    if (st.restoreDone === 'made' || st.restoreDone === 'recent') return true;
    if (auto().restore === false) return false;   // already tried in this run
    X.note = t('fixMakingRestore'); paint();
    await qf.fixPreview('restorePoint').catch(() => null);
    let r = await qf.fixRun('restorePoint', []).catch(() => ({ ok: false }));
    if (!r.ok && alive()) {   // 2.6.0: System Restore is off: turn it on (10 GB free, no policy against it) and try once more
      const p = await qf.fixPreview('restoreOn').catch(() => ({ ok: false }));
      const on = p.ok && alive() ? await qf.fixRun('restoreOn', []).catch(() => ({ ok: false })) : { ok: false };
      if (QFApp.state !== st) return false;
      if (on.ok) {
        (st.fixes = st.fixes || []).push({ key: 'restoreOn', auto: true, at: new Date().toISOString(), ok: true, items: [], log: on.log }); save();
        await qf.fixPreview('restorePoint').catch(() => null);
        r = await qf.fixRun('restorePoint', []).catch(() => ({ ok: false }));
      }
    }
    X.note = '';
    if (QFApp.state !== st) return false;
    if (r.ok) { st.restoreDone = r.recent ? 'recent' : 'made'; save(); }
    return !!r.ok;
  }

  /** Which items of the preview to change: never an optional one, only measured slow start-up programs. null = nothing to do. */
  function choose(key, p) {
    const items = p.items || [];
    if (key === 'cleanJunk' || key === 'macCaches') return (p.sizeMB || 0) >= MIN_JUNK_MB ? { ids: items.filter(i => !i.optional).map(i => i.id) } : null;
    if (key === 'startupOff') {
      const pick = A.pickSlowStartup(((QFApp.state.deep || {}).boot || {}).findings, items);
      return pick.length ? { ids: pick.map(x => x.id), covers: pick.map(x => x.measured) } : null;
    }
    if (['services', 'firewallOn', 'adwareOff', 'hijackOff', 'appsUpdate', 'crashDriverFix'].includes(key)) return items.length ? { ids: items.map(i => i.id) } : null;
    if (['runtimes', 'appRepair', 'winServices', 'appxFix', 'toolsFix'].includes(key)) return items.length ? { ids: items.map(i => i.id) } : null;
    if (key === 'drivers' || key === 'spoolerFix' || key === 'clockFix') return items.length ? { ids: [] } : null;
    return { ids: [] };
  }
  async function runFix(key) {
    const a = auto(), st = QFApp.state, tried = a.tried[key] || (a.tried[key] = { n: 0, ok: false });
    X.fix = key; X.fixPct = null; paint();
    try {
      const p = await qf.fixPreview(key).catch(e => ({ ok: false, error: e.message }));
      if (!alive()) return;
      tried.n++;
      if (p.na) { tried.n = A.MAX_TRIES; a.guard.push({ key, reason: p.na }); return; }   // not on this computer: listed with the reason
      const c = p.ok ? choose(key, p) : { ids: [] };
      if (!c) { tried.ok = true; return; }
      let r = p;
      if (p.ok) {
        st.fixRunning = key; save();   // closed now: the next start turns the Windows Update services on again
        r = await qf.fixRun(key, c.ids).catch(e => ({ ok: false, error: e.message }));
        delete st.fixRunning;
      }
      if (QFApp.state !== st) return;   // "New customer" meanwhile
      tried.ok = !!r.ok;
      if (r.final) tried.n = A.MAX_TRIES;
      const done = Array.isArray(r.done) ? r.done : r.ok ? c.ids : [];   // a failed repair only lists what really changed
      const names = r.names || (p.items || []).filter(i => done.includes(i.id)).map(i => i.name || t('junk_' + i.id));
      (st.fixes = st.fixes || []).push({ key, auto: true, at: new Date().toISOString(), ok: !!r.ok, freedMB: r.freedMB || 0, items: names, covers: r.ok ? c.covers : undefined,
        error: r.stopped ? 'stopped' : r.error || (r.ok ? '' : 'unknown'), renamed: r.renamed, needsRestart: r.needsRestart || undefined, verified: r.verified || undefined, left: r.left, log: r.log });
      save();
    } finally { X.fix = null; X.fixPct = null; paint(); }
  }

  async function fixRounds() {
    for (let round = 1; round <= MAX_ROUNDS && alive(); round++) {
      stage('fix');
      const f = await facts();
      if (!alive()) return;
      auto().facts = f; judgeDisk();
      let restore = true;
      const wanted = plan(true);
      if (wanted.run.length && qf.platform === 'win32') restore = await restorePoint();
      if (!alive()) return;
      auto().restore = restore;
      const p = plan(restore);
      auto().skip = p.skip; save();
      if (!p.run.length) return;
      for (const key of p.run) { await runFix(key); if (!alive()) return; }
      stage('recheck');
      const list = A.recheckAreas(p.run.filter(k => myFixes().some(x => x.key === k && x.ok)));
      if (list.length) await areas(list);
      if (!alive()) return;
      auto().facts = await facts();
    }
    if (alive()) auto().skip = plan(auto().restore).skip;
  }

  function finish() {
    const st = QFApp.state, a = st.auto, same = st.startedAt === session;
    const cancelled = X.cancel;
    Object.assign(X, { running: false, cancel: false, stage: null, fix: null, longArea: null, note: '' });
    clearInterval(X.timer);
    if (!same || !a) { paint(); return; }
    a.endedAt = new Date().toISOString();
    const waits = myFixes().some(x => x.ok && x.needsRestart && !x.restarted) || (a.skip || []).some(s => s.reason === 'pendingRestart') ||
      (!a.resumed && a.facts && a.facts.pendingRestart && myFixes().length > 0);
    a.phase = cancelled ? 'stopped' : waits ? 'restart' : 'done';
    save(); QFApp.renderNav(); paint();
    const s = summary();
    if (!cancelled) QFApp.alertDone(t('autoTitle'), t('autoDoneLine', { fixed: s.fixed.length, not: s.notFixed.length, hw: s.hardware.length, you: s.needsYou.length }));
    const c = QFApp.current(); if (c && c.kind === 'report') QFApp.rerender();
  }
  async function go(work) {
    session = QFApp.state.startedAt;
    Object.assign(X, { running: true, cancel: false, block: null, note: '', t0: Date.now() });
    clearInterval(X.timer); X.timer = setInterval(paint, 1000);
    QFApp.renderNav(); paint();
    try { await work(); } catch (e) { console.warn('auto', e); if (auto()) auto().error = String(e && e.message || e); }
    finish();
  }

  const depth = () => (['deep', 'night'].includes(localStorage.getItem('qf.autoDepth')) ? localStorage.getItem('qf.autoDepth') : 'quick');
  async function start() {
    if (X.running || X.starting) return;
    X.starting = true; X.block = null; paint();
    const f = await facts();
    X.starting = false;
    X.block = A.startBlock(f);
    if (X.block) { paint(); return; }
    const st = QFApp.state, copy = depth() === 'quick' || QFApp.deep.copyAllowed();
    if (st.auto && st.auto.phase === 'restart' && qf.clearResume) qf.clearResume().catch(() => {});
    st.autoStartDone = true;   // the Start page countdown must not start a second run
    st.auto = { phase: 'running', depth: depth(), noCopy: !copy, startedAt: new Date().toISOString(), tried: {}, guard: [], skip: [], facts: f, bad: false, diskStatus: null, restore: null };
    save();
    await go(async () => {
      for (const step of [checkHardware, checkSoftware, fixRounds]) { if (!alive()) return; await step(); }
      if (alive()) stage('report');
    });
  }
  function stop() {
    if (!X.running || X.cancel) return;
    X.cancel = true;
    if (QFApp.autorun.state.running) QFApp.autorun.stop();
    QFApp.deepStopAll();
    if (X.fix) qf.fixStop(X.fix).catch(() => {});
    paint();
  }

  // ---------- restart and resume ----------
  async function restartNow() {
    const a = auto();
    if (!a || X.running || X.restarting) return;
    X.restarting = true; X.note = t('autoRestarting'); a.restartAskedAt = new Date().toISOString(); save(); paint();
    const r = await qf.restartResume().catch(e => ({ ok: false, error: e.message }));
    X.restarting = false; X.note = r.ok ? t(r.reopen ? 'autoRestarting' : 'autoReopenByHand') : t('autoRestartFailed'); paint();
  }
  async function resume() {
    const a = auto();
    let f = await facts();
    const bootMs = Date.parse(f.bootedAt);
    if (!(bootMs > Date.parse(a.endedAt))) { X.notRestarted = true; QFApp.goTo('auto'); return; }   // opened again without a restart
    a.phase = 'running'; a.resumed = true; save();
    QFApp.goTo('auto');
    await go(async () => {
      stage('recheck');
      const memWaits = () => myFixes().some(x => x.key === 'memDiag' && x.needsRestart && !x.restarted) && !f.memResult;
      for (let i = 0; i < 6 && memWaits() && alive(); i++) { X.note = t('autoWaitMem'); paint(); await QFApp.sleep(15000); f = await facts(); }   // Windows writes the result a little after sign-in
      X.note = '';
      if (!alive()) return;
      a.facts = f; A.closeAfterRestart(QFApp.state.fixes, f); save();
      await areas([...new Set([...A.recheckAreas(myFixes().filter(x => x.ok).map(x => x.key)), 'net', 'devices'])]);
      if (alive()) await fixRounds();
      if (alive()) stage('report');
    });
  }
  function resumeOnStart() {
    const a = auto();
    if (!a) return;
    if (a.phase === 'running') { a.phase = 'interrupted'; a.endedAt = new Date().toISOString(); save(); }
    if (a.phase === 'restart') resume();
  }

  // ---------- results as text ----------
  function summary() {
    const a = auto();
    if (!a) return { fixed: [], notFixed: [], hardware: [], needsYou: [] };
    const ran = new Set(myFixes().map(x => x.key));
    const skip = [...(a.guard || []), ...(a.skip || [])].filter((s, i, all) => !ran.has(s.key) && all.findIndex(x => x.key === s.key) === i);
    return A.summarize({ auto: Object.assign({}, a, { skip }), fixes: QFApp.state.fixes, deep: QFApp.state.deep, causes: D.causes(QFApp.state.deep, results(), 99), results: results() });
  }
  const has = k => t(k) !== k;
  const gb = mb => Math.round(mb / 102.4) / 10;
  const price = fix => { const p = +(((QFApp.shopInfo() || {}).prices) || {})[fix]; return p > 0 ? '$' + p : ''; };
  const testName = id => t((QFApp.steps.find(s => s.id === id) || {}).titleKey || id);
  /** One line of a list: { main, sub, chip, cls }. */
  function rowText(list, r) {
    if (list === 'fixed') return { main: t('fix_' + r.key), chip: t('how_' + r.how), cls: r.how === 'checked' ? 'ok' : 'warn',
      sub: [r.freedMB ? t('fixFreed', { gb: gb(r.freedMB) }) : '', r.items.length && !['cleanJunk', 'macCaches'].includes(r.key) ? r.items.join(', ') : ''].filter(Boolean).join(' · ') };
    if (list === 'notFixed') return { main: t('fix_' + r.key), chip: t('how_' + r.how), cls: 'problem', sub: r.how === 'still' ? t('autoStillThere') : (has('autoErr_' + r.error) ? t('autoErr_' + r.error) : t('autoErr_unknown')) + (r.left && r.left.length ? ' (' + r.left.join(', ') + ')' : '') + (r.items.length ? ' ' + t('autoPartly', { list: r.items.join(', ') }) : '') };
    if (r.kind === 'cause') return { main: t('mlc_' + r.cause) + ' → ' + t('price_' + r.fix), chip: t('conf_' + r.level), cls: r.level === 'high' ? 'problem' : r.level === 'medium' ? 'warn' : 'none', sub: price(r.fix) };
    if (r.kind === 'test') return { main: testName(r.test), chip: t('fail'), cls: 'problem', sub: '' };
    if (r.kind === 'backup') return { main: t('autoBackup'), chip: t('autoFirst'), cls: 'problem', sub: t('autoBackupWhy') };
    if (r.kind === 'skip') return { main: t('fix_' + r.key), chip: t('autoSkipped'), cls: 'warn', sub: t('autoWhy_' + r.reason) };
    if (r.kind === 'skippedTest') return { main: t('autoNotTested', { area: t('area_' + r.area) }), chip: t('autoSkipped'), cls: 'none', sub: t('autoNotTestedWhy') };
    if (r.kind === 'device') return { main: t('autoDevice', { name: r.name }), chip: t('lvl_warn'), cls: 'warn', sub: t('autoDeviceAdvice', { code: r.code }) };
    return { main: QFApp.deepFinding(r).title, chip: t('lvl_' + r.level), cls: r.level, sub: QFApp.deepFinding(r).advice };
  }
  const LISTS = [['fixed', 'autoListFixed'], ['notFixed', 'autoListNot'], ['hardware', 'autoListHw'], ['needsYou', 'autoListYou']];
  function listsView(s, compact) {
    return LISTS.map(([k, title]) => (compact && !s[k].length ? null : h('div', { class: 'auto-list auto-' + k },
      h('h3', { text: `${t(compact && k === 'needsYou' ? 'autoListTodo' : title)} (${s[k].length})` }),   // the report is also read by the customer
      s[k].length ? h('ul', {}, s[k].map(r => { const x = rowText(k, r); return h('li', {}, h('div', { class: 'auto-row' }, h('b', { text: x.main }), h('span', { class: 'deep-chip ' + x.cls, text: x.chip })), x.sub ? h('div', { class: 'help small', text: x.sub }) : null); }))
        : h('p', { class: 'help', text: t('autoListNone') }))));
  }

  // ---------- screen ----------
  let box = null;
  const status = () => (X.running ? 'running' : auto() ? auto().phase : 'idle');
  /** What runs right now: one line each. */
  function nowLines() {
    if (X.note) return [X.note];
    if (X.fix) return [t('fix_' + X.fix) + (X.fixPct != null ? ` ${X.fixPct}%` : '')];
    const ar = QFApp.autorun.state;
    if (ar.running) return [testName(ar.queue[ar.index]) + ` ${Math.round(ar.progress * 100)}%`];
    const live = QFApp.deep.live;
    return Object.keys(live).map(a => t('area_' + a) + (live[a].pct != null ? ` ${Math.round(live[a].pct)}%` : '') + (live[a].eta ? ' · ' + t('deepEta', { min: Math.max(1, Math.round(live[a].eta / 60)) }) : ''));
  }
  function stagesView() {
    const a = auto(), cur = X.running ? STAGES.indexOf(X.stage) : a && (a.phase === 'done' || a.phase === 'restart') ? STAGES.length : -1;
    const fixes = myFixes().filter(x => a && x.at >= a.startedAt);
    return h('ol', { class: 'auto-stages' }, STAGES.map((s, i) => h('li', { class: i < cur ? 'done' : i === cur ? 'now' : '' },
      h('span', { class: 'auto-num' }, i < cur ? QFIcon('check') : String(i + 1)), h('div', {}, h('b', { text: t('autoStage_' + s) }),
        i === cur ? (nowLines().length ? nowLines() : ['…']).map(x => h('div', { class: 'help', text: x })) : null,
        s === 'fix' && fixes.length ? h('div', { class: 'help small', text: t('autoFixCount', { ok: fixes.filter(x => x.ok).length, n: fixes.length }) }) : null))));
  }
  const btn = (key, icon, fn, primary) => h('button', { class: 'btn big' + (primary ? ' primary' : ''), type: 'button', onclick: fn }, QFIcon(icon), t(key));
  function paint() {
    if (!box || !box.isConnected) return;
    const st = status(), a = auto(), out = [];
    if (X.block === 'charger') out.push(h('div', { class: 'warn', text: t('autoCharger') }));
    if (QFApp.state.noAdmin && qf.platform === 'win32' && st !== 'running') out.push(h('div', { class: 'warn', text: t('autoNoAdmin') }));
    if (st === 'running') {
      const min = Math.floor((Date.now() - X.t0) / 60000);
      out.push(h('div', { class: 'card' }, stagesView(), h('p', { class: 'help', text: t(X.cancel ? 'autoStopping' : 'autoKeepOpen') + ' · ' + t('deepMin', { n: min }) }),
        h('div', { class: 'row' }, h('button', { class: 'btn big', type: 'button', disabled: X.cancel, onclick: stop }, QFIcon('stop'), t('deepStop')),
          X.longArea ? h('button', { class: 'btn big', type: 'button', onclick: () => QFApp.deep.stopArea(X.longArea) }, QFIcon('skip'), t('autoSkipLong')) : null)));
    } else if (st === 'idle') {
      out.push(h('div', { class: 'card' }, h('ul', { class: 'auto-what' }, ['autoWhat1', 'autoWhat2', 'autoWhat3', 'autoWhat4'].map(k => h('li', { text: t(qf.platform === 'darwin' && k === 'autoWhat2' ? 'autoWhat2mac' : k) }))),
        h('div', { class: 'depth', role: 'radiogroup', 'aria-label': t('depthTitle') }, ['quick', 'deep', 'night'].map(d => h('button', { class: 'btn guide-chip' + (depth() === d ? ' on' : ''), type: 'button', role: 'radio', 'aria-checked': String(depth() === d), onclick: () => { localStorage.setItem('qf.autoDepth', d); paint(); } }, h('b', { text: t('depth_' + d) }), ' ', t('autoDepth_' + d)))),
        h('button', { class: 'btn primary big auto-go', type: 'button', disabled: X.starting || !!(QFApp.prove && QFApp.prove.running()), onclick: start }, QFIcon('play'), t(X.starting ? 'autoPreparing' : 'autoStart'))));
    } else {
      const s = summary();
      const msg = { done: ['ok-msg', 'autoPhase_done'], restart: ['warn', X.notRestarted ? 'autoNotRestarted' : 'autoPhase_restart'], stopped: ['warn', 'autoPhase_stopped'], interrupted: ['warn', 'autoPhase_interrupted'] }[st];
      out.push(h('div', { class: msg[0], text: t(msg[1]) }));
      if (X.note) out.push(h('div', { class: 'warn', text: X.note }));
      if (a.error) out.push(h('div', { class: 'err', text: t('autoError', { err: a.error }) }));
      out.push(h('div', { class: 'row auto-actions' },
        st === 'restart' ? h('button', { class: 'btn big primary', type: 'button', disabled: !!X.restarting, onclick: restartNow }, QFIcon('restart'), t('autoRestart')) : null,
        btn('autoOpenReport', 'file', () => QFApp.goTo('report'), st === 'done'), btn('autoAgain', 'play', start, st === 'stopped' || st === 'interrupted')));
      if (st === 'restart') out.push(h('p', { class: 'help', text: t('autoRestartHelp') }));
      out.push(h('div', { class: 'card auto-lists' }, listsView(s)));
    }
    if (st !== 'running') {   // 2.7.0: complaint and hand tests
      const pick = QFApp.guide.picker(paint), tests = QFApp.guide.card(paint);
      if (st === 'idle') out.unshift(...[h('div', { class: 'card' }, pick), tests].filter(Boolean)); else out.push(...[h('div', { class: 'card' }, pick), tests].filter(Boolean));   // 4.9.0 the button stands right under the complaint
    }
    box.replaceChildren(...out);
  }
  QFApp.registerAuto({ id: 'auto', titleKey: 'autoTitle', render(el) {
    box = h('div');
    el.append(h('h1', { text: t('autoTitle') }), h('p', { class: 'help', text: t('autoHelp') }), box);
    paint();
  } });

  qf.onEvent(ev => { if (ev && ev.type === 'fix-progress' && ev.key === X.fix) { X.fixPct = Math.max(0, Math.min(100, Math.round(ev.pct))); paint(); } });

  // ---------- report and technician text ----------
  function reportSection() {
    const a = auto();
    if (!a || X.running) return null;
    const s = summary();
    return h('div', { class: 'auto-report auto-lists' }, h('h3', { text: t('autoTitle') }),
      a.phase !== 'done' ? h('div', { class: 'deep-rline', text: t(a.phase === 'restart' ? 'autoPhase_restart' : 'autoPhase_' + a.phase) }) : null, listsView(s, true));
  }
  function techText() {
    const a = auto();
    if (!a) return '';
    const s = summary(), lines = ['== ' + t('autoTitle') + ` [${a.startedAt} - ${a.endedAt || '?'}] ${a.phase}${a.resumed ? ', resumed after restart' : ''}`,
      `  disk: ${a.diskStatus || '?'}${a.bad ? ' (failing: no repairs)' : ''}   restore point: ${QFApp.state.restoreDone || 'no'}`];
    LISTS.forEach(([k, title]) => { lines.push('  ' + t(title) + ':'); s[k].forEach(r => { const x = rowText(k, r); lines.push(`    - ${x.main} [${x.chip}]${x.sub ? ' ' + x.sub : ''}`); }); });
    myFixes().forEach(x => lines.push(`  ${x.at} ${x.key} ok=${x.ok}${x.error ? ' ' + x.error : ''}${x.renamed && x.renamed.length ? ' renamed: ' + x.renamed.join(', ') : ''}${x.log ? ' | ' + x.log.join('; ') : ''}`));
    return lines.join('\r\n') + '\r\n\r\n';
  }
  /** Repairs the customer may be told are done (not waiting for a restart, not failed). */
  const fixedKeys = () => (auto() ? summary().fixed.filter(x => x.how !== 'restart').map(x => x.key) : []);

  const repairState = f => (auto() ? A.repairState(QFApp.state.fixes, QFApp.state.deep, f) : null);

  QFApp.auto = { repairState, start, stop, stopping: () => X.running && X.cancel, running: () => X.running, status, resumeOnStart, report: reportSection, techText, fixedKeys, summary,
    dot: () => ({ running: 'pending', idle: 'pending', done: 'pass', restart: 'warn', stopped: 'warn', interrupted: 'warn' }[status()]) };
})();
