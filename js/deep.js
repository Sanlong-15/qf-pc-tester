/* 2.3.0 Deep diagnose step: 8 area cards, Run all / Run / Stop, progress for long tests, "Check deeper" on failing tests,
   Auto-run follow-up, the report section and the technician text file. Facts come from electron/deep/collect.js,
   verdicts from app/js/deep-logic.js. Results live in state.deep[area]. Reads only; nothing on the PC is changed. */
(function () {
  const { h } = QFApp;
  const D = window.QFDeep;
  const { t } = window.QFI18n;
  const qf = QFApp.qf;
  const ANALYZE = { crashes: 'analyzeCrashes', sysfiles: 'analyzeSysFiles', security: 'analyzeSecurity', slow: 'analyzeSlowness',
    hw: 'analyzeHwErrors', disk: 'analyzeDiskScan', ram: 'analyzeRam', battery: 'analyzeBattery',
    net: 'analyzeNetwork', gpu: 'analyzeGpu', heat: 'analyzeHeat', drivers: 'analyzeDrivers',
    secsetup: 'analyzeSecSetup', diskuse: 'analyzeDiskUse', boot: 'analyzeBoot', devices: 'analyzeDevices' };
  const HEAVY = ['sysfiles', 'security', 'gpu'];   // never two of these at once
  const stopFlag = {};   // page-side tests (graphics memory, heat) check this
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const heatMinutes = () => [10, 20, 30].includes(+localStorage.getItem('qf.heatMin')) ? +localStorage.getItem('qf.heatMin') : 10;

  /** Graphics memory test (WebGL2): fill 16 MB textures with a known pattern up to ~60 % of the graphics memory, read back, compare. */
  async function vramTest(vramMB, onProg, freeRamMB) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 4;
    const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: false });
    if (!gl) return { na: 'webgl' };
    let lost = false;
    canvas.addEventListener('webglcontextlost', e => { lost = true; e.preventDefault(); });
    const S = 2048, MB = S * S * 4 / 1048576;
    // up to 60 % of graphics memory, max 2 GB, and never more than a quarter of free system RAM (integrated graphics share it)
    const capMB = Math.min(2048, Math.round((vramMB || 1024) * 0.6), freeRamMB ? Math.round(freeRamMB * 0.25) : 2048);
    const n = Math.floor(Math.max(128, capMB) / MB);
    const seed = Date.now() & 255, buf = new Uint8Array(S * S * 4), texs = [];
    try {
      for (let i = 0; i < n && !stopFlag.gpu && !lost; i++) {
        D.fillVram(buf, seed, i);
        const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        if (gl.isContextLost()) return { na: 'contextLost', testedMB: Math.round(texs.length * MB) };   // driver gave up: not a fault
        if (gl.getError() !== gl.NO_ERROR) { gl.deleteTexture(tx); break; }   // memory full: test what fitted
        texs.push(tx); onProg(Math.round((i + 1) / n * 50)); await sleep(0);
      }
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      let errors = 0;
      for (let i = 0; i < texs.length && !stopFlag.gpu && !lost; i++) {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texs[i], 0);
        gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) return { na: 'contextLost', testedMB: Math.round(texs.length * MB) };   // buffer not filled: never count it
        errors += D.checkVram(buf, seed, i);
        onProg(50 + Math.round((i + 1) / texs.length * 50)); await sleep(0);
      }
      if (stopFlag.gpu) return { na: 'stopped' };
      return { testedMB: Math.round(texs.length * MB), errors, lost };
    } finally {
      texs.forEach(tx => { try { gl.deleteTexture(tx); } catch (e) { /* gone */ } });
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose && !lost) lose.loseContext();
    }
  }

  /** Heat over time: full CPU load (the Cooling test's workers), CPU/GPU temperature and speed every 5 s. */
  /** A sensor read that never answers (broken WMI) must not hang the heat loop: give up after ms. */
  const withTimeout = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), sleep(ms).then(() => null)]);
  /** Something else loading the CPU (Auto-run, Cooling stress, virus scan, system file check) spoils the measurement. */
  const otherLoad = () => !!((QFApp.autorun && QFApp.autorun.state.running) || localStorage.getItem('qf.stressRunning') || live.security || live.sysfiles || live.ram);
  async function heatTest(minutes, onProg) {
    if (!QFApp.cpuLoad) return { na: 'notRun' };
    if (otherLoad()) return { na: 'clash' };   // refuse to start beside another CPU load
    let rates = [], clash = false, gpuHasTemp = null;
    const stop = QFApp.cpuLoad.startLoad(QFApp.cpuLoad.threads(), r => rates.push(r));
    const perf = [], times = [], temps = [], gpuTemps = [], total = minutes * 60, t0 = Date.now();
    try {
      while ((Date.now() - t0) / 1000 < total && !stopFlag.heat) {
        await sleep(5000);
        if (stopFlag.heat) break;
        if (otherLoad()) clash = true;
        perf.push(rates.length ? rates.reduce((a, b) => a + b, 0) / rates.length : NaN); rates = [];
        times.push(Math.round((Date.now() - t0) / 1000));
        const sn = await withTimeout(qf.getSensors(), 4000);
        temps.push(sn && sn.cpuTemp != null ? sn.cpuTemp : null);
        // GPU temperature: asked once; kept only if the PC reports one (on Windows that is mostly NVIDIA), as each read is heavy
        if (gpuHasTemp !== false && qf.getGpuSensors) {
          const gs = await withTimeout(qf.getGpuSensors(), 4000);
          const g = gs && gs.gpuTemp != null ? gs.gpuTemp : null;
          if (gpuHasTemp === null) gpuHasTemp = g != null;
          gpuTemps.push(g);
        }
        const el = (Date.now() - t0) / 1000;
        onProg(Math.min(100, Math.round(el / total * 100)), Math.max(0, Math.round(total - el)));
      }
    } finally { stop(); }
    if (stopFlag.heat && (times[times.length - 1] || 0) < 180) return { na: 'stopped' };   // under 3 minutes says nothing
    return { minutes: Math.round((Date.now() - t0) / 60000), perf, times, temps, gpuTemps, clash };
  }
  const QUICK = D.AREAS.filter(a => !D.LONG.includes(a));
  const live = {};   // area -> { pct, eta } while running (survives page changes; the work runs in the main process)
  let cardsEl = null, headEl = null, causeEl = null, fixEl = null;

  const can = () => !!(qf && qf.deepRun);
  function store() { const st = QFApp.state; if (!st.deep) st.deep = {}; return st.deep; }
  const has = k => t(k) !== k;

  // ---------- running ----------
  async function runArea(area, by) {
    if (!can() || live[area]) return;
    const session = QFApp.state.startedAt;
    live[area] = { pct: null, eta: null };
    paint();
    let facts;
    stopFlag[area] = false;
    const prog = (pct, eta) => { if (live[area]) { live[area] = { pct, eta: eta == null ? null : eta }; paint(); } };
    try {
      if (area === 'heat') facts = await heatTest(heatMinutes(), prog);
      else if (area === 'gpu') {
        const base = await qf.deepRun('gpu');
        const vram = base && !base.na ? await vramTest(base.vramMB, prog, base.freeRamMB) : { na: (base && base.na) || 'error' };
        facts = vram.na === 'stopped' ? vram : { tdr: base ? base.tdr : null, vram };
      } else facts = await qf.deepRun(area);
    } catch (e) { facts = { na: 'error', error: String(e && e.message || e) }; }
    delete live[area];
    if (facts && (facts.na === 'stopped' || facts.na === 'busy')) { paint(); return; }   // keep the previous result
    if (QFApp.state.startedAt !== session) { paint(); return; }   // "New customer" was pressed meanwhile: not this customer's result
    const r = D[ANALYZE[area]](facts || { na: 'error' });
    store()[area] = { level: r.level, na: r.na || null, findings: r.findings, ranAt: new Date().toISOString(), by: by || 'button', detail: techDetail(facts) };
    QFApp.saveState(); QFApp.renderNav(); paint();
    if (QFApp.liveSoon) QFApp.liveSoon();
  }
  /** System files and the virus scan are the slow ones: they run beside the quick areas, which run one after another. */
  async function runAreas(list, by) {
    // Slowness goes first, alone: the virus scan and system file check would otherwise be measured as the customer's load.
    if (list.includes('slow')) await runArea('slow', by);
    list = list.filter(a => a !== 'slow');
    const long = list.filter(a => D.LONG.includes(a)), heavy = list.filter(a => HEAVY.includes(a));
    const light = list.filter(a => !long.includes(a) && !heavy.includes(a));
    const chain = async arr => { for (const a of arr) await runArea(a, by); };
    const pool = async (arr, n) => { const q = arr.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await runArea(q.shift(), by); })); };
    // up to 3 at once: one heavy area + two light ones; long tests run on their own
    await Promise.all([...long.map(a => runArea(a, by)), chain(heavy), pool(light, 2)]);
  }
  /** Run all for this repair type, skipping results from this visit that are still fresh (under 2 h). */
  function runAllList() {
    const fresh = D.freshAreas(store(), Date.now());
    return D.presetAreas(QFApp.preset()).filter(a => !live[a] && !fresh.has(a));
  }
  function stopArea(area) { stopFlag[area] = true; if (qf && qf.deepStop) qf.deepStop(area); }

  if (qf && qf.onEvent) qf.onEvent(ev => {
    if (!ev || ev.type !== 'deep-progress' || !live[ev.area]) return;
    live[ev.area] = { pct: ev.pct, eta: ev.etaSec };
    paint();
  });

  // ---------- technician detail (kept out of the customer report) ----------
  function techDetail(facts) {
    if (!facts) return '';
    const f = Object.assign({}, facts);
    delete f.procs;   // long and personal; suspicious ones are already findings
    let s = JSON.stringify(f);
    const home = facts.home;
    if (home) {
      const esc = JSON.stringify(home).slice(1, -1);
      const rep = /\\/.test(home) ? '%USERPROFILE%' : '~';
      s = s.split(esc).join(rep);
      const lo = s.toLowerCase(), le = esc.toLowerCase();
      let i; while ((i = lo.indexOf(le)) >= 0) s = s.slice(0, i) + rep + s.slice(i + esc.length);   // other letter case
    }
    return s.slice(0, 20000);
  }
  function techText() {
    const st = QFApp.state, deep = st.deep || {}, c = st.customer || {};
    const lines = ['QF PC Tester — Deep diagnosis (technician detail)', `Ticket: ${c.ticket || '-'}   Customer: ${c.customerName || '-'}   ${new Date().toLocaleString()}`, ''];
    for (const a of D.AREAS) {
      const r = deep[a];
      if (!r) continue;
      lines.push(`== ${t('area_' + a)}: ${t('lvl_' + r.level)}${r.na ? ' (' + naText(r.na) + ')' : ''}   [${r.ranAt}, by ${r.by || '?'}]`);
      for (const f of r.findings || []) {
        lines.push(`  - [${t('lvl_' + f.level)}] ${findingTitle(f)}`);
        if (f.evidence) lines.push(`      ${f.evidence}`);
        if (has('dpa_' + f.code)) lines.push(`      → ${t('dpa_' + f.code, varsText(f.vars))}`);
      }
      if (r.detail) lines.push('  raw: ' + r.detail);
      lines.push('');
    }
    return lines.join('\r\n');
  }

  // ---------- text ----------
  const naText = na => (has('na_' + na) ? t('na_' + na) : t('na_unknown'));
  function varsText(v) {
    const o = Object.assign({}, v || {});
    if (o.cause) o.cause = t('cause_' + o.cause); else if ('cause' in o) o.cause = t('na_unknown');
    if (o.reason) o.reason = naText(o.reason);
    return o;
  }
  const findingTitle = f => t('dp_' + f.code, varsText(f.vars));

  // ---------- page ----------
  function chip(level, running) {
    if (running) return h('span', { class: 'deep-chip run', text: t('deepRunning') });
    if (!level) return h('span', { class: 'deep-chip none', text: t('deepNotRun') });
    return h('span', { class: 'deep-chip ' + level, text: t('lvl_' + level) });
  }
  function card(area) {
    const r = store()[area], run = live[area];
    const head = h('div', { class: 'deep-head' },
      h('h3', { text: t('area_' + area) }),
      D.LONG.includes(area) ? h('span', { class: 'deep-long', text: t('deepLongTest') }) : null,
      h('span', { class: 'spacer' }), chip(r && r.level, !!run));
    const body = [h('p', { class: 'help', text: t('areah_' + area) })];
    if (run) {
      const pct = run.pct == null ? null : Math.max(0, Math.min(100, Math.round(run.pct)));
      body.push(h('div', { class: 'progress deep-prog' + (pct == null ? ' busy' : '') }, h('i', { style: `width:${pct == null ? 35 : pct}%` })),
        h('p', { class: 'help', text: [pct != null ? t('deepPct', { pct }) : t('deepRunning'), run.eta ? t('deepEta', { min: Math.max(1, Math.round(run.eta / 60)) }) : null].filter(Boolean).join(' · ') }));
    } else if (r) {
      if (r.na) body.push(h('p', { class: 'deep-na', text: naText(r.na) }));
      body.push(h('ul', { class: 'deep-findings' }, (r.findings || []).filter(f => f.level !== 'na').slice(0, 5).map(f =>
        h('li', { class: 'lvl-' + f.level },
          h('div', { class: 'ft', text: findingTitle(f) }),
          f.evidence ? h('div', { class: 'fe', text: t('deepEvidence') + ': ' + f.evidence }) : null,
          has('dpa_' + f.code) ? h('div', { class: 'fa', text: '→ ' + t('dpa_' + f.code, varsText(f.vars)) }) : null))));
      body.push(h('p', { class: 'help small', text: t('deepRanAt', { when: new Date(r.ranAt).toLocaleString() }) + (D.freshAreas({ [area]: r }, Date.now()).size ? ' ' + t('deepFresh') : '') }));
    }
    const picker = area === 'heat' && !run ? h('select', { class: 'deep-min', title: t('deepHeatLength'), onchange: e => localStorage.setItem('qf.heatMin', e.target.value) },
      [10, 20, 30].map(m => h('option', { value: String(m), selected: m === heatMinutes(), text: t('deepMin', { n: m }) }))) : null;
    const btn = run
      ? h('button', { class: 'btn', type: 'button', onclick: () => stopArea(area) }, QFIcon('x'), t('deepStop'))
      : h('button', { class: 'btn' + (r ? '' : ' primary'), type: 'button', disabled: !can(), onclick: () => runArea(area, 'button') }, QFIcon(r ? 'restart' : 'play'), t(r ? 'deepRunAgain' : 'deepRun'));
    return h('div', { class: 'card deep-card lvl-' + (run ? 'run' : r ? r.level : 'none'), 'data-area': area }, head, ...body, h('div', { class: 'deep-actions' }, btn, picker));
  }
  function headLine() {
    const done = D.AREAS.filter(a => store()[a]).length;
    const anyRun = Object.keys(live).length > 0;
    return [h('button', { class: 'btn primary big', type: 'button', disabled: !can() || QUICK.every(a => live[a]), onclick: () => runAreas(runAllList(), 'runAll') }, QFIcon('play'), t('deepRunAllPreset', { n: D.presetAreas(QFApp.preset()).length })),
      h('span', { class: 'help', text: t('deepDone', { done, total: D.AREAS.length }) + (anyRun ? ' · ' + t('deepRunning') : '') })];
  }
  function paint() {
    if (causeEl && causeEl.isConnected) causeEl.replaceChildren(causeBox());
    if (fixEl && fixEl.isConnected) fixEl.replaceChildren(fixCard());
    if (cardsEl && cardsEl.isConnected) cardsEl.replaceChildren(...D.AREAS.map(card));
    if (headEl && headEl.isConnected) headEl.replaceChildren(...headLine());
    QFApp.renderNav();
  }

  QFApp.registerDeep({
    id: 'deep', titleKey: 'step_deep',
    render(el) {
      el.append(h('h1', { text: t('step_deep') }), h('p', { class: 'help', text: t('deepHelp') }));
      if (!can()) { el.append(h('div', { class: 'warn', text: t('deepDesktopOnly') })); return; }
      if (QFApp.state.noAdmin) el.append(h('div', { class: 'warn', text: t('deepNoAdminNote') }));
      headEl = h('div', { class: 'deep-top' }); causeEl = h('div'); cardsEl = h('div', { class: 'deep-grid' }); fixEl = h('div');
      el.append(headEl, causeEl, cardsEl, fixEl);
      paint();
    }
  });

  // ---------- 2.4.0: most likely cause ----------
  function testResults() { const r = {}; QFApp.visibleTests().forEach(s => { r[s.id] = QFApp.getResult(s.id); }); return r; }
  const currentCauses = () => D.causes(store(), testResults());
  const prices = () => ((QFApp.shopInfo() || {}).prices) || {};
  /** Platform key for a cause's one-click fix (null when this computer has none). */
  function fixKeyFor(oneClick) {
    const win = qf && qf.platform === 'win32', mac = qf && qf.platform === 'darwin';
    const M = { memDiag: win && 'memDiag', repairFiles: win && 'repairFiles', fixUpdate: win && 'fixUpdate',
      cleanJunk: win ? 'cleanJunk' : mac ? 'macCaches' : null, startupOff: win ? 'startupOff' : mac ? 'loginOff' : null };
    return (oneClick && M[oneClick]) || null;
  }
  const evidenceText = c => c.evidence.map(e => { const f = ((store()[e.area] || {}).findings || []).find(x => x.code === e.code); return f ? findingTitle(f) : t('dp_' + e.code); });
  function causeBox() {
    const ran = D.AREAS.some(a => store()[a]);
    if (!ran) return h('div');
    const list = currentCauses();
    return h('div', { class: 'card cause-box' }, h('h3', {}, QFIcon('alert'), ' ', t('causeTitle')),
      list.length ? list.map(c => {
        const price = +prices()[c.fix] > 0 ? '$' + (+prices()[c.fix]) : null, fk = fixKeyFor(c.oneClick);
        return h('div', { class: 'cause conf-' + c.level },
          h('div', { class: 'cause-head' }, h('b', { text: t('mlc_' + c.key) }), h('span', { class: 'deep-chip ' + (c.level === 'high' ? 'problem' : c.level === 'medium' ? 'warn' : 'none'), text: t('conf_' + c.level) }),
            h('span', { class: 'spacer' }), price ? h('span', { class: 'cause-price', text: t('price_' + c.fix) + ': ' + price }) : null,
            fk ? h('button', { class: 'btn primary', type: 'button', onclick: () => openFix(fk) }, QFIcon('play'), t('causeFixNow')) : null),
          h('div', { class: 'help small', text: t('causeBecause') + ': ' + evidenceText(c).join(' · ') }));
      }) : h('p', { class: 'help', text: t('causeNone') }));
  }

  // ---------- 2.4.0: one-click fixes ----------
  const FIXES_WIN = ['repairFiles', 'cleanJunk', 'startupOff', 'startupOn', 'fixUpdate', 'memDiag', 'memDiagOff'];
  const FIXES_MAC = ['macCaches', 'macTrash', 'loginOff', 'loginOn'];
  const AREA_AFTER = { repairFiles: 'sysfiles', cleanJunk: 'diskuse', macCaches: 'diskuse', macTrash: 'diskuse', startupOff: 'boot', startupOn: 'boot', loginOff: 'boot', loginOn: 'boot', fixUpdate: 'slow' };
  const UNDO = { startupOff: 'fixu_startupOff', loginOff: 'fixu_loginOff', fixUpdate: 'fixu_fixUpdate', memDiag: 'fixu_memDiag', repairFiles: 'fixu_repairFiles' };
  let fixBusy = null, fixPending = null;
  function fixCard() {
    const keys = qf && qf.platform === 'win32' ? FIXES_WIN : qf && qf.platform === 'darwin' ? FIXES_MAC : [];
    if (!keys.length || !qf.fixPreview) return h('div');
    const log = (QFApp.state.fixes || []);
    return h('div', { class: 'card fix-card' }, h('h3', { text: t('fixTitle') }), h('p', { class: 'help', text: t('fixHelp') }),
      QFApp.state.noAdmin && qf.platform === 'win32' ? h('div', { class: 'warn', text: t('fixNeedAdmin') }) : null,
      h('div', { class: 'fix-buttons' }, keys.map(k => h('button', { class: 'btn', type: 'button', disabled: !!fixBusy, title: t('fixh_' + k), onclick: () => openFix(k) }, fixPending === k ? t('fixChecking') : t('fix_' + k)))),
      log.length ? h('div', { class: 'fix-log' }, h('b', { text: t('fixLog') }), log.map(x => h('div', { class: 'help small', text: fixLine(x) }))) : null);
  }
  const fixLine = x => `${new Date(x.at).toLocaleTimeString()} · ${t('fix_' + x.key)} · ${x.ok ? t('fixDone') : t('fixFailed', { err: x.error || '' })}` +
    (x.freedMB ? ' · ' + t('fixFreed', { gb: Math.round(x.freedMB / 102.4) / 10 }) : '') + (x.items && x.items.length ? ' · ' + x.items.join(', ') : '');
  const ITEM_NAME = (key, i) => (['cleanJunk', 'macCaches', 'macTrash'].includes(key) ? t('junk_' + i.id) + (i.sizeMB != null ? ` (${Math.round(i.sizeMB / 102.4) / 10} GB)` : '') : i.name + (i.cmd ? ' — ' + i.cmd : ''));
  async function openFix(key) {
    if (!qf || !qf.fixPreview || fixBusy) return;
    if (key === 'repairFiles' && live.sysfiles) { alert(t('fixBusySys')); return; }   // two servicing operations clash
    const session = QFApp.state.startedAt;
    fixBusy = 'preview'; fixPending = key; paint();   // sizing can take a while: no second click, show it is working
    const p = await qf.fixPreview(key).catch(e => ({ ok: false, error: e.message }));
    fixBusy = null; fixPending = null; paint();
    if (!p.ok) { alert(p.na === 'admin' ? t('fixNeedAdmin') : p.na === 'permission' ? t('fixNa_permission') : p.na === 'empty' ? t('fixNothing') : p.na ? t('fixNa') : t('fixFailed', { err: p.error || '' })); return; }
    const items = p.items || [];
    const pickable = ['startupOff', 'startupOn', 'loginOff', 'loginOn', 'cleanJunk'].includes(key);
    if (pickable && !items.length) { alert(t('fixNothing')); return; }
    const boxes = items.map(i => { const c = h('input', { type: 'checkbox' }); c.checked = !i.optional && !/^(startupOff|loginOff)$/.test(key); c.dataset.id = i.id; return c; });
    const dlg = h('dialog', { class: 'dlg fix-dlg no-print' });
    const status = h('div', { class: 'help' }), bar = h('div', { class: 'progress' }, h('i', { style: 'width:0%' }));
    const doBtn = h('button', { class: 'btn primary', type: 'button' }, t('fixDo'));
    const cancel = h('button', { class: 'btn', type: 'button', onclick: () => { if (fixBusy === key && qf.fixStop) qf.fixStop(key); else dlg.close(); } }, t('fixCancel'));
    dlg.append(h('h2', { text: t('fix_' + key) }), h('p', { text: t('fixh_' + key) }), h('p', { class: 'warn', text: t('fixWillChange') }),
      pickable ? h('div', { class: 'fix-items' }, h('b', { text: t('fixChoose') }), items.map((i, n) => h('label', { class: 'check-line' }, boxes[n], ' ', ITEM_NAME(key, i)))) : null,
      h('p', { class: 'help small', text: t('fixUndoLabel') + ': ' + t(UNDO[key] || 'fixu_none') }), bar, status,
      h('div', { class: 'deep-actions' }, doBtn, cancel));
    document.body.append(dlg); dlg.showModal();
    dlg.addEventListener('close', () => dlg.remove());
    doBtn.onclick = async () => {
      const ids = pickable ? boxes.filter(b => b.checked).map(b => b.dataset.id) : [];
      if (pickable && !ids.length) return;
      doBtn.disabled = true; fixBusy = key; paint();
      const off = qf.onEvent ? qf.onEvent(ev => { if (ev && ev.type === 'fix-progress' && ev.key === key) bar.firstChild.style.width = Math.max(0, Math.min(100, ev.pct)) + '%'; }) : null;
      try {
        if (!QFApp.state.restoreDone) {   // restore point / snapshot before the first change of this visit
          status.textContent = t('fixMakingRestore');
          await qf.fixPreview('restorePoint');
          const rp = await qf.fixRun('restorePoint', []).catch(() => ({ ok: false }));
          if (!rp.ok && !confirm(t('fixRestoreFail'))) { status.textContent = ''; return; }
          QFApp.state.restoreDone = rp.ok ? (rp.recent ? 'recent' : 'made') : 'skipped'; QFApp.saveState();
          status.textContent = rp.ok ? t(rp.recent ? 'fixRestoreRecent' : 'fixRestoreOk') : '';
        }
        const p2 = await qf.fixPreview(key).catch(e => ({ ok: false, error: e.message }));   // fresh preview right before running: only these ids are accepted
        if (!p2.ok) { status.textContent = t('fixFailed', { err: p2.error || p2.na || '' }); return; }
        status.textContent = t('fixRunning');
        QFApp.state.fixRunning = key; QFApp.saveState();   // if the app is closed now, the next start repairs the services
        const r = await qf.fixRun(key, ids).catch(e => ({ ok: false, error: e.message }));
        if (QFApp.state.startedAt === session) { delete QFApp.state.fixRunning; }
        const doneIds = Array.isArray(r.done) ? r.done : r.ok ? ids : [];   // only what really changed
        const names = items.filter(i => doneIds.includes(i.id)).map(i => (i.name || t('junk_' + i.id)));
        if (QFApp.state.startedAt === session) {   // "New customer" meanwhile: not this customer's log
          (QFApp.state.fixes = QFApp.state.fixes || []).push({ key, at: new Date().toISOString(), ok: !!r.ok, freedMB: r.freedMB || 0, items: names,
            error: r.stopped ? 'stopped' : r.error || (r.cannotRepair ? 'cannotRepair' : ''), renamed: r.renamed });
          QFApp.saveState();
        }
        status.textContent = r.ok ? t('fixDone') + (r.freedMB ? ' · ' + t('fixFreed', { gb: Math.round(r.freedMB / 102.4) / 10 }) : '') + (r.cannotRepair ? ' · ' + t('fixCannotRepair') : '') + (key === 'memDiag' && r.ok ? ' · ' + t('fixRestart') : '')
          : t('fixFailed', { err: r.error || '' });
        bar.firstChild.style.width = '100%';
        if (r.ok && AREA_AFTER[key]) runArea(AREA_AFTER[key], 'afterFix');   // check again
      } finally {
        if (off) off(); fixBusy = null; doBtn.remove(); cancel.textContent = t('fixDone'); cancel.onclick = () => dlg.close(); paint();
      }
    };
  }

  // ---------- Check deeper on a failing / warning test page ----------
  function paintDeeper(id) {
    const old = document.getElementById('deeperBar');
    const cur = QFApp.current();
    if (!cur || cur.id !== id) return;
    const areas = D.deeperAreas(id), st = QFApp.getResult(id).status;
    if (!can() || !areas.length || !['fail', 'warn'].includes(st)) { if (old) old.remove(); return; }
    const bar = h('div', { id: 'deeperBar', class: 'deeper-bar no-print' }, QFIcon('alert'), h('span', { text: t('deepFoundHere') }),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { runAreas(areas.filter(a => !live[a] && !D.LONG.includes(a)).concat(areas.filter(a => D.LONG.includes(a) && !live[a])), 'deeper'); QFApp.goTo('deep'); } },
        QFIcon('play'), t('deepCheckDeeper'), ' (' + areas.map(a => t('area_' + a)).join(', ') + ')'));
    if (old) old.replaceWith(bar);
    else { const first = document.querySelector('#main .card'); if (first) first.after(bar); }
  }

  /** After Auto-run: deep-check the quick areas linked to tests that failed or warned (long tests stay manual). */
  function afterAutorun(ids) {
    if (!can()) return;
    const areas = [...new Set((ids || []).filter(id => ['fail', 'warn'].includes(QFApp.getResult(id).status)).flatMap(D.deeperAreas))]
      .filter(a => !D.LONG.includes(a) && !live[a]);
    if (areas.length) runAreas(areas, 'autorun');
  }

  // ---------- report ----------
  function reportSection() {
    const deep = (QFApp.state.deep) || {};
    const bdeep = (QFApp.state.before && QFApp.state.before.deep) || null;
    const cmp = bdeep ? D.compareDeep(bdeep, deep) : null;
    const ran = D.AREAS.filter(a => deep[a] || (bdeep && bdeep[a]));
    const fixes = QFApp.state.fixes || [];
    if (!ran.length && !fixes.length) return null;
    const cs = currentCauses();
    return h('div', { class: 'deep-report' },
      h('h3', { text: t('deepReportTitle') }),
      cs.length ? h('div', { class: 'cause-report' }, h('b', { text: t('causeTitle') + ': ' }),
        cs.map(c => h('div', { class: 'deep-rline' }, h('b', { text: `${t('mlc_' + c.key)} (${t('conf_' + c.level)})` }), h('span', { text: ' — ' + evidenceText(c).join(' · ') })))) : null,
      h('table', { class: 'results' },
        h('tr', {}, h('th', { text: t('deepArea') }), bdeep ? h('th', { text: t('deepBefore') }) : null, h('th', { text: t(bdeep ? 'deepAfter' : 'deepResult') }), h('th', { text: '' })),
        ran.map(a => {
          const r = deep[a] || { level: 'na', findings: [] };
          const b = bdeep && bdeep[a];
          const items = (r.findings || []).filter(f => f.level === 'problem' || f.level === 'warn').slice(0, 4);
          return h('tr', {},
            h('td', { text: t('area_' + a) }),
            bdeep ? h('td', {}, b ? h('span', { class: 'deep-chip ' + b.level, text: t('lvl_' + b.level) }) : '—') : null,
            h('td', {}, deep[a] ? h('span', { class: 'deep-chip ' + r.level, text: t('lvl_' + r.level) }) : '—', cmp && cmp[a] ? h('div', { class: 'help small', text: t('cmp_' + cmp[a]) }) : null),
            h('td', {}, items.length ? items.map(f => h('div', { class: 'deep-rline' }, h('b', { text: findingTitle(f) }),
              has('dpa_' + f.code) ? h('span', { text: ' — ' + t('dpa_' + f.code, varsText(f.vars)) }) : null))
              : (r.findings || []).filter(f => f.level === 'ok').slice(0, 1).map(f => h('div', { text: findingTitle(f) }))));
        })),
      fixes.length ? h('div', { class: 'fix-report' }, h('b', { text: t('fixLog') }), fixes.map(x => h('div', { class: 'deep-rline', text: fixLine(x) }))) : null);
  }

  // A repair was running when the app closed (Fix Windows Update / Clean junk stop services): start them again once.
  if (qf && qf.fixRecover && QFApp.state.fixRunning) {
    const k = QFApp.state.fixRunning; delete QFApp.state.fixRunning; QFApp.saveState();
    if (k === 'fixUpdate' || k === 'cleanJunk') qf.fixRecover().catch(() => {});
  }

  /** New customer: stop everything still running (page-side tests and the main-process work). */
  function deepStopAll() { Object.keys(live).forEach(stopArea); }

  Object.assign(QFApp, {
    deepStopAll, deepCauses: currentCauses, deepFixLine: fixLine, deepOpenFix: openFix,
    deep: { runArea, runAreas, stopArea, live },
    deepStatus: () => D.stepLevel(store()) || 'pending',
    deepVerdict: () => D.stepLevel(store()),
    paintDeeper, deepAfterAutorun: afterAutorun, deepReport: reportSection, deepTechText: techText
  });
})();
