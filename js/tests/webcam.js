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
        checkPicture(mine);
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
      /** Six 64x48 samples over 3 s: dark / one colour / frozen → Warning, real picture → Pass. */
      async function checkPicture(mine) {
        const cv = document.createElement('canvas'); cv.width = 64; cv.height = 48;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        await QFApp.sleep(1200);
        let prev = null, diffs = [], mean = 0, std = 0;
        for (let k = 0; k < 6; k++) {
          if (stream !== mine) return;
          if (video.videoWidth) {
            cx.drawImage(video, 0, 0, 64, 48);
            const d = cx.getImageData(0, 0, 64, 48).data, g = new Float32Array(64 * 48);
            for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
            mean = g.reduce((a, b) => a + b, 0) / g.length;
            std = Math.sqrt(g.reduce((a, b) => a + (b - mean) ** 2, 0) / g.length);
            if (prev) { let s = 0; for (let i = 0; i < g.length; i++) s += Math.abs(g[i] - prev[i]); diffs.push(s / g.length); }
            prev = g;
          }
          await QFApp.sleep(500);
        }
        if (stream !== mine) return;
        const diff = diffs.length ? Math.max(...diffs) : 0;
        const res2 = window.QFLogic.cameraCheck({ mean, std, diff });
        api.setResult(null, { camCheck: res2 });
        checkMsg.className = res2 === 'ok' ? 'ok-msg' : 'warn';
        checkMsg.textContent = t('camAuto_' + res2);
      }
      const checkMsg = h('div', { style: 'margin-top:8px' });
      select.onchange = start;
      api.onLeave(stop);
      el.append(h('div', { class: 'row', style: 'margin-bottom:10px' },
        h('button', { class: 'btn primary', type: 'button', onclick: start }, QFIcon('camera'), t('camStart')), select), msg, video, res, checkMsg);
    }
  });
})();
