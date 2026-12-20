// Tests des règles de gestion (node:test). Lancer : npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  diviserArrondi, calculerTotaux, verifierStock, niveauStock, estStockBas, enrichirPanier,
  nouveauxStocksBas, construireAvoir, estAnnulee, debutSemaine, debutJour, agregerVentes,
  lignesDeLaPeriode, margeBrute, produitsLesPlusVendus, serieJournaliere, montantsRapides,
  monnaieARendre, formaterFCFA, formaterNumero, lireEntier, valeurCSV, versCSV,
  validerProduit, validerApprovisionnement, validerSauvegarde, telephoneValide, joursDepuis,
} from '../js/calc.js';
import donnees from '../donnees.json' with { type: 'json' };

const produits = donnees.produits;
const panierImpose = [
  { produitId: 'A01', quantite: 10 },
  { produitId: 'A02', quantite: 2 },
  { produitId: 'A03', quantite: 4 },
  { produitId: 'A04', quantite: 6 },
];

test('cas imposé : 10 pains + 2 sucres + 4 sardines + 6 eaux', () => {
  const lignes = enrichirPanier(panierImpose, produits);
  assert.deepEqual(lignes.map((l) => l.quantite * l.prixUnitaire), [2000, 2000, 2000, 3000]);
  assert.deepEqual(calculerTotaux(lignes), { ht: 9000, tva: 1733, ttc: 10733 });
});

test('arrondi : 0,5 monte au franc supérieur, sans erreur de virgule flottante', () => {
  assert.equal(diviserArrondi(17325000, 10000), 1733);
  assert.equal(diviserArrondi(-17325000, 10000), -1733);
  assert.equal(diviserArrondi(14, 10), 1);
  assert.equal(diviserArrondi(15, 10), 2);
  assert.deepEqual(calculerTotaux([{ quantite: 1, prixUnitaire: 200 }]), { ht: 200, tva: 39, ttc: 239 });
});

test('un autre taux de TVA donne un autre total', () => {
  assert.deepEqual(calculerTotaux([{ quantite: 1, prixUnitaire: 1000 }], 1800), { ht: 1000, tva: 180, ttc: 1180 });
  assert.deepEqual(calculerTotaux([{ quantite: 1, prixUnitaire: 1000 }], 0), { ht: 1000, tva: 0, ttc: 1000 });
});

test('le panier imposé est accepté et laisse A01 30, A02 10, A03 26, A04 18', () => {
  assert.equal(verifierStock(panierImpose, produits).ok, true);
  const apres = produits.map((p) => {
    const l = panierImpose.find((x) => x.produitId === p.id);
    return l ? { ...p, stock: p.stock - l.quantite } : p;
  });
  const stock = Object.fromEntries(apres.map((p) => [p.id, p.stock]));
  assert.equal(stock.A01, 30);
  assert.equal(stock.A02, 10);
  assert.equal(stock.A03, 26);
  assert.equal(stock.A04, 18);
});

test('aucune alerte après la vente imposée (A04 : 18 > seuil 12)', () => {
  const apres = produits.map((p) => {
    const l = panierImpose.find((x) => x.produitId === p.id);
    return l ? { ...p, stock: p.stock - l.quantite } : p;
  });
  assert.deepEqual(nouveauxStocksBas(produits, apres), []);
  assert.equal(estStockBas(apres.find((p) => p.id === 'A04')), false);
});

test('vente de 10 laits concentrés refusée (stock 9)', () => {
  const r = verifierStock([{ produitId: 'A06', quantite: 10 }], produits);
  assert.equal(r.ok, false);
  assert.deepEqual(r.erreurs[0], { produitId: 'A06', nom: 'Lait concentré sucré', demande: 10, disponible: 9, motif: 'stock' });
  assert.equal(verifierStock([{ produitId: 'A06', quantite: 9 }], produits).ok, true);
});

test('les lignes d\'un même produit sont cumulées avant la vérification du stock', () => {
  const r = verifierStock([{ produitId: 'A06', quantite: 5 }, { produitId: 'A06', quantite: 5 }], produits);
  assert.equal(r.ok, false);
});

test('quantités invalides et produit inconnu refusés', () => {
  assert.equal(verifierStock([{ produitId: 'A01', quantite: 0 }], produits).ok, false);
  assert.equal(verifierStock([{ produitId: 'A01', quantite: 1.5 }], produits).ok, false);
  assert.equal(verifierStock([{ produitId: 'A01', quantite: -2 }], produits).ok, false);
  assert.equal(verifierStock([{ produitId: 'ZZZ', quantite: 1 }], produits).erreurs[0].motif, 'inconnu');
});

test('niveaux de stock : rupture, bas, ok', () => {
  assert.equal(niveauStock({ stock: 0, seuil: 5 }), 'rupture');
  assert.equal(niveauStock({ stock: 5, seuil: 5 }), 'bas');
  assert.equal(niveauStock({ stock: 6, seuil: 5 }), 'ok');
});

test('une vente qui fait passer un produit sous son seuil déclenche une alerte', () => {
  const apres = produits.map((p) => (p.id === 'A06' ? { ...p, stock: 6 } : p));
  assert.deepEqual(nouveauxStocksBas(produits, apres).map((p) => p.id), ['A06']);
});

test('avoir : mêmes lignes en quantités négatives, totaux opposés', () => {
  const lignes = enrichirPanier(panierImpose, produits);
  const t = calculerTotaux(lignes);
  const vente = { id: 7, type: 'vente', modePaiement: 'especes', totalHT: t.ht, tva: t.tva, totalTTC: t.ttc, vendeur: 'Aline', taux: 1925 };
  const { avoir, lignes: lignesAvoir } = construireAvoir(vente, lignes, { maintenant: new Date('2026-12-19T10:00:00Z') });
  assert.equal(avoir.type, 'avoir');
  assert.equal(avoir.venteOrigine, 7);
  assert.equal(avoir.totalTTC, -10733);
  assert.equal(avoir.tva, -1733);
  assert.deepEqual(lignesAvoir.map((l) => l.quantite), [-10, -2, -4, -6]);
  assert.deepEqual(calculerTotaux(lignesAvoir), { ht: -9000, tva: -1733, ttc: -10733 });
  assert.throws(() => construireAvoir(avoir, lignesAvoir));
});

test('une vente est annulée si un avoir la référence', () => {
  const ventes = [{ id: 1, type: 'vente' }, { id: 2, type: 'avoir', venteOrigine: 1 }, { id: 3, type: 'vente' }];
  assert.equal(estAnnulee(1, ventes), true);
  assert.equal(estAnnulee(3, ventes), false);
});

test('début de semaine = lundi 00:00', () => {
  const samedi = new Date(2026, 11, 19, 15, 30); // samedi 19/12/2026
  const lundi = debutSemaine(samedi);
  assert.equal(lundi.getDay(), 1);
  assert.equal(lundi.getDate(), 14);
  assert.equal(lundi.getHours(), 0);
  assert.equal(debutSemaine(new Date(2026, 11, 14, 8)).getDate(), 14);
  assert.equal(debutSemaine(new Date(2026, 11, 20, 8)).getDate(), 14); // dimanche
});

test('chiffre d\'affaires : les avoirs sont déduits', () => {
  const jour = new Date(2026, 11, 19, 10).toISOString();
  const ventes = [
    { id: 1, type: 'vente', dateHeure: jour, totalHT: 9000, tva: 1733, totalTTC: 10733 },
    { id: 2, type: 'avoir', venteOrigine: 1, dateHeure: jour, totalHT: -9000, tva: -1733, totalTTC: -10733 },
    { id: 3, type: 'vente', dateHeure: jour, totalHT: 1000, tva: 193, totalTTC: 1193 },
    { id: 4, type: 'vente', dateHeure: new Date(2026, 11, 10, 9).toISOString(), totalHT: 500, tva: 96, totalTTC: 596 },
  ];
  const aujourdhui = agregerVentes(ventes, debutJour(new Date(2026, 11, 19)));
  assert.deepEqual(aujourdhui, { ht: 1000, tva: 193, ttc: 1193, nb: 2 });
  const semaine = agregerVentes(ventes, debutSemaine(new Date(2026, 11, 19)));
  assert.equal(semaine.ht, 1000);
});

test('marge brute et produits les plus vendus', () => {
  const jour = new Date(2026, 11, 19, 10).toISOString();
  const ventes = [{ id: 1, dateHeure: jour }, { id: 2, dateHeure: jour }, { id: 3, dateHeure: new Date(2026, 10, 1).toISOString() }];
  const lignes = [
    { venteId: 1, produitId: 'A01', nom: 'Pain', quantite: 10, prixUnitaire: 200, prixAchat: 150 },
    { venteId: 1, produitId: 'A03', nom: 'Sardines', quantite: 4, prixUnitaire: 500, prixAchat: 350 },
    { venteId: 2, produitId: 'A01', nom: 'Pain', quantite: -2, prixUnitaire: 200, prixAchat: 150 },
    { venteId: 3, produitId: 'A02', nom: 'Sucre', quantite: 99, prixUnitaire: 1000, prixAchat: 800 },
  ];
  const duJour = lignesDeLaPeriode(ventes, lignes, debutJour(new Date(2026, 11, 19)));
  assert.equal(duJour.length, 3);
  assert.equal(margeBrute(duJour), 10 * 50 + 4 * 150 - 2 * 50);
  const top = produitsLesPlusVendus(duJour, 5);
  assert.deepEqual(top.map((t) => [t.produitId, t.quantite]), [['A01', 8], ['A03', 4]]);
});

test('série journalière sur 7 jours', () => {
  const fin = new Date(2026, 11, 19, 12);
  const ventes = [{ id: 1, type: 'vente', dateHeure: new Date(2026, 11, 18, 9).toISOString(), totalHT: 300, tva: 58, totalTTC: 358 }];
  const serie = serieJournaliere(ventes, 7, fin);
  assert.equal(serie.length, 7);
  assert.equal(serie[6].ht, 0);
  assert.equal(serie[5].ht, 300);
  assert.equal(serie[0].debut.getDate(), 13);
});

test('montants rapides et monnaie à rendre', () => {
  assert.deepEqual(montantsRapides(10733), [10733, 11000, 15000, 20000]);
  assert.deepEqual(montantsRapides(500), [500, 1000, 5000, 10000]);
  assert.deepEqual(montantsRapides(0), []);
  assert.equal(monnaieARendre(20000, 10733), 9267);
  assert.equal(monnaieARendre(5000, 10733), -5733);
});

test('affichage des montants et des numéros', () => {
  assert.equal(formaterFCFA(10733), '10\u00a0733\u00a0FCFA');
  assert.equal(formaterFCFA(500), '500\u00a0FCFA');
  assert.equal(formaterFCFA(-10733), '\u221210\u00a0733\u00a0FCFA');
  assert.equal(formaterFCFA(1234567), '1\u00a0234\u00a0567\u00a0FCFA');
  assert.equal(formaterNumero({ id: 42, type: 'vente' }), '0042');
  assert.equal(formaterNumero({ id: 43, numero: 43, type: 'avoir' }), 'AV-0043');
});

test('lecture des saisies numériques', () => {
  assert.equal(lireEntier('10 733'), 10733);
  assert.equal(lireEntier('10733'), 10733);
  assert.ok(Number.isNaN(lireEntier('12,5')));
  assert.ok(Number.isNaN(lireEntier('abc')));
  assert.ok(Number.isNaN(lireEntier('')));
  assert.ok(Number.isNaN(lireEntier('-5')));
});

test('téléphone Mobile Money', () => {
  assert.equal(telephoneValide('06 612 34 56'), true);
  assert.equal(telephoneValide('+242 06 612 34 56'), true);
  assert.equal(telephoneValide('123'), false);
  assert.equal(telephoneValide('abcdefghij'), false);
});

test('CSV : séparateur point-virgule, guillemets et injection de formules', () => {
  assert.equal(valeurCSV('Sucre; 1 kg'), '"Sucre; 1 kg"');
  assert.equal(valeurCSV('Il a dit "oui"'), '"Il a dit ""oui"""');
  assert.equal(valeurCSV('=SOMME(A1:A9)'), "'=SOMME(A1:A9)");
  assert.equal(valeurCSV(-10733), '-10733');
  assert.equal(valeurCSV(null), '');
  const csv = versCSV([{ a: 'x', b: 1 }], [{ cle: 'a', titre: 'Lettre' }, { cle: 'b', titre: 'Nombre' }]);
  assert.equal(csv, 'Lettre;Nombre\r\nx;1');
});

test('validation d\'un produit', () => {
  const bon = { id: 'B01', nom: 'Riz 1 kg', categorie: 'Épicerie', prixVente: 900, prixAchat: 700, stock: 10, seuil: 3 };
  assert.equal(validerProduit(bon, { creation: true }).ok, true);
  assert.equal(validerProduit({ ...bon, id: 'a b' }).ok, false);
  assert.equal(validerProduit({ ...bon, nom: '   ' }).ok, false);
  assert.equal(validerProduit({ ...bon, prixVente: 0 }).ok, false);
  assert.equal(validerProduit({ ...bon, prixVente: 10.5 }).ok, false);
  assert.equal(validerProduit({ ...bon, stock: -1 }, { creation: true }).ok, false);
  assert.equal(validerProduit({ ...bon, stock: -1 }).ok, true); // le stock ne se modifie pas ici
});

test('validation d\'un approvisionnement', () => {
  const bon = { produitId: 'A01', quantite: 20, prixAchat: 150, date: '2026-12-19', fournisseur: 'Grossiste' };
  assert.equal(validerApprovisionnement(bon).ok, true);
  assert.equal(validerApprovisionnement({ ...bon, quantite: 0 }).ok, false);
  assert.equal(validerApprovisionnement({ ...bon, produitId: '' }).ok, false);
  assert.equal(validerApprovisionnement({ ...bon, date: 'hier' }).ok, false);
});

test('validation d\'une sauvegarde importée', () => {
  const sauvegarde = {
    application: 'CaisseBoutique',
    donnees: { produits, ventes: [], lignes_vente: [], approvisionnements: [], parametres: [] },
  };
  assert.equal(validerSauvegarde(sauvegarde).ok, true);
  assert.equal(validerSauvegarde(null).ok, false);
  assert.equal(validerSauvegarde({ application: 'Autre', donnees: {} }).ok, false);
  assert.equal(validerSauvegarde({ application: 'CaisseBoutique', donnees: { produits: [] } }).ok, false);
  const abime = structuredClone(sauvegarde);
  abime.donnees.produits[0].prixVente = 'beaucoup';
  assert.equal(validerSauvegarde(abime).ok, false);
});

test('jours depuis la dernière sauvegarde', () => {
  assert.equal(joursDepuis('2026-12-16T08:00:00', new Date(2026, 11, 19, 20)), 3);
  assert.equal(joursDepuis(null), Infinity);
});
