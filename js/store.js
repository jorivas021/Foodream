// Panier en cours. Conservé dans localStorage pour survivre à un rechargement de la page.
import { QUANTITE_MAX } from './config.js';

const CLE = 'caisseboutique.panier';
const abonnes = new Set();
const panier = charger();

function charger() {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) || '[]');
    return new Map(brut.filter(([id, q]) => typeof id === 'string' && Number.isInteger(q) && q > 0 && q <= QUANTITE_MAX));
  } catch {
    return new Map();
  }
}

function sauver() {
  try {
    localStorage.setItem(CLE, JSON.stringify([...panier]));
  } catch {
    /* stockage plein ou interdit : le panier reste en mémoire */
  }
  for (const f of abonnes) f();
}

export const lignes = () => [...panier].map(([produitId, quantite]) => ({ produitId, quantite }));
export const quantite = (id) => panier.get(id) || 0;
export const nbArticles = () => [...panier.values()].reduce((s, q) => s + q, 0);
export const nbReferences = () => panier.size;
export const estVide = () => panier.size === 0;

export function definir(id, q) {
  const n = Math.min(QUANTITE_MAX, Math.floor(Number(q)));
  if (!(n > 0)) panier.delete(id);
  else panier.set(id, n);
  sauver();
}

export const ajouter = (id, n = 1) => definir(id, quantite(id) + n);

export function retirer(id) {
  panier.delete(id);
  sauver();
}

export function vider() {
  panier.clear();
  sauver();
}

/** Supprime du panier les produits qui n'existent plus (après import ou réinitialisation). */
export function purger(idsConnus) {
  let change = false;
  for (const id of [...panier.keys()]) {
    if (!idsConnus.has(id)) {
      panier.delete(id);
      change = true;
    }
  }
  if (change) sauver();
}

export function abonner(fonction) {
  abonnes.add(fonction);
  return () => abonnes.delete(fonction);
}
