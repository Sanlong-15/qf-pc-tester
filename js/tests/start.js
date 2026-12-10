/* Start screen: customer details + auto-detected system summary. */
(function () {
  const { h, qf } = QFApp;

  function browserSystemInfo() {
    const ua = navigator.userAgent;
    let os = 'Unknown';
    if (/CrOS/.test(ua)) os = 'ChromeOS';
    else if (/Windows NT 10/.test(ua)) os = 'Windows 10/11';
    else if (/Windows/.test(ua)) os = 'Windows';
    else if (/Mac OS X/.test(ua)) os = 'macOS';
    else if (/Linux/.test(ua)) os = 'Linux';
    let gpu = null;
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) gpu = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    } catch (e) { /* ignore */ }
    const dpr = window.devicePixelRatio || 1;
    return {
      os,
      cpuModel: null,
      cores: navigator.hardwareConcurrency ? navigator.hardwareConcurrency + ' threads' : null,
      ram: navigator.deviceMemory ? '≥ ' + navigator.deviceMemory + ' GB' : null,
      gpu,
      disk: null,
      screenRes: Math.round(screen.width * dpr) + ' × ' + Math.round(screen.height * dpr),
      model: null,
      serial: null
    };
  }

  async function detect(state) {
    let info = browserSystemInfo();
    if (qf) {
      try { info = Object.assign(info, await qf.getSystemInfo()); } catch (e) { console.warn('sysinfo', e); }
    }
    state.system = info;
  }

  QFApp.registerForm({
    id: 'start',
    titleKey: 'step_start',
    render(el, api) {
      const { t, state, save } = api;
      const c = state.customer;
      const field = (key, type = 'text', wide) => h('label', { class: 'field', style: wide ? 'grid-column:1/-1' : null }, t(key),
        type === 'textarea'
          ? h('textarea', { oninput: e => { c[key] = e.target.value; save(); } }, c[key] || '')
          : h('input', { type, value: c[key] || '', oninput: e => { c[key] = e.target.value; save(); } }));

      const sysBox = h('dl', { class: 'kv' });
      const paintSys = () => {
        sysBox.innerHTML = '';
        for (const k of ['os', 'model', 'cpuModel', 'cores', 'ram', 'gpu', 'disk', 'screenRes', 'serial']) {
          const v = state.system[k];
          if (v == null || v === '') continue;
          sysBox.append(h('dt', { text: t(k) }), h('dd', { text: v }));
        }
      };

      el.append(
        h('h1', { text: t('startTitle') }),
        h('h2', { class: 'preset-title', text: t('presetLabel') }),
        h('div', { class: 'preset-grid', role: 'group', 'aria-label': t('presetLabel') },
          QFApp.PRESET_ORDER.map(p => {
            const on = QFApp.preset() === p;
            const n = QFApp.steps.filter(s => s.kind === 'test' && QFApp.inPreset(s.id, p)).length;
            return h('button', { type: 'button', class: 'mode-btn' + (on ? ' on' : ''), 'aria-pressed': String(on),
              onclick: () => { if (!on) QFApp.setPreset(p); } },
              h('strong', { text: t('preset_' + p) }), h('span', { text: t('presetTests', { n }) }));
          })),
        h('p', { class: 'kbd-help', html: t('kbdHelp') }),
        h('div', { class: 'card' }, h('div', { class: 'grid2' },
          field('customerName'), field('phone', 'tel'), field('ticket'), field('technician'),
          field('repairNotes', 'textarea', true))),
        h('div', { class: 'card' }, h('h2', { text: t('systemInfo') }), sysBox));

      if (state.system && state.system.os) paintSys();
      else {
        sysBox.append(h('dd', { text: t('loading') }));
        detect(state).then(() => { save(); paintSys(); });
      }
    }
  });
})();
