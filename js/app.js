/* App shell: state, step navigation, result bar, helpers shared by every test module. */
(function () {
  const { t } = window.QFI18n;
  const qf = window.qf && window.qf.isDesktop ? window.qf : null;
  const STORE = 'qf.state.v1';
  const GROUPS = {
    keyboard: 'grp_input', touchpad: 'grp_input',
    screen: 'grp_display', speakers: 'grp_display', microphone: 'grp_display', webcam: 'grp_display',
    cpu: 'grp_perf', cooling: 'grp_perf', gpu: 'grp_perf', memory: 'grp_perf',
    storage: 'grp_hardware', battery: 'grp_hardware', internet: 'grp_hardware', bluetooth: 'grp_hardware', usb: 'grp_hardware', drivers: 'grp_hardware', ports: 'grp_hardware',
    body: 'grp_inspect'
  };
  const ORDER = ['keyboard', 'touchpad', 'screen', 'speakers', 'microphone', 'webcam', 'cpu', 'cooling', 'gpu', 'memory',
    'storage', 'battery', 'internet', 'bluetooth', 'usb', 'drivers', 'ports', 'body'];

  const L = window.QFLogic;
  // Repair-type presets (logic.js): which tests are shown, counted and reported.
  const PRESETS = L.PRESETS;
  const PRESET_ORDER = ['full', 'quick', 'screen', 'keyboard', 'battery', 'charging', 'upgrade', 'windows', 'water'];
  const QUICK = PRESETS.quick;
  const steps = [];            // {id, titleKey, kind:'form'|'test'|'report', render, manual}
  let current = 0;
  let cleanups = [];
  let noAdmin = false;   // Windows, not running as Administrator (set by checkAdmin)
  let state = load();

  function blank() { return { customer: {}, system: {}, results: {}, startedAt: new Date().toISOString(), noAdmin: noAdmin || undefined }; }
  function load() {
    try { return Object.assign(blank(), JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { return blank(); }
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { console.warn("QF save failed", e); } }

  /** h('div', {class:'x', onclick:fn}, child, 'text', [children]) */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(9)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  }
  const stat = (labelKey, value, id) => h('div', { class: 'stat' }, h('div', { class: 'k', text: t(labelKey) }), h('div', { class: 'v', id, text: value == null ? '—' : value }));

  function getResult(id) { return state.results[id] || { status: 'pending', details: {}, note: '' }; }
  // Saved-report history (QF Reports/index.json, desktop only) and "usual for this model" scores.
  let history = [];
  async function loadHistory() {
    if (!qf || !qf.history) return history;
    try { history = await qf.history(); } catch (e) { history = []; }
    return history;
  }
  const USUAL = { cpu: ['score', 'cpu'], storage: ['read', 'diskRead'], gpu: ['avgFps', 'gpuFps'] };
  const num = v => { const m = /-?\d+(?:\.\d+)?/.exec(String(v == null ? '' : v)); return m ? parseFloat(m[0]) : null; };
  /** {usual, value, pct} for cpu / storage / gpu when history has 2+ results of this model. */
  function usualInfo(id, details) {
    const k = USUAL[id];
    if (!k) return null;
    const usual = L.usualFor(history, state.system && state.system.model, k[1]);
    if (usual == null) return null;
    const value = num((details || {})[k[0]]);
    return { usual, value, pct: value == null ? null : Math.round((value / usual - 1) * 100) };
  }

  /** "Usual for this model" line on the CPU / Storage / GPU pages (desktop, model known). */
  function paintUsual(id) {
    const line = document.getElementById('usualLine');
    if (!line || line.dataset.id !== id) return;
    const ui = usualInfo(id, getResult(id).details);
    if (!ui) { line.textContent = t('usualNone'); line.className = 'help usual'; return; }
    line.textContent = ui.value == null ? t('usualOnly', { u: Math.round(ui.usual) })
      : t('usualVs', { u: Math.round(ui.usual), v: Math.round(ui.value), p: (ui.pct > 0 ? '+' : '') + ui.pct });
    line.className = 'help usual' + (ui.pct != null && ui.pct < -25 ? ' slow' : '');
  }

  /** patch.manual = chosen by the technician: never overwritten by a test or a rule afterwards. */
  function setResult(id, patch) {
    const old = getResult(id);
    const r = Object.assign({}, old, patch);
    if (patch.details) r.details = Object.assign({}, old.details, patch.details);
    if (patch.manual) r.manual = true;
    else if (old.manual) r.status = old.status;
    const ui = usualInfo(id, r.details);
    if (ui && ui.pct != null) r.details = Object.assign({}, r.details, { vsUsual: `${Math.round(ui.usual)} (${ui.pct > 0 ? '+' : ''}${ui.pct}%)` });
    if (!patch.manual && !old.manual) {
      const model = state.system && state.system.model;
      const auto = L.judge(id, r.details, { touchScreen: navigator.maxTouchPoints > 0, usual: ui && ui.usual,
        usualCharger: id === 'battery' ? L.usualFor(history, model, 'chargerW') : null, shopWifi: id === 'internet' ? L.shopWifi(history) : null,
        paidRam: (state.customer || {}).paidRam, paidDisk: (state.customer || {}).paidDisk });
      if (auto) r.status = L.worst(patch.status || null, auto);
    }
    state.results[id] = r;
    save();
    renderNav();
    paintUsual(id);
    const bar = document.querySelector('.result-bar');
    if (bar && bar.dataset.id === id) bar.querySelectorAll('.rbtn').forEach(b => b.classList.toggle('on', b.dataset.s === r.status));
    const QA = window.QFApp;
    if (patch.manual && patch.status === 'pass' && old.status !== 'pass' && QA.afterPass) QA.afterPass(id, false);
    if (QA.paintDeeper) QA.paintDeeper(id);
    if (QA.liveSoon) QA.liveSoon();
  }

  const preset = () => L.presetOf(state);
  const isQuick = () => preset() === 'quick';
  const inPreset = (id, p = preset()) => !PRESETS[p] || PRESETS[p].includes(id);
  /** Steps shown for the chosen repair type (form, tests, report). */
  const vis = () => steps.filter(s => s.kind !== 'test' || inPreset(s.id));

  function registerTest(def) { steps.push(Object.assign({ kind: 'test' }, def)); }

  function runCleanups() { cleanups.forEach(fn => { try { fn(); } catch (e) { console.warn(e); } }); cleanups = []; }

  function renderNav() {
    const nav = document.getElementById('steps');
    nav.innerHTML = '';
    const list = vis();
    const tests = list.filter(s => s.kind === 'test');
    const done = tests.filter(s => getResult(s.id).status !== 'pending').length;
    nav.append(h('div', { class: 'progress-box' },
      h('div', { class: 'ptxt' }, h('span', { text: t('progressDone', { n: done, total: tests.length }) }),
        h('b', { text: Math.round((done / Math.max(1, tests.length)) * 100) + '%' })),
      h('div', { class: 'progress' }, h('i', { style: `width:${(done / Math.max(1, tests.length)) * 100}%` })),
      window.QFApp.autorun ? h('button', { class: 'btn autorun-btn', type: 'button', title: t('autorunHelp'),
        disabled: window.QFApp.autorun.state.running, onclick: () => window.QFApp.autorun.start() }, QFIcon('play'), t('autorun')) : null,
      (() => {
        const n = window.QFApp.retestable ? window.QFApp.retestable().length : 0;
        return n ? h('button', { class: 'btn retest-btn', type: 'button', title: t('retestHelp'), disabled: !!(window.QFApp.autorun && window.QFApp.autorun.state.running),
          onclick: () => window.QFApp.retestFailed() }, QFIcon('restart'), t('retestFailed', { n })) : null;
      })()));
    let lastGroup = null, testNo = 0;
    list.forEach((s, i) => {
      const g = s.kind === 'test' ? (GROUPS[s.id] || 'grp_hardware') : null;
      if (g && g !== lastGroup) nav.append(h('div', { class: 'step-group', text: t(g) }));
      if (s.kind === 'deep') nav.append(h('div', { class: 'step-group', text: t('grp_deep') }));
      if (s.kind === 'report') nav.append(h('div', { class: 'step-group', text: t('grp_finish') }));
      lastGroup = g;
      const r = s.kind === 'test' ? getResult(s.id).status : s.kind === 'deep' && window.QFApp.deepStatus ? window.QFApp.deepStatus() : s.kind === 'auto' ? window.QFApp.auto.dot() : null;
      nav.append(h('button', { class: 'step-link' + (i === current ? ' active' : ''), type: 'button', onclick: () => go(i) },
        h('span', { class: 'step-num', text: s.kind === 'test' ? String(++testNo) : '' }),
        h('span', { class: 'step-name', text: t(s.titleKey) }),
        r ? h('span', { class: 'dot ' + r, title: t(r) }) : null));
    });
  }

  function notesCard(s) {
    const r = getResult(s.id);
    return h('div', { class: 'card no-print' },
      h('label', { class: 'field' }, t('notes'),
        h('textarea', { placeholder: t('notesPh'), oninput: e => setResult(s.id, { note: e.target.value }) }, r.note || '')));
  }

  /** Sticky bottom bar: big Pass / Fail / Skip (/ N/A) for tests, plus Back / Next on every page except the report. */
  function actionBar(s) {
    const back = h('button', { class: 'btn', type: 'button', disabled: current === 0, onclick: () => go(current - 1) }, QFIcon('arrowLeft'), t('back'));
    const next = h('button', { class: 'btn primary', type: 'button', onclick: () => go(current + 1) }, t('next'), QFIcon('arrowRight'));
    if (s.kind !== 'test') return h('div', { class: 'action-bar no-print' }, back, h('span', { class: 'spacer' }), next);
    const r = getResult(s.id);
    const opts = ['pass', 'warn', 'fail', 'skip'].concat(s.allowNA ? ['na'] : []);
    const icons = { pass: 'check', warn: 'alert', fail: 'x', skip: 'skip', na: 'minus' };
    return h('div', { class: 'action-bar no-print' },
      back,
      h('span', { class: 'spacer' }),
      h('div', { class: 'result-bar' + (opts.length > 4 ? ' five' : ''), 'data-id': s.id },
        h('span', { class: 'q', text: t('markResult') }),
        opts.map(o => h('button', { class: 'rbtn xl ' + o + (r.status === o ? ' on' : ''), 'data-s': o, type: 'button', title: s.id === 'keyboard' ? null : t('shortcutKey', { k: KEYS[o] }),
          onclick: () => setResult(s.id, { status: o, manual: true }) }, QFIcon(icons[o]), t(o), s.id === 'keyboard' ? null : h('kbd', { text: KEYS[o] })))),
      h('span', { class: 'spacer' }),
      next);
  }

  const KEYS = { pass: 'P', warn: 'W', fail: 'F', skip: 'S', na: 'N' };
  /** P/W/F/S/N mark the result, Enter = Next, Alt+Left = Back. Off on the keyboard test, in text boxes and dialogs. */
  function onShortcut(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.repeat) return;
    const s = vis()[current];
    if (!s || s.id === 'keyboard' || document.querySelector('dialog[open], .color-overlay, .qf-card-wrap')) return;
    const tg = e.target;
    if (tg && tg.closest && tg.closest('input, textarea, select, [contenteditable]')) return;
    if (e.altKey) { if (e.key === 'ArrowLeft' && current > 0) { e.preventDefault(); go(current - 1); } return; }
    if (e.key === 'Enter') {
      if (tg && tg.closest && tg.closest('button, a')) return;
      if (s.kind !== 'report') { e.preventDefault(); go(current + 1); }
      return;
    }
    if (s.kind !== 'test' || e.shiftKey) return;
    const st = { p: 'pass', w: 'warn', f: 'fail', s: 'skip', n: s.allowNA ? 'na' : null }[e.key.toLowerCase()];
    if (st) { e.preventDefault(); setResult(s.id, { status: st, manual: true }); }
  }

  function go(i) {
    runCleanups();
    const list = vis();
    current = Math.max(0, Math.min(list.length - 1, i));
    const s = list[current];
    const main = document.getElementById('main');
    main.innerHTML = '';
    renderNav();
    const body = h('div');
    const api = {
      h, t, qf, stat, state, save,
      result: () => getResult(s.id),
      setResult: (status, details) => setResult(s.id, Object.assign({}, status ? { status } : {}, details ? { details } : {})),
      onLeave: fn => cleanups.push(fn),
      next: () => go(current + 1),
      rerender: () => go(current)
    };
    if (s.kind === 'test') {
      main.append(h('h1', { text: t(s.titleKey) }));
      if (s.helpKey) main.append(h('p', { class: 'help', text: t(s.helpKey, s.helpVars ? s.helpVars() : null) }));
      main.append(h('div', { class: 'card' }, body), notesCard(s));
    } else {
      main.append(body);
    }
    const ar = window.QFApp.autorun;
    if (s.kind === 'test' && ar && ar.blocks(s.id)) {
      body.append(h('div', { class: 'autorun-wait' }, QFIcon('play'), ' ', h('strong', { text: t(ar.current() === s.id ? 'autorunWait' : 'autorunQueued') })));
    } else s.render(body, api);
    if (s.kind === 'test' && USUAL[s.id] && qf && state.system && state.system.model) {
      body.append(h('p', { id: 'usualLine', 'data-id': s.id, class: 'help usual' }));
      paintUsual(s.id);
    }
    if (s.kind !== 'report') main.append(actionBar(s));
    window.scrollTo(0, 0);
    if (window.QFApp.onPage) window.QFApp.onPage(s);
    if (s.kind === 'test' && window.QFApp.paintDeeper) window.QFApp.paintDeeper(s.id);
    if (window.QFApp.paintBlur) window.QFApp.paintBlur();
  }

  // Shop details (typed once in Settings, shown on every report)
  const SHOP_FIELDS = ['name', 'address', 'phone', 'social', 'qr', 'warranty', 'warrantyDays', 'rielRate'];
  function shopInfo() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem('qf.shopInfo') || '{}') || {}; } catch (e) { s = {}; }
    if (!s.name && localStorage.getItem('qf.shop')) s.name = localStorage.getItem('qf.shop');   // old shop-name box
    return s;
  }
  function openSettings() {
    const dlg = document.getElementById('settingsDlg');
    const cur = shopInfo();
    const inputs = {};
    const field = k => {
      const opts = { value: cur[k] || '', placeholder: t('shop_' + k + 'Ph') };
      inputs[k] = k === 'warranty' ? h('textarea', Object.assign({ rows: 3 }, opts)) : h('input', Object.assign({ type: 'text' }, opts));
      if (k === 'warranty') inputs[k].value = cur[k] || '';
      if (k === 'qr') inputs[k].type = 'url';
      if (k === 'warrantyDays' || k === 'rielRate') Object.assign(inputs[k], { type: 'number', min: 0, step: k === 'rielRate' ? 10 : 1,
        value: cur[k] || (k === 'rielRate' ? '4100' : '30') });
      return h('label', { class: 'field' + (k === 'warranty' || k === 'address' || k === 'qr' ? ' wide' : '') }, t('shop_' + k), inputs[k]);
    };
    const close = () => dlg.close();
    const qrErr = h('div', { class: 'err-text' });
    // 2.4.0: usual price per repair (suggested on the Deep page and the customer card)
    const priceInputs = {};
    const priceKeys = window.QFDeep ? [...new Set(window.QFDeep.CAUSES.map(c => c.fix).concat(window.QFGuide ? window.QFGuide.FIXES : []))] : [];
    const priceBox = priceKeys.length ? h('details', { class: 'card', style: 'margin-top:12px;padding:12px 14px' },
      h('summary', { text: t('priceListTitle') }), h('p', { class: 'help', text: t('priceListHelp') }),
      h('div', { class: 'grid2' }, priceKeys.map(k => {
        priceInputs[k] = h('input', { type: 'number', min: 0, step: 0.5, value: (cur.prices || {})[k] || '' });
        return h('label', { class: 'field' }, t('price_' + k), priceInputs[k]);
      }))) : null;
    // USB stick mode (desktop only): Automatic / On / Off, with what was detected and where reports go.
    let usbSel = null;
    const usbBox = qf && qf.portableInfo ? h('div', { class: 'card', style: 'margin-top:12px;padding:12px 14px' }) : null;
    if (usbBox) {
      usbSel = h('select', {}, ['auto', 'on', 'off'].map(m => h('option', { value: m, text: t('usbMode_' + m) })));
      const status = h('p', { class: 'help', style: 'margin:6px 0 0' });
      const paintUsb = i => {
        usbSel.value = i.mode;
        status.textContent = t(i.detected ? 'usbDetected' : 'usbNotDetected') + ' · ' + t('usbFolder', { dir: i.reportsDir });
      };
      usbBox.append(h('label', { class: 'field' }, t('usbTitle'), usbSel), h('p', { class: 'help', style: 'margin:6px 0 0', text: t('usbModeHelp') }), status);
      qf.portableInfo().then(paintUsb).catch(() => usbBox.remove());
    }
    // Auto-start Auto-run (both versions) and the shop's Telegram bot (desktop only; the token stays in the main process).
    const autoStart = h('input', { type: 'checkbox' }); autoStart.checked = localStorage.getItem('qf.autoStart') !== 'off';
    const autoNext = h('input', { type: 'checkbox' }); autoNext.checked = localStorage.getItem('qf.autoNext') !== 'off';
    const voice = h('input', { type: 'checkbox' }); voice.checked = localStorage.getItem('qf.voice') === 'on';
    const vi = window.QFApp.voiceInfo ? window.QFApp.voiceInfo() : { ok: false };
    const autoBox = h('div', { style: 'margin-top:12px' },
      h('label', { class: 'check-line' }, autoStart, ' ', t('autoStartSetting')),
      h('label', { class: 'check-line', style: 'margin-top:6px' }, autoNext, ' ', t('autoNextSetting')),
      h('div', { class: 'row', style: 'margin-top:6px' }, h('label', { class: 'check-line' }, voice, ' ', t('voiceSetting')),
        h('button', { class: 'btn', type: 'button', onclick: () => window.QFApp.sayKey('say_keyboard', null, true) }, QFIcon('volume'), t('voiceTest')),
        h('span', { class: 'help', style: 'margin:0', text: !vi.ok ? t('voiceNone') : vi.km ? t('voiceKm') : QFI18n.getLang() === 'km' ? t('voiceNoKm') : t('voiceEn') })));
    // Live view (desktop): this computer can be the shop screen that shows every laptop being tested on the same Wi-Fi.
    let liveBox = null, liveChk = null;
    if (qf && qf.liveInfo) {
      liveChk = h('input', { type: 'checkbox' });
      const ls = h('p', { class: 'help', style: 'margin:6px 0 0' });
      liveBox = h('div', { class: 'card', style: 'margin-top:12px;padding:12px 14px' },
        h('label', { class: 'check-line' }, liveChk, ' ', h('strong', { text: t('liveShopSetting') })), h('p', { class: 'help', style: 'margin:4px 0 0', text: t('liveShopHelp') }), ls);
      qf.liveInfo().then(i => {
        liveChk.checked = i.shop;
        ls.textContent = i.shop ? (i.error ? t('liveErr', { err: i.error }) : t('liveServing')) : i.heard ? t('liveHeard', { name: i.heard }) : t('liveNone');
      }).catch(() => liveBox.remove());
    }
    let tgBox = null;
    if (qf && qf.tgInfo) {
      tgBox = h('div', { class: 'card', style: 'margin-top:12px;padding:12px 14px' });
      const token = h('input', { type: 'password', autocomplete: 'off', placeholder: t('tgTokenPh'), style: 'flex:1;min-width:220px' });
      const auto = h('input', { type: 'checkbox' });
      const st = h('p', { class: 'help', style: 'margin:6px 0 0' });
      const paintTg = i => {
        auto.checked = i.autoSend; auto.disabled = !i.set;
        st.textContent = !i.set ? t('tgNotSet') : t('tgConnected', { bot: '@' + i.bot }) + (i.state === 'error' ? ' · ' + t(i.error === 'conflict' ? 'tgConflict' : 'tgOffline') : '');
        st.className = 'help' + (i.state === 'error' ? ' err-text' : '');
        rm.hidden = !i.set;
      };
      const saveBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (!token.value.trim()) { token.focus(); return; }
        saveBtn.disabled = true; st.textContent = t('tgChecking');
        try { paintTg(await qf.tgSetToken(token.value.trim(), auto.checked)); token.value = ''; }
        catch (err) { st.textContent = t('tgBadToken', { err: String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') }); st.className = 'help err-text'; }
        saveBtn.disabled = false;
      } }, QFIcon('check'), t('tgSaveToken'));
      const rm = h('button', { class: 'btn', type: 'button', onclick: async () => { if (confirm(t('tgRemoveConfirm'))) paintTg(await qf.tgSetToken('')); } }, QFIcon('trash'), t('tgRemove'));
      auto.onchange = async () => paintTg(await qf.tgSetAutoSend(auto.checked));
      tgBox.append(h('strong', { text: t('tgTitle') }), h('p', { class: 'help', style: 'margin:4px 0 8px', text: t('tgHelp') }),
        h('div', { class: 'row' }, token, saveBtn, rm),
        h('label', { class: 'check-line', style: 'margin-top:8px' }, auto, ' ', t('tgAutoSend')), st,
        h('p', { class: 'help', style: 'margin:6px 0 0', text: t('tgStickWarn') }));
      qf.tgInfo().then(paintTg).catch(() => tgBox.remove());
    }
    dlg.replaceChildren(h('form', { method: 'dialog', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      localStorage.setItem('qf.autoStart', autoStart.checked ? 'on' : 'off');
      localStorage.setItem('qf.autoNext', autoNext.checked ? 'on' : 'off');
      localStorage.setItem('qf.voice', voice.checked ? 'on' : 'off');
      if (!voice.checked && window.speechSynthesis) speechSynthesis.cancel();
      const out = {};
      SHOP_FIELDS.forEach(k => { const v = inputs[k].value.trim(); if (v) out[k] = v; });
      const pr = {};   // 2.4.0 repair price list
      Object.keys(priceInputs).forEach(k => { const v = parseFloat(priceInputs[k].value); if (Number.isFinite(v) && v > 0) pr[k] = Math.round(v * 100) / 100; });
      if (Object.keys(pr).length) out.prices = pr;
      if (liveChk) await qf.liveSetShop(liveChk.checked, out.name || '').catch(() => {});
      if (out.qr && !/^https?:\/\/\S+$/i.test(out.qr)) { qrErr.textContent = t('qrBad'); inputs.qr.focus(); return; }
      localStorage.setItem('qf.shopInfo', JSON.stringify(out));
      localStorage.removeItem('qf.shop');
      if (usbSel) {
        try {
          const i = await qf.setPortableMode(usbSel.value);
          if (i.usb) await qf.saveShop(out);
        } catch (err) { qrErr.textContent = t('usbSaveFailed', { err: err.message }); return; }
      }
      close(); go(current);
    } },
      h('h2', { text: t('settingsTitle') }),
      h('p', { class: 'help', text: t('settingsHelp') }),
      h('div', { class: 'grid2' }, SHOP_FIELDS.map(field)), priceBox, autoBox, liveBox, usbBox, tgBox, qrErr,
      h('div', { class: 'row dlg-foot' },
        h('button', { class: 'btn', type: 'button', onclick: close }, t('cancel')),
        h('button', { class: 'btn primary', type: 'submit' }, QFIcon('check'), t('save')))));
    dlg.showModal();
    inputs.name.focus();
  }

  function boot() {
    // report is always last
    // form first, tests in group order, report last
    const rank = s => (s.kind === 'form' ? -2 : s.kind === 'auto' ? -1 : s.kind === 'report' ? 999 : s.kind === 'deep' ? 998 : (ORDER.indexOf(s.id) + 1 || 500));
    steps.sort((a, b) => rank(a) - rank(b));
    const badge = document.getElementById('modeBadge'); if (qf && qf.appVersion) qf.appVersion().then(v => { window.QFApp.version = String(v || ''); paintChrome(); }, () => {});
    const paintChrome = () => {
      badge.textContent = t(qf ? 'modeDesktop' : 'modeBrowser') + (window.QFApp.version ? ' ' + window.QFApp.version : '') + (qf && qf.isLegacy ? ' · ' + t('legacyLabel') : '');   // 4.6.3 which version is this? always to be seen
      badge.className = 'badge' + (qf ? '' : ' browser');
      QFIcon.set(document.getElementById('langBtn'), 'globe', t('lang'));
      QFIcon.set(document.getElementById('newBtn'), 'plus', t('newCustomer'));
      const sb = document.getElementById('setBtn');
      sb.replaceChildren(QFIcon('settings')); sb.title = t('settingsTitle'); sb.setAttribute('aria-label', t('settingsTitle'));
      const shb = document.getElementById('shopBtn'); if (shb) QFIcon.set(shb, 'list', t('shopTitle'));
      const rb = document.getElementById('recBtn'); if (rb) QFIcon.set(rb, 'folder', t('recTitle'));
      QFI18n.apply();
      paintUpdate();
    };
    const themeBtn = document.getElementById('themeBtn');
    const applyTheme = th => {
      document.documentElement.dataset.theme = th;
      localStorage.setItem('qf.theme', th);
      themeBtn.replaceChildren(QFIcon(th === 'dark' ? 'sun' : 'moon'));
      themeBtn.title = t(th === 'dark' ? 'themeLight' : 'themeDark');
    };
    applyTheme(localStorage.getItem('qf.theme') === 'dark' ? 'dark' : 'light');
    themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
    document.getElementById('setBtn').onclick = openSettings;
    const recBtn = document.getElementById('recBtn');
    if (window.QFApp.openRecover) recBtn.onclick = () => window.QFApp.openRecover(); else recBtn.remove();
    const shopBtn = document.getElementById('shopBtn');
    if (qf && qf.history) shopBtn.onclick = () => window.QFApp.openShop(); else shopBtn.remove();
    document.getElementById('langBtn').onclick = () => QFI18n.setLang(QFI18n.getLang() === 'en' ? 'km' : 'en');
    document.getElementById('newBtn').onclick = () => {
      if (!confirm(t('newCustomerConfirm'))) return;
      runCleanups(); if (window.QFApp.prove && window.QFApp.prove.running()) window.QFApp.prove.stop(); if (window.QFApp.auto) window.QFApp.auto.stop(); if (window.QFApp.autorun) window.QFApp.autorun.stop(); if (window.QFApp.deepStopAll) window.QFApp.deepStopAll(); state = blank(); save(); window.QFApp.state = state; go(0);
    };
    window.addEventListener('langchange', () => { paintChrome(); go(current); });
    window.addEventListener('keydown', onShortcut);
    paintChrome();
    go(0);
    checkForUpdate();
    checkAdmin();
    if (window.QFApp.startLive) window.QFApp.startLive();
    if (window.QFApp.auto) window.QFApp.auto.resumeOnStart();   // 2.5.0: go on after the restart
    loadUsbShop().then(loadHistory).then(() => { if (history.length && vis()[current] && vis()[current].kind !== 'test') go(current); });
  }

  /** USB mode: the shop details saved on the stick win over this computer's copy. */
  async function loadUsbShop() {
    if (!qf || !qf.loadShop) return;
    try {
      const shop = await qf.loadShop();
      if (shop && JSON.stringify(shop) !== JSON.stringify(shopInfo())) {
        localStorage.setItem('qf.shopInfo', JSON.stringify(shop));
        if (vis()[current] && vis()[current].kind === 'report') go(current);
      }
    } catch (e) { /* stick removed or unreadable: keep this computer's copy */ }
  }

  let update = null;
  /** Windows without Administrator: banner with a restart button; the report notes it. */
  async function checkAdmin() {
    if (!qf || !qf.isAdmin || qf.platform !== 'win32') return;
    try { noAdmin = !(await qf.isAdmin()); } catch (e) { return; }
    state.noAdmin = !!(state.noAdmin || noAdmin); save();   // a later admin restart never clears it for this customer
    paintAdmin();
    window.addEventListener('langchange', paintAdmin);
  }
  function paintAdmin() {
    const box = document.getElementById('adminNote');
    if (!box) return;
    box.hidden = !noAdmin;
    if (!noAdmin) return;
    const btn = h('button', { class: 'btn primary', type: 'button', text: t('restartAsAdmin') });
    btn.onclick = async () => {
      btn.disabled = true;
      const ok = await qf.restartAsAdmin().catch(() => false);
      if (!ok) { btn.disabled = false; alert(t('restartAdminFailed')); }
    };
    box.replaceChildren(QFIcon('alert'), h('span', { text: t('noAdminBanner') }), btn);
  }
  function paintUpdate() {
    const box = document.getElementById('updateNote');
    if (!update || !box) return;
    box.replaceChildren(QFIcon('download'), h('span', { text: t('updateAvail', { v: update.ver }) }),
      h('a', { class: 'btn primary', href: update.url, target: '_blank', rel: 'noopener' }, t('updateGet')));
    box.hidden = false;
  }
  /** Desktop only: if GitHub has a newer release, show a small notice with a Download button. Silent on any failure. */
  async function checkForUpdate() {
    if (!qf || !qf.appVersion) return;
    try {
      const mine = await qf.appVersion();
      const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch('https://api.github.com/repos/Sanlong-15/qf-pc-tester/releases/latest', { signal: ctrl.signal, headers: { Accept: 'application/vnd.github+json' } });
      if (!res.ok) return;
      const rel = await res.json();
      if (!rel || !rel.tag_name || window.QFLogic.compareVersions(rel.tag_name, mine) <= 0) return;
      const url = /^https:\/\/github\.com\//.test(rel.html_url || '') ? rel.html_url : 'https://github.com/Sanlong-15/qf-pc-tester/releases/latest';
      update = { ver: String(rel.tag_name).replace(/^v/i, ''), url };
      paintUpdate();
    } catch (e) { /* offline or rate-limited: say nothing */ }
  }

  /** Short two-note chime + system notification (desktop) or web notification (if allowed). */
  function alertDone(title, body) {
    if (localStorage.getItem('qf.voice') === 'on') try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [[880, 0], [1320, 0.18]].forEach(([f, at]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.0001, ac.currentTime + at); g.gain.exponentialRampToValueAtTime(0.25, ac.currentTime + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + at + 0.35);
        o.start(ac.currentTime + at); o.stop(ac.currentTime + at + 0.4);
      });
      setTimeout(() => ac.close(), 1200);
    } catch (e) { /* no audio */ }
    if (qf && qf.notify) qf.notify(title, body).catch(() => {});
    else if (window.Notification && Notification.permission === 'granted') new Notification(title, { body });
  }

  window.QFApp = {
    alertDone,
    h, registerTest, boot, qf, steps,
    get state() { return state; }, set state(v) { state = v; },
    get history() { return history; }, loadHistory, usualInfo, num, go: i => go(i), current: () => vis()[current],
    rerender: () => go(current), renderNav: () => renderNav(), next: () => go(current + 1), saveState: () => save(),
    goTo: id => { const i = vis().findIndex(s => s.id === id); if (i >= 0) go(i); },
    getResult, setResult, shopInfo, openSettings, isQuick, QUICK, PRESETS, PRESET_ORDER, preset, inPreset,
    visibleTests: () => vis().filter(s => s.kind === 'test'),
    setPreset: p => { state.preset = Object.prototype.hasOwnProperty.call(PRESETS, p) ? p : 'full'; delete state.mode; save(); go(0); },
    registerForm: def => steps.push(Object.assign({ kind: 'form' }, def)),
    registerReport: def => steps.push(Object.assign({ kind: 'report' }, def)),
    registerDeep: def => steps.push(Object.assign({ kind: 'deep' }, def)),
    registerAuto: def => steps.push(Object.assign({ kind: 'auto' }, def)),
    sleep: ms => new Promise(r => setTimeout(r, ms))
  };
})();
