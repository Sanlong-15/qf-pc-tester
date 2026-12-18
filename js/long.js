/* 3.4.0: full-window screens for the restart test (it goes on after every start of the PC) and for "Battery until empty"; results that arrive after the PC went off. */
(function () {
  const { h } = QFApp, { t } = window.QFI18n, qf = QFApp.qf, sleep = ms => new Promise(r => setTimeout(r, ms)); let box = null;
  const WAIT = +window.QF_LOOP_WAIT || 30;
  const clock = s => `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}`;
  function show(title, lines, stop, extra) { if (!box) { box = h('div', { class: 'lp-wrap no-print', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }); document.body.append(box); } box.replaceChildren(h('div', { class: 'lp-in' }, h('h1', { text: title }), extra || null, lines.filter(Boolean).map(x => h('p', { class: 'lp-line', role: 'status', text: x })), stop ? h('button', { type: 'button', class: 'btn big primary', onclick: stop }, QFIcon('stop'), t('stop')) : null)); }
  const hide = () => { if (box) { box.remove(); box = null; } };
  const bar = (n, m) => h('div', { class: 'progress' }, h('i', { style: `width:${Math.round(n / m * 100)}%` }));

  // ---------- restart test ----------
  /** Starts it. The PC goes down; only a problem comes back here. */
  async function restarts(n) {
    QFApp.state.loopFor = QFApp.state.startedAt; QFApp.state.autoStartDone = true; QFApp.saveState(); show(t('area_restarts'), [t('lpGoing')], null); const r = await qf.loopStart(n); if (!r.going) { hide(); return r; }
    await sleep((+window.QF_LOOP_STUCK || 180) * 1000); const x = await qf.loopNext('stop'); hide(); return x.facts && x.facts.runs.length ? x.facts : { na: 'restartNo' };   // still here after 3 minutes: a program said no
  }
  function finish(facts) { const mine = !QFApp.state.loopFor || QFApp.state.loopFor === QFApp.state.startedAt; delete QFApp.state.loopFor; QFApp.saveState(); hide(); if (!facts || !mine) return; QFApp.deep.keep('restarts', facts, 'loop'); QFApp.goTo('deep'); }
  /** After every start of the PC. */
  async function goOn(s) {
    QFApp.state.autoStartDone = true; QFApp.saveState(); let stopped = false; const title = n => t('lpRestart', { n, m: s.n }), stop = async () => { if (stopped) return; stopped = true; show(title(s.done), [t('lpStopping')], null); finish((await qf.loopNext('stop')).facts); };
    show(title(s.done + 1), [t('lpLooking')], stop, bar(s.done, s.n)); const k = await qf.loopNext('look'); if (stopped) return; if (k.done) return finish(k.facts); if (k.over) return finish((await qf.loopNext('go')).facts);
    const l = k.last || {}, bad = [l.cut || l.starts > 1 ? t('lpWasHang') : '', l.blue ? t('lpWasBlue') : '', (l.gone || []).length ? t('lpWasGone', { names: l.gone.join(', ') }) : ''].filter(Boolean);
    let left = WAIT; const off = qf.onEvent ? qf.onEvent(ev => { if (ev && ev.type === 'unlock-screen') left = Math.max(left, 60); }) : null;   // somebody signed in: time to press Stop
    for (; left > 0 && !stopped; left--) { const i = left; show(title(k.count), [bad.length ? bad.join(' ') : t('lpWasOk', { sec: l.sec }), t('lpNext', { s: i })], stop, bar(k.count, k.n)); await sleep(1000); } if (off) off(); if (stopped) return;
    show(title(k.count), [t('lpGoing')], null, bar(k.count, k.n)); const g = await qf.loopNext('go'); if (g.done) return finish(g.facts); await sleep((+window.QF_LOOP_STUCK || 180) * 1000); finish((await qf.loopNext('stop')).facts);
  }

  // ---------- battery until empty ----------
  /** The same light work on every PC: a moving picture and a little calculating, like watching a video. */
  async function drain(go) {
    const c = h('canvas', { width: 640, height: 360, class: 'lp-film', 'aria-hidden': 'true' }), g = c.getContext('2d'), t0 = Date.now(); let on = true, pct = null, bat = null; const el = () => (Date.now() - t0) / 1000;
    const draw = () => { if (!on) return; const x = el(); for (let i = 0; i < 24; i++) { g.fillStyle = `hsl(${(i * 15 + x * 40) % 360} 70% 55%)`; g.fillRect((i * 27 + x * 60) % 660 - 20, 40 + 120 * Math.sin(x + i / 3) + 120, 22, 120); } g.fillStyle = 'rgba(20,24,40,.25)'; g.fillRect(0, 0, 640, 360); requestAnimationFrame(draw); }; draw();
    const work = setInterval(() => { const e = performance.now() + 120; let k = 0; while (performance.now() < e) k += Math.sqrt(k + 1); }, 1000); try { bat = navigator.getBattery ? await navigator.getBattery() : null; } catch (e) { /* not told */ }
    const paint = () => { pct = bat ? Math.round(bat.level * 100) : null; show(t('area_drain'), [(pct == null ? '' : pct + ' %  ·  ') + t('drRunning', { h: clock(el()) }), t('drHands')], () => qf.deepStop('drain'), c); }; paint(); const tick = setInterval(paint, 15000);
    try { return await go(); } finally { on = false; clearInterval(work); clearInterval(tick); hide(); }
  }
  QFApp.long = { restarts, drain };

  // ---------- at every start of the app ----------
  if (qf && qf.loopState) setTimeout(async () => {
    const session = QFApp.state.startedAt; qf.longLast().then(l => { for (const a of ['drain', 'sleeps']) if (l && l[a] && QFApp.state.startedAt === session) QFApp.deep.keep(a, l[a], 'blackbox'); }).catch(() => {}); const s = await qf.loopState().catch(() => null); if (s) goOn(s).catch(() => hide());
  }, 800);
})();
