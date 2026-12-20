// Base de données locale (IndexedDB).
//
// Schéma :
//   produits            clé id (code)        index par_categorie (v2)
//   ventes              clé id auto          index par_date (v2)
//   lignes_vente        clé id auto          index par_vente
//   approvisionnements  clé id auto          index par_produit
//   parametres          clé cle (v2)
//
// Historique des versions :
//   v1  produits, ventes, lignes_vente, approvisionnements
//   v2  + parametres, + index par_categorie / par_date,
//       migration des données : catégorie par défaut, numéro et type des ventes.
import { DB_NAME, DB_VERSION, TAUX_TVA_DEFAUT, BOUTIQUE_DEFAUT, VENDEUR_DEFAUT } from './config.js';
import {
  verifierStock, calculerTotaux, construireAvoir, estAnnulee, validerProduit,
  validerApprovisionnement, validerSauvegarde, nouveauxStocksBas, quantiteValide,
} from './calc.js';

export const MAGASINS = ['produits', 'ventes', 'lignes_vente', 'approvisionnements', 'parametres'];

export class ErreurStock extends Error {
  constructor(details) {
    super('Stock insuffisant');
    this.name = 'ErreurStock';
    this.details = details;
  }
}

export class ErreurMetier extends Error {
  constructor(message, champs = {}) {
    super(message);
    this.name = 'ErreurMetier';
    this.champs = champs;
  }
}

/* ---------------- Utilitaires promesses ---------------- */

const promesse = (requete) =>
  new Promise((resolve, reject) => {
    requete.onsuccess = () => resolve(requete.result);
    requete.onerror = () => reject(requete.error);
  });

const terminer = (tx) =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction annulée'));
  });

/* ---------------- Migrations ---------------- */

/** Une fonction par version : elle fait passer le schéma de (n-1) à n. */
export const MIGRATIONS = {
  1(db) {
    db.createObjectStore('produits', { keyPath: 'id' });
    db.createObjectStore('ventes', { keyPath: 'id', autoIncrement: true });
    const lignes = db.createObjectStore('lignes_vente', { keyPath: 'id', autoIncrement: true });
    lignes.createIndex('par_vente', 'venteId');
    const appro = db.createObjectStore('approvisionnements', { keyPath: 'id', autoIncrement: true });
    appro.createIndex('par_produit', 'produitId');
  },

  2(db, tx) {
    db.createObjectStore('parametres', { keyPath: 'cle' });
    const produits = tx.objectStore('produits');
    const ventes = tx.objectStore('ventes');
    produits.createIndex('par_categorie', 'categorie');
    ventes.createIndex('par_date', 'dateHeure');

    // Données existantes (créées en v1) : on complète les champs ajoutés en v2.
    produits.openCursor().onsuccess = (e) => {
      const curseur = e.target.result;
      if (!curseur) return;
      const p = curseur.value;
      if (!p.categorie) p.categorie = 'Divers';
      if (p.prixAchat == null) p.prixAchat = 0;
      curseur.update(p);
      curseur.continue();
    };
    ventes.openCursor().onsuccess = (e) => {
      const curseur = e.target.result;
      if (!curseur) return;
      const v = curseur.value;
      if (v.numero == null) v.numero = v.id;
      if (!v.type) v.type = 'vente';
      curseur.update(v);
      curseur.continue();
    };
  },
};

export function appliquerMigrations(db, tx, ancienneVersion, nouvelleVersion) {
  for (let v = ancienneVersion + 1; v <= nouvelleVersion; v++) {
    if (!MIGRATIONS[v]) throw new Error(`Migration ${v} manquante`);
    MIGRATIONS[v](db, tx);
  }
}

/* ---------------- Ouverture ---------------- */

let connexion = null;

export function ouvrirDB(nom = DB_NAME, version = DB_VERSION) {
  return new Promise((resolve, reject) => {
    const requete = indexedDB.open(nom, version);
    requete.onupgradeneeded = (e) => {
      appliquerMigrations(requete.result, requete.transaction, e.oldVersion, e.newVersion);
    };
    requete.onsuccess = () => {
      const db = requete.result;
      // Une autre fenêtre veut migrer la base : on libère la connexion.
      db.onversionchange = () => {
        db.close();
        connexion = null;
      };
      resolve(db);
    };
    requete.onerror = () => reject(requete.error);
    requete.onblocked = () => reject(new Error('Base bloquée par un autre onglet : fermez-le puis réessayez.'));
  });
}

export async function getDB() {
  if (!connexion) connexion = ouvrirDB();
  try {
    return await connexion;
  } catch (e) {
    connexion = null;
    throw e;
  }
}

export function fermerDB() {
  if (connexion) connexion.then((db) => db.close()).catch(() => {});
  connexion = null;
}

/* ---------------- Lectures ---------------- */

export async function toutLire(magasin) {
  const db = await getDB();
  return promesse(db.transaction(magasin).objectStore(magasin).getAll());
}

export async function lire(magasin, cle) {
  const db = await getDB();
  return promesse(db.transaction(magasin).objectStore(magasin).get(cle));
}

export async function lignesDeVente(venteId) {
  const db = await getDB();
  return promesse(db.transaction('lignes_vente').objectStore('lignes_vente').index('par_vente').getAll(venteId));
}

export async function approvisionnementsDuProduit(produitId) {
  const db = await getDB();
  return promesse(
    db.transaction('approvisionnements').objectStore('approvisionnements').index('par_produit').getAll(produitId),
  );
}

/* ---------------- Paramètres ---------------- */

const PARAMETRES_DEFAUT = {
  tva: TAUX_TVA_DEFAUT,
  boutique: BOUTIQUE_DEFAUT,
  vendeur: VENDEUR_DEFAUT,
  theme: 'auto',
  notifications: false,
  derniereSauvegarde: null,
  installProposee: false,
};

export async function getParametres() {
  const lignes = await toutLire('parametres');
  const valeurs = { ...PARAMETRES_DEFAUT };
  for (const l of lignes) valeurs[l.cle] = l.valeur;
  return valeurs;
}

export async function setParametre(cle, valeur) {
  const db = await getDB();
  const tx = db.transaction('parametres', 'readwrite');
  tx.objectStore('parametres').put({ cle, valeur });
  await terminer(tx);
}

/* ---------------- Initialisation ---------------- */

/**
 * Charge les données de démonstration une seule fois (premier lancement).
 * Si la base contient déjà des produits (ex. migrée depuis la v1), on n'y touche pas.
 */
export async function initialiser(donneesInitiales) {
  const db = await getDB();
  const [dejaFait, nbProduits] = await Promise.all([
    lire('parametres', 'initialise'),
    promesse(db.transaction('produits').objectStore('produits').count()),
  ]);
  if (dejaFait) return false;
  const tx = db.transaction(['produits', 'parametres'], 'readwrite');
  const fin = terminer(tx);
  if (nbProduits === 0 && donneesInitiales) {
    for (const p of donneesInitiales.produits) {
      const v = validerProduit(p, { creation: true });
      if (v.ok) tx.objectStore('produits').put({ ...p });
    }
    if (donneesInitiales.boutique) tx.objectStore('parametres').put({ cle: 'boutique', valeur: donneesInitiales.boutique });
    if (donneesInitiales.vendeur) tx.objectStore('parametres').put({ cle: 'vendeur', valeur: donneesInitiales.vendeur });
  }
  tx.objectStore('parametres').put({ cle: 'initialise', valeur: true });
  await fin;
  return true;
}

/* ---------------- Vente (une seule transaction) ---------------- */

/**
 * Crée la vente, ses lignes ET baisse les stocks dans UNE transaction :
 * si le stock est insuffisant ou si une écriture échoue, rien n'est enregistré.
 */
export async function enregistrerVente({ lignes, modePaiement, vendeur, taux, montantRecu, telephone, reference }) {
  if (!lignes.length) throw new ErreurMetier('Le panier est vide.');
  const db = await getDB();
  const tx = db.transaction(['produits', 'ventes', 'lignes_vente'], 'readwrite');
  const fin = terminer(tx);
  fin.catch(() => {});
  try {
    const magasinProduits = tx.objectStore('produits');
    const produits = await promesse(magasinProduits.getAll());
    const controle = verifierStock(lignes, produits);
    if (!controle.ok) throw new ErreurStock(controle.erreurs);

    const index = new Map(produits.map((p) => [p.id, p]));
    const lignesVente = lignes.map((l) => {
      const p = index.get(l.produitId);
      return { produitId: p.id, nom: p.nom, quantite: l.quantite, prixUnitaire: p.prixVente, prixAchat: p.prixAchat ?? 0 };
    });
    const totaux = calculerTotaux(lignesVente, taux);
    const vente = {
      dateHeure: new Date().toISOString(),
      type: 'vente',
      modePaiement,
      totalHT: totaux.ht,
      tva: totaux.tva,
      totalTTC: totaux.ttc,
      vendeur,
      taux,
    };
    if (modePaiement === 'especes' && montantRecu != null) {
      vente.montantRecu = montantRecu;
      vente.monnaie = montantRecu - totaux.ttc;
    }
    if (modePaiement === 'mobile_money') {
      vente.telephone = telephone;
      vente.reference = reference || '';
    }

    const magasinVentes = tx.objectStore('ventes');
    vente.id = await promesse(magasinVentes.add(vente));
    vente.numero = vente.id;
    magasinVentes.put(vente);

    const magasinLignes = tx.objectStore('lignes_vente');
    const lignesEnregistrees = lignesVente.map((l) => ({ ...l, venteId: vente.id }));
    for (const l of lignesEnregistrees) magasinLignes.add(l);

    const avant = produits.map((p) => ({ ...p }));
    for (const l of lignes) index.get(l.produitId).stock -= l.quantite;
    const apres = [...index.values()];
    for (const p of apres) magasinProduits.put(p);

    await fin;
    return { vente, lignes: lignesEnregistrees, stocksBas: nouveauxStocksBas(avant, apres) };
  } catch (erreur) {
    try { tx.abort(); } catch { /* transaction déjà terminée */ }
    throw erreur;
  }
}

/* ---------------- Avoir ---------------- */

/** Annule une vente validée en créant un avoir (la vente d'origine n'est jamais modifiée). */
export async function annulerVente(venteId, vendeur) {
  const db = await getDB();
  const tx = db.transaction(['produits', 'ventes', 'lignes_vente'], 'readwrite');
  const fin = terminer(tx);
  fin.catch(() => {});
  try {
    const magasinVentes = tx.objectStore('ventes');
    const vente = await promesse(magasinVentes.get(venteId));
    if (!vente) throw new ErreurMetier('Vente introuvable.');
    if (vente.type === 'avoir') throw new ErreurMetier('Un avoir ne peut pas être annulé.');
    const ventes = await promesse(magasinVentes.getAll());
    if (estAnnulee(venteId, ventes)) throw new ErreurMetier('Cette vente est déjà annulée.');

    const lignesOrigine = await promesse(tx.objectStore('lignes_vente').index('par_vente').getAll(venteId));
    const { avoir, lignes } = construireAvoir(vente, lignesOrigine, { vendeur });
    avoir.id = await promesse(magasinVentes.add(avoir));
    avoir.numero = avoir.id;
    magasinVentes.put(avoir);

    const magasinLignes = tx.objectStore('lignes_vente');
    const lignesAvoir = lignes.map((l) => ({ ...l, venteId: avoir.id }));
    for (const l of lignesAvoir) magasinLignes.add(l);

    // Les articles retournent en stock (quantités négatives = entrées).
    const magasinProduits = tx.objectStore('produits');
    for (const l of lignesAvoir) {
      const p = await promesse(magasinProduits.get(l.produitId));
      if (p) {
        p.stock -= l.quantite;
        magasinProduits.put(p);
      }
    }
    await fin;
    return { avoir, lignes: lignesAvoir };
  } catch (erreur) {
    try { tx.abort(); } catch { /* transaction déjà terminée */ }
    throw erreur;
  }
}

/* ---------------- Produits et approvisionnement ---------------- */

export async function sauvegarderProduit(produit, { creation = false } = {}) {
  const propre = {
    ...produit,
    id: String(produit.id ?? '').trim(),
    nom: String(produit.nom ?? '').trim(),
    categorie: String(produit.categorie ?? '').trim() || 'Divers',
  };
  const verification = validerProduit(propre, { creation });
  if (!verification.ok) throw new ErreurMetier('Vérifiez les champs signalés.', verification.erreurs);
  const db = await getDB();
  const tx = db.transaction('produits', 'readwrite');
  const fin = terminer(tx);
  fin.catch(() => {});
  try {
    const magasin = tx.objectStore('produits');
    if (creation) {
      if (await promesse(magasin.get(propre.id))) {
        throw new ErreurMetier('Ce code existe déjà.', { id: 'Ce code est déjà utilisé par un autre produit.' });
      }
      magasin.add(propre);
    } else {
      const existant = await promesse(magasin.get(propre.id));
      if (!existant) throw new ErreurMetier('Produit introuvable.');
      // Le stock ne change que par vente, avoir ou approvisionnement.
      magasin.put({ ...existant, ...propre, stock: existant.stock });
    }
    await fin;
  } catch (erreur) {
    try { tx.abort(); } catch { /* transaction déjà terminée */ }
    throw erreur;
  }
  return propre;
}

/** Entrée de stock : enregistre l'approvisionnement et augmente le stock du produit. */
export async function approvisionner({ produitId, quantite, prixAchat, fournisseur, date }) {
  const verification = validerApprovisionnement({ produitId, quantite, prixAchat, fournisseur, date });
  if (!verification.ok) throw new ErreurMetier('Vérifiez les champs signalés.', verification.erreurs);
  const db = await getDB();
  const tx = db.transaction(['produits', 'approvisionnements'], 'readwrite');
  const fin = terminer(tx);
  fin.catch(() => {});
  try {
    const magasinProduits = tx.objectStore('produits');
    const produit = await promesse(magasinProduits.get(produitId));
    if (!produit) throw new ErreurMetier('Produit introuvable.', { produitId: 'Produit introuvable.' });
    const entree = {
      produitId,
      quantite,
      prixAchat,
      date: new Date(date).toISOString(),
      fournisseur: String(fournisseur ?? '').trim(),
    };
    entree.id = await promesse(tx.objectStore('approvisionnements').add(entree));
    produit.stock += quantite;
    produit.prixAchat = prixAchat;
    magasinProduits.put(produit);
    await fin;
    return { entree, produit };
  } catch (erreur) {
    try { tx.abort(); } catch { /* transaction déjà terminée */ }
    throw erreur;
  }
}

/* ---------------- Sauvegarde : export / import ---------------- */

export async function exporterTout() {
  const donnees = {};
  for (const m of MAGASINS) donnees[m] = await toutLire(m);
  // On n'embarque pas l'horodatage de la dernière sauvegarde : il décrit cette exportation.
  donnees.parametres = donnees.parametres.filter((p) => p.cle !== 'derniereSauvegarde');
  const maintenant = new Date().toISOString();
  await setParametre('derniereSauvegarde', maintenant);
  return { application: 'CaisseBoutique', version: DB_VERSION, dateExport: maintenant, donnees };
}

/** Remplace TOUTES les données par celles d'une sauvegarde (validée au préalable), en une transaction. */
export async function importerTout(sauvegarde) {
  const verification = validerSauvegarde(sauvegarde);
  if (!verification.ok) throw new ErreurMetier(verification.erreur);
  const db = await getDB();
  const tx = db.transaction(MAGASINS, 'readwrite');
  const fin = terminer(tx);
  fin.catch(() => {});
  for (const m of MAGASINS) {
    const magasin = tx.objectStore(m);
    magasin.clear();
    for (const enregistrement of sauvegarde.donnees[m]) magasin.put(enregistrement);
  }
  tx.objectStore('parametres').put({ cle: 'initialise', valeur: true });
  await fin;
}

/** Efface tout et recharge les données de démonstration. */
export async function reinitialiser(donneesInitiales) {
  const db = await getDB();
  const tx = db.transaction(MAGASINS, 'readwrite');
  const fin = terminer(tx);
  for (const m of MAGASINS) tx.objectStore(m).clear();
  await fin;
  await initialiser(donneesInitiales);
}

export { quantiteValide };
