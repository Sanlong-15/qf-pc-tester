/* Disk health shared by the Storage page and Auto-run: full SMART from the bundled smartctl;
   if it is missing, blocked or gives no SMART data, the basic readings (1.9.0) judged the same way. */
(function () {
  const L = window.QFLogic;

  async function fallbackDisks(qf) {
    const [list, wear] = await Promise.all([qf.getDiskHealth().catch(() => []), qf.getDiskWear ? qf.getDiskWear().catch(() => ({})) : {}]);
    const w = (wear && wear.supported && !wear.error && wear.disks) || [];
    return list.map((d, i) => {
      const x = w.length === list.length ? w[i] : w.find(v => v.name && d.name && v.name.trim() === d.name.trim()) || {};
      return { model: d.name || null, type: d.type || null, size: d.size || null,
        passed: d.smart ? /^ok$/i.test(d.smart) : null, reallocated: null, pending: null, uncorrectable: x.readErrors != null ? x.readErrors : null,
        mediaErrors: null, criticalWarning: null, lifeLeft: x.wear != null ? Math.max(0, 100 - x.wear) : null,
        hours: x.hours != null ? x.hours : null, temp: x.temp != null ? x.temp : null, source: 'windows' };
    });
  }

  /** -> { list, smart, rows, status, details }. t translates the verdict word. */
  QFApp.readDisks = async function (t) {
    const qf = QFApp.qf;
    const r = qf.getSmart ? await qf.getSmart().catch(() => ({ supported: false })) : { supported: false };
    const list = r.supported ? r.disks : await fallbackDisks(qf);
    return Object.assign({ list, smart: !!r.supported }, L.diskDetails(list, v => t(v === 'warn' ? 'passWarn' : v)));
  };
})();
