/* Webcam: live preview of each camera. */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'webcam', titleKey: 'step_webcam', helpKey: 'camHelp', allowNA: true,
    render(el, api) {
      const { t } = api;
      let stream = null;
      const video = h('video', { class: 'cam', autoplay: true, playsinline: true, muted: true });
      const select = h('select', { style: 'display:none' });
      const msg = h('div');
      const res = h('div', { class: 'help', style: 'margin-top:6px' });
      const stop = () => { if (stream) stream.getTracks().forEach(tr => tr.stop()); stream = null; };
      async function start() {
        stop(); msg.innerHTML = ''; res.textContent = '';
        if (api.qf && api.qf.askMedia && !(await api.qf.askMedia('camera'))) {
          msg.append(h('div', { class: 'err', text: t('camBlocked') })); return;
        }
        try {
          const id = select.value || undefined;
          stream = await navigator.mediaDevices.getUserMedia({ video: id ? { deviceId: { exact: id } } : { width: { ideal: 1920 } } });
        } catch (e) {
          msg.append(h('div', { class: 'err', text: t('permDenied', { err: e.message || e.name }) }));
          return;
        }
        video.srcObject = stream;
        video.play().catch(() => {});
        const mine = stream;
        setTimeout(() => {   // a camera that is blocked or busy gives a live stream with no picture
          if (stream === mine && !video.videoWidth) msg.append(h('div', { class: 'warn', text: t('camNoPicture') }));
        }, 5000);
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
        if (cams.length > 1 && !select.options.length) {
          cams.forEach((d, i) => select.append(h('option', { value: d.deviceId }, d.label || t('camSwitch') + ' ' + (i + 1))));
          select.style.display = '';
        }
        const s = stream.getVideoTracks()[0].getSettings();
        const txt = `${s.width}×${s.height}` + (cams.length > 1 ? ` · ${cams.length} cameras` : '');
        res.textContent = txt;
        api.setResult(null, { resolution: txt });
      }
      select.onchange = start;
      api.onLeave(stop);
      el.append(h('div', { class: 'row', style: 'margin-bottom:10px' },
        h('button', { class: 'btn primary', type: 'button', onclick: start }, QFIcon('camera'), t('camStart')), select), msg, video, res);
    }
  });
})();
