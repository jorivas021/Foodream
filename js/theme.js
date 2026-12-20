// Thème clair / sombre / automatique. La valeur est aussi dans localStorage pour être lue avant l'affichage.
const CLE = 'caisseboutique.theme';

export function appliquerTheme(theme) {
  const racine = document.documentElement;
  if (theme === 'clair' || theme === 'sombre') racine.dataset.theme = theme;
  else delete racine.dataset.theme;
  try {
    localStorage.setItem(CLE, theme);
  } catch {
    /* stockage indisponible */
  }
}
