// Chargement des données de démonstration (fichier donnees.json, mis en cache hors ligne).
export async function chargerDonneesDemo() {
  const reponse = await fetch('donnees.json', { cache: 'no-cache' });
  if (!reponse.ok) throw new Error('donnees.json introuvable');
  return reponse.json();
}
