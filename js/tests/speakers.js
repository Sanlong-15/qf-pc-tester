/* Speakers: left / right / both tones and a frequency sweep via Web Audio. */
(function () {
  const { h } = QFApp;
  let ctx = null;
  const audio = () => (ctx = ctx || new (window.AudioContext || window.webkitAudioContext)());

  function tone({ pan = 0, freq = 440, endFreq = null, secs = 1.2 }) {
    const a = audio();
    a.resume();
    const osc = a.createOscillator(), gain = a.createGain(), p = a.createStereoPanner();
    const now = a.currentTime;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + secs);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.35, now + 0.05);
    gain.gain.setValueAtTime(0.35, now + secs - 0.1);
    gain.gain.linearRampToValueAtTime(0, now + secs);
    p.pan.value = pan;
    osc.connect(gain).connect(p).connect(a.destination);
    osc.start(now); osc.stop(now + secs);
  }

  /** Speaker + mic self-test: play 1 kHz left, then right; the mic listens for it (echo cancelling off).
      Returns {left, right, margins:[dB, dB]}; throws if the mic cannot be opened. */
  async function speakerSelfTest(onStep) {
    const FREQ = 1000, MARGIN = 15;
    if (QFApp.qf && QFApp.qf.askMedia && !(await QFApp.qf.askMedia('microphone'))) throw new Error(QFI18n.t('micBlocked'));
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const a = audio(); await a.resume();
    const an = a.createAnalyser(); an.fftSize = 8192; an.smoothingTimeConstant = 0;
    const src = a.createMediaStreamSource(stream); src.connect(an);
    const buf = new Float32Array(an.frequencyBinCount);
    const bin = Math.round(FREQ / (a.sampleRate / an.fftSize));
    const level = () => { an.getFloatFrequencyData(buf); return Math.max(buf[bin - 1], buf[bin], buf[bin + 1]); };
    const listen = async ms => { let best = -Infinity; const end = performance.now() + ms; while (performance.now() < end) { best = Math.max(best, level()); await QFApp.sleep(40); } return best; };
    const quiet = async ms => { const v = []; const end = performance.now() + ms; while (performance.now() < end) { v.push(level()); await QFApp.sleep(40); } v.sort((x, y) => x - y); return v[Math.floor(v.length / 2)]; };
    try {
      onStep && onStep('noise');
      const noise = await quiet(600);
      const out = {};
      for (const [side, pan] of [['left', -1], ['right', 1]]) {
        onStep && onStep(side);
        tone({ pan, freq: FREQ, secs: 1 });
        await QFApp.sleep(150);
        const peak = await listen(800);
        out[side + 'Db'] = Math.round(peak - noise);
        out[side] = peak - noise >= MARGIN;
        await QFApp.sleep(250);
      }
      return out;
    } finally {
      src.disconnect(); stream.getTracks().forEach(tr => tr.stop());
    }
  }
  /** Runs the self-test and writes the Speakers and Microphone results. */
  async function selfTestAndMark(onStep) {
    const r = await speakerSelfTest(onStep);
    const v = window.QFLogic.selfTestVerdict(r);
    const ok = x => (x ? '✓' : '✗');
    const txt = `${QFI18n.t('spkLeft')} ${ok(r.left)} · ${QFI18n.t('spkRight')} ${ok(r.right)}`;
    QFApp.setResult('speakers', { status: v.speakers, details: { selfTest: txt } });
    QFApp.setResult('microphone', { status: v.mic, details: { selfTest: r.left || r.right ? '✓' : '✗' } });
    return Object.assign({ txt }, r, v);
  }
  QFApp.speakerSelfTest = selfTestAndMark; QFApp.soundCheck = speakerSelfTest; QFApp.playTone = tone;

  QFApp.registerTest({
    id: 'speakers', titleKey: 'step_speakers', helpKey: 'spkHelp',
    render(el, api) {
      const { t } = api;
      const played = new Set(api.result().details.played ? api.result().details.played.split(', ') : []);
      const mark = k => { played.add(k); api.setResult(null, { played: [...played].join(', ') }); };
      const b = (key, opts) => h('button', { class: 'btn big', type: 'button', onclick: () => { tone(opts); mark(t(key)); } }, QFIcon('volume'), t(key));
      const stMsg = h('div', { class: 'help', style: 'margin-top:8px' });
      const stBtn = h('button', { class: 'btn primary big', type: 'button', onclick: async () => {
        stBtn.disabled = true; stMsg.className = 'help'; stMsg.textContent = t('selfNoise');
        try {
          const r = await selfTestAndMark(step => { stMsg.textContent = t(step === 'noise' ? 'selfNoise' : step === 'left' ? 'selfLeft' : 'selfRight'); });
          stMsg.className = r.speakers === 'pass' ? 'ok-msg' : r.speakers === 'fail' ? 'err' : 'warn';
          stMsg.textContent = r.speakers === 'pass' ? t('selfOk') : r.speakers === 'fail' ? t('selfOneSide', { side: t(r.left ? 'spkRight' : 'spkLeft') }) : t('selfNone');
        } catch (e) { stMsg.className = 'err'; stMsg.textContent = t('permDenied', { err: e.message || e.name }); }
        stBtn.disabled = false;
      } }, QFIcon('mic'), t('selfTest'));
      el.append(h('div', { class: 'row' }, stBtn), h('p', { class: 'help', text: t('selfHelp') }), stMsg,
        h('h2', { style: 'margin-top:18px', text: t('spkByEar') }),
        h('div', { class: 'row' },
        b('spkLeft', { pan: -1 }), b('spkRight', { pan: 1 }), b('spkBoth', { pan: 0 }),
        b('spkSweep', { freq: 60, endFreq: 12000, secs: 5 })));
    }
  });
})();
