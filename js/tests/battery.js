/* Battery: level and charging (browser API) + health and cycles (desktop). */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'battery', titleKey: 'step_battery', helpKey: 'batHelp', allowNA: true,
    render(el, api) {
      const { t, stat, qf } = api;
      const stats = h('div', { class: 'stats' },
        stat('batLevel', '—', 'bL'), stat('batCharging', '—', 'bC'), stat('batHealth', '—', 'bH'), stat('batCycles', '—', 'bCy'));
      const msg = h('div');
      el.append(stats, msg);
      const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
      let bm = null;
      const paint = () => {
        if (!bm) return;
        set('bL', Math.round(bm.level * 100) + '%');
        set('bC', bm.charging ? t('batYes') : t('batNo'));
        api.setResult(null, { level: Math.round(bm.level * 100) + '%', charging: bm.charging ? 'yes' : 'no' });
      };
      if (navigator.getBattery) {
        navigator.getBattery().then(b => {
          bm = b; paint();
          b.addEventListener('levelchange', paint); b.addEventListener('chargingchange', paint);
          api.onLeave(() => { b.removeEventListener('levelchange', paint); b.removeEventListener('chargingchange', paint); });
        });
      }
      if (qf) {
        qf.getBattery().then(b => {
          if (!b.hasBattery) { msg.append(h('div', { class: 'warn', text: t('batNone') })); if (api.result().status === 'pending') api.setResult('na'); return; }
          const health = b.designedCapacity && b.maxCapacity ? Math.min(100, Math.round((b.maxCapacity / b.designedCapacity) * 100)) : null;
          if (health != null) set('bH', health + '%');
          if (b.cycleCount) set('bCy', b.cycleCount);
          if (!bm) { set('bL', b.percent + '%'); set('bC', b.isCharging ? t('batYes') : t('batNo')); }
          api.setResult(null, Object.assign(
            health != null ? { health: health + '%' } : {},
            b.cycleCount ? { cycles: String(b.cycleCount) } : {},
            b.model ? { model: b.model } : {}));
        }).catch(e => console.warn(e));
      }
    }
  });
})();
