// Constantes de l'application.
export const APP_VERSION = '2.0.0';
export const DB_NAME = 'caisse-boutique';
export const DB_VERSION = 2;

// Taux de TVA en dix-millièmes (1925 = 19,25 %). On évite les nombres à virgule
// pour que les arrondis soient exacts : 9 000 x 19,25 % = 1 732,5 -> 1 733.
export const TAUX_TVA_DEFAUT = 1925;

export const BOUTIQUE_DEFAUT = 'Boutique de quartier';
export const VENDEUR_DEFAUT = 'Vendeur';
export const SEUIL_SAUVEGARDE_JOURS = 7;
export const QUANTITE_MAX = 9999;

// Visuel de chaque produit dans img/produits/. Pour utiliser une vraie photo, déposez le fichier dans ce
// dossier (ex. A01.jpg), changez le nom ci-dessous, puis lancez `npm run precache`.
// Les produits absents de la liste utilisent l'image par défaut (ou la photo importée dans l'écran Stock).
export const ILLUSTRATIONS = new Map([
  ['A01', 'A01.svg'],
  ['A02', 'A02.svg'],
  ['A03', 'A03.svg'],
  ['A04', 'A04.svg'],
  ['A05', 'A05.svg'],
  ['A06', 'A06.svg'],
]);
