// Démonstration de la migration de schéma v1 -> v2 (exigence « Migration » du projet).
import { DB_NAME } from './config.js';
import { MIGRATIONS, getDB, fermerDB, toutLire } from './db.js';

const journal = document.getElementById('journal');
const ecrire = (ligne) => { journal.textContent += `${ligne}\n`; };

function supprimerBase() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.deleteDatabase(DB_NAME);
    r.onsuccess = () => resolve();
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Base bloquée : fermez les autres onglets.'));
  });
}

document.getElementById('creer').addEventListener('click', async () => {
  journal.textContent = '';
  try {
    fermerDB();
    await supprimerBase();
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => MIGRATIONS[1](r.result, r.transaction); // schéma de la version 1 uniquement
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const tx = db.transaction(['produits', 'ventes'], 'readwrite');
    tx.objectStore('produits').put({ id: 'A01', nom: 'Pain 250 g', prixVente: 200, stock: 40, seuil: 10 });
    tx.objectStore('produits').put({ id: 'A02', nom: 'Sucre en morceaux 1 kg', prixVente: 1000, stock: 12, seuil: 5 });
    tx.objectStore('ventes').put({ id: 1, dateHeure: '2026-12-01T09:00:00.000Z', modePaiement: 'especes', totalHT: 2000, tva: 385, totalTTC: 2385 });
    await new Promise((ok, ko) => { tx.oncomplete = ok; tx.onerror = () => ko(tx.error); });
    ecrire(`Base créée en version ${db.version}.`);
    ecrire(`Magasins : ${[...db.objectStoreNames].join(', ')}`);
    ecrire('Produits v1 : { id, nom, prixVente, stock, seuil }  (ni catégorie, ni prix d\'achat)');
    ecrire('Vente v1   : { id, dateHeure, ... }  (ni numéro, ni type)');
    db.close();
    ecrire('\nÉtape suivante : cliquez sur « 2. Ouvrir la base avec l\'application ».');
  } catch (e) {
    ecrire(`Erreur : ${e.message}`);
  }
});

document.getElementById('migrer').addEventListener('click', async () => {
  try {
    const db = await getDB(); // l'application ouvre en version 2 : onupgradeneeded lance MIGRATIONS[2]
    ecrire(`\nBase ouverte en version ${db.version}.`);
    ecrire(`Magasins : ${[...db.objectStoreNames].join(', ')}`);
    ecrire('\nProduits après migration :');
    for (const p of await toutLire('produits')) ecrire(`  ${p.id} ${p.nom} -> catégorie « ${p.categorie} », prix d'achat ${p.prixAchat}, stock ${p.stock}`);
    ecrire('\nVentes après migration :');
    for (const v of await toutLire('ventes')) ecrire(`  vente ${v.id} -> numéro ${v.numero}, type « ${v.type} », total ${v.totalTTC} FCFA`);
    ecrire('\nLes données de la version 1 sont conservées et complétées.');
  } catch (e) {
    ecrire(`Erreur : ${e.message}`);
  }
});
