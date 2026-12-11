/* 1.8.0 helpers: voice guide, Retest failed, auto-next after Pass, and sending progress to the shop screen (live view). */
(function () {
  const { h, qf } = QFApp;
  const L = window.QFLogic;
  const t = (k, v) => QFI18n.t(k, v);

  // ---- Voice guide: Khmer voice when the app is in Khmer and the computer has one, otherwise English. ----
  const voiceOn = () => localStorage.getItem('qf.voice') === 'on';   // silent unless turned on in Settings
  const autoNextOn = () => localStorage.getItem('qf.autoNext') !== 'off';
  function pickVoice() {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    const km = QFI18n.getLang() === 'km' ? vs.find(v => /^km/i.test(v.lang)) : null;
    if (km) return { voice: km, lang: 'km' };
    return { voice: vs.find(v => /^en[-_]?(US|GB)?/i.test(v.lang) && v.localService) || vs.find(v => /^en/i.test(v.lang)) || null, lang: 'en' };
  }
  /** Which voice will be used, for the Settings line. */
  function voiceInfo() {
    if (!window.speechSynthesis) return { ok: false };
    const p = pickVoice();
    return { ok: !!p.voice || speechSynthesis.getVoices().length === 0, km: p.lang === 'km', name: p.voice ? p.voice.name : '' };
  }
  /** Speak the text of a key (in the language the voice can say). New speech cancels the old one. */
  function sayKey(key, vars, force) {
    if ((!voiceOn() && !force) || !window.speechSynthesis || document.hidden) return;
    const p = pickVoice();
    const S = window.QFStrings;
    let text = p.lang === 'km' ? t(key, vars) : (S.en[key] || '');
    if (!text) return;
    if (vars) text = text.replace(/\{(\w+)\}/g, (m, n) => (vars[n] != null ? vars[n] : m));
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (p.voice) u.voice = p.voice;
      u.lang = p.lang === 'km' ? 'km-KH' : (p.voice && p.voice.lang) || 'en-US';
      u.rate = 1.0;
      speechSynthesis.speak(u);
    } catch (e) { /* no speech */ }
  }
  if (window.speechSynthesis) speechSynthesis.getVoices();   // starts loading the voice list
  const SAY = ['keyboard', 'touchpad', 'screen', 'speakers', 'microphone', 'webcam', 'usb', 'bluetooth', 'ports', 'body', 'battery', 'cooling'];
  /** Called when a test page opens. */
  function onPage(s) { if (s && s.kind === 'test' && SAY.includes(s.id)) sayKey('say_' + s.id); }

  function beep() {
    if (!voiceOn()) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)(), o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 1046; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.2, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.25);
      o.start(); o.stop(ac.currentTime + 0.3); setTimeout(() => ac.close(), 600);
    } catch (e) { /* no audio */ }
  }

  /** After a Pass (by hand, or the keyboard passing by itself): go to the next test in 0.6 s if still on that page. */
  function afterPass(id, auto) {
    if (auto) { beep(); sayKey('sayAutoPass', { name: t((QFApp.steps.find(s => s.id === id) || {}).titleKey || id) }); }
    if (!autoNextOn()) return;
    setTimeout(() => { const s = QFApp.current(); if (s && s.id === id && QFApp.getResult(id).status === 'pass') QFApp.next(); }, 600);
  }

  // ---- Retest failed: keep the old result as "previous", clear it, auto-run the automatic ones, open the first manual one. ----
  function retestable() {
    const shown = new Set(QFApp.visibleTests().map(s => s.id));
    return L.retestIds(QFApp.state.results).filter(id => shown.has(id));
  }
  function retestFailed() {
    const ids = retestable();
    if (!ids.length) return;
    const at = new Date().toISOString();
    ids.forEach(id => {
      const old = QFApp.getResult(id);
      QFApp.state.results[id] = { status: 'pending', details: {}, note: old.note || '', previous: { status: old.status, details: old.details || {}, at } };
    });
    QFApp.saveState();
    const ar = QFApp.autorun;
    const auto = ar ? ar.plan().filter(id => ids.includes(id)) : [];
    const manual = ids.find(id => !auto.includes(id));
    if (manual) QFApp.goTo(manual); else QFApp.rerender();
    if (auto.length) ar.start(auto);
    sendLive();
  }

  // ---- Live view: send this laptop's progress to the shop screen every 3 s (desktop only, when a shop screen is heard). ----
  let liveId = null, liveState = { connected: false, shop: null }, liveTimer = 0, lastPush = 0;
  async function sendLive() {
    if (!qf || !qf.livePush) return;
    if (!liveId) liveId = await qf.liveId().catch(() => null);
    if (!liveId) return;
    lastPush = Date.now();
    const st = QFApp.state, c = st.customer || {}, tests = QFApp.visibleTests();
    const res = id => QFApp.getResult(id).status;
    const cur = QFApp.current();
    const ar = QFApp.autorun && QFApp.autorun.state;
    const r = await qf.livePush({
      id: liveId, ticket: c.ticket, name: c.customerName, tech: c.technician, model: st.system && st.system.model, preset: QFApp.preset(),
      step: cur ? t(cur.titleKey || '') : '', total: tests.length, done: tests.filter(s => res(s.id) !== 'pending').length,
      pass: tests.filter(s => res(s.id) === 'pass').length, warn: tests.filter(s => res(s.id) === 'warn').length,
      fail: tests.filter(s => res(s.id) === 'fail').length, failed: tests.filter(s => res(s.id) === 'fail').map(s => t(s.titleKey)),
      running: !!(ar && ar.running)
    }).catch(() => ({ connected: false }));
    const changed = r.connected !== liveState.connected || r.shop !== liveState.shop;
    liveState = { connected: !!r.connected, shop: r.shop || null };
    if (changed) paintLiveChip();
  }
  function paintLiveChip() {
    let chip = document.getElementById('liveChip');
    if (!liveState.connected) { if (chip) chip.remove(); return; }
    if (!chip) {
      chip = h('span', { id: 'liveChip', class: 'badge live' });
      const badge = document.getElementById('modeBadge');
      badge.after(chip);
    }
    chip.replaceChildren(QFIcon('users'), ' ', t('liveConnected', { name: liveState.shop || '' }));
  }
  function startLive() {
    if (!qf || !qf.livePush || liveTimer) return;
    liveTimer = setInterval(sendLive, 3000);
    sendLive();
  }
  /** Called after each result: send soon (at most once a second). */
  function liveSoon() { if (qf && qf.livePush && Date.now() - lastPush > 1000) sendLive(); }
  window.addEventListener('langchange', paintLiveChip);

  // ---- Glass blur: off on weak computers and while heavy tests run (GPU, cooling stress, Auto-run, screen colours). ----
  const weakGpu = (() => {
    try {
      if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory && navigator.deviceMemory <= 4)) return true;
      const gl = document.createElement('canvas').getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      return /swiftshader|llvmpipe|software|basic render|microsoft basic|gma|hd graphics (2|3|4|5)\d{2}\b/i.test(r);
    } catch (e) { return true; }
  })();
  const HEAVY = ['gpu', 'cooling', 'screen'];
  function paintBlur() {
    const s = QFApp.current && QFApp.current();
    const busy = (QFApp.autorun && QFApp.autorun.state && QFApp.autorun.state.running) || localStorage.getItem('qf.stressRunning') || (s && HEAVY.includes(s.id));
    document.documentElement.classList.toggle('no-blur', !!(weakGpu || busy));
  }
  paintBlur();
  setInterval(paintBlur, 1000);

  Object.assign(QFApp, { soundOn: voiceOn, paintBlur, weakGpu, sayKey, onPage, voiceInfo, afterPass, retestable, retestFailed, startLive, liveSoon, beep });
})();
