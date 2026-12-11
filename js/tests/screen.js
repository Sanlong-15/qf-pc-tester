/* Screen: full-screen solid colors and gradients for dead pixels / banding; touch box for touchscreens. */
(function () {
  const { h } = QFApp;
  const FILLS = ['#ff0000', '#00ff00', '#0000ff', '#ffffff', '#000000', '#808080',
    'linear-gradient(90deg,#000,#fff)', 'linear-gradient(90deg,#f00,#ff0,#0f0,#0ff,#00f,#f0f,#f00)',
    'repeating-conic-gradient(#000 0% 25%,#fff 0% 50%) 0 0/4px 4px'];

  QFApp.registerTest({
    id: 'screen', titleKey: 'step_screen', helpKey: 'screenHelp',
    render(el, api) {
      const { t } = api;
      let overlay = null, timer = 0, auto = false;
      const close = () => {
        if (!overlay) return;
        clearInterval(timer); timer = 0;
        overlay.remove(); overlay = null;
        window.removeEventListener('keydown', onKey, true);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      };
      let i = 0;
      const show = () => { overlay.style.background = FILLS[i]; };
      const step = () => { i++; if (i >= FILLS.length) close(); else show(); };
      const onKey = e => {
        e.preventDefault();
        if (auto || e.key === 'Escape') close();
        else if (e.key === 'ArrowLeft') { i = Math.max(0, i - 1); show(); }
        else step();
      };
      const run = (cycle) => {
        i = 0; auto = cycle === true;
        overlay = h('div', { class: 'color-overlay', onclick: auto ? close : step });
        if (auto) timer = setInterval(() => { i = (i + 1) % FILLS.length; show(); }, 2000);
        document.body.append(overlay); show();
        window.addEventListener('keydown', onKey, true);
        document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
      };
      const fsChange = () => { if (!document.fullscreenElement) close(); };
      document.addEventListener('fullscreenchange', fsChange);
      api.onLeave(() => {
        close(); document.removeEventListener('fullscreenchange', fsChange);
        // touchscreen PC but nobody touched the box: record 0 so the automatic rule can flag it
        if (navigator.maxTouchPoints > 0 && !touches) api.setResult(null, { touch: '0' });
      });

      // touch area: draws for finger, pen or mouse; counts finger/pen touches and the most fingers at once.
      const touch = h('canvas', { class: 'pad', style: 'height:220px' });
      const prev = api.result().details;
      let touches = +prev.touch || 0, maxFingers = +prev.fingers || 0, mouseTaps = 0;
      const live = new Map();   // pointerId -> [x, y]
      const fingerIds = new Set();
      const tCount = h('span', { class: 'check' + (touches ? ' ok' : '') }, QFIcon(touches ? 'check' : 'minus'), t('touchCount', { n: touches }));
      const fCount = h('span', { class: 'check' + (maxFingers > 1 ? ' ok' : '') }, QFIcon(maxFingers > 1 ? 'check' : 'minus'), t('touchFingers', { n: maxFingers }));
      const tMsg = h('p', { class: 'help', style: 'margin:6px 0 0', text: navigator.maxTouchPoints > 0 ? '' : t('touchNoScreen') });
      const paint = () => {
        tCount.replaceChildren(QFIcon(touches ? 'check' : 'minus'), t('touchCount', { n: touches })); tCount.classList.toggle('ok', touches > 0);
        fCount.replaceChildren(QFIcon(maxFingers > 1 ? 'check' : 'minus'), t('touchFingers', { n: maxFingers })); fCount.classList.toggle('ok', maxFingers > 1);
      };
      const xy = e => { const r = touch.getBoundingClientRect(); return [(e.clientX - r.left) * touch.width / r.width, (e.clientY - r.top) * touch.height / r.height]; };
      const dot = (x, y, color) => { const c = touch.getContext('2d'); c.fillStyle = color; c.beginPath(); c.arc(x, y, 8, 0, 7); c.fill(); };
      const isFinger = e => e.pointerType === 'touch' || e.pointerType === 'pen';
      touch.addEventListener('pointerdown', e => {
        e.preventDefault();
        try { touch.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        const p = xy(e); live.set(e.pointerId, p);
        touches++;
        if (isFinger(e)) {
          maxFingers = Math.max(maxFingers, [...live.keys()].filter(id => fingerIds.has(id) || id === e.pointerId).length);
          fingerIds.add(e.pointerId);
          dot(p[0], p[1], '#17804a'); tMsg.textContent = '';
        } else {
          mouseTaps++; dot(p[0], p[1], '#9a9da4');
          tMsg.textContent = t(navigator.maxTouchPoints > 0 ? 'touchAsMouse' : 'touchNoScreen');
        }
        api.setResult(null, { touch: String(touches), fingers: String(maxFingers) });
        paint();
      });
      touch.addEventListener('pointermove', e => {
        if (!live.has(e.pointerId)) return;
        const [lx, ly] = live.get(e.pointerId), p = xy(e);
        const c = touch.getContext('2d');
        c.strokeStyle = isFinger(e) ? '#17804a' : '#9a9da4'; c.lineWidth = 4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(lx, ly); c.lineTo(p[0], p[1]); c.stroke();
        live.set(e.pointerId, p);
      });
      const end = e => { live.delete(e.pointerId); fingerIds.delete(e.pointerId); };
      touch.addEventListener('pointerup', end); touch.addEventListener('pointercancel', end);
      touch.addEventListener('contextmenu', e => e.preventDefault());   // long-press on touch would open a menu

      el.append(
        h('div', { class: 'row' },
          h('button', { class: 'btn primary big', type: 'button', onclick: () => run(false) }, t('screenRun')),
          h('button', { class: 'btn big', type: 'button', onclick: () => run(true) }, QFIcon('restart'), t('screenAuto'))),
        h('p', { class: 'help', style: 'margin-top:18px', text: t('screenTouch') }),
        h('div', { class: 'checks' }, tCount, fCount),
        touch, tMsg,
        h('button', { class: 'btn', type: 'button', style: 'margin-top:8px', onclick: () => touch.getContext('2d').clearRect(0, 0, touch.width, touch.height) }, t('tpClear')));
      requestAnimationFrame(() => { const r = touch.getBoundingClientRect(); touch.width = r.width; touch.height = r.height; });
    }
  });
})();
