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
    secsetup: 'analyzeSecSetup', diskuse: 'analyzeDiskUse', boot: 'analyzeBoot', devices: 'analyzeDevices',
    programs: 'analyzePrograms', surface: 'analyzeSurface', parts: 'analyzeParts', timeline: 'analyzeTimeline', cores: 'analyzeCores',
    apps: 'analyzeApps', autostart: 'analyzeAutostart', winparts: 'analyzeWinparts', logs: 'analyzeLogs',
    genuine: 'analyzeGenuine', board: 'analyzeBoard', gpu3d: 'analyzeGpu3d', diskwrite: 'analyzeDiskwrite', capacity: 'analyzeCapacity', burn: 'analyzeBurn',
    netwatch: 'analyzeNetwatch', msert: 'analyzeMsert', restarts: 'analyzeRestarts', sleeps: 'analyzeSleeps', drain: 'analyzeDrain', models: 'analyzeModels' };
  const HEAVY = ['sysfiles', 'security', 'gpu', 'surface', 'apps', 'logs'];   // never two of these at once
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
  const otherLoad = self => !!((QFApp.autorun && QFApp.autorun.state.running) || localStorage.getItem('qf.stressRunning') || live.security || live.sysfiles || live.ram || (self !== 'heat' && live.heat) || (self !== 'parts' && live.parts) || (self !== 'burn' && live.burn) || (self !== 'gpu3d' && live.gpu3d) || live.diskwrite || live.cores || (QFApp.prove && QFApp.prove.running() && self !== 'cores'));
  async function heatTest(minutes, onProg) {
    if (!QFApp.cpuLoad) return { na: 'notRun' };
    if (otherLoad('heat')) return { na: 'clash' };   // refuse to start beside another CPU load
    let rates = [], clash = false, gpuHasTemp = null;
    const stop = QFApp.cpuLoad.startLoad(QFApp.cpuLoad.threads(), r => rates.push(r));
    const perf = [], times = [], temps = [], gpuTemps = [], total = minutes * 60, t0 = Date.now();
    try {
      while ((Date.now() - t0) / 1000 < total && !stopFlag.heat) {
        await sleep(5000);
        if (stopFlag.heat) break;
        if (otherLoad('heat')) clash = true;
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
  /** 3.2.0 heavy 3D with checked pictures: full load, and between it six fixed pictures that must come out the same every time. until() ends it. */
  async function gpuCheck(until, onTick) {
    const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720; const g = QFApp.gpu && QFApp.gpu.setup(canvas); if (!g) return { na: 'webgl' };
    let lost = false; canvas.addEventListener('webglcontextlost', e => { lost = true; e.preventDefault(); }); const gl = g.gl, W = canvas.width, H = canvas.height, N = 6, one = new Uint8Array(4), refs = [], rates = []; let frames = 0, badFrames = 0, worst = 0, passes = 1;
    const draw = (time, n) => { gl.viewport(0, 0, W, H); gl.uniform2f(g.res, W, H); gl.uniform1f(g.t, time); for (let k = 0; k < n; k++) { gl.blendColor(0, 0, 0, 1 / (k + 1)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } }, picture = i => { const b = new Uint8Array(W * H * 4); draw(3 + i * 7, 1); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
    const judge = (a, b) => { if (lost || gl.isContextLost() || gl.getError() !== gl.NO_ERROR) { lost = lost || gl.isContextLost(); return; } const d = D.diffPixels(a, b); frames++; if (d) { badFrames++; worst = Math.max(worst, d); } };
    try {
      for (let i = 0; i < N && !lost; i++) { refs.push(picture(i)); judge(refs[i], picture(i)); await sleep(0); }
      for (let i = 0; !until() && !lost; i = (i + 1) % N) {
        const t0 = performance.now(); let done = 0; while (performance.now() - t0 < 700 && !until() && !lost) { const a = performance.now(); draw(10, passes);   // always the same scene: another one would cost another time
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); const ms = performance.now() - a; done += passes; if (ms < 60 && passes < 4096) passes *= 2; else if (ms > 250 && passes > 1) passes = passes >> 1; await sleep(0); }   // short bites: Windows resets a card that is busy for 2 s
        rates.push(done / (performance.now() - t0)); if (!lost) judge(refs[i], picture(i)); if (onTick) onTick(); await sleep(0);
      }
      return { frames, badFrames, worst, lost: lost || gl.isContextLost(), dropPct: D.dropOf(rates) };
    } finally { const x = gl.getExtension('WEBGL_lose_context'); if (x && !lost) x.loseContext(); }
  }
  const g3Sec = () => +window.QF_G3_SEC || 180;
  async function gpu3dTest(onProg) { if (otherLoad('gpu3d')) return { na: 'clash' }; const t0 = Date.now(), el = () => (Date.now() - t0) / 1000, r = await gpuCheck(() => stopFlag.gpu3d || el() >= g3Sec(), () => onProg(Math.min(100, Math.round(el() / g3Sec() * 100)), Math.max(0, Math.round(g3Sec() - el())))); return stopFlag.gpu3d && el() < g3Sec() * 0.5 ? { na: 'stopped' } : r; }
  const burnMinutes = () => ([15, 30, 60, 360].includes(+localStorage.getItem('qf.burnMin')) ? +localStorage.getItem('qf.burnMin') : 30);
  async function burnTest(minutes) {
    if (otherLoad('burn')) return { na: 'clash' }; let over = false; const main = qf.deepRun('burn', { minutes, gpu: true }).catch(e => ({ na: 'error', error: e.message })).then(r => { over = true; return r; }); await sleep(1500);   // not started (battery ...): no 3D either
    const g = over ? null : await gpuCheck(() => over || stopFlag.burn).catch(() => null), f = await main; return f && !f.na ? Object.assign({}, f, { gpu: g && !g.na ? g : null }) : f;
  }
  /** A disk that may die gets no test that loads or writes it. */
  const diskDying = () => { const a = QFApp.state.auto; return !!((a && a.bad) || (window.QFAuto && window.QFAuto.diskBad((QFApp.getResult('storage') || {}).status, store()))); };
  let drives = null, drive = '';
  async function loadDrives() { if (!qf || !qf.capacityDrives) return; drives = await qf.capacityDrives().catch(() => []); if (!drives.some(d => d.id === drive)) drive = ''; paint(); }
  const PARTS_SEC = +window.QF_PARTS_SEC || 90;   // shorter only in tools/sim
  /** 2.6.0: full CPU load while the charger and the USB devices are watched. RAM slots come from the main process. */
  async function partsTest(base, onProg) {
    if (!QFApp.cpuLoad) return { na: 'notRun' };
    if (otherLoad('parts')) return { na: 'clash' };
    const samples = [], usb = [], t0 = Date.now(), el = () => (Date.now() - t0) / 1000;
    let hasBattery = false;
    const stop = QFApp.cpuLoad.startLoad(QFApp.cpuLoad.threads(), () => {});
    try {
      while (el() < PARTS_SEC && !stopFlag.parts) {
        const [e, u] = await Promise.all([withTimeout(qf.getBatteryEnergy(), 15000), withTimeout(qf.getUsb(), 15000)]);
        if (e && e.hasBattery) { hasBattery = true; samples.push({ plugged: !!e.plugged, drainW: e.rateW }); }
        usb.push(Array.isArray(u) ? u.map(d => d.name) : null);
        onProg(Math.min(100, Math.round(el() / PARTS_SEC * 100)), Math.max(0, Math.round(PARTS_SEC - el())));
        await sleep(Math.min(3000, PARTS_SEC * 100));
      }
    } finally { stop(); }
    if (stopFlag.parts) return { na: 'stopped' };
    return Object.assign({}, base, { hasBattery, samples, usb });
  }
  const QUICK = D.AREAS.filter(a => !D.LONG.includes(a));
  const live = {};   // area -> { pct, eta } while running (survives page changes; the work runs in the main process)
  let cardsEl = null, headEl = null, causeEl = null, fixEl = null;

  const can = () => !!(qf && qf.deepRun);
  function store() { const st = QFApp.state; if (!st.deep) st.deep = {}; return st.deep; }
  const has = k => t(k) !== k;

  // ---------- running ----------
  /** 3.4.0 length or kind of a test, chosen on its card and kept. */
  const CHOICE = { restarts: ['qf.restarts', [10, 25, 50], 'lpTimes'], sleeps: ['qf.sleeps', [10, 25, 50], 'lpTimes'], netwatch: ['qf.netMin', [5, 15, 60], 'deepMin'], msert: ['qf.msert', ['quick', 'full'], null] };
  const chosen = a => { const [k, l] = CHOICE[a], v = localStorage.getItem(k); return l.find(x => String(x) === v) || l[0]; };
  const ASK = { restarts: 'rsAsk', sleeps: 'slAsk', drain: 'drAsk', msert: 'msAsk' }, ALONE = ['restarts', 'sleeps', 'drain'];   // nothing else may run beside them
  /** This PC against others of its model. Cheap, so it is worked out again whenever something new is known. */
  function models(force) { const s = QFApp.state.system || {}, deep = store(); if (!D.analyzeModels || !s.model) return force ? { na: 'noModel' } : null; return { model: s.model, serial: s.serial, ticket: (QFApp.state.customer || {}).ticket, now: D.metrics(QFApp.state.results, deep), history: QFApp.history }; }
  function refreshModels() { const f = models(); if (!f) return; const r = D.analyzeModels(f); if (r.na) { if (store().models && store().models.by === 'auto') delete store().models; return; } store().models = { level: r.level, na: null, findings: r.findings, list: r.list, ranAt: new Date().toISOString(), by: 'auto', detail: JSON.stringify(f.now) }; }
  /** A result that arrives later: after a restart or a power cut. */
  /** 4.5.3 An answer of Windows that nobody expected never stops the whole run: this area then says "could not be read". */
  function judge(area, facts) { const f = D[ANALYZE[area]]; try { return f(facts); } catch (e) { console.warn('judge ' + area, e); return f({ na: 'error' }); } }
  function keep(area, facts, by) { const r = judge(area, facts); store()[area] = { level: r.level, na: r.na || null, findings: r.findings, ranAt: facts.at || new Date().toISOString(), by, detail: techDetail(facts) }; QFApp.saveState(); QFApp.renderNav(); paint(); }
  async function runArea(area, by) {
    if (!can() || live[area]) return;
    const session = QFApp.state.startedAt;
    live[area] = { pct: null, eta: null };
    paint();
    let facts;
    stopFlag[area] = false;
    const prog = (pct, eta) => { if (live[area]) { live[area] = { pct, eta: eta == null ? null : eta }; paint(); } };
    try {
      if (['burn', 'diskwrite', 'restarts', 'sleeps'].includes(area) && diskDying()) facts = { na: 'diskBad' };
      else if (ALONE.includes(area) && (Object.keys(live).length > 1 || (QFApp.autorun && QFApp.autorun.state.running) || (QFApp.auto && QFApp.auto.running()))) facts = { na: 'clash' };
      else if (area === 'restarts') facts = await QFApp.long.restarts(chosen('restarts'));
      else if (area === 'drain') facts = await QFApp.long.drain(() => qf.deepRun('drain'));
      else if (area === 'sleeps') facts = await qf.deepRun('sleeps', { count: chosen('sleeps') });
      else if (area === 'netwatch') facts = await qf.deepRun('netwatch', { minutes: by === 'guide' ? 5 : chosen('netwatch') });
      else if (area === 'msert') facts = await qf.deepRun('msert', { full: chosen('msert') === 'full' });
      else if (area === 'models') { await QFApp.loadHistory(); facts = models(true); }
      else if (area === 'gpu3d') facts = await gpu3dTest(prog);
      else if (area === 'burn') facts = await burnTest(by === 'night' ? 360 : burnMinutes());
      else if (area === 'capacity') facts = await qf.deepRun('capacity', { drive });
      else if (area === 'heat') facts = await heatTest(heatMinutes(), prog);
      else if (area === 'gpu') {
        const base = await qf.deepRun('gpu');
        const vram = base && !base.na ? await vramTest(base.vramMB, prog, base.freeRamMB) : { na: (base && base.na) || 'error' };
        facts = vram.na === 'stopped' ? vram : { tdr: base ? base.tdr : null, vram };
      } else if (area === 'parts') {
        const base = await qf.deepRun('parts');
        facts = base && base.na ? base : await partsTest(base, prog);
      } else facts = await qf.deepRun(area);
    } catch (e) { facts = { na: 'error', error: String(e && e.message || e) }; }
    delete live[area];
    if (facts && (facts.na === 'stopped' || facts.na === 'busy')) { paint(); return; }   // keep the previous result
    if (QFApp.state.startedAt !== session) { paint(); return; }   // "New customer" was pressed meanwhile: not this customer's result
    const r = judge(area, facts || { na: 'error' });
    store()[area] = { level: r.level, na: r.na || null, findings: r.findings, lines: r.lines, list: r.list, ranAt: new Date().toISOString(), by: by || 'button', detail: techDetail(facts) };
    if (area !== 'models') refreshModels();
    QFApp.saveState(); QFApp.renderNav(); paint();
    if (QFApp.liveSoon) QFApp.liveSoon();
  }
  /** System files and the virus scan are the slow ones: they run beside the quick areas, which run one after another. */
  async function runAreas(list, by) {
    const session = QFApp.state.startedAt;
    // Slowness goes first, alone: the virus scan and system file check would otherwise be measured as the customer's load.
    if (list.includes('slow')) await runArea('slow', by);
    const last = list.includes('parts');   // loads the CPU itself: last and alone
    list = list.filter(a => a !== 'slow' && a !== 'parts');
    const long = list.filter(a => D.LONG.includes(a)), heavy = list.filter(a => HEAVY.includes(a));
    const light = list.filter(a => !long.includes(a) && !heavy.includes(a));
    const chain = async arr => { for (const a of arr) await runArea(a, by); };
    const pool = async (arr, n) => { const q = arr.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await runArea(q.shift(), by); })); };
    // up to 3 at once: one heavy area + two light ones; long tests run on their own
    await Promise.all([chain(long), chain(heavy), pool(light, 2)]);   // 3.2.0: long tests one after another, they load the same parts
    if (last && QFApp.state.startedAt === session && !(QFApp.auto && QFApp.auto.stopping())) await runArea('parts', by);
  }
  /** Run all for this repair type, skipping results from this visit that are still fresh (under 2 h). */
  function runAllList() {
    const fresh = D.freshAreas(store(), Date.now());
    return D.presetAreas(QFApp.preset()).filter(a => !live[a] && !fresh.has(a));
  }
  /** 3.1.0 Deep (about 45 minutes): everything, then the long tests one after another. The full disk scan stays a button of its own: hours on a hard disk. */
  const DEEP_LONG = ['ram', 'cores', 'diskwrite', 'gpu3d', 'heat'];
  /** 50 GB of test files can destroy lost files: never after data recovery was opened in this visit, else the technician is asked. */
  function copyAllowed() { if ((QFApp.state.recovery || []).length || QFApp.state.recoverOpened) return false; return confirm(t('copyAsk')); }
  let deepRun = false;
  async function runDeep(night) {
    if (deepRun) return; const copy = copyAllowed(); deepRun = true; const session = QFApp.state.startedAt, go = () => deepRun && QFApp.state.startedAt === session; paint();
    try { const fresh = D.freshAreas(store(), Date.now()); await runAreas(D.AREAS.filter(a => !D.LONG.includes(a) && !live[a] && !fresh.has(a)), 'deepRun'); for (const a of DEEP_LONG) if ((a !== 'diskwrite' || copy) && go() && !live[a] && !fresh.has(a)) await runArea(a, 'deepRun'); if (night === true && go()) await runArea('burn', 'night'); } finally { deepRun = false; paint(); }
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
    if (QFApp.guide) lines.push(...QFApp.guide.lines(), '');
    if (QFApp.auto) lines.push(QFApp.auto.techText());
    for (const a of D.AREAS) {
      const r = deep[a];
      if (!r) continue;
      lines.push(`== ${t('area_' + a)}: ${t('lvl_' + r.level)}${r.na ? ' (' + naText(r.na) + ')' : ''}   [${r.ranAt}, by ${r.by || '?'}]`);
      for (const f of r.findings || []) {
        lines.push(`  - [${t('lvl_' + f.level)}] ${findingTitle(f)}`);
        if (f.evidence) lines.push(`      ${f.evidence}`);
        if (has('dpa_' + f.code)) lines.push(`      → ${t('dpa_' + f.code, varsText(f.vars))}`);
      }
      (r.list || []).forEach(x => { const y = rowText(x); lines.push(`    [${t('lvl_' + (x.level === 'gone' ? 'ok' : x.level))}] ${y.name}${y.sub ? ' | ' + y.sub : ''} | ${y.note}`); });
      (r.lines || []).forEach(l => lines.push('    ' + l.date + '  ' + lineText(l) + (l.suspect ? '  <- ' + t('tlLikely') : '')));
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
    if (o.problem) o.problem = t('tp_' + o.problem, { name: o.name || '' });   // 2.7.0 timeline
    return o;
  }
  /** 2.7.0: changes and first problems as a small dated list. */
  const lineText = l => (l.problem ? t('tlFirst', { problem: t('tp_' + l.kind, { name: l.text || '' }), n: l.n }) : t('tl_' + l.kind) + ': ' + l.text);
  function timelineView(r) {
    if (!r || !r.lines || !r.lines.length) return null;
    return h('ol', { class: 'tl' }, r.lines.map(l => h('li', { class: l.problem ? 'bad' : l.suspect ? 'sus' : '' }, h('time', { text: l.date }), h('span', { text: lineText(l) + (l.suspect ? '  ← ' + t('tlLikely') : '') }))));
  }
  /** 3.1.0: one row of everything that was looked at. */
  function rowText(x) {
    const v = Object.assign({}, x.vars); if (v.area) v.area = t('area_' + v.area);
    return { name: x.text ? t(x.name) : x.name, sub: [x.where ? t(x.where) : '', x.sub || ''].filter(Boolean).join(' · '), note: t(x.note, v) + (v.n ? ' · ' + t('lgTimes', { n: v.n, last: v.last }) : '') };
  }
  const openLists = new Set();
  function listView(area, r) {
    if (!r || !r.list || !r.list.length) return null;
    const bad = r.list.filter(x => x.level === 'problem' || x.level === 'warn').length;
    return h('details', { class: 'deep-list', open: openLists.has(area), ontoggle: e => { if (e.target.open) openLists.add(area); else openLists.delete(area); } }, h('summary', { text: t('deepListAll', { n: r.list.length, bad }) }),
      h('ul', {}, r.list.map(x => { const y = rowText(x); return h('li', { class: 'lvl-' + x.level }, h('b', { text: y.name }), h('span', { class: 'dl-note', text: y.note }), y.sub ? h('div', { class: 'help small', text: y.sub }) : null); })));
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
      D.LONG.includes(area) && area !== 'models' ? h('span', { class: 'deep-long', text: t('deepLongTest') }) : null,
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
      if (r.lines) body.push(timelineView(r));
      body.push(listView(area, r));
      body.push(h('p', { class: 'help small', text: t('deepRanAt', { when: new Date(r.ranAt).toLocaleString() }) + (D.freshAreas({ [area]: r }, Date.now()).size ? ' ' + t('deepFresh') : '') }));
    }
    const picker = area === 'heat' && !run ? h('select', { class: 'deep-min', title: t('deepHeatLength'), onchange: e => localStorage.setItem('qf.heatMin', e.target.value) },
      [10, 20, 30].map(m => h('option', { value: String(m), selected: m === heatMinutes(), text: t('deepMin', { n: m }) })))
      : CHOICE[area] && !run ? h('select', { class: 'deep-min', 'aria-label': t('area_' + area), onchange: e => localStorage.setItem(CHOICE[area][0], e.target.value) }, CHOICE[area][1].map(v => h('option', { value: String(v), selected: v === chosen(area), text: CHOICE[area][2] ? t(CHOICE[area][2], { n: v }) : t('msMode_' + v) })))
      : area === 'burn' && !run ? h('select', { class: 'deep-min', title: t('deepHeatLength'), onchange: e => localStorage.setItem('qf.burnMin', e.target.value) }, [15, 30, 60, 360].map(m => h('option', { value: String(m), selected: m === burnMinutes(), text: m === 360 ? t('burnHours', { n: 6 }) : t('deepMin', { n: m }) })))
        : area === 'capacity' && !run && qf && qf.platform === 'win32' ? h('span', { class: 'row' }, h('select', { class: 'deep-min', title: t('capDrive'), onchange: e => { drive = e.target.value; paint(); } }, h('option', { value: '', text: t(drives && !drives.length ? 'capNone' : 'capDrive') }), (drives || []).map(d => h('option', { value: d.id, selected: d.id === drive, text: `${d.id} ${d.label || d.model} (${Math.round(d.free / 1e9)} / ${Math.round(d.size / 1e9)} GB)` }))), h('button', { class: 'btn ghost icon', type: 'button', title: t('recRefresh'), 'aria-label': t('recRefresh'), onclick: loadDrives }, QFIcon('restart'))) : null;
    const btn = run
      ? h('button', { class: 'btn', type: 'button', onclick: () => stopArea(area) }, QFIcon('x'), t('deepStop'))
      : h('button', { class: 'btn' + (r ? '' : ' primary'), type: 'button', disabled: !can() || (area === 'capacity' && qf.platform === 'win32' && !drive), onclick: () => { if (area === 'capacity' && drive && !confirm(t('capAsk', { d: drive }))) return; if (ASK[area] && !confirm(t(ASK[area]))) return; runArea(area, 'button'); } }, QFIcon(r ? 'restart' : 'play'), t(r ? 'deepRunAgain' : 'deepRun'));
    return h('div', { class: 'card deep-card lvl-' + (run ? 'run' : r ? r.level : 'none'), 'data-area': area }, head, ...body.filter(Boolean), h('div', { class: 'deep-actions' }, btn, picker, ...fixButtons(area, r, run)));
  }
  /** Repairs that fit what this area found; the start places always have theirs. */
  const OWN = ['apps', 'autostart', 'winparts'];
  function fixButtons(area, r, run) {
    if (run || !r || !OWN.includes(area) || !qf || qf.platform !== 'win32' || !qf.fixPreview || QFApp.state.noAdmin || !window.QFAuto) return [];
    const codes = (r.findings || []).filter(f => f.level === 'problem' || f.level === 'warn').map(f => f.code), keys = area === 'autostart' ? (r.na ? [] : ['startPlaceOff', 'startPlaceOn']) : window.QFAuto.RULES.filter(x => x.proof && x.proof[area] && x.codes.some(c => codes.includes(c))).map(x => x.key);
    return keys.map(k => h('button', { class: 'btn', type: 'button', disabled: !!fixBusy, title: t('fixh_' + k), onclick: () => openFix(k) }, QFIcon('settings'), fixPending === k ? t('fixChecking') : t('fix_' + k)));
  }
  function headLine() {
    const done = D.AREAS.filter(a => store()[a]).length;
    const anyRun = Object.keys(live).length > 0;
    return [h('button', { class: 'btn primary big', type: 'button', disabled: !can() || QUICK.every(a => live[a]), onclick: () => runAreas(runAllList(), 'runAll') }, QFIcon('play'), t('depth_quick') + ': ', t('deepRunAllPreset', { n: D.presetAreas(QFApp.preset()).length })),
      h('button', { class: 'btn big', type: 'button', disabled: !can() || deepRun || anyRun, onclick: () => runDeep() }, QFIcon('search'), t('depth_deep') + ': ' + t('deepRunDeep')),
      h('button', { class: 'btn big', type: 'button', disabled: !can() || deepRun || anyRun, onclick: () => runDeep(true) }, QFIcon('moon'), t('depth_night') + ': ' + t('deepRunNight')),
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
      QFApp.loadHistory().then(() => { refreshModels(); paint(); }).catch(() => {});
      paint(); loadDrives();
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
  const AREA_AFTER = { repairFiles: 'sysfiles', cleanJunk: 'diskuse', macCaches: 'diskuse', macTrash: 'diskuse', startupOff: 'boot', startupOn: 'boot', loginOff: 'boot', loginOn: 'boot', fixUpdate: 'slow',
    runtimes: 'apps', appRepair: 'apps', startPlaceOff: 'autostart', startPlaceOn: 'autostart', winServices: 'winparts', spoolerFix: 'winparts', searchFix: 'winparts', appxFix: 'winparts', clockFix: 'winparts', wmiFix: 'winparts', toolsFix: 'winparts', reOn: 'winparts' };
  const PICK = ['startupOff', 'startupOn', 'loginOff', 'loginOn', 'cleanJunk', 'runtimes', 'appRepair', 'winServices', 'appxFix', 'toolsFix', 'startPlaceOff', 'startPlaceOn'], NEED = PICK.concat('spoolerFix', 'clockFix');   // nothing found = nothing to do
  const UNDO = { startupOff: 'fixu_startupOff', loginOff: 'fixu_loginOff', fixUpdate: 'fixu_fixUpdate', memDiag: 'fixu_memDiag', repairFiles: 'fixu_repairFiles', startPlaceOff: 'fixu_startPlaceOff', toolsFix: 'fixu_toolsFix' };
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
  const ITEM_NAME = (key, i) => (['cleanJunk', 'macCaches', 'macTrash'].includes(key) ? t('junk_' + i.id) + (i.sizeMB != null ? ` (${Math.round(i.sizeMB / 102.4) / 10} GB)` : '') : (i.kind ? t('pl_' + i.kind) + ': ' : '') + i.name + (i.cmd ? ' — ' + i.cmd : ''));
  /** 4.6.0 The reason in words; a code of the program only when there are none. */
  const fixWhy = c => (c === 'admin' ? t('fixNeedAdmin') : has('autoErr_' + c) ? t('autoErr_' + c) : has('autoWhy_' + c) ? t('autoWhy_' + c) : t('fixFailed', { err: c || '' }));
  async function openFix(key) {
    if (!qf || !qf.fixPreview || fixBusy) return;
    if (QFApp.auto && QFApp.auto.running()) { alert(t('autoBusy')); return; }   // one repair at a time
    if (key === 'repairFiles' && live.sysfiles) { alert(t('fixBusySys')); return; }   // two servicing operations clash
    const session = QFApp.state.startedAt;
    fixBusy = 'preview'; fixPending = key; paint();   // sizing can take a while: no second click, show it is working
    const p = await qf.fixPreview(key).catch(e => ({ ok: false, error: e.message }));
    fixBusy = null; fixPending = null; paint();
    if (!p.ok) { alert(p.na === 'admin' ? t('fixNeedAdmin') : p.na === 'permission' ? t('fixNa_permission') : p.na === 'empty' ? t('fixNothing') : p.na && has('autoWhy_' + p.na) ? t('autoWhy_' + p.na) : p.na ? t('fixNa') : t('fixFailed', { err: p.error || '' })); return; }
    const items = p.items || [];
    const pickable = PICK.includes(key);
    if (NEED.includes(key) && !items.length) { alert(t('fixNothing')); return; }
    const boxes = items.map(i => { const c = h('input', { type: 'checkbox' }); c.checked = !i.optional && !/^(startupOff|loginOff|startPlaceOff|startPlaceOn)$/.test(key); c.dataset.id = i.id; return c; });
    const dlg = h('dialog', { class: 'dlg fix-dlg no-print' });
    const status = h('div', { class: 'help' }), bar = h('div', { class: 'progress' }, h('i', { style: 'width:0%' }));
    const doBtn = h('button', { class: 'btn primary', type: 'button' }, t('fixDo'));
    const cancel = h('button', { class: 'btn', type: 'button', onclick: () => { if (fixBusy === key && qf.fixStop) qf.fixStop(key); else dlg.close(); } }, t('fixCancel'));
    dlg.append(h('h2', { text: t('fix_' + key) }), h('p', { text: t('fixh_' + key) }), h('p', { class: 'warn', text: pickable ? t('fixWillChange') : t('fixWillChange').replace(/\s*[:៖]\s*$/, '.') }),
      pickable ? h('div', { class: 'fix-items' }, h('b', { text: t('fixChoose') }), items.map((i, n) => h('label', { class: 'check-line' + (i.level ? ' lvl-' + i.level : '') }, boxes[n], ' ', ITEM_NAME(key, i)))) : '',
      h('p', { class: 'help small', text: t('fixUndoLabel') + ': ' + t(UNDO[key] || 'fixu_none') }), bar, status,
      h('div', { class: 'deep-actions' }, doBtn, cancel));
    document.body.append(dlg); dlg.showModal();
    dlg.addEventListener('close', () => dlg.remove());
    doBtn.onclick = async () => {
      const ids = pickable ? boxes.filter(b => b.checked).map(b => b.dataset.id) : [];
      if (pickable && !ids.length) { status.textContent = t('fixTickFirst'); return; }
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
        if (!p2.ok) { status.textContent = fixWhy(p2.na || p2.error); return; }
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
          : fixWhy(r.stopped ? 'stopped' : r.error);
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
    if (!can() || (QFApp.auto && QFApp.auto.running())) return;   // Auto diagnose & fix runs every area itself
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
    const fixes = (QFApp.state.fixes || []).filter(x => !(x.auto && QFApp.state.auto));   // the Auto run's repairs have their own lists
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
          if (items.length) items.push(...r.findings.filter(f => f.code === 'ramSlots'));   // the RAM list is always shown
          return h('tr', {},
            h('td', { text: t('area_' + a) }),
            bdeep ? h('td', {}, b ? h('span', { class: 'deep-chip ' + b.level, text: t('lvl_' + b.level) }) : '—') : null,
            h('td', {}, deep[a] ? h('span', { class: 'deep-chip ' + r.level, text: t('lvl_' + r.level) }) : '—', cmp && cmp[a] ? h('div', { class: 'help small', text: t('cmp_' + cmp[a]) }) : null),
            h('td', {}, items.length ? items.map(f => h('div', { class: 'deep-rline' }, h('b', { text: findingTitle(f) }),
              deep[a] && QFApp.auto && QFApp.auto.repairState(f) ? h('span', { text: ' — ' + t(QFApp.auto.repairState(f) === 'restart' ? 'how_restart' : 'autoRepaired') }) : has('dpa_' + f.code) ? h('span', { text: ' — ' + t('dpa_' + f.code, varsText(f.vars)) }) : null))
              : (r.findings || []).filter(f => f.level === 'ok').slice(0, 1).map(f => h('div', { text: findingTitle(f) })), a === 'timeline' ? timelineView(r) : null));
        })),
      fixes.length ? h('div', { class: 'fix-report' }, h('b', { text: t('fixLog') }), fixes.map(x => h('div', { class: 'deep-rline', text: fixLine(x) }))) : null);
  }

  // A repair was running when the app closed (Fix Windows Update / Clean junk stop services): start them again once.
  if (qf && qf.fixRecover && QFApp.state.fixRunning) {
    const k = QFApp.state.fixRunning; delete QFApp.state.fixRunning; QFApp.saveState();
    if (k === 'fixUpdate' || k === 'cleanJunk') qf.fixRecover().catch(() => {});
  }

  // 3.2.0: the PC went down during "All parts together": say so, with the time and what was running
  if (qf && qf.burnLast) { const session = QFApp.state.startedAt; qf.burnLast().then(f => { if (!f || QFApp.state.startedAt !== session) return; const r = D.analyzeBurn(f); store().burn = { level: r.level, na: null, findings: r.findings, ranAt: f.at, by: 'blackbox', detail: techDetail(f) }; QFApp.saveState(); QFApp.renderNav(); paint(); }).catch(() => {}); }

  /** New customer: stop everything still running (page-side tests and the main-process work). */
  function deepStopAll() { deepRun = false; Object.keys(live).forEach(stopArea); }

  Object.assign(QFApp, {
    deepFinding: f => ({ title: findingTitle(f), advice: has('dpa_' + f.code) ? t('dpa_' + f.code, varsText(f.vars)) : '' }),
    deepStopAll, deepCauses: currentCauses, deepFixLine: fixLine, deepOpenFix: openFix,
    deep: { keep, copyAllowed, runArea, runAreas, stopArea, live, gpuCheck },
    deepStatus: () => D.stepLevel(store()) || 'pending',
    deepVerdict: () => D.stepLevel(store()),
    paintDeeper, deepAfterAutorun: afterAutorun, deepReport: reportSection, deepTechText: techText
  });
})();
