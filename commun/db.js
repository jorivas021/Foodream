/**
 * Couche IndexedDB pour CaisseBoutique (Projet 1).
 * Démontre :
 * - Modèle complet : produits, ventes, lignes_vente (index par_vente), approvisionnements, meta
 * - Migration de schéma version 1 -> version 2
 * - Transaction atomique unique pour l'encaissement (vente + lignes + baisse de stock)
 * - Annulation par vente d'avoir atomique
 * - Export / Import complet JSON
 */

import { validateStockForSale, buildCreditNote } from "../js/rules.js";

export const DB_NAME = "caisseboutique_db";
export const DB_VERSION = 2;

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      const oldVersion = event.oldVersion;
      const tx = event.target.transaction;

      // Version 1 : schéma initial
      if (oldVersion < 1) {
        if (!db.objectStoreNames.contains("produits")) {
          db.createObjectStore("produits", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("ventes")) {
          db.createObjectStore("ventes", { keyPath: "id", autoIncrement: true });
        }
        if (!db.objectStoreNames.contains("lignes_vente")) {
          const lignesStore = db.createObjectStore("lignes_vente", { keyPath: "id", autoIncrement: true });
          lignesStore.createIndex("par_vente", "venteId", { unique: false });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      }

      // Migration version 1 -> version 2 :
      // Ajout du magasin approvisionnements, index par_date sur ventes,
      // et enrichissement des produits existants (categorie, prixAchat, photo)
      if (oldVersion < 2) {
        if (!db.objectStoreNames.contains("approvisionnements")) {
          const approStore = db.createObjectStore("approvisionnements", { keyPath: "id", autoIncrement: true });
          approStore.createIndex("par_produit", "produitId", { unique: false });
        }
        if (db.objectStoreNames.contains("ventes")) {
          const ventesStore = tx.objectStore("ventes");
          if (!ventesStore.indexNames.contains("par_date")) {
            ventesStore.createIndex("par_date", "date", { unique: false });
          }
        }
        if (db.objectStoreNames.contains("produits")) {
          const prodStore = tx.objectStore("produits");
          const cursorReq = prodStore.openCursor();
          cursorReq.onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
              const p = cursor.value;
              if (!p.categorie) p.categorie = "Alimentation";
              if (typeof p.prixAchat !== "number") p.prixAchat = Math.round((p.prixVente || 0) * 0.7);
              if (!p.photo) p.photo = `./images/${p.id}.jpg`;
              cursor.update(p);
              cursor.continue();
            }
          };
        }
        if (db.objectStoreNames.contains("meta")) {
          tx.objectStore("meta").put({
            key: "schema_migration",
            value: {
              from: oldVersion === 0 ? 1 : oldVersion,
              to: 2,
              date: new Date().toISOString(),
              note: "Ajout du store approvisionnements, index par_date, champs catégorie et prix d'achat."
            }
          });
        }
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAll(storeName) {
  const db = await openDB();
  const tx = db.transaction(storeName, "readonly");
  return reqToPromise(tx.objectStore(storeName).getAll());
}

export async function getMeta(key, fallback = null) {
  const db = await openDB();
  const tx = db.transaction("meta", "readonly");
  const rec = await reqToPromise(tx.objectStore("meta").get(key));
  return rec ? rec.value : fallback;
}

export async function setMeta(key, value) {
  const db = await openDB();
  const tx = db.transaction("meta", "readwrite");
  await reqToPromise(tx.objectStore("meta").put({ key, value }));
}

/**
 * Initialise la base avec donnees.json si le magasin produits est vide.
 */
export async function seedIfEmpty() {
  const existing = await getAll("produits");
  if (existing.length > 0) return false;

  const res = await fetch("./donnees.json");
  const data = await res.json();
  const db = await openDB();

  await new Promise((resolve, reject) => {
    const tx = db.transaction(["produits", "ventes", "lignes_vente", "meta"], "readwrite");
    const prodStore = tx.objectStore("produits");
    const venteStore = tx.objectStore("ventes");
    const ligneStore = tx.objectStore("lignes_vente");
    const metaStore = tx.objectStore("meta");

    for (const p of data.produits) {
      prodStore.put(p);
    }
    for (const v of data.ventes || []) {
      const { lignes, ...venteRecord } = v;
      venteStore.put(venteRecord);
      for (const l of lignes || []) {
        ligneStore.add({ venteId: v.id, ...l });
      }
    }
    metaStore.put({ key: "tauxTVA", value: data.tauxTVA ?? 19.25 });
    metaStore.put({ key: "boutique", value: data.boutique });
    metaStore.put({ key: "nextSaleId", value: 42 });

    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
  return true;
}

/**
 * Charge toutes les ventes avec leurs lignes via l'index par_vente.
 */
export async function getSalesWithLines() {
  const db = await openDB();
  const tx = db.transaction(["ventes", "lignes_vente"], "readonly");
  const ventes = await reqToPromise(tx.objectStore("ventes").getAll());
  const lignesIdx = tx.objectStore("lignes_vente").index("par_vente");

  const result = [];
  for (const v of ventes) {
    const lignes = await reqToPromise(lignesIdx.getAll(v.id));
    result.push({ ...v, lignes });
  }
  return result.sort((a, b) => b.id - a.id);
}

/**
 * ENCAISSEMENT ATOMIQUE :
 * Création de la vente + lignes_vente + baisse des stocks dans UNE SEULE transaction.
 */
export async function recordSaleAtomic({ saleData, cartLines }) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["produits", "ventes", "lignes_vente", "meta"], "readwrite");
    const prodStore = tx.objectStore("produits");
    const venteStore = tx.objectStore("ventes");
    const ligneStore = tx.objectStore("lignes_vente");
    const metaStore = tx.objectStore("meta");

    const allProdsReq = prodStore.getAll();
    allProdsReq.onsuccess = () => {
      const products = allProdsReq.result;
      const check = validateStockForSale(cartLines, products);
      if (!check.ok) {
        tx.abort();
        reject(new Error(check.reason));
        return;
      }

      const nextIdReq = metaStore.get("nextSaleId");
      nextIdReq.onsuccess = () => {
        const saleId = nextIdReq.result ? nextIdReq.result.value : 42;
        const numero = String(saleId).padStart(4, "0");

        const venteRecord = {
          ...saleData,
          id: saleId,
          numero,
          estAvoir: false,
          annuleePar: null
        };
        venteStore.add(venteRecord);

        const byId = new Map(products.map((p) => [p.id, p]));
        for (const l of cartLines) {
          const prod = byId.get(l.produitId);
          ligneStore.add({
            venteId: saleId,
            produitId: l.produitId,
            nom: prod.nom,
            quantite: l.quantite,
            prixUnitaire: l.prixUnitaire,
            prixAchat: prod.prixAchat || 0
          });
          prod.stock -= l.quantite;
          prodStore.put(prod);
        }

        metaStore.put({ key: "nextSaleId", value: saleId + 1 });

        tx.oncomplete = () => resolve({ ...venteRecord, lignes: cartLines });
      };
    };

    tx.onerror = () => reject(tx.error || new Error("Erreur lors de la transaction."));
  });
}

/**
 * Annule une vente validée en créant une vente d'avoir (quantités négatives) dans une seule transaction.
 */
export async function cancelSaleWithCreditNote(originalSaleId, dateStr, timeStr) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["produits", "ventes", "lignes_vente", "meta"], "readwrite");
    const prodStore = tx.objectStore("produits");
    const venteStore = tx.objectStore("ventes");
    const ligneStore = tx.objectStore("lignes_vente");
    const metaStore = tx.objectStore("meta");

    const origReq = venteStore.get(originalSaleId);
    origReq.onsuccess = () => {
      const orig = origReq.result;
      if (!orig) { tx.abort(); reject(new Error("Vente introuvable.")); return; }
      const lignesIdx = ligneStore.index("par_vente");
      const lignesReq = lignesIdx.getAll(originalSaleId);

      lignesReq.onsuccess = () => {
        const nextIdReq = metaStore.get("nextSaleId");
        nextIdReq.onsuccess = () => {
          const nextId = nextIdReq.result ? nextIdReq.result.value : 43;
          let creditNote;
          try {
            creditNote = buildCreditNote({ ...orig, lignes: lignesReq.result }, nextId, dateStr, timeStr);
          } catch (err) {
            tx.abort();
            reject(err);
            return;
          }

          const { lignes, ...creditRecord } = creditNote;
          venteStore.add(creditRecord);
          orig.annuleePar = creditNote.numero;
          venteStore.put(orig);

          for (const l of lignes) {
            ligneStore.add({ venteId: creditNote.id, ...l });
            const pReq = prodStore.get(l.produitId);
            pReq.onsuccess = () => {
              const prod = pReq.result;
              if (prod) {
                prod.stock += Math.abs(l.quantite);
                prodStore.put(prod);
              }
            };
          }

          metaStore.put({ key: "nextSaleId", value: nextId + 1 });
          tx.oncomplete = () => resolve(creditNote);
        };
      };
    };

    tx.onerror = () => reject(tx.error || new Error("Erreur création avoir."));
  });
}

/**
 * Enregistre un approvisionnement et met à jour le stock dans une seule transaction.
 */
export async function recordSupplyAtomic({ produitId, quantite, prixAchat, fournisseur, date }) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["produits", "approvisionnements"], "readwrite");
    const prodStore = tx.objectStore("produits");
    const approStore = tx.objectStore("approvisionnements");

    const pReq = prodStore.get(produitId);
    pReq.onsuccess = () => {
      const prod = pReq.result;
      if (!prod) { tx.abort(); reject(new Error("Produit introuvable.")); return; }
      prod.stock += Number(quantite);
      prod.prixAchat = Number(prixAchat);
      prodStore.put(prod);
      approStore.add({ produitId, quantite: Number(quantite), prixAchat: Number(prixAchat), fournisseur, date });
      tx.oncomplete = () => resolve(prod);
    };
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Export complet JSON de toute la base IndexedDB.
 */
export async function exportDatabaseJSON() {
  const [produits, ventes, lignes_vente, approvisionnements, meta] = await Promise.all([
    getAll("produits"),
    getAll("ventes"),
    getAll("lignes_vente"),
    getAll("approvisionnements"),
    getAll("meta")
  ]);
  return {
    exportedAt: new Date().toISOString(),
    dbVersion: DB_VERSION,
    produits,
    ventes,
    lignes_vente,
    approvisionnements,
    meta
  };
}

/**
 * Import complet JSON (remplace proprement les stores).
 */
export async function importDatabaseJSON(payload) {
  if (!payload || !Array.isArray(payload.produits)) {
    throw new Error("Fichier de sauvegarde JSON invalide.");
  }
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["produits", "ventes", "lignes_vente", "approvisionnements", "meta"], "readwrite");
    const clearAndPut = (name, rows) => {
      const store = tx.objectStore(name);
      store.clear();
      for (const r of rows || []) store.put(r);
    };
    clearAndPut("produits", payload.produits);
    clearAndPut("ventes", payload.ventes);
    clearAndPut("lignes_vente", payload.lignes_vente);
    clearAndPut("approvisionnements", payload.approvisionnements);
    if (Array.isArray(payload.meta)) clearAndPut("meta", payload.meta);

    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}
