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

// Produits ayant une illustration dans img/produits/ (les autres utilisent l'image par défaut).
export const ILLUSTRATIONS = new Set(['A01', 'A02', 'A03', 'A04', 'A05', 'A06']);
