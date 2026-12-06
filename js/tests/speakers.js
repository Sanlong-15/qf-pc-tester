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

  QFApp.registerTest({
    id: 'speakers', titleKey: 'step_speakers', helpKey: 'spkHelp',
    render(el, api) {
      const { t } = api;
      const played = new Set(api.result().details.played ? api.result().details.played.split(', ') : []);
      const mark = k => { played.add(k); api.setResult(null, { played: [...played].join(', ') }); };
      const b = (key, opts) => h('button', { class: 'btn big', type: 'button', onclick: () => { tone(opts); mark(t(key)); } }, QFIcon('volume'), t(key));
      el.append(h('div', { class: 'row' },
        b('spkLeft', { pan: -1 }), b('spkRight', { pan: 1 }), b('spkBoth', { pan: 0 }),
        b('spkSweep', { freq: 60, endFreq: 12000, secs: 5 })));
    }
  });
})();
