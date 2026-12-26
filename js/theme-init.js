// Script classique chargé dans <head> : applique le thème avant le premier affichage (évite le flash blanc)
// et saute l'écran de démarrage si l'application a déjà été ouverte pendant cette session.
(function () {
  try {
    var t = localStorage.getItem('caisseboutique.theme');
    if (t === 'clair' || t === 'sombre') document.documentElement.setAttribute('data-theme', t);
    if (sessionStorage.getItem('caisseboutique.splash')) document.documentElement.classList.add('sans-splash');
  } catch (e) { /* rien */ }
})();
