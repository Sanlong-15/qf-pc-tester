/* Keyboard: on-screen layout (picked by brand) lights up each physical key (by event.code).
   Also finds keys that double-type (chatter → Fail) or stay held down / stuck (→ Warning). */
(function () {
  const { h } = QFApp;
  const LG = window.QFLogic;
  const LBL = { Escape: 'Esc', Backquote: '`', Minus: '-', Equal: '=', Backspace: '@backspace', Tab: 'Tab', BracketLeft: '[', BracketRight: ']',
    Backslash: '\\', CapsLock: 'Caps', Semicolon: ';', Quote: "'", Enter: 'Enter', ShiftLeft: 'Shift', ShiftRight: 'Shift',
    Comma: ',', Period: '.', Slash: '/', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: 'Win', MetaRight: 'Win',
    AltLeft: 'Alt', AltRight: 'Alt', Space: 'Space', ContextMenu: 'Menu', ArrowLeft: '@arrowLeft', ArrowRight: '@arrowRight', ArrowUp: '@arrowUp', ArrowDown: '@arrowDown',
    Insert: 'Ins', Delete: 'Del', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', PrintScreen: 'PrtSc',
    ScrollLock: 'ScrLk', Pause: 'Pause', IntlBackslash: '§', NumLock: 'Num', NumpadDivide: '/', NumpadMultiply: '*', NumpadSubtract: '-',
    NumpadAdd: '+', NumpadEnter: 'Ent', NumpadDecimal: '.' };
  const MAC_LBL = { MetaLeft: 'Cmd', MetaRight: 'Cmd', AltLeft: 'Option', AltRight: 'Option', ControlLeft: 'Control', Backspace: 'delete', Enter: 'return' };
  // Key widths in key units. Every main row of a layout adds up to the same width, like a real keyboard; Space fills what is left.
  const W_PC = { Escape: 1, Backspace: 2, Tab: 1.5, Backslash: 1.5, CapsLock: 1.75, Enter: 2.25, ShiftLeft: 2.25, ShiftRight: 2.75,
    ControlLeft: 1.25, ControlRight: 1.25, AltLeft: 1.25, AltRight: 1.25, MetaLeft: 1, MetaRight: 1, Numpad0: 2, ARROWS: 3 };
  const W_MAC = { Escape: 1.5, Backspace: 1.5, Tab: 1.5, Backslash: 1, CapsLock: 1.8, Enter: 1.7, ShiftLeft: 2.35, ShiftRight: 2.15,
    MetaLeft: 1.25, MetaRight: 1.25, ARROWS: 3 };
  const SHIFT = { Backquote: '~', Digit1: '!', Digit2: '@', Digit3: '#', Digit4: '$', Digit5: '%', Digit6: '^', Digit7: '&', Digit8: '*',
    Digit9: '(', Digit0: ')', Minus: '_', Equal: '+', BracketLeft: '{', BracketRight: '}', Backslash: '|', Semicolon: ':', Quote: '"',
    Comma: '<', Period: '>', Slash: '?' };
  const MAC_F = ['sunLow', 'sun', 'mission', 'search', 'mic', 'moon', 'rewind', 'playPause', 'forward', 'mute', 'volLow', 'volume'];
  // How each special key is printed: [small top mark, main text, extra classes]. 'l' / 'r' = text sits at the bottom-left / right.
  const FACE_MAC = { Escape: ['', 'esc', 'l'], Backspace: ['', '⌫', 'r big'], Tab: ['', '⇥', 'l big'], CapsLock: ['', '⇪', 'l big caps'],
    Enter: ['', '⏎', 'r big'], ShiftLeft: ['', '⇧', 'l big'], ShiftRight: ['', '⇧', 'r big'],
    ControlLeft: ['⌃', 'control', 'mod l'], AltLeft: ['⌥', 'option', 'mod l'], MetaLeft: ['⌘', 'command', 'mod l'],
    MetaRight: ['⌘', 'command', 'mod r'], AltRight: ['⌥', 'option', 'mod r'], Fn: ['@globe', 'fn', 'mod l dead'], TouchID: ['', '@touch', 'dead'] };
  const FACE_PC = { Escape: ['', 'Esc', 'l'], Backspace: ['', 'Backspace', 'r'], Tab: ['', 'Tab ⇥', 'l'], CapsLock: ['', 'Caps Lock', 'l caps'],
    Enter: ['', 'Enter', 'r'], ShiftLeft: ['', '⇧ Shift', 'l'], ShiftRight: ['', 'Shift ⇧', 'r'], ControlLeft: ['', 'Ctrl', 'l'], ControlRight: ['', 'Ctrl', 'r'],
    AltLeft: ['', 'Alt', 'l'], AltRight: ['', 'Alt', 'r'], MetaLeft: ['', '⊞', 'big'], MetaRight: ['', '⊞', 'big'], ContextMenu: ['', '≣', 'big'], Fn: ['', 'Fn', 'l dead'] };
  const DEAD = new Set(['Fn', 'TouchID']);   // drawn for a complete look; the computer never tells apps about them
  const row = s => s.split(' ');
  const F = 'F1 F2 F3 F4 | F5 F6 F7 F8 | F9 F10 F11 F12';
  const MID = [
    'Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace',
    'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash',
    'CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter',
    'ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight'
  ];
  // Typical layouts (the keys most models of that brand have). ARROWS = the small upside-down-T arrow block.
  const LAYOUTS = {
    standard: [`Escape | ${F} | PrintScreen Insert Delete`, MID[0] + ' | Home', MID[1] + ' | PageUp', MID[2] + ' | PageDown', MID[3] + ' | ArrowUp End',
      'ControlLeft MetaLeft AltLeft Space AltRight MetaRight ContextMenu ControlRight | ArrowLeft ArrowDown ArrowRight'],
    dell: [`Escape | ${F} | PrintScreen Insert Delete`, MID[0] + ' | Home', MID[1] + ' | PageUp', MID[2] + ' | PageDown', MID[3] + ' | End',
      'ControlLeft Fn MetaLeft AltLeft Space AltRight ControlRight | ARROWS'],
    hp: [`Escape | ${F} | Home End Insert Delete`, MID[0], MID[1], MID[2], MID[3],
      'ControlLeft Fn MetaLeft AltLeft Space AltRight ControlRight | ARROWS'],
    lenovo: [`Escape | ${F} | Home End Insert Delete`, MID[0], MID[1], MID[2], MID[3] + ' | PageUp',
      'Fn ControlLeft MetaLeft AltLeft Space AltRight PrintScreen ControlRight | PageDown ARROWS'],
    asus: [`Escape | ${F} | PrintScreen Delete`, MID[0] + ' | Home', MID[1] + ' | PageUp', MID[2] + ' | PageDown', MID[3] + ' | End',
      'ControlLeft Fn MetaLeft AltLeft Space AltRight ControlRight | ARROWS'],
    acer: [`Escape | ${F} | Insert Delete`, MID[0] + ' | Home', MID[1] + ' | PageUp', MID[2] + ' | PageDown', MID[3] + ' | End',
      'Fn ControlLeft MetaLeft AltLeft Space AltRight ContextMenu ControlRight | ARROWS'],
    mac: ['Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 TouchID', MID[0], MID[1], MID[2], MID[3],
      'Fn ControlLeft AltLeft MetaLeft Space MetaRight AltRight ARROWS']
  };
  const NUMPAD = ['', 'NumLock NumpadDivide NumpadMultiply NumpadSubtract', 'Numpad7 Numpad8 Numpad9 NumpadAdd', 'Numpad4 Numpad5 Numpad6',
    'Numpad1 Numpad2 Numpad3 NumpadEnter', 'Numpad0 NumpadDecimal'];
  const BRANDS = ['standard', 'dell', 'hp', 'lenovo', 'asus', 'acer', 'mac'];
  function guessBrand(model) {
    const m = String(model || '').toLowerCase();
    if (/apple|macbook/.test(m)) return 'mac';
    if (/\bhp\b|hewlett/.test(m)) return 'hp';
    for (const b of ['dell', 'lenovo', 'asus', 'acer']) if (m.includes(b)) return b;
    if (!m && /Mac/.test(navigator.platform || '')) return 'mac';
    return 'standard';
  }
  function rowsFor(brand, numpad) {
    return (LAYOUTS[brand] || LAYOUTS.standard).map((r, i) => row(numpad && NUMPAD[i] ? `${r} | ${NUMPAD[i]}` : r));
  }

  const pressed = new Set();   // kept across re-renders until reset
  const extra = new Set();
  const watch = LG.keyWatch();

  QFApp.registerTest({
    id: 'keyboard', titleKey: 'step_keyboard', helpKey: 'kbHelp',
    render(el, api) {
      const { t, state, save } = api;
      const brand = state.kbLayout || guessBrand(state.system && state.system.model);
      const numpad = !!state.kbNumpad;
      const ROWS = rowsFor(brand, numpad);
      const ALL = new Set(ROWS.flat().flatMap(k => k === 'ARROWS' ? ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'] : [k]).filter(k => k && k !== '|' && !DEAD.has(k)));
      const label = c => (brand === 'mac' && MAC_LBL[c]) || LBL[c] || c.replace(/^Key|^Digit|^Numpad/, '');
      const keys = {};
      const sel = h('select', { onchange: e => { state.kbLayout = e.target.value; save(); api.rerender(); } },
        BRANDS.map(b => h('option', { value: b, text: t('kbl_' + b), selected: b === brand })));
      const np = h('input', { type: 'checkbox', onchange: e => { state.kbNumpad = e.target.checked; save(); api.rerender(); } }); np.checked = numpad;
      const count = h('strong'); const last = h('span', { class: 'help', style: 'margin:0' });
      const extraBox = h('div', { class: 'help', style: 'margin-top:8px' });
      const alertBox = h('div');
      const info = h('div', { class: 'row', style: 'justify-content:space-between;margin-bottom:10px' },
        h('div', { class: 'row' }, h('label', { class: 'field', style: 'margin:0' }, t('kbLayout'), sel), h('label', { class: 'check-line' }, np, ' ', t('kbNumpad'))),
        count, last,
        h('button', { class: 'btn', type: 'button', onclick: () => { pressed.clear(); extra.clear(); watch.reset(); api.setResult(null, { chatter: '', stuck: '' }); api.rerender(); } }, t('kbReset')));
      const mac = brand === 'mac';
      const WD = mac ? W_MAC : W_PC;
      const wOf = c => WD[c] || 1;
      const mainOf = r => { const i = r.indexOf('|'); return i < 0 ? r : r.slice(0, i); };
      const target = mainOf(ROWS[1]).reduce((n, c) => n + wOf(c), 0);   // the number row sets the keyboard's width
      const mk = c => QFIcon(c.slice(1));
      const isIc = v => typeof v === 'string' && v.length > 1 && v[0] === '@';   // '@name' = icon; a lone '@' is the real symbol on the 2 key
      const keyEl = (c, extraCls) => {
        let top = '', main, cls = '';
        const fc = (mac ? FACE_MAC : FACE_PC)[c];
        if (fc) [top, main, cls] = fc;
        else if (/^F\d+$/.test(c)) { main = c; cls = 'fk'; if (mac) top = '@' + MAC_F[+c.slice(1) - 1]; }
        else if (c.startsWith('Arrow')) main = '@arrow' + c.slice(5);
        else if (c === 'Space') main = '';
        else { top = SHIFT[c] || ''; main = label(c); }
        const k = h('div', { class: `key ${cls} ${extraCls || ''}` + (c === 'KeyF' || c === 'KeyJ' ? ' bump' : '') + (pressed.has(c) ? ' on' : ''),
          style: `--w:${c === 'Space' ? spaceW : wOf(c)}`, title: DEAD.has(c) ? t('kbNoTest') : c },
          top ? h('span', { class: 'k-top' }, isIc(top) ? mk(top) : top) : '',
          h('span', { class: 'k-main' }, isIc(main) ? mk(main) : main));
        if (!DEAD.has(c)) keys[c] = k;
        return k;
      };
      let spaceW = 6;
      const kb = h('div', { class: 'kb' + (mac ? ' mac' : '') }, ROWS.map((r, i) => {
        if (r.includes('Space')) spaceW = target - mainOf(r).filter(c => c !== 'Space').reduce((n, c) => n + wOf(c), 0);
        return h('div', { class: 'kb-row' + (i === 0 ? ' fnrow' : '') }, r.map(c => {
          if (c === '|') return h('span', { class: 'kb-gap' });
          if (c === 'ARROWS') return h('div', { class: 'kb-arrows' }, keyEl('ArrowUp', 'up'), keyEl('ArrowLeft'), keyEl('ArrowDown'), keyEl('ArrowRight'));
          return keyEl(c);
        }));
      }));
      let lastSig = '';
      const names = list => list.map(c => (label(c).startsWith('@') ? c : label(c))).join(', ');
      const paint = () => {
        count.textContent = t('kbPressed', { n: pressed.size + extra.size });
        extraBox.textContent = extra.size ? '+ ' + [...extra].join(', ') : '';
        const hit = [...pressed].filter(c => ALL.has(c)).length;
        const r = watch.check(performance.now());
        r.chatter.forEach(c => keys[c] && keys[c].classList.add('chatter'));
        const det = { pressed: `${hit}/${ALL.size}` + (extra.size ? ` (+${extra.size})` : ''), layout: t('kbl_' + brand) + (numpad ? ' + ' + t('kbNumpad') : ''),
          chatter: names(r.chatter), stuck: names(r.stuck) };
        const sig = JSON.stringify(det);
        if (sig !== lastSig) {
          lastSig = sig;
          const before = api.result();
          api.setResult(null, det);
          const after = api.result();
          // every key pressed, no double-typing or stuck key: passes by itself (never over a hand-marked result)
          if (!before.manual && before.status !== 'pass' && after.status === 'pass' && QFApp.afterPass) QFApp.afterPass('keyboard', true);
        }
        const held = watch.held(performance.now());
        Object.keys(keys).forEach(c => keys[c].classList.toggle('held', held.includes(c)));
        alertBox.replaceChildren(
          r.chatter.length ? h('div', { class: 'err', text: t('kbChatter', { k: names(r.chatter) }) }) : '',
          r.stuck.length ? h('div', { class: 'warn', text: t('kbStuck', { k: names(r.stuck) }) }) : '');
      };
      const typing = e => e.target && e.target.matches && e.target.matches('textarea,input,select');
      const down = e => {
        if (typing(e)) return;
        // block browser shortcuts (F5, Tab, Space scroll, Backspace nav) while testing
        if (!(e.metaKey && e.code === 'KeyQ')) e.preventDefault();
        const c = e.code || e.key;
        watch.down(c, e.repeat, performance.now());
        if (ALL.has(c)) { pressed.add(c); keys[c].classList.add('on', 'down'); } else extra.add(c);
        last.textContent = t('kbLast', { k: `${e.key} (${c})` });
        paint();
      };
      const up = e => {
        if (typing(e)) return;
        const c = e.code || e.key;
        watch.up(c, performance.now());
        if (ALL.has(c)) { pressed.add(c); keys[c].classList.add('on'); keys[c].classList.remove('down'); }
        paint();
      };
      window.addEventListener('keydown', down, true);
      window.addEventListener('keyup', up, true);
      const tick = setInterval(paint, 500);
      api.onLeave(() => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); clearInterval(tick); });
      el.append(info, alertBox, kb, extraBox);
      // size the keys so the whole keyboard fits the card (bigger on wide screens, smaller with the number pad)
      const fit = () => {
        if (!kb.isConnected) return;
        kb.style.setProperty('--u', '40px');
        const nat = kb.scrollWidth, avail = el.clientWidth - 4;
        if (nat && avail > 0) kb.style.setProperty('--u', Math.max(24, Math.min(56, 40 * avail / nat * 0.97)).toFixed(1) + 'px');
      };
      const kbFit = new ResizeObserver(fit); kbFit.observe(el);
      api.onLeave(() => kbFit.disconnect());
      fit();
      if (document.activeElement) document.activeElement.blur();
      paint();
    }
  });
  QFApp.keyboardBrand = guessBrand;
})();
