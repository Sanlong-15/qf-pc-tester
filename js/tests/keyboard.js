/* Keyboard: on-screen layout lights up each physical key (by event.code). */
(function () {
  const { h } = QFApp;
  const L = { Escape: 'Esc', Backquote: '`', Minus: '-', Equal: '=', Backspace: '@backspace', Tab: 'Tab', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', CapsLock: 'Caps', Semicolon: ';', Quote: "'", Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift',
    Comma: ',', Period: '.', Slash: '/', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: 'Win/Cmd', MetaRight: 'Win/Cmd',
    AltLeft: 'Alt', AltRight: 'Alt', Space: 'Space', ContextMenu: 'Menu', ArrowLeft: '@arrowLeft', ArrowRight: '@arrowRight', ArrowUp: '@arrowUp', ArrowDown: '@arrowDown',
    Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', PrintScreen: 'PrtSc',
    ScrollLock: 'ScrLk', Pause: 'Pause', IntlBackslash: '§' };
  const W = { Backspace: 2, Tab: 1.5, Backslash: 1.5, CapsLock: 1.8, Enter: 2.2, ShiftLeft: 2.3, ShiftRight: 2.7, Space: 6,
    ControlLeft: 1.3, ControlRight: 1.3, MetaLeft: 1.3, MetaRight: 1.3, AltLeft: 1.3, AltRight: 1.3 };
  const row = s => s.split(' ');
  const ROWS = [
    row('Escape | F1 F2 F3 F4 | F5 F6 F7 F8 | F9 F10 F11 F12 | PrintScreen Insert Delete'),
    row('Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace | Home'),
    row('Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash | PageUp'),
    row('CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter | PageDown'),
    row('ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight | ArrowUp End'),
    row('ControlLeft MetaLeft AltLeft Space AltRight MetaRight ContextMenu ControlRight | ArrowLeft ArrowDown ArrowRight')
  ];
  const ALL = new Set(ROWS.flat().filter(k => k !== '|'));
  const label = c => L[c] || c.replace(/^Key|^Digit/, '');
  const pressed = new Set();   // kept across re-renders until reset
  const extra = new Set();

  QFApp.registerTest({
    id: 'keyboard', titleKey: 'step_keyboard', helpKey: 'kbHelp',
    render(el, api) {
      const { t } = api;
      const keys = {};
      const info = h('div', { class: 'row', style: 'justify-content:space-between;margin-bottom:10px' });
      const count = h('strong'); const last = h('span', { class: 'help', style: 'margin:0' });
      const extraBox = h('div', { class: 'help', style: 'margin-top:8px' });
      info.append(count, last, h('button', { class: 'btn', type: 'button', onclick: () => { pressed.clear(); extra.clear(); api.rerender(); } }, t('kbReset')));
      const kb = h('div', { class: 'kb' }, ROWS.map(r => h('div', { class: 'kb-row' }, r.map(c => {
        if (c === '|') return h('span', { class: 'kb-gap' });
        const k = h('div', { class: 'key' + (pressed.has(c) ? ' on' : ''), style: `width:${(W[c] || 1) * 40}px`, title: c }, label(c).startsWith('@') ? QFIcon(label(c).slice(1)) : label(c));
        keys[c] = k; return k;
      }))));
      const paint = () => {
        count.textContent = t('kbPressed', { n: pressed.size + extra.size });
        extraBox.textContent = extra.size ? '+ ' + [...extra].join(', ') : '';
        const total = ALL.size;
        const hit = [...pressed].filter(c => ALL.has(c)).length;
        api.setResult(null, { pressed: `${hit}/${total}` + (extra.size ? ` (+${extra.size})` : '') });
      };
      const typing = e => e.target && e.target.matches && e.target.matches('textarea,input');
      const down = e => {
        if (typing(e)) return;
        // block browser shortcuts (F5, Tab, Space scroll, Backspace nav) while testing
        if (!(e.metaKey && e.code === 'KeyQ')) e.preventDefault();
        const c = e.code || e.key;
        if (ALL.has(c)) { pressed.add(c); keys[c].classList.add('on', 'down'); } else extra.add(c);
        last.textContent = t('kbLast', { k: `${e.key} (${c})` });
        paint();
      };
      const up = e => {
        if (typing(e)) return;
        const c = e.code || e.key;
        if (ALL.has(c)) { pressed.add(c); keys[c].classList.add('on'); keys[c].classList.remove('down'); paint(); }
      };
      window.addEventListener('keydown', down, true);
      window.addEventListener('keyup', up, true);
      api.onLeave(() => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); });
      el.append(info, kb, extraBox);
      if (document.activeElement) document.activeElement.blur();
      paint();
    }
  });
})();
