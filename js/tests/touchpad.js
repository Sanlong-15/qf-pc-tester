/* Touchpad / mouse: draw, left/right click, scroll, two-finger (horizontal) scroll, pinch. Auto-pass when all four basics seen. */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'touchpad', titleKey: 'step_touchpad', helpKey: 'tpHelp',
    render(el, api) {
      const { t } = api;
      const seen = new Set();
      const chips = {};
      const order = [['draw', 'tpDraw'], ['left', 'tpLeft'], ['right', 'tpRight'], ['scroll', 'tpScroll'], ['hscroll', null], ['pinch', null]];
      const names = { hscroll: '2-finger', pinch: 'Pinch' };
      const checks = h('div', { class: 'checks' }, order.map(([k, key]) => (chips[k] = h('span', { class: 'check' }, QFIcon('minus'), key ? t(key) : names[k]))));
      const hit = k => {
        if (seen.has(k)) return;
        seen.add(k); chips[k].classList.add('ok'); chips[k].firstChild.replaceWith(QFIcon('check'));
        const basics = ['draw', 'left', 'right', 'scroll'].every(x => seen.has(x));
        api.setResult(basics && api.result().status === 'pending' ? 'pass' : null, { detected: [...seen].join(', ') });
      };
      const pad = h('canvas', { class: 'pad' });
      const ctx = pad.getContext('2d');
      let drawing = false, lx = 0, ly = 0, dist = 0;
      const pos = e => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      pad.addEventListener('pointerdown', e => {
        if (e.button === 0) { hit('left'); drawing = true; [lx, ly] = pos(e); }
        if (e.button === 2) hit('right');
      });
      pad.addEventListener('contextmenu', e => { e.preventDefault(); hit('right'); });
      pad.addEventListener('pointermove', e => {
        if (!drawing) return;
        const [x, y] = pos(e);
        ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#2754c5';
        ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(x, y); ctx.stroke();
        dist += Math.hypot(x - lx, y - ly); [lx, ly] = [x, y];
        if (dist > 300) hit('draw');
      });
      const up = () => { drawing = false; };
      window.addEventListener('pointerup', up);
      api.onLeave(() => window.removeEventListener('pointerup', up));
      pad.addEventListener('wheel', e => {
        e.preventDefault();
        if (e.ctrlKey) hit('pinch');
        else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) hit('hscroll');
        else hit('scroll');
      }, { passive: false });
      el.append(checks, pad,
        h('button', { class: 'btn', type: 'button', style: 'margin-top:8px', onclick: () => ctx.clearRect(0, 0, pad.width, pad.height) }, t('tpClear')));
      requestAnimationFrame(() => { const r = pad.getBoundingClientRect(); pad.width = r.width; pad.height = r.height; });
    }
  });
})();
