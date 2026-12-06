/* Language runtime: t(key, vars), setLang, apply to [data-i18n] / [data-i18n-ph]. */
(function () {
  const S = window.QFStrings;
  let lang = localStorage.getItem('qf.lang') || 'en';
  if (!S[lang]) lang = 'en';

  function t(key, vars) {
    let s = (S[lang] && S[lang][key]) || S.en[key] || key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (m, n) => (vars[n] != null ? vars[n] : m));
    return s;
  }
  function apply(root) {
    (root || document).querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    (root || document).querySelectorAll('[data-i18n-ph]').forEach(el => { el.placeholder = t(el.dataset.i18nPh); });
  }
  function setLang(l) {
    lang = S[l] ? l : 'en';
    localStorage.setItem('qf.lang', lang);
    document.documentElement.lang = lang;
    apply();
    window.dispatchEvent(new Event('langchange'));
  }
  document.documentElement.lang = lang;
  window.QFI18n = { t, setLang, apply, getLang: () => lang };
})();
