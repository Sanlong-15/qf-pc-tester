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
      let overlay = null;
      const close = () => {
        if (!overlay) return;
        overlay.remove(); overlay = null;
        window.removeEventListener('keydown', onKey, true);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      };
      let i = 0;
      const show = () => { overlay.style.background = FILLS[i]; };
      const step = () => { i++; if (i >= FILLS.length) close(); else show(); };
      const onKey = e => {
        e.preventDefault();
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowLeft') { i = Math.max(0, i - 1); show(); }
        else step();
      };
      const run = () => {
        i = 0;
        overlay = h('div', { class: 'color-overlay', onclick: step });
        document.body.append(overlay); show();
        window.addEventListener('keydown', onKey, true);
        document.documentElement.requestFullscreen && document.documentElement.requestFullscreen().catch(() => {});
      };
      const fsChange = () => { if (!document.fullscreenElement) close(); };
      document.addEventListener('fullscreenchange', fsChange);
      api.onLeave(() => { close(); document.removeEventListener('fullscreenchange', fsChange); });

      // touch area
      const touch = h('canvas', { class: 'pad', style: 'height:180px' });
      let touches = 0;
      const tCount = h('span', { class: 'check' }, 'Touch: 0');
      touch.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'touch') return;
        touches++; tCount.textContent = 'Touch: ' + touches; tCount.classList.add('ok');
        const r = touch.getBoundingClientRect();
        const ctx = touch.getContext('2d');
        ctx.fillStyle = '#1f9d55';
        ctx.beginPath(); ctx.arc((e.clientX - r.left) * touch.width / r.width, (e.clientY - r.top) * touch.height / r.height, 8, 0, 7); ctx.fill();
        api.setResult(null, { touch: String(touches) });
      });

      el.append(
        h('button', { class: 'btn primary big', type: 'button', onclick: run }, t('screenRun')),
        h('p', { class: 'help', style: 'margin-top:18px', text: t('screenTouch') }),
        h('div', { class: 'checks' }, tCount),
        touch);
      requestAnimationFrame(() => { const r = touch.getBoundingClientRect(); touch.width = r.width; touch.height = r.height; });
    }
  });
})();
