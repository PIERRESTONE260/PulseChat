/* PulseChat — thèmes professionnels. Chargé avant les feuilles CSS pour éviter le flash. */
(() => {
  'use strict';
  const KEY = 'pulsechat_theme';
  const themes = [{"id":"pulse-bleu","name":"Pulse Bleu","tag":"Clair","colors":["#1D4ED8","#2563EB","#EFF6FF"]},{"id":"nuit-tech","name":"Nuit Tech","tag":"Sombre","colors":["#0B1220","#0F172A","#2563EB"]},{"id":"noir-amoled","name":"Noir AMOLED","tag":"OLED","colors":["#000000","#111111","#2563EB"]},{"id":"brume-claire","name":"Brume Claire","tag":"Clair","colors":["#F1F5F9","#E2E8F0","#0F766E"]},{"id":"ocean-cyan","name":"Océan / Cyan","tag":"Frais","colors":["#0284C7","#06B6D4","#E0F2FE"]},{"id":"crepuscule","name":"Crépuscule","tag":"Violet","colors":["#1E1B4B","#2E1065","#EC4899"]},{"id":"foret-emeraude","name":"Forêt Émeraude","tag":"Vert","colors":["#064E3B","#0F766E","#10B981"]},{"id":"sable-dore","name":"Sable Doré","tag":"Chaud","colors":["#FAF7F2","#F5EBE0","#B45309"]},{"id":"bordeaux-royal","name":"Bordeaux Royal","tag":"Rouge","colors":["#450A0A","#311010","#991B1B"]},{"id":"charbon-minimal","name":"Charbon Minimal","tag":"Sobre","colors":["#181818","#27272A","#71717A"]}];
  const valid = new Set(themes.map(t => t.id));
  const root = document.documentElement;
  const getSaved = () => {
    try { const value = localStorage.getItem(KEY); return valid.has(value) ? value : 'pulse-bleu'; }
    catch (_) { return 'pulse-bleu'; }
  };
  const apply = (id, persist = true) => {
    const theme = valid.has(id) ? id : 'pulse-bleu';
    root.setAttribute('data-theme', theme);
    if (persist) { try { localStorage.setItem(KEY, theme); } catch (_) {} }
    document.querySelectorAll('[data-pulse-theme]').forEach(button => {
      const active = button.dataset.pulseTheme === theme;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('[data-pulse-theme]').forEach(button => {\n      const check = button.querySelector('.theme-check');\n      if (check) check.textContent = button.dataset.pulseTheme === theme ? '✓' : '';\n    });\n    document.dispatchEvent(new CustomEvent('pulsechat:themechange', { detail: { theme } }));
    return theme;
  };
  apply(getSaved(), false);
  window.PulseThemes = { themes, apply, get: getSaved, key: KEY };
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-pulse-theme]');
    if (button) apply(button.dataset.pulseTheme);
  });
})();