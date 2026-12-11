/* Take-in label (print a QR sticker for the PC + a slip for the customer) and Scan ticket (webcam QR → Start page). */
(function () {
  const { h, qf } = QFApp;
  const L = window.QFLogic;
  const t = (k, v) => QFI18n.t(k, v);

  function qrSvg(text, cell = 3) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    return q.createSvgTag({ cellSize: cell, margin: 2, scalable: true });
  }
  const autoTicket = () => {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `T${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  };

  /** Print only the label: everything else is hidden by body.printing-label (see styles.css). */
  function printLabel(o, tgUrl) {
    const shop = QFApp.shopInfo();
    const date = new Date().toLocaleString(QFI18n.getLang() === 'km' ? 'km-KH' : 'en-GB');
    let box = document.getElementById('labelPrint');
    if (!box) { box = h('div', { id: 'labelPrint' }); document.body.append(box); }
    const sticker = h('div', { class: 'lbl' },
      h('div', { class: 'lbl-qr', html: qrSvg(L.ticketPayload(o)) }),
      h('div', {}, h('div', { class: 'lbl-big', text: o.ticket }), h('div', { class: 'lbl-name', text: o.name || '' }),
        h('div', { text: o.phone || '' }), h('div', { text: o.preset ? t('preset_' + o.preset) : '' }), h('div', { class: 'lbl-small', text: date })));
    const slip = h('div', { class: 'lbl slip' },
      h('div', {}, h('div', { class: 'lbl-shop', text: shop.name || 'QF' }), shop.phone ? h('div', { text: shop.phone }) : null,
        h('div', { class: 'lbl-big', text: `${t('ticket')}: ${o.ticket}` }), h('div', { text: o.name || '' }), h('div', { class: 'lbl-small', text: date }),
        tgUrl ? h('div', { class: 'lbl-tg', text: t('slipTelegram') }) : h('div', { class: 'lbl-small', text: t('slipKeep') })),
      tgUrl ? h('div', { class: 'lbl-qr', html: qrSvg(tgUrl) }) : null);
    box.replaceChildren(sticker, h('div', { class: 'lbl-cut', text: '✂ - - - - - - - - - - - - - - - - - -' }), slip);
    document.body.classList.add('printing-label');
    const done = () => document.body.classList.remove('printing-label');
    window.addEventListener('afterprint', done, { once: true });
    window.print();
    setTimeout(done, 1500);
  }

  function openIntake() {
    const dlg = document.getElementById('intakeDlg');
    const c = QFApp.state.customer || {};
    const inp = (key, val, type = 'text') => h('input', { type, value: val || '', 'data-k': key });
    const f = {
      ticket: inp('ticket', autoTicket()), name: inp('name', ''), phone: inp('phone', '', 'tel'),
      preset: h('select', {}, QFApp.PRESET_ORDER.map(p => h('option', { value: p, text: t('preset_' + p) }))),
      problem: h('textarea', { rows: 3 }), tech: inp('tech', c.technician || localStorage.getItem('qf.lastTech') || '')
    };
    const msg = h('div');
    const lab = (k, el, wide) => h('label', { class: 'field' + (wide ? ' wide' : '') }, t(k), el);
    dlg.replaceChildren(h('form', { method: 'dialog', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const o = { ticket: f.ticket.value.trim(), name: f.name.value.trim(), phone: f.phone.value.trim(), preset: f.preset.value,
        problem: f.problem.value.trim(), tech: f.tech.value.trim() };
      if (!o.ticket) { f.ticket.focus(); return; }
      if (o.tech) localStorage.setItem('qf.lastTech', o.tech);
      let tgUrl = null;
      try {
        if (qf && qf.addIntake) await qf.addIntake({ ticket: o.ticket, customer: o.name, phone: o.phone, preset: o.preset, problem: o.problem, tech: o.tech });
        if (qf && qf.tgInfo && (await qf.tgInfo()).set) tgUrl = (await qf.tgLink(o.ticket)).url;
      } catch (err) { msg.replaceChildren(h('div', { class: 'err', text: t('saveFailed', { err: err.message }) })); return; }
      dlg.close();
      printLabel(o, tgUrl);
      if (QFApp.loadHistory) QFApp.loadHistory();
    } },
      h('h2', {}, QFIcon('tag'), ' ', t('intakeTitle')),
      h('p', { class: 'help', text: t('intakeHelp') }),
      h('div', { class: 'grid2' }, lab('ticket', f.ticket), lab('technician', f.tech), lab('customerName', f.name), lab('phone', f.phone),
        lab('presetLabel', f.preset, true), lab('intakeProblem', f.problem, true)),
      msg,
      h('div', { class: 'row dlg-foot' },
        h('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, t('cancel')),
        h('button', { class: 'btn primary', type: 'submit' }, QFIcon('printer'), t('intakePrint')))));
    dlg.showModal();
    f.name.focus();
  }

  /** Webcam QR scanner. onResult gets the parsed ticket {ticket,name,phone,preset,problem}. */
  async function scanTicket(onResult) {
    const dlg = h('dialog', { class: 'dlg no-print' });
    document.body.append(dlg);
    const video = h('video', { autoplay: true, playsinline: true, muted: true });
    const msg = h('p', { class: 'help', text: t('scanHelp') });
    let stream = null, timer = 0, closed = false;
    const close = () => { closed = true; clearInterval(timer); if (stream) stream.getTracks().forEach(x => x.stop()); dlg.close(); dlg.remove(); };
    dlg.addEventListener('close', () => { if (!closed) close(); });
    dlg.append(h('h2', {}, QFIcon('scan'), ' ', t('scanTicket')), msg, h('div', { class: 'scan-box' }, video, h('div', { class: 'aim' })),
      h('div', { class: 'row dlg-foot' }, h('button', { class: 'btn', type: 'button', onclick: close }, t('cancel'))));
    dlg.showModal();
    try {
      if (qf && qf.askMedia && !(await qf.askMedia('camera'))) throw new Error(t('camBlocked'));
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
    } catch (e) { msg.className = 'err'; msg.textContent = t('permDenied', { err: e.message || e.name }); return; }
    if (closed) { stream.getTracks().forEach(x => x.stop()); return; }
    video.srcObject = stream;
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
    let lastBad = '';
    timer = setInterval(() => {
      if (!video.videoWidth || closed) return;
      const sc = Math.min(1, 800 / video.videoWidth);
      cv.width = Math.round(video.videoWidth * sc); cv.height = Math.round(video.videoHeight * sc);
      cx.drawImage(video, 0, 0, cv.width, cv.height);
      const img = cx.getImageData(0, 0, cv.width, cv.height);
      const code = window.jsQR(img.data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
      if (!code || !code.data) return;
      const o = L.parseTicket(code.data);
      if (!o) { if (code.data !== lastBad) { lastBad = code.data; msg.className = 'warn'; msg.textContent = t('scanNotQf'); } return; }
      if (QFApp.soundOn && QFApp.soundOn()) beep();
      close();
      onResult(o);
    }, 200);
  }
  function beep() {
    try {
      const ac = new AudioContext(), o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 1500; g.gain.value = 0.15; o.connect(g); g.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + 0.12); setTimeout(() => ac.close(), 400);
    } catch (e) { /* no audio */ }
  }

  Object.assign(QFApp, { openIntake, scanTicket, printLabel, qrSvg });
})();
