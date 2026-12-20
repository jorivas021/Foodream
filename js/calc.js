// Règles de gestion : fonctions pures, sans DOM ni base de données.
// Ce fichier est testé avec node:test (voir tests/calc.test.js).
import { TAUX_TVA_DEFAUT, QUANTITE_MAX } from './config.js';

/* ------------------------------------------------------------------ */
/* Arithmétique exacte                                                */
/* ------------------------------------------------------------------ */

/** Division entière arrondie à l'entier le plus proche (0,5 s'arrondit en s'éloignant de zéro). */
export function diviserArrondi(n, d) {
  const signe = n < 0 ? -1 : 1;
  return signe * Math.floor((Math.abs(n) * 2 + d) / (2 * d));
}

export function totalLigne(ligne) {
  return ligne.quantite * ligne.prixUnitaire;
}

/**
 * Totaux d'un ensemble de lignes (prix unitaires HT).
 * Le TTC est arrondi au franc près, la TVA est la différence TTC - HT.
 * Exemple imposé : HT 9 000 -> TTC 10 733 -> TVA 1 733.
 * @param {{quantite:number, prixUnitaire:number}[]} lignes
 * @param {number} taux taux de TVA en dix-millièmes (1925 = 19,25 %)
 */
export function calculerTotaux(lignes, taux = TAUX_TVA_DEFAUT) {
  const ht = lignes.reduce((somme, l) => somme + totalLigne(l), 0);
  const ttc = diviserArrondi(ht * (10000 + taux), 10000);
  return { ht, tva: ttc - ht, ttc };
}

/* ------------------------------------------------------------------ */
/* Quantités et stock                                                 */
/* ------------------------------------------------------------------ */

export function quantiteValide(q) {
  return Number.isInteger(q) && q >= 1 && q <= QUANTITE_MAX;
}

function indexerProduits(produits) {
  if (produits instanceof Map) return produits;
  return new Map(produits.map((p) => [p.id, p]));
}

/**
 * Règle : une vente est refusée si la quantité demandée dépasse le stock.
 * @param {{produitId:string, quantite:number}[]} lignes
 * @param {object[]|Map} produits
 * @returns {{ok:boolean, erreurs:{produitId:string, nom:string, demande:number, disponible:number, motif:string}[]}}
 */
export function verifierStock(lignes, produits) {
  const index = indexerProduits(produits);
  const demandes = new Map();
  for (const l of lignes) {
    demandes.set(l.produitId, (demandes.get(l.produitId) || 0) + l.quantite);
  }
  const erreurs = [];
  for (const [produitId, demande] of demandes) {
    const p = index.get(produitId);
    if (!p) {
      erreurs.push({ produitId, nom: produitId, demande, disponible: 0, motif: 'inconnu' });
    } else if (!quantiteValide(demande)) {
      erreurs.push({ produitId, nom: p.nom, demande, disponible: p.stock, motif: 'quantite' });
    } else if (demande > p.stock) {
      erreurs.push({ produitId, nom: p.nom, demande, disponible: p.stock, motif: 'stock' });
    }
  }
  return { ok: erreurs.length === 0, erreurs };
}

export function estStockBas(produit) {
  return produit.stock <= produit.seuil;
}

/** 'rupture' (stock nul), 'bas' (stock <= seuil) ou 'ok'. */
export function niveauStock(produit) {
  if (produit.stock <= 0) return 'rupture';
  return estStockBas(produit) ? 'bas' : 'ok';
}

/** Produits dont le stock vient de passer sous le seuil à cause d'une vente. */
export function nouveauxStocksBas(avant, apres) {
  const index = indexerProduits(avant);
  return apres.filter((p) => {
    const ancien = index.get(p.id);
    return ancien && !estStockBas(ancien) && estStockBas(p);
  });
}

/**
 * Transforme les lignes du panier en lignes de vente (prix et nom figés).
 * Les produits inconnus sont ignorés.
 */
export function enrichirPanier(lignes, produits) {
  const index = indexerProduits(produits);
  const resultat = [];
  for (const l of lignes) {
    const p = index.get(l.produitId);
    if (!p) continue;
    resultat.push({
      produitId: p.id,
      nom: p.nom,
      quantite: l.quantite,
      prixUnitaire: p.prixVente,
      prixAchat: p.prixAchat ?? 0,
      stock: p.stock,
    });
  }
  return resultat;
}

/* ------------------------------------------------------------------ */
/* Avoir (annulation d'une vente validée)                             */
/* ------------------------------------------------------------------ */

export function estAnnulee(venteId, ventes) {
  return ventes.some((v) => v.type === 'avoir' && v.venteOrigine === venteId);
}

/**
 * Règle : une vente validée ne se modifie pas, on l'annule par une vente d'avoir
 * (mêmes lignes, quantités négatives, totaux opposés).
 */
export function construireAvoir(vente, lignesVente, { maintenant = new Date(), vendeur } = {}) {
  if (vente.type === 'avoir') throw new Error("Un avoir ne peut pas être annulé.");
  const avoir = {
    dateHeure: maintenant.toISOString(),
    type: 'avoir',
    venteOrigine: vente.id,
    modePaiement: vente.modePaiement,
    totalHT: -vente.totalHT,
    tva: -vente.tva,
    totalTTC: -vente.totalTTC,
    vendeur: vendeur ?? vente.vendeur,
    taux: vente.taux,
  };
  const lignes = lignesVente.map((l) => ({
    produitId: l.produitId,
    nom: l.nom,
    quantite: -l.quantite,
    prixUnitaire: l.prixUnitaire,
    prixAchat: l.prixAchat,
  }));
  return { avoir, lignes };
}

/* ------------------------------------------------------------------ */
/* Dates et statistiques                                              */
/* ------------------------------------------------------------------ */

export function debutJour(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Début de semaine = lundi 00:00. */
export function debutSemaine(date = new Date()) {
  const d = debutJour(date);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export function debutMois(date = new Date()) {
  const d = debutJour(date);
  d.setDate(1);
  return d;
}

export function ajouterJours(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function dansPeriode(iso, debut, fin) {
  const t = new Date(iso).getTime();
  return t >= debut.getTime() && (fin == null || t < fin.getTime());
}

/** Somme des ventes (les avoirs sont négatifs, donc déduits automatiquement). */
export function agregerVentes(ventes, debut, fin = null) {
  const resultat = { ht: 0, tva: 0, ttc: 0, nb: 0 };
  for (const v of ventes) {
    if (!dansPeriode(v.dateHeure, debut, fin)) continue;
    resultat.ht += v.totalHT;
    resultat.tva += v.tva;
    resultat.ttc += v.totalTTC;
    if (v.type !== 'avoir') resultat.nb += 1;
  }
  return resultat;
}

export function lignesDeLaPeriode(ventes, lignes, debut, fin = null) {
  const ids = new Set(ventes.filter((v) => dansPeriode(v.dateHeure, debut, fin)).map((v) => v.id));
  return lignes.filter((l) => ids.has(l.venteId));
}

/** Marge brute (HT) = somme de quantité x (prix de vente HT - prix d'achat). */
export function margeBrute(lignes) {
  return lignes.reduce((s, l) => s + l.quantite * (l.prixUnitaire - (l.prixAchat ?? 0)), 0);
}

export function produitsLesPlusVendus(lignes, n = 5) {
  const cumul = new Map();
  for (const l of lignes) {
    const c = cumul.get(l.produitId) || { produitId: l.produitId, nom: l.nom, quantite: 0, ca: 0 };
    c.quantite += l.quantite;
    c.ca += l.quantite * l.prixUnitaire;
    cumul.set(l.produitId, c);
  }
  return [...cumul.values()]
    .filter((c) => c.quantite > 0)
    .sort((a, b) => b.quantite - a.quantite || b.ca - a.ca)
    .slice(0, n);
}

/** Chiffre d'affaires HT par jour sur les `jours` derniers jours (aujourd'hui inclus). */
export function serieJournaliere(ventes, jours = 7, fin = new Date()) {
  const aujourdhui = debutJour(fin);
  const serie = [];
  for (let i = jours - 1; i >= 0; i--) {
    const debut = ajouterJours(aujourdhui, -i);
    const agr = agregerVentes(ventes, debut, ajouterJours(debut, 1));
    serie.push({ debut, ht: agr.ht, ttc: agr.ttc, nb: agr.nb });
  }
  return serie;
}

export function joursDepuis(iso, maintenant = new Date()) {
  if (!iso) return Infinity;
  const diff = debutJour(maintenant).getTime() - debutJour(new Date(iso)).getTime();
  return Math.round(diff / 86400000);
}

/* ------------------------------------------------------------------ */
/* Encaissement                                                       */
/* ------------------------------------------------------------------ */

/** Propose le montant exact puis des arrondis courants (ex. 10 733 -> 10 733, 11 000, 15 000, 20 000). */
export function montantsRapides(total) {
  if (total <= 0) return [];
  const arrondi = (pas) => Math.ceil(total / pas) * pas;
  const propositions = [total, arrondi(1000), arrondi(5000), arrondi(10000), arrondi(20000)];
  return [...new Set(propositions)].slice(0, 4);
}

export function monnaieARendre(recu, total) {
  return recu - total;
}

export function telephoneValide(texte) {
  return /^\+?[0-9][0-9 ]{7,16}$/.test(String(texte).trim());
}

/* ------------------------------------------------------------------ */
/* Affichage                                                          */
/* ------------------------------------------------------------------ */

const ESPACE_FINE = '\u00a0'; // espace insécable (présent dans toutes les polices)
const ESPACE_INSECABLE = '\u00a0';

export function formaterNombre(n) {
  const signe = n < 0 ? '\u2212' : '';
  return signe + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ESPACE_FINE);
}

/** 10733 -> "10 733 FCFA" (espaces insécables). */
export function formaterFCFA(n) {
  return `${formaterNombre(n)}${ESPACE_INSECABLE}FCFA`;
}

/** Numéro de ticket : 42 -> "0042" ; les avoirs sont préfixés "AV-". */
export function formaterNumero(vente) {
  const base = String(vente.numero ?? vente.id).padStart(4, '0');
  return vente.type === 'avoir' ? `AV-${base}` : base;
}

/** Convertit une saisie "10 733" ou "10733" en entier ; NaN si invalide. */
export function lireEntier(texte) {
  const propre = String(texte ?? '').replace(/[\s\u00a0\u202f]/g, '');
  return /^\d+$/.test(propre) ? Number(propre) : NaN;
}

/* ------------------------------------------------------------------ */
/* CSV                                                                */
/* ------------------------------------------------------------------ */

/** Échappe une cellule CSV (séparateur ;) et neutralise l'injection de formules tableur. */
export function valeurCSV(valeur) {
  if (valeur == null) return '';
  if (typeof valeur === 'number') return String(valeur);
  let texte = String(valeur);
  if (/^[=+\-@\t\r]/.test(texte)) texte = `'${texte}`;
  if (/[;"\n\r]/.test(texte)) texte = `"${texte.replace(/"/g, '""')}"`;
  return texte;
}

export function versCSV(lignes, colonnes) {
  const entete = colonnes.map((c) => valeurCSV(c.titre)).join(';');
  const corps = lignes.map((l) => colonnes.map((c) => valeurCSV(l[c.cle])).join(';'));
  return [entete, ...corps].join('\r\n');
}

/* ------------------------------------------------------------------ */
/* Validation des saisies                                             */
/* ------------------------------------------------------------------ */

const entierPositif = (n) => Number.isInteger(n) && n >= 0;

export function validerProduit(p, { creation = false } = {}) {
  const erreurs = {};
  if (!/^[A-Za-z0-9_-]{1,20}$/.test(p.id ?? '')) {
    erreurs.id = 'Code de 1 à 20 caractères : lettres, chiffres, - ou _.';
  }
  const nom = String(p.nom ?? '').trim();
  if (nom.length < 1 || nom.length > 80) erreurs.nom = 'Nom obligatoire (80 caractères maximum).';
  if (String(p.categorie ?? '').length > 40) erreurs.categorie = 'Catégorie trop longue (40 caractères maximum).';
  if (!Number.isInteger(p.prixVente) || p.prixVente < 1) erreurs.prixVente = 'Prix de vente : entier supérieur à 0.';
  if (!entierPositif(p.prixAchat)) erreurs.prixAchat = "Prix d'achat : entier supérieur ou égal à 0.";
  if (!entierPositif(p.seuil)) erreurs.seuil = 'Seuil : entier supérieur ou égal à 0.';
  if (creation && !entierPositif(p.stock)) erreurs.stock = 'Stock : entier supérieur ou égal à 0.';
  return { ok: Object.keys(erreurs).length === 0, erreurs };
}

export function validerApprovisionnement(a) {
  const erreurs = {};
  if (!a.produitId) erreurs.produitId = 'Choisissez un produit.';
  if (!quantiteValide(a.quantite)) erreurs.quantite = `Quantité : entier entre 1 et ${QUANTITE_MAX}.`;
  if (!entierPositif(a.prixAchat)) erreurs.prixAchat = "Prix d'achat : entier supérieur ou égal à 0.";
  if (!a.date || Number.isNaN(new Date(a.date).getTime())) erreurs.date = 'Date invalide.';
  if (String(a.fournisseur ?? '').length > 80) erreurs.fournisseur = 'Nom du fournisseur trop long.';
  return { ok: Object.keys(erreurs).length === 0, erreurs };
}

const MAGASINS = ['produits', 'ventes', 'lignes_vente', 'approvisionnements', 'parametres'];

/** Vérifie la structure d'un fichier de sauvegarde avant de remplacer les données. */
export function validerSauvegarde(objet) {
  if (!objet || typeof objet !== 'object') return { ok: false, erreur: 'Fichier illisible.' };
  if (objet.application !== 'CaisseBoutique') {
    return { ok: false, erreur: "Ce fichier n'est pas une sauvegarde CaisseBoutique." };
  }
  const donnees = objet.donnees;
  if (!donnees || typeof donnees !== 'object') return { ok: false, erreur: 'Données manquantes.' };
  for (const nom of MAGASINS) {
    if (!Array.isArray(donnees[nom])) return { ok: false, erreur: `Section « ${nom} » manquante.` };
  }
  for (const p of donnees.produits) {
    const v = validerProduit({ ...p, id: p.id }, { creation: true });
    if (!v.ok) return { ok: false, erreur: `Produit invalide (${p.id ?? '?'}).` };
  }
  for (const v of donnees.ventes) {
    const valide =
      Number.isInteger(v.id) &&
      !Number.isNaN(new Date(v.dateHeure).getTime()) &&
      Number.isFinite(v.totalHT) &&
      Number.isFinite(v.tva) &&
      Number.isFinite(v.totalTTC);
    if (!valide) return { ok: false, erreur: `Vente invalide (${v.id ?? '?'}).` };
  }
  for (const l of donnees.lignes_vente) {
    const valide =
      Number.isInteger(l.venteId) &&
      typeof l.produitId === 'string' &&
      Number.isInteger(l.quantite) &&
      Number.isFinite(l.prixUnitaire);
    if (!valide) return { ok: false, erreur: 'Ligne de vente invalide.' };
  }
  for (const a of donnees.approvisionnements) {
    if (typeof a.produitId !== 'string' || !Number.isInteger(a.quantite)) {
      return { ok: false, erreur: 'Approvisionnement invalide.' };
    }
  }
  for (const p of donnees.parametres) {
    if (typeof p.cle !== 'string') return { ok: false, erreur: 'Paramètre invalide.' };
  }
  return { ok: true };
}
