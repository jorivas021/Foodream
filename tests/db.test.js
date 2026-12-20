// Tests de la couche IndexedDB avec fake-indexeddb. Lancer : npm install puis npm run test:db
import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { DB_NAME } from '../js/config.js';
import {
  MIGRATIONS, getDB, fermerDB, toutLire, lire, lignesDeVente, initialiser, enregistrerVente,
  annulerVente, approvisionner, sauvegarderProduit, exporterTout, importerTout, reinitialiser,
  getParametres, setParametre, ErreurStock, ErreurMetier,
} from '../js/db.js';
import donnees from '../donnees.json' with { type: 'json' };

const supprimerBase = () =>
  new Promise((ok, ko) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = () => ok();
    r.onerror = () => ko(r.error);
  });

beforeEach(async () => {
  fermerDB();
  await supprimerBase();
});

const panierImpose = [
  { produitId: 'A01', quantite: 10 },
  { produitId: 'A02', quantite: 2 },
  { produitId: 'A03', quantite: 4 },
  { produitId: 'A04', quantite: 6 },
];
const vente = (lignes, extra = {}) =>
  enregistrerVente({ lignes, modePaiement: 'especes', vendeur: 'Test', taux: 1925, montantRecu: 20000, ...extra });

test('migration v1 -> v2 : données conservées et champs ajoutés', async () => {
  // 1. On crée une base en version 1 avec d'anciennes données.
  await new Promise((ok, ko) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => MIGRATIONS[1](r.result, r.transaction);
    r.onsuccess = () => {
      const db = r.result;
      const tx = db.transaction(['produits', 'ventes'], 'readwrite');
      tx.objectStore('produits').put({ id: 'X1', nom: 'Ancien produit', prixVente: 300, stock: 5, seuil: 2 });
      tx.objectStore('ventes').put({ id: 1, dateHeure: '2026-12-01T09:00:00.000Z', modePaiement: 'especes', totalHT: 300, tva: 58, totalTTC: 358 });
      tx.oncomplete = () => { db.close(); ok(); };
      tx.onerror = () => ko(tx.error);
    };
    r.onerror = () => ko(r.error);
  });
  // 2. L'application ouvre la base : migration automatique en version 2.
  const db = await getDB();
  assert.equal(db.version, 2);
  assert.ok(db.objectStoreNames.contains('parametres'));
  const p = await lire('produits', 'X1');
  assert.equal(p.categorie, 'Divers');
  assert.equal(p.prixAchat, 0);
  assert.equal(p.stock, 5);
  const [v] = await toutLire('ventes');
  assert.equal(v.numero, 1);
  assert.equal(v.type, 'vente');
  const tx = db.transaction(['produits', 'ventes']);
  assert.ok(tx.objectStore('produits').indexNames.contains('par_categorie'));
  assert.ok(tx.objectStore('ventes').indexNames.contains('par_date'));
});

test('premier lancement : données de démonstration chargées une seule fois', async () => {
  assert.equal(await initialiser(donnees), true);
  assert.equal((await toutLire('produits')).length, 6);
  assert.equal(await initialiser(donnees), false);
  await sauvegarderProduit({ id: 'A01', nom: 'Pain modifié', categorie: 'Alimentation', prixVente: 200, prixAchat: 150, seuil: 10 });
  await initialiser(donnees);
  assert.equal((await lire('produits', 'A01')).nom, 'Pain modifié');
});

test('une base migrée qui contient déjà des produits n\'est pas écrasée par les données de démonstration', async () => {
  await getDB();
  const db = await getDB();
  await new Promise((ok) => { const tx = db.transaction('produits', 'readwrite'); tx.objectStore('produits').put({ id: 'Z', nom: 'Mien', categorie: 'Divers', prixVente: 100, prixAchat: 50, stock: 1, seuil: 0 }); tx.oncomplete = ok; });
  await initialiser(donnees);
  assert.deepEqual((await toutLire('produits')).map((p) => p.id), ['Z']);
});

test('vente imposée : vente, lignes et stocks dans une seule transaction', async () => {
  await initialiser(donnees);
  const { vente: v, lignes, stocksBas } = await vente(panierImpose);
  assert.equal(v.totalHT, 9000);
  assert.equal(v.tva, 1733);
  assert.equal(v.totalTTC, 10733);
  assert.equal(v.monnaie, 20000 - 10733);
  assert.equal(v.numero, v.id);
  assert.equal(lignes.length, 4);
  assert.equal((await lignesDeVente(v.id)).length, 4);
  const stock = Object.fromEntries((await toutLire('produits')).map((p) => [p.id, p.stock]));
  assert.deepEqual([stock.A01, stock.A02, stock.A03, stock.A04], [30, 10, 26, 18]);
  assert.deepEqual(stocksBas, []);
});

test('vente refusée : 10 laits pour un stock de 9, rien n\'est enregistré', async () => {
  await initialiser(donnees);
  await assert.rejects(
    () => vente([{ produitId: 'A01', quantite: 1 }, { produitId: 'A06', quantite: 10 }]),
    (e) => e instanceof ErreurStock && e.details[0].produitId === 'A06' && e.details[0].disponible === 9,
  );
  assert.equal((await toutLire('ventes')).length, 0);
  assert.equal((await toutLire('lignes_vente')).length, 0);
  assert.equal((await lire('produits', 'A01')).stock, 40); // aucun stock débité
  assert.equal((await lire('produits', 'A06')).stock, 9);
});

test('alerte de stock bas déclenchée par une vente', async () => {
  await initialiser(donnees);
  const { stocksBas } = await vente([{ produitId: 'A06', quantite: 4 }]);
  assert.deepEqual(stocksBas.map((p) => p.id), ['A06']);
});

test('annulation par avoir : stock rétabli, vente d\'origine intacte, pas de double annulation', async () => {
  await initialiser(donnees);
  const { vente: v } = await vente(panierImpose);
  const avant = await lire('ventes', v.id);
  const { avoir } = await annulerVente(v.id, 'Test');
  assert.equal(avoir.type, 'avoir');
  assert.equal(avoir.totalTTC, -10733);
  assert.deepEqual(await lire('ventes', v.id), avant);
  const stock = Object.fromEntries((await toutLire('produits')).map((p) => [p.id, p.stock]));
  assert.deepEqual([stock.A01, stock.A02, stock.A03, stock.A04], [40, 12, 30, 24]);
  assert.ok((await lignesDeVente(avoir.id)).every((l) => l.quantite < 0));
  await assert.rejects(() => annulerVente(v.id), ErreurMetier);
  await assert.rejects(() => annulerVente(avoir.id), ErreurMetier);
});

test('approvisionnement : entrée de stock enregistrée', async () => {
  await initialiser(donnees);
  const { produit } = await approvisionner({ produitId: 'A06', quantite: 24, prixAchat: 580, fournisseur: 'Grossiste Mboka', date: '2026-12-19' });
  assert.equal(produit.stock, 33);
  assert.equal((await lire('produits', 'A06')).prixAchat, 580);
  const entrees = await toutLire('approvisionnements');
  assert.equal(entrees.length, 1);
  assert.equal(entrees[0].fournisseur, 'Grossiste Mboka');
  await assert.rejects(() => approvisionner({ produitId: 'A06', quantite: 0, prixAchat: 1, date: '2026-12-19' }), ErreurMetier);
  await assert.rejects(() => approvisionner({ produitId: 'NOPE', quantite: 1, prixAchat: 1, date: '2026-12-19' }), ErreurMetier);
});

test('produits : création, doublon refusé, le stock ne se modifie pas par la fiche', async () => {
  await initialiser(donnees);
  await sauvegarderProduit({ id: 'B01', nom: 'Riz 1 kg', categorie: 'Épicerie', prixVente: 900, prixAchat: 700, stock: 10, seuil: 3 }, { creation: true });
  await assert.rejects(
    () => sauvegarderProduit({ id: 'B01', nom: 'Autre', categorie: 'x', prixVente: 1, prixAchat: 0, stock: 1, seuil: 0 }, { creation: true }),
    (e) => e instanceof ErreurMetier && 'id' in e.champs,
  );
  await sauvegarderProduit({ id: 'B01', nom: 'Riz 1 kg bio', categorie: 'Épicerie', prixVente: 950, prixAchat: 700, stock: 999, seuil: 3 });
  const p = await lire('produits', 'B01');
  assert.equal(p.nom, 'Riz 1 kg bio');
  assert.equal(p.stock, 10);
  await assert.rejects(() => sauvegarderProduit({ id: 'B02', nom: '', prixVente: 0 }, { creation: true }), ErreurMetier);
});

test('export puis import : restauration complète', async () => {
  await initialiser(donnees);
  const { vente: v } = await vente(panierImpose);
  const sauvegarde = await exporterTout();
  assert.equal(sauvegarde.application, 'CaisseBoutique');
  assert.equal(sauvegarde.donnees.ventes.length, 1);
  assert.ok((await getParametres()).derniereSauvegarde);

  await reinitialiser(donnees); // on efface tout
  assert.equal((await toutLire('ventes')).length, 0);

  await importerTout(JSON.parse(JSON.stringify(sauvegarde)));
  assert.equal((await toutLire('ventes')).length, 1);
  assert.equal((await lignesDeVente(v.id)).length, 4);
  assert.equal((await lire('produits', 'A01')).stock, 30);
});

test('import d\'un fichier invalide : refusé sans rien effacer', async () => {
  await initialiser(donnees);
  await assert.rejects(() => importerTout({ application: 'Autre' }), ErreurMetier);
  await assert.rejects(() => importerTout({ application: 'CaisseBoutique', donnees: { produits: 'x' } }), ErreurMetier);
  assert.equal((await toutLire('produits')).length, 6);
});

test('paramètres : valeurs par défaut puis modification', async () => {
  await initialiser(donnees);
  assert.equal((await getParametres()).tva, 1925);
  await setParametre('tva', 1800);
  assert.equal((await getParametres()).tva, 1800);
});
