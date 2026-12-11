/* Internet & Wi-Fi: online status, Wi-Fi details (desktop), timed download. */
(function () {
  const { h } = QFApp;
  const URL_10MB = 'https://speed.cloudflare.com/__down?bytes=10000000';

  QFApp.registerTest({
    id: 'internet', titleKey: 'step_internet', helpKey: 'netHelp', allowNA: true,
    render(el, api) {
      const { t, stat, qf } = api;
      const prev = api.result().details;
      const stats = h('div', { class: 'stats' },
        stat('netOnline', navigator.onLine ? t('batYes') : t('batNo')), stat('netWifi', '—', 'nW'),
        stat('netSignal', '—', 'nS'), stat('netSpeed', prev.speed || '—', 'nSp'));
      const msg = h('div');
      const prog = h('i');
      if (qf) {
        qf.getWifi().then(w => {
          if (!w) return;
          document.getElementById('nW').textContent = w.ssid || '—';
          document.getElementById('nS').textContent = w.quality != null ? w.quality + '%' : (w.signalLevel ? w.signalLevel + ' dBm' : '—');
          api.setResult(null, { wifi: [w.ssid, w.quality != null && w.quality + '%'].filter(Boolean).join(' · ') });
        }).catch(() => {});
        if (qf.getWifiSignal) qf.getWifiSignal().then(w => {
          if (!w || w.dbm == null) return;
          document.getElementById('nS').textContent = w.dbm + ' dBm';
          api.setResult(null, { wifiSignal: w.dbm + ' dBm' });
          const shop = window.QFLogic.shopWifi(QFApp.history);
          if (shop != null) msg.append(h('p', { class: 'help usual' + (w.dbm <= shop - 15 ? ' slow' : ''), text: t('wifiVsShop', { v: w.dbm, u: Math.round(shop) }) }));
        }).catch(() => {});
      }
      let ctrl = null;
      api.onLeave(() => ctrl && ctrl.abort());
      const btn = h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        btn.disabled = true; btn.textContent = t('running'); msg.innerHTML = '';
        ctrl = new AbortController();
        try {
          const t0 = performance.now();
          const res = await fetch(URL_10MB + '&r=' + Math.random(), { cache: 'no-store', signal: ctrl.signal });
          const reader = res.body.getReader();
          let got = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            got += value.length; prog.style.width = Math.min(100, got / 1e5) + '%';
          }
          const mbps = (got * 8) / ((performance.now() - t0) / 1000) / 1e6;
          const txt = mbps.toFixed(1) + ' Mbps';
          document.getElementById('nSp').textContent = txt;
          api.setResult(mbps > 0 ? 'pass' : null, { speed: txt });
        } catch (e) {
          if (e.name !== 'AbortError') msg.append(h('div', { class: 'err', text: e.message }));
        }
        btn.disabled = false; btn.textContent = t('netRun');
      } }, t('netRun'));
      el.append(btn, h('div', { class: 'progress' }, prog), msg, stats);
    }
  });
})();
