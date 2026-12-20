// Script classique chargé dans <head> : applique le thème avant le premier affichage (évite le flash blanc).
(function () {
  try {
    var t = localStorage.getItem('caisseboutique.theme');
    if (t === 'clair' || t === 'sombre') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* rien */ }
})();
