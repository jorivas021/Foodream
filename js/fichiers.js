// Téléchargement et lecture de fichiers (sauvegarde JSON, exports CSV, photos de produits).

export function telecharger(nom, contenu, type = 'application/json') {
  const blob = new Blob([contenu], { type });
  const url = URL.createObjectURL(blob);
  const lien = document.createElement('a');
  lien.href = url;
  lien.download = nom;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function lireTexte(fichier, tailleMax = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    if (fichier.size > tailleMax) return reject(new Error('Fichier trop volumineux.'));
    const lecteur = new FileReader();
    lecteur.onload = () => resolve(String(lecteur.result));
    lecteur.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    lecteur.readAsText(fichier);
  });
}

/** Réduit une photo (480 px max, JPEG) avant de la stocker dans la base. */
export async function redimensionnerImage(fichier, cote = 480) {
  if (!fichier.type.startsWith('image/')) throw new Error("Ce fichier n'est pas une image.");
  if (fichier.size > 12 * 1024 * 1024) throw new Error('Image trop lourde (12 Mo maximum).');
  const bitmap = await createImageBitmap(fichier);
  const echelle = Math.min(1, cote / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * echelle);
  canvas.height = Math.round(bitmap.height * echelle);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.82);
}

export function horodatage() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
