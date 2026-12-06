/* Microphone: live level meter + 5 s record and playback. */
(function () {
  const { h } = QFApp;

  QFApp.registerTest({
    id: 'microphone', titleKey: 'step_microphone', helpKey: 'micHelp', allowNA: true,
    render(el, api) {
      const { t } = api;
      let stream = null, actx = null, raf = 0, peak = 0;
      const bar = h('i');
      const peakTxt = h('span', { class: 'help', style: 'margin:0' });
      const msg = h('div');
      const player = h('audio', { controls: true, style: 'display:none;width:100%;margin-top:10px' });
      const recBtn = h('button', { class: 'btn', type: 'button', disabled: true, onclick: record }, QFIcon('record'), t('micRecord'));
      const select = h('select', { style: 'display:none' });

      async function start() {
        stop();
        msg.innerHTML = '';
        if (api.qf && api.qf.askMedia && !(await api.qf.askMedia('microphone'))) {
          msg.append(h('div', { class: 'err', text: t('micBlocked') })); return;
        }
        try {
          const deviceId = select.value || undefined;
          stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true });
        } catch (e) {
          msg.append(h('div', { class: 'err', text: t('permDenied', { err: e.message || e.name }) }));
          return;
        }
        const devs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput');
        if (devs.length > 1 && !select.options.length) {
          devs.forEach((d, i) => select.append(h('option', { value: d.deviceId }, d.label || 'Mic ' + (i + 1))));
          select.style.display = '';
        }
        actx = new AudioContext();
        const an = actx.createAnalyser(); an.fftSize = 1024;
        actx.createMediaStreamSource(stream).connect(an);
        const buf = new Float32Array(an.fftSize);
        const loop = () => {
          an.getFloatTimeDomainData(buf);
          let rms = 0; for (const v of buf) rms += v * v; rms = Math.sqrt(rms / buf.length);
          const pct = Math.min(100, rms * 400);
          bar.style.width = pct + '%';
          if (pct > peak) { peak = pct; peakTxt.textContent = 'Peak ' + Math.round(peak) + '%'; api.setResult(null, { peak: Math.round(peak) + '%' }); }
          raf = requestAnimationFrame(loop);
        };
        loop();
        recBtn.disabled = false;
      }
      function record() {
        if (!stream) return;
        const rec = new MediaRecorder(stream); const chunks = [];
        rec.ondataavailable = e => chunks.push(e.data);
        rec.onstop = () => { player.src = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })); player.style.display = ''; player.play(); recBtn.disabled = false; };
        rec.start(); recBtn.disabled = true;
        let s = 5; QFIcon.set(recBtn, 'record', String(s));
        const iv = setInterval(() => { s--; QFIcon.set(recBtn, 'record', String(s)); if (s <= 0) { clearInterval(iv); rec.stop(); QFIcon.set(recBtn, 'record', t('micRecord')); } }, 1000);
      }
      function stop() {
        cancelAnimationFrame(raf);
        if (stream) stream.getTracks().forEach(tr => tr.stop());
        if (actx) actx.close();
        stream = null; actx = null;
      }
      select.onchange = start;
      api.onLeave(stop);
      el.append(
        h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: start }, QFIcon('mic'), t('micStart')), select, recBtn),
        msg,
        h('p', { class: 'help', style: 'margin:14px 0 4px', text: t('micLevel') }),
        h('div', { class: 'meter' }, bar), peakTxt, player);
    }
  });
})();
