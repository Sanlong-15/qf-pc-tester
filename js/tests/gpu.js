/* GPU stress: heavy WebGL fragment shader, frames per second each second, freeze / drop / context-loss detection. */
(function () {
  const { h } = QFApp;
  const L = window.QFLogic;
  const secs = () => Math.max(20, Math.min(1800, +localStorage.getItem('qf.gpuSecs') || 60));

  const VS = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  // Animated fractal + lighting: heavy on every pixel, cheap to set up.
  const FS = `precision highp float;
    uniform vec2 res; uniform float t;
    void main(){
      vec2 uv = (gl_FragCoord.xy - 0.5 * res) / res.y;
      vec2 c = vec2(-0.745 + 0.02 * sin(t * 0.3), 0.186 + 0.02 * cos(t * 0.2)) + uv * (0.6 + 0.5 * sin(t * 0.25));
      vec2 z = vec2(0.0); float n = 0.0;
      for (int i = 0; i < 400; i++) {
        z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
        if (dot(z, z) > 16.0) break;
        n += 1.0;
      }
      float s = n / 400.0;
      vec3 col = 0.5 + 0.5 * cos(6.2831 * (s * 3.0 + vec3(0.0, 0.33, 0.67)) + t);
      gl_FragColor = vec4(col * (0.3 + 0.7 * sqrt(s)), 1.0);
    }`;

  function setup(canvas) {
    const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    // Blend every pass into the last one: tile GPUs (Apple, phones) skip hidden opaque draws, blended ones must all be shaded.
    gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    return { gl, res: gl.getUniformLocation(prog, 'res'), t: gl.getUniformLocation(prog, 't') };
  }
  function renderer() {
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    } catch (e) { return null; }
  }

  QFApp.gpu = { setup, renderer, secs };
  QFApp.registerTest({
    id: 'gpu', titleKey: 'step_gpu', helpKey: 'gpuHelp', helpVars: () => ({ s: secs() }), allowNA: true,
    render(el, api) {
      const { t, stat, qf } = api;
      const prev = api.result().details;
      const stats = h('div', { class: 'stats' },
        stat('gpuFps', '—', 'gFps'), stat('coolDrop', prev.drop || '—', 'gDrop'),
        stat('gpuFreezes', prev.freezes || '—', 'gFrz'), stat('gpuTemp', prev.gpuTemp || '—', 'gTemp'));
      const canvas = h('canvas', { style: 'width:100%;height:340px;border-radius:10px;background:#000;display:block' });
      const prog = h('i'); const msg = h('div');
      const dur = h('input', { type: 'number', min: 20, max: 1800, step: 10, value: secs(), style: 'width:100px',
        onchange: e => localStorage.setItem('qf.gpuSecs', e.target.value) });
      const startBtn = h('button', { class: 'btn primary big', type: 'button', onclick: run }, QFIcon('play'), t('start'));
      const stopBtn = h('button', { class: 'btn big', type: 'button', disabled: true, onclick: () => finish(true) }, QFIcon('stop'), t('stop'));
      let raf = 0, timers = [], running = false, lost = false, fps = [], frames = 0, maxTemp = null, total = 0, passes = 1;
      const WARMUP = 10;   // seconds spent raising the load until the GPU drops below ~55 fps

      const cleanup = () => { cancelAnimationFrame(raf); timers.forEach(clearInterval); timers = []; running = false; };
      function finish(early) {
        if (!running) return;
        cleanup();
        startBtn.disabled = false; stopBtn.disabled = true; dur.disabled = false;
        const ev = L.evaluateGpu({ fps, contextLost: lost });
        const avg = fps.length ? Math.round(fps.reduce((a, b) => a + b, 0) / fps.length) : 0;
        document.getElementById('gDrop').textContent = ev.dropPct == null ? '—' : ev.dropPct.toFixed(0) + '%';
        document.getElementById('gFrz').textContent = ev.freezes;
        if (early && !lost) { msg.innerHTML = ''; msg.append(h('div', { class: 'warn', text: t('coolStopped') })); return; }
        api.setResult(ev.status, { avgFps: avg + ' fps', drop: ev.dropPct == null ? '—' : ev.dropPct.toFixed(0) + '%',
          freezes: String(ev.freezes), load: '×' + passes, gpuTemp: maxTemp == null ? '—' : Math.round(maxTemp) + ' °C', renderer: renderer() || '' });
      }
      function run() {
        msg.innerHTML = '';
        const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
        const g = setup(canvas);
        if (!g) { msg.append(h('div', { class: 'err', text: t('gpuNoWebgl') })); api.setResult('fail', { renderer: renderer() || '' }); return; }
        total = secs() + WARMUP; fps = []; frames = 0; lost = false; maxTemp = null; running = true; passes = 1;
        startBtn.disabled = true; stopBtn.disabled = false; dur.disabled = true;
        const t0 = performance.now();
        const frame = now => {
          if (!running) return;
          g.gl.viewport(0, 0, canvas.width, canvas.height);
          g.gl.uniform2f(g.res, canvas.width, canvas.height);
          g.gl.uniform1f(g.t, (now - t0) / 1000);
          for (let k = 0; k < passes; k++) { g.gl.blendColor(0, 0, 0, 1 / (k + 1)); g.gl.drawArrays(g.gl.TRIANGLE_STRIP, 0, 4); }
          frames++;
          raf = requestAnimationFrame(frame);
        };
        raf = requestAnimationFrame(frame);
        timers.push(setInterval(() => {
          const el = (performance.now() - t0) / 1000;
          if (el < WARMUP) { if (frames >= 55 && passes < 1024) passes *= 2; }
          else if (!document.hidden) fps.push(frames);
          document.getElementById('gFps').textContent = frames;
          frames = 0;
          prog.style.width = Math.min(100, ((performance.now() - t0) / 1000 / total) * 100) + '%';
          if ((performance.now() - t0) / 1000 >= total) finish(false);
        }, 1000));
        if (qf && qf.getGpuSensors) {
          const poll = () => qf.getGpuSensors().then(s => {
            const v = L.cleanTemp(s.gpuTemp);
            if (v != null) { maxTemp = Math.max(maxTemp || 0, v); document.getElementById('gTemp').textContent = Math.round(v) + ' °C'; }
          }).catch(() => {});
          poll(); timers.push(setInterval(poll, 3000));
        }
      }
      const onLost = e => { e.preventDefault(); lost = true; msg.append(h('div', { class: 'err', text: t('gpuLost') })); finish(false); };
      canvas.addEventListener('webglcontextlost', onLost);
      api.onLeave(() => { if (running) finish(true); cleanup(); });
      el.append(
        h('div', { class: 'row' }, startBtn, stopBtn, h('label', { class: 'field' }, t('coolDuration'), dur)),
        h('div', { class: 'help', style: 'margin:6px 0 0', text: renderer() || '' }),
        h('div', { class: 'progress' }, prog), msg, stats, canvas);
    }
  });
})();
