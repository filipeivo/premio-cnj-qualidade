// Aplica o tema salvo antes da primeira pintura (arquivo externo para a CSP não precisar de script inline)
(function () {
  try {
    var t = localStorage.getItem('tema') || 'auto';
    if (t !== 'auto') document.documentElement.setAttribute('data-theme', t);
  } catch (e) {}
})();
